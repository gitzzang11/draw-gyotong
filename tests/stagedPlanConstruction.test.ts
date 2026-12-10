import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import type { ConstructionPlan, ConstructionProject, PlannedRoute } from "../src/domain/constructionTypes";
import { isDepotOperational } from "../src/domain/depotStatus";
import type { Depot, RouteLine, RouteSegment, Station } from "../src/domain/networkTypes";
import { calculatePlanConversionCost, filterValidPlanConnections, resolvePlanConnectionEndpoint, resolvePlanConnectionRouteId } from "../src/domain/planConversion";
import { planConversionRegionViolation } from "../src/domain/planRegionAccess";
import { describeRegionAccessViolation } from "../src/domain/regions";
import { coordinatesEqual, findNearestConnectionStation, mergeRouteGeometry, normalizeConnectionPolyline, polylineLengthMeters } from "../src/geometry/constructionGeometry";
import { stableEntityId } from "../src/storage/migrations";
import { addStagedPlanSegments } from "../src/domain/stagedPlanRoute";
import { isValidConstructionStatusTransition } from "../src/storage/integrityCheck";
import { mergeLineExtension } from "../src/lineExtension";
import { normalizeTrainType } from "../src/domain/trainTypes";
import { completeConnectionBlueprint, transitionBlueprint } from "../src/blueprintLifecycle";
import { extensionAttachesToLine } from "../src/domain/extensionChain";
import { stationConstructionCost, transferConstructionCost } from "../src/domain/economyConfig";
import { segmentCostWithLand } from "../src/domain/landCost";
import { reconcilePlanProcedure } from "../src/domain/planFeasibility";
import { payableConstructionCost } from "../src/domain/constructionSubsidy";

const sourceText = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const sourceFile = ts.createSourceFile("main.ts", sourceText, ts.ScriptTarget.Latest, true);
const declarations = new Map(sourceFile.statements.filter(ts.isFunctionDeclaration)
  .filter((node) => node.name).map((node) => [node.name!.text, node.getText(sourceFile)]));
const noop = () => {};
const positions: [number, number][] = [[35, 127], [35.01, 127], [35.02, 127], [35.03, 127], [35.04, 127]];

function fixture(segmentCount = 2): ConstructionPlan {
  const segments: RouteSegment[] = positions.slice(1, segmentCount + 1).map((to, index) => ({
    id: `segment-${index + 1}`, fromNodeId: `planned-node-${index}`, toNodeId: `planned-node-${index + 1}`,
    coordinates: [positions[index], to], lengthKm: 1, constructionCost: (index + 1) * 100,
    constructionMode: "bridge", enabled: true, terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
  }));
  const route: PlannedRoute = {
    id: "blueprint", name: "1호선", color: "#123456", coordinates: positions.slice(0, segmentCount + 1),
    segments, completedSegmentIds: [], expectedCost: segments.reduce((sum, segment) => sum + segment.constructionCost, 0),
    constructionDays: 100, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0,
  };
  return {
    id: "plan", name: "단계별 건설", cityId: "seoul", routes: [route],
    stations: [{ id: "planned-station", name: "중간역", position: positions[1], plannedRouteIds: [route.id], actualRouteIds: [], expectedDemand: 10, completed: false }],
    depots: [], transfers: [], connections: [], junctions: [], expectedTotalCost: route.expectedCost + 180,
    remainingCost: route.expectedCost + 180, expectedConstructionDays: 100, expectedDemand: 10, expectedRevenue: 0,
    terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "", status: "draft",
  };
}

