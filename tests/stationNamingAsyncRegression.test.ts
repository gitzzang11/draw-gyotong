import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { photonToStationNameFeatures, rankStationNameMatches, selectAutomaticStationName, type StationNameMatch } from "../src/stationNaming";
import { describeStationNameConflict, type StationNamePeer } from "../src/stationNameConflicts";
import {
  StationNamingFlowController,
  type NearbyStationNames,
  type StationNamingFlowDependencies,
  type StationNamingTarget,
} from "../src/controllers/stationNamingFlowController";
import type { ConstructionPlan, PlannedStation } from "../src/domain/constructionTypes";
import type { Station } from "../src/domain/networkTypes";

const sourceText = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const sourceFile = ts.createSourceFile("main.ts", sourceText, ts.ScriptTarget.Latest, true);
const declarations = new Map(sourceFile.statements.filter(ts.isFunctionDeclaration)
  .filter((node) => node.name).map((node) => [node.name!.text, node.getText(sourceFile)]));
const noop = () => {};
const position: [number, number] = [35, 127];
const nearestStation = { lat: 35, lon: 127, tags: { railway: "station", name: "가까운역" } };
const fallbackPark = { lat: 35, lon: 127, tags: { leisure: "park", name: "공원" } };
const distanceMeters = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 100_000;

