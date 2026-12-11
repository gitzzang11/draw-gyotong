import { describe, expect, it, vi } from "vitest";
import type { SoundKind } from "../src/audio/soundFeedback";
import { isDepotOperational, type DepotStatusProject } from "../src/domain/depotStatus";
import type { EconomyState } from "../src/domain/financeStateTypes";
import type { Depot, RouteLine, Station, TransferGroup } from "../src/domain/networkTypes";
import type { NetworkState } from "../src/domain/networkState";
import type { ExpressConfig, TrainFleet } from "../src/domain/operationsState";
import { OperationsState } from "../src/domain/operationsState";
import { clampCars, trainCatalog } from "../src/domain/trainTypes";
import type { OperatingService, OperatingServiceOperation } from "../src/operatingService";
import type { UpdateDomain, UpdateReason } from "../src/updateScheduler";
import type { DepotPanelView } from "../src/ui/depotPanel";
import { DepotPanel } from "../src/ui/depotPanel";
import { formatCost } from "../src/ui/displayFormatters";
import { FleetOperationsController, type OperatingServicePathOption } from "../src/ui/fleetOperationsController";
import { PanelManager } from "../src/ui/panelManager";
import { TrainPanel, type TrainPanelView } from "../src/ui/trainPanel";

class FakeClassList {
  private readonly values = new Set<string>();
  add(value: string) {
    this.values.add(value);
  }
  remove(value: string) {
    this.values.delete(value);
  }
  toggle(value: string, force?: boolean) {
    const on = force ?? !this.values.has(value);
    if (on) this.values.add(value);
    else this.values.delete(value);
    return on;
  }
  contains(value: string) {
    return this.values.has(value);
  }
}

type QueryResult = { checked: boolean; value: string; classList: FakeClassList; dataset: Record<string, string>; setAttribute: (name: string, value: string) => void };

class FakeElement extends EventTarget {
  hidden = false;
  innerHTML = "";
  textContent = "";
  id = "";
  value = "";
  checked = false;
  disabled = false;
  dataset: Record<string, string> = {};
  classList = new FakeClassList();
  /** `closest("button")`가 돌려줄 가짜 버튼 */
  closestButton: FakeElement | null = null;
  /** 그 밖의 closest 결과(차량기지 패널의 data-depot-manager-action) */
  closestAction: FakeElement | null = null;
  readonly queries = new Map<string, FakeElement>();
  readonly queryAll = new Map<string, QueryResult[]>();
  private readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, number>();

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: AddEventListenerOptions | boolean) {
    this.listeners.set(type, (this.listeners.get(type) ?? 0) + 1);
    super.addEventListener(type, listener, options);
  }

  querySelector<T>(selector: string) {
    return (this.queries.get(selector) ?? null) as T | null;
  }

  querySelectorAll<T>(selector: string) {
    return (this.queryAll.get(selector) ?? []) as T[];
  }

  closest<T>(selector: string) {
    if (selector === "button") return this.closestButton as T | null;
    return this.closestAction as T | null;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }

  contains() {
    return false;
  }
}

function station(id: string, name: string, routeIds = ["r1"]): Station {
  return { id, name, position: [37.5, 127], demand: 100, connectedRouteIds: routeIds, routeNodeIds: [] } as unknown as Station;
}

function route(): RouteLine {
  return {
    id: "r1",
    name: "1호선",
    color: "#123456",
    coordinates: [[37.5, 127], [37.51, 127.01]],
    lengthKm: 2,
    constructionCost: 100,
    servicePatterns: [{ id: "sp-express", kind: "express", enabled: false }],
    expressServiceEnabled: false,
    branches: [],
  } as unknown as RouteLine;
}

function depot(overrides: Partial<Depot> = {}): Depot {
  return {
    id: "d1",
    name: "중앙 차량기지",
    level: 1,
    areaHa: 2,
    capacity: 10,
    maintenanceCost: 2.4,
    connectedRouteIds: ["r1"],
    constructionCost: 500,
    polygon: [[37.5, 127], [37.51, 127], [37.5, 127.01]],
    ...overrides,
  } as unknown as Depot;
}

function service(overrides: Partial<OperatingService> = {}): OperatingService {
  return {
    id: "svc-1",
    name: "1호선 계통",
    ownerRouteId: "r1",
    routeIds: ["r1"],
    branchIds: [],
    pathOptionId: "r1:trunk",
    pathCoordinates: [[37.5, 127], [37.51, 127.01]],
    stationIds: ["s1", "s2", "s3"],
    stopStationIds: ["s1", "s2", "s3"],
    preset: "all",
    createdAt: 0,
    ...overrides,
  };
}

type Decision = { message: string; warning: string; confirmLabel: string; action: () => void; intent?: "danger" | "build"; title?: string };