function siblingExtensionFixture(): ConstructionPlan {
  const parentTip: [number, number] = [35.185539, 126.932981];
  const attachedOuter: [number, number] = [35.188575, 126.932793];
  const detachedStart: [number, number] = [35.188122, 126.932568];
  const detachedOuter: [number, number] = [35.185994, 126.931501];
  const segment = (id: string, from: [number, number], to: [number, number]): RouteSegment => ({
    id, fromNodeId: `${id}-a`, toNodeId: `${id}-b`, coordinates: [from, to], lengthKm: 0.1,
    constructionCost: 10, constructionMode: "bridge", enabled: true, terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
  });
  const route = (id: string, coordinates: [number, number][], segmentId: string, overrides: Partial<PlannedRoute> = {}): PlannedRoute => ({
    id, name: "3호선", color: "#123456", coordinates, segments: [segment(segmentId, coordinates[0], coordinates[1])],
    completedSegmentIds: [], expectedCost: 10, constructionDays: 10, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0,
    ...overrides,
  });
  const root = route("blueprint", [[35.18, 126.93], parentTip], "segment-root", { operationKind: "new-line", rootLineId: "blueprint", targetLineId: "blueprint" });
  const detached = route("detached", [detachedStart, detachedOuter], "segment-detached", {
    operationKind: "extension", parentBlueprintId: root.id, extensionGeometry: "addition", extensionAtStart: false,
    rootLineId: root.id, targetLineId: root.id,
  });
  const attached = route("attached", [parentTip, attachedOuter], "segment-attached", {
    operationKind: "extension", parentBlueprintId: root.id, extensionGeometry: "addition", extensionAtStart: false,
    rootLineId: root.id, targetLineId: root.id,
  });
  const plan = fixture();
  plan.routes = [root, detached, attached];
  plan.stations = [{ id: "planned-station", name: "미건설역", position: parentTip, plannedRouteIds: [root.id], actualRouteIds: [], expectedDemand: 10, completed: false }];
  plan.connections = [{
    id: "connection", operationType: "connection",
    sourceEntityId: attached.id, sourceEntityType: "blueprint-endpoint", sourceLineId: root.id, sourceEndpoint: "end",
    targetEntityId: detached.id, targetEntityType: "blueprint-endpoint", targetLineId: root.id, targetEndpoint: "start",
    connectionType: "line-merge", coordinates: [{ lat: attachedOuter[0], lng: attachedOuter[1] }, { lat: detachedStart[0], lng: detachedStart[1] }],
    estimatedCost: 30, estimatedDuration: 5, status: "draft", createdAt: 0,
  }];
  return plan;
}

