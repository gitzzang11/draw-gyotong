import { describe, expect, it, vi } from "vitest";
import type { SoundKind } from "../src/audio/soundFeedback";
import { isDepotOperational, type DepotStatusProject } from "../src/domain/depotStatus";
import type { EconomyState } from "../src/domain/financeStateTypes";
import type { Depot, RouteLine, Station, TransferGroup } from "../src/domain/networkTypes";
import type { NetworkState } from "../src/domain/networkState";
import type { ExpressConfig } from "../src/domain/operationsState";
import { OperationsState } from "../src/domain/operationsState";
import { clampCars, trainCatalog } from "../src/domain/trainTypes";
import type { DemandResponsiveForecast } from "../src/operatingForecast";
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

function mount(options: { mode?: "career" | "sandbox"; cash?: number; forecast?: DemandResponsiveForecast } = {}) {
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
  trainPanel.renderView = (view, onClick, onChange) => {
    trainViews.push(view);
    originalTrainRenderView(view, onClick, onChange);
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
  const presetButtons = ["all", "transfer", "terminal"].map((preset) => {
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

  const operation = (target: OperatingService): OperatingServiceOperation => {
    const sets = operations.fleets.filter((fleet) => fleet.serviceId === target.id).reduce((sum, fleet) => sum + fleet.sets, 0);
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
      getSelectedRouteId: () => selection.selectedRouteId,
    },
    rules: {
      getRouteTrainType: () => "heavy",
      getServiceOperation: (target) => operation(target),
      calculateForecast: (fleetSource) => {
        forecastInputs.push(fleetSource?.map((fleet) => ({ sets: fleet.sets, cars: fleet.cars, trainType: fleet.trainType })));
        return options.forecast ?? {
          crowding: 0.5,
          waitMin: 3,
          satisfaction: 80,
          demand: 1234,
          revenue: 500,
          expenses: 100,
          netProfit: 400,
          captureRate: 0.6,
          segmentCongestion: [],
          routeSummaries: [],
          groupMetrics: [],
        };
      },
      getLatestDailyRecord: () => ({ day: 1, revenue: 400, expenses: 120, passengers: 900, satisfaction: 70, transitShare: 0.4, assets: 0, liabilities: 0 }),
      getExpressConfig: (routeId) => operations.expressConfigs.find((config) => config.routeId === routeId) ?? {
        routeId,
        unlocked: false,
        enabled: false,
        stopStationIds: ["s1", "s3"],
        unlockCost: 18000,
        extraOperatingCost: 650,
      },
      getPathOption: () => pathOption,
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
  const changeCars = (value: string) => {
    controller.renderTrainManager();
    trainContent.id = "modalCarCountSelect";
    trainContent.value = value;
    trainContent.queries.set("#modalCarCountSelect", trainContent);
    trainContent.dispatchEvent(new Event("change"));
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
    stopOverlays, mapEditChrome, forecastInputs,
    clickPanel, changeCars, clickDepot,
    inFlight,
    setFlush: (next: () => Promise<unknown>) => { flush = next; },
    setMapEditActive: (value: boolean) => { mapEditActive = value; },
    setPathOption: (option: OperatingServicePathOption | undefined) => { pathOption = option; },
    setStopChoices: (values: string[]) => {
      serviceStopList.queryAll.set('input[type="checkbox"]', values.map((value) => ({ checked: true, value, classList: new FakeClassList(), dataset: {}, setAttribute: () => undefined })));
    },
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
  it("buys one more set, charging the per-set price and refreshing the fleet views", () => {
    const harness = mount();

    harness.clickPanel({ fleetStep: "1", fleetId: "f1" });

    const fleet = harness.operations.fleets[0];
    expect(fleet.sets).toBe(3);
    // 중전철 4량 편성 = 96억, 편성 수가 바뀌면 편성 전체 구입비도 다시 계산한다.
    expect(fleet.purchaseCost).toBe(24 * 4 * 3);
    expect(harness.economy).toMatchObject({ cash: 904, trainSpent: 96 });
    expect(harness.counters.saved).toBe(1);
    expect(harness.counters.histories).toBe(1);
    expect(harness.counters.redoClears).toBe(1);
    // 구매는 `fleet-service` 갱신만 요청한다(부모 동작 그대로: 자금 정보판은 다음 갱신에서 따라온다).
    expect(harness.updates).toEqual([{ reason: "fleet-service", selectedId: "r1" }]);
    expect(harness.domainUpdates).toEqual([]);
    expect(harness.toasts).toEqual(["1호선 계통에 열차 1편성을 추가했습니다."]);
  });

  it("refuses a set when the connected depot is full or the career balance is short", () => {
    const full = mount();
    full.operations.fleets = full.operations.fleets.map((fleet) => ({ ...fleet, sets: 10 }));
    full.clickPanel({ fleetStep: "1", fleetId: "f1" });
    expect(full.operations.fleets[0].sets).toBe(10);
    expect(full.toasts).toEqual(["차량기지 수용량이 부족합니다. 기지를 확장하거나 연결 상태를 확인하세요."]);

    const broke = mount({ cash: 50 });
    broke.clickPanel({ fleetStep: "1", fleetId: "f1" });
    expect(broke.operations.fleets[0].sets).toBe(2);
    expect(broke.economy.cash).toBe(50);
    expect(broke.toasts).toEqual(["편성 구입 자금이 46억 부족합니다."]);
    expect(broke.counters.histories).toBe(0);
  });

  it("adds a new fleet with the clamped car count and guards depot capacity", () => {
    const harness = mount();
    harness.trainContent.queries.set("#modalCarCountSelect", harness.trainContent);
    harness.trainContent.value = "6";

    harness.clickPanel({ trainAction: "add" });

    expect(harness.createdIds).toEqual(["fleet-new-1"]);
    expect(harness.operations.fleets).toHaveLength(2);
    expect(harness.operations.fleets[1]).toMatchObject({ id: "fleet-new-1", routeId: "r1", serviceId: "svc-1", cars: 6, sets: 1, capacity: 960, purchaseCost: 144 });
    expect(harness.economy).toMatchObject({ cash: 856, trainSpent: 144 });
    expect(harness.feedback).toEqual(["confirm"]);
    expect(harness.toasts).toEqual(["1호선 계통에 신규 6량 중전철 1편성을 배정했습니다."]);

    const full = mount();
    full.operations.fleets = full.operations.fleets.map((fleet) => ({ ...fleet, sets: 10 }));
    full.clickPanel({ trainAction: "add" });
    expect(full.operations.fleets).toHaveLength(1);
  });

  it("clamps the car count change to the train type range and refreshes the forecast preview", () => {
    const harness = mount();
    const addCost = new FakeElement();
    harness.trainContent.queries.set("#modalAddFleetButton [data-add-cost]", addCost);
    const forecastCell = new FakeElement();
    harness.trainContent.queries.set('[data-operating-forecast="demand"]', forecastCell);

    harness.changeCars("99");

    expect(addCost.textContent).toBe(formatCost(trainCatalog.heavy.pricePerCar * trainCatalog.heavy.maxCars));
    expect(harness.forecastInputs.at(-1)).toEqual([
      { sets: 2, cars: 4, trainType: "heavy" },
      { sets: 1, cars: 10, trainType: "heavy" },
    ]);
    expect(forecastCell.textContent).toBe("1,234명");

    harness.changeCars("1");
    expect(addCost.textContent).toBe(formatCost(trainCatalog.heavy.pricePerCar * trainCatalog.heavy.minCars));
    expect(clampCars("heavy", 1)).toBe(4);
    expect(harness.forecastInputs.at(-1)?.at(-1)).toMatchObject({ cars: 4 });
  });

  it("re-renders the headway readout after a set is added", () => {
    const harness = mount();
    harness.controller.renderTrainManager();
    expect(harness.trainViews.at(-1)?.headway).toBe("10.0분");

    harness.clickPanel({ fleetStep: "1", fleetId: "f1" });

    expect(harness.trainViews.at(-1)?.headway).toBe("6.7분");
    expect(harness.trainViews.at(-1)?.totalSets).toBe(3);
  });

  it("removes a fleet entirely when its last set is removed", () => {
    const harness = mount();
    harness.operations.fleets = harness.operations.fleets.map((fleet) => ({ ...fleet, sets: 1 }));

    harness.clickPanel({ fleetStep: "-1", fleetId: "f1" });

    expect(harness.operations.fleets).toHaveLength(0);
    expect(harness.toasts).toEqual(["1호선 계통의 열차 편성을 감축했습니다."]);
  });

  it("buys a fleet for the selected route through the line card with the depot-capacity guard", () => {
    const harness = mount();
    harness.carCountInput.value = "8";
    harness.setCountInput.value = "1";

    harness.controller.buyTrainsForSelectedRoute();

    expect(harness.operations.fleets).toHaveLength(2);
    expect(harness.operations.fleets[1]).toMatchObject({ cars: 8, sets: 1, purchaseCost: 192, capacity: 1280 });
    expect(harness.economy).toMatchObject({ cash: 808, trainSpent: 192 });
    expect(harness.feedback).toEqual(["confirm"]);
    expect(harness.updates).toEqual([{ reason: "fleet-service", selectedId: "r1" }]);

    const blocked = mount();
    blocked.world.depots[0].capacity = 0;
    blocked.controller.buyTrainsForSelectedRoute();
    expect(blocked.facilityReadout.textContent).toBe("차량기지가 노선과 연결되지 않았습니다. 기지 경계를 노선 가까이에 지정해 주세요.");
    expect(blocked.toasts).toHaveLength(1);
    expect(blocked.operations.fleets).toHaveLength(1);
  });

  it("uses the shared depot operational rule for capacity and purchases", () => {
    const harness = mount();
    harness.projects.push({ depotIds: ["d1"], status: "opening-ready" });
    harness.controller.renderTrainManager();
    expect(harness.trainViews.at(-1)?.depotCapacity).toBe(0);

    harness.clickPanel({ fleetStep: "1", fleetId: "f1" });
    expect(harness.operations.fleets[0].sets).toBe(2);
    expect(harness.toasts).toEqual(["차량기지 수용량이 부족합니다. 기지를 확장하거나 연결 상태를 확인하세요."]);

    harness.projects[0] = { depotIds: ["d1"], status: "operating" };
    harness.controller.renderTrainManager();
    expect(harness.trainViews.at(-1)?.depotCapacity).toBe(10);
  });

  it("does not add duplicate panel listeners on repeated render", () => {
    const harness = mount();

    harness.controller.renderTrainManager();
    harness.controller.renderTrainManager();

    const keys = harness.panelManager.listeners.snapshot().map((item) => item.key).sort();
    expect(keys).toEqual(["panel:train:actions", "panel:train:fields"]);

    harness.operations.fleets = harness.operations.fleets.map((fleet) => ({ ...fleet, sets: 2 }));
    harness.clickPanel({ fleetStep: "1", fleetId: "f1" });
    expect(harness.operations.fleets[0].sets).toBe(3);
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
  it("keeps terminals checked and disabled and marks directly edited presets custom", () => {
    const harness = mount();
    harness.setMapEditActive(true);
    harness.setStopChoices(["s1", "s2", "s3"]);

    harness.controller.toggleStopOnMap("s1");
    expect(harness.toasts).toEqual(["가은 필수 정차역입니다."]);
    expect(harness.mapEditChrome).toEqual([]);

    harness.controller.toggleStopOnMap("s2");

    expect(harness.operations.services[0].stopStationIds).toEqual(["s1", "s2", "s3"]);
    expect(harness.serviceStopList.innerHTML).toContain('value="s1" checked disabled');
    expect(harness.serviceStopList.innerHTML).toContain('value="s2"  ');
    expect(harness.serviceStopList.innerHTML).toContain('value="s3" checked disabled');
    expect(harness.mapEditChrome.at(-1)).toEqual(["s1", "s3"]);
    expect(harness.stopOverlays.at(-1)).toMatchObject({ changedStationId: "s2", service: { stopStationIds: ["s1", "s3"] } });
    expect(harness.controller.draftPreset).toBe("custom");
    expect(harness.presetButtons.every((button) => !button.classList.contains("active"))).toBe(true);
    expect(harness.toasts.at(-1)).toBe("나 · 통과");
    expect(harness.feedback).toEqual(["select", "select"]);
  });

  it("applies presets to the stop list and ignores toggles outside map editing", () => {
    const harness = mount();

    harness.controller.applyPreset("terminal");

    expect(harness.controller.draftPreset).toBe("terminal");
    expect(harness.mapEditChrome.at(-1)).toEqual(["s1", "s3"]);
    expect(harness.presetButtons.find((button) => button.dataset.servicePreset === "terminal")?.getAttribute("aria-pressed")).toBe("true");

    harness.controller.toggleStopOnMap("s2");
    expect(harness.toasts).toEqual([]);
  });

  it("wires the stop list and preset buttons once, even when installed twice", () => {
    const harness = mount();

    harness.controller.install();
    harness.controller.install();

    expect(harness.serviceStopList.listeners.get("change")).toBe(1);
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