function mount(options: { mode?: "career" | "sandbox"; cash?: number; demand?: number; liveCrowding?: number; liveWaitMin?: number } = {}) {
  /** 첨두 수요 모델: 노선 전체 편성 수 n일 때 혼잡도 = demand / n */
  const model = { demand: options.demand ?? 1.2, version: "v1" };
  const economy: EconomyState = {
    cash: options.cash ?? 1000,
    trainSpent: 0,
    constructionSpent: 50,
    loanBalance: 0,
    satisfaction: 80,
    demand: 0,
    fare: 1450,
    revenue: 0,
    maintenance: 0,
    autoFare: false,
  } as EconomyState;
  const mode = options.mode ?? "career";
  const world = {
    routes: [route()],
    stations: [station("s1", "가"), station("s2", "나"), station("s3", "다")],
    depots: [depot()],
    transfers: [] as TransferGroup[],
  };
  const network = world as unknown as NetworkState;
  /** 이 기지에 걸린 공사(운영 중이 아니면 열차를 배정할 수 없다). 실제 판정 함수를 그대로 쓴다. */
  const projects: DepotStatusProject[] = [];
  const operations = new OperationsState({
    fleets: [{ id: "f1", routeId: "r1", serviceId: "svc-1", trainType: "heavy", cars: 4, sets: 2, capacity: 1280, purchaseCost: 192, maintenanceCost: 0.064 }],
    services: [service()],
    expressConfigs: [] as ExpressConfig[],
  });
  const selection = {
    serviceId: "svc-1" as string | null,
    fleetId: "f1" as string | null,
    setNumber: null as number | null,
    operationRouteId: "r1",
    depotId: null as string | null,
    editingServiceId: null as string | null,
    selectedRouteId: "r1" as string | null,
  };

  const panelManager = new PanelManager();
  const trainDialog = new FakeElement();
  const trainContent = new FakeElement();
  panelManager.register({ id: "train", element: trainDialog, content: trainContent });
  const trainPanel = new TrainPanel(panelManager, trainContent as unknown as HTMLElement);
  const trainViews: TrainPanelView[] = [];
  const originalTrainRenderView = trainPanel.renderView.bind(trainPanel);
  trainPanel.renderView = (view, handlers) => {
    trainViews.push(view);
    originalTrainRenderView(view, handlers);
  };

  const depotDialog = new FakeElement();
  const depotContent = new FakeElement();
  panelManager.register({ id: "depot", element: depotDialog, content: depotContent });
  const depotPanel = new DepotPanel(panelManager, null, depotContent as unknown as HTMLElement);
  const depotViews: DepotPanelView[] = [];
  const originalDepotRenderView = depotPanel.renderView.bind(depotPanel);
  depotPanel.renderView = (view, onAction) => {
    depotViews.push(view);
    originalDepotRenderView(view, onAction);
  };

  const serviceEditor = new FakeElement();
  const presetButtons = ["all", "transfer", "terminal", "custom"].map((preset) => {
    const button = new FakeElement();
    button.dataset.servicePreset = preset;
    return button;
  });
  serviceEditor.queryAll.set("[data-service-preset]", presetButtons);
  const serviceStopList = new FakeElement();
  const serviceNameInput = new FakeElement() as FakeElement & { value: string };
  serviceNameInput.value = "1호선 계통";
  const facilityReadout = new FakeElement();
  const carCountInput = new FakeElement();
  carCountInput.value = "6";
  const setCountInput = new FakeElement();
  setCountInput.value = "2";

  const toasts: string[] = [];
  const errors: string[] = [];
  const feedback: SoundKind[] = [];
  const decisions: Decision[] = [];
  const updates: Array<{ reason: UpdateReason; selectedId?: string }> = [];
  const domainUpdates: Array<readonly UpdateDomain[]> = [];
  const undoSnapshots: unknown[] = [];
  const createdIds: string[] = [];
  const stopOverlays: Array<{ service?: OperatingService; changedStationId?: string }> = [];
  const savedServices: OperatingService[] = [];
  const boardings: Record<string, number> = { s1: 1000, s2: 400, s3: 700 };
  const mapEditChrome: string[][] = [];
  const forecastInputs: Array<readonly { sets: number; cars: number; trainType: string }[] | undefined> = [];
  let saved = 0;
  let histories = 0;
  let redoClears = 0;
  let expressButtonUpdates = 0;
  let sequence = 0;
  let flush: () => Promise<unknown> = async () => undefined;
  const tools: string[] = [];
  let activeTool = "pan";
  let mapEditActive = false;
  let pathOption: OperatingServicePathOption | undefined = {
    id: "r1:trunk",
    label: "본선 전체",
    routeIds: ["r1"],
    branchIds: [],
    points: [],
    stationIds: ["s1", "s2", "s3"],
  };

  const operation = (target: OperatingService, fleetSource: readonly TrainFleet[] = operations.fleets): OperatingServiceOperation => {
    const sets = fleetSource.filter((fleet) => fleet.serviceId === target.id).reduce((sum, fleet) => sum + fleet.sets, 0);
    return {
      serviceId: target.id,
      enabled: sets > 0,
      trainSets: sets,
      stopStationIds: target.stopStationIds,
      averageTrainCapacity: 0,
      averageSpeedKph: 36,
      roundTripMin: 60,
      headwayMin: sets > 0 ? Math.round((20 / sets) * 10) / 10 : 0,
      hourlyCapacity: sets * 640,
    };
  };

  const controller = new FleetOperationsController<{ marker: string }>({
    state: {
      getOperations: () => operations,
      getNetwork: () => network,
      getEconomy: () => economy,
      setEconomy: (next) => { Object.assign(economy, next); },
      getGameMode: () => mode,
      getSlotId: () => "slot-a",
      getCityId: () => "seoul",
      getCostMultiplier: () => 1,
      getSubsidyRate: () => 0,
      hasActiveSession: () => true,
      isDepotOperational: (depotId) => isDepotOperational(depotId, projects),
      getDepotExpansionsInFlight: () => inFlight,
    },
    selection: {
      getServiceId: () => selection.serviceId,
      getFleetId: () => selection.fleetId,
      getSetNumber: () => selection.setNumber,
      getOperationRouteId: () => selection.operationRouteId,
      getDepotId: () => selection.depotId,
      setDepotId: (depotId) => { selection.depotId = depotId; },
      getEditingServiceId: () => selection.editingServiceId,
      setEditingServiceId: (serviceId) => { selection.editingServiceId = serviceId; },
      setServiceId: (serviceId) => { selection.serviceId = serviceId; },
      clearFleetSelection: () => { selection.fleetId = null; selection.setNumber = null; },
      getSelectedRouteId: () => selection.selectedRouteId,
    },
    rules: {
      getRouteTrainType: () => "heavy",
      getServiceOperation: (target, fleetSource) => operation(target, fleetSource),
      // 운영 제안 카드가 보는 지금의 노선 부하. 따로 주지 않으면 첨두 모델과 같은 값.
      getRouteBasis: () => {
        const sets = operations.fleets.filter((fleet) => fleet.routeId === "r1").reduce((sum, fleet) => sum + fleet.sets, 0);
        const crowding = options.liveCrowding ?? (sets > 0 ? model.demand / sets : 0);
        return { sets, crowding, waitMin: options.liveWaitMin ?? 3 };
      },
      getForecastVersion: () => model.version,
      // 편성 수가 늘수록 혼잡이 demand/n으로 줄고 만족도·순이익이 오르는 단순한 수요 모델
      calculatePeakForecast: (fleetSource = operations.fleets) => {
        forecastInputs.push(fleetSource.map((fleet) => ({ sets: fleet.sets, cars: fleet.cars, trainType: fleet.trainType })));
        const sets = fleetSource.reduce((sum, fleet) => sum + fleet.sets, 0);
        const crowding = sets > 0 ? model.demand / sets : Infinity;
        return {
          crowding,
          waitMin: 3,
          satisfaction: Math.min(100, 50 + sets * 5),
          demand: 1234,
          revenue: 500,
          expenses: 100,
          netProfit: 400 + sets,
          captureRate: 0.6,
          segmentCongestion: [],
          routeSummaries: [{ routeId: "r1", passengerDemand: 0, hourlyCapacity: 0, peakCrowding: crowding, topSegmentsAverage: crowding, weightedAverage: crowding, representativeCrowding: crowding }],
          groupMetrics: [],
        };
      },
      getExpressConfig: (routeId) => operations.expressConfigs.find((config) => config.routeId === routeId) ?? {
        routeId,
        unlocked: false,
        enabled: false,
        stopStationIds: ["s1", "s3"],
        unlockCost: 18000,
        extraOperatingCost: 650,
      },
      getPathOption: () => pathOption,
      getStationBoardings: (stationId) => boardings[stationId] ?? 0,
    },
    ui: {
      getTrainPanel: () => trainPanel,
      getDepotPanel: () => depotPanel,
      getTrainPanelContent: () => trainContent as unknown as HTMLElement,
      getFacilityReadout: () => facilityReadout as unknown as HTMLElement,
      getCarCountInput: () => carCountInput as unknown as HTMLInputElement,
      getSetCountInput: () => setCountInput as unknown as HTMLInputElement,
      getServiceEditor: () => serviceEditor as unknown as HTMLElement,
      getServiceStopList: () => serviceStopList as unknown as HTMLElement,
      getServiceNameInput: () => serviceNameInput as unknown as HTMLInputElement,
      isStopMapEditActive: () => mapEditActive,
      renderStopMapOverlay: (target, changedStationId) => stopOverlays.push({ service: target, changedStationId }),
      renderStopMapEditChrome: (stopIds) => mapEditChrome.push([...stopIds]),
      afterServiceSaved: (saved) => { savedServices.push(saved); },
      setTool: (tool) => { activeTool = tool; tools.push(tool); },
      getActiveTool: () => activeTool,
      updateExpressButton: () => { expressButtonUpdates += 1; },
    },
    runtime: {
      requestStateSave: () => { saved += 1; },
      requestUpdate: (reason, selectedId) => updates.push({ reason, selectedId }),
      requestUpdateDomains: (domains) => domainUpdates.push([...domains]),
      showToast: (message) => toasts.push(message),
      showError: (message) => errors.push(message),
      playFeedback: (kind) => feedback.push(kind),
      openDecisionDialog: (message, warning, confirmLabel, action, intent, title) => decisions.push({ message, warning, confirmLabel, action, intent, title }),
      demolishDepots: vi.fn(),
      pushHistory: () => { histories += 1; },
      recordUndoSnapshot: (snapshot) => undoSnapshots.push(snapshot),
      clearRedo: () => { redoClears += 1; },
      captureSnapshot: () => ({ marker: "snapshot" }),
      flushStateSave: () => flush(),
      createId: (prefix) => {
        const id = `${prefix}-new-${++sequence}`;
        createdIds.push(id);
        return id;
      },
    },
  });
  const inFlight = new Set<string>();

  const clickPanel = (dataset: Record<string, string>) => {
    // 패널은 열려 있을 때(render)만 버튼 리스너가 연결된다.
    controller.renderTrainManager();
    const button = new FakeElement();
    button.dataset = dataset;
    trainContent.closestButton = button;
    trainContent.dispatchEvent(new Event("click"));
  };
  const clickDepot = (action: string) => {
    const element = new FakeElement();
    element.dataset.depotManagerAction = action;
    depotContent.closestAction = element;
    depotContent.dispatchEvent(new Event("click"));
  };

  return {
    controller, operations, network, economy, world, selection, panelManager, projects,
    trainPanel, trainContent, depotPanel, depotContent, trainViews, depotViews,
    serviceEditor, presetButtons, serviceStopList, serviceNameInput, facilityReadout, carCountInput, setCountInput,
    toasts, errors, feedback, decisions, updates, domainUpdates, undoSnapshots, createdIds,
    stopOverlays, mapEditChrome, forecastInputs, model, savedServices,
    clickPanel, clickDepot,
    tapStop: (stationId: string) => {
      const target = new FakeElement();
      target.dataset.stopStation = stationId;
      serviceStopList.closestAction = target;
      serviceStopList.dispatchEvent(new Event("click"));
    },
    typeName: (value: string) => {
      serviceNameInput.value = value;
      serviceNameInput.dispatchEvent(new Event("input"));
    },
    inFlight,
    setFlush: (next: () => Promise<unknown>) => { flush = next; },
    setMapEditActive: (value: boolean) => { mapEditActive = value; },
    setPathOption: (option: OperatingServicePathOption | undefined) => { pathOption = option; },
    counters: {
      get saved() { return saved; },
      get histories() { return histories; },
      get redoClears() { return redoClears; },
      get expressButtonUpdates() { return expressButtonUpdates; },
      get activeTool() { return activeTool; },
      get tools() { return tools; },
    },
  };
}