function application(
  plan = fixture(),
  timeline = false,
  flushStateSave = async () => {},
  options: {
    planConversionRegionWarning?: (plan: ConstructionPlan, selection: Array<{ kind: string; assetId: string; routeId: string }>) => unknown;
    subsidy?: (plan: ConstructionPlan) => number;
  } = {},
) {
  let sequence = 0;
  let selection: Array<{ kind: string; assetId: string; routeId: string }> = [];
  const errors: unknown[] = [];
  const constructionState = {
    plans: [plan], projects: [] as ConstructionProject[],
    replacePlans(values: ConstructionPlan[]) { this.plans = values; },
    replaceProjects(values: ConstructionProject[]) { this.projects = values; },
  };
  const networkState = { routes: [] as RouteLine[], stations: [] as Station[], depots: [] as Depot[], transfers: [] as unknown[] };
  const operationsState = { fleets: [] as Array<{ routeId: string; sets: number }>, services: [] as unknown[], expressConfigs: [] as unknown[] };
  const financeState = { economy: { cash: 10_000, constructionSpent: 0 } };
  const latLng = (lat: number, lng: number) => ({ lat, lng });
  const context = createContext({
    // 국비 보조 없음(보조금은 tests/constructionSubsidy.test.ts에서 따로 검사)
    subsidizedCost: (cost: number) => cost, constructionSubsidyRate: () => 0, constructionSubsidy: () => 0,
    // 땅값·예타 보조는 tests/planFeasibility.test.ts, tests/landCost.test.ts에서 따로 검사한다. 여기서는 지수 0(토지비 없음)으로 본다.
    planLandIndex: () => 0, planSubsidyRate: options.subsidy ?? (() => 0),
    planPayableCost: (plan: ConstructionPlan, cost: number) => payableConstructionCost(cost, (options.subsidy ?? (() => 0))(plan)),
    segmentCostWithLand, reconcilePlanProcedure,
    roundCoord: (value: number) => Math.round(value * 1_000_000) / 1_000_000,
    structuredClone, Date, Error, console: { error: (error: unknown) => errors.push(error) },
    constructionState, networkState, financeState, operationsState,
    // 기지 운영 판정은 main.ts 밖(domain)의 실제 함수를 그대로 쓴다.
    isDepotOperational,
    metaState: { current: { mode: "sandbox", cityId: "seoul", difficulty: "normal" }, patch: noop },
    // 대부분의 시험은 계획 전환 기하·공사 단계만 본다. 소유권 중단 시험은 실제 헬퍼를 넘겨 확인한다.
    planConversionRegionWarning: options.planConversionRegionWarning ?? (() => null),
    analysisStateOwner: { current: { dayIndex: 0 } },
    baseConstructionDaysPerKm: 95, bridgeConstructionDays: 60, tunnelConstructionDays: 90,
    stationConstructionCost, transferConstructionCost,
    calculatePlanConversionCost, filterValidPlanConnections, coordinatesEqual, stableEntityId, addStagedPlanSegments, isValidConstructionStatusTransition, mergeLineExtension, normalizeTrainType,
    resolvePlanConnectionEndpoint, resolvePlanConnectionRouteId, findNearestConnectionStation, mergeRouteGeometry, normalizeConnectionPolyline, polylineLengthMeters,
    completeConnectionBlueprint, transitionBlueprint, extensionAttachesToLine,
    getConnectionBlueprintRuntime: () => ({
      entityIds: new Set([...networkState.routes.map((route) => route.id), ...networkState.stations.map((station) => station.id), ...networkState.depots.map((depot) => depot.id)]),
      routeIds: new Set(networkState.routes.map((route) => route.id)),
      depotIds: new Set(networkState.depots.map((depot) => depot.id)),
      transfers: [], physicalConnections: [], depotAccess: [], crossings: [], graphVersion: 0,
    }),
    cleanupTransferData: noop, mergeDuplicateStations: (stations: Station[]) => stations, mergeExpressConfigs: () => [],
    transitRouterCache: { invalidate: noop },
    pendingStationNameTargets: new Map(), planConversionsInFlight: new Set(),
    // 계획 전환 뒤 같은 이름 알림은 이름 흐름 컨트롤러가 맡는다(여기서는 알림 없음).
    stationNamingFlow: { describeNameConflict: () => null, revealNameConflict: noop },
    dedupeById: <T extends { id: string }>(values: T[]) => Array.from(new Map(values.map((value) => [value.id, value])).values()),
    L: { latLng }, map: { distance: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 100_000 },
    getActivePlan: () => constructionState.plans[0], getPlanConversionSelection: () => selection,
    createId: (prefix: string) => `${prefix}-${++sequence}`, usesConstructionTimeline: () => timeline,
    cloneState: () => structuredClone({ constructionState: { plans: constructionState.plans, projects: constructionState.projects }, networkState, financeState }),
    updatePlan: (id: string, update: (value: ConstructionPlan) => ConstructionPlan) => {
      constructionState.plans = constructionState.plans.map((value) => value.id === id ? update(value) : value);
    },
    createStationConstructionProject: (station: Station) => ({
      id: `station-project-${station.id}`, name: station.name, kind: "station", status: "scheduled", routeIds: station.connectedRouteIds,
      stationIds: [station.id], depotIds: [], coordinates: [station.position], startedDay: 0, durationDays: 30,
      elapsedDays: 0, expectedCompletionDay: 30, baseCost: 180, additionalCost: 0, delayDays: 0, events: [],
    }),
    synchronizeGraphReferences: noop, flushStateSave, applyTutorialPlanConversionBoost: noop,
    undoStack: [], redoStack: [], maxHistory: 30, activePlanId: plan.id,
    closePlanConversionDialog: noop, renderPlanConversionSummary: noop, renderPlanningDialog: noop, requestUpdate: noop, showToast: noop, playFeedback: noop,
    renderConstructionManager: noop,
    routePlanningController: { session: null },
    showError: (message: string) => errors.push(message),
    stateRecoveryCoordinator: {
      recover: (before: { constructionState: { plans: ConstructionPlan[]; projects: ConstructionProject[] }; networkState: typeof networkState; financeState: typeof financeState }) => {
        constructionState.plans = before.constructionState.plans;
        constructionState.projects = before.constructionState.projects;
        Object.assign(networkState, before.networkState);
        Object.assign(financeState, before.financeState);
      },
    },
  });
  const names = ["confirmPlanConversion", "groupContiguousPlanSegments", "isPlanFullyConverted", "planHasActiveConstruction", "pruneFinishedPlans", "recalculatePlan", "rebuildRouteGraph", "upsertEqualBranchPattern", "calculateLengthKmPrecise", "findNearestGraphNodeId", "createPlanConstructionProjects", "createStagedPlanConstructionProject", "openConstructionProject", "getOpeningRequirements", "hasRouteGaps", "isRouteOperational", "isStationOperational", "getPlannedExtensionSegments", "getPlannedExtensionCoordinates", "createPlannedRouteBase", "createLineExtensionPayload", "applyPendingLineExtension", "createPendingExtensionProject", "advanceConnectionToConstruction", "resolveConnectionRouteId", "findConnectionStation", "getPhysicalConnectionCoordinates", "appendPhysicalConnectionSegment", "applyCompletedConnectionProject", "closeCompletedRoute", "mergeCompletedConnectionRoutes"];
  runInContext(ts.transpileModule(names.map((name) => declarations.get(name)).join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return {
    constructionState, networkState, financeState, operationsState, errors,
    async convert(segments: string[], station = false, blueprintId = "blueprint") {
      selection = segments.map((assetId) => ({ kind: "segment", assetId, routeId: blueprintId }));
      if (station) selection.push({ kind: "station", assetId: "planned-station", routeId: "" });
      await this.convertEntries(selection);
      expect(errors).toEqual([]);
    },
    async convertEntries(entries: Array<{ kind: string; assetId: string; routeId: string }>) {
      selection = entries;
      await context.confirmPlanConversion();
    },
    requirements(project: ConstructionProject): { met: boolean }[] { return context.getOpeningRequirements(project); },
    isOperational(routeId: string): boolean { return context.isRouteOperational(routeId); },
    async open(projectId: string) {
      await context.openConstructionProject(projectId);
      expect(errors).toEqual([]);
    },
  };
}

describe("staged plan construction through the application entry point", () => {
  it("allows a depot crossed by the selected segment but not by an unselected segment", () => {
    const plan = fixture();
    const depot = { polygon: [[35.004, 126.999], [35.004, 127.001], [35.006, 127.001], [35.006, 126.999]] };
    const point = (x: number, y: number) => ({ x, y, distanceTo: (other: { x: number; y: number }) => Math.hypot(x - other.x, y - other.y) });
    const context = createContext({
      networkState: { routes: [] },
      getActivePlan: () => plan,
      L: {
        latLng: (lat: number, lng: number) => ({ lat, lng }),
        point,
        CRS: { EPSG3857: { project: ({ lat, lng }: { lat: number; lng: number }) => point(lng * 100_000, lat * 100_000) } },
      },
      map: { distance: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 100_000 },
    });
    const names = ["isPlannedDepotBuildable", "findRoutesNearPolygon", "findPlannedRoutesNearPolygon", "routeNearPolygonMeters", "routeTouchesDepotArea", "pointInPolygon", "segmentsIntersect", "pointLineDistance"];
    runInContext(ts.transpileModule(names.map((name) => declarations.get(name)).join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
    const canBuild = (assetId: string) => context.isPlannedDepotBuildable(plan, depot, [{ kind: "segment", routeId: "blueprint", assetId }]);
    expect(canBuild("segment-1")).toBe(true);
    expect(canBuild("segment-2")).toBe(false);
    expect(context.findPlannedRoutesNearPolygon(depot.polygon.map(([lat, lng]) => ({ lat, lng })), 30)).toEqual(["blueprint"]);
  });

  it("adds the next segment to the same route, preserves existing station nodes, and charges each segment once", async () => {
    const app = application();
    await app.convert(["segment-1"], true);
    const firstRoute = app.networkState.routes[0];
    const stationNode = app.networkState.stations[0].routeNodeIds![0];
    expect(app.constructionState.plans[0].routes[0].completedSegmentIds).toEqual(["segment-1"]);
    expect(app.constructionState.plans[0].remainingCost).toBe(200);
    await app.convert(["segment-2"]);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(firstRoute.id);
    expect(app.networkState.routes[0].coordinates).toEqual(positions.slice(0, 3));
    expect(app.networkState.routes[0].constructionCost).toBe(300);
    expect(app.networkState.routes[0].nodes!.some((node) => node.id === stationNode)).toBe(true);
    expect(app.networkState.stations[0].connectedRouteIds).toEqual([firstRoute.id]);
    expect(app.financeState.economy).toEqual({ cash: 9_520, constructionSpent: 480 });
    expect(app.constructionState.plans).toEqual([]);
  });

  it("prepends an earlier segment without replacing the built route or station node identity", async () => {
    const app = application();
    await app.convert(["segment-2"], true);
    const routeId = app.networkState.routes[0].id;
    const stationNode = app.networkState.stations[0].routeNodeIds![0];
    await app.convert(["segment-1"]);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(routeId);
    expect(app.networkState.routes[0].coordinates).toEqual(positions.slice(0, 3));
    expect(app.networkState.routes[0].nodes!.find((node) => coordinatesEqual(node.position, positions[1]))!.id).toBe(stationNode);
  });

  it("does not charge or construct already completed selections when a confirmation is repeated", async () => {
    const app = application();
    await app.convert(["segment-1"], true);
    const spending = app.financeState.economy.constructionSpent;
    const routeId = app.networkState.routes[0].id;
    await app.convert(["segment-1"], true);
    expect(app.financeState.economy.constructionSpent).toBe(spending);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(routeId);
    expect(app.networkState.stations).toHaveLength(1);
  });

  it("ignores a second confirmation while the first conversion is awaiting durable save", async () => {
    let release!: () => void;
    let entered!: () => void;
    const saveGate = new Promise<void>((resolve) => { release = resolve; });
    const saveStarted = new Promise<void>((resolve) => { entered = resolve; });
    const app = application(fixture(), false, async () => { entered(); await saveGate; });
    const first = app.convert(["segment-1"], true);
    await saveStarted;
    const routeId = app.networkState.routes[0].id;
    await app.convert(["segment-2"]);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.financeState.economy.constructionSpent).toBe(280);
    expect(app.constructionState.plans[0].routes[0].completedSegmentIds).toEqual(["segment-1"]);
    release();
    await first;
    await app.convert(["segment-2"]);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(routeId);
    expect(app.financeState.economy.constructionSpent).toBe(480);
  });

  it("keeps disconnected selected sections in one route without building a line across the unselected gap", async () => {
    const app = application(fixture(3));
    await app.convert(["segment-1", "segment-3"]);
    expect(app.networkState.routes).toHaveLength(1);
    const route = app.networkState.routes[0];
    expect(app.constructionState.plans[0].routes[0].actualRouteId).toBe(route.id);
    expect(route.constructionCost).toBe(400);
    expect(route.segments!.some((segment) => segment.enabled && coordinatesEqual(segment.coordinates[0], positions[1]) && coordinatesEqual(segment.coordinates.at(-1)!, positions[2]))).toBe(false);
    await app.convert(["segment-2"], true);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(route.id);
    expect(app.networkState.routes[0].coordinates).toEqual(positions.slice(0, 4));
    expect(app.networkState.routes[0].constructionCost).toBe(600);
  });

  it("creates a second construction project for the remaining section while keeping one actual route", async () => {
    const app = application(fixture(), true);
    await app.convert(["segment-1"]);
    const routeId = app.networkState.routes[0].id;
    app.constructionState.projects = app.constructionState.projects.map((project) => ({ ...project, status: "operating", elapsedDays: project.durationDays }));
    await app.convert(["segment-2"]);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(routeId);
    expect(app.constructionState.projects).toHaveLength(2);
    expect(app.constructionState.projects.every((project) => project.routeIds.includes(routeId))).toBe(true);
    expect(app.constructionState.projects.map((project) => project.baseCost)).toEqual([100, 200]);
    expect(app.constructionState.projects[1].status).toBe("scheduled");
    expect(app.constructionState.projects[1].coordinates).toEqual([positions[1], positions[2]]);
    expect(app.networkState.routes[0].coordinates).toEqual([positions[0], positions[1]]);
    expect(app.isOperational(routeId)).toBe(true);

    // Pending additions must survive a serialized save, without relying on the live plan object.
    const persisted = JSON.parse(JSON.stringify({ routes: app.networkState.routes, projects: app.constructionState.projects }));
    app.networkState.routes = persisted.routes;
    app.constructionState.projects = persisted.projects.map((project: ConstructionProject, index: number) => index === 1 ? { ...project, status: "opening-ready" } : project);
    app.networkState.stations = [{ id: "actual-station", name: "역", position: positions[1], connectedRouteIds: [routeId], demand: 10 }];
    app.networkState.depots = [{ id: "actual-depot", name: "기지", polygon: positions.slice(0, 3), areaHa: 1, capacity: 10, maintenanceCost: 1, connectedRouteIds: [routeId], level: 1 }];
    app.operationsState.fleets = [{ routeId, sets: 1 }];
    await app.open(app.constructionState.projects[1].id);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(routeId);
    expect(app.networkState.routes[0].coordinates).toEqual(positions.slice(0, 3));
    expect(app.networkState.routes[0].constructionCost).toBe(300);
    expect(app.constructionState.projects.every((project) => project.status === "operating")).toBe(true);
    await app.open(app.constructionState.projects[1].id);
    expect(app.networkState.routes[0].constructionCost).toBe(300);
  });

  it("adds a planned branch to the built route without replacing the trunk or its station junction", async () => {
    const plan = fixture(3);
    const design = plan.routes[0];
    const branchEnd: [number, number] = [35.01, 127.01];
    design.coordinates = positions.slice(0, 3);
    design.segments[2] = { ...design.segments[2], coordinates: [positions[1], branchEnd], fromNodeId: "planned-node-1", toNodeId: "planned-branch-end" };
    design.branches = [{ branchId: "planned-branch", junctionNodeId: "planned-node-1", segmentIds: ["segment-3"] }];
    const app = application(plan);
    await app.convert(["segment-1", "segment-2"], true);
    const routeId = app.networkState.routes[0].id;
    const stationNodeId = app.networkState.stations[0].routeNodeIds![0];
    await app.convert(["segment-3"]);
    expect(app.networkState.routes).toHaveLength(1);
    const route = app.networkState.routes[0];
    expect(route.id).toBe(routeId);
    expect(route.coordinates).toEqual(positions.slice(0, 3));
    expect(route.branches).toHaveLength(1);
    expect(route.branches![0].junctionNodeId).toBe(stationNodeId);
    expect(route.nodes!.find((node) => node.id === stationNodeId)!.kind).toBe("branch");
    expect(route.nodes!.some((node) => coordinatesEqual(node.position, branchEnd))).toBe(true);
    expect(route.branches![0].segmentIds.every((id) => route.segments!.some((segment) => segment.id === id && segment.enabled))).toBe(true);
    expect(route.constructionCost).toBe(600);
  });

  it("resolves a chained extension to the original route after its parent is built in two stages", async () => {
    const plan = fixture(3);
    const parent = plan.routes[0];
    const child = structuredClone(parent);
    child.id = "child-blueprint";
    child.parentBlueprintId = parent.id;
    child.rootLineId = parent.id;
    child.targetLineId = parent.id;
    child.operationKind = "extension";
    child.segments = child.segments.map((segment) => ({ ...segment, id: `child-${segment.id}` }));
    parent.coordinates = positions.slice(0, 3);
    parent.segments = parent.segments.slice(0, 2);
    plan.routes.push(child);
    const app = application(plan);
    await app.convert(["segment-1"], true);
    const rootId = app.networkState.routes[0].id;
    await app.convert(["segment-2"]);
    expect(app.constructionState.plans[0].routes[0].actualRouteId).toBe(rootId);
    await app.convert(child.segments.map((segment) => segment.id), false, child.id);
    expect(app.networkState.routes).toHaveLength(1);
    expect(app.networkState.routes[0].id).toBe(rootId);
    expect(app.networkState.routes[0].coordinates).toEqual(positions.slice(0, 4));
    expect(app.networkState.stations[0].connectedRouteIds).toEqual([rootId]);
  });

  it("builds an edited sibling extension on its own route and merges it through the drawn connection", async () => {
    const plan = siblingExtensionFixture();
    const app = application(plan);
    await app.convertEntries([
      ...plan.routes.flatMap((route) => route.segments.map((segment) => ({ kind: "segment", assetId: segment.id, routeId: route.id }))),
      { kind: "connection", assetId: "connection", routeId: "" },
    ]);
    expect(app.errors).toEqual([]);
    expect(app.networkState.routes).toHaveLength(1);
    const route = app.networkState.routes[0];
    const parentTip: [number, number] = [35.185539, 126.932981];
    const attachedOuter: [number, number] = [35.188575, 126.932793];
    const detachedStart: [number, number] = [35.188122, 126.932568];
    const detachedOuter: [number, number] = [35.185994, 126.931501];
    expect(route.coordinates).toEqual([[35.18, 126.93], parentTip, attachedOuter, detachedStart, detachedOuter]);
    expect(route.segments!.map((segment) => [segment.coordinates[0], segment.coordinates.at(-1)!])).toEqual([
      [[35.18, 126.93], parentTip],
      [parentTip, attachedOuter],
      [attachedOuter, detachedStart],
      [detachedStart, detachedOuter],
    ]);
    expect(app.constructionState.plans[0].connections![0].status).toBe("completed");
    expect(app.constructionState.plans[0].routes.find((planned) => planned.id === "detached")!.actualRouteId).toBe(route.id);
  });

  it("keeps a child attached to its scheduled parent extension", async () => {
    const plan = siblingExtensionFixture();
    const parent = plan.routes[2];
    const child = structuredClone(plan.routes[1]);
    child.parentBlueprintId = parent.id;
    child.coordinates[0] = child.segments[0].coordinates[0] = parent.coordinates[1];
    plan.routes = [plan.routes[0], parent, child];
    const app = application(plan, true);
    for (const route of plan.routes) await app.convert([route.segments[0].id], false, route.id);
    expect(app.networkState.routes).toHaveLength(1);
    const project = app.constructionState.projects.find(p => p.blueprintId === child.id)!;
    expect(project.pendingExtension?.targetLineId).toBe(app.networkState.routes[0].id);
    expect(project.dependsOnProjectId).toBe(app.constructionState.projects.find(p => p.blueprintId === parent.id)!.id);
  });

  it("permits the merge of detached siblings once both actual endpoints exist", async () => {
    const plan = siblingExtensionFixture();
    const app = application(plan, true);
    await app.convertEntries([
      ...plan.routes.map(route => ({ kind: "segment", assetId: route.segments[0].id, routeId: route.id })),
      { kind: "connection", assetId: "connection", routeId: "" },
    ]);
    expect(app.errors).toEqual([]);
    const merge = app.constructionState.projects.find(p => p.blueprintId === "connection")!;
    expect(app.requirements(merge).every(req => req.met)).toBe(false);
    const parent = app.constructionState.projects.find(p => p.blueprintId === "attached")!;
    const source = app.networkState.routes.find(r => r.id === parent.pendingExtension!.targetLineId)!;
    const built = mergeLineExtension(source, parent.pendingExtension!);
    source.coordinates = built.coordinates;
    source.nodes!.push({ id: "opened-end", position: built.coordinates.at(-1)!, kind: "endpoint" });
    expect(app.requirements(merge).every(req => req.met)).toBe(true);
  });

  it("still rejects a selected connection when its blueprint endpoint was not built", async () => {
    const plan = siblingExtensionFixture();
    const app = application(plan);
    await app.convertEntries([
      { kind: "segment", assetId: "segment-root", routeId: "blueprint" },
      { kind: "segment", assetId: "segment-attached", routeId: "attached" },
      { kind: "connection", assetId: "connection", routeId: "" },
    ]);
    expect(app.errors.some((error) => error instanceof Error && error.message === "Planned connection endpoint no longer matches the built line.")).toBe(true);
    expect(app.networkState.routes).toEqual([]);
    expect(app.constructionState.plans[0].connections![0].status).toBe("draft");
  });

  it("aborts the whole conversion when the selected branch enters an unowned region", async () => {
    const plan = fixture(1);
    const start: [number, number] = [37.5665, 126.978];
    const bucheon: [number, number] = [37.464, 126.796];
    plan.routes[0].coordinates = [start, bucheon];
    plan.routes[0].segments[0].coordinates = [start, bucheon];
    const realRegionWarning = (sourcePlan: ConstructionPlan, selection: Array<{ kind: string; assetId: string; routeId: string }>) => {
      const violation = planConversionRegionViolation("seoul", sourcePlan, selection, ["seoul"]);
      const message = describeRegionAccessViolation("seoul", ["seoul"], violation);
      return message ? { code: "unsupported-area", severity: "error", message } : null;
    };
    const app = application(plan, false, async () => {}, { planConversionRegionWarning: realRegionWarning });
    await app.convertEntries([{ kind: "segment", assetId: "segment-1", routeId: "blueprint" }]);
    expect(app.errors.some((error) => typeof error === "string" && error.includes("부천시"))).toBe(true);
    expect(app.networkState.routes).toEqual([]);
    expect(app.constructionState.projects).toEqual([]);
    expect(app.constructionState.plans[0].routes[0].completedSegmentIds).toEqual([]);
  });
});

describe("계획 전환의 국고 보조(예타 통과)", () => {
  const reviewed = (passed: boolean) => ({ ...fixture(2), cityId: "busan" as const, review: { day: 0, assetKey: "", annualRevenue: 0, benefit: 0, cost: 0, bcRatio: 0, passed } });

  it("예타를 통과한 계획은 보조율만큼 덜 내고, 그 보조율을 만든 공사에 기록한다", async () => {
    const app = application(reviewed(true), true, async () => {}, { subsidy: (plan) => (plan.review?.passed ? 0.6 : 0) });
    await app.convert(["segment-1", "segment-2"], true);
    // 구간 100 + 200 과 역 180 = 480억. 부산 국고 보조 60%면 실부담 192억.
    expect(app.financeState.economy.cash).toBeCloseTo(10_000 - 0.4 * 480, 6);
    const planProjects = app.constructionState.projects.filter((project) => project.sourcePlanId === "plan");
    expect(planProjects.length).toBeGreaterThan(0);
    expect(planProjects.every((project) => project.subsidyRate === 0.6)).toBe(true);
  });

  it("예타를 통과하지 못한 계획은 전액을 낸다", async () => {
    const app = application(reviewed(false), true, async () => {}, { subsidy: (plan) => (plan.review?.passed ? 0.6 : 0) });
    await app.convert(["segment-1", "segment-2"], true);
    expect(app.financeState.economy.cash).toBeCloseTo(10_000 - 480, 6);
  });
});
