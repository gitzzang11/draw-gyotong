import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import type { ConstructionPlan } from "../src/domain/constructionTypes";
import { SubmissionGuard } from "../src/domain/submissionGuard";

const sourceText = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const sourceFile = ts.createSourceFile("main.ts", sourceText, ts.ScriptTarget.Latest, true);
const declarations = new Map(sourceFile.statements.filter(ts.isFunctionDeclaration)
  .filter((node) => node.name).map((node) => [node.name!.text, node.getText(sourceFile)]));
const noop = () => {};

function emptyPlan(): ConstructionPlan {
  return {
    id: "plan", name: "계획 1", cityId: "gwangju", routes: [], stations: [], depots: [], transfers: [], connections: [], junctions: [],
    expectedTotalCost: 0, remainingCost: 0, expectedConstructionDays: 0, expectedDemand: 0, expectedRevenue: 0,
    terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "", status: "draft",
  };
}

/** 기획 모드에서 노선을 그린 뒤 확정 버튼을 누른 상태의 초안 */
function planningDraft(id: string) {
  return {
    id,
    kind: "route" as const,
    points: [{ lat: 35.201168, lng: 126.810035 }, { lat: 35.168944, lng: 126.80929 }],
    analysis: { warnings: [] as Array<{ severity: string; code: string; message: string }>, totalCost: 100, durationDays: 10 },
  };
}

function planningApplication(save: () => Promise<void>) {
  let sequence = 0;
  const errors: string[] = [];
  const plan = emptyPlan();
  const constructionState = { plans: [plan], projects: [] as unknown[] };
  const context = createContext({
    constructionSubmissionGuard: new SubmissionGuard(),
    constructionDraft: null as unknown,
    planningMode: true,
    activeTool: "route",
    selectedColor: "#91ff0a",
    draftRouteName: "광주 3호선",
    draftRouteTrainType: "light",
    replacingPlannedRouteId: null as string | null,
    undoStack: [] as unknown[],
    redoStack: [] as unknown[],
    maxHistory: 30,
    routePlanningController: { session: null },
    constructionState,
    networkState: { routes: [] as unknown[] },
    metaState: { patch: noop, current: { cityId: "gwangju" } },
    document: { body: { classList: { add: noop, remove: noop, toggle: noop } } },
    constructionPreviewPanel: null,
    mapLayers: { clear: noop },
    requestUpdate: noop,
    resumePlanningTool: noop,
    showToast: noop,
    playFeedback: noop,
    showError: (message: string) => errors.push(message),
    roundCoord: (value: number) => Math.round(value * 1_000_000) / 1_000_000,
    createId: (prefix: string) => `${prefix}-${++sequence}`,
    cloneState: () => structuredClone({ plans: constructionState.plans }),
    getActivePlan: () => constructionState.plans[0],
    planForDraft: () => constructionState.plans[0],
    activePlanId: "plan",
    updatePlan: (id: string, update: (value: ConstructionPlan) => ConstructionPlan) => {
      constructionState.plans = constructionState.plans.map((value) => value.id === id ? update(value) : value);
    },
    // 그래프·수요 계산은 이 동작(확정 횟수)과 무관하므로 단순한 값으로 바꾼다.
    createGraphForDraftPath: (draft: ReturnType<typeof planningDraft>, firstNodeId: string) => ({
      segments: [{
        id: `plan-segment-${++sequence}`, fromNodeId: firstNodeId, toNodeId: `node-${++sequence}`,
        coordinates: draft.points.map((point) => [point.lat, point.lng]), lengthKm: 1, constructionCost: 100,
        constructionMode: "bridge", enabled: true, terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
      }],
    }),
    estimatePlannedRouteDemand: () => 1000,
    estimateAnnualRevenue: () => 100,
    estimatePlannedTransferEffect: () => 10,
    flushStateSave: save,
  });
  const names = ["confirmConstructionDraft", "submitConstructionDraft", "confirmPlanningDraft", "nextPlannedRouteName", "cityPlans"];
  runInContext(
    ts.transpileModule(names.map((name) => declarations.get(name)).filter(Boolean).join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    context,
  );
  return {
    context,
    constructionState,
    errors,
    routeNames: () => constructionState.plans.flatMap((value) => value.routes.map((route) => route.name)),
  };
}

describe("planning draft confirmation", () => {
  it("commits one planned root when the confirm button is pressed again during the save", async () => {
    let releaseSave!: () => void;
    let onSaveStarted!: () => void;
    const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
    const saveStarted = new Promise<void>((resolve) => { onSaveStarted = resolve; });
    const app = planningApplication(async () => { onSaveStarted(); await saveGate; });
    app.context.constructionDraft = planningDraft("draft-1");
    const first = app.context.confirmConstructionDraft();
    await saveStarted;
    // 저장을 기다리는 동안 초안은 그대로 남아 있으므로, 같은 초안으로 들어온 두 번째·세 번째 확정도 실행될 수 있다.
    const second = app.context.confirmConstructionDraft();
    const third = app.context.confirmConstructionDraft();
    expect(app.routeNames()).toEqual(["광주 3호선"]);
    releaseSave();
    await Promise.all([first, second, third]);
    expect(app.routeNames()).toEqual(["광주 3호선"]);
    expect(app.constructionState.plans[0].routes[0].segments).toHaveLength(1);
    expect(app.context.constructionDraft).toBeNull();
    expect(app.errors).toEqual([]);
  });

  it("commits the next draft once the previous confirmation finished", async () => {
    const app = planningApplication(async () => {});
    app.context.constructionDraft = planningDraft("draft-1");
    await app.context.confirmConstructionDraft();
    app.context.constructionDraft = planningDraft("draft-2");
    await app.context.confirmConstructionDraft();
    expect(app.routeNames()).toEqual(["광주 3호선", "계획 노선 1"]);
  });
});