describe("FleetOperationsController train panel", () => {
  const lastView = (harness: ReturnType<typeof mount>) => harness.trainViews.at(-1)!;
  const step = (harness: ReturnType<typeof mount>, delta: number) => {
    for (let index = 0; index < Math.abs(delta); index += 1) harness.clickPanel({ trainStep: String(Math.sign(delta)) });
  };
  const row = (harness: ReturnType<typeof mount>, key: string) => lastView(harness).rows.find((item) => item.key === key)!;

  it("opens with the target equal to the current sets and charges nothing while picking", () => {
    const harness = mount();
    harness.controller.openTrainManager();

    expect(lastView(harness)).toMatchObject({ totalSets: 2, targetSets: 2, canReset: false, primary: { disabled: true, cost: "" } });

    harness.clickPanel({ trainCars: "4" });
    step(harness, 3);

    expect(lastView(harness)).toMatchObject({ targetSets: 5, canReset: true, primary: { label: "3편성 추가", cost: formatCost(3 * 96), disabled: false } });
    expect(harness.economy.cash).toBe(1000);
    expect(harness.operations.fleets[0].sets).toBe(2);
    expect(harness.counters.histories).toBe(0);
    expect(harness.counters.saved).toBe(0);

    harness.clickPanel({ trainAction: "reset" });
    expect(lastView(harness)).toMatchObject({ targetSets: 2, canReset: false });
  });

  it("shows the same forecast value in the curve and the before/after table", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 2);

    const crowding = row(harness, "crowding");
    // 모델: 혼잡도 = 1.2 / 편성 수 → 지금 2편성 60%, 4편성 30%
    expect(crowding).toMatchObject({ from: "60%", to: "30%", tone: "good", arrow: "▼" });
    expect(lastView(harness).curveHtml).toContain(">30%<");
    expect(row(harness, "satisfaction")).toMatchObject({ from: "60점", to: "70점", tone: "good" });
    expect(row(harness, "headway")).toMatchObject({ from: "10.0분", to: "5.0분" });
    // 유지비는 가격이 아니라 편성 유지비(중전철 4량 = 0.032억/편성)
    expect(row(harness, "upkeep")).toMatchObject({ arrow: "▲", tone: "" });
  });

  it("derives the 권장 preset from the operating-suggestion rule and picks it without charging", () => {
    // 2편성에서 혼잡도 1.7 = 3.4 / 2
    const crowded = mount({ demand: 3.4 });
    crowded.controller.openTrainManager();
    // 2편성 + ⌈2 × (1.7/0.82 − 1)⌉ = 5편성 (운영 제안 high-crowding과 같은 식)
    expect(lastView(crowded).presets.find((preset) => preset.id === "rec")?.sets).toBe(5);
    crowded.clickPanel({ trainPreset: "rec" });
    expect(lastView(crowded).targetSets).toBe(5);
    expect(crowded.economy.cash).toBe(1000);

    // 노선 평균 대기 12분
    const waiting = mount({ liveWaitMin: 12 });
    waiting.controller.openTrainManager();
    // 2 + ⌈2 × (12/6 − 1)⌉ = 4
    expect(lastView(waiting).presets.find((preset) => preset.id === "rec")?.sets).toBe(4);

    const calm = mount();
    calm.controller.openTrainManager();
    const presets = lastView(calm).presets;
    expect(presets.find((preset) => preset.id === "rec")?.sets).toBe(2);
    const min = presets.find((preset) => preset.id === "min")!.sets;
    const roomy = presets.find((preset) => preset.id === "roomy")!.sets;
    // 최소 운행: 기본 대기(배차 간격 ÷ 2)가 8분 미만 → 모델 배차 20/n분이므로 n ≥ 2
    expect(min).toBe(2);
    // 여유: 혼잡도 1.2/n ≤ 0.75 → 2편성(권장보다 적지 않다)
    expect(roomy).toBe(2);

    // 혼잡 6.0/n ≤ 0.75 → 8편성
    const busy = mount({ demand: 6 });
    busy.controller.openTrainManager();
    expect(lastView(busy).presets.find((preset) => preset.id === "roomy")?.sets).toBe(8);
  });

  it("starts an empty route at the recommended sets from the route length", () => {
    const harness = mount();
    harness.operations.fleets = [];
    harness.controller.openTrainManager();

    // max(2, ⌈max(2, 2km/4)⌉) = 2
    expect(lastView(harness)).toMatchObject({ totalSets: 0, targetSets: 2, primary: { label: "2편성 들여 운행 시작", cost: formatCost(2 * 168) } });
  });

  it("commits the whole difference once: merges into an equal-car fleet and keeps one undo entry", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    harness.clickPanel({ trainCars: "4" });
    step(harness, 2);

    harness.clickPanel({ trainAction: "commit" });

    expect(harness.operations.fleets).toHaveLength(1);
    expect(harness.operations.fleets[0]).toMatchObject({ id: "f1", cars: 4, sets: 4, purchaseCost: 24 * 4 * 4 });
    expect(harness.economy).toMatchObject({ cash: 808, trainSpent: 192 });
    expect(harness.counters.histories).toBe(1);
    expect(harness.counters.redoClears).toBe(1);
    expect(harness.counters.saved).toBe(1);
    expect(harness.updates).toEqual([{ reason: "fleet-service", selectedId: "r1" }]);
    expect(harness.feedback).toEqual(["confirm"]);
    expect(harness.toasts).toEqual(["1호선 계통에 4량 중전철 2편성을 기존 편성에 합쳐 배정했습니다."]);
    expect(lastView(harness)).toMatchObject({ totalSets: 4, targetSets: 4, canReset: false });
  });

  it("adds a separate fleet for a different car count and never alters existing fleets", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 1);

    harness.clickPanel({ trainAction: "commit" });

    expect(harness.operations.fleets).toHaveLength(2);
    expect(harness.operations.fleets[0]).toMatchObject({ id: "f1", cars: 4, sets: 2, purchaseCost: 192 });
    expect(harness.operations.fleets[1]).toMatchObject({ id: "fleet-new-1", routeId: "r1", serviceId: "svc-1", cars: 7, sets: 1, capacity: 1120, purchaseCost: 168 });
    expect(harness.economy).toMatchObject({ cash: 832, trainSpent: 168 });
    expect(harness.toasts).toEqual(["1호선 계통에 7량 중전철 1편성을 새 편성으로 배정했습니다."]);
  });

  it("reduces smallest-car fleets first without a refund, with one undo entry", () => {
    const harness = mount();
    harness.operations.fleets = [
      { id: "f1", routeId: "r1", serviceId: "svc-1", trainType: "heavy", cars: 4, sets: 2, capacity: 1280, purchaseCost: 192, maintenanceCost: 0.064 },
      { id: "f2", routeId: "r1", serviceId: "svc-1", trainType: "heavy", cars: 8, sets: 1, capacity: 1280, purchaseCost: 192, maintenanceCost: 0.064 },
    ];
    harness.controller.openTrainManager();
    step(harness, -2);
    expect(lastView(harness).primary).toEqual({ label: "2편성 빼기", cost: "환급 없음", disabled: false });

    harness.clickPanel({ trainAction: "commit" });

    expect(harness.operations.fleets.map((fleet) => [fleet.id, fleet.sets])).toEqual([["f2", 1]]);
    expect(harness.economy).toMatchObject({ cash: 1000, trainSpent: 0 });
    expect(harness.counters.histories).toBe(1);
    expect(harness.toasts).toEqual(["1호선 계통의 열차 2편성을 감축했습니다. (4량 2편성 순으로 뺌)"]);
    expect(harness.feedback).toEqual([]);
  });

  it("can remove every set", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, -2);
    harness.clickPanel({ trainAction: "commit" });
    expect(harness.operations.fleets).toHaveLength(0);
    expect(lastView(harness)).toMatchObject({ totalSets: 0, operating: false });
  });

  it("disables the primary with the reason and max affordable sets when career cash is short", () => {
    const harness = mount({ cash: 200 });
    harness.controller.openTrainManager();
    harness.clickPanel({ trainCars: "4" });
    step(harness, 3);

    expect(lastView(harness).primary.disabled).toBe(true);
    expect(lastView(harness).reason).toBe(`자금이 ${formatCost(3 * 96 - 200)} 부족합니다. 지금 자금으로는 최대 4편성까지 가능합니다.`);
    expect(lastView(harness).curveHtml).toContain("game-curve__poor");

    harness.clickPanel({ trainAction: "commit" });
    expect(harness.operations.fleets[0].sets).toBe(2);
    expect(harness.economy.cash).toBe(200);
    expect(harness.toasts).toEqual([`편성 구입 자금이 ${formatCost(88)} 부족합니다.`]);
    expect(harness.counters.histories).toBe(0);

    step(harness, -1);
    expect(lastView(harness).primary.disabled).toBe(false);
  });

  it("does not limit sandbox purchases by cash", () => {
    const harness = mount({ mode: "sandbox", cash: 0 });
    harness.controller.openTrainManager();
    step(harness, 3);

    expect(lastView(harness).primary.disabled).toBe(false);
    expect(lastView(harness).reason).toBeUndefined();
    expect(lastView(harness).curveHtml).not.toContain("game-curve__poor");
  });

  it("cannot pick beyond the depot capacity and offers the depot expansion flow", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 20);

    expect(lastView(harness)).toMatchObject({ targetSets: 10, pickMax: 10, canReviewDepot: true });
    expect(lastView(harness).hint).toBe("기지가 가득 찼습니다(10편성). 더 들이려면 기지를 확장하세요.");
    expect(lastView(harness).curveHtml).toContain('aria-valuemax="10"');

    harness.clickPanel({ trainAction: "depot" });
    expect(harness.selection.depotId).toBe("d1");
    expect(harness.depotViews.at(-1)).toMatchObject({ entityId: "d1" });
  });

  it("explains when the recommendation exceeds the depot capacity", () => {
    const harness = mount({ demand: 6.4 });
    // 2 + ⌈2 × (3.2/0.82 − 1)⌉ = 8편성
    harness.world.depots[0].capacity = 5;
    harness.controller.openTrainManager();
    expect(lastView(harness).hint).toBe("권장 8편성인데 연결된 기지는 5편성까지만 둘 수 있습니다.");
    expect(lastView(harness).presets.find((preset) => preset.id === "rec")?.sets).toBe(5);
  });

  it("clamps a picked target to the depot capacity when the depot shrinks before the commit", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 3);
    harness.world.depots[0].capacity = 3;

    harness.clickPanel({ trainAction: "commit" });

    expect(harness.operations.fleets.reduce((sum, fleet) => sum + fleet.sets, 0)).toBe(3);
  });

  it("re-renders the headway readout and clamps car counts to the train type range", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    expect(lastView(harness).headway).toBe("10.0분");
    expect(lastView(harness).cars).toBe(7);

    harness.clickPanel({ trainCars: "99" });
    expect(lastView(harness).cars).toBe(trainCatalog.heavy.maxCars);
    expect(clampCars("heavy", 1)).toBe(4);
    harness.clickPanel({ trainCars: "1" });
    expect(lastView(harness).cars).toBe(trainCatalog.heavy.minCars);
  });

  it("operates the curve slider with the keyboard", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    harness.trainContent.closestAction = new FakeElement();
    const press = (key: string) => {
      const event = Object.assign(new Event("keydown", { cancelable: true }), { key });
      harness.trainContent.dispatchEvent(event);
      return event;
    };

    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(lastView(harness).targetSets).toBe(3);
    expect(press("Escape").defaultPrevented).toBe(false);
    press("End");
    expect(lastView(harness).targetSets).toBe(10);
    press("Home");
    expect(lastView(harness).targetSets).toBe(0);
    press("PageUp");
    expect(lastView(harness).targetSets).toBe(4);
  });

  it("keeps the picked target across re-renders but restarts from the current sets when reopened", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 2);
    harness.controller.renderTrainManager();
    expect(lastView(harness).targetSets).toBe(4);

    harness.controller.openTrainManager();
    expect(lastView(harness).targetSets).toBe(2);
  });

  it("uses the shared depot operational rule for capacity", () => {
    const harness = mount();
    harness.projects.push({ depotIds: ["d1"], status: "opening-ready" });
    harness.controller.openTrainManager();
    expect(lastView(harness).depotCapacity).toBe(0);
    expect(lastView(harness).pickMax).toBe(2);
    step(harness, 1);
    expect(lastView(harness).targetSets).toBe(2);

    harness.projects[0] = { depotIds: ["d1"], status: "operating" };
    harness.controller.openTrainManager();
    expect(lastView(harness).depotCapacity).toBe(10);
  });

  it("recomputes the forecast when demand, fare or paths change, and keeps header and table in agreement", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    expect(row(harness, "crowding").from).toBe("60%");
    expect(lastView(harness).headway).toBe(row(harness, "headway").from);

    // 입력이 그대로면 다시 계산하지 않는다
    const calls = harness.forecastInputs.length;
    harness.model.demand = 2.4;
    harness.controller.renderTrainManager();
    expect(harness.forecastInputs.length).toBe(calls);
    expect(row(harness, "crowding").from).toBe("60%");

    // 날짜·수요·요금·경로 지문이 바뀌면 곡선·표·프리셋이 모두 새 값
    harness.model.version = "day 2";
    harness.controller.renderTrainManager();
    expect(row(harness, "crowding").from).toBe("120%");
    // 권장은 혼잡 1.12 이상이라 3편성(2.4/3 = 80%)
    expect(lastView(harness).presets.find((preset) => preset.id === "rec")?.note).toBe("혼잡 80%");
    expect(lastView(harness).headway).toBe(row(harness, "headway").from);
  });

  it("recomputes the forecast when the fleets change outside the panel", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    expect(row(harness, "headway").from).toBe("10.0분");

    harness.operations.fleets = harness.operations.fleets.map((fleet) => ({ ...fleet, sets: 4 }));
    harness.controller.renderTrainManager();

    expect(row(harness, "headway").from).toBe("5.0분");
    expect(lastView(harness).headway).toBe("5.0분");
  });

  it("puts the target back on the current sets when the fleets change outside the panel, such as an undo", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 3);
    expect(lastView(harness).targetSets).toBe(5);

    harness.operations.fleets = harness.operations.fleets.map((fleet) => ({ ...fleet, sets: 1 }));
    harness.controller.renderTrainManager();

    expect(lastView(harness)).toMatchObject({ totalSets: 1, targetSets: 1, canReset: false });
  });

  it("has no set cap other than the depot capacity, and explains a disabled ＋", () => {
    const harness = mount();
    harness.world.depots[0].capacity = 45;
    harness.controller.openTrainManager();
    step(harness, 60);

    expect(lastView(harness)).toMatchObject({ targetSets: 45, pickMax: 45, stepUpBlockedReason: "연결된 기지는 45편성까지만 둘 수 있습니다" });
    expect(lastView(harness).hint).toBeDefined();
    expect(lastView(harness).curveHtml).toContain('aria-valuemax="45"');
    expect(harness.trainContent.innerHTML).toContain('disabled title="연결된 기지는 45편성까지만 둘 수 있습니다"');
  });

  it("keeps the number of forecasts bounded when the depot is huge", () => {
    const harness = mount();
    harness.world.depots[0].capacity = 400;
    harness.controller.openTrainManager();

    expect(harness.forecastInputs.length).toBeLessThan(70);
    // 고른 편성 수의 값은 표본이 아니라 실제 예상
    step(harness, 7);
    expect(row(harness, "crowding").to).toBe(`${Math.round(1.2 / 9 * 100)}%`);
    expect(lastView(harness).curveHtml).toContain(`>${Math.round(1.2 / 9 * 100)}%<`);
  });

  it("computes 권장 on the route-wide basis the suggestion card uses", () => {
    // 같은 노선에 계통 둘(2편성 + 3편성), 노선 전체 혼잡 8.5/5 = 1.7
    const harness = mount({ demand: 8.5 });
    harness.operations.services = [...harness.operations.services, service({ id: "svc-2", name: "1호선 완행" })];
    harness.operations.fleets = [...harness.operations.fleets, { id: "f2", routeId: "r1", serviceId: "svc-2", trainType: "heavy", cars: 4, sets: 3, capacity: 1920, purchaseCost: 288, maintenanceCost: 0.096 }];
    harness.controller.openTrainManager();

    // 노선 권장 5 + ⌈5 × (1.7/0.82 − 1)⌉ = 11 → 모자란 6편성을 이 계통(2편성)에 더해 8편성
    expect(lastView(harness).presets.find((preset) => preset.id === "rec")?.sets).toBe(8);
  });

  it("takes 권장 from the live load the suggestion card uses, not from the peak forecast", () => {
    // 첨두 예상은 2편성에서 혼잡 1.7이지만, 카드가 보는 지금의 혼잡은 60%다.
    const harness = mount({ demand: 3.4, liveCrowding: 0.6 });
    harness.controller.openTrainManager();

    // 카드는 혼잡 1.12 미만·대기 8분 미만이면 증편을 권하지 않는다 → 권장 = 지금 2편성
    expect(lastView(harness).presets.find((preset) => preset.id === "rec")?.sets).toBe(2);
    // 곡선·표는 그대로 첨두 기준
    expect(row(harness, "crowding").from).toBe("170%");
  });

  it("reopens the expanded depot panel when the expansion started from the map", async () => {
    const harness = mount();
    harness.controller.openDepotManager("d1");
    harness.clickDepot("expand");
    harness.decisions[0].action();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(harness.world.depots[0].capacity).toBe(14);
    expect(harness.panelManager.current?.kind).toBe("depot");
    expect(harness.depotViews.at(-1)).toMatchObject({ entityId: "d1", level: 2, capacity: 14 });
    expect(harness.trainViews).toHaveLength(0);
  });

  it("returns to the train panel with the picked target after the depot panel is dismissed", () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 3);
    harness.clickPanel({ trainAction: "depot" });
    expect(harness.panelManager.current?.kind).toBe("depot");

    expect(harness.controller.dismissDepotManager()).toBe(true);

    expect(harness.panelManager.current?.kind).toBe("train");
    expect(lastView(harness).targetSets).toBe(5);
  });

  it("returns to the train panel after a depot expansion, with the target kept and the new capacity", async () => {
    const harness = mount();
    harness.controller.openTrainManager();
    step(harness, 3);
    harness.clickPanel({ trainAction: "depot" });
    harness.clickDepot("expand");

    expect(harness.panelManager.current?.kind).toBe("train");
    expect(harness.decisions).toHaveLength(1);
    harness.decisions[0].action();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(harness.world.depots[0].capacity).toBe(14);
    expect(harness.panelManager.current?.kind).toBe("train");
    expect(lastView(harness)).toMatchObject({ targetSets: 5, depotCapacity: 14, pickMax: 14 });
  });

  it("does not open the train panel when the depot panel was not opened from it", () => {
    const harness = mount();
    harness.controller.openDepotManager("d1");

    expect(harness.controller.dismissDepotManager()).toBe(false);
    expect(harness.trainViews).toHaveLength(0);
  });

  it("does not add duplicate panel listeners on repeated render", () => {
    const harness = mount();

    harness.controller.renderTrainManager();
    harness.controller.renderTrainManager();

    const keys = harness.panelManager.listeners.snapshot().map((item) => item.key).sort();
    expect(keys).toEqual(["panel:train:actions", "panel:train:keydown", "panel:train:pointercancel", "panel:train:pointerdown", "panel:train:pointermove", "panel:train:pointerup"]);
  });
});

