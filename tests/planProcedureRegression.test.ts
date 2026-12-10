import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import type { ConstructionPlan, PlannedRoute } from "../src/domain/constructionTypes";
import { stationConstructionCost, transferConstructionCost } from "../src/domain/economyConfig";
import { directBuildCost, planLandIndexOn, segmentCostWithLand } from "../src/domain/landCost";
import { copyConstructionPlan } from "../src/domain/planCopy";
import { evaluatePlanReview, plannedStationRiders, planAssetKey, reconcilePlanProcedure, stripPlanProcedure, type PlanReview } from "../src/domain/planFeasibility";
import { filterValidPlanConnections } from "../src/domain/planConversion";
import { normalizeExtensionChains } from "../src/domain/extensionChain";
import { validateSharedGameBundle } from "../src/shareBundle";
import { getDemandPeriod } from "../src/demandModel";
import { createNationalDemandZonesForStations, demandSourceAt, isNationalPopulationReady, loadNationalPopulationGrid } from "../src/populationDensity";

const sourceText = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const sourceFile = ts.createSourceFile("main.ts", sourceText, ts.ScriptTarget.Latest, true);
const declarations = new Map(sourceFile.statements.filter(ts.isFunctionDeclaration)
  .filter((node) => node.name).map((node) => [node.name!.text, node.getText(sourceFile)]));
const noop = () => {};

// main.ts 함수를 그대로 실행한다. 나머지 전역은 시험에 필요한 만큼만 넣는다.
function harness(names: string[], globals: Record<string, unknown>) {
  let sequence = 0;
  const context = createContext({
    console, Date, Error, Promise, structuredClone,
    gameVersion: "0.4.0", cityDataVersion: "korea-cities-1",
    createId: (prefix: string) => `${prefix}-new-${++sequence}`,
    reconcilePlanProcedure, segmentCostWithLand, filterValidPlanConnections, copyConstructionPlan, stripPlanProcedure,
    validateSharedGameBundle, normalizeExtensionChains, directBuildCost, planLandIndexOn,
    stationConstructionCost, transferConstructionCost, baseConstructionDaysPerKm: 95,
    planPayableCost: (_plan: unknown, cost: number) => cost,
    ...globals,
  });
  const source = names.map((name) => {
    const declaration = declarations.get(name);
    if (!declaration) throw new Error(`Missing main.ts function: ${name}`);
    return declaration;
  }).join("\n");
  runInContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context;
}

const start: [number, number] = [35, 127];
const end: [number, number] = [35.01, 127];

function plan(): ConstructionPlan {
  const route: PlannedRoute = {
    id: "line", name: "1호선", color: "#123456", coordinates: [start, end], trainType: "light",
    segments: [{
      id: "segment", fromNodeId: "node-a", toNodeId: "node-b", coordinates: [start, end], lengthKm: 1, constructionCost: 100,
      constructionMode: "bridge", enabled: true, terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
    }],
    completedSegmentIds: [], expectedCost: 100, constructionDays: 1, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0,
  };
  return {
    id: "plan", name: "1호선 계획", cityId: "seoul", routes: [route],
    stations: [{ id: "station", name: "A", position: start, plannedRouteIds: [route.id], actualRouteIds: [], expectedDemand: 0, completed: false }],
    depots: [], transfers: [], expectedTotalCost: 100, remainingCost: 100, expectedConstructionDays: 1, expectedDemand: 0,
    expectedRevenue: 0, terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "", status: "draft",
  };
}

describe("share export of a plan with procedure records", () => {
  it("exports a reviewed and announced plan that the import accepts and recalculates", () => {
    const base = plan();
    const live = reconcilePlanProcedure({
      ...base,
      review: { day: 3, assetKey: planAssetKey(base), annualRevenue: 10, annualOperatingCost: 2, benefit: 1, cost: 100, bcRatio: 0.01, passed: false },
      announcement: { day: 4, landIndex: 1.02, assetKey: planAssetKey(base) },
    });
    const exporter = harness(["buildRouteDesignShareData", "validateShareBundle"], {
      constructionState: { plans: [live] }, metaState: { current: { cityId: "seoul" } },
      networkState: { routes: [], stations: [], depots: [] },
    });
    const diagram = {
      kind: "metro-diagram", shareId: "diagram", gameVersion: "0.4.0", cityDataVersion: "korea-cities-1", requiredExtensions: [], cityId: "seoul", generatedAt: 0,
      network: { title: "Fixture", cityName: "Seoul", generatedAt: 0, routeCount: 0, stationCount: 0 },
      routes: [], stations: [],
    };
    const bundle = {
      kind: "draw-gyotong-share", shareId: "share", gameVersion: "0.4.0", cityDataVersion: "korea-cities-1", requiredExtensions: [],
      diagram, routeDesign: exporter.buildRouteDesignShareData(),
    };

    const validated = exporter.validateShareBundle(bundle);
    expect(validated.ok, validated.error).toBe(true);

    const importer = harness(["cloneImportedPlan", "recalculatePlan", "planLandIndex"], {
      metaState: { current: { cityId: "seoul", mode: "sandbox" } }, financeState: { economy: { cash: 0 } },
      analysisStateOwner: { current: { dayIndex: 0 } }, createPlanRecord: () => ({}),
    });
    const imported = importer.cloneImportedPlan(validated.bundle!.routeDesign.plans[0]) as ConstructionPlan;
    expect(imported.review).toBeUndefined();
    expect(imported.announcement).toBeUndefined();
    expect(imported.stations[0].developmentIndex ?? 0).toBe(0);
  });
});

