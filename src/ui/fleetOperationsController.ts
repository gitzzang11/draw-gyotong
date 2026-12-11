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
import type { EconomyState } from "../domain/financeStateTypes.ts";
import type { Depot, RouteLine } from "../domain/networkTypes.ts";
import type { NetworkState } from "../domain/networkState.ts";
import { replaceExpressConfigForRoute, replaceOperatingService } from "../domain/operationsMutations.ts";
import type { ExpressConfig, OperationsState, TrainFleet } from "../domain/operationsState.ts";
import {
  checkAllocation,
  comfortableCrowding,
  longWaitMin,
  maxAffordableTarget,
  maxPickableSets,
  planAllocation,
  recommendedServiceSets,
  serviceSets,
  serviceUpkeep,
  type AllocationCheck,
  type AllocationPlan,
} from "../domain/trainAllocation.ts";
import { clampCars, defaultCars, roundCost, trainCatalog, type TrainSpec, type TrainType } from "../domain/trainTypes.ts";
import type { DemandResponsiveForecast } from "../operatingForecast.ts";
import { applyStopPreset, toggleOperatingServiceStop, type OperatingService, type OperatingServiceOperation, type StopPreset } from "../operatingService.ts";
import { normalizeServiceStops } from "../simulation/expressService.ts";
import type { UpdateDomain, UpdateReason } from "../updateScheduler.ts";
import type { SoundKind } from "../audio/soundFeedback.ts";
import type { DepotPanel, DepotPanelView } from "./depotPanel.ts";
import { formatCost, formatSignedCost } from "./displayFormatters.ts";
import { autoServiceName, deriveServiceKind, renderStopStrip, renderStopVerticalList, type StripStation } from "./serviceManagement.ts";
import { renderCurveSvg, setsFromChartRatio, type CurvePoint } from "./trainAllocationChart.ts";
import type { TrainPanel, TrainPanelHandlers, TrainPanelPreset, TrainPanelRow, TrainPanelView } from "./trainPanel.ts";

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
    setEditingServiceId: (serviceId: string | null) => void;
    setServiceId: (serviceId: string | null) => void;
    clearFleetSelection: () => void;
    getSelectedRouteId: () => string | null;
  };
  /** 게임 계산·규칙 */
  rules: {
    getRouteTrainType: (route: RouteLine | undefined) => TrainType;
    getServiceOperation: (service: OperatingService, fleetSource?: readonly TrainFleet[]) => OperatingServiceOperation;
    /** 노선 전체(모든 계통)의 편성 수와 지금의 혼잡·대기 — 운영 제안 카드가 권장 편성 수에 쓰는 값과 같다 */
    getRouteBasis: (routeId: string) => { sets: number; crowding: number; waitMin: number };
    /** 오전 첨두대 기준 예상(게임 시계와 무관). 편성 배치 패널의 곡선·표·프리셋이 모두 쓴다. */
    calculatePeakForecast: (fleetSource?: readonly TrainFleet[]) => DemandResponsiveForecast;
    /** 예상에 영향을 주는 입력(날짜·수요·요금·노선/계통 경로)이 바뀌면 달라지는 값 */
    getForecastVersion: () => string;
    getExpressConfig: (routeId: string) => ExpressConfig;
    getPathOption: () => OperatingServicePathOption | undefined;
    /** 역의 하루 승하차(세로 정차 패턴 줄에 보인다) */
    getStationBoardings: (stationId: string) => number;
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
    /** 계통을 저장한 뒤 목록·편집기·지도 표시를 저장된 계통으로 다시 맞춘다 */
    afterServiceSaved: (service: OperatingService) => void;
    setTool: (tool: FleetTool) => void;
    getActiveTool: () => string;
    updateExpressButton: () => void;
  };
  /** 저장·알림·되돌리기 */
  runtime: {
    requestStateSave: (kind?: "normal" | "immediate") => void;
    requestUpdate: (reason: UpdateReason, selectedId?: string) => void;
    requestUpdateDomains: (domains: readonly UpdateDomain[], selectedId?: string) => void;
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

function roundCoordinate(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function setText(element: HTMLElement | null, text: string) {
  if (element) element.textContent = text;
}

/** 패널을 여는 동안 고르는 목표(게임 상태는 확정할 때만 바뀐다). */
type AllocationDraft = { serviceId: string; target: number; cars: number; /** 초안을 만들 때의 이 계통 편성 구성(바깥에서 바뀌면 — 예: 실행 취소 — 목표를 지금 편성으로 되돌린다) */ fleetsKey: string };

function fleetsKey(fleets: readonly TrainFleet[], serviceId: string) {
  return fleets.filter((fleet) => fleet.serviceId === serviceId).map((fleet) => `${fleet.id}:${fleet.cars}:${fleet.sets}`).join(",");
}

type AllocationContext = {
  service: OperatingService;
  route: RouteLine;
  trainType: TrainType;
  spec: TrainSpec;
  fleets: readonly TrainFleet[];
  currentSets: number;
  depotCapacity: number;
  pickMax: number;
  /** 커리어는 보유 자금, 샌드박스는 Infinity */
  cash: number;
  cars: number;
  draft: AllocationDraft;
};

type AllocationEvaluation = {
  plan: AllocationPlan;
  forecast: DemandResponsiveForecast;
  crowding: number | undefined;
  headwayMin: number;
  upkeep: number;
};

/** 같은 입력(날짜·수요·요금·경로·편성·차량 수)에서 계산한 예상을 모아 둔다. 입력이 바뀌면 통째로 버린다. */
type AllocationCache = { key: string; evaluations: Map<number, AllocationEvaluation>; recommended?: number };

export class FleetOperationsController<TSnapshot = unknown> {
  /** 편집 중인 운행 계통의 정차 프리셋(정차역을 하나라도 직접 바꾸면 custom) */
  private preset: StopPreset = "all";
  /** 편집기의 정차역 초안(기점·종점 포함, 경로 순서) */
  private draftStops: string[] = [];
  /** 새 계통의 이름이 「행선지 + 종류」로 자동 채워지는 중인가(사용자가 이름을 고치면 끈다) */
  private autoName = false;
  private installed = false;
  private draft: AllocationDraft | null = null;
  private cache: AllocationCache = { key: "", evaluations: new Map() };
  private dragging = false;
  /** 차량기지 패널로 갔다가 돌아올 열차 패널이 있는가(고르던 목표는 그대로 둔다) */
  private returnToTrain = false;
  private forecastVersion = "";

  constructor(private readonly deps: FleetOperationsDependencies<TSnapshot>) {}

  /** 정차역 목록·정차 프리셋 버튼을 한 번만 연결한다(다시 불러도 리스너가 쌓이지 않는다). */
  install() {
    if (this.installed) return;
    this.installed = true;
    this.deps.ui.getServiceStopList()?.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-stop-station]");
      if (target?.dataset.stopStation) this.toggleStop(target.dataset.stopStation);
    });
    // 이름을 직접 고치면 그 뒤로는 자동 이름이 덮어쓰지 않는다.
    this.deps.ui.getServiceNameInput()?.addEventListener("input", () => { this.autoName = false; });
    this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLButtonElement>("[data-service-preset]").forEach((button) => {
      button.addEventListener("click", () => this.applyPreset(button.dataset.servicePreset as StopPreset));
    });
  }

  get draftPreset(): StopPreset {
    return this.preset;
  }

  /** 편집기를 열 때 프리셋과 이름 규칙을 맞춘다(정차역 목록은 부르는 쪽이 그린다). 새 계통만 이름이 자동으로 채워진다. */
  beginDraft(preset: StopPreset, isNew: boolean) {
    this.autoName = isNew;
    this.selectPreset(preset);
  }

  selectPreset(preset: StopPreset) {
    this.preset = preset;
    this.syncPresetButtons();
  }

  /** 게임을 새로 시작할 때처럼 프리셋만 초기화한다. */
  resetPreset() {
    this.preset = "all";
    this.autoName = false;
    this.draftStops = [];
  }

  private syncPresetButtons() {
    this.deps.ui.getServiceEditor()?.querySelectorAll<HTMLElement>("[data-service-preset]").forEach((button) => {
      const on = button.dataset.servicePreset === this.preset;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  /** 프리셋 버튼을 눌렀을 때: 프리셋을 적용해 정차 패턴을 다시 그린다. 「직접 고름」은 지금 정차역을 그대로 둔다. */
  applyPreset(preset: StopPreset) {
    this.preset = preset;
    this.syncPresetButtons();
    this.renderStopChoices(preset === "custom" ? this.draftStops : undefined);
  }

  /** 편집기의 정차역(초안). */
  draftStopIds(): string[] {
    return [...this.draftStops];
  }

  /** 정차 패턴(가로 띠·세로 줄)을 다시 그리고, 이름·지도 미리보기·요약을 같은 정차역으로 맞춘다. */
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
    this.draftStops = stops;
    const stations: StripStation[] = option.stationIds.map((id) => ({ id, name: network.stations.find((item) => item.id === id)?.name ?? id, transfer: transferIds.has(id) }));
    const stopSet = new Set(stops);
    const saved = this.deps.state.getOperations().services.find((item) => item.id === this.deps.selection.getEditingServiceId());
    const changed = new Set(saved && saved.pathOptionId === option.id ? option.stationIds.filter((id) => saved.stopStationIds.includes(id) !== stopSet.has(id)) : []);
    const color = network.routes.find((item) => item.id === this.deps.selection.getSelectedRouteId())?.color ?? "";
    const boardings = Object.fromEntries(option.stationIds.map((id) => [id, this.deps.rules.getStationBoardings(id)]));
    stopList.innerHTML = `<div class="game-stop-strip-wrap">${renderStopStrip(stations, stopSet, changed, color)}</div><div class="game-stop-vlist-wrap">${renderStopVerticalList(stations, stopSet, changed, boardings, color)}</div>`;
    const nameInput = this.deps.ui.getServiceNameInput();
    if (this.autoName && nameInput) {
      nameInput.value = autoServiceName(stations[stations.length - 1].name, deriveServiceKind(option.stationIds, stops));
    }
    this.deps.ui.renderStopMapEditChrome(stops);
    this.deps.ui.renderStopMapOverlay(this.draftService() ?? undefined, changedStationId);
  }

  /**
   * 지금 편집기 내용으로 저장하게 될 계통(저장 전 미리보기와 같은 모양). 저장과 같은 경로 좌표를 써서
   * 「바꾼 뒤」 계산이 저장 결과와 어긋나지 않는다. 새 계통의 id는 저장할 때 새로 정한다.
   */
  draftService(stopIds: readonly string[] = this.draftStops): OperatingService | null {
    const route = this.deps.state.getNetwork().routes.find((item) => item.id === this.deps.selection.getSelectedRouteId());
    const option = this.deps.rules.getPathOption();
    if (!route || !option) return null;
    const last = option.stationIds.length - 1;
    const existing = this.deps.state.getOperations().services.find((item) => item.id === this.deps.selection.getEditingServiceId());
    return {
      id: existing?.id ?? "service-draft",
      name: this.deps.ui.getServiceNameInput()?.value.trim() || `${route.name} 운행계통`,
      ownerRouteId: route.id,
      routeIds: option.routeIds,
      branchIds: option.branchIds,
      pathOptionId: option.id,
      pathCoordinates: option.points.map((point) => [roundCoordinate(point.lat), roundCoordinate(point.lng)]),
      stationIds: option.stationIds,
      stopStationIds: option.stationIds.filter((id, index) => stopIds.includes(id) || index === 0 || index === last),
      preset: this.preset,
      createdAt: existing?.createdAt ?? Date.now(),
    };
  }

  /** 지도에서 역을 눌러 정차·통과를 바꾼다(기점·종점은 필수 정차역). */
  toggleStopOnMap(stationId: string) {
    if (!this.deps.ui.isStopMapEditActive()) return;
    this.toggleStop(stationId, true);
  }

  /** 정차 패턴의 역 하나를 정차↔통과로 바꾼다. 하나라도 직접 바꾸면 프리셋은 「직접 고름」이 된다. */
  toggleStop(stationId: string, announce = false) {
    const option = this.deps.rules.getPathOption();
    if (!option) return;
    const station = this.deps.state.getNetwork().stations.find((item) => item.id === stationId);
    const result = toggleOperatingServiceStop(option.stationIds, this.draftStops, stationId);
    if (result.locked) {
      this.deps.runtime.showToast(`${station?.name ?? "기점·종점"}은 필수 정차역입니다.`);
      this.deps.runtime.playFeedback("select");
      return;
    }
    if (!result.changed) return;
    this.preset = "custom";
    this.syncPresetButtons();
    this.renderStopChoices(result.stopStationIds, stationId);
    if (announce) {
      const isStop = result.stopStationIds.includes(stationId);
      this.deps.runtime.showToast(`${station?.name ?? stationId} · ${isStop ? "정차" : "통과"}`);
    }
    this.deps.runtime.playFeedback("select");
  }

  /**
   * 편집 중인 계통을 저장한다(새 계통이면 만든다). 되돌리기 기록·저장·갱신은 기존과 같다.
   * allocate가 true면 저장한 계통의 열차 배치 패널을 연다.
   */
  saveServiceDraft(options: { allocate?: boolean } = {}): OperatingService | null {
    const draft = this.draftService();
    if (!draft || draft.stationIds.length < 2) {
      this.deps.runtime.showToast("운행 가능한 역이 두 개 이상인 경로를 선택하세요.");
      return null;
    }
    const operations = this.deps.state.getOperations();
    const isNew = !operations.services.some((item) => item.id === draft.id);
    const service: OperatingService = { ...draft, id: isNew ? this.deps.runtime.createId("service") : draft.id };
    this.deps.runtime.pushHistory();
    operations.services = replaceOperatingService(operations.services, service);
    this.deps.selection.setServiceId(service.id);
    this.deps.selection.setEditingServiceId(service.id);
    this.deps.runtime.clearRedo();
    this.deps.runtime.requestStateSave("immediate");
    this.deps.ui.afterServiceSaved(service);
    this.deps.runtime.requestUpdate("fleet-service", service.ownerRouteId);
    this.deps.runtime.showToast(`${service.name} 운행계통을 저장했습니다.`);
    this.deps.runtime.playFeedback("confirm");
    if (options.allocate) this.showTrainManagerForService(service.id);
    return service;
  }

  /** 계통을 골라 열차 배치 패널을 연다. */
  openTrainManagerForService(serviceId: string) {
    this.showTrainManagerForService(serviceId);
    this.deps.runtime.playFeedback("select");
  }

  private showTrainManagerForService(serviceId: string) {
    this.deps.selection.setServiceId(serviceId);
    this.deps.selection.clearFleetSelection();
    this.openTrainManager();
  }

  /** 편성 관리 패널을 열 때: 고르던 목표를 버리고 지금 편성 수에서 시작한다. */
  openTrainManager() {
    this.draft = null;
    this.dragging = false;
    this.returnToTrain = false;
    this.cache = { key: "", evaluations: new Map() };
    this.renderTrainManager();
  }

  /** 선택한 운행 계통의 편성 관리 패널(목표 편성 수 고르기·전후 비교·한 번에 확정). */
  renderTrainManager(options: { refocusCurve?: boolean } = {}) {
    const panel = this.deps.ui.getTrainPanel();
    if (!panel) return;
    const context = this.allocationContext();
    if (!context) {
      panel.render("none", `<div class="dg-panel__body"><p class="dg-panel__section game-inspector__note">선택된 운행 계통이 없습니다.</p></div>`, this.handlers);
      return;
    }
    const { service, route, spec, currentSets, depotCapacity, pickMax, cars, draft } = context;
    const operations = this.deps.state.getOperations();
    const routeFleets = operations.fleets.filter((fleet) => fleet.serviceId === service.id);
    const operation = this.deps.rules.getServiceOperation(service);
    const selectedFleet = routeFleets.find((fleet) => fleet.id === this.deps.selection.getFleetId());
    const selectedSetNumber = this.deps.selection.getSetNumber();
    const target = draft.target;
    const now = this.evaluate(context, currentSets);
    const next = this.evaluate(context, target);
    const presetSets = this.presetSets(context);
    const plan = next.plan;
    const check = checkAllocation(plan, { depotCapacity, cash: context.cash });

    const curvePoints: CurvePoint[] = this.curveSamples(pickMax, [currentSets, target, presetSets.min, presetSets.rec, presetSets.roomy])
      .map((sets) => ({ sets, crowding: this.evaluate(context, sets).crowding }));
    const axisMax = pickMax < 1 ? 0 : Math.max(pickMax, 6, pickMax + Math.ceil(pickMax / 4) + 1);
    const curveHtml = pickMax < 1 ? "" : renderCurveSvg({
      points: curvePoints,
      axisMax,
      pickMax,
      currentSets,
      targetSets: target,
      affordableMax: maxAffordableTarget(currentSets, plan.unitCost, context.cash),
      recommended: presetSets.rec,
      valueText: `${target}편성${next.crowding === undefined ? "" : `, 첨두 혼잡도 ${Math.round(next.crowding * 100)}%`}`,
    });

    const presets: TrainPanelPreset[] = [
      { id: "min", label: "최소 운행", sets: presetSets.min, note: this.presetNote(context, presetSets.min, "headway") },
      { id: "rec", label: "권장", sets: presetSets.rec, note: this.presetNote(context, presetSets.rec, "crowding") },
      { id: "roomy", label: "여유", sets: presetSets.roomy, note: this.presetNote(context, presetSets.roomy, "crowding") },
    ].map((preset) => ({ ...preset, id: preset.id as TrainPanelPreset["id"], selected: preset.sets === target }));

    const connectedDepots = this.connectedDepots(service.routeIds);
    let hint: string | undefined;
    if (depotCapacity <= 0) hint = "연결된 차량기지에 둘 수 있는 편성이 없습니다. 기지를 노선 가까이에 지정하거나 확장하세요.";
    else if (presetSets.recommended > depotCapacity) hint = `권장 ${presetSets.recommended}편성인데 연결된 기지는 ${depotCapacity}편성까지만 둘 수 있습니다.`;
    else if (target >= depotCapacity) hint = `기지가 가득 찼습니다(${depotCapacity}편성). 더 들이려면 기지를 확장하세요.`;

    let reason: string | undefined;
    if (!check.ok && check.reason === "cash") {
      reason = `자금이 ${formatCost(check.shortfall)} 부족합니다. 지금 자금으로는 최대 ${Math.min(check.maxAffordableSets, pickMax)}편성까지 가능합니다.`;
    }

    const rows: TrainPanelRow[] = [
      this.row("headway", "배차 간격", now.headwayMin > 0 ? now.headwayMin : undefined, next.headwayMin > 0 ? next.headwayMin : undefined, "lower", (value) => `${value.toFixed(1)}분`),
      this.row("crowding", "첨두 혼잡도", now.crowding, next.crowding, "lower", (value) => `${Math.round(value * 100)}%`),
      this.row("satisfaction", "만족도", now.forecast.satisfaction, next.forecast.satisfaction, "higher", (value) => `${Math.round(value)}점`),
      this.row("upkeep", "하루 유지비", now.upkeep, next.upkeep, "cost", (value) => formatCost(value)),
      this.row("profit", "예상 하루 순이익", now.forecast.netProfit, next.forecast.netProfit, "higher", (value) => (Math.round(value) > 0 ? `+${formatCost(value)}` : formatSignedCost(value))),
    ];

    const view: TrainPanelView = {
      entityId: service.id,
      serviceName: service.name,
      color: route.color,
      selectedTrain: selectedFleet ? `${trainCatalog[selectedFleet.trainType].label} · ${selectedFleet.cars}량${selectedSetNumber ? ` · ${selectedSetNumber}편성` : ""}` : undefined,
      operating: operation.enabled,
      totalSets: currentSets,
      headway: now.headwayMin > 0 ? `${now.headwayMin.toFixed(1)}분` : "-",
      hourlyCapacity: operation.hourlyCapacity,
      stopCount: service.stopStationIds.length,
      depotCapacity,
      fleets: routeFleets.map((fleet) => {
        const fleetSpec = trainCatalog[fleet.trainType];
        return { id: fleet.id, label: fleetSpec.label, cars: fleet.cars, capacity: fleetSpec.capacityPerCar * fleet.cars, speedKmh: fleetSpec.speedKmh, sets: fleet.sets };
      }),
      trainTypeLabel: spec.label,
      trainTypeSummary: `새 편성 · ${spec.capacityPerCar}명/량 · ${spec.speedKmh}km/h · ${spec.minCars}~${spec.maxCars}량`,
      carOptions: Array.from({ length: spec.maxCars - spec.minCars + 1 }, (_, index) => spec.minCars + index),
      cars,
      targetSets: target,
      targetHeadway: next.headwayMin > 0 ? `${next.headwayMin.toFixed(1)}분` : "-",
      pickMax,
      stepUpBlockedReason: target >= pickMax
        ? (depotCapacity <= 0 ? "연결된 차량기지에 둘 수 있는 편성이 없습니다" : `연결된 기지는 ${depotCapacity}편성까지만 둘 수 있습니다`)
        : undefined,
      curveHtml,
      presets,
      rows,
      depotUsed: target,
      hint,
      canReviewDepot: connectedDepots.length > 0 && hint !== undefined,
      primary: this.primaryButton(plan, check),
      reason,
      canReset: target !== currentSets,
    };
    const content = this.deps.ui.getTrainPanelContent();
    panel.renderView(view, this.handlers);
    if (options.refocusCurve) content?.querySelector<HTMLElement>("[data-train-curve]")?.focus({ preventScroll: true });
  }

  private get handlers(): TrainPanelHandlers {
    return {
      onClick: this.handlePanelClick,
      onPointerDown: this.handleCurvePointerDown,
      onPointerMove: this.handleCurvePointerMove,
      onPointerEnd: this.handleCurvePointerEnd,
      onKeyDown: this.handleCurveKeyDown,
    };
  }

  /** 지금 선택한 계통의 편성 배치 조건. 고르던 목표(초안)가 없으면 만들고, 고를 수 있는 범위로 맞춘다. */
  private allocationContext(): AllocationContext | null {
    // 지문은 승객 집단 전체를 훑으므로 조건을 만들 때 한 번만 계산하고, 그 조건으로 하는 예상 계산들이 같이 쓴다.
    this.forecastVersion = this.deps.rules.getForecastVersion();
    const operations = this.deps.state.getOperations();
    const service = operations.services.find((item) => item.id === this.deps.selection.getServiceId());
    const route = this.deps.state.getNetwork().routes.find((item) => item.id === service?.ownerRouteId);
    if (!route || !service) return null;
    const trainType = this.deps.rules.getRouteTrainType(route);
    const currentSets = serviceSets(operations.fleets, service.id);
    const depotCapacity = this.connectedDepotCapacity(service.routeIds);
    const pickMax = maxPickableSets(currentSets, depotCapacity);
    const economy = this.deps.state.getEconomy();
    const cash = this.deps.state.getGameMode() === "career" ? economy.cash : Infinity;
    const key = fleetsKey(operations.fleets, service.id);
    const fresh = !this.draft || this.draft.serviceId !== service.id || this.draft.fleetsKey !== key;
    const draft: AllocationDraft = fresh || !this.draft
      ? { serviceId: service.id, target: currentSets, cars: this.draft?.serviceId === service.id ? this.draft.cars : defaultCars(trainType), fleetsKey: key }
      : this.draft;
    this.draft = draft;
    draft.cars = clampCars(trainType, draft.cars);
    const context: AllocationContext = { service, route, trainType, spec: trainCatalog[trainType], fleets: operations.fleets, currentSets, depotCapacity, pickMax, cash, cars: draft.cars, draft };
    if (fresh && currentSets <= 0) draft.target = this.recommended(context);
    draft.target = clampInteger(draft.target, 0, pickMax);
    return context;
  }

  /** 입력(날짜·수요·요금·경로·편성·차량 수)이 같을 때만 예상을 재사용한다. */
  private cacheFor(context: AllocationContext): AllocationCache {
    const key = `${this.forecastVersion}|${context.service.id}|${context.cars}|${fleetsKey(context.fleets, context.service.id)}|${context.fleets.length}`;
    if (key !== this.cache.key) this.cache = { key, evaluations: new Map() };
    return this.cache;
  }

  /**
   * 목표 편성 수 하나를 적용했을 때의 예상(오전 첨두대 기준). 곡선·비교표·프리셋이 모두 이 값을 쓴다(같은 계산).
   */
  private evaluate(context: AllocationContext, sets: number): AllocationEvaluation {
    const cache = this.cacheFor(context);
    const cached = cache.evaluations.get(sets);
    if (cached) return cached;
    const plan = planAllocation({
      fleets: context.fleets,
      serviceId: context.service.id,
      routeId: context.route.id,
      trainType: context.trainType,
      newCars: context.cars,
      target: sets,
      createId: () => "allocation-preview",
    });
    const forecast = this.deps.rules.calculatePeakForecast(plan.fleets);
    const summary = forecast.routeSummaries.find((item) => item.routeId === context.route.id)?.representativeCrowding;
    const evaluation: AllocationEvaluation = {
      plan,
      forecast,
      crowding: plan.targetSets > 0 && Number.isFinite(summary ?? 0) ? summary ?? 0 : undefined,
      headwayMin: this.deps.rules.getServiceOperation(context.service, plan.fleets).headwayMin,
      upkeep: serviceUpkeep(plan.fleets, context.service.id),
    };
    cache.evaluations.set(sets, evaluation);
    return evaluation;
  }

  /**
   * 권장 편성 수(이 계통). 운영 제안 카드와 같은 입력(노선 전체 편성 수, 지금의 혼잡·대기)으로 권장 총량을 정하고(recommendedSets),
   * 모자란 만큼을 이 계통에 더한다. 카드의 「구매 화면 열기」로 들어왔을 때 두 숫자가 같아야 한다.
   */
  private recommended(context: AllocationContext): number {
    const cache = this.cacheFor(context);
    if (cache.recommended !== undefined) return cache.recommended;
    const basis = this.deps.rules.getRouteBasis(context.route.id);
    const value = recommendedServiceSets({
      serviceSets: context.currentSets,
      routeSets: basis.sets,
      lengthKm: context.route.lengthKm,
      crowding: basis.crowding,
      waitMin: basis.waitMin,
    });
    cache.recommended = value;
    return value;
  }

  /** 편성 수가 늘수록 단조롭게 나아지는 조건을 만족하는 가장 적은 편성 수(이분 탐색, 못 찾으면 최대). */
  private smallestSets(pickMax: number, satisfied: (sets: number) => boolean) {
    if (pickMax < 1) return 0;
    if (!satisfied(pickMax)) return pickMax;
    let low = 1;
    let high = pickMax;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (satisfied(mid)) high = mid;
      else low = mid + 1;
    }
    return low;
  }

  /** 곡선을 그릴 편성 수: 12개까지는 모두, 그보다 많으면 고르게 12개 + 표시할 값(지금·고른 값·프리셋)은 항상 포함(예상 계산은 편성 수마다 한 번씩이라 큰 노선망에서 아낀다). */
  private curveSamples(pickMax: number, required: readonly number[]) {
    const sets = new Set<number>();
    const maxPoints = 12;
    if (pickMax <= maxPoints) for (let value = 1; value <= pickMax; value += 1) sets.add(value);
    else for (let index = 0; index < maxPoints; index += 1) sets.add(1 + Math.round((index * (pickMax - 1)) / (maxPoints - 1)));
    for (const value of required) if (value >= 1 && value <= pickMax) sets.add(value);
    return [...sets].sort((a, b) => a - b);
  }

  /**
   * 프리셋 편성 수. 최소 운행·여유는 첨두대 예상 기준이다.
   * - 권장: 운영 제안 카드와 같은 규칙·입력(recommendedSets, 지금의 노선 혼잡·대기) — 열차 없음 max(2, ⌈노선 길이/4⌉), 혼잡 1.12 이상이면 혼잡 0.82에 맞춤, 평균 대기 8분 이상이면 6분에 맞춤, 아니면 지금 그대로.
   * - 최소 운행: 기본 대기(배차 간격의 절반)가 "대기 길다" 경고선(8분) 미만이 되는 가장 적은 편성 수.
   * - 여유: 예상 혼잡도가 만족도 식의 감점 시작선(75%) 이하가 되는 가장 적은 편성 수. 권장보다 적지 않다.
   * 모두 고를 수 있는 최대 편성 수(기지 수용량)로 자른다.
   */
  private presetSets(context: AllocationContext) {
    const { pickMax } = context;
    const recommended = this.recommended(context);
    const rec = Math.min(recommended, pickMax);
    const min = this.smallestSets(pickMax, (sets) => {
      const headway = this.evaluate(context, sets).headwayMin;
      return headway > 0 && headway / 2 < longWaitMin;
    });
    const roomy = this.smallestSets(pickMax, (sets) => {
      const crowding = this.evaluate(context, sets).crowding;
      return crowding !== undefined && crowding <= comfortableCrowding;
    });
    return { min: Math.min(min, rec), rec, roomy: Math.max(roomy, rec), recommended };
  }

  private presetNote(context: AllocationContext, sets: number, kind: "headway" | "crowding") {
    if (sets < 1) return "-";
    const evaluation = this.evaluate(context, sets);
    if (kind === "headway") return evaluation.headwayMin > 0 ? `배차 ${evaluation.headwayMin.toFixed(1)}분` : "-";
    return evaluation.crowding === undefined ? "-" : `혼잡 ${Math.round(evaluation.crowding * 100)}%`;
  }

  private row(
    key: string,
    label: string,
    from: number | undefined,
    to: number | undefined,
    better: "lower" | "higher" | "cost",
    format: (value: number) => string,
  ): TrainPanelRow {
    const text = (value: number | undefined) => value === undefined || !Number.isFinite(value) ? "-" : format(value);
    const changed = from !== undefined && to !== undefined && Number.isFinite(from) && Number.isFinite(to) && text(from) !== text(to);
    if (!changed) return { key, label, from: text(from), to: text(to), tone: "", arrow: "" };
    const up = (to as number) > (from as number);
    const good = better === "higher" ? up : !up;
    return { key, label, from: text(from), to: text(to), tone: good ? "good" : better === "cost" ? "" : "bad", arrow: up ? "▲" : "▼" };
  }

  private primaryButton(plan: AllocationPlan, check: AllocationCheck): TrainPanelView["primary"] {
    if (plan.delta > 0) {
      return {
        label: plan.currentSets === 0 ? `${plan.delta}편성 들여 운행 시작` : `${plan.delta}편성 추가`,
        cost: formatCost(plan.purchaseCost),
        disabled: !check.ok,
      };
    }
    if (plan.delta < 0) return { label: `${-plan.delta}편성 빼기`, cost: "환급 없음", disabled: !check.ok };
    return { label: "편성 수를 골라 주세요", cost: "", disabled: true };
  }

  private connectedDepots(routeIds: readonly string[]) {
    return this.deps.state.getNetwork().depots.filter((depot) => depot.connectedRouteIds.some((routeId) => routeIds.includes(routeId)));
  }

  private setTarget(target: number, options: { refocusCurve?: boolean } = {}) {
    const context = this.allocationContext();
    if (!context) return;
    const next = clampInteger(target, 0, context.pickMax);
    if (next === context.draft.target && !options.refocusCurve) return;
    context.draft.target = next;
    this.renderTrainManager(options);
  }

  /** 편성 관리 패널의 프리셋·−/＋·차량 수·지금대로·확정·기지 확장 검토. */
  private readonly handlePanelClick = (event: Event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!button) return;
    const context = this.allocationContext();
    if (!context) return;
    const { draft } = context;
    if (button.dataset.trainPreset) {
      const presets = this.presetSets(context);
      const sets = { min: presets.min, rec: presets.rec, roomy: presets.roomy }[button.dataset.trainPreset as "min" | "rec" | "roomy"];
      if (sets !== undefined) this.setTarget(sets);
      return;
    }
    if (button.dataset.trainStep) {
      this.setTarget(draft.target + Number(button.dataset.trainStep));
      return;
    }
    if (button.dataset.trainCars) {
      draft.cars = clampCars(context.trainType, Number(button.dataset.trainCars));
      this.renderTrainManager();
      return;
    }
    if (button.dataset.trainAction === "reset") {
      this.setTarget(context.currentSets);
      return;
    }
    if (button.dataset.trainAction === "depot") {
      const depots = this.connectedDepots(context.service.routeIds);
      const depot = depots.find((item) => item.level < maxDepotLevel) ?? depots[0];
      if (depot) {
        this.openDepotManager(depot.id);
        this.returnToTrain = true;
      }
      return;
    }
    if (button.dataset.trainAction === "commit") this.commitAllocation(context);
  };

  /** 고른 목표와 지금의 차이를 한 번에 확정한다. 되돌리기 기록은 확정 한 번에 하나다. */
  private commitAllocation(context: AllocationContext) {
    const { service, route, spec, depotCapacity } = context;
    const operations = this.deps.state.getOperations();
    const plan = planAllocation({
      fleets: operations.fleets,
      serviceId: service.id,
      routeId: route.id,
      trainType: context.trainType,
      newCars: context.cars,
      target: context.draft.target,
      createId: () => this.deps.runtime.createId("fleet"),
    });
    const check = checkAllocation(plan, { depotCapacity, cash: context.cash });
    if (!check.ok) {
      if (check.reason === "depot") this.deps.runtime.showToast("차량기지 수용량이 부족합니다. 기지를 확장하거나 연결 상태를 확인하세요.");
      else if (check.reason === "cash") this.deps.runtime.showToast(`편성 구입 자금이 ${formatCost(check.shortfall)} 부족합니다.`);
      return;
    }
    this.deps.runtime.pushHistory();
    operations.replaceFleets(plan.fleets);
    if (plan.purchaseCost > 0) this.payPurchase(plan.purchaseCost);
    this.deps.runtime.clearRedo();
    this.deps.runtime.requestStateSave();
    context.draft.fleetsKey = fleetsKey(operations.fleets, service.id);
    context.draft.target = plan.targetSets;
    this.renderTrainManager();
    this.deps.runtime.requestUpdate("fleet-service", route.id);
    if (plan.delta > 0) {
      this.deps.runtime.playFeedback("confirm");
      this.deps.runtime.showToast(`${service.name}에 ${context.cars}량 ${spec.label} ${plan.delta}편성을 ${plan.mergedFleetId ? "기존 편성에 합쳐 " : "새 편성으로 "}배정했습니다.`);
    } else {
      const order = plan.removals.map((removal) => `${removal.cars}량 ${removal.sets}편성`).join(" → ");
      this.deps.runtime.showToast(`${service.name}의 열차 ${-plan.delta}편성을 감축했습니다. (${order} 순으로 뺌)`);
    }
  }

  private readonly handleCurvePointerDown = (event: Event) => {
    if (!(event.target as Element).closest?.("[data-train-curve]")) return;
    const pointer = event as PointerEvent;
    this.dragging = true;
    this.deps.ui.getTrainPanelContent()?.setPointerCapture?.(pointer.pointerId);
    this.pickFromPointer(pointer);
  };

  private readonly handleCurvePointerMove = (event: Event) => {
    if (this.dragging) this.pickFromPointer(event as PointerEvent);
  };

  private readonly handleCurvePointerEnd = (event: Event) => {
    if (!this.dragging) return;
    this.dragging = false;
    this.deps.ui.getTrainPanelContent()?.releasePointerCapture?.((event as PointerEvent).pointerId);
  };

  private pickFromPointer(pointer: PointerEvent) {
    const curve = this.deps.ui.getTrainPanelContent()?.querySelector<SVGElement>("[data-train-curve]");
    if (!curve) return;
    const rect = curve.getBoundingClientRect();
    if (rect.width <= 0) return;
    const axisMax = Number(curve.dataset.axisMax);
    const pickMax = Number(curve.dataset.pickMax);
    this.setTarget(setsFromChartRatio((pointer.clientX - rect.left) / rect.width, axisMax, pickMax));
  }

  /** 곡선 슬라이더 키보드 조작: ←↓ −1, →↑ ＋1, PageDown/Up ∓4, Home 0, End 최대. */
  private readonly handleCurveKeyDown = (event: Event) => {
    if (!(event.target as Element).closest?.("[data-train-curve]")) return;
    const context = this.allocationContext();
    if (!context) return;
    const current = context.draft.target;
    const key = (event as KeyboardEvent).key;
    const next = { ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, PageDown: current - 4, PageUp: current + 4, Home: 0, End: context.pickMax }[key];
    if (next === undefined) return;
    event.preventDefault();
    this.setTarget(next, { refocusCurve: true });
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
    // 지도 등 다른 곳에서 연 기지 패널은 닫아도 열차 패널로 돌아가지 않는다(열차 패널에서 왔을 때만 호출 뒤 다시 켠다).
    this.returnToTrain = false;
    const depot = this.deps.state.getNetwork().depots.find((item) => item.id === depotId);
    if (!depot || !this.deps.ui.getDepotPanel()) return;
    this.deps.selection.setDepotId(depot.id);
    this.renderDepotManager();
  }

  closeDepotManager() {
    this.returnToTrain = false;
    this.deps.ui.getDepotPanel()?.close();
  }

  /** 사용자가 차량기지 패널을 닫을 때: 열차 패널에서 왔다면 그곳으로 돌아간다(고르던 목표 유지). 돌아갔으면 true. */
  dismissDepotManager() {
    const back = this.returnToTrain;
    this.closeDepotManager();
    if (!back) return false;
    this.renderTrainManager();
    return true;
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
    const back = this.dismissDepotManager();
    const subsidyRate = this.deps.state.getSubsidyRate();
    this.deps.runtime.openDecisionDialog(
      `“${depot.name}” 차량기지를 레벨 ${depot.level} → ${quote.nextLevel}로 확장할까요?`,
      `사업비 ${formatCost(quote.cost)}${subsidyRate > 0 ? ` (국비 −${formatCost(constructionSubsidy(quote.cost, subsidyRate))})` : ""} · 확장 후 잔액 ${formatCost(this.deps.state.getEconomy().cash - payableConstructionCost(quote.cost, subsidyRate))}. ` +
        `수용량 ${depot.capacity} → ${calculateDepotCapacity(depot.areaHa, quote.nextLevel)}편성 · 월 유지비 ${formatCost(depot.maintenanceCost)} → ${formatCost(calculateDepotMaintenance(depot.areaHa, quote.nextLevel))}. ` +
        "기존 부지의 설비 개량으로 즉시 반영하며 운행을 유지합니다. 저장 완료 후 실행 취소할 수 있습니다.",
      `${formatCost(quote.cost)} · 확장 확정`,
      () => {
        void this.expandDepot(id, expected, back ? "train" : "depot");
      },
      "build",
    );
  }

  /**
   * 차량기지 확장을 적용하고 저장한다. 저장이 끝나야 실행 취소 지점을 남기고, 실패하면 기지·비용을
   * 저장 전 값으로 되돌린다(그 사이 바뀐 다른 상태는 건드리지 않는다).
   */
  async expandDepot(id: string, expected?: { level: number; cost: number; slotId: string }, reopen: "depot" | "train" = "depot"): Promise<boolean> {
    const network = this.deps.state.getNetwork();
    const depot = network.depots.find((item) => item.id === id);
    const inFlight = this.deps.state.getDepotExpansionsInFlight();
    if (!depot || !this.deps.state.hasActiveSession() || inFlight.size > 0) return false;
    const quote = this.getExpansionQuote(depot);
    if (expected && (expected.slotId !== this.deps.state.getSlotId() || expected.level !== depot.level || expected.cost !== quote.cost)) {
      this.deps.runtime.showToast("기지 또는 비용이 변경됐습니다. 확장 내용을 다시 검토해 주세요.");
      this.reopenAfterExpansion(reopen);
      return false;
    }
    if (quote.reason) {
      this.deps.runtime.showToast(quote.reason);
      this.reopenAfterExpansion(reopen);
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
        this.reopenAfterExpansion(reopen);
      }
    }
  }

  /** 확장 확인 창을 띄우며 닫았던 화면을 다시 연다: 열차 패널에서 왔으면 그곳(고르던 목표 유지), 아니면 확장한 기지. */
  private reopenAfterExpansion(reopen: "depot" | "train") {
    if (reopen === "train") this.renderTrainManager();
    else this.renderDepotManager();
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
}