describe("FleetOperationsController express service", () => {
  it("unlocks express service with terminal stops and opens the stop editor", () => {
    const harness = mount();

    harness.controller.toggleExpressForSelectedRoute();

    expect(harness.counters.histories).toBe(1);
    expect(harness.operations.expressConfigs).toEqual([
      expect.objectContaining({ routeId: "r1", unlocked: true, enabled: true, stopStationIds: ["s1", "s3"] }),
    ]);
    expect(harness.world.routes[0]).toMatchObject({ expressServiceEnabled: true, servicePatterns: [{ id: "sp-express", kind: "express", enabled: true }] });
    expect(harness.counters.tools).toEqual(["expressStop"]);
    expect(harness.counters.expressButtonUpdates).toBe(1);
    expect(harness.updates).toEqual([{ reason: "express-stops", selectedId: "r1" }]);
  });

  it("reopens the stop editor while express stays on, and turns it off from the editor", () => {
    const reopened = mount();
    reopened.operations.expressConfigs = [{ routeId: "r1", unlocked: true, enabled: true, stopStationIds: ["s1", "s3"], unlockCost: 0, extraOperatingCost: 0 }];
    reopened.controller.toggleExpressForSelectedRoute();
    expect(reopened.counters.histories).toBe(0);
    expect(reopened.counters.tools).toEqual(["expressStop"]);
    expect(reopened.operations.expressConfigs[0].enabled).toBe(true);

    const disabled = mount();
    disabled.operations.expressConfigs = [{ routeId: "r1", unlocked: true, enabled: true, stopStationIds: ["s1", "s3"], unlockCost: 0, extraOperatingCost: 0 }];
    disabled.controller.toggleExpressForSelectedRoute();
    disabled.controller.toggleExpressForSelectedRoute();
    expect(disabled.operations.expressConfigs[0].enabled).toBe(false);
    expect(disabled.world.routes[0].expressServiceEnabled).toBe(false);
    expect(disabled.counters.tools).toEqual(["expressStop", "pan"]);
  });

  it("reports when there is no route for express service", () => {
    const harness = mount();
    harness.selection.operationRouteId = "";
    harness.world.routes = [];
    harness.network.routes = [];

    harness.controller.toggleExpressForSelectedRoute();

    expect(harness.facilityReadout.textContent).toBe("급행을 설정할 노선 필요");
    expect(harness.counters.histories).toBe(0);
  });
});

