import { describe, expect, it } from "vitest";
import { isDepotOperational, type DepotStatusProject } from "../src/domain/depotStatus.ts";
import type { Depot } from "../src/domain/networkTypes";
import type { NetworkState } from "../src/domain/networkState";
import type { OperationsState } from "../src/domain/operationsState";
import { OperationsState as OperationsStateClass } from "../src/domain/operationsState";
import type { DepotPanel, DepotPanelView } from "../src/ui/depotPanel";
import { FleetOperationsController } from "../src/ui/fleetOperationsController";

/** 차량기지 확장 흐름을 실제 컨트롤러로 돌리기 위한 가짜 게임 상태·화면. */
function depotContext(options: {
  mode?: "career" | "sandbox"; cash?: number; areaHa?: number; level?: number;
  cityMultiplier?: number; difficultyMultiplier?: number; operational?: boolean;
  projectStatus?: DepotStatusProject["status"];
} = {}) {
  const depot: Depot = {
    id: "depot", name: "Test depot", polygon: [[35, 127], [35.01, 127], [35, 127.01]],
    areaHa: options.areaHa ?? 2, level: options.level ?? 1, capacity: 10,
    maintenanceCost: 610, connectedRouteIds: [], constructionCost: 500,
  };
  const networkState = { depots: [depot], routes: [], stations: [], transfers: [] };
  const financeState = { economy: { cash: options.cash ?? 5000, constructionSpent: 50 } };
  const projectStatus = options.projectStatus ?? (options.operational === false ? "opening-ready" : undefined);
  // 운영 중이 아닌 공사는 "building"뿐이 아니다. 실제 판정(src/domain/depotStatus.ts)을 그대로 쓴다.
  const constructionState: { projects: DepotStatusProject[] } = {
    projects: projectStatus ? [{ depotIds: ["depot"], status: projectStatus }] : [],
  };
  const errors: string[] = [];
  const toasts: string[] = [];
  const sounds: string[] = [];
  const decisions: Array<{ message: string; warning: string; label: string; confirm: () => unknown }> = [];
  const undoStack: unknown[] = [{ marker: "undo-before" }];
  const redoStack: unknown[] = [{ marker: "redo-before" }];
  const depotExpansionsInFlight = new Set<string>();
  const depotViews: DepotPanelView[] = [];
  const metaState = { current: { mode: options.mode ?? "career", cityId: "seoul", difficulty: "normal", slotId: "slot-a" } };
  const cityConfigs = { seoul: { constructionMultiplier: options.cityMultiplier ?? 1 } };
  const difficultyConfigs = { normal: { costMultiplier: options.difficultyMultiplier ?? 1 } };
  const operations = new OperationsStateClass();
  let selectedDepotManagerId: string | null = "depot";
  let hasActiveGameSession = true;
  let flushStateSave: () => Promise<void> = async () => {};
  let panelAction: ((event: Event) => void) | null = null;
  const capture = () => structuredClone({ depots: networkState.depots, economy: financeState.economy });

  const controller = new FleetOperationsController<ReturnType<typeof capture>>({
    state: {
      getOperations: () => operations as unknown as OperationsState,
      getNetwork: () => networkState as unknown as NetworkState,
      getEconomy: () => financeState.economy as never,
      setEconomy: (economy) => { financeState.economy = economy as typeof financeState.economy; },
      getGameMode: () => metaState.current.mode as "career" | "sandbox",
      getSlotId: () => metaState.current.slotId,
      getCityId: () => metaState.current.cityId,
      getCostMultiplier: () => cityConfigs[metaState.current.cityId].constructionMultiplier * difficultyConfigs[metaState.current.difficulty].costMultiplier,
      // 국비 보조 없음(보조금은 tests/constructionSubsidy.test.ts에서 따로 검사)
      getSubsidyRate: () => 0,
      hasActiveSession: () => hasActiveGameSession,
      isDepotOperational: (depotId) => isDepotOperational(depotId, constructionState.projects),
      getDepotExpansionsInFlight: () => depotExpansionsInFlight,
    },
    selection: {
      getServiceId: () => null,
      getFleetId: () => null,
      getSetNumber: () => null,
      getOperationRouteId: () => "",
      getDepotId: () => selectedDepotManagerId,
      setDepotId: (depotId) => { selectedDepotManagerId = depotId; },
      getEditingServiceId: () => null,
      getSelectedRouteId: () => null,
    },
    rules: {
      getRouteTrainType: () => "heavy",
      getServiceOperation: () => { throw new Error("not used"); },
      calculateForecast: () => { throw new Error("not used"); },
      getLatestDailyRecord: () => undefined,
      getExpressConfig: () => { throw new Error("not used"); },
      getPathOption: () => undefined,
    },
    ui: {
      getTrainPanel: () => null,
      getDepotPanel: () => ({
        renderView: (view: DepotPanelView, onAction: (event: Event) => void) => {
          depotViews.push(view);
          panelAction = onAction;
        },
        close: () => undefined,
      }) as unknown as DepotPanel,
      getTrainPanelContent: () => null,
      getFacilityReadout: () => null,
      getCarCountInput: () => null,
      getSetCountInput: () => null,
      getServiceEditor: () => null,
      getServiceStopList: () => null,
      getServiceNameInput: () => null,
      isStopMapEditActive: () => false,
      renderStopMapOverlay: () => undefined,
      renderStopMapEditChrome: () => undefined,
      setTool: () => undefined,
      getActiveTool: () => "pan",
      updateExpressButton: () => undefined,
    },
    runtime: {
      requestStateSave: () => undefined,
      requestUpdate: () => undefined,
      requestUpdateDomains: () => undefined,
      showToast: (message) => toasts.push(message),
      showError: (message) => errors.push(message),
      playFeedback: (kind) => sounds.push(kind),
      openDecisionDialog: (message, warning, label, confirm) => decisions.push({ message, warning, label, confirm }),
      demolishDepots: () => undefined,
      pushHistory: () => undefined,
      recordUndoSnapshot: (snapshot) => { undoStack.push(snapshot); },
      clearRedo: () => { redoStack.length = 0; },
      captureSnapshot: capture,
      flushStateSave: () => flushStateSave(),
      createId: (prefix) => `${prefix}-id`,
    },
  });

  const snapshot = () => structuredClone({ depots: networkState.depots, economy: financeState.economy, undo: undoStack, redo: redoStack });
  const clickExpand = () => {
    controller.openDepotManager("depot");
    panelAction?.({ target: { closest: () => ({ dataset: { depotManagerAction: "expand" } }) } } as unknown as Event);
  };
  const context = {
    controller,
    metaState,
    sounds,
    depotExpansionsInFlight,
    setFlush: (next: () => Promise<void>) => { flushStateSave = next; },
    setActiveSession: (active: boolean) => { hasActiveGameSession = active; },
  };
  return {
    context, networkState, financeState, constructionState, errors, toasts, sounds, decisions, depotViews,
    snapshot, clickExpand, undoStack, redoStack,
  };
}

