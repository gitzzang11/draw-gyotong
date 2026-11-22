/**
 * 열차 편성·운행 계통·차량기지 패널과 게임 상태를 잇는 컨트롤러.
 *
 * TrainPanel·DepotPanel에 무엇을 그릴지 정하고, 편성 구입/증감·차량 수 변경·급행 설정·정차역 선택·
 * 차량기지 확장/철거 같은 조작을 게임 상태에 반영한다. 게임 상태·계산·저장·지도/HUD 갱신은 모두
 * 주입받은 접근자가 맡는다(이 모듈은 DOM을 직접 찾지 않고, 게임 규칙도 새로 만들지 않는다).
 * 버튼·입력칸 리스너는 패널(PanelManager)이 패널 범위로 한 번만 연결하므로 다시 그려도 쌓이지 않는다.
 */
import type { LatLng } from "leaflet";
import { constructionSubsidy, payableConstructionCost } from "../domain/constructionSubsidy.ts";
import { calculateDepotCapacity, calculateDepotMaintenance, getDepotExpansionQuote, maxDepotLevel } from "../domain/depotExpansion.ts";
import type { DailyStatisticsRecord, EconomyState } from "../domain/financeStateTypes.ts";
import { updateFleetSetCount } from "../domain/fleetMetrics.ts";
import type { Depot, RouteLine } from "../domain/networkTypes.ts";
import type { NetworkState } from "../domain/networkState.ts";
import { replaceExpressConfigForRoute } from "../domain/operationsMutations.ts";
import type { ExpressConfig, OperationsState, TrainFleet } from "../domain/operationsState.ts";
import { clampCars, defaultCars, roundCost, trainCatalog, type TrainType } from "../domain/trainTypes.ts";
import type { DemandResponsiveForecast } from "../operatingForecast.ts";
import { applyStopPreset, toggleOperatingServiceStop, type OperatingService, type OperatingServiceOperation, type StopPreset } from "../operatingService.ts";
import { normalizeServiceStops } from "../simulation/expressService.ts";
import type { UpdateDomain, UpdateReason } from "../updateScheduler.ts";
import type { SoundKind } from "../audio/soundFeedback.ts";
import type { DepotPanel, DepotPanelView } from "./depotPanel.ts";
import { formatCost } from "./displayFormatters.ts";
import { escapeHtml } from "./inspectorMarkup.ts";
import { operatingComparisonMetrics, operatingMetricText, renderOperatingForecastTable } from "./operatingForecastTable.ts";
import type { TrainPanel, TrainPanelView } from "./trainPanel.ts";

/** 운행 계통 편집기에서 고를 수 있는 경로(본선·분기·직결). */
export type OperatingServicePathOption = {
  id: string;
  label: string;
  routeIds: string[];
  branchIds: string[];
  points: LatLng[];
  stationIds: string[];
};

type FleetTool = "pan" | "expressStop";

export type FleetOperationsDependencies<TSnapshot> = {
  /** 게임 상태(게임이 소유한다) */
  state: {
    getOperations: () => OperationsState;
    getNetwork: () => NetworkState;
    getEconomy: () => EconomyState;
    setEconomy: (economy: EconomyState) => void;
    getGameMode: () => "career" | "sandbox";
    getSlotId: () => string;
    getCityId: () => string;
    /** 도시·난이도 건설비 배수(차량기지 확장 견적에 쓴다) */
    getCostMultiplier: () => number;
    /** 커리어 국비 보조율(샌드박스 0) */
    getSubsidyRate: () => number;
    hasActiveSession: () => boolean;
    isDepotOperational: (depotId: string) => boolean;
    /** 저장 중인 차량기지 확장(같은 기지를 두 번 확장하지 않는다) */
    getDepotExpansionsInFlight: () => Set<string>;
  };
  /** 선택 상태(패널이 무엇을 보여 줄지) */
  selection: {
    getServiceId: () => string | null;
    getFleetId: () => string | null;
    getSetNumber: () => number | null;
    getOperationRouteId: () => string;
    getDepotId: () => string | null;
    setDepotId: (depotId: string | null) => void;
    getEditingServiceId: () => string | null;
    getSelectedRouteId: () => string | null;
  };
  /** 게임 계산·규칙 */
  rules: {
    getRouteTrainType: (route: RouteLine | undefined) => TrainType;
    getServiceOperation: (service: OperatingService) => OperatingServiceOperation;
    calculateForecast: (fleetSource?: readonly TrainFleet[]) => DemandResponsiveForecast;
    getLatestDailyRecord: () => DailyStatisticsRecord | undefined;
    getExpressConfig: (routeId: string) => ExpressConfig;
    getPathOption: () => OperatingServicePathOption | undefined;
  };
  /** 패널·DOM·지도 표시 */
  ui: {
    getTrainPanel: () => TrainPanel | null;
    getDepotPanel: () => DepotPanel | null;
    getTrainPanelContent: () => HTMLElement | null;
    getFacilityReadout: () => HTMLElement | null;
    getCarCountInput: () => HTMLInputElement | null;
    getSetCountInput: () => HTMLInputElement | null;
    getServiceEditor: () => HTMLElement | null;
    getServiceStopList: () => HTMLElement | null;
    getServiceNameInput: () => HTMLInputElement | null;
    isStopMapEditActive: () => boolean;
    renderStopMapOverlay: (service?: OperatingService, changedStationId?: string) => void;
    renderStopMapEditChrome: (stopIds: string[]) => void;
    setTool: (tool: FleetTool) => void;
    getActiveTool: () => string;
    updateExpressButton: () => void;
  };
  /** 저장·알림·되돌리기 */
  runtime: {
    requestStateSave: (kind?: "normal" | "immediate") => void;
    requestUpdate: (reason: UpdateReason, selectedId?: string) => void;
    requestUpdateDomains: (domains: readonly UpdateDomain[], selectedId?: string) => void;
    updateEconomyHud: () => void;
    showToast: (message: string) => void;
    showError: (message: string) => void;
    playFeedback: (kind: SoundKind) => void;
    openDecisionDialog: (
      message: string,
      warning: string,
      confirmLabel: string,
      action: () => void,
      intent?: "danger" | "build",
      title?: string,
    ) => void;
    demolishDepots: (depotIds: string[]) => void;
    pushHistory: () => void;
    recordUndoSnapshot: (snapshot: TSnapshot) => void;
    clearRedo: () => void;
    captureSnapshot: () => TSnapshot;
    flushStateSave: () => Promise<unknown>;
    createId: (prefix: string) => string;
  };
};

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function setText(element: HTMLElement | null, text: string) {
  if (element) element.textContent = text;
}