describe("FleetOperationsController stop choices", () => {
  const stopsOf = (harness: ReturnType<typeof mount>) => harness.controller.draftStopIds();
  const startDraft = (harness: ReturnType<typeof mount>, isNew: boolean, stops?: string[]) => {
    harness.controller.install();
    harness.controller.beginDraft(isNew ? "all" : "custom", isNew);
    harness.controller.renderStopChoices(stops);
  };

  it("toggles a station between stop and pass by tapping the pattern, with terminals locked", () => {
    const harness = mount();
    startDraft(harness, false, ["s1", "s2", "s3"]);

    harness.tapStop("s1");
    expect(harness.toasts).toEqual(["가은 필수 정차역입니다."]);
    expect(stopsOf(harness)).toEqual(["s1", "s2", "s3"]);

    harness.tapStop("s2");
    expect(stopsOf(harness)).toEqual(["s1", "s3"]);
    expect(harness.serviceStopList.innerHTML).toContain('data-stop-station="s2" aria-label="나 통과"');
    expect(harness.serviceStopList.innerHTML).toContain('aria-checked="false" data-stop-station="s2"');
    expect(harness.mapEditChrome.at(-1)).toEqual(["s1", "s3"]);
    expect(harness.stopOverlays.at(-1)).toMatchObject({ changedStationId: "s2", service: { stopStationIds: ["s1", "s3"] } });
    expect(harness.controller.draftPreset).toBe("custom");
    expect(harness.presetButtons.filter((button) => button.classList.contains("active")).map((button) => button.dataset.servicePreset)).toEqual(["custom"]);
    expect(harness.operations.services[0].stopStationIds).toEqual(["s1", "s2", "s3"]);

    harness.tapStop("s2");
    expect(stopsOf(harness)).toEqual(["s1", "s2", "s3"]);
  });

  it("marks the stations that differ from the saved service so the change stays visible", () => {
    const harness = mount();
    harness.selection.editingServiceId = "svc-1";
    startDraft(harness, false, ["s1", "s2", "s3"]);

    harness.tapStop("s2");

    expect(harness.serviceStopList.innerHTML).toMatch(/class="game-stop-strip__st is-pass[^"]*is-changed" role="switch" aria-checked="false" data-stop-station="s2"/);
  });

  it("toggles on the map only while map editing and announces the new state", () => {
    const harness = mount();
    startDraft(harness, false, ["s1", "s2", "s3"]);

    harness.controller.toggleStopOnMap("s2");
    expect(stopsOf(harness)).toEqual(["s1", "s2", "s3"]);
    expect(harness.toasts).toEqual([]);

    harness.setMapEditActive(true);
    harness.controller.toggleStopOnMap("s2");

    expect(stopsOf(harness)).toEqual(["s1", "s3"]);
    expect(harness.toasts.at(-1)).toBe("나 · 통과");
    expect(harness.feedback).toEqual(["select"]);
  });

  it("applies the all, transfer and terminal presets and keeps the stops for 직접 고름", () => {
    const harness = mount();
    harness.world.transfers.push({ id: "t1", stationIds: ["s2"] } as unknown as TransferGroup);
    startDraft(harness, true);

    harness.controller.applyPreset("terminal");
    expect(harness.controller.draftPreset).toBe("terminal");
    expect(stopsOf(harness)).toEqual(["s1", "s3"]);
    expect(harness.presetButtons.find((button) => button.dataset.servicePreset === "terminal")?.getAttribute("aria-pressed")).toBe("true");

    harness.controller.applyPreset("transfer");
    expect(stopsOf(harness)).toEqual(["s1", "s2", "s3"]);

    harness.controller.applyPreset("terminal");
    harness.controller.applyPreset("custom");
    expect(harness.controller.draftPreset).toBe("custom");
    expect(stopsOf(harness)).toEqual(["s1", "s3"]);

    harness.controller.applyPreset("all");
    expect(stopsOf(harness)).toEqual(["s1", "s2", "s3"]);
  });

  it("names a new service 「destination + kind」 until the user edits the name", () => {
    const harness = mount();
    startDraft(harness, true);
    expect(harness.serviceNameInput.value).toBe("다행 완행");

    harness.tapStop("s2");
    expect(harness.serviceNameInput.value).toBe("다행 급행");

    harness.controller.applyPreset("all");
    expect(harness.serviceNameInput.value).toBe("다행 완행");

    harness.typeName("내 계통");
    harness.tapStop("s2");
    expect(harness.serviceNameInput.value).toBe("내 계통");
  });

  it("never renames a saved service when its stops change", () => {
    const harness = mount();
    startDraft(harness, false, ["s1", "s2", "s3"]);
    harness.serviceNameInput.value = "1호선 계통";

    harness.tapStop("s2");

    expect(harness.serviceNameInput.value).toBe("1호선 계통");
  });

  it("creates a service and opens the train allocation panel for it", () => {
    const harness = mount();
    harness.selection.serviceId = null;
    startDraft(harness, true);
    harness.tapStop("s2");
    const soundsBefore = harness.feedback.length;

    const created = harness.controller.saveServiceDraft({ allocate: true });

    expect(harness.feedback.slice(soundsBefore)).toEqual(["confirm"]);

    expect(created).toMatchObject({ id: "service-new-1", name: "다행 급행", ownerRouteId: "r1", stopStationIds: ["s1", "s3"], preset: "custom", pathOptionId: "r1:trunk" });
    expect(harness.operations.services.map((item) => item.id)).toEqual(["svc-1", "service-new-1"]);
    expect(harness.counters.histories).toBe(1);
    expect(harness.counters.saved).toBe(1);
    expect(harness.counters.redoClears).toBe(1);
    expect(harness.updates.at(-1)).toEqual({ reason: "fleet-service", selectedId: "r1" });
    expect(harness.savedServices).toEqual([created]);
    expect(harness.selection).toMatchObject({ serviceId: "service-new-1", editingServiceId: "service-new-1", fleetId: null });
    expect(harness.trainViews.at(-1)).toMatchObject({ entityId: "service-new-1", serviceName: "다행 급행", totalSets: 0 });
  });

  it("saves an existing service in place without opening the train panel", () => {
    const harness = mount();
    harness.selection.editingServiceId = "svc-1";
    startDraft(harness, false, ["s1", "s2", "s3"]);
    harness.tapStop("s2");

    const saved = harness.controller.saveServiceDraft();

    expect(saved).toMatchObject({ id: "svc-1", createdAt: 0, stopStationIds: ["s1", "s3"] });
    expect(harness.operations.services).toHaveLength(1);
    expect(harness.operations.services[0].stopStationIds).toEqual(["s1", "s3"]);
    expect(harness.trainViews).toHaveLength(0);
    expect(harness.createdIds).toEqual([]);
  });

  it("previews the changed service with the same path points that saving writes", () => {
    const harness = mount();
    harness.selection.editingServiceId = "svc-1";
    harness.operations.services[0] = { ...harness.operations.services[0], pathCoordinates: [[1, 1], [2, 2]] };
    harness.setPathOption({
      id: "r1:trunk",
      label: "본선 전체",
      routeIds: ["r1"],
      branchIds: [],
      points: [{ lat: 37.12345678, lng: 127.98765432 }, { lat: 37.2, lng: 127.9 }] as unknown as OperatingServicePathOption["points"],
      stationIds: ["s1", "s2", "s3"],
    });
    startDraft(harness, false, ["s1", "s2", "s3"]);

    const preview = harness.controller.draftService(["s1", "s3"]);
    const saved = harness.controller.saveServiceDraft();

    expect(preview?.pathCoordinates).toEqual([[37.123457, 127.987654], [37.2, 127.9]]);
    expect(saved?.pathCoordinates).toEqual(preview?.pathCoordinates);
    expect(harness.stopOverlays.at(-1)?.service?.pathCoordinates).toEqual(preview?.pathCoordinates);
  });

  it("offers every preset for a saved service and keeps the chosen one on save", () => {
    const harness = mount();
    harness.selection.editingServiceId = "svc-1";
    startDraft(harness, false, ["s1", "s2", "s3"]);

    harness.controller.applyPreset("terminal");
    const saved = harness.controller.saveServiceDraft();

    expect(saved).toMatchObject({ id: "svc-1", preset: "terminal", stopStationIds: ["s1", "s3"] });
  });

  it("opens the train allocation panel for a chosen service and drops the old train selection", () => {
    const harness = mount();
    harness.selection.fleetId = "f1";
    harness.selection.setNumber = 2;

    harness.controller.openTrainManagerForService("svc-1");

    expect(harness.selection).toMatchObject({ serviceId: "svc-1", fleetId: null, setNumber: null });
    expect(harness.trainViews.at(-1)).toMatchObject({ entityId: "svc-1", totalSets: 2 });
  });

  it("wires the stop pattern, name input and preset buttons once, even when installed twice", () => {
    const harness = mount();

    harness.controller.install();
    harness.controller.install();

    expect(harness.serviceStopList.listeners.get("click")).toBe(1);
    expect(harness.serviceNameInput.listeners.get("input")).toBe(1);
    for (const button of harness.presetButtons) expect(button.listeners.get("click")).toBe(1);
  });
});