describe("depot operational status", () => {
  it("treats every non-operating project status as not operational", () => {
    expect(isDepotOperational("depot", [])).toBe(true);
    expect(isDepotOperational("depot", [{ depotIds: ["depot"], status: "operating" }])).toBe(true);
    // "building"만 거르는 판정이면 아래 상태들이 운영 중으로 새어 나간다.
    for (const status of ["planned", "scheduled", "building", "opening-ready"] as const) {
      expect(isDepotOperational("depot", [{ depotIds: ["depot"], status }]), status).toBe(false);
    }
    expect(isDepotOperational("depot", [{ depotIds: ["other"], status: "building" }])).toBe(true);
  });
});

describe("depot expansion rules", () => {
  it.each([
    { areaHa: 2, level: 1, cityMultiplier: 1, difficultyMultiplier: 1, cost: 544 },
    { areaHa: 2, level: 3, cityMultiplier: 1, difficultyMultiplier: 1, cost: 1632 },
    { areaHa: 2, level: 1, cityMultiplier: 1.25, difficultyMultiplier: 1.2, cost: 816 },
    { areaHa: 0.01, level: 1, cityMultiplier: 1, difficultyMultiplier: 1, cost: 180 },
  ])("charges $cost for the quoted area, current level, city and difficulty", async (input) => {
    const { context, financeState, networkState } = depotContext(input);

    await context.controller.expandDepot("depot");

    expect(financeState.economy.cash).toBe(5000 - input.cost);
    expect(financeState.economy.constructionSpent).toBe(50 + input.cost);
    expect(networkState.depots[0].constructionCost).toBe(500 + input.cost);
    expect(networkState.depots[0].level).toBe(input.level + 1);
  });

  it("increments capacity and maintenance using the existing calculations", async () => {
    const { context, networkState } = depotContext();

    await context.controller.expandDepot("depot");

    expect(networkState.depots[0]).toMatchObject({ level: 2, capacity: 14, maintenanceCost: 3.12 });
  });

  it("rejects insufficient career cash without changing the depot, finances or history", async () => {
    const { context, snapshot } = depotContext({ cash: 543 });
    const before = snapshot();

    await context.controller.expandDepot("depot");

    expect(snapshot()).toEqual(before);
  });

  it("allows career cash exactly equal to the quoted cost", async () => {
    const { context, networkState, financeState } = depotContext({ cash: 544 });

    await context.controller.expandDepot("depot");

    expect(networkState.depots[0].level).toBe(2);
    expect(financeState.economy.cash).toBe(0);
  });

  it("charges sandbox cash even when it becomes negative", async () => {
    const { context, financeState } = depotContext({ mode: "sandbox", cash: 100 });

    await context.controller.expandDepot("depot");

    expect(financeState.economy).toMatchObject({ cash: -444, constructionSpent: 594 });
  });

  it.each([5, 6, 99])("refuses expansion at level %i while preserving legacy levels", async (level) => {
    const { context, snapshot } = depotContext({ mode: "sandbox", level });
    const before = snapshot();

    await context.controller.expandDepot("depot");

    expect(snapshot()).toEqual(before);
  });

  it("refuses to expand a depot while its construction project is not operating", async () => {
    const { context, snapshot } = depotContext({ operational: false });
    const before = snapshot();

    await context.controller.expandDepot("depot");

    expect(snapshot()).toEqual(before);
  });

  it("allows expansion once the depot project is operating", async () => {
    const { context, networkState, financeState } = depotContext({ projectStatus: "operating" });

    await context.controller.expandDepot("depot");

    expect(networkState.depots[0].level).toBe(2);
    expect(financeState.economy).toMatchObject({ cash: 4456, constructionSpent: 594 });
  });
});