describe("plan load uses the saved analysis day", () => {
  it("recalculates land cost at the saved day, not the day before the save is loaded", () => {
    const route = plan().routes[0];
    const savedPlan = { ...plan(), stations: [], routes: [route] };
    const constructionState = { plans: [] as ConstructionPlan[], planGroups: [], projects: [], replacePlanGroups(value: unknown[]) { this.planGroups = value as never; }, replacePlans(value: ConstructionPlan[]) { this.plans = value; }, replaceProjects(value: unknown[]) { this.projects = value as never; } };
    const context = harness(["applyState", "normalizePlanState", "recalculatePlan", "planLandIndex"], {
      migrateGameSave: (state: unknown) => state,
      createDefaultMeta: () => ({}),
      metaState: { current: { cityId: "seoul", mode: "sandbox" }, replace: noop },
      cityConfigs: { seoul: {} },
      normalizeOwnedRegionIds: () => [],
      networkState: { routes: [], replace: noop },
      calculateDepotMaintenance: () => 0,
      demandState: { demandZones: [], stationDemandStates: [], passengerGroups: [] },
      demandRuntimeCache: { invalidate: noop },
      constructionState,
      diagramStateOwner: { replace: noop },
      analysisStateOwner: { current: { dayIndex: 0 } },
      normalizeAnalysisState: (value: { dayIndex: number }) => value,
      financeState: { economy: { cash: 1_000_000 } },
      normalizeStatisticsState: (value: unknown) => value,
      normalizeConstructionProjects: (value: unknown[] | undefined) => value ?? [],
      newsEventState: { replace: noop },
      normalizeNewsEvents: (value: unknown) => value,
      operationsState: { fleets: [], services: [], expressConfigs: [] },
      normalizeOperatingService: (value: unknown) => value,
      migrateLegacyFleetsToOperatingServices: noop,
      loanState: { replace: noop },
      loanTermMonths: 240,
      defaultEconomy: {},
      transitRouterCache: { invalidate: noop },
      congestionRuntimeState: { reset: noop },
      synchronizeGraphReferences: noop,
      ensureOwnedRegionGeometry: () => Promise.resolve(),
      renderRegionLayer: noop,
      createPlanRecord: () => ({}),
      splitPlanIntoGroup: (value: ConstructionPlan) => ({ plans: [value] }),
      planGroupKey: noop,
      isDefaultPlanName: () => false,
    });
    context.applyState({
      analysisState: { dayIndex: 400 }, plans: [savedPlan], planGroups: [], constructionProjects: [],
      routes: [], stations: [], depots: [], economy: {},
    } as never);

    const loaded = constructionState.plans[0];
    expect(loaded.expectedTotalCost).toBeCloseTo(100 * (1 + 0.0786 * 1.0402 ** (400 / 365)), 6);
  });
});

describe("direct build edit cost includes the land term", () => {
  const editHarness = (cash: number) => harness(["updateEditCostPreview", "stageLiveEditDraft", "calculateEditCostDelta", "directBuildTotal"], {
    L: { latLng: (lat: number, lng: number) => ({ lat, lng }) },
    networkState: { routes: [{ id: "r", lengthKm: 10 }] },
    calculateLengthKmPrecise: () => 12,
    baseCostPerKm: 1000,
    cityConfigs: { seoul: { constructionMultiplier: 1 } },
    difficultyConfigs: { normal: { costMultiplier: 1 } },
    metaState: { current: { cityId: "seoul", mode: "career", difficulty: "normal" } },
    planningMode: false,
    analysisStateOwner: { current: { dayIndex: 730 } },
    financeState: { economy: { cash } },
    subsidizedCost: (cost: number) => cost * 0.6,
    formatCost: (value: number) => String(value),
    formatSignedCost: (value: number) => String(value),
    setText: (element: { text?: string }, value: string) => { element.text = value; },
    costReadout: {}, facilityReadout: {},
    constructionDraft: null,
    analyzeConstruction: () => ({ mountainCost: 0, riverCost: 0, riverCrossings: [], warnings: [], durationDays: 0, baseCost: 0, totalCost: 0 }),
    renderConstructionPanel: noop,
    baseConstructionDaysPerKm: 95,
  });
  const landed = (physical: number) => physical * (1 + 0.0786 * 1.0402 ** 2);

  it("the live cost readout adds the land term at the current index", () => {
    const context = editHarness(1_000_000);
    context.updateEditCostPreview("r", [[35, 127], [35.1, 127]]);
    expect(Number((context.costReadout as { text: string }).text)).toBeCloseTo(landed(2000), 6);
  });

  it("the funds check uses the landed total, so a land term can make a route unaffordable", () => {
    // 물리 공사비 2,000억 → 국비 40%: 물리 기준 1,200억은 낼 수 있지만 토지비를 더한 1,302억은 못 낸다.
    const context = editHarness(1_250);
    context.stageLiveEditDraft({ routeId: "r" }, [[35, 127], [35.1, 127]]);
    const warnings = (context.constructionDraft as { analysis: { warnings: Array<{ code: string }> } }).analysis.warnings;
    expect(warnings.map((warning) => warning.code)).toEqual(["insufficient-funds"]);
  });
});