function applicationContext(names: string[], globals: Record<string, unknown> = {}) {
  const context = createContext({
    // 국비 보조 없음(보조금은 tests/constructionSubsidy.test.ts에서 따로 검사)
    subsidizedCost: (cost: number) => cost, constructionSubsidyRate: () => 0, constructionSubsidy: () => 0,
    planLandIndex: () => 0, planSubsidyRate: () => 0, planPayableCost: (_plan: unknown, cost: number) => cost, segmentCostWithLand: (cost: number) => cost,
    structuredClone, console, Date, Error, AbortController, DOMException, URLSearchParams,
    window: { setTimeout, clearTimeout },
    metaState: { current: { cityId: "seoul", slotId: "slot-a", mode: "sandbox" }, patch: noop },
    // 지역 소유권은 tests/regions.test.ts에서 따로 검사한다. 이 시험은 계획 전환·역명 흐름만 본다.
    planConversionRegionWarning: () => null,
    settings: { autoStationNaming: true },
    stationNameLookupCache: new Map(), pendingStationNameTargets: new Map(), planConversionsInFlight: new Set(), selectAutomaticStationName, rankStationNameMatches,
    photonNameTags: ["railway:station", "place:quarter"], photonToStationNameFeatures,
    overpassEndpoints: ["https://primary.test/api/interpreter", "https://secondary.test/api/interpreter"],
    requestStateSave: noop, reconcileMapStations: noop, updateHud: noop,
    reconcileBlueprints: noop, renderPlanningDialog: noop,
    makeUniqueStationName: (name: string) => name,
    L: { latLng: (lat: number, lng: number) => ({ lat, lng }) },
    facilityReadout: {}, setText: noop,
    ...globals,
  });
  const functions = names.map((name) => {
    const declaration = declarations.get(name);
    if (!declaration) throw new Error(`Missing main.ts function: ${name}`);
    return declaration;
  }).join("\n");
  runInContext(ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context;
}

function response(value: unknown) {
  return { ok: true, status: 200, json: async () => value };
}

type FlowHarness = {
  flow: StationNamingFlowController;
  stations: Station[];
  plans: ConstructionPlan[];
  stationNameLookupCache: Map<string, Promise<NearbyStationNames | null>>;
  placeNameMatchCache: Map<string, Promise<StationNameMatch[]>>;
  pendingStationNameTargets: Map<string, { actualStationId?: string }>;
  state: { cityId: string; slotId: string; autoNaming: boolean };
};

function createFlow(
  overrides: Partial<StationNamingFlowDependencies> = {},
  stations: Station[] = [],
  plans: ConstructionPlan[] = [],
): FlowHarness {
  const state = { cityId: "seoul", slotId: "slot-a", autoNaming: true };
  const stationNameLookupCache = new Map<string, Promise<NearbyStationNames | null>>();
  const placeNameMatchCache = new Map<string, Promise<StationNameMatch[]>>();
  const pendingStationNameTargets = new Map<string, { actualStationId?: string }>();
  const flow = new StationNamingFlowController({
    fetch: async () => { throw new Error("network disabled in test"); },
    fetchOverpass: async () => { throw new Error("overpass disabled in test"); },
    setTimeout: (callback, ms) => setTimeout(callback, ms) as unknown as number,
    clearTimeout: (handle) => clearTimeout(handle as unknown as ReturnType<typeof setTimeout>),
    distanceMeters,
    getCityId: () => state.cityId,
    getSlotId: () => state.slotId,
    isAutoNamingEnabled: () => state.autoNaming,
    getStations: () => stations,
    getPlans: () => plans,
    getRoutes: () => [],
    stationNameLookupCache,
    placeNameMatchCache,
    pendingStationNameTargets,
    applyAutomaticName: noop,
    isInspectorOpen: () => false,
    isInspectorShowingStation: () => false,
    isNameFieldFocused: () => false,
    openInspector: noop,
    renderInspector: noop,
    refreshInspectorIfOpen: noop,
    createTransfer: noop,
    showToast: noop,
    ...overrides,
  });
  return { flow, stations, plans, stationNameLookupCache, placeNameMatchCache, pendingStationNameTargets, state };
}

const naming = ["fetchOverpass"];

describe("automatic station naming handles Overpass errors", () => {
  it("uses the Photon fallback when every Overpass server fails", async () => {
    const context = applicationContext(naming, {
      fetch: async (endpoint: string) => {
        if (!endpoint.includes("photon")) return { ok: false, status: 504, json: async () => ({}) };
        const railway = endpoint.includes("osm_tag=railway");
        return response({ features: railway ? [{ geometry: { coordinates: [127, 35] }, properties: { name: "가까운역", osm_key: "railway", osm_value: "station" } }] : [] });
      },
    });
    const { flow } = createFlow({
      fetch: context.fetch,
      fetchOverpass: context.fetchOverpass,
    });
    const match = await flow.findNearbyStationNames(position, []);
    expect(match?.best?.name).toBe("가까운");
    expect(match?.best?.source).toBe("railway");
  });

  it("tries the next server when HTTP 200 contains a runtime timeout instead of accepting fallback names", async () => {
    const requests: Array<{ endpoint: string; query: string }> = [];
    const context = applicationContext(naming, {
      fetch: async (endpoint: string, options: { body: URLSearchParams }) => {
        photonOffline(endpoint);
        const query = options.body.get("data")!;
        requests.push({ endpoint, query });
        if (endpoint.includes("primary") && query.includes('["railway"')) return response({ remark: "runtime error: Query timed out", elements: [] });
        return response({ elements: query.includes('["railway"') ? [nearestStation] : [fallbackPark] });
      },
    });
    const { flow } = createFlow({ fetch: context.fetch, fetchOverpass: context.fetchOverpass });

    const match = await flow.findNearbyStationNames(position, []);

    expect(match?.best?.name).toBe("가까운");
    expect(match?.best?.source).toBe("railway");
    expect(requests).toHaveLength(2);
    expect(requests[1].endpoint).toContain("secondary");
    expect(requests.every((request) => request.query.includes('["railway"'))).toBe(true);
  });

  it("does not retain failed lookups in the name cache and retries the same location", async () => {
    let fail = true;
    let requests = 0;
    const context = applicationContext(naming, {
      fetch: async (endpoint: string) => {
        photonOffline(endpoint);
        requests += 1;
        return response(fail ? { remark: "runtime error: Query ran out of memory", elements: [] } : { elements: [nearestStation] });
      },
    });
    const { flow, stationNameLookupCache } = createFlow({ fetch: context.fetch, fetchOverpass: context.fetchOverpass });

    expect(await flow.findNearbyStationNames(position, [])).toBeNull();
    expect(stationNameLookupCache.size).toBe(0);
    expect(requests).toBe(2);
    fail = false;
    expect((await flow.findNearbyStationNames(position, []))?.best?.source).toBe("railway");
    expect(requests).toBe(3);
  });

  it("caches a legitimate empty railway lookup followed by a successful lower priority place", async () => {
    const requests: string[] = [];
    const context = applicationContext(naming, {
      fetch: async (endpoint: string, options: { body: URLSearchParams }) => {
        photonOffline(endpoint);
        const query = options.body.get("data")!;
        requests.push(query);
        return response({ elements: query.includes('["railway"') ? [] : [fallbackPark] });
      },
    });
    const { flow, stationNameLookupCache } = createFlow({ fetch: context.fetch, fetchOverpass: context.fetchOverpass });

    expect((await flow.findNearbyStationNames(position, []))?.best?.name).toBe("공원");
    expect((await flow.findNearbyStationNames(position, []))?.best?.name).toBe("공원");
    expect(requests).toHaveLength(2);
    expect(stationNameLookupCache.size).toBe(1);
  });

  it.each([
    { remark: "runtime error: Query timed out", elements: [nearestStation] },
    { remark: "runtime error: incomplete result", elements: [] },
    { elements: "invalid collection" },
    {},
    null,
  ])("rejects incomplete or malformed HTTP 200 data and obtains a complete secondary response: %j", async (invalid) => {
    let requests = 0;
    const context = applicationContext(["fetchOverpass"], {
      fetch: async () => response(++requests === 1 ? invalid : { elements: [nearestStation] }),
    });

    const result = await context.fetchOverpass("railway query", new AbortController().signal, 10000);

    expect(result).toEqual({ elements: [nearestStation] });
    expect(requests).toBe(2);
  });

  it("preserves an external cancellation instead of trying another server", async () => {
    let requests = 0;
    const controller = new AbortController();
    const context = applicationContext(["fetchOverpass"], {
      fetch: async () => {
        requests += 1;
        controller.abort();
        throw new DOMException("aborted", "AbortError");
      },
    });

    await expect(context.fetchOverpass("query", controller.signal, 10000)).rejects.toHaveProperty("name", "AbortError");
    expect(requests).toBe(1);
  });
});

function plannedStation(id = "planned-station"): PlannedStation {  return { id, name: "임시 이름", position: [...position], plannedRouteIds: [], actualRouteIds: [], expectedDemand: 0, completed: false };
}

function plan(stations: PlannedStation[]): ConstructionPlan {
  return {
    id: "plan", name: "계획", cityId: "seoul", routes: [], stations, depots: [], transfers: [],
    expectedTotalCost: 180, remainingCost: 180, expectedConstructionDays: 0,
    expectedDemand: 0, expectedRevenue: 0, terrainDifficulty: 0, transferEffect: 0,
    createdAt: 0, priority: "normal", notes: "", status: "draft",
  };
}

function conversionContext(retainPlan = false, initialName = "임시 이름") {
  let completeName!: (names: NearbyStationNames) => void;
  const nameLookup = new Promise<NearbyStationNames>((resolve) => { completeName = resolve; });
  const constructionState = {
    plans: [plan(retainPlan ? [plannedStation(), plannedStation("unbuilt-station")] : [plannedStation()])],
    projects: [],
    replacePlans(values: ConstructionPlan[]) { this.plans = values; },
    replaceProjects(values: unknown[]) { this.projects = values as never[]; },
  };
  constructionState.plans[0].stations[0].name = initialName;
  const networkState: { stations: Station[]; routes: []; depots: [] } = { stations: [], routes: [], depots: [] };
  const revealed: Station[] = [];
  const errors: string[] = [];
  const context = applicationContext([
    "applyAutomaticStationName",
    "confirmPlanConversion", "isPlanFullyConverted", "planHasActiveConstruction", "pruneFinishedPlans",
  ], {
    networkState, constructionState,
    updatePlan: (id: string, updater: (value: ConstructionPlan) => ConstructionPlan) => {
      constructionState.plans = constructionState.plans.map((value) => value.id === id ? updater(value) : value);
    },
    map: { distance: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 100_000 },
    getActivePlan: () => constructionState.plans[0],
    getPlanConversionSelection: () => [{ kind: "station", routeId: "", assetId: "planned-station" }],
    calculatePlanConversionCost: () => 180,
    cloneState: () => structuredClone({ plans: constructionState.plans, stations: networkState.stations }),
    financeState: { economy: { cash: 1000, constructionSpent: 0 } },
    createId: () => "actual-station", usesConstructionTimeline: () => false,
    findRoutesNearLatLng: () => [], findNearestGraphNodeId: () => undefined,
    recalculatePlan: (value: ConstructionPlan) => value,
    synchronizeGraphReferences: noop, flushStateSave: async () => {},
    undoStack: [], redoStack: [], maxHistory: 30, activePlanId: "plan",
    closePlanConversionDialog: noop, requestUpdate: noop, showToast: noop, playFeedback: noop,
    showError: (message: string) => errors.push(message), stateRecoveryCoordinator: { recover: noop },
    requestStateSave: noop, reconcileMapStations: noop, updateHud: noop,
    reconcileBlueprints: noop, renderPlanningDialog: noop,
  });
  const { flow } = createFlow({
    getStations: () => networkState.stations,
    getPlans: () => constructionState.plans,
    getCityId: () => context.metaState.current.cityId,
    getSlotId: () => context.metaState.current.slotId,
    isAutoNamingEnabled: () => context.settings.autoStationNaming,
    pendingStationNameTargets: context.pendingStationNameTargets,
    applyAutomaticName: context.applyAutomaticStationName,
  });
  flow.findNearbyStationNames = async () => nameLookup;
  flow.revealNameConflict = (station: Station) => { revealed.push(station); };
  context.stationNamingFlow = flow;
  const refinements: Promise<void>[] = [];
  const originalRefine = flow.refineAutomaticStationName.bind(flow);
  flow.refineAutomaticStationName = (target: StationNamingTarget) => {
    const refinement = originalRefine(target);
    refinements.push(refinement);
    return refinement;
  };
  flow.refineAutomaticStationName({ kind: "planned", id: "planned-station", planId: "plan", initialName });
  const finishLookup = async () => {
    completeName({ best: { name: "공항", source: "railway", distanceMeters: 10 }, candidates: [{ name: "공항", source: "railway", distanceMeters: 10 }], placesFetched: true });
    await Promise.all(refinements);
  };
  return { context, flow, constructionState, networkState, errors, finishLookup, revealed };
}

function namingRefineContext(stations: Station[], nearby: NearbyStationNames, placeMatches: StationNameMatch[] = []) {
  const networkState = { stations, routes: [], depots: [] };
  const context = applicationContext(["applyAutomaticStationName"], {
    networkState,
    constructionState: { plans: [], projects: [], replacePlans: noop },
    requestStateSave: noop, reconcileMapStations: noop, updateHud: noop,
    reconcileBlueprints: noop, renderPlanningDialog: noop,
    updatePlan: noop,
    map: { distance: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 100_000 },
  });
  const { flow } = createFlow({
    getStations: () => networkState.stations,
    getPlans: () => [],
    applyAutomaticName: context.applyAutomaticStationName,
  });
  flow.findNearbyStationNames = async () => nearby;
  flow.findNearbyPlaceNames = async () => placeMatches;
  context.stationNamingFlow = flow;
  return { context, flow, networkState };
}

describe("automatic station name avoids names already used nearby", () => {
  const station = (id: string, name: string): Station => ({ id, name, position: [...position], demand: 0, connectedRouteIds: [] });
  const match = (name: string, source: StationNameMatch["source"], distanceMeters = 30): StationNameMatch => ({ name, source, distanceMeters });

  it("uses another candidate when the nearest name is already used by a nearby station", async () => {
    const { flow, networkState } = namingRefineContext(
      [station("existing", "시청"), station("target", "임시 이름")],
      { best: match("시청", "railway"), candidates: [match("시청", "railway"), match("광화문", "area", 300)], placesFetched: true },
    );

    await flow.refineAutomaticStationName({ kind: "actual", id: "target", initialName: "임시 이름" });

    expect(networkState.stations.find((item) => item.id === "target")?.name).toBe("광화문");
  });

  it("keeps the automatic name when every candidate is already used nearby", async () => {
    const { flow, networkState } = namingRefineContext(
      [station("existing", "시청"), station("target", "임시 이름")],
      { best: match("시청", "railway"), candidates: [match("시청", "railway")], placesFetched: true },
    );

    await flow.refineAutomaticStationName({ kind: "actual", id: "target", initialName: "임시 이름" });

    expect(networkState.stations.find((item) => item.id === "target")?.name).toBe("시청");
  });

  it("uses area names when the railway name gets taken while the lookup is pending", async () => {
    const { flow, networkState } = namingRefineContext(
      [station("existing", "시청"), station("target", "임시 이름")],
      { best: match("시청", "railway"), candidates: [match("시청", "railway")], placesFetched: false },
      [match("광화문", "area", 300)],
    );

    await flow.refineAutomaticStationName({ kind: "actual", id: "target", initialName: "임시 이름" });

    expect(networkState.stations.find((item) => item.id === "target")?.name).toBe("광화문");
  });

  it("renames every member when the named station became part of a transfer", async () => {
    const { flow, networkState } = namingRefineContext(
      [
        { ...station("existing", "시청"), transferGroupId: "transfer-1" },
        { ...station("target", "임시 이름"), transferGroupId: "transfer-1" },
      ],
      { best: match("광화문", "area", 200), candidates: [match("광화문", "area", 200)], placesFetched: true },
    );

    await flow.refineAutomaticStationName({ kind: "actual", id: "target", initialName: "임시 이름" });

    expect(networkState.stations.map((item) => item.name)).toEqual(["광화문", "광화문"]);
  });
});

describe("pending planned station name lookup during construction", () => {
  it("follows the actual station after its legacy planned name prefix is stripped", async () => {
    const { context, networkState, errors, finishLookup } = conversionContext(false, "계획 임시 이름");
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    expect(networkState.stations[0].name).toBe("임시 이름");

    await finishLookup();

    expect(networkState.stations[0].name).toBe("공항");
    expect(context.pendingStationNameTargets.size).toBe(0);
  });

  it("returns a pending name to the restored blueprint when saving the conversion fails", async () => {
    const { context, constructionState, networkState, errors, finishLookup } = conversionContext();
    context.console = { error: noop };
    let saveAttempts = 0;
    context.flushStateSave = async () => {
      if (++saveAttempts === 1) throw new Error("disk full");
    };
    context.stateRecoveryCoordinator = {
      recover(snapshot: { plans: ConstructionPlan[]; stations: Station[] }) {
        constructionState.replacePlans(structuredClone(snapshot.plans));
        networkState.stations = structuredClone(snapshot.stations);
      },
    };
    await context.confirmPlanConversion();
    expect(errors).toHaveLength(1);
    expect(networkState.stations).toHaveLength(0);
    expect(constructionState.plans[0].stations[0].completed).toBe(false);

    await finishLookup();

    expect(constructionState.plans[0].stations[0].name).toBe("공항");
    expect(networkState.stations).toHaveLength(0);
    expect(context.pendingStationNameTargets.size).toBe(0);
  });

  it("still transfers a shared lookup after duplicate refinement requests and clears pending records", async () => {
    const { context, flow, networkState, errors, finishLookup } = conversionContext();
    flow.refineAutomaticStationName({ kind: "planned", id: "planned-station", planId: "plan", initialName: "임시 이름" });
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);

    await finishLookup();

    expect(networkState.stations[0].name).toBe("공항");
    expect(context.pendingStationNameTargets.size).toBe(0);
  });

  it.each([false, true])("applies the pending result to the actual station when the source plan remains: %s", async (retainPlan) => {
    const { context, constructionState, networkState, errors, finishLookup } = conversionContext(retainPlan);

    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    expect(constructionState.plans).toHaveLength(retainPlan ? 1 : 0);
    expect(networkState.stations[0].name).toBe("임시 이름");
    await finishLookup();

    expect(networkState.stations[0].name).toBe("공항");
    if (retainPlan) expect(constructionState.plans[0].stations[0].name).toBe("공항");
  });

  it.each([false, true])("preserves a manual actual station rename after conversion when the source plan remains: %s", async (retainPlan) => {
    const { context, networkState, errors, finishLookup } = conversionContext(retainPlan);
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    networkState.stations[0] = { ...networkState.stations[0], name: "사용자 역명" };

    await finishLookup();

    expect(networkState.stations[0].name).toBe("사용자 역명");
  });

  it("preserves a manually named blueprint when the same lookup completes after conversion", async () => {
    const { context, constructionState, networkState, errors, finishLookup } = conversionContext(true);
    constructionState.plans[0].stations[0].name = "사용자 계획명";
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);

    await finishLookup();

    expect(networkState.stations[0].name).toBe("사용자 계획명");
    expect(constructionState.plans[0].stations[0].name).toBe("사용자 계획명");
  });

  it("does not resurrect a deleted actual station when a pending result arrives", async () => {
    const { context, networkState, errors, finishLookup } = conversionContext();
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    networkState.stations = [];

    await finishLookup();

    expect(networkState.stations).toEqual([]);
  });

  it.each(["slotId", "cityId"])("does not rename a station in a different game after %s changes", async (key) => {
    const { context, networkState, errors, finishLookup } = conversionContext();
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    context.metaState.current[key] = key === "slotId" ? "slot-b" : "busan";

    await finishLookup();

    expect(networkState.stations[0].name).toBe("임시 이름");
  });

  it("does not apply an old position's lookup after the actual station moves", async () => {
    const { context, networkState, errors, finishLookup } = conversionContext();
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    networkState.stations[0] = { ...networkState.stations[0], position: [36, 128] };

    await finishLookup();

    expect(networkState.stations[0].name).toBe("임시 이름");
  });

  it("preserves the converted name when automatic naming is disabled during the lookup", async () => {
    const { context, networkState, errors, finishLookup } = conversionContext();
    await context.confirmPlanConversion();
    expect(errors).toEqual([]);
    context.settings.autoStationNaming = false;

    await finishLookup();

    expect(networkState.stations[0].name).toBe("임시 이름");
    expect(context.pendingStationNameTargets.size).toBe(0);
  });

  it("reveals a station built from the plan when its name duplicates a nearby station", async () => {
    const { context, networkState, errors, revealed } = conversionContext();
    networkState.stations = [{ id: "existing", name: "임시 이름", position: [...position], demand: 0, connectedRouteIds: [] }];

    await context.confirmPlanConversion();

    expect(errors).toEqual([]);
    expect(revealed.map((station) => station.name)).toEqual(["임시 이름"]);
    expect(revealed[0].id).not.toBe("existing");
  });
});