describe("depot manager expansion confirmation", () => {
  it("asks for confirmation with the target, level change and cost before mutating state", async () => {
    const { clickExpand, snapshot, decisions } = depotContext();
    const before = snapshot();

    await clickExpand();

    expect(snapshot()).toEqual(before);
    expect(decisions).toHaveLength(1);
    const explanation = `${decisions[0].message} ${decisions[0].warning}`;
    expect(explanation).toContain("Test depot");
    expect(explanation).toContain("544");
    expect(explanation).toContain("1");
    expect(explanation).toContain("2");
  });

  it("leaves the depot and finances unchanged when the confirmation is cancelled", async () => {
    const { clickExpand, snapshot } = depotContext();
    const before = snapshot();

    await clickExpand();

    expect(snapshot()).toEqual(before);
  });

  it("changes the depot and deducts the quoted cost only after confirmation", async () => {
    const { clickExpand, decisions, networkState, financeState } = depotContext();

    await clickExpand();
    expect(decisions).toHaveLength(1);
    await decisions[0].confirm();

    expect(networkState.depots[0].level).toBe(2);
    expect(financeState.economy.cash).toBe(4456);
    expect(financeState.economy.constructionSpent).toBe(594);
  });

  it.each(["level", "cost", "slot"] as const)("refuses an old confirmation when its %s changes", async (change) => {
    const { context, snapshot, networkState } = depotContext();
    const expected = { level: 1, cost: 544, slotId: "slot-a" };
    if (change === "level") networkState.depots[0].level = 2;
    if (change === "cost") networkState.depots[0].areaHa = 3;
    if (change === "slot") context.metaState.current.slotId = "slot-b";
    const afterChange = snapshot();

    await context.controller.expandDepot("depot", expected);

    expect(snapshot()).toEqual(afterChange);
  });
});