export class FleetOperationsController<TSnapshot = unknown> {
  /** 편집 중인 운행 계통의 정차 프리셋(정차역을 하나라도 직접 바꾸면 custom) */
  private preset: StopPreset = "all";
  private installed = false;

  constructor(private readonly deps: FleetOperationsDependencies<TSnapshot>) {}

  /** 정차역 목록·정차 프리셋 버튼을 한 번만 연결한다(다시 불러도 리스너가 쌓이지 않는다). */
  install() {
    if (this.installed) return;
    this.installed = true;
    this.deps.ui.getServiceStopList()?.addEventListener("change", () => {
      this.preset = "custom";
      this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLElement>("[data-service-preset]").forEach((button) => button.classList.remove("active"));
      this.renderStopChoices(this.draftStopIds());
    });
    this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLButtonElement>("[data-service-preset]").forEach((button) => {
      button.addEventListener("click", () => this.applyPreset(button.dataset.servicePreset as StopPreset));
    });
  }

  get draftPreset(): StopPreset {
    return this.preset;
  }

  /** 편집기를 열 때 프리셋 버튼만 현재 값에 맞춘다(정차역 목록은 부르는 쪽이 그린다). */
  selectPreset(preset: StopPreset) {
    this.preset = preset;
    this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLElement>("[data-service-preset]").forEach((button) => {
      button.classList.toggle("active", button.dataset.servicePreset === preset);
    });
  }

  /** 게임을 새로 시작할 때처럼 프리셋만 초기화한다. */
  resetPreset() {
    this.preset = "all";
  }

  /** 프리셋 버튼을 눌렀을 때: 프리셋을 적용해 정차역 목록을 다시 그린다. */
  applyPreset(preset: StopPreset) {
    this.preset = preset;
    this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLElement>("[data-service-preset]").forEach((button) => {
      button.classList.toggle("active", button.dataset.servicePreset === preset);
      button.setAttribute("aria-pressed", String(button.dataset.servicePreset === preset));
    });
    this.renderStopChoices();
  }