describe("FleetOperationsController depot expansion", () => {
  it("renders the depot panel and asks for confirmation before charging the expansion", () => {
    const harness = mount();

    harness.controller.openDepotManager("d1");

    expect(harness.selection.depotId).toBe("d1");
    expect(harness.depotViews.at(-1)).toMatchObject({ entityId: "d1", level: 1, capacity: 10, expansionDisabled: false });

    harness.clickDepot("expand");

    expect(harness.decisions).toHaveLength(1);
    expect(harness.decisions[0].message).toBe("“중앙 차량기지” 차량기지를 레벨 1 → 2로 확장할까요?");
    expect(harness.decisions[0].confirmLabel).toBe("544억 · 확장 확정");
    expect(harness.decisions[0].intent).toBe("build");
    expect(harness.economy.cash).toBe(1000);
    expect(harness.world.depots[0].level).toBe(1);

    harness.decisions[0].action();
    return Promise.resolve().then(() => {
      expect(harness.world.depots[0]).toMatchObject({ level: 2, capacity: 14, maintenanceCost: 3.12, constructionCost: 1044 });
      expect(harness.economy).toMatchObject({ cash: 456, constructionSpent: 594 });
      expect(harness.undoSnapshots).toEqual([{ marker: "snapshot" }]);
      expect(harness.counters.redoClears).toBe(1);
      expect(harness.toasts).toContain("차량기지를 확장했습니다.");
      expect(harness.feedback).toEqual(["build"]);
      expect(harness.domainUpdates).toHaveLength(2);
    });
  });

  it("refuses an expansion that is already saving, at max level, or from a stale confirmation", async () => {
    const busy = mount();
    busy.inFlight.add("other");
    await expect(busy.controller.expandDepot("d1")).resolves.toBe(false);
    expect(busy.world.depots[0].level).toBe(1);

    const maxed = mount();
    maxed.world.depots[0].level = 5;
    await expect(maxed.controller.expandDepot("d1")).resolves.toBe(false);
    expect(maxed.toasts).toEqual(["최대 확장 레벨 5에 도달했습니다."]);

    const stale = mount();
    await expect(stale.controller.expandDepot("d1", { level: 1, cost: 999, slotId: "slot-a" })).resolves.toBe(false);
    expect(stale.toasts).toEqual(["기지 또는 비용이 변경됐습니다. 확장 내용을 다시 검토해 주세요."]);
    expect(stale.world.depots[0].level).toBe(1);
  });

  it("rolls back the depot and money when saving the expansion fails", async () => {
    const harness = mount();
    harness.setFlush(async () => { throw new Error("disk full"); });

    await expect(harness.controller.expandDepot("d1")).resolves.toBe(false);

    expect(harness.world.depots[0]).toMatchObject({ level: 1, capacity: 10, maintenanceCost: 2.4, constructionCost: 500 });
    expect(harness.economy).toMatchObject({ cash: 1000, constructionSpent: 50 });
    expect(harness.errors[0]).toContain("확장을 저장하지 못해 기지와 비용을 복구했습니다.");
    expect(harness.toasts).not.toContain("차량기지를 확장했습니다.");
    expect(harness.inFlight.size).toBe(0);
    expect(harness.undoSnapshots).toEqual([]);
  });
});