describe("depot expansion persistence", () => {
  it("plays the construction result only after a successful save, and stays silent on failure", async () => {
    const { context } = depotContext();
    const sounds = context.sounds;
    let finishSave!: () => void;
    context.setFlush(() => new Promise<void>((resolve) => { finishSave = resolve; }));
    const action = context.controller.expandDepot("depot");
    expect(sounds).toEqual([]);
    finishSave();
    await action;
    expect(sounds).toEqual(["build"]);

    sounds.length = 0;
    context.setFlush(async () => { throw new Error("disk full"); });
    await context.controller.expandDepot("depot");
    expect(sounds).toEqual([]);
  });

  it("restores depot fields, cash, spending and history after storage fails", async () => {
    const { context, snapshot, errors, toasts } = depotContext();
    const before = snapshot();
    context.setFlush(async () => { throw new Error("disk full"); });

    await context.controller.expandDepot("depot");

    expect(snapshot()).toEqual(before);
    expect(errors.length).toBeGreaterThan(0);
    expect(toasts.some((message) => message.includes("확장했습니다"))).toBe(false);
    expect(context.depotExpansionsInFlight.size).toBe(0);
  });

  it("keeps unrelated simulation and depot changes when undoing a failed expansion", async () => {
    const { context, networkState, financeState } = depotContext();
    let failSave!: (error: Error) => void;
    const saveGate = new Promise<void>((_resolve, reject) => { failSave = reject; });
    let saveAttempts = 0;
    context.setFlush(() => ++saveAttempts === 1 ? saveGate : Promise.resolve());
    const expansion = context.controller.expandDepot("depot");
    try {
      expect(saveAttempts).toBe(1);
      financeState.economy.cash -= 25;
      financeState.economy.constructionSpent += 3;
      networkState.depots[0].name = "Renamed during save";
    } finally {
      // Attach a handler even when old code never invokes the save gateway.
      void saveGate.catch(() => {});
      failSave(new Error("disk full"));
      await expansion;
    }

    expect(networkState.depots[0]).toMatchObject({ name: "Renamed during save", level: 1, capacity: 10, maintenanceCost: 610, constructionCost: 500 });
    expect(financeState.economy).toMatchObject({ cash: 4975, constructionSpent: 53 });
    expect(saveAttempts).toBe(2);
  });

  it("applies only one expansion while repeated clicks arrive during the first save", async () => {
    const { context, networkState, financeState } = depotContext();
    let finishSave!: () => void;
    const saveGate = new Promise<void>((resolve) => { finishSave = resolve; });
    context.setFlush(() => saveGate);
    const first = context.controller.expandDepot("depot");
    const second = context.controller.expandDepot("depot");
    finishSave();

    await Promise.all([first, second]);

    expect(networkState.depots[0].level).toBe(2);
    expect(financeState.economy).toMatchObject({ cash: 4456, constructionSpent: 594 });
    expect(context.depotExpansionsInFlight.size).toBe(0);
  });
});