  /** 편집기 정차역 목록에서 체크된 역(초안). */
  draftStopIds(): string[] {
    return Array.from(this.deps.ui.getServiceStopList()?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])
      .filter((input) => input.checked)
      .map((input) => input.value);
  }

  /** 정차역 목록을 경로의 역 순서로 그리고, 같은 내용을 지도 미리보기에도 넘긴다. */
  renderStopChoices(selectedStopIds?: string[], changedStationId?: string) {
    const stopList = this.deps.ui.getServiceStopList();
    const option = this.deps.rules.getPathOption();
    if (!stopList || !option) {
      if (stopList) stopList.innerHTML = `<p class="game-inspector__note">선택 가능한 경로가 없습니다.</p>`;
      return;
    }
    const network = this.deps.state.getNetwork();
    const transferIds = new Set(network.transfers.flatMap((transfer) => transfer.stationIds));
    const selectedStops = selectedStopIds ?? applyStopPreset(this.preset, option.stationIds, transferIds);
    const stops = option.stationIds.filter((id, index) => selectedStops.includes(id) || index === 0 || index === option.stationIds.length - 1);
    stopList.innerHTML = option.stationIds.map((stationId, index) => {
      const station = network.stations.find((item) => item.id === stationId);
      const terminal = index === 0 || index === option.stationIds.length - 1;
      return `<label class="game-check game-stop-item"><input type="checkbox" value="${stationId}" ${stops.includes(stationId) || terminal ? "checked" : ""} ${terminal ? "disabled" : ""}/><span>${escapeHtml(station?.name ?? stationId)}</span><small>${terminal ? "기점·종점 (필수)" : transferIds.has(stationId) ? "환승역" : "통과 가능"}</small></label>`;
    }).join("");
    this.deps.ui.renderStopMapEditChrome(stops);
    const preview: OperatingService = {
      id: this.deps.selection.getEditingServiceId() ?? "preview",
      name: this.deps.ui.getServiceNameInput()?.value ?? "preview",
      ownerRouteId: this.deps.selection.getSelectedRouteId() ?? "",
      routeIds: option.routeIds,
      branchIds: option.branchIds,
      pathOptionId: option.id,
      pathCoordinates: option.points.map((point) => [point.lat, point.lng]),
      stationIds: option.stationIds,
      stopStationIds: stops,
      preset: this.preset,
      createdAt: Date.now(),
    };
    this.deps.ui.renderStopMapOverlay(preview, changedStationId);
  }

  /** 지도에서 역을 눌러 정차·통과를 바꾼다(기점·종점은 필수 정차역). */
  toggleStopOnMap(stationId: string) {
    if (!this.deps.ui.isStopMapEditActive()) return;
    const option = this.deps.rules.getPathOption();
    if (!option) return;
    const station = this.deps.state.getNetwork().stations.find((item) => item.id === stationId);
    const result = toggleOperatingServiceStop(option.stationIds, this.draftStopIds(), stationId);
    if (result.locked) {
      this.deps.runtime.showToast(`${station?.name ?? "기점·종점"}은 필수 정차역입니다.`);
      this.deps.runtime.playFeedback("select");
      return;
    }
    if (!result.changed) return;
    this.preset = "custom";
    this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLElement>("[data-service-preset]").forEach((button) => button.classList.remove("active"));
    this.renderStopChoices(result.stopStationIds, stationId);
    const isStop = result.stopStationIds.includes(stationId);
    this.deps.runtime.showToast(`${station?.name ?? stationId} · ${isStop ? "정차" : "통과"}`);
    this.deps.runtime.playFeedback("select");
  }

  /** 선택한 운행 계통의 편성 관리 패널(편성·배차·예상 효과·차량 수·구입). */
  renderTrainManager() {
    const panel = this.deps.ui.getTrainPanel();
    if (!panel) return;
    const operations = this.deps.state.getOperations();
    const service = operations.services.find((item) => item.id === this.deps.selection.getServiceId());
    const route = this.deps.state.getNetwork().routes.find((item) => item.id === service?.ownerRouteId);
    if (!route || !service) {
      panel.render("none", `<div class="dg-panel__body"><p class="dg-panel__section game-inspector__note">선택된 운행 계통이 없습니다.</p></div>`, this.handlePanelClick, this.handlePanelChange);
      return;
    }

    const routeFleets = operations.fleets.filter((fleet) => fleet.serviceId === service.id);
    const totalSets = routeFleets.reduce((sum, fleet) => sum + fleet.sets, 0);
    const connectedDepotCapacity = this.connectedDepotCapacity(service.routeIds);
    const operation = this.deps.rules.getServiceOperation(service);
    const selectedFleet = routeFleets.find((fleet) => fleet.id === this.deps.selection.getFleetId());
    const selectedSetNumber = this.deps.selection.getSetNumber();
    const operatingForecast = this.deps.rules.calculateForecast();
    const routeType = this.deps.rules.getRouteTrainType(route);
    const defaultSpec = trainCatalog[routeType];
    const routeDefaultCars = defaultCars(routeType);
    const view: TrainPanelView = {
      entityId: service.id,
      serviceName: service.name,
      color: route.color,
      selectedTrain: selectedFleet ? `${trainCatalog[selectedFleet.trainType].label} · ${selectedFleet.cars}량${selectedSetNumber ? ` · ${selectedSetNumber}편성` : ""}` : undefined,
      operating: operation.enabled,
      totalSets,
      headway: operation.headwayMin > 0 ? `${operation.headwayMin.toFixed(1)}분` : "-",
      hourlyCapacity: operation.hourlyCapacity,
      stopCount: service.stopStationIds.length,
      depotCapacity: connectedDepotCapacity,
      forecastHtml: this.renderForecastComparison(operatingForecast),
      fleets: routeFleets.map((fleet) => {
        const spec = trainCatalog[fleet.trainType];
        return {
          id: fleet.id,
          label: spec.label,
          cars: fleet.cars,
          capacity: spec.capacityPerCar * fleet.cars,
          speedKmh: spec.speedKmh,
          sets: fleet.sets,
          addCost: formatCost(Math.round(spec.pricePerCar * fleet.cars)),
        };
      }),
      // 선택 상자의 기본값(노선 차종 기본 편성)과 같은 구입비
      addCost: formatCost(Math.round(defaultSpec.pricePerCar * routeDefaultCars)),
      trainTypeLabel: defaultSpec.label,
      trainTypeSummary: `${defaultSpec.capacityPerCar}명/량 · ${defaultSpec.speedKmh}km/h · ${defaultSpec.minCars}~${defaultSpec.maxCars}량`,
      carOptions: Array.from({ length: defaultSpec.maxCars - defaultSpec.minCars + 1 }, (_, index) => defaultSpec.minCars + index),
      defaultCars: routeDefaultCars,
    };
    panel.renderView(view, this.handlePanelClick, this.handlePanelChange);
  }

  /** 편성당 차량 수를 바꾸면 구입비와 예상 효과를 다시 계산한다(차량 수는 차종 범위로 맞춘다). */
  private readonly handlePanelChange = (event: Event) => {
    const target = event.target as HTMLSelectElement;
    if (target.id !== "modalCarCountSelect") return;
    const operations = this.deps.state.getOperations();
    const service = operations.services.find((item) => item.id === this.deps.selection.getServiceId());
    const route = this.deps.state.getNetwork().routes.find((item) => item.id === service?.ownerRouteId);
    if (!route || !service) return;
    const trainType = this.deps.rules.getRouteTrainType(route);
    const content = this.deps.ui.getTrainPanelContent();
    const cars = clampCars(trainType, Number(content?.querySelector<HTMLSelectElement>("#modalCarCountSelect")?.value ?? defaultCars(trainType)));
    const spec = trainCatalog[trainType];
    setText(content?.querySelector<HTMLElement>("#modalAddFleetButton [data-add-cost]") ?? null, formatCost(Math.round(spec.pricePerCar * cars)));
    const previewFleet: TrainFleet = {
      id: "forecast-preview",
      routeId: route.id,
      serviceId: service.id,
      trainType,
      cars,
      sets: 1,
      capacity: spec.capacityPerCar * cars,
      purchaseCost: spec.pricePerCar * cars,
      maintenanceCost: roundCost(spec.maintenancePerCar * cars),
    };
    this.updateForecastComparison(this.deps.rules.calculateForecast([...operations.fleets, previewFleet]));
  };

  /** 편성 관리 패널의 ＋/−·새 편성 구입. 차량기지 수용량과 자금을 먼저 검사한다. */
  private readonly handlePanelClick = (event: Event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!button) return;
    const operations = this.deps.state.getOperations();
    const service = operations.services.find((item) => item.id === this.deps.selection.getServiceId());
    const route = this.deps.state.getNetwork().routes.find((item) => item.id === service?.ownerRouteId);
    if (!route || !service) return;
    const connectedDepotCapacity = this.connectedDepotCapacity(service.routeIds);
    if (button.dataset.fleetStep === "1") {
      const fleet = operations.fleets.find((item) => item.id === button.dataset.fleetId);
      if (!fleet) return;
      const currentRouteSets = operations.fleets.filter((item) => item.serviceId === service.id).reduce((sum, item) => sum + item.sets, 0);
      if (currentRouteSets >= connectedDepotCapacity) {
        this.deps.runtime.showToast("차량기지 수용량이 부족합니다. 기지를 확장하거나 연결 상태를 확인하세요.");
        return;
      }
      const purchaseCost = Math.round(trainCatalog[fleet.trainType].pricePerCar * fleet.cars);
      if (this.careerCashShortage(purchaseCost)) return;
      this.deps.runtime.pushHistory();
      operations.fleets = operations.fleets.map((item) => item.id === fleet.id ? updateFleetSetCount(item, item.sets + 1) : item);
      this.payPurchase(purchaseCost);
      this.deps.runtime.clearRedo();
      this.deps.runtime.requestStateSave();
      this.renderTrainManager();
      this.deps.runtime.requestUpdate("fleet-service", route.id);
      this.deps.runtime.updateEconomyHud();
      this.deps.runtime.showToast(`${service.name}에 열차 1편성을 추가했습니다.`);
      return;
    }
    if (button.dataset.fleetStep === "-1") {
      const fleet = operations.fleets.find((item) => item.id === button.dataset.fleetId);
      if (!fleet) return;
      this.deps.runtime.pushHistory();
      operations.fleets = fleet.sets > 1
        ? operations.fleets.map((item) => item.id === fleet.id ? updateFleetSetCount(item, item.sets - 1) : item)
        : operations.fleets.filter((item) => item.id !== fleet.id);
      this.deps.runtime.clearRedo();
      this.deps.runtime.requestStateSave();
      this.renderTrainManager();
      this.deps.runtime.requestUpdate("fleet-service", route.id);
      this.deps.runtime.showToast(`${service.name}의 열차 편성을 감축했습니다.`);
      return;
    }
    if (button.dataset.trainAction !== "add") return;
    const trainType = this.deps.rules.getRouteTrainType(route);
    const content = this.deps.ui.getTrainPanelContent();
    const cars = clampCars(trainType, Number(content?.querySelector<HTMLSelectElement>("#modalCarCountSelect")?.value ?? defaultCars(trainType)));
    const spec = trainCatalog[trainType];
    const currentRouteSets = operations.fleets.filter((fleet) => fleet.serviceId === service.id).reduce((sum, fleet) => sum + fleet.sets, 0);
    if (currentRouteSets >= connectedDepotCapacity) {
      this.deps.runtime.showToast("차량기지 수용량이 부족합니다. 기지를 확장하거나 연결 상태를 확인하세요.");
      return;
    }
    const purchaseCost = Math.round(spec.pricePerCar * cars);
    if (this.careerCashShortage(purchaseCost)) return;
    this.deps.runtime.pushHistory();
    operations.replaceFleets([...operations.fleets, {
      id: this.deps.runtime.createId("fleet"),
      routeId: route.id,
      serviceId: service.id,
      trainType,
      cars,
      sets: 1,
      capacity: spec.capacityPerCar * cars,
      purchaseCost,
      maintenanceCost: roundCost(spec.maintenancePerCar * cars),
    }]);
    this.payPurchase(purchaseCost);
    this.deps.runtime.clearRedo();
    this.deps.runtime.requestStateSave();
    this.renderTrainManager();
    this.deps.runtime.requestUpdate("fleet-service", route.id);
    this.deps.runtime.updateEconomyHud();
    this.deps.runtime.playFeedback("confirm");
    this.deps.runtime.showToast(`${service.name}에 신규 ${cars}량 ${spec.label} 1편성을 배정했습니다.`);
  };

  /** 노선에 열차를 새 편성으로 배정한다(구 노선 관리의 '열차 구입' 버튼). */
  buyTrainsForSelectedRoute() {
    const network = this.deps.state.getNetwork();
    const operations = this.deps.state.getOperations();
    const routeId = this.deps.selection.getOperationRouteId() || network.routes[0]?.id;
    const route = network.routes.find((item) => item.id === routeId);
    if (!route) {
      this.setFacilityMessage("열차를 배정할 노선이 없습니다. 먼저 노선을 건설해 주세요.");
      this.deps.runtime.showToast("열차를 배정할 노선이 없습니다. 먼저 노선을 건설해 주세요.");
      return;
    }
    const connectedDepotCapacity = network.depots
      .filter((depot) => this.deps.state.isDepotOperational(depot.id) && depot.connectedRouteIds.includes(route.id))
      .reduce((sum, depot) => sum + depot.capacity, 0);
    const currentSets = operations.fleets.filter((fleet) => fleet.routeId === route.id).reduce((sum, fleet) => sum + fleet.sets, 0);
    const trainType = this.deps.rules.getRouteTrainType(route);
    const cars = clampCars(trainType, Number(this.deps.ui.getCarCountInput()?.value ?? defaultCars(trainType)));
    const sets = clampInteger(Number(this.deps.ui.getSetCountInput()?.value ?? 1), 1, 30);
    if (connectedDepotCapacity === 0) {
      this.setFacilityMessage("차량기지가 노선과 연결되지 않았습니다. 기지 경계를 노선 가까이에 지정해 주세요.");
      this.deps.runtime.showToast("차량기지가 노선과 연결되지 않았습니다. 기지 경계를 노선 가까이에 지정해 주세요.");
      return;
    }
    if (currentSets + sets > connectedDepotCapacity) {
      const available = Math.max(0, connectedDepotCapacity - currentSets);
      this.setFacilityMessage(`차량기지 수용량이 부족합니다. 현재 추가 가능한 편성은 ${available}개입니다.`);
      this.deps.runtime.showToast(`차량기지 수용량이 부족합니다. 구매 수량을 ${available}편성 이하로 줄이거나 기지를 확장해 주세요.`);
      return;
    }

    const spec = trainCatalog[trainType];
    this.deps.runtime.pushHistory();
    operations.fleets = [
      ...operations.fleets,
      {
        id: this.deps.runtime.createId("fleet"),
        routeId: route.id,
        trainType,
        cars,
        sets,
        capacity: spec.capacityPerCar * cars * sets,
        purchaseCost: Math.round(spec.pricePerCar * cars * sets),
        maintenanceCost: roundCost(spec.maintenancePerCar * cars * sets),
      },
    ];
    const latestFleet = operations.fleets[operations.fleets.length - 1];
    this.payPurchase(latestFleet.purchaseCost);
    this.deps.runtime.playFeedback("confirm");
    this.deps.runtime.clearRedo();
    this.deps.runtime.requestStateSave();
    this.deps.runtime.requestUpdate("fleet-service", route.id);
    this.deps.runtime.updateEconomyHud();
  }

  /** 선택한 노선의 급행 설정(해금·켜기·끄기)과 정차역 편집 도구 전환. */
  toggleExpressForSelectedRoute() {
    const network = this.deps.state.getNetwork();
    const operations = this.deps.state.getOperations();
    const routeId = this.deps.selection.getOperationRouteId() || network.routes[0]?.id;
    if (!routeId) {
      this.setFacilityMessage("급행을 설정할 노선 필요");
      return;
    }

    const existing = this.deps.rules.getExpressConfig(routeId);
    const routeStationIds = network.stations
      .filter((station) => station.connectedRouteIds.includes(routeId))
      .map((station) => station.id);
    if (!existing.unlocked) {
      this.deps.runtime.pushHistory();
      operations.expressConfigs = replaceExpressConfigForRoute(operations.expressConfigs, routeId, {
        ...existing,
        unlocked: true,
        enabled: true,
        stopStationIds: normalizeServiceStops(routeStationIds, []),
      });
      this.deps.ui.setTool("expressStop");
    } else if (existing.enabled && this.deps.ui.getActiveTool() !== "expressStop") {
      // 급행을 켠 채로 정차역 편집 화면을 다시 연다.
      this.deps.ui.setTool("expressStop");
      return;
    } else if (existing.enabled) {
      this.deps.runtime.pushHistory();
      operations.expressConfigs = operations.expressConfigs.map((config) => (config.routeId === routeId ? { ...config, enabled: false } : config));
      this.deps.ui.setTool("pan");
    } else {
      this.deps.runtime.pushHistory();
      operations.expressConfigs = operations.expressConfigs.map((config) => (config.routeId === routeId ? { ...config, enabled: true } : config));
      this.deps.ui.setTool("expressStop");
    }
    const enabled = operations.expressConfigs.find((config) => config.routeId === routeId)?.enabled ?? !existing.enabled;
    network.routes = network.routes.map((route) =>
      route.id === routeId
        ? {
            ...route,
            expressServiceEnabled: enabled,
            servicePatterns: (route.servicePatterns ?? []).map((pattern) => (pattern.kind === "express" ? { ...pattern, enabled } : pattern)),
          }
        : route,
    );
    this.deps.runtime.clearRedo();
    this.deps.runtime.requestStateSave();
    this.deps.ui.updateExpressButton();
    this.deps.runtime.requestUpdate("express-stops", routeId);
  }

  openDepotManager(depotId: string) {
    const depot = this.deps.state.getNetwork().depots.find((item) => item.id === depotId);
    if (!depot || !this.deps.ui.getDepotPanel()) return;
    this.deps.selection.setDepotId(depot.id);
    this.renderDepotManager();
  }

  closeDepotManager() {
    this.deps.ui.getDepotPanel()?.close();
  }

  /** 선택한 차량기지의 운영 현황·연결 노선·확장 견적(철거·확장 버튼 포함). */
  renderDepotManager() {
    const network = this.deps.state.getNetwork();
    const operations = this.deps.state.getOperations();
    const depot = network.depots.find((item) => item.id === this.deps.selection.getDepotId());
    const panel = this.deps.ui.getDepotPanel();
    if (!depot || !panel) {
      this.closeDepotManager();
      return;
    }
    const connectedRoutes = depot.connectedRouteIds.map((id) => network.routes.find((route) => route.id === id)).filter(Boolean) as RouteLine[];
    const assignedSets = operations.fleets
      .filter((fleet) => depot.connectedRouteIds.includes(fleet.routeId))
      .reduce((sum, fleet) => sum + fleet.sets, 0);
    const operational = this.deps.state.isDepotOperational(depot.id);
    const expansion = this.getExpansionQuote(depot);
    const availableSets = Math.max(0, depot.capacity - assignedSets);
    const view: DepotPanelView = {
      entityId: depot.id,
      title: depot.name,
      operational,
      level: depot.level,
      area: depot.areaHa.toFixed(1),
      capacity: depot.capacity,
      assignedSets,
      availableSets,
      maintenance: formatCost(depot.maintenanceCost),
      routes: connectedRoutes.map((route) => ({ name: route.name, color: route.color })),
      maxLevel: maxDepotLevel,
      expansionCost: formatCost(expansion.cost),
      expansionDisabled: Boolean(expansion.reason),
      expansionDescription: expansion.reason ?? `레벨 ${depot.level} → ${expansion.nextLevel} · ${depot.capacity} → ${calculateDepotCapacity(depot.areaHa, expansion.nextLevel)}편성 · 즉시 반영`,
    };
    panel.renderView(view, this.handleDepotManagerClick);
  }

  /** 차량기지 패널의 철거·확장 버튼. 확장은 확인 창을 거친다. */
  private readonly handleDepotManagerClick = (event: Event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-depot-manager-action]");
    const action = target?.dataset.depotManagerAction;
    const depotId = this.deps.selection.getDepotId();
    if (!action || !depotId) return;
    const depot = this.deps.state.getNetwork().depots.find((item) => item.id === depotId);
    if (!depot) return;
    if (action === "delete") {
      this.deps.runtime.openDecisionDialog(
        `“${depot.name}” 차량기지를 철거할까요?`,
        `${depot.connectedRouteIds.length > 0 ? `연결 노선 ${depot.connectedRouteIds.length}개의 차량기지 참조가 해제됩니다.` : "차량기지와 관련 공사 참조를 정리합니다."}`,
        "차량기지 철거",
        () => {
          this.closeDepotManager();
          this.deps.runtime.demolishDepots([depot.id]);
        },
      );
      return;
    }
    if (action !== "expand") return;
    this.requestDepotExpansion(depot.id);
  };

  /** 확장 견적(비용·다음 레벨·불가 사유). 자금은 국비 보조를 뺀 실부담 기준으로 비교한다. */
  private getExpansionQuote(depot: Depot) {
    return getDepotExpansionQuote(depot, {
      mode: this.deps.state.getGameMode(),
      cash: this.deps.state.getEconomy().cash / Math.max(0.01, 1 - this.deps.state.getSubsidyRate()),
      costMultiplier: this.deps.state.getCostMultiplier(),
      operational: this.deps.state.isDepotOperational(depot.id),
      busy: this.deps.state.getDepotExpansionsInFlight().size > 0,
    });
  }

  private requestDepotExpansion(id: string) {
    const depot = this.deps.state.getNetwork().depots.find((item) => item.id === id);
    if (!depot) return;
    const quote = this.getExpansionQuote(depot);
    if (quote.reason) {
      this.deps.runtime.showToast(quote.reason);
      this.renderDepotManager();
      return;
    }
    const expected = { level: depot.level, cost: quote.cost, slotId: this.deps.state.getSlotId() };
    this.closeDepotManager();
    const subsidyRate = this.deps.state.getSubsidyRate();
    this.deps.runtime.openDecisionDialog(
      `“${depot.name}” 차량기지를 레벨 ${depot.level} → ${quote.nextLevel}로 확장할까요?`,
      `사업비 ${formatCost(quote.cost)}${subsidyRate > 0 ? ` (국비 −${formatCost(constructionSubsidy(quote.cost, subsidyRate))})` : ""} · 확장 후 잔액 ${formatCost(this.deps.state.getEconomy().cash - payableConstructionCost(quote.cost, subsidyRate))}. ` +
        `수용량 ${depot.capacity} → ${calculateDepotCapacity(depot.areaHa, quote.nextLevel)}편성 · 월 유지비 ${formatCost(depot.maintenanceCost)} → ${formatCost(calculateDepotMaintenance(depot.areaHa, quote.nextLevel))}. ` +
        "기존 부지의 설비 개량으로 즉시 반영하며 운행을 유지합니다. 저장 완료 후 실행 취소할 수 있습니다.",
      `${formatCost(quote.cost)} · 확장 확정`,
      () => { void this.expandDepot(id, expected); },
      "build",
    );
  }

  /**
   * 차량기지 확장을 적용하고 저장한다. 저장이 끝나야 실행 취소 지점을 남기고, 실패하면 기지·비용을
   * 저장 전 값으로 되돌린다(그 사이 바뀐 다른 상태는 건드리지 않는다).
   */
  async expandDepot(id: string, expected?: { level: number; cost: number; slotId: string }): Promise<boolean> {
    const network = this.deps.state.getNetwork();
    const depot = network.depots.find((item) => item.id === id);
    const inFlight = this.deps.state.getDepotExpansionsInFlight();
    if (!depot || !this.deps.state.hasActiveSession() || inFlight.size > 0) return false;
    const quote = this.getExpansionQuote(depot);
    if (expected && (expected.slotId !== this.deps.state.getSlotId() || expected.level !== depot.level || expected.cost !== quote.cost)) {
      this.deps.runtime.showToast("기지 또는 비용이 변경됐습니다. 확장 내용을 다시 검토해 주세요.");
      this.renderDepotManager();
      return false;
    }
    if (quote.reason) {
      this.deps.runtime.showToast(quote.reason);
      this.renderDepotManager();
      return false;
    }
    const before = this.deps.runtime.captureSnapshot();
    const slotId = this.deps.state.getSlotId();
    const cityId = this.deps.state.getCityId();
    inFlight.add(id);
    try {
      network.depots = network.depots.map((item) => item.id !== id ? item : {
        ...item, level: quote.nextLevel,
        capacity: calculateDepotCapacity(item.areaHa, quote.nextLevel),
        maintenanceCost: calculateDepotMaintenance(item.areaHa, quote.nextLevel),
        constructionCost: (item.constructionCost ?? 0) + quote.cost,
      });
      this.applyExpansionCost(quote.cost);
      this.deps.runtime.requestUpdateDomains(["capacity", "finance", "hud-finance", "hud-status", "active-panel"]);
      await this.deps.runtime.flushStateSave();
      if (!this.sessionStillActive(slotId, cityId)) return false;
      this.deps.runtime.recordUndoSnapshot(before);
      this.deps.runtime.clearRedo();
      this.deps.runtime.showToast("차량기지를 확장했습니다.");
      this.deps.runtime.playFeedback("build");
      return true;
    } catch (error) {
      if (!this.sessionStillActive(slotId, cityId)) return false;
      network.depots = network.depots.map((item) => item.id !== id ? item : {
        ...item, level: depot.level, capacity: depot.capacity, maintenanceCost: depot.maintenanceCost, constructionCost: depot.constructionCost,
      });
      // 저장 실패 복구는 사업비 전액을 되돌린다(기존 동작 유지).
      this.refundExpansionCost(quote.cost);
      let message = "확장을 저장하지 못해 기지와 비용을 복구했습니다.";
      try { await this.deps.runtime.flushStateSave(); }
      catch { message += " 복구 상태 저장도 실패했습니다. 저장 장치를 확인해 주세요."; }
      this.deps.runtime.showError(message);
      console.error("[depot] 확장 저장 실패", error);
      return false;
    } finally {
      inFlight.delete(id);
      if (this.sessionStillActive(slotId, cityId)) {
        this.deps.runtime.requestUpdateDomains(["capacity", "finance", "hud-finance", "hud-status", "active-panel"]);
        this.renderDepotManager();
      }
    }
  }

  private sessionStillActive(slotId: string, cityId: string) {
    return this.deps.state.hasActiveSession() && this.deps.state.getSlotId() === slotId && this.deps.state.getCityId() === cityId;
  }

  /** 노선(여러 노선 경유 계통이면 그중 하나)에 연결된 운영 중 기지의 수용 편성 합. */
  private connectedDepotCapacity(routeIds: readonly string[]) {
    return this.deps.state.getNetwork().depots
      .filter((depot) => this.deps.state.isDepotOperational(depot.id) && depot.connectedRouteIds.some((routeId) => routeIds.includes(routeId)))
      .reduce((sum, depot) => sum + depot.capacity, 0);
  }

  private careerCashShortage(purchaseCost: number) {
    const economy = this.deps.state.getEconomy();
    if (this.deps.state.getGameMode() !== "career" || purchaseCost <= economy.cash) return false;
    this.deps.runtime.showToast(`편성 구입 자금이 ${formatCost(purchaseCost - economy.cash)} 부족합니다.`);
    return true;
  }

  private payPurchase(purchaseCost: number) {
    const economy = this.deps.state.getEconomy();
    this.deps.state.setEconomy({ ...economy, cash: economy.cash - purchaseCost, trainSpent: economy.trainSpent + purchaseCost });
  }

  /** 확장 사업비: 국비 보조를 뺀 실부담만큼 자금을 줄이고 건설 지출로 옮긴다. */
  private applyExpansionCost(cost: number) {
    const economy = this.deps.state.getEconomy();
    const payable = payableConstructionCost(cost, this.deps.state.getSubsidyRate());
    this.deps.state.setEconomy({ ...economy, cash: economy.cash - payable, constructionSpent: economy.constructionSpent + payable });
  }

  private refundExpansionCost(cost: number) {
    const economy = this.deps.state.getEconomy();
    this.deps.state.setEconomy({ ...economy, cash: economy.cash + cost, constructionSpent: economy.constructionSpent - cost });
  }

  private setFacilityMessage(message: string) {
    setText(this.deps.ui.getFacilityReadout(), message);
  }

  private updateForecastComparison(forecast: DemandResponsiveForecast) {
    const content = this.deps.ui.getTrainPanelContent();
    for (const metric of operatingComparisonMetrics) {
      setText(content?.querySelector<HTMLElement>(`[data-operating-forecast="${metric}"]`) ?? null, operatingMetricText(metric, forecast[metric]));
    }
  }

  private renderForecastComparison(forecast: DemandResponsiveForecast) {
    return renderOperatingForecastTable(forecast, this.deps.rules.getLatestDailyRecord());
  }
}