describe("same-name station notice", () => {
  const routes = [
    { id: "line-1", name: "1호선" },
    { id: "line-2", name: "2호선" },
  ];
  const station = (id: string, name: string, routeIds: string[], at: [number, number], transferGroupId?: string): Station =>
    ({ id, name, position: at, demand: 0, connectedRouteIds: routeIds, transferGroupId });

  function describeConflict(stations: Station[], stationId: string) {
    return describeStationNameConflict({
      station: stations.find((item) => item.id === stationId) as StationNamePeer & Station,
      peers: stations,
      routes,
      distance: distanceMeters,
    });
  }

  it("offers a transfer with the nearest same-name station on another line", () => {
    const stations = [
      station("a", "시청", ["line-1"], [35, 127]),
      station("b", "시청", ["line-2"], [35.0006, 127]),
    ];

    const conflict = describeConflict(stations, "a");

    expect(conflict?.canTransfer).toBe(true);
    expect(conflict?.targetStationId).toBe("b");
    expect(conflict?.title).toContain("1곳");
    expect(conflict?.detail).toBe("2호선 · 시청역");
  });

  it("explains why same-line stations cannot be joined as a transfer", () => {
    const stations = [
      station("a", "시청", ["line-1"], [35, 127]),
      station("b", "시청", ["line-1"], [35.0006, 127]),
    ];

    const conflict = describeConflict(stations, "a");

    expect(conflict?.canTransfer).toBe(false);
    expect(conflict?.reason).toContain("같은 노선");
  });

  it("says nothing for stations already in one transfer group", () => {
    const stations = [
      station("a", "시청", ["line-1"], [35, 127], "transfer-1"),
      station("b", "시청", ["line-2"], [35.0006, 127], "transfer-1"),
    ];

    expect(describeConflict(stations, "a")).toBeNull();
  });
});

function photonOffline(endpoint: string) {
  if (endpoint.includes("photon")) throw new Error("photon offline");
}