describe("예타 제출은 전국 인구 격자를 기다린다", () => {
  // 부산역은 서울 도시 수요 그리드 밖이라 전국 격자가 필요하다. 이 시험 파일에서 처음 실행되는 제출이어야 격자가 아직 없다.
  const busan: [number, number] = [35.1796, 129.0756];
  const seoul: [number, number] = [37.5665, 126.978];
  const submit = (station: [number, number], overrides: Record<string, unknown> = {}) => {
    const base = plan();
    const planWithStation = { ...base, expectedTotalCost: 500, stations: [{ ...base.stations[0], position: station }] };
    const recorded: { review?: PlanReview } = {};
    const errors: string[] = [];
    const store = { plans: [planWithStation] };
    const context = harness(["submitActivePlanReview", "planNeedsNationalGrid", "planDemandZones", "pendingPlanStations", "estimatePlanStationRiders", "withStationProvinceDemandScope"], {
      constructionState: store,
      getActivePlan: () => store.plans[0],
      updatePlan: (_id: string, updater: (item: ConstructionPlan) => ConstructionPlan) => { recorded.review = updater(store.plans[0]).review; },
      showError: (message: string) => errors.push(message),
      pushHistory: noop,
      finishPlanProcedureChange: noop,
      console: { warn: noop },
      planAssetKey, plannedStationRiders, evaluatePlanReview,
      estimateAnnualRevenue: (dailyRiders: number) => dailyRiders * 0.1,
      metaState: { current: { cityId: "seoul" } },
      cityConfigs: { seoul: { demandMultiplier: 1 } },
      demandState: { demandZones: [] },
      getDemandStationInputs: () => [],
      analysisStateOwner: { current: { dayIndex: 0 } },
      simulationRuntimeState: { clockMinutes: 600 },
      getDemandPeriod, demandSourceAt, isNationalPopulationReady, loadNationalPopulationGrid, createNationalDemandZonesForStations,
      ...overrides,
    });
    return { context, recorded, errors, store };
  };

  it("waits for the national grid, then counts the planned station's riders", async () => {
    expect(isNationalPopulationReady()).toBe(false);
    const { context, recorded, errors } = submit(busan);
    await context.submitActivePlanReview();
    expect(errors).toEqual([]);
    expect(recorded.review!.annualRevenue).toBeGreaterThan(0);
  });

  it("records no review and reports an error when the national grid fails to load", async () => {
    const { context, recorded, errors } = submit(busan, {
      isNationalPopulationReady: () => false,
      loadNationalPopulationGrid: () => Promise.reject(new Error("offline")),
    });
    await context.submitActivePlanReview();
    expect(recorded.review).toBeUndefined();
    expect(errors).toHaveLength(1);
  });

  it("counts riders from the plan as it is after the grid arrives, not the plan at submit time", async () => {
    // 격자를 받는 사이 계획역이 부산에서 대전으로 옮겨진다. 부산 구역으로 대전역을 세면 승객이 0이 된다.
    const daejeon: [number, number] = [36.3504, 127.3845];
    let ready = false;
    const { context, recorded, errors, store } = submit(busan, {
      isNationalPopulationReady: () => ready,
      loadNationalPopulationGrid: async () => {
        store.plans = [{ ...store.plans[0], stations: store.plans[0].stations.map((station) => ({ ...station, position: daejeon })) }];
        await loadNationalPopulationGrid();
        ready = true;
      },
    });
    await context.submitActivePlanReview();
    expect(errors).toEqual([]);
    expect(recorded.review!.annualRevenue).toBeGreaterThan(0);
  });

  it("does not wait for the grid when every planned station is inside the city grid", async () => {
    let loads = 0;
    const { context, recorded } = submit(seoul, {
      isNationalPopulationReady: () => false,
      loadNationalPopulationGrid: () => { loads += 1; return Promise.resolve(); },
    });
    await context.submitActivePlanReview();
    expect(loads).toBe(0);
    expect(recorded.review).toBeDefined();
  });
});
