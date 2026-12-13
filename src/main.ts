import L, { type GeoJSON, type LatLng, type LatLngExpression, type TileLayer } from "leaflet";
import { SoundFeedback, type SoundKind } from "./audio/soundFeedback.ts";
import { BackNavigationController } from "./ui/backNavigationController.ts";
import { SettingsDialogController } from "./ui/settingsDialogController.ts";
import { buildEventSiteArea, SiteEventController } from "./events/siteEventController.ts";
import { bindUiSoundFeedback } from "./audio/uiSoundFeedback.ts";
import "./legacy.css";
import "./design/tokens.css";
import "./design/components.css";
import "./design/hud.css";
import { lineMarkHtml, lineMarkLabel, metricRowsHtml } from "./ui/inspectorMarkup.ts";
import { renderOperatingForecastTable } from "./ui/operatingForecastTable.ts";
import { getGameShellHtml, SCREEN_ORIENTATION_SETTINGS, type ScreenOrientationSetting } from "./ui/gameShellHtml.ts";
import type { SchematicDialogController, DiagramGraph, DiagramNode, DiagramPath } from "./diagram/schematicDialogController.ts";
import { schematicDiagramUnit } from "./diagramCanvasUnit.ts";
import { stationPairAtProgress, type StationPairPosition, type StationProgressEntry } from "./diagram/trainProgress.ts";
import { LazyInstance } from "./ui/lazyInstance.ts";
import { SingleFlight } from "./ui/singleFlight.ts";
import { isPng, readShareFromPng } from "./sharePng.ts";
import { attachBottomSheetResize } from "./ui/bottomSheetResize.ts";
import { applyMapTheme, normalizeMapTheme, syncThemeColorMeta, type MapTheme } from "./design/theme.ts";
import { baseCostPerKm, bridgeCostPerCrossing, mountainCostPerKm, stationConstructionCost, transferConstructionCost, tunnelCostPerCrossing } from "./domain/economyConfig.ts";
import { copyConstructionPlan } from "./domain/planCopy.ts";
import { isDefaultPlanName, planLineKeys, summarizePlanLine } from "./domain/planLines.ts";
import { splitPlanIntoGroup, summarizePlanGroup, ungroupPlans } from "./domain/planGroups.ts";
import { overlappingPlanRoots } from "./domain/planOverlap.ts";
import { previewPlanRouteCounts } from "./domain/planRouteCountPreview.ts";
import { SubmissionGuard } from "./domain/submissionGuard.ts";
import { maxShareFileBytes, validateSharedGameBundle, type RouteDesignShareData, type GameShareBundle } from "./shareBundle.ts";
import { selectPassengerDestinations } from "./destinationSelection.ts";
import { constructionSubsidy, constructionSubsidyRates, payableConstructionCost } from "./domain/constructionSubsidy.ts";
import { syncHistoryButtons as syncHistoryButtonState } from "./ui/historyButtons.ts";
import { patchPlanText } from "./ui/planTextPatch.ts";
import { PlanDialogState } from "./ui/planDialogState.ts";
import { planCostBreakdown, planMoveChoices, planProcedureView, planStatusLine, resolvePlanSelection, type PlanPrimaryAction, type PlanProcedureFacts, type PlanStepKey, type PlanStepState } from "./ui/planDialogModel.ts";
import { buildSubsidyRate, evaluatePlanReview, plannedStationRiders, planAssetKey, preliminaryReviewSubsidyBonus, reconcilePlanProcedure, requiresPreliminaryReview, stripPlanProcedure } from "./domain/planFeasibility.ts";
import { directBuildCost, landPriceIndex, planLandIndexOn, segmentCostWithLand } from "./domain/landCost.ts";
import { lineMaintenancePerKmDay, peakDirectionalDemandShare, stationMaintenancePerDay } from "./domain/operatingCost.ts";
import { advancePlanStationAreas, stationAreaCaptureBonusFor } from "./domain/stationAreaDevelopment.ts";
import { type SiteEventCandidate } from "./events/siteEvents.ts";
import { extensionAttachesToLine, extensionRootId, freeExtensionEndpoints, labelExtensionPieces, normalizeExtensionChains, type ExtensionChainMember, type ExtensionPieceLabel } from "./domain/extensionChain.ts";
import type { StationNameMatch } from "./stationNaming.ts";
import { StationNamingFlowController, type ApplyAutomaticStationNameInput, type NearbyStationNames } from "./controllers/stationNamingFlowController.ts";
import {
  buildNetworkSignature,
  TransitRouter,
  type RoutingNetwork,
  type TransitServiceKind,
} from "./transitRouting.ts";
import { type ServiceCapacity } from "./congestion.ts";
import {
  calculateOperatingForecast,
  calculatePassengerSatisfaction,
  type DemandResponsiveForecast,
  type OperatingForecast,
} from "./operatingForecast.ts";
import {
  distanceToSegment,
  getTargetHitRadius,
  pointInPolygon as hitPointInPolygon,
  resolveMapTarget,
  type MapHitCandidate,
  type RankedMapTarget,
} from "./mapHitTest.ts";
import { MapSelectionApplicationController } from "./map/mapSelectionApplicationController.ts";
import { calculateEdgeHudProximity } from "./hudProximity.ts";
import {
  isValidConstructionStatusTransition,
  normalizeTransferLinks,
  synchronizeNetworkReferences,
  validateNetworkIntegrity,
} from "./storage/integrityCheck.ts";
import {
  advanceStationDemand,
  allocateCatchmentDemand,
  calculateTransitCaptureRate,
  createLegacyDemandZones,
  createRegionalDemandGrid,
  createStationDemandState,
  getDestinationPeriodMultiplier,
  getDemandPeriod,
  previewStationDemand,
  resolveDemandSourceScopes,
  type DemandAttractiveness,
  type DemandEvent,
  type DemandSourceScope,
  type DemandZone,
  type StationDemandState,
} from "./demandModel.ts";
import {
  applyRealPopulationDensity,
  createNationalDemandZonesForStations,
  demandSourceAt,
  getRealPopulationCells,
  isNationalPopulationReady,
  loadNationalPopulationGrid,
} from "./populationDensity.ts";
import { OsmQueryCache } from "./data/osmQueryCache.ts";
import { DirtyUpdateScheduler, domainsForUpdate, type UpdateDomain, type UpdateReason } from "./updateScheduler.ts";
import type { Branch, ConstructionMode, Depot, RouteLine, RouteNode, RouteNodeKind, RouteSegment, ServicePattern, Station, TransferGroup } from "./domain/networkTypes.ts";
import { NetworkState } from "./domain/networkState.ts";
import { ConstructionState } from "./domain/constructionState.ts";
import { OperationsState, type ExpressConfig, type TrainFleet } from "./domain/operationsState.ts";
import { removeOperatingService } from "./domain/operationsMutations.ts";
import { updateConstructionPlan } from "./domain/constructionMutations.ts";
import { calculatePlanConversionCost, filterValidPlanConnections, resolvePlanConnectionEndpoint, resolvePlanConnectionRouteId } from "./domain/planConversion.ts";
import { buildTransferGroupMutation } from "./domain/transferMutations.ts";
import { resolveTransferStationName, transferStationNamesInOrder } from "./domain/transferNaming.ts";
import { calculateNetworkFinancials as calculateNetworkFinancialsModel } from "./analysis/networkFinancials.ts";
import type { ConstructionPlan, ConstructionPlanGroup, ConstructionProject, ConstructionProjectKind, ConstructionProjectStatus, ManualTransferEndpoint, PlanPriority, PlanStatus, PlannedDepot, PlannedRoute, PlannedStation } from "./domain/constructionTypes.ts";
import { addStagedPlanSegments } from "./domain/stagedPlanRoute.ts";
import { calculateDepotCapacity, calculateDepotMaintenance } from "./domain/depotExpansion.ts";
import { planConversionRegionViolation } from "./domain/planRegionAccess.ts";
import {
  describeRegionAccessViolation,
  ensureRegionGeometry,
  findRegionAt,
  getCoreRegionId,
  getLoadedRegions,
  getRegionPurchaseQuote,
  getRegionSummary,
  initialOwnedRegionIds,
  normalizeOwnedRegionIds,
  purchasableRegionIds,
  regionAccessViolation,
  regionIdsNearBounds,
  regionIdsNearGeometry,
  REGION_DETAIL_MIN_ZOOM,
  regionMinZoom,
  regionsNeededForViewport,
  regionsNeedingGeometry,
  regionStatus,
  type RegionStatus,
} from "./domain/regions.ts";
import { isDepotOperational } from "./domain/depotStatus.ts";
import { getFleetCapacityPerSet, getFleetMaintenanceCost, updateFleetSetCount } from "./domain/fleetMetrics.ts";
import type { EconomyState, Loan, StatisticsState } from "./domain/financeStateTypes.ts";
import { FinanceState } from "./domain/financeState.ts";
import { ApplicationMetaState } from "./domain/applicationMetaState.ts";
import { DemandState } from "./domain/demandState.ts";
import { AnalysisStateOwner } from "./domain/analysisStateOwner.ts";
import { SimulationRuntimeState } from "./runtime/simulationRuntimeState.ts";
import { TransitRouterCache } from "./runtime/transitRouterCache.ts";
import { DemandRuntimeCache } from "./runtime/demandRuntimeCache.ts";
import { CongestionRuntimeState } from "./runtime/congestionRuntimeState.ts";
import { SimulationRuntimeEffects } from "./runtime/simulationRuntimeEffects.ts";
import { SimulationApplicationOrchestrator } from "./runtime/simulationApplicationOrchestrator.ts";
import { initializeGameShell } from "./runtime/gameShellInitializer.ts";
import { registerMapLifecycle } from "./map/mapLifecycleBindings.ts";
import type { NewsEvent, NewsEventAction, NewsEventKind } from "./domain/eventTypes.ts";
import type { PassengerGroup } from "./domain/simulationStateTypes.ts";
import { captureGameState } from "./storage/serialization.ts";
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  migrateSaveStateRecord,
  stableEntityId,
} from "./storage/migrations.ts";
import {
  calculateServiceOperations,
  normalizeServiceStops,
} from "./simulation/expressService.ts";
import {
  applyStopPreset,
  calculateOperatingServiceOperation,
  circularTrainProgress,
  normalizeOperatingService,
  type OperatingService,
} from "./operatingService.ts";
import {
  buildServiceDraftSummary,
  deriveServiceKind,
  lineTabOnOpen,
  renderCompareTable,
  renderServiceRow,
  serviceKindLabel,
  type DraftOperation,
  type LineTab,
} from "./ui/serviceManagement.ts";
import { mergeOdPassengerGroup } from "./simulation/passengerAssignment.ts";
import { measureTask } from "./dev/performanceMonitor.ts";
import {
  installManualVerificationStateHook,
  type ManualVerificationState,
} from "./dev/manualVerificationState.ts";
import { ListenerRegistry } from "./ui/listenerRegistry.ts";
import { bindBackdropDismiss } from "./ui/backdropDismiss.ts";
import { HudRenderer } from "./ui/hudRenderer.ts";
import { installKeyboardPreview } from "./ui/keyboardPreview.ts";
import { installKeyboardInset } from "./ui/keyboardViewport.ts";
import { animateHeightChange, installExitMotion } from "./ui/exitMotion.ts";
import { PanelManager } from "./ui/panelManager.ts";
import { StationPanel } from "./ui/stationPanel.ts";
import { FleetOperationsController, type OperatingServicePathOption } from "./ui/fleetOperationsController.ts";
import { LinePanel } from "./ui/linePanel.ts";
import { TrainPanel } from "./ui/trainPanel.ts";
import { DepotPanel } from "./ui/depotPanel.ts";
import { OperationsPanel } from "./ui/operationsPanel.ts";
import { ColorPickerController } from "./ui/colorPickerController.ts";
import { formatCost, formatDate, formatPlayTime, formatSignedCost } from "./ui/displayFormatters.ts";
import { FinanceDialogController } from "./ui/financeDialogController.ts";
import { TitleMenuController } from "./ui/titleMenuController.ts";
import {
  MetroDiagramStateOwner,
  type MetroDiagramState,
} from "./ui/metroDiagramStateOwner.ts";
import {
  DialogManager,
  renderConnectionChoice,
  renderConnectionTargetCard,
} from "./ui/dialogManager.ts";
import {
  createSaveSlotService,
  LocalRecoveryStore,
  type SaveSlotService,
} from "./storage/saveSlotService.ts";
import { SaveFacade } from "./storage/saveFacade.ts";
import {
  calculateDailySettlement,
  DailySettlementService,
} from "./simulation/finance/dailySettlement.ts";
import { LoanStateOwner } from "./simulation/finance/loanStateOwner.ts";
import { LayerManager } from "./map/layerManager.ts";
import { checkTrainRules, trainConstructionRules, turnAngles } from "./domain/trainConstructionRules.ts";
import { additionalSetsForCrowding, additionalSetsForWait, highCrowdingLevel, initialRecommendedSets, longWaitMin, peakForecastHour, routeWaitMin } from "./domain/trainAllocation.ts";
import { defaultCars, DEFAULT_TRAIN_TYPE, normalizeTrainType, roundCost, trainCatalog, type TrainType } from "./domain/trainTypes.ts";
import { LineRenderer, type LineRenderEntity } from "./map/lineRenderer.ts";
import {
  StationRenderer,
  type StationRenderEntity,
  type TransferConnectionEntity,
} from "./map/stationRenderer.ts";
import { TRAIN_SYMBOL_STYLES, TrainRenderer, type TrainRenderEntity, type TrainSymbolStyle } from "./map/trainRenderer.ts";
import { DepotRenderer } from "./map/depotRenderer.ts";
import { depotLabelHit } from "./map/depotGeometry.ts";
import { fitZoomForSpan, setMaxBoundsIfChanged } from "./map/mapBounds.ts";
import {
  buildConstructionRenderEntities,
  buildDepotRenderEntities,
} from "./map/renderEntityBuilders.ts";
import { getRoutePathCoordinates } from "./map/routePathBuilder.ts";
import { cachedPolylineLengthMeters, pointAtProgress, stationNearProgress, TrainPathGeometryCache, type TrainPathGeometry } from "./map/trainPathGeometry.ts";
import { getLodMode } from "./map/lod.ts";
import { MapSelectionGestureController } from "./map/mapSelectionGestureController.ts";
import { BlueprintRenderer, type BlueprintRenderEntity } from "./map/blueprintRenderer.ts";
import {
  ConstructionRenderer,
  type ConstructionDraftRenderEntity,
} from "./map/constructionRenderer.ts";
import { getStationTransferInfo } from "./stationTransferInfo.ts";
import { planConnectionRowsHtml } from "./ui/planConnectionRows.ts";
import { mergeLineExtension, resolveReferencedLineColor, type LineExtensionPayload } from "./lineExtension.ts";
import { type RoutePlanningTool } from "./routePlanning.ts";
import { RoutePlanningController } from "./tools/routePlanningController.ts";
import { RoutePlanningToolChangeController } from "./tools/routePlanningToolChangeController.ts";
import {
  createJunctionBlueprint,
  createConnectionBlueprint,
  splitSegmentAtJunction,
  type ConnectionBlueprint,
  type ConnectionEntityType,
  type JunctionBlueprint,
} from "./routeBlueprints.ts";
import {
  completeConnectionBlueprint,
  completeJunctionBlueprint,
  transitionBlueprint,
} from "./blueprintLifecycle.ts";
import {
  ConnectionSubmissionGuard,
  getConnectionChoices,
  type ConnectionChoiceId,
} from "./connectionDialogModel.ts";
import { GameLoopController } from "./runtime/gameLoopController.ts";
import { SimulationCoordinator } from "./runtime/simulationCoordinator.ts";
import { StateRecoveryCoordinator } from "./runtime/stateRecoveryCoordinator.ts";
import { BootstrapController } from "./runtime/bootstrap.ts";
import { ConstructionCoordinator } from "./construction/constructionCoordinator.ts";
import { EventCoordinator } from "./events/eventCoordinator.ts";
import { NewsEventStateOwner } from "./events/newsEventStateOwner.ts";
import { EventRuntimeAdapter } from "./events/eventRuntimeAdapter.ts";
import { RuntimeResultDispatcher } from "./runtime/runtimeResultDispatcher.ts";
import { DailySettlementRuntime, type DailySettlementRuntimeContext } from "./runtime/dailySettlementRuntime.ts";
import { NetworkInvalidation } from "./routing/networkInvalidation.ts";
import {
  createConnectionSegment,
  closeRouteGeometry,
  findNearestConnectionStation,
  findPolylineInsertionIndex,
  mergeRouteGeometry,
  normalizeConnectionPolyline,
  polylineLengthMeters,
  routePathDirection,
} from "./geometry/constructionGeometry.ts";

let saveSlotServiceInstance: SaveSlotService<SaveState> | null = null;
const updateScheduler = new DirtyUpdateScheduler();
const dailySettlementService = new DailySettlementService();
const dailySettlementRuntime = new DailySettlementRuntime<OperationAnalysisState, GameMeta, NewsEvent>();

// =============================================================================
// 도메인 모델
// 지도 위의 선·역·차량기지뿐 아니라 계획, 공사, 운행, 재정, 저장 데이터까지
// 이 파일에서 공유하는 게임 상태의 형태를 한곳에 정의한다.
// =============================================================================

type OverlayKey = "administrative" | "landuse" | "rail" | "population";
type WorkspaceMode = "management" | "planning" | "construction";
type ToolMode =
  | "pan"
  | "route"
  | "extend"
  | "edit"
  | "eraser"
  | "reconnect"
  | "branch"
  | "merge"
  | "station"
  | "transfer"
  | "depot"
  | "expressStop";
type GameMode = "sandbox" | "career";
type Difficulty = "easy" | "normal" | "hard";
type CityId = "seoul" | "busan" | "daejeon" | "gwangju";

type RouteOperation = {
  routeId: string;
  headwayMin: number;
  crowding: number;
  waitMin: number;
  dailyDemand: number;
  hourlyCapacity: number;
  operatingCost: number;
};

type AnalysisSeverity = "critical" | "warning" | "info";
type SuggestionStatus = "active" | "later" | "hidden";
type SuggestionActionKind = "buy-trains" | "review-fare" | "review-transfer" | "build-depot" | "review-express" | "open-plan" | "focus-route";

type OperationSuggestion = {
  id: string;
  code: string;
  severity: AnalysisSeverity;
  category: "capacity" | "service" | "finance" | "passenger" | "network" | "planning";
  targetType: "route" | "station" | "transfer" | "depot" | "plan" | "network";
  targetId: string;
  targetLabel: string;
  title: string;
  cause: string;
  recommendation: string;
  expectedEffect: string;
  estimatedCost: number;
  actionKind: SuggestionActionKind;
  actionLabel: string;
  actionValue?: number;
  generatedDay: number;
  lastSeenDay: number;
  status: SuggestionStatus;
  remindAtDay?: number;
  estimated: true;
};

type DemandSnapshot = {
  day: number;
  totalDemand: number;
  satisfaction: number;
  stationDemand: Record<string, number>;
};

type AnalysisDecision = {
  status: SuggestionStatus;
  untilDay?: number;
};

type OperationAnalysisState = {
  dayIndex: number;
  demandHistory: DemandSnapshot[];
  suggestions: OperationSuggestion[];
  decisions: Record<string, AnalysisDecision>;
  lastFingerprint: string;
  lastNotifiedDay: number;
};

type TutorialProgress = {
  mapMoved: boolean;
  mapZoomed: boolean;
  colorSelected: boolean;
  timeStarted: boolean;
  targetRouteId?: string;
  targetDepotId?: string;
  startedDay: number;
};

type GameMeta = {
  slotId: string;
  slotName: string;
  mode: GameMode;
  difficulty: Difficulty;
  cityId: CityId;
  unlockedCityIds: CityId[];
  /** 보유한 시·군 지역 id. 핵심 도시 지역은 항상 포함한다. 옛 세이브는 마이그레이션에서 채운다. */
  ownedRegionIds?: string[];
  createdAt: number;
  updatedAt: number;
  bankrupt: boolean;
  networkTitle?: string;
  playTimeSeconds?: number;
  tutorialStep?: number;
  tutorialCompleted?: boolean;
  tutorialProgress?: TutorialProgress;
  lastSettledGameDay?: number;
};

type GameSettings = {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  performanceMode: "balanced" | "battery";
  reducedMotion: boolean;
  sandboxConstructionTime: boolean;
  autoStationNaming: boolean;
  autoSaveEnabled: boolean;
  autoSaveIntervalSeconds: 30 | 60 | 180 | 300;
  mapTheme: MapTheme;
  /** 지도 위 열차 모양 */
  trainStyle: TrainSymbolStyle;
  /** 화면 방향: 자동(기기의 자동 회전 설정을 따름) · 가로 고정 · 세로 고정 */
  screenOrientation: ScreenOrientationSetting;
};

type SaveState = {
  schemaVersion?: number;
  meta?: GameMeta;
  routes: RouteLine[];
  stations: Station[];
  transfers: TransferGroup[];
  depots: Depot[];
  plans?: ConstructionPlan[];
  planGroups?: ConstructionPlanGroup[];
  diagramState?: MetroDiagramState;
  analysisState?: OperationAnalysisState;
  statisticsState?: StatisticsState;
  constructionProjects?: ConstructionProject[];
  newsEvents?: NewsEvent[];
  trainFleets?: TrainFleet[];
  operatingServices?: OperatingService[];
  expressConfigs?: ExpressConfig[];
  passengerGroups?: PassengerGroup[];
  loans?: Loan[];
  economy?: EconomyState;
  demandZones?: DemandZone[];
  stationDemandStates?: StationDemandState[];
};

type SaveSlotSummary = {
  slotId: string;
  slotName: string;
  mode: GameMode;
  difficulty: Difficulty;
  cityId: CityId;
  cash: number;
  unlockedCityIds: CityId[];
  updatedAt: number;
  createdAt: number;
  networkTitle?: string;
  playTimeSeconds: number;
  bankrupt: boolean;
  routeCount: number;
  stationCount: number;
};

type Obstacle = {
  kind: "river" | "mountain";
  points: L.Point[];
};

type OverpassElement = {
  id?: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  center?: { lat: number; lon: number };
  geometry?: Array<{ lat: number; lon: number }>;
  members?: Array<{ role: string; geometry?: Array<{ lat: number; lon: number }> }>;
};

type GeoJsonFeature = {
  type: "Feature";
  properties: Record<string, string | number | boolean | null>;
  geometry: {
    type: "LineString" | "Polygon" | "MultiPolygon";
    coordinates: number[][] | number[][][] | number[][][][];
  };
};

// =============================================================================
// 게임 밸런스와 기본값
// 거리 단위는 km, 금액은 게임 내부 화폐, 기간은 게임 일(day)을 사용한다.
// 아래 값을 조정하면 건설비·공사 기간·스냅 감도 등 전반적인 난이도가 바뀐다.
// =============================================================================

const SEOUL: LatLngExpression = [37.5665, 126.978];
// 한 서버가 응답하지 않을 때 다음 서버로 넘어가기 위한 Overpass API 후보 목록.
const overpassEndpoints = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
const routeColors = ["#ff5d5d", "#4ce0c3", "#f3ca52", "#7aa7ff", "#c477ff", "#ff9f43", "#63d471"];
const baseConstructionDaysPerKm = 95;
const bridgeConstructionDays = 120;
const tunnelConstructionDays = 240;
const stationSnapPx = 24;
const maxHistory = 20;
const currentSaveSchemaVersion = CURRENT_SAVE_SCHEMA_VERSION;
const saveDatabaseVersion = 2;
/** 노선 차종. 저장값이 없거나 옛 값이면 정규화한다. */
function routeTrainType(route: RouteLine | undefined): TrainType {
  return normalizeTrainType(route?.trainType);
}
const defaultEconomy: EconomyState = {
  cash: 60000,
  fare: 1450,
  autoFare: true,
  revenue: 0,
  maintenance: 0,
  constructionSpent: 0,
  trainSpent: 0,
  loanBalance: 0,
  satisfaction: 75,
  demand: 0,
};

// 사용자가 지도에서 작업 중일 때만 존재하는 임시 상태들.
// 확정 전 미리보기이므로 저장 데이터(SaveState)에는 직접 포함하지 않는다.
type RouteExtension = {
  routeId: string;
  atStart: boolean;
  endpoint: L.Point;
};

type RouteBranchDraft = {
  routeId: string;
  junction: L.Point;
  junctionLatLng: LatLng;
  junctionBlueprint?: JunctionBlueprint;
};

type PlanningRouteContinuation = {
  atStart: boolean;
  anchor: L.Point;
  basePoints: LatLng[];
  plannedRouteId?: string;
  actualRouteId?: string;
  color: string;
};

type RouteHandleMove = {
  routeId: string;
  coordinateIndex: number;
  originalCoordinates: Array<[number, number]>;
};

type RouteDeleteAnchor = {
  routeId: string;
  coordinateIndex: number;
  point: L.Point;
};

type PlannedRouteDeleteAnchor = {
  routeId: string;
  coordinateIndex: number;
};

type PlanningBranchDraft = {
  routeId: string;
  junction: L.Point;
  junctionLatLng: LatLng;
  color: string;
};

type PlannedRouteMergeEndpoint = {
  routeId: string;
  atStart: boolean;
  endpoint: L.Point;
};

type RouteMergeEndpoint = {
  routeId: string;
  atStart: boolean;
  endpoint: L.Point;
};

type PendingMerge = {
  first: RouteMergeEndpoint;
  second: RouteMergeEndpoint;
  bridgeLengthKm: number;
  bridgeCost: number;
  /** 기획 모드 연결: 끝점이 운영 노선인지 계획 노선인지와 연결 선 좌표. 확정하면 기획안에 연결 설계로 넣는다. */
  plan?: { firstKind: "actual" | "planned"; secondKind: "actual" | "planned"; coordinates: Array<{ lat: number; lng: number }> };
};

type PlanningConnectEndpoint = RouteMergeEndpoint & { kind: "actual" | "planned" };

type ConstructionDraftKind = "route" | "extension" | "branch" | "repair" | "edit" | "depot";
type ConstructionWarningSeverity = "info" | "warning" | "error";

type RiverCrossingChoice = {
  id: string;
  segmentIndex: number;
  position: [number, number];
  mode: ConstructionMode | null;
};

type ConstructionSegmentImpact = {
  index: number;
  coordinates: [[number, number], [number, number]];
  lengthKm: number;
  mountainLengthKm: number;
  riverCrossingIds: string[];
  baseCost: number;
  mountainCost: number;
};

type ConstructionWarning = {
  code: string;
  severity: ConstructionWarningSeverity;
  message: string;
};

type ConstructionAnalysis = {
  segments: ConstructionSegmentImpact[];
  lengthKm: number;
  baseCost: number;
  mountainLengthKm: number;
  mountainCost: number;
  riverCrossings: RiverCrossingChoice[];
  riverCost: number;
  stationInstallCount: number;
  depotConnected: boolean;
  totalCost: number;
  balanceAfter: number;
  durationDays: number;
  warnings: ConstructionWarning[];
};

type ConstructionDraft = {
  id: string;
  kind: ConstructionDraftKind;
  points: LatLng[];
  polygon?: LatLng[];
  routeId?: string;
  plannedRouteId?: string;
  extension?: RouteExtension | null;
  plannedExtension?: { routeId: string; atStart: boolean };
  plannedRouteExtension?: { routeId: string; atStart: boolean };
  branch?: RouteBranchDraft | null;
  planningBranch?: PlanningBranchDraft | null;
  repair?: RouteRepair | null;
  editHandle?: RouteHandleMove | null;
  connectedRouteIds?: string[];
  connectedPlannedRouteIds?: string[];
  analysis: ConstructionAnalysis;
};

type DemolitionReview = {
  planning: boolean;
  routeCount: number;
  segmentCount: number;
  stationCount: number;
  depotCount: number;
  lengthKm: number;
  refund: number;
  description: string;
  confirmLabel: string;
  confirm: () => void;
  /** 검토 동안 지도에 강조할 철거 대상: 노선 구간, 역 위치, 기지 경계 */
  targets?: DemolitionTargets;
};

type DemolitionTargets = {
  segments: Array<Array<[number, number]>>;
  stations: Array<[number, number]>;
  depots: Array<Array<[number, number]>>;
};

type RouteRepair = {
  routeId: string;
  gapIndex: number;
  start: L.Point;
  end: L.Point;
};
const defaultSettings: GameSettings = {
  soundEnabled: true,
  hapticsEnabled: true,
  performanceMode: "balanced",
  reducedMotion: false,
  sandboxConstructionTime: false,
  autoStationNaming: true,
  autoSaveEnabled: true,
  autoSaveIntervalSeconds: 30,
  mapTheme: "paper",
  trainStyle: "capsule",
  screenOrientation: "auto",
};
const fallbackSaveKey = "draw-gyotong-save-slots-v1";
const localRecoveryStateKey = "draw-gyotong-state";
const legacyRoutesKey = "draw-gyotong-routes";
const localRecoveryStore = new LocalRecoveryStore<SaveState>(
  localStorage,
  localRecoveryStateKey,
  legacyRoutesKey,
  migrateGameSave,
);
const gameVersion = "0.4.0";
const cityDataVersion = "korea-cities-1";
const defaultAnalysisState: OperationAnalysisState = {
  dayIndex: 0,
  demandHistory: [],
  suggestions: [],
  decisions: {},
  lastFingerprint: "",
  lastNotifiedDay: -1,
};
const defaultStatisticsState: StatisticsState = {
  totalPassengers: 0,
  totalLoanRepaid: 0,
  dailyRecords: [],
};

const newsEventCatalog: Record<
  NewsEventKind,
  {
    tone: NewsEvent["tone"];
    title: string;
    summary: string;
    demandMultiplier: number;
    operatingCostMultiplier: number;
    duration: [number, number];
    action: NewsEventAction;
    actionLabel: string;
  }
> = {
  festival: { tone: "opportunity", title: "도심 축제 개최", summary: "행사장 주변의 단기 이동 수요가 증가합니다.", demandMultiplier: 1.22, operatingCostMultiplier: 1, duration: [2, 4], action: "add-service", actionLabel: "임시 증편 준비" },
  concert: { tone: "opportunity", title: "대형 콘서트 일정 발표", summary: "공연 전후 관련 역에 승객이 집중될 전망입니다.", demandMultiplier: 1.3, operatingCostMultiplier: 1.01, duration: [1, 2], action: "add-service", actionLabel: "임시 증편 준비" },
  sports: { tone: "opportunity", title: "스포츠 경기 관람객 증가", summary: "경기장 권역의 저녁 시간대 수요가 늘어납니다.", demandMultiplier: 1.24, operatingCostMultiplier: 1.01, duration: [1, 3], action: "add-service", actionLabel: "임시 증편 준비" },
  tourism: { tone: "opportunity", title: "관광객 유입 증가", summary: "관광 거점과 환승역을 중심으로 이용객이 증가합니다.", demandMultiplier: 1.16, operatingCostMultiplier: 1, duration: [4, 7], action: "review-area", actionLabel: "수요 지역 검토" },
  "new-town": { tone: "opportunity", title: "신도시 개발 계획 확정", summary: "새로운 주거 수요가 형성되어 노선 연장 기회가 생겼습니다.", demandMultiplier: 1.18, operatingCostMultiplier: 1, duration: [6, 10], action: "review-area", actionLabel: "연장 후보 검토" },
  university: { tone: "opportunity", title: "대학교 대형 행사", summary: "대학가 주변 역의 단기 승하차 수요가 증가합니다.", demandMultiplier: 1.2, operatingCostMultiplier: 1, duration: [2, 4], action: "add-service", actionLabel: "임시 증편 준비" },
  "commercial-growth": { tone: "opportunity", title: "상업지구 성장세", summary: "상업 활동 증가로 출퇴근과 여가 수요가 함께 늘어납니다.", demandMultiplier: 1.14, operatingCostMultiplier: 1, duration: [7, 12], action: "review-area", actionLabel: "역세권 검토" },
  "heavy-rain": { tone: "change", title: "집중호우 예보", summary: "대중교통 수요는 늘지만 안전 운행 비용도 소폭 증가합니다.", demandMultiplier: 1.08, operatingCostMultiplier: 1.09, duration: [2, 4], action: "add-service", actionLabel: "운영 여력 확인" },
  "heavy-snow": { tone: "change", title: "대설 특보 가능성", summary: "승객 집중과 설비 점검으로 운영 부담이 증가합니다.", demandMultiplier: 1.06, operatingCostMultiplier: 1.13, duration: [2, 4], action: "add-service", actionLabel: "운영 여력 확인" },
  roadworks: { tone: "change", title: "대규모 도로 공사 시작", summary: "버스와 승용차 이용자가 철도로 이동할 기회가 생깁니다.", demandMultiplier: 1.12, operatingCostMultiplier: 1.03, duration: [5, 9], action: "add-service", actionLabel: "대체 수요 대응" },
  "demand-decline": { tone: "change", title: "지역 이동 수요 감소", summary: "해당 권역 이용 수요가 일시적으로 낮아질 전망입니다.", demandMultiplier: 0.88, operatingCostMultiplier: 1, duration: [5, 8], action: "review-fare", actionLabel: "운임·배차 검토" },
  "operating-cost": { tone: "change", title: "운영 물가 상승", summary: "에너지와 정비 비용이 한시적으로 상승합니다.", demandMultiplier: 1, operatingCostMultiplier: 1.12, duration: [5, 8], action: "review-fare", actionLabel: "수지 검토" },
  "construction-delay": { tone: "change", title: "공사 일정 조정 필요", summary: "진행 중인 공사에 안전 점검 기간이 추가됩니다.", demandMultiplier: 1, operatingCostMultiplier: 1, duration: [3, 5], action: "review-construction", actionLabel: "공사 일정 확인" },
  recession: { tone: "change", title: "지역 경기 둔화", summary: "통행 수요가 줄지만 합리적인 운임으로 이용을 유도할 수 있습니다.", demandMultiplier: 0.92, operatingCostMultiplier: 1.04, duration: [7, 12], action: "review-fare", actionLabel: "운임 전략 검토" },
  // 2026-10-17 추가: 실제 장소(박람회·공항·귀성·산업단지)와 노선(신호 장애·태풍), 도시 전체(날씨·연휴·파업·유가·캠페인)
  exhibition: { tone: "opportunity", title: "박람회 개최", summary: "박람회 기간 전시장 주변 낮 시간 방문객이 늘어납니다.", demandMultiplier: 1.18, operatingCostMultiplier: 1, duration: [3, 5], action: "add-service", actionLabel: "임시 증편 준비" },
  airport: { tone: "opportunity", title: "공항 여행객 증가", summary: "휴가철 공항을 오가는 여행객이 늘어납니다.", demandMultiplier: 1.15, operatingCostMultiplier: 1, duration: [4, 7], action: "review-area", actionLabel: "수요 지역 검토" },
  homecoming: { tone: "opportunity", title: "명절 귀성객 이동", summary: "명절을 맞아 기차역·터미널 주변 이동이 크게 늘어납니다.", demandMultiplier: 1.25, operatingCostMultiplier: 1.02, duration: [2, 4], action: "add-service", actionLabel: "임시 증편 준비" },
  industrial: { tone: "opportunity", title: "산업단지 교대 근무 확대", summary: "공장 가동이 늘어 출퇴근 시간 이용객이 늘어납니다.", demandMultiplier: 1.14, operatingCostMultiplier: 1, duration: [6, 10], action: "add-service", actionLabel: "출퇴근 증편 검토" },
  "bus-strike": { tone: "change", title: "시내버스 파업", summary: "버스 이용객이 철도로 몰려 출퇴근 혼잡이 커집니다.", demandMultiplier: 1.2, operatingCostMultiplier: 1.04, duration: [2, 4], action: "add-service", actionLabel: "운영 여력 확인" },
  heatwave: { tone: "change", title: "폭염 특보", summary: "냉방 부담으로 운영비가 늘고, 걷기 대신 철도를 타는 시민이 조금 늘어납니다.", demandMultiplier: 1.04, operatingCostMultiplier: 1.1, duration: [4, 7], action: "add-service", actionLabel: "운영 여력 확인" },
  "cold-wave": { tone: "change", title: "한파 특보", summary: "난방과 설비 동파 점검으로 운영비가 늘어납니다.", demandMultiplier: 1.05, operatingCostMultiplier: 1.09, duration: [3, 6], action: "add-service", actionLabel: "운영 여력 확인" },
  "fine-dust": { tone: "change", title: "고농도 미세먼지", summary: "야외 활동을 줄이고 대중교통을 타는 시민이 늘어납니다.", demandMultiplier: 1.06, operatingCostMultiplier: 1, duration: [2, 4], action: "add-service", actionLabel: "운영 여력 확인" },
  holiday: { tone: "change", title: "징검다리 연휴", summary: "출퇴근 이동이 줄어 전체 이용객이 일시적으로 감소합니다.", demandMultiplier: 0.9, operatingCostMultiplier: 1, duration: [3, 5], action: "review-fare", actionLabel: "운임·배차 검토" },
  "fuel-price": { tone: "opportunity", title: "기름값 급등", summary: "승용차 대신 철도를 타는 시민이 늘어납니다.", demandMultiplier: 1.08, operatingCostMultiplier: 1.03, duration: [10, 15], action: "review-fare", actionLabel: "운임 전략 검토" },
  "transit-campaign": { tone: "opportunity", title: "대중교통 이용 캠페인", summary: "시가 대중교통 이용을 장려해 이용객이 늘어납니다.", demandMultiplier: 1.1, operatingCostMultiplier: 1, duration: [7, 12], action: "add-service", actionLabel: "배차 여력 확인" },
  typhoon: { tone: "change", title: "태풍 북상", summary: "강풍으로 운행을 조정해 운영비가 크게 늘고 이용객은 줄어듭니다.", demandMultiplier: 0.9, operatingCostMultiplier: 1.16, duration: [2, 3], action: "add-service", actionLabel: "안전 운행 준비" },
  "signal-failure": { tone: "change", title: "신호 설비 장애", summary: "복구 작업 동안 열차가 느려져 이용객이 줄고 운영비가 늘어납니다.", demandMultiplier: 0.94, operatingCostMultiplier: 1.06, duration: [1, 3], action: "review-area", actionLabel: "노선 상태 확인" },
};

type CityConfig = {
  name: string;
  center: LatLngExpression;
  mapBounds: L.LatLngBoundsExpression;
  minZoom: number;
  demandMultiplier: number;
  constructionMultiplier: number;
  mountainMultiplier: number;
  riverMultiplier: number;
  description: string;
};

const cityConfigs: Record<CityId, CityConfig> = {
  seoul: {
    name: "서울",
    center: [37.5665, 126.978],
    mapBounds: [[37.38, 126.65], [37.76, 127.3]],
    minZoom: 10,
    demandMultiplier: 1.45,
    constructionMultiplier: 1,
    mountainMultiplier: 1,
    riverMultiplier: 1.35,
    description: "높은 수요, 강 많음",
  },
  busan: {
    name: "부산",
    center: [35.1796, 129.0756],
    mapBounds: [[34.98, 128.72], [35.42, 129.35]],
    minZoom: 10,
    demandMultiplier: 1.05,
    constructionMultiplier: 1.25,
    mountainMultiplier: 1.55,
    riverMultiplier: 0.9,
    description: "산 많음, 건설 비용 증가",
  },
  daejeon: {
    name: "대전",
    center: [36.3504, 127.3845],
    mapBounds: [[36.17, 127.2], [36.55, 127.62]],
    minZoom: 11,
    demandMultiplier: 0.9,
    constructionMultiplier: 0.95,
    mountainMultiplier: 0.9,
    riverMultiplier: 0.85,
    description: "균형적인 지역 수요",
  },
  gwangju: {
    name: "광주",
    center: [35.1595, 126.8526],
    mapBounds: [[35.02, 126.62], [35.32, 127.1]],
    minZoom: 11,
    demandMultiplier: 0.82,
    constructionMultiplier: 0.9,
    mountainMultiplier: 0.95,
    riverMultiplier: 0.85,
    description: "분산된 지역 수요",
  },
};

type StationNamePlace = { name: string; position: [number, number] };
const stationNamePlaces: Record<CityId, StationNamePlace[]> = {
  seoul: [
    { name: "시청", position: [37.5663, 126.9779] },
    { name: "광화문", position: [37.5716, 126.9769] },
    { name: "종로", position: [37.5704, 126.9922] },
    { name: "동대문", position: [37.5714, 127.0097] },
    { name: "왕십리", position: [37.5615, 127.0377] },
    { name: "성수", position: [37.5446, 127.0559] },
    { name: "잠실", position: [37.5133, 127.1002] },
    { name: "강남", position: [37.4979, 127.0276] },
    { name: "용산", position: [37.5299, 126.9648] },
    { name: "여의도", position: [37.5217, 126.9243] },
    { name: "노량진", position: [37.5141, 126.9425] },
    { name: "홍대입구", position: [37.5572, 126.9254] },
    { name: "신촌", position: [37.5552, 126.9369] },
    { name: "마곡", position: [37.5602, 126.8255] },
    { name: "구로", position: [37.5032, 126.8820] },
    { name: "수유", position: [37.6381, 127.0257] },
  ],
  busan: [
    { name: "부산", position: [35.1151, 129.0414] },
    { name: "남포", position: [35.0978, 129.0348] },
    { name: "서면", position: [35.1578, 129.0590] },
    { name: "연산", position: [35.1861, 129.0815] },
    { name: "동래", position: [35.2056, 129.0785] },
    { name: "사상", position: [35.1624, 128.9846] },
    { name: "하단", position: [35.1062, 128.9667] },
    { name: "광안", position: [35.1579, 129.1131] },
    { name: "센텀시티", position: [35.1690, 129.1302] },
    { name: "해운대", position: [35.1632, 129.1588] },
  ],
  daejeon: [
    { name: "대전", position: [36.3323, 127.4342] },
    { name: "중앙로", position: [36.3287, 127.4255] },
    { name: "서대전", position: [36.3226, 127.4032] },
    { name: "둔산", position: [36.3518, 127.3787] },
    { name: "정부청사", position: [36.3580, 127.3818] },
    { name: "유성온천", position: [36.3537, 127.3413] },
    { name: "노은", position: [36.3741, 127.3178] },
    { name: "도안", position: [36.3217, 127.3427] },
    { name: "관저", position: [36.2982, 127.3372] },
  ],
  gwangju: [
    { name: "광주송정", position: [35.1378, 126.7915] },
    { name: "상무", position: [35.1466, 126.8486] },
    { name: "김대중컨벤션센터", position: [35.1432, 126.8415] },
    { name: "양동시장", position: [35.1542, 126.9014] },
    { name: "금남로", position: [35.1531, 126.9147] },
    { name: "문화전당", position: [35.1466, 126.9199] },
    { name: "조선대", position: [35.1443, 126.9300] },
    { name: "수완", position: [35.1903, 126.8245] },
    { name: "첨단", position: [35.2190, 126.8420] },
  ],
};

/**
 * 게임 진행 속도 배율(2026-10-11). 실제 금액 그대로면 잘 짠 노선망도 새 노선 하나에 게임 시간 2년이 걸려,
 * 건설비는 절반, 승객 1명당 수입은 4.5배로 맞췄다. 목표: 보통 난이도의 성숙한 노선망이 게임 시간 60~90일에 10km 노선 하나.
 * 시작 자금·파산 한도·대출 원금·도시 해금 기준은 같은 흐름에 맞춰 예전의 0.3배.
 */
const gameConstructionCostScale = 0.5;
const gameRevenueScale = 4.5;
/** 커리어에서 자금이 이 값에 이르면 해금되는 도시 */
const cityUnlockCash = { daejeon: 25500, gwangju: 39000, busan: 54000 } as const;

const difficultyConfigs: Record<Difficulty, { label: string; startCash: number; costMultiplier: number; demandMultiplier: number; bankruptcyLimit: number; loanInterestMultiplier: number }> = {
  easy: { label: "쉬움", startCash: 27000, costMultiplier: 0.85 * gameConstructionCostScale, demandMultiplier: 1.12, bankruptcyLimit: -10500, loanInterestMultiplier: 0.8 },
  normal: { label: "보통", startCash: 18000, costMultiplier: 1 * gameConstructionCostScale, demandMultiplier: 1, bankruptcyLimit: -5400, loanInterestMultiplier: 1 },
  hard: { label: "어려움", startCash: 12600, costMultiplier: 1.22 * gameConstructionCostScale, demandMultiplier: 0.9, bankruptcyLimit: -2400, loanInterestMultiplier: 1.35 },
};

const overlayState: Record<OverlayKey, boolean> = {
  administrative: true,
  landuse: false,
  rail: true,
  population: false,
};

// =============================================================================
// 애플리케이션 화면 골격
// 별도 UI 프레임워크 없이 정적 HTML을 한 번 주입하고, 아래에서 DOM 참조와
// 이벤트를 연결한다. 실제 지도 객체는 이 마크업이 만들어진 뒤 초기화해야 한다.
// =============================================================================

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App root not found");

app.innerHTML = getGameShellHtml();

// =============================================================================
// Leaflet 지도와 렌더링 레이어
// 레이어를 목적별로 분리해 노선/공사/계획 등을 독립적으로 다시 그릴 수 있게 한다.
// =============================================================================

const map = L.map("map", {
  zoomControl: false,
  attributionControl: false,
  center: SEOUL,
  zoom: 12,
  minZoom: cityConfigs.seoul.minZoom,
  maxZoom: 18,
  maxBounds: cityConfigs.seoul.mapBounds,
  maxBoundsViscosity: 1,
  preferCanvas: true,
  inertia: true,
  inertiaDeceleration: 2800,
  wheelPxPerZoomLevel: 72,
  zoomAnimation: true,
  markerZoomAnimation: false,
  touchZoom: true,
});

/**
 * 지도 이동 범위. 세로 화면에서는 아래쪽 정보창·검토가 화면 아래를 덮으므로, 도시 남쪽 끝도 정보창 위로
 * 올려 볼 수 있게 남쪽으로 도시 높이의 25%만큼 더 허용한다.
 */
function cityMapBounds(cityId: CityId) {
  const configured = cityConfigs[cityId].mapBounds;
  const bounds = L.latLngBounds(configured instanceof L.LatLngBounds ? [configured.getSouthWest(), configured.getNorthEast()] : configured as L.LatLngExpression[]);
  // 사들인 지역까지 둘러볼 수 있게 보유 지역 경계를 더하고, 둘레에 여유를 조금 둔다.
  // 경계 조각을 불러오지 않아도 되는 색인 상자로 계산하므로, 전국을 다 사도 비용이 늘지 않는다.
  const ownedBounds = ownedRegionBounds(cityId);
  if (ownedBounds.isValid()) bounds.extend(ownedBounds.pad(0.08));
  if (!isPortraitLayout()) return bounds;
  const extra = (bounds.getNorth() - bounds.getSouth()) * 0.25;
  return L.latLngBounds([bounds.getSouth() - extra, bounds.getWest()], bounds.getNorthEast());
}

/**
 * 이동 범위와 최대 축소를 보유 지역에 맞춘다. 지역을 사면 범위가 넓어지고, 넓어진 범위 전체를 볼 만큼 더 축소할 수 있다.
 * 최대 축소는 도시 설정값과 이동 범위 전체가 화면에 들어가는 줌 중 더 먼 쪽이다(좁은 세로 화면은 시작 도시만으로도 더 축소한다).
 * 사들일수록 NATIONAL_MIN_ZOOM까지 넓어진다.
 */
function updateCityMapBounds(cityId: CityId) {
  const bounds = cityMapBounds(cityId);
  const cityMinZoom = cityConfigs[cityId].minZoom;
  const size = map.getSize();
  let fitZoom = cityMinZoom;
  if (size.x > 0) {
    const northWest = map.project(bounds.getNorthWest(), 0);
    const southEast = map.project(bounds.getSouthEast(), 0);
    fitZoom = fitZoomForSpan(size, { x: southEast.x - northWest.x, y: southEast.y - northWest.y }, 0);
  }
  map.setMinZoom(regionMinZoom(cityMinZoom, fitZoom));
  setMaxBoundsIfChanged<L.LatLngBounds>(map, bounds);
}

function applyCityMapConstraints(cityId: CityId) {
  const city = cityConfigs[cityId];
  updateCityMapBounds(cityId);
  map.setView(city.center, Math.max(12, city.minZoom));
  updateDynamicLayers();
  renderRegionLayer();
  // 첫 화면은 시작 도시와 그 이웃만, 나머지는 지도를 옮길 때 필요한 만큼만 받는다.
  void ensureOwnedRegionGeometry().then(() => {
    renderRegionLayer(true);
    void loadViewportRegionGeometry();
  });
}

const baseLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  subdomains: ["a", "b", "c"],
  maxZoom: 19,
  noWrap: true,
  crossOrigin: true,
  updateWhenIdle: true,
  updateWhenZooming: false,
  keepBuffer: 3,
  attribution: "&copy; <a href='https://www.openstreetmap.org/copyright' target='_blank' rel='noopener'>OpenStreetMap</a> 기여자",
}).addTo(map);

// 타일 이용 약관상 지도 출처를 항상 보인다. 켜진 레이어의 출처만 Leaflet이 모아 표시한다.
L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);

const terrainLayer = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
  subdomains: ["a", "b", "c"],
  maxZoom: 17,
  noWrap: true,
  opacity: 0.38,
  attribution: "지형: &copy; <a href='https://opentopomap.org' target='_blank' rel='noopener'>OpenTopoMap</a> (CC-BY-SA)",
  crossOrigin: true,
  updateWhenIdle: true,
  keepBuffer: 2,
});

const railLayer = L.tileLayer("https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png", {
  subdomains: ["a", "b", "c"],
  maxZoom: 19,
  noWrap: true,
  opacity: 0.5,
  attribution: "철도: &copy; <a href='https://www.openrailwaymap.org' target='_blank' rel='noopener'>OpenRailwayMap</a> (CC-BY-SA)",
  crossOrigin: true,
  updateWhenIdle: true,
  keepBuffer: 2,
});

/**
 * 현재 테마의 색 토큰 값. 지도 위 배경 레이어는 지도 층 토큰(§4.1)만, 편집 안내·경고는 신호 토큰(§4.3)만 쓴다.
 * 노선 색 외에는 이 함수로 칠해 테마를 따르게 한다.
 */
function themeTokenColor(token: `--${string}`, fallback: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

const adminLayer = L.geoJSON(undefined, {
  interactive: false,
  style: () => ({ color: themeTokenColor("--map-label", "#7A7D80"), weight: 1.6, opacity: 0.85, fillOpacity: 0, dashArray: "5 6" }),
});

const landuseLayer = L.geoJSON(undefined, {
  interactive: false,
  style: (feature) => {
    const landuse = String(feature?.properties?.landuse ?? feature?.properties?.natural ?? feature?.properties?.waterway ?? "");
    const isWater = landuse === "water" || landuse === "river" || Boolean(feature?.properties?.waterway);
    const isMountain = landuse === "forest" || landuse === "wood";
    // 종류는 지도 층 토큰의 명도 차와 선 굵기로 구분한다.
    return {
      color: isWater ? themeTokenColor("--map-water", "#C6D3D9") : isMountain ? themeTokenColor("--map-green", "#DDE2D2") : themeTokenColor("--map-label", "#7A7D80"),
      fillColor: isWater ? themeTokenColor("--map-water", "#C6D3D9") : isMountain ? themeTokenColor("--map-green", "#DDE2D2") : themeTokenColor("--map-ground", "#ECE9E1"),
      weight: isWater ? 1.5 : 0.8,
      opacity: isWater ? 0.9 : 0.45,
      fillOpacity: isWater ? 0.5 : 0.35,
    };
  },
});

const populationDensityLayer = L.layerGroup();

const facilityInteractionPane = map.createPane("facilityInteractionPane");
facilityInteractionPane.style.zIndex = "690";
facilityInteractionPane.style.pointerEvents = "none";
const trainInteractionPane = map.createPane("trainInteractionPane");
trainInteractionPane.style.zIndex = "790";
trainInteractionPane.style.pointerEvents = "none";
const stationInteractionPane = map.createPane("stationInteractionPane");
stationInteractionPane.style.zIndex = "780";
stationInteractionPane.style.pointerEvents = "none";
const routeSelectionPane = map.createPane("routeSelectionPane");
routeSelectionPane.style.zIndex = "460";
routeSelectionPane.style.pointerEvents = "none";
// 지도 편집 안내(분기점·연장 끝점·호버 강조·철거 대상)는 노선 선 위, 역 기호 아래에 그린다.
const mapGuidePane = map.createPane("mapGuidePane");
mapGuidePane.style.zIndex = "620";
mapGuidePane.style.pointerEvents = "none";

const populationDensityPane = map.createPane("populationDensityPane");
populationDensityPane.style.zIndex = "350";
populationDensityPane.style.pointerEvents = "none";

// 행정구역 경계는 지도 타일·인구 밀도 위, 노선·역 아래에 둔다. 이름표는 노선을 가리지 않게 별도 층에 작게 놓는다.
const regionPane = map.createPane("regionPane");
regionPane.style.zIndex = "360";
regionPane.style.pointerEvents = "none";
const regionLabelPane = map.createPane("regionLabelPane");
regionLabelPane.style.zIndex = "440";
regionLabelPane.style.pointerEvents = "none";
const regionLayer = L.layerGroup();
const regionLabelLayer = L.layerGroup();
// 「지도 레이어 · 행정구역」 단추가 경계와 이름표를 함께 켜고 끈다.
const regionOverlay = L.layerGroup([regionLayer, regionLabelLayer]).addTo(map);

const mapLayers = new LayerManager(map);
const previewLayer = mapLayers.get("construction-preview");
const depotGuideLayer = mapLayers.get("depot-guide");
const repairGuideLayer = mapLayers.get("repair-guide");
const editGuideLayer = mapLayers.get("edit-guide");
const lineRenderer = new LineRenderer(
  mapLayers.get("completed-lines"),
  mapLayers.get("route-selection"),
  "routeSelectionPane",
);
const stationRenderer = new StationRenderer(mapLayers.get("stations"));
const trainRenderer = new TrainRenderer(mapLayers.get("trains"), "trainInteractionPane", {
  boundsProvider: () => map.getBounds(),
  viewportSizeProvider: () => map.getSize(),
});
const depotRenderer = new DepotRenderer(mapLayers.get("depots"), map);
const blueprintRenderer = new BlueprintRenderer(mapLayers.get("blueprints"));
const constructionRenderer = new ConstructionRenderer(
  map,
  mapLayers.get("construction"),
  mapLayers.get("draft-renderer"),
);
const layers: Record<OverlayKey, L.Layer> = {
  administrative: regionOverlay,
  landuse: landuseLayer,
  rail: railLayer,
  population: populationDensityLayer,
};

function currentOwnedRegionIds() {
  return normalizeOwnedRegionIds(metaState.current.cityId, metaState.current.ownedRegionIds);
}

/** 행정구역 상태별 지도 색. 보유=초록 실선, 구매 가능=노랑 파선, 잠김=회색 점선. */
function regionStyle(status: RegionStatus, core: boolean): L.PathOptions {
  if (status === "core" || status === "owned") {
    const color = themeTokenColor("--signal-ok", "#1D7F47");
    return { color, weight: core ? 2.6 : 2, opacity: core ? 0.8 : 0.65, fillColor: color, fillOpacity: core ? 0.075 : 0.055 };
  }
  if (status === "purchasable") {
    const color = themeTokenColor("--signal-caution", "#F2BE00");
    return { color, weight: 2, opacity: 0.85, fillColor: color, fillOpacity: 0.06, dashArray: "8 5" };
  }
  const color = themeTokenColor("--map-label", "#7A7D80");
  return { color, weight: 1, opacity: 0.5, fillOpacity: 0, dashArray: "3 6" };
}

let regionLabelRefreshTimer = 0;
/** 지도 컨테이너 크기가 잡힌 뒤 이름표를 한 번 더 배치한다(모바일 첫 진입·회전 대응). */
function scheduleRegionLabelRefresh(delay = 120) {
  if (regionLabelRefreshTimer) window.clearTimeout(regionLabelRefreshTimer);
  regionLabelRefreshTimer = window.setTimeout(() => {
    regionLabelRefreshTimer = 0;
    updateRegionLabels();
  }, delay);
}

/**
 * 보유 지역과 그 이웃(지금 살 수 있는 지역)의 경계만 미리 불러온다. 전국 데이터를 한꺼번에 들지 않는다.
 * 화면 표시용이라 실패해도 게임을 막지 않는다. 조각이 없는 지역은 건설 검사가 막는 쪽으로 다룬다.
 */
async function ensureOwnedRegionGeometry(): Promise<boolean> {
  try {
    await ensureRegionGeometry(regionsNeedingGeometry(metaState.current.cityId, currentOwnedRegionIds()));
    return true;
  } catch (error) {
    console.warn("지역 경계 조각을 불러오지 못했습니다.", error);
    return false;
  }
}

/**
 * 세이브를 적용하기 전에 그 세이브의 보유 지역 경계를 받아 둔다. 적용 자체는 이 뒤에 동기로 한다.
 * 이웃(구매 후보) 경계는 적용 뒤 ensureOwnedRegionGeometry가 받으므로, 그 조각이 실패해도 세이브는 열린다.
 */
async function ensureSaveRegionGeometry(state: SaveState): Promise<void> {
  const meta = state.meta ?? createDefaultMeta();
  await ensureRegionGeometry(normalizeOwnedRegionIds(meta.cityId, meta.ownedRegionIds ?? []));
}

/** 화면에 그릴 지역 경계 조각을 불러온다(규칙은 regionsNeededForViewport). */
let regionGeometryRequest = 0;
async function loadViewportRegionGeometry(): Promise<void> {
  const requestId = ++regionGeometryRequest;
  const cityId = metaState.current.cityId;
  const owned = currentOwnedRegionIds();
  const bounds = map.getBounds().pad(0.15);
  const needed = regionsNeededForViewport({
    ownedRegionIds: owned,
    purchasableRegionIds: purchasableRegionIds(cityId, owned),
    zoom: map.getZoom(),
    viewport: { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() },
  });
  try {
    await ensureRegionGeometry(needed);
  } catch (error) {
    // 지도를 옮길 때마다 부르므로, 실패를 오류 창으로 띄우지 않고 이미 있는 경계로 계속 그린다.
    console.warn("화면 범위의 지역 경계 조각을 불러오지 못했습니다.", error);
    return;
  }
  if (requestId !== regionGeometryRequest) return;
  renderRegionLayer(true);
}

/** 보유 지역 경계 상자. 경계 조각을 불러오지 않아도 되는 색인 값으로 계산한다. */
function ownedRegionBounds(cityId: CityId) {
  const bounds = L.latLngBounds([]);
  const owned = new Set(currentOwnedRegionIds());
  const coreId = getCoreRegionId(cityId);
  for (const regionId of owned) {
    if (regionId === coreId) continue;
    const summary = getRegionSummary(regionId);
    if (!summary) continue;
    const [south, west, north, east] = summary.bounds;
    bounds.extend([south, west]);
    bounds.extend([north, east]);
  }
  return bounds;
}

function renderRegionLayer(geometryReady = false) {
  regionLayer.clearLayers();
  const cityId = metaState.current.cityId;
  if (!getCoreRegionId(cityId)) return;
  updateCityMapBounds(cityId);
  const owned = currentOwnedRegionIds();
  const styleByStatus = new Map<RegionStatus, L.PathOptions>();
  const viewport = map.getBounds().pad(0.2);
  const coreId = getCoreRegionId(cityId);
  const detailed = map.getZoom() >= REGION_DETAIL_MIN_ZOOM;
  for (const region of getLoadedRegions()) {
    const [south, west, north, east] = region.bounds;
    if (south > viewport.getNorth() || north < viewport.getSouth() || west > viewport.getEast() || east < viewport.getWest()) continue;
    const status = regionStatus(cityId, region.id, owned);
    // 보유·구매 가능 지역은 언제나 그리고, 나머지는 충분히 확대했을 때만 그린다(regionsNeededForViewport와 같은 규칙).
    if (status === "locked" && !detailed) continue;
    let style = styleByStatus.get(status);
    if (!style) {
      style = regionStyle(status, region.id === coreId);
      styleByStatus.set(status, style);
    }
    for (const ring of region.rings) {
      const points: LatLng[] = [];
      for (let index = 0; index + 1 < ring.length; index += 2) points.push(L.latLng(ring[index], ring[index + 1]));
      if (points.length < 3) continue;
      L.polygon(points, { ...style, pane: "regionPane", interactive: false }).addTo(regionLayer);
    }
  }
  updateRegionLabels();
  scheduleRegionLabelRefresh();
  // 화면에 아직 안 불러온 지역이 있으면 그 시·도 조각만 이어서 받아 다시 그린다.
  if (!geometryReady) void loadViewportRegionGeometry();
}

const regionLabelPriority: Record<RegionStatus, number> = { core: 0, owned: 1, purchasable: 2, locked: 3 };

/** 지도 위 지역 이름표. 겹치면 뒤 순위(잠김)부터 숨겨 경계와 이름이 서로를 가리지 않게 한다. */
function updateRegionLabels() {
  regionLabelLayer.clearLayers();
  const cityId = metaState.current.cityId;
  if (!getCoreRegionId(cityId) || map.getZoom() < 9) return;
  const owned = currentOwnedRegionIds();
  const bounds = map.getBounds().pad(0.02);
  const candidates = getLoadedRegions()
    .map((region) => {
      const status = regionStatus(cityId, region.id, owned);
      return { region, status, point: map.latLngToContainerPoint(L.latLng(region.center[0], region.center[1])) };
    })
    .filter(({ region }) => bounds.contains(L.latLng(region.center[0], region.center[1])))
    .sort((left, right) => regionLabelPriority[left.status] - regionLabelPriority[right.status] || right.region.population - left.region.population);
  const placed: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  // 역·노선 위에 이름표가 얹히면 역을 가리므로, 화면 위 역과 선로(4px 간격) 점을 피해 놓는다.
  const viewBounds = map.getBounds().pad(0.1);
  const obstacles: L.Point[] = [];
  const addTrack = (coordinates: Array<[number, number]>) => {
    for (let index = 0; index < coordinates.length; index += 1) {
      const end = map.latLngToContainerPoint(L.latLng(coordinates[index][0], coordinates[index][1]));
      if (index === 0) {
        obstacles.push(end);
        continue;
      }
      const start = map.latLngToContainerPoint(L.latLng(coordinates[index - 1][0], coordinates[index - 1][1]));
      if (!viewBounds.contains(L.latLng(coordinates[index][0], coordinates[index][1])) && !viewBounds.contains(L.latLng(coordinates[index - 1][0], coordinates[index - 1][1]))) continue;
      const steps = Math.min(400, Math.ceil(start.distanceTo(end) / 4));
      for (let step = 1; step <= steps; step += 1) obstacles.push(start.add(end.subtract(start).multiplyBy(step / steps)));
    }
  };
  for (const route of networkState.routes) {
    addTrack(route.coordinates);
    for (const segment of route.segments ?? []) addTrack(segment.coordinates);
  }
  for (const station of networkState.stations) obstacles.push(map.latLngToContainerPoint(L.latLng(station.position[0], station.position[1])));
  const coversNetwork = (box: { left: number; top: number; right: number; bottom: number }) => obstacles.some((point) =>
    point.x > box.left - 6 && point.x < box.right + 6 && point.y > box.top - 6 && point.y < box.bottom + 6);
  for (const { region, status, point: center } of candidates) {
    const width = Math.max(42, region.name.length * 11 + 12);
    const height = 18;
    const boxAt = (point: L.Point) => ({ left: point.x - width / 2, top: point.y - height / 2, right: point.x + width / 2, bottom: point.y + height / 2 });
    const free = (box: ReturnType<typeof boxAt>) => !coversNetwork(box)
      && !placed.some((other) => box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom);
    // 지역 중심에서 가까운 자리부터 고리 모양으로 넓혀 가며 빈 곳을 찾는다. 120px 안에 없으면 이름을 숨긴다.
    let point: L.Point | null = free(boxAt(center)) ? center : null;
    for (let ring = 1; !point && ring <= 6; ring += 1) {
      for (let index = 0; index < ring * 8 && !point; index += 1) {
        const angle = (index / (ring * 8)) * Math.PI * 2;
        const candidate = center.add(L.point(Math.cos(angle) * ring * 20, Math.sin(angle) * ring * 20));
        if (free(boxAt(candidate))) point = candidate;
      }
    }
    if (!point) continue;
    placed.push(boxAt(point));
    const className = `game-region-label game-region-label--${status}`;
    L.marker(map.containerPointToLatLng(point), {
      pane: "regionLabelPane",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className, html: `<span>${escapeHtml(region.name)}</span>`, iconSize: [width, height], iconAnchor: [width / 2, height / 2] }),
    }).addTo(regionLabelLayer);
  }
}

function regionPurchaseQuote(regionId: string) {
  return getRegionPurchaseQuote({
    cityId: metaState.current.cityId,
    regionId,
    ownedRegionIds: currentOwnedRegionIds(),
    cash: financeState.economy.cash,
    mode: metaState.current.mode,
  });
}

function openRegionPurchaseSheet(regionId: string) {
  if (regionPurchasesInFlight.size > 0) return;
  const quote = regionPurchaseQuote(regionId);
  if (!quote || !regionPurchaseDialog) return;
  selectedRegionPurchaseId = regionId;
  renderRegionPurchaseSheet(quote);
  regionPurchaseDialog.hidden = false;
}

/**
 * 지도 빈 곳을 누른 위치가 지금 바로 살 수 있는 시·군일 때만 구매 창을 연다.
 * 누른 자리의 경계 조각을 아직 불러오지 않았으면 그 시·도만 받아 다시 찾는다.
 */
function openRegionPurchaseAt(position: LatLng) {
  const cityId = metaState.current.cityId;
  const owned = currentOwnedRegionIds();
  const region = findRegionAt(cityId, position.lat, position.lng, 0, owned);
  if (!region) {
    void openRegionPurchaseAtAsync(position);
    return;
  }
  if (owned.includes(region.id)) return;
  if (regionStatus(cityId, region.id, owned) !== "purchasable") {
    showToast(`"${region.name}" 지역은 인접한 보유 지역을 먼저 구매해야 합니다.`);
    return;
  }
  openRegionPurchaseSheet(region.id);
}

/** 누른 자리를 덮을 수 있는 지역(경계 상자 기준 후보)을 모두 불러온 뒤 그 자리를 다시 찾는다. */
async function openRegionPurchaseAtAsync(position: LatLng) {
  const cityId = metaState.current.cityId;
  const owned = currentOwnedRegionIds();
  const candidates = regionIdsNearBounds({ south: position.lat, north: position.lat, west: position.lng, east: position.lng });
  if (candidates.length === 0) return;
  await ensureRegionGeometry(candidates);
  // 받는 동안 지도를 옮겼거나 다른 곳을 눌렀으면 이 결과를 쓰지 않는다.
  if (metaState.current.cityId !== cityId) return;
  const region = findRegionAt(cityId, position.lat, position.lng, 0, owned);
  if (!region || owned.includes(region.id)) return;
  if (regionStatus(cityId, region.id, owned) !== "purchasable") {
    showToast(`"${region.name}" 지역은 인접한 보유 지역을 먼저 구매해야 합니다.`);
    return;
  }
  openRegionPurchaseSheet(region.id);
}

function closeRegionPurchaseSheet(force = false) {
  // 저장 중에는 닫기·취소·바깥 누르기를 모두 막아 구매와 저장을 한 동작으로 만든다.
  if (!force && regionPurchasesInFlight.size > 0) return;
  selectedRegionPurchaseId = null;
  if (regionPurchaseDialog) {
    regionPurchaseDialog.hidden = true;
    regionPurchaseDialog.classList.remove("is-busy");
    regionPurchaseDialog.removeAttribute("aria-busy");
  }
}

function renderRegionPurchaseSheet(quote: ReturnType<typeof regionPurchaseQuote>) {
  if (!quote) {
    closeRegionPurchaseSheet();
    return;
  }
  const { region, price, allowed, reason, reasonCode, shortfall } = quote;
  const saving = regionPurchasesInFlight.has(region.id);
  if (regionPurchaseDialog) {
    regionPurchaseDialog.classList.toggle("is-busy", saving);
    if (saving) regionPurchaseDialog.setAttribute("aria-busy", "true");
    else regionPurchaseDialog.removeAttribute("aria-busy");
  }
  if (closeRegionPurchaseButton) closeRegionPurchaseButton.disabled = saving;
  if (cancelRegionPurchaseButton) cancelRegionPurchaseButton.disabled = saving;
  setText(regionPurchaseTitle, region.name);
  setText(regionPurchaseDescription, allowed
    ? "보유한 지역과 맞닿은 시·군입니다. 구매하면 이 지역 안에서 노선·역·차량기지를 지을 수 있습니다."
    : reasonCode === "not-adjacent"
      ? "아직 보유한 지역과 맞닿아 있지 않습니다. 가까운 지역부터 차례로 구매하세요."
      : reasonCode === "owned"
        ? "이미 보유한 지역입니다."
        : "구매에 필요한 자금이 부족합니다.");
  setText(regionPurchasePopulation, `${region.population.toLocaleString("ko-KR")}명`);
  setText(regionPurchasePrice, formatCost(price));
  setText(regionPurchaseBalance, formatCost(financeState.economy.cash - price));
  setText(regionPurchaseStatus, saving
    ? "구매를 저장하는 중입니다. 완료될 때까지 이 창을 닫을 수 없습니다."
    : allowed
      ? `구매 후 잔액은 ${formatCost(financeState.economy.cash - price)}입니다. 저장이 끝난 뒤에만 구매가 확정됩니다.`
      : reasonCode === "insufficient-cash"
        ? `자금이 ${formatCost(shortfall ?? 0)} 부족합니다.`
        : reason ?? "");
  if (confirmRegionPurchaseButton) {
    confirmRegionPurchaseButton.disabled = !allowed || saving;
    confirmRegionPurchaseButton.textContent = saving
      ? "저장 중…"
      : !allowed
        ? reasonCode === "owned" ? "보유 중" : reasonCode === "not-adjacent" ? "인접 지역 필요" : "자금 부족"
        : "구매";
  }
}

async function confirmRegionPurchase(): Promise<boolean> {
  const regionId = selectedRegionPurchaseId;
  if (!regionId || !hasActiveGameSession || regionPurchasesInFlight.size > 0) return false;
  const quote = regionPurchaseQuote(regionId);
  if (!quote) return false;
  if (!quote.allowed) {
    renderRegionPurchaseSheet(quote);
    showToast(quote.reason ?? "이 지역을 구매할 수 없습니다.");
    return false;
  }
  const slotId = metaState.current.slotId;
  const cityId = metaState.current.cityId;
  const before = cloneState();
  regionPurchasesInFlight.add(regionId);
  renderRegionPurchaseSheet(quote);
  try {
    metaState.patch({ ownedRegionIds: normalizeOwnedRegionIds(cityId, [...currentOwnedRegionIds(), regionId]) });
    financeState.economy = { ...financeState.economy, cash: financeState.economy.cash - quote.price };
    updateEconomyHud();
    renderRegionLayer();
    // 새로 산 지역과 그 이웃의 경계를 받아 두어야 바로 지을 수 있다.
    void ensureOwnedRegionGeometry().then(() => renderRegionLayer(true));
    requestUpdateDomains(["finance", "hud-finance", "hud-status"]);
    await flushStateSave();
    if (metaState.current.slotId !== slotId || metaState.current.cityId !== cityId) return false;
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    updateHud(selectedRouteId ?? undefined);
    closeRegionPurchaseSheet(true);
    showToast(`${quote.region.name} 지역을 구매했습니다.`);
    playFeedback("confirm");
    return true;
  } catch (error) {
    if (metaState.current.slotId !== slotId || metaState.current.cityId !== cityId) return false;
    metaState.patch({ ownedRegionIds: currentOwnedRegionIds().filter((id) => id !== regionId) });
    financeState.economy = { ...financeState.economy, cash: financeState.economy.cash + quote.price };
    updateEconomyHud();
    renderRegionLayer();
    requestUpdateDomains(["finance", "hud-finance", "hud-status"]);
    let message = "지역 구매를 저장하지 못해 보유 지역과 자금을 복구했습니다.";
    try { await flushStateSave(); }
    catch { message += " 복구 상태 저장도 실패했습니다. 저장 장치를 확인해 주세요."; }
    showError(message);
    console.error("[regions] 구매 저장 실패", error);
    renderRegionPurchaseSheet(regionPurchaseQuote(regionId));
    return false;
  } finally {
    regionPurchasesInFlight.delete(regionId);
    if (metaState.current.slotId === slotId && metaState.current.cityId === cityId && selectedRegionPurchaseId === regionId) {
      renderRegionPurchaseSheet(regionPurchaseQuote(regionId));
    }
  }
}

// =============================================================================
// DOM 참조
// 화면 요소는 시작할 때 한 번만 조회한다. 선택 요소는 실제 마크업 유무에 따라
// null일 수 있으므로 이벤트 연결과 갱신 시 optional chaining을 사용한다.
// =============================================================================

const zoomReadout = byId("zoomReadout");
const lodReadout = byId("lodReadout");
const costReadout = byId("costReadout");
const cityHudReadout = byId("cityHudReadout");
const dailyNetReadout = byId("dailyNetReadout");
const gameDayReadout = byId("gameDayReadout");
const gameClockReadout = byId("gameClockReadout");
const modeLabel = byId("modeLabel");
const hintRow = byId("hintRow");
const routeCount = byId("routeCount");
const selectedRouteName = byId("selectedRouteName");
const stationCount = byId("stationCount");
const depotCount = byId("depotCount");
const facilityReadout = byId("facilityReadout");
const totalCost = byId("totalCost");
const headwayReadout = byId("headwayReadout");
const leftRouteWindow = byId("leftRouteWindow");
const closeLeftRouteWindowButton = byId("closeLeftRouteWindowButton");
const leftRouteList = byId("leftRouteList");
const leftRouteTotalCount = byId("leftRouteTotalCount");
const leftRouteTotalKm = byId("leftRouteTotalKm");
const leftRouteNewButton = byId("leftRouteNewButton");
const crowdingReadout = byId("crowdingReadout");
const waitReadout = byId("waitReadout");
const cashReadout = byId("cashReadout");
const satisfactionReadout = byId("satisfactionReadout");
const satisfactionIcon = byId("satisfactionIcon");
const satisfactionPill = document.querySelector<HTMLButtonElement>("#satisfactionPill");
const satisfactionDialog = byId("satisfactionDialog");
const closeSatisfactionButton = byId("closeSatisfactionButton");
const satisfactionDialogContent = byId("satisfactionDialogContent");
const demandReadout = byId("demandReadout");
const cashPill = document.querySelector<HTMLButtonElement>("#financeStatusButton");
const regionPurchaseDialog = byId("regionPurchaseDialog");
const closeRegionPurchaseButton = document.querySelector<HTMLButtonElement>("#closeRegionPurchaseButton");
const cancelRegionPurchaseButton = document.querySelector<HTMLButtonElement>("#cancelRegionPurchaseButton");
const confirmRegionPurchaseButton = document.querySelector<HTMLButtonElement>("#confirmRegionPurchaseButton");
const regionPurchaseTitle = byId("regionPurchaseTitle");
const regionPurchaseDescription = byId("regionPurchaseDescription");
const regionPurchasePopulation = byId("regionPurchasePopulation");
const regionPurchasePrice = byId("regionPurchasePrice");
const regionPurchaseBalance = byId("regionPurchaseBalance");
const regionPurchaseStatus = byId("regionPurchaseStatus");
const financeDialog = byId("financeDialog");
const closeFinanceButton = byId("closeFinanceButton");
const financeCashReadout = byId("financeCashReadout");
const financeDailyNetReadout = byId("financeDailyNetReadout");
const financeLoanReadout = byId("financeLoanReadout");
const financeDemandReadout = byId("financeDemandReadout");
const financeLoanNote = byId("financeLoanNote");
const financeForecastContent = byId("financeForecastContent");
const dialogFareInput = document.querySelector<HTMLInputElement>("#dialogFareInput");
const dialogAutoFareButton = document.querySelector<HTMLButtonElement>("#dialogAutoFareButton");
const dialogLoanButton = document.querySelector<HTMLButtonElement>("#dialogLoanButton");
const dialogRepayButton = document.querySelector<HTMLButtonElement>("#dialogRepayButton");
const openStatisticsFromFinanceButton = byId("openStatisticsFromFinanceButton");
const lineFareInput = document.querySelector<HTMLInputElement>("#lineFareInput");
const lineAutoFareButton = document.querySelector<HTMLButtonElement>("#lineAutoFareButton");
const inGameMenuDialog = byId("inGameMenuDialog");
const closeInGameMenuButton = byId("closeInGameMenuButton");
const menuSaveStatusReadout = byId("menuSaveStatusReadout");
const menuQuickSaveButton = byId("menuQuickSaveButton");
const menuSaveTabButton = byId("menuSaveTabButton");
const menuLoadTabButton = byId("menuLoadTabButton");
const menuSaveTabContent = byId("menuSaveTabContent");
const menuLoadTabContent = byId("menuLoadTabContent");
const menuSlotList = byId("menuSlotList");
const menuOpenSettingsButton = byId("menuOpenSettingsButton");
const menuReturnTitleButton = byId("menuReturnTitleButton");
const menuResumeGameButton = byId("menuResumeGameButton");
const fareInput = document.querySelector<HTMLInputElement>("#fareInput");
const autoFareButton = document.querySelector<HTMLButtonElement>("#autoFareButton");
const loanButton = document.querySelector<HTMLButtonElement>("#loanButton");
const repayButton = document.querySelector<HTMLButtonElement>("#repayButton");
const startScreen = byId("startScreen");
const newGameButton = document.querySelector<HTMLButtonElement>("#newGameButton");
const saveButton = document.querySelector<HTMLButtonElement>("#saveButton");
const menuButton = document.querySelector<HTMLButtonElement>("#menuButton");
const openDiagramButton = document.querySelector<HTMLButtonElement>("#openDiagramButton");
const saveStatus = byId("saveStatus");
const loadingScreen = byId("loadingScreen");
const loadingStatus = byId("loadingStatus");
const loadingProgress = byId("loadingProgress");
const tutorialPanel = byId("tutorialPanel");
const tutorialStep = byId("tutorialStep");
const tutorialTitle = byId("tutorialTitle");
const tutorialText = byId("tutorialText");
const tutorialFeedback = byId("tutorialFeedback");
const tutorialNextButton = document.querySelector<HTMLButtonElement>("#tutorialNextButton");
const tutorialSkipButton = document.querySelector<HTMLButtonElement>("#tutorialSkipButton");
const helpButton = document.querySelector<HTMLButtonElement>("#menuOpenHelpButton");
const settingsDialog = byId("settingsDialog");
const closeSettingsButton = document.querySelector<HTMLButtonElement>("#closeSettingsButton");
const soundToggle = document.querySelector<HTMLInputElement>("#soundToggle");
const hapticsToggle = document.querySelector<HTMLInputElement>("#hapticsToggle");
const performanceSelect = document.querySelector<HTMLSelectElement>("#performanceSelect");
const mapThemeSelect = document.querySelector<HTMLSelectElement>("#mapThemeSelect");
const trainStyleSelect = document.querySelector<HTMLSelectElement>("#trainStyleSelect");
const screenOrientationSelect = document.querySelector<HTMLSelectElement>("#screenOrientationSelect");
const reducedMotionToggle = document.querySelector<HTMLInputElement>("#reducedMotionToggle");
const sandboxConstructionTimeToggle = document.querySelector<HTMLInputElement>("#sandboxConstructionTimeToggle");
const autoStationNamingToggle = document.querySelector<HTMLInputElement>("#autoStationNamingToggle");
const autoSaveToggle = document.querySelector<HTMLInputElement>("#autoSaveToggle");
const autoSaveIntervalSelect = document.querySelector<HTMLSelectElement>("#autoSaveIntervalSelect");
const clearCacheButton = document.querySelector<HTMLButtonElement>("#clearCacheButton");
const cacheReadout = byId("cacheReadout");
const errorBanner = byId("errorBanner");
const errorMessage = byId("errorMessage");
const errorRetryButton = document.querySelector<HTMLButtonElement>("#errorRetryButton");
const errorDismissButton = document.querySelector<HTMLButtonElement>("#errorDismissButton");
const toast = byId("toast");
const routeSettingsCard = byId("routeSettingsCard");
const closeRouteSettingsButton = document.querySelector<HTMLButtonElement>("#closeRouteSettingsButton");
const routeSettingsHeaderSwatch = byId("routeSettingsHeaderSwatch");
const routeSettingsHeaderName = byId("routeSettingsHeaderName");
const headerPreviewCost = byId("headerPreviewCost");
const headerConfirmConstructionButton = document.querySelector<HTMLButtonElement>("#headerConfirmConstructionButton");
const routeSettingsTarget = byId("routeSettingsTarget");
const routeSettingsTargetKicker = byId("routeSettingsTargetKicker");
const routeSettingsTargetSwatch = byId("routeSettingsTargetSwatch");
const routeSettingsTargetName = byId("routeSettingsTargetName");
const routeSettingsTargetMeta = byId("routeSettingsTargetMeta");
const routeSettingsTargetList = byId("routeSettingsTargetList");
routeSettingsTargetList?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-extend-target-id]");
  const kind = button?.dataset.extendTargetKind;
  const id = button?.dataset.extendTargetId;
  if (!id || (kind !== "actual" && kind !== "planned")) return;
  if (kind === "planned") activatePlanOfPlannedRoute(id);
  setExtendTarget({ kind, id });
});
const routeSettingsEditFields = byId("routeSettingsEditFields");
const draftRouteNameInput = document.querySelector<HTMLInputElement>("#draftRouteNameInput");
const draftRouteColorInput = document.querySelector<HTMLInputElement>("#draftRouteColorInput");
const draftRouteTrainTypeSelect = document.querySelector<HTMLSelectElement>("#draftRouteTrainTypeSelect");
const draftRouteTrainTypeField = byId("draftRouteTrainTypeField");
draftRouteTrainTypeSelect?.addEventListener("change", () => {
  draftRouteTrainType = normalizeTrainType(draftRouteTrainTypeSelect.value);
  requestUpdate("blueprint-preview");
});
const operationRouteSelect = document.querySelector<HTMLSelectElement>("#operationRouteSelect");
const carCountInput = document.querySelector<HTMLInputElement>("#carCountInput");
const setCountInput = document.querySelector<HTMLInputElement>("#setCountInput");
const buyTrainButton = document.querySelector<HTMLButtonElement>("#buyTrainButton");
const expressButton = document.querySelector<HTMLButtonElement>("#expressButton");
const expressButtonLabel = document.querySelector<HTMLElement>("#expressButtonLabel");
const analysisButton = document.querySelector<HTMLButtonElement>("#analysisButton");
const analysisBadge = byId("analysisBadge");
const statisticsButton = document.querySelector<HTMLButtonElement>("#statisticsButton");
const newsButton = document.querySelector<HTMLButtonElement>("#newsButton");
const newsBadge = byId("newsBadge");
const guideButton = document.querySelector<HTMLButtonElement>("#guideButton");
const pauseToggleButton = document.querySelector<HTMLButtonElement>("#pauseToggleButton");
const speedCycleButton = document.querySelector<HTMLButtonElement>("#speedCycleButton");
const satisfactionLevelReadout = byId("satisfactionLevelReadout");
const workspaceModeReadout = byId("workspaceModeReadout");
const workspaceModeTabs = Array.from(document.querySelectorAll<HTMLButtonElement>("button[data-workspace-mode]"));
const selectTool = document.querySelector<HTMLButtonElement>("#selectTool");
const manageLineTool = document.querySelector<HTMLButtonElement>("#manageLineTool");
const manageOperationsTool = document.querySelector<HTMLButtonElement>("#manageOperationsTool");
const manageMapTool = document.querySelector<HTMLButtonElement>("#manageMapTool");
const routeTool = document.querySelector<HTMLButtonElement>("#routeTool");
const modifyToolsButton = document.querySelector<HTMLButtonElement>("#modifyToolsButton");
const modifyToolsCard = byId("modifyToolsCard");
const workspaceModeBar = byId("workspaceModeBar");
const railTools = byId("railTools");
const railOverflowTools = byId("railOverflowTools");
const railMoreLabel = byId("railMoreLabel");
const railModeNowButton = document.querySelector<HTMLButtonElement>("#railModeNowButton");
const railModeNowLabel = byId("railModeNowLabel");
const railModeMark = byId("railModeMark");
const modeBanner = byId("modeBanner");
const modeBannerText = byId("modeBannerText");
const modeBannerMark = byId("modeBannerMark");
const compactRailQuery = window.matchMedia("(max-width: 719px)");
/** 모드별 레일 도구. 앞에 둘수록 우선순위가 높고, 자리가 부족하면 뒤에서부터 더보기로 옮긴다. */
const railToolIds: Record<WorkspaceMode, string[]> = {
  management: ["selectTool", "manageLineTool", "manageOperationsTool", "analysisButton", "manageMapTool"],
  // 기획·공사에서는 탐색 버튼 대신 목록을 맨 위에 둔다. 탐색은 켜진 도구를 다시 누르거나 취소하면(도구가 없을 때) 자동으로 된다.
  planning: ["planOverviewButton", "routeTool", "stationTool", "transferTool", "depotTool", "extendTool", "branchTool", "mergeTool", "eraserTool"],
  construction: ["constructionOverviewButton", "transferTool", "eraserTool"],
};
const workspaceModeShortNames: Record<WorkspaceMode, string> = { management: "관리", planning: "기획", construction: "공사" };
const workspaceModeMarks: Record<WorkspaceMode, string> = { management: "manage", planning: "plan", construction: "build" };

const extendTool = document.querySelector<HTMLButtonElement>("#extendTool");
const editTool = document.querySelector<HTMLButtonElement>("#editTool");
const eraserTool = document.querySelector<HTMLButtonElement>("#eraserTool");
const eraserSizeControl = byId("eraserSizeControl");
const eraserSizeRange = document.querySelector<HTMLInputElement>("#eraserSizeRange");
const eraserSizeValue = byId("eraserSizeValue");
const planOverviewButton = document.querySelector<HTMLButtonElement>("#planOverviewButton");
const constructionOverviewButton = document.querySelector<HTMLButtonElement>("#constructionOverviewButton");
const reconnectTool = document.querySelector<HTMLButtonElement>("#reconnectTool");
const branchTool = document.querySelector<HTMLButtonElement>("#branchTool");
const mergeTool = document.querySelector<HTMLButtonElement>("#mergeTool");
const stationTool = document.querySelector<HTMLButtonElement>("#stationTool");
const transferTool = document.querySelector<HTMLButtonElement>("#transferTool");
const depotTool = document.querySelector<HTMLButtonElement>("#depotTool");
const planningModeButton = document.querySelector<HTMLButtonElement>("#planningModeButton");
const planManagerButton = document.querySelector<HTMLButtonElement>("#planManagerButton");
const constructionManagerButton = document.querySelector<HTMLButtonElement>("#constructionManagerButton");
const constructionProjectBadge = byId("constructionProjectBadge");
const diagramToolButton = document.querySelector<HTMLButtonElement>("#diagramToolButton");
const undoButton = document.querySelector<HTMLButtonElement>("#undoButton");
const redoButton = document.querySelector<HTMLButtonElement>("#redoButton");
const constructionPreviewPanel = byId("constructionPreviewPanel");
const constructionPreviewTitle = byId("constructionPreviewTitle");
const constructionPreviewKicker = byId("constructionPreviewKicker");
const constructionPreviewSubtitle = byId("constructionPreviewSubtitle");
const closeConstructionPreviewButton = document.querySelector<HTMLButtonElement>("#closeConstructionPreviewButton");
const minimizeConstructionPreviewButton = document.querySelector<HTMLButtonElement>("#minimizeConstructionPreviewButton");
const constructionPreviewAlert = byId("constructionPreviewAlert");
const constructionPreviewDetails = byId("constructionPreviewDetails");
const previewTotalCostLabel = byId("previewTotalCostLabel");
const previewBalanceLabel = byId("previewBalanceLabel");
const previewDurationLabel = byId("previewDurationLabel");
const previewTotalCost = byId("previewTotalCost");
const previewBalance = byId("previewBalance");
const previewDuration = byId("previewDuration");
const previewLengthLabel = byId("previewLengthLabel");
const previewLength = byId("previewLength");
const previewBaseCostLabel = byId("previewBaseCostLabel");
const previewBaseCost = byId("previewBaseCost");
const previewMountainLabel = byId("previewMountainLabel");
const previewMountain = byId("previewMountain");
const previewRiverCountLabel = byId("previewRiverCountLabel");
const previewRiverCount = byId("previewRiverCount");
const previewStationCountLabel = byId("previewStationCountLabel");
const previewStationCount = byId("previewStationCount");
const previewDepotConnectionLabel = byId("previewDepotConnectionLabel");
const previewDepotConnection = byId("previewDepotConnection");
const riverChoiceList = byId("riverChoiceList");
const constructionWarnings = byId("constructionWarnings");
const cancelConstructionButton = document.querySelector<HTMLButtonElement>("#cancelConstructionButton");
const confirmConstructionButton = document.querySelector<HTMLButtonElement>("#confirmConstructionButton");
const diagramScreen = byId("diagramScreen");
const analysisScreen = byId("analysisScreen");
const closeAnalysisButton = document.querySelector<HTMLButtonElement>("#closeAnalysisButton");
const refreshAnalysisButton = document.querySelector<HTMLButtonElement>("#refreshAnalysisButton");
const analysisUpdatedAt = byId("analysisUpdatedAt");
const analysisHealthScore = byId("analysisHealthScore");
const analysisHealthLabel = byId("analysisHealthLabel");
const analysisCriticalCount = byId("analysisCriticalCount");
const analysisWarningCount = byId("analysisWarningCount");
const analysisInfoCount = byId("analysisInfoCount");
const analysisFilter = document.querySelector<HTMLSelectElement>("#analysisFilter");
const analysisUrgentLabel = byId("analysisUrgentLabel");
const analysisUrgentList = byId("analysisUrgentList");
const analysisReportList = byId("analysisReportList");
const analysisEmptyState = byId("analysisEmptyState");

const stationManagerDialog = byId("stationManagerDialog");
const closeStationManagerButton = document.querySelector<HTMLButtonElement>("#closeStationManagerButton");
const stationManagerTitle = byId("stationManagerTitle");
const stationManagerContent = byId("stationManagerContent");
const depotManagerDialog = byId("depotManagerDialog");
const closeDepotManagerButton = document.querySelector<HTMLButtonElement>("#closeDepotManagerButton");
const depotManagerTitle = byId("depotManagerTitle");
const depotManagerContent = byId("depotManagerContent");
const statisticsScreen = byId("statisticsScreen");
const closeStatisticsButton = document.querySelector<HTMLButtonElement>("#closeStatisticsButton");
const statisticsNetworkTitle = byId("statisticsNetworkTitle");
const statisticsCityLabel = byId("statisticsCityLabel");
const statisticsSaveMeta = byId("statisticsSaveMeta");
const networkTitleInput = document.querySelector<HTMLInputElement>("#networkTitleInput");
const saveNetworkTitleButton = document.querySelector<HTMLButtonElement>("#saveNetworkTitleButton");
const statisticsTabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-statistics-tab]"));
const statisticsContent = byId("statisticsContent");
const newsScreen = byId("newsScreen");
const closeNewsButton = document.querySelector<HTMLButtonElement>("#closeNewsButton");
const newsFilter = document.querySelector<HTMLSelectElement>("#newsFilter");
const activeNewsCount = byId("activeNewsCount");
const opportunityNewsCount = byId("opportunityNewsCount");
const changeNewsCount = byId("changeNewsCount");
const newsFeed = byId("newsFeed");
const constructionManagerDialog = byId("constructionManagerDialog");
const closeConstructionManagerButton = document.querySelector<HTMLButtonElement>("#closeConstructionManagerButton");
const constructionProjectList = byId("constructionProjectList");
const planningDialog = byId("planningDialog");
const closePlanningButton = document.querySelector<HTMLButtonElement>("#closePlanningButton");

const newPlanButton = document.querySelector<HTMLButtonElement>("#newPlanButton");
const newPlanGroupButton = document.querySelector<HTMLButtonElement>("#newPlanGroupButton");
const duplicatePlanButton = document.querySelector<HTMLButtonElement>("#duplicatePlanButton");
const deletePlanButton = document.querySelector<HTMLButtonElement>("#deletePlanButton");
const planNameInput = document.querySelector<HTMLInputElement>("#planNameInput");
const planStatusSelect = document.querySelector<HTMLSelectElement>("#planStatusSelect");
const planPrioritySelect = document.querySelector<HTMLSelectElement>("#planPrioritySelect");
const planNotesInput = document.querySelector<HTMLTextAreaElement>("#planNotesInput");
const planningPanel = document.querySelector<HTMLElement>(".dg-planning");
const planBackButton = document.querySelector<HTMLButtonElement>("#planBackButton");
const planDetail = byId("planDetail");
const planMoreMenu = byId("planMoreMenu");
const planMoveMenu = byId("planMoveMenu");
const planComparisonList = byId("planComparisonList");
const planConversionDialog = byId("planConversionDialog");
const closePlanConversionButton = document.querySelector<HTMLButtonElement>("#closePlanConversionButton");
const cancelPlanConversionButton = document.querySelector<HTMLButtonElement>("#cancelPlanConversionButton");
const planConversionItems = byId("planConversionItems");
const planConversionSummary = byId("planConversionSummary");
const planConversionPlanName = byId("planConversionPlanName");
const planConversionCurrentCash = byId("planConversionCurrentCash");
const selectAllPlanConversionButton = document.querySelector<HTMLButtonElement>("#selectAllPlanConversionButton");
const clearPlanConversionButton = document.querySelector<HTMLButtonElement>("#clearPlanConversionButton");
const fundPlanWithLoanButton = document.querySelector<HTMLButtonElement>("#fundPlanWithLoanButton");
const confirmPlanConversionButton = document.querySelector<HTMLButtonElement>("#confirmPlanConversionButton");
const layerButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button[data-layer]"));
const toolButtons = [selectTool, routeTool, extendTool, editTool, eraserTool, reconnectTool, branchTool, mergeTool, stationTool, transferTool, depotTool].filter(Boolean) as HTMLButtonElement[];
const selectedLineColor = document.querySelector<HTMLButtonElement>("#selectedLineColor");
const selectedLineTitle = byId("selectedLineTitle");
const selectedLineMeta = byId("selectedLineMeta");
const manageLineButton = document.querySelector<HTMLButtonElement>("#manageLineButton");
const closeLineButton = document.querySelector<HTMLButtonElement>("#closeLineButton");
const routeChoiceDialog = byId("routeChoiceDialog");
const routeChoiceList = byId("routeChoiceList");
const closeRouteChoiceButton = document.querySelector<HTMLButtonElement>("#closeRouteChoiceButton");
const rightLineControlCard = byId("rightLineControlCard");
const openTrainManagerFromLineCardButton = byId("openTrainManagerFromLineCardButton");
const trainManagerDialog = byId("trainManagerDialog");
const closeTrainManagerButton = document.querySelector<HTMLButtonElement>("#closeTrainManagerButton");
const trainManagerContent = byId("trainManagerContent");
const closeLineManagerButton = document.querySelector<HTMLButtonElement>("#closeLineManagerButton");
const cancelLineManagerButton = document.querySelector<HTMLButtonElement>("#cancelLineManagerButton");
const saveLineManagerButton = document.querySelector<HTMLButtonElement>("#saveLineManagerButton");
const deleteLineManagerButton = document.querySelector<HTMLButtonElement>("#deleteLineManagerButton");
const lineNameInput = document.querySelector<HTMLInputElement>("#lineNameInput");
const lineColorInput = document.querySelector<HTMLInputElement>("#lineColorInput");
const colorPickerDialog = byId("colorPickerDialog");
const closeColorPickerButton = document.querySelector<HTMLButtonElement>("#closeColorPickerButton");
const cancelColorPickerButton = document.querySelector<HTMLButtonElement>("#cancelColorPickerButton");
const applyColorPickerButton = document.querySelector<HTMLButtonElement>("#applyColorPickerButton");
const colorPreview = byId("colorPreview");
const colorHexReadout = byId("colorHexReadout");
const colorHueRange = document.querySelector<HTMLInputElement>("#colorHueRange");
const colorSaturationRange = document.querySelector<HTMLInputElement>("#colorSaturationRange");
const colorLightnessRange = document.querySelector<HTMLInputElement>("#colorLightnessRange");
const colorHueValue = byId("colorHueValue");
const colorSaturationValue = byId("colorSaturationValue");
const colorLightnessValue = byId("colorLightnessValue");
const colorHexInput = document.querySelector<HTMLInputElement>("#colorHexInput");

const colorPicker = new ColorPickerController(
  {
    dialog: colorPickerDialog,
    openButtons: Array.from(document.querySelectorAll<HTMLButtonElement>("[data-open-color-picker]")),
    resolveInput: (inputId) => document.getElementById(inputId) as HTMLInputElement | null,
    closeButton: closeColorPickerButton,
    cancelButton: cancelColorPickerButton,
    applyButton: applyColorPickerButton,
    preview: colorPreview,
    hexReadout: colorHexReadout,
    hueRange: colorHueRange,
    saturationRange: colorSaturationRange,
    lightnessRange: colorLightnessRange,
    hueValue: colorHueValue,
    saturationValue: colorSaturationValue,
    lightnessValue: colorLightnessValue,
    hexInput: colorHexInput,
  },
  { root: document, activeElement: () => document.activeElement },
);

[draftRouteColorInput, lineColorInput].forEach((input) => {
  input?.addEventListener("input", () => colorPicker.syncInput(input));
  colorPicker.syncInput(input);
});
const lineVisibilitySelect = document.querySelector<HTMLSelectElement>("#lineVisibilitySelect");
const localServiceToggle = document.querySelector<HTMLInputElement>("#localServiceToggle");
const expressServiceToggle = document.querySelector<HTMLInputElement>("#expressServiceToggle");
const operationPausedToggle = document.querySelector<HTMLInputElement>("#operationPausedToggle");
const lineManagerSummary = byId("lineManagerSummary");
const lineTabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-line-tab]"));
const lineTabPanels = Array.from(document.querySelectorAll<HTMLElement>("[data-line-tab-panel]"));
const operatingServiceCount = byId("operatingServiceCount");
const operatingServiceListView = byId("operatingServiceListView");
const operatingServiceList = byId("operatingServiceList");
const operatingServiceListHint = byId("operatingServiceListHint");
const addOperatingServiceButton = document.querySelector<HTMLButtonElement>("#addOperatingServiceButton");
const operatingServiceEditor = document.querySelector<HTMLFormElement>("#operatingServiceEditor");
const operatingServiceEditorTitle = byId("operatingServiceEditorTitle");
const operatingServiceEditorSub = byId("operatingServiceEditorSub");
const operatingServiceEditorMark = byId("operatingServiceEditorMark");
const operatingServiceEditorWhy = byId("operatingServiceEditorWhy");
const operatingServiceMore = byId("operatingServiceMore");
const operatingServiceMoreButton = document.querySelector<HTMLButtonElement>("#operatingServiceMoreButton");
const closeServiceEditorButton = document.querySelector<HTMLButtonElement>("#closeServiceEditorButton");
const operatingServiceNameInput = document.querySelector<HTMLInputElement>("#operatingServiceNameInput");
const operatingServicePathChoices = byId("operatingServicePathChoices");
const operatingServiceSummary = byId("operatingServiceSummary");
const operatingServiceStopList = byId("operatingServiceStopList");
const editOperatingServiceStopsOnMapButton = document.querySelector<HTMLButtonElement>("#editOperatingServiceStopsOnMapButton");
const operatingServiceMapEditBar = byId("operatingServiceMapEditBar");
const operatingServiceMapEditCount = byId("operatingServiceMapEditCount");
const cancelOperatingServiceMapEditButton = document.querySelector<HTMLButtonElement>("#cancelOperatingServiceMapEditButton");
const applyOperatingServiceMapEditButton = document.querySelector<HTMLButtonElement>("#applyOperatingServiceMapEditButton");
const cancelOperatingServiceButton = document.querySelector<HTMLButtonElement>("#cancelOperatingServiceButton");
const deleteOperatingServiceButton = document.querySelector<HTMLButtonElement>("#deleteOperatingServiceButton");
const decisionDialog = byId("decisionDialog");
const decisionMessage = byId("decisionMessage");
const decisionWarning = byId("decisionWarning");
const closeDecisionButton = document.querySelector<HTMLButtonElement>("#closeDecisionButton");
const decisionConfirmButton = document.querySelector<HTMLButtonElement>("#decisionConfirmButton");
const decisionCancelButton = document.querySelector<HTMLButtonElement>("#decisionCancelButton");
const decisionSaveDraftButton = document.querySelector<HTMLButtonElement>("#decisionSaveDraftButton");
const mergeDialog = byId("mergeDialog");
const mergeDescription = byId("mergeDescription");
const mergeConnectionSummary = byId("mergeConnectionSummary");
const mergeChoiceList = document.querySelector<HTMLFieldSetElement>("#mergeChoiceList");
const mergeLegacyFields = byId("mergeLegacyFields");
const mergeNameSelect = document.querySelector<HTMLSelectElement>("#mergeNameSelect");
const mergeColorSelect = document.querySelector<HTMLSelectElement>("#mergeColorSelect");
const confirmMergeButton = document.querySelector<HTMLButtonElement>("#confirmMergeButton");
const cancelMergeButton = document.querySelector<HTMLButtonElement>("#cancelMergeButton");
const redesignMergeButton = document.querySelector<HTMLButtonElement>("#redesignMergeButton");
const closeMergeButton = document.querySelector<HTMLButtonElement>("#closeMergeButton");

const uiListeners = new ListenerRegistry();
const panelManager = new PanelManager(uiListeners);
if (stationManagerDialog) panelManager.register({ id: "station", element: stationManagerDialog, content: stationManagerContent });
if (depotManagerDialog) panelManager.register({ id: "depot", element: depotManagerDialog, content: depotManagerContent, onClose: clearMapDepotSelection });
const trainInfoCard = byId("trainInfoCard");
const trainInfoContent = byId("trainInfoContent");
if (trainInfoCard) panelManager.register({ id: "train-info", element: trainInfoCard, content: trainInfoContent });
if (rightLineControlCard) panelManager.register({ id: "line", element: rightLineControlCard, onClose: () => closeOperatingServiceEditor() });
if (leftRouteWindow) panelManager.register({ id: "route-list", element: leftRouteWindow, content: leftRouteList });
if (trainManagerDialog) panelManager.register({ id: "train", element: trainManagerDialog, content: trainManagerContent });
if (statisticsScreen) panelManager.register({ id: "operations", element: statisticsScreen, content: statisticsContent });
const stationPanel = stationManagerContent ? new StationPanel(panelManager, stationManagerTitle, stationManagerContent) : null;
const depotPanel = depotManagerContent ? new DepotPanel(panelManager, depotManagerTitle, depotManagerContent) : null;
const linePanel = new LinePanel(panelManager, {
  title: selectedLineTitle,
  meta: selectedLineMeta,
  color: selectedLineColor,
  nameInput: lineNameInput,
  colorInput: lineColorInput,
  visibilitySelect: lineVisibilitySelect,
  localToggle: localServiceToggle,
  expressToggle: expressServiceToggle,
  pausedToggle: operationPausedToggle,
  fareInput: lineFareInput,
  autoFareButton: lineAutoFareButton,
  summary: lineManagerSummary,
  routeList: leftRouteList,
});
const trainPanel = trainManagerContent ? new TrainPanel(panelManager, trainManagerContent) : null;
const operationsPanel = statisticsContent ? new OperationsPanel(panelManager, statisticsContent) : null;
const dialogPanelManager = new PanelManager(uiListeners);
if (decisionDialog) dialogPanelManager.register({ id: "dialog:decision", element: decisionDialog });
if (mergeDialog) dialogPanelManager.register({ id: "dialog:connection", element: mergeDialog });
if (financeDialog) dialogPanelManager.register({ id: "dialog:finance", element: financeDialog });
const dialogManager = new DialogManager(dialogPanelManager);
const hudRenderer = new HudRenderer({
  city: cityHudReadout,
  cash: cashReadout,
  dailyNet: dailyNetReadout,
  satisfaction: satisfactionReadout,
  satisfactionIcon,
  demand: demandReadout,
  day: gameDayReadout,
  clock: gameClockReadout,
  mode: workspaceModeReadout,
  tool: modeLabel,
  routeCount,
  stationCount,
  depotCount,
  selectedRoute: selectedRouteName,
  totalCost,
  cost: costReadout,
  facility: facilityReadout,
  headway: headwayReadout,
  crowding: crowdingReadout,
  wait: waitReadout,
});
const networkState = new NetworkState();
const constructionState = new ConstructionState();
const operationsState = new OperationsState();
const diagramStateOwner = new MetroDiagramStateOwner();
/**
 * 노선도 화면 컨트롤러는 처음 열 때(또는 노선도 공유 데이터를 만들 때) 불러온다.
 * 배치·SVG 그리기 코드(schematicLayout·schematicRender)를 첫 청크에 넣지 않기 위해서다.
 * 한 번 만들면 캐시해 두고, 실패하면 토스트로 알린 뒤 다음에 다시 시도한다.
 */
const diagramDialogLoader = new LazyInstance<SchematicDialogController>(
  async () => {
    const { SchematicDialogController: Controller } = await import("./diagram/schematicDialogController.ts");
    // 세로 화면의 설정 시트: 손잡이를 끌어 높이를 바꾼다(최소는 손잡이+보기 모드 줄, 위로 노선도 160px는 남긴다).
    const diagramSheet = document.querySelector<HTMLElement>("#diagramScreen .game-diagram__side");
    const diagramSheetHandle = document.querySelector<HTMLElement>("#diagramSheetHandle");
    if (diagramSheet && diagramSheetHandle) attachBottomSheetResize(diagramSheet, diagramSheetHandle, { minHeight: 96, keepAbove: 160 });
    return new Controller(
      {
        screen: diagramScreen,
        body: document.body,
        closeButton: document.querySelector<HTMLButtonElement>("#closeDiagramButton"),
        routeFilter: document.querySelector<HTMLSelectElement>("#diagramRouteFilter"),
        backgroundSelect: document.querySelector<HTMLSelectElement>("#diagramBackgroundSelect"),
        labelsToggle: document.querySelector<HTMLInputElement>("#diagramLabelsToggle"),
        companyToggle: document.querySelector<HTMLInputElement>("#diagramCompanyToggle"),
        resetLayoutButton: document.querySelector<HTMLButtonElement>("#resetDiagramLayoutButton"),
        fitButton: document.querySelector<HTMLButtonElement>("#fitDiagramButton"),
        importShareButton: document.querySelector<HTMLButtonElement>("#importShareJsonButton"),
        importShareInput: document.querySelector<HTMLInputElement>("#importShareJsonInput"),
        companyName: byId("diagramCompanyName"),
        svg: document.querySelector<SVGSVGElement>("#metroDiagramSvg"),
        backgroundLayer: document.querySelector<SVGGElement>("#diagramBackgroundLayer"),
        routeLayer: document.querySelector<SVGGElement>("#diagramRouteLayer"),
        stationLayer: document.querySelector<SVGGElement>("#diagramStationLayer"),
        trainLayer: document.querySelector<SVGGElement>("#diagramTrainLayer"),
        labelLayer: document.querySelector<SVGGElement>("#diagramLabelLayer"),
        companyLayer: document.querySelector<SVGGElement>("#diagramCompanyLayer"),
        emptyState: byId("diagramEmptyState"),
        status: byId("diagramStatus"),
        routeLegend: byId("diagramRouteLegend"),
        title: byId("diagramTitle"),
        viewModeButtons: Array.from(document.querySelectorAll<HTMLButtonElement>("[data-diagram-mode]")),
        editButton: document.querySelector<HTMLButtonElement>("#diagramEditButton"),
        sheetEditButton: document.querySelector<HTMLButtonElement>("#diagramSheetEditButton"),
        editDoneButton: document.querySelector<HTMLButtonElement>("#diagramEditDoneButton"),
        undoButton: document.querySelector<HTMLButtonElement>("#diagramUndoButton"),
        redoButton: document.querySelector<HTMLButtonElement>("#diagramRedoButton"),
        stationCard: byId("diagramStationCard"),
        editPanel: byId("diagramEditPanel"),
        congestionPanel: byId("diagramCongestionPanel"),
        congestionRank: byId("diagramCongestionRank"),
        servicePanel: byId("diagramServicePanel"),
        modeLegend: byId("diagramModeLegend"),
        scaleNote: byId("diagramScaleNote"),
        settingsDetails: document.querySelector<HTMLDetailsElement>("#diagramSettingsDetails"),
        searchInput: document.querySelector<HTMLInputElement>("#diagramSearchInput"),
        zoomInButton: document.querySelector<HTMLButtonElement>("#diagramZoomInButton"),
        zoomOutButton: document.querySelector<HTMLButtonElement>("#diagramZoomOutButton"),
        zoomFitButton: document.querySelector<HTMLButtonElement>("#diagramZoomFitButton"),
        exportButton: document.querySelector<HTMLButtonElement>("#diagramExportButton"),
        exportElements: {
          sheet: byId("diagramExportSheet"),
          cancelButton: document.querySelector<HTMLButtonElement>("#diagramExportCancelButton"),
          titleInput: document.querySelector<HTMLInputElement>("#diagramExportTitle"),
          ratioButtons: Array.from(document.querySelectorAll<HTMLButtonElement>("[data-export-ratio]")),
          includeInputs: Array.from(document.querySelectorAll<HTMLInputElement>("[data-export-include]")),
          preview: byId("diagramExportPreview"),
          previewLabel: byId("diagramExportPreviewLabel"),
          sizeNote: byId("diagramExportSize"),
          saveButton: document.querySelector<HTMLButtonElement>("#diagramExportSaveButton"),
          shareButton: document.querySelector<HTMLButtonElement>("#diagramExportShareButton"),
        },
      },
      {
        state: diagramStateOwner,
        buildGraph: buildDiagramGraph,
        listRoutes: () => networkState.routes,
        routeStatus: (routeId) => (isRouteOperational(routeId) ? "operational" : "building"),
        networkInfo: () => ({
          title: getNetworkTitle(),
          cityName: cityConfigs[metaState.current.cityId].name,
          cityId: metaState.current.cityId,
          gameVersion,
          cityDataVersion,
        }),
        ownedRegionIds: () => currentOwnedRegionIds(),
        onOpen: syncWorkspaceClocks,
        requestStateSave,
        saveSlot: (label) => {
          void saveCurrentSlot(label);
        },
        notify: showToast,
        buildShareJson: async () => JSON.stringify(await buildShareBundle()),
        importShare: importShareBundle,
        createShareId: () => createId("share-diagram"),
        stationDemand: (stationIds) => {
          const wanted = new Set(stationIds);
          return demandState.stationDemandStates
            .filter((state) => wanted.has(state.stationId))
            .map((state) => ({
              stationId: state.stationId,
              realizedDemand: state.realizedDemand,
              previousRealizedDemand: state.previousRealizedDemand,
              potentialDemand: state.potentialDemand,
              trend: state.trend,
            }));
        },
        segmentCongestion: () => congestionRuntimeState.segmentCongestion,
        routeHeadway: (routeId) => calculateRouteOperation(routeId).headwayMin,
        trainPositions: () => collectDiagramTrains(),
        focusStation: (stationId, openInfo) => {
          focusStationOnMap(stationId, openInfo);
        },
        knownDiagramNodeIds: () => new Set(networkState.stations.map((station) => (
          station.transferGroupId ? `transfer:${station.transferGroupId}` : station.id
        ))),
      },
    );
  },
  (error) => {
    console.error("[diagram] 노선도 화면을 불러오지 못했습니다", error);
    showToast("노선도 화면을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  },
);

/** 노선도 화면 컨트롤러를 준비한다(첫 호출에만 모듈을 불러온다). 실패하면 null. */
async function ensureDiagramDialog(): Promise<SchematicDialogController | null> {
  return diagramDialogLoader.ensure();
}

/** 노선도 화면 열기는 한 번에 하나만 진행한다(빠르게 두 번 눌러도 한 번만 연다). */
const diagramOpenRequest = new SingleFlight<void>();
const analysisStateOwner = new AnalysisStateOwner<OperationAnalysisState>({ ...defaultAnalysisState, demandHistory: [], suggestions: [], decisions: {} });

const newsEventState = new NewsEventStateOwner(80);
const demandState = new DemandState();
const congestionRuntimeState = new CongestionRuntimeState();
const transitRouterCache = new TransitRouterCache();
const demandRuntimeCache = new DemandRuntimeCache();
const loanState = new LoanStateOwner();
const financeState = new FinanceState({ ...defaultEconomy }, { ...defaultStatisticsState, dailyRecords: [] });
const metaState = new ApplicationMetaState<GameMeta>(createDefaultMeta());
map.on("moveend zoomend", updateRegionLabels);
// 지도를 옮겨 새 시·도가 화면에 들어오면 그 조각만 받아 경계를 그린다(전국 데이터를 한꺼번에 들지 않는다).
map.on("moveend", () => {
  if (!hasActiveGameSession || !overlayState.administrative) return;
  void loadViewportRegionGeometry();
});
window.addEventListener("resize", () => {
  map.invalidateSize();
  scheduleRegionLabelRefresh(80);
});
let slotSummaries: SaveSlotSummary[] = [];
let hasActiveGameSession = false;
let slotLoadRequestId = 0;
let undoStack: SaveState[] = [];
let redoStack: SaveState[] = [];
let overpassAbort: AbortController | null = null;
let lastOverpassKey = "";
/** Overpass 응답 캐시: 메모리 LRU가 1차, sessionStorage는 쓸 수 있을 때만 쓰는 2차. */
const overpassCache = new OsmQueryCache();
let debounceTimer = 0;
let selectedTrainFleetId: string | null = null;
let selectedTrainSetNumber: number | null = null;
let selectedOperatingServiceId: string | null = null;
let editingOperatingServiceId: string | null = null;
let lineTab: LineTab = "overview";
let lineTabRouteId: string | null = null;
/** 편집기에서 고른 운행 경로(분기 방향 포함) */
let operatingServicePathOptionId = "";
let operatingServiceMapEditActive = false;
let operatingServiceMapEditInitialStops: string[] = [];
let selectedColor = routeColors[0];
let draftRouteName = "";
/** 새 노선을 그릴 때 고른 차종. 연장·분기는 대상 노선 차종을 따른다. */
let draftRouteTrainType: TrainType = DEFAULT_TRAIN_TYPE;
let eraserRadiusPx = 20;
let activeTool: ToolMode = "pan";
const routeStrokeHudTools = new Set<ToolMode>(["route", "extend", "reconnect", "branch", "merge"]);
let workspaceMode: WorkspaceMode = "management";
document.body.dataset.workspaceMode = workspaceMode;
let activePointerId: number | null = null;
let rawDrawPoints: L.Point[] = [];
let previewPolyline: L.Polyline | null = null;
let previewPolygon: L.Polygon | null = null;
let activeExtension: RouteExtension | null = null;
let activeRepair: RouteRepair | null = null;
let activeBranch: RouteBranchDraft | null = null;
let pendingBranchJunction: JunctionBlueprint | null = null;
let activePlanningContinuation: PlanningRouteContinuation | null = null;
let activeHandleMove: RouteHandleMove | null = null;
let handlePreviewCoordinates: Array<[number, number]> | null = null;
let deleteAnchor: RouteDeleteAnchor | null = null;
let plannedDeleteAnchor: PlannedRouteDeleteAnchor | null = null;
let activePlanningBranch: PlanningBranchDraft | null = null;
let pendingMerge: PendingMerge | null = null;
let activeConnectionSource: PlannedRouteMergeEndpoint | RouteMergeEndpoint | null = null;
const routePlanningController = new RoutePlanningController<ToolMode>();
const routePlanningToolChangeController = new RoutePlanningToolChangeController(routePlanningController, {
  saveDraft: (session) => {
    const plan = getActivePlan(true);
    if (plan) {
      updatePlan(plan.id, (item) => ({
        ...item,
        routePlanningDrafts: [...(item.routePlanningDrafts ?? []).filter((draft) => draft.id !== session.id), structuredClone(session)],
      }));
      requestStateSave();
    }
  },
  closeDialog: closeDecisionDialog,
  changeTool: setTool,
  notifyDraftSaved: () => showToast("진행 중인 설계를 임시 저장했습니다."),
});
let selectedRouteId: string | null = null;
let planningMode = false;
let activePlanId: string | null = null;
const planUi = new PlanDialogState();
const collapsedPlanGroupIds = new Set<string>();
const planConversionsInFlight = new Set<string>();
const depotExpansionsInFlight = new Set<string>();
const regionPurchasesInFlight = new Set<string>();
let selectedRegionPurchaseId: string | null = null;
let replacingPlannedRouteId: string | null = null;
let selectedPlannedStationIds: string[] = [];
let selectedManualTransferEndpoints: ManualTransferEndpoint[] = [];
let pendingDecision: (() => void) | null = null;
let connectionDialogMode: "merge" | null = null;
let selectedConnectionChoice: ConnectionChoiceId = "merge";
const connectionSubmissionGuard = new ConnectionSubmissionGuard();
const constructionSubmissionGuard = new SubmissionGuard();
let constructionDraft: ConstructionDraft | null = null;
let demolitionReview: DemolitionReview | null = null;
let knownObstacles: Obstacle[] = [];
let selectedTransferStationIds: string[] = [];
let selectedDepotId: string | null = null;
let selectedDepotManagerId: string | null = null;
let selectedPlannedStationManager: { planId: string; stationId: string } | null = null;

let selectedStationManagerId: string | null = null;
let selectedOperationRouteId = "";
/**
 * 열차 편성·운행 계통·차량기지 패널의 그리기와 조작. 게임 상태는 접근자로 넘기고,
 * 저장·지도·HUD 갱신은 아래 콜백이 맡는다(자세한 규칙은 src/ui/fleetOperationsController.ts).
 */
const fleetOperations = new FleetOperationsController<SaveState>({
  state: {
    getOperations: () => operationsState,
    getNetwork: () => networkState,
    getEconomy: () => financeState.economy,
    setEconomy: (economy) => { financeState.economy = economy; },
    getGameMode: () => metaState.current.mode,
    getSlotId: () => metaState.current.slotId,
    getCityId: () => metaState.current.cityId,
    getCostMultiplier: () => cityConfigs[metaState.current.cityId].constructionMultiplier * difficultyConfigs[metaState.current.difficulty].costMultiplier,
    getSubsidyRate: () => constructionSubsidyRate(),
    hasActiveSession: () => hasActiveGameSession,
    isDepotOperational: (depotId) => isDepotOperational(depotId, constructionState.projects),
    getDepotExpansionsInFlight: () => depotExpansionsInFlight,
  },
  selection: {
    getServiceId: () => selectedOperatingServiceId,
    getFleetId: () => selectedTrainFleetId,
    getSetNumber: () => selectedTrainSetNumber,
    getOperationRouteId: () => selectedOperationRouteId,
    getDepotId: () => selectedDepotManagerId,
    setDepotId: (depotId) => { selectedDepotManagerId = depotId; },
    getEditingServiceId: () => editingOperatingServiceId,
    setEditingServiceId: (serviceId) => { editingOperatingServiceId = serviceId; },
    setServiceId: (serviceId) => { selectedOperatingServiceId = serviceId; },
    clearFleetSelection: () => { selectedTrainFleetId = null; selectedTrainSetNumber = null; },
    getSelectedRouteId: () => selectedRouteId,
  },
  rules: {
    getRouteTrainType: (route) => routeTrainType(route),
    getServiceOperation: (service, fleetSource) => getOperatingServiceOperation(service, fleetSource),
    getRouteBasis: (routeId) => {
      const operation = calculateRouteOperation(routeId);
      return {
        sets: getFleetsServingRoute(routeId).reduce((sum, fleet) => sum + fleet.sets, 0),
        crowding: operation.crowding,
        waitMin: operation.waitMin,
      };
    },
    calculatePeakForecast: (fleetSource) => calculateDemandResponsiveForecast(fleetSource, undefined, peakForecastHour),
    getForecastVersion: () => trainAllocationForecastVersion(),
    getExpressConfig: (routeId) => getExpressConfig(routeId),
    getPathOption: () => currentOperatingServicePathOption(),
    getStationBoardings: (stationId) => stationDailyBoardings(stationId),
  },
  ui: {
    getTrainPanel: () => trainPanel,
    getDepotPanel: () => depotPanel,
    getTrainPanelContent: () => trainManagerContent,
    getFacilityReadout: () => facilityReadout,
    getCarCountInput: () => carCountInput,
    getSetCountInput: () => setCountInput,
    getServiceEditor: () => operatingServiceEditor,
    getServiceStopList: () => operatingServiceStopList,
    getServiceNameInput: () => operatingServiceNameInput,
    isStopMapEditActive: () => operatingServiceMapEditActive,
    renderStopMapOverlay: (service, changedStationId) => renderOperatingServiceMapOverlay(service, changedStationId),
    renderStopMapEditChrome: (stopIds) => updateOperatingServiceMapEditChrome(stopIds),
    afterServiceSaved: (service) => {
      renderOperatingServiceList(service.ownerRouteId);
      openOperatingServiceEditor(service.id);
      renderOperatingServiceMapOverlay(service);
      operatingServiceNameInput?.blur();
    },
    setTool: (tool) => setTool(tool),
    getActiveTool: () => activeTool,
    updateExpressButton: () => updateExpressButton(),
  },
  runtime: {
    requestStateSave: (kind) => requestStateSave(kind),
    requestUpdate: (reason, selectedId) => requestUpdate(reason, selectedId),
    requestUpdateDomains: (domains, selectedId) => requestUpdateDomains(domains, selectedId),
    showToast: (message) => showToast(message),
    showError: (message) => showError(message),
    playFeedback: (kind) => playFeedback(kind),
    openDecisionDialog: (message, warning, confirmLabel, action, intent, title) => openDecisionDialog(message, warning, confirmLabel, action, intent, title),
    demolishDepots: (depotIds) => demolishDepots(depotIds),
    pushHistory: () => pushHistory(),
    recordUndoSnapshot: (snapshot) => { undoStack = [...undoStack, snapshot].slice(-maxHistory); },
    clearRedo: () => { redoStack = []; },
    captureSnapshot: () => cloneState(),
    flushStateSave: () => flushStateSave(),
    createId: (prefix) => createId(prefix),
  },
});
let simSpeed = 0;
let activeStatisticsTab: "overview" | "routes" | "stations" | "city" = "overview";
let selectedStatisticsRouteId = "";
let selectedStatisticsStationId = "";
let autoSaveTimer = 0;
let settings: GameSettings = loadSettings();
applyDocumentTheme();
const soundFeedback = new SoundFeedback({
  enabled: () => settings.soundEnabled,
  visible: () => !document.hidden,
});
bindUiSoundFeedback(document, soundFeedback);
let toastTimer = 0;
let trainInteractionLockedUntil = 0;
let loadingComplete = false;
let retryAction: (() => void) | null = null;
let tileErrorReported = false;
const simulationRuntimeState = new SimulationRuntimeState(360);
type TrainHitTarget = {
  key: string;
  routeId: string;
  fleetId: string;
  setNumber: number;
  label: string;
  position: [number, number];
  /** 열차 정보 inspector용: 운행 계통, 상태, 진행 방향(경로 끝 쪽이면 true), 경로상 위치(0~1), 경로, 정차역 */
  serviceId?: string;
  state?: TrainRenderEntity["state"];
  forward?: boolean;
  travelProgress?: number;
  path?: Array<[number, number]>;
  stopStationIds?: string[];
};
type MapSelectionData =
  | { kind: "train"; target: TrainHitTarget }
  | { kind: "station"; stationId: string }
  | { kind: "depot"; depotId: string }
  | { kind: "route"; routeId: string }
  | { kind: "construction"; projectId: string }
  | { kind: "blueprint"; planId: string; assetId: string; assetKind: "route" | "station" | "depot" };
const trainHitTargets = new Map<string, TrainHitTarget>();
const mapSelectionGestureController = new MapSelectionGestureController();

const simulationCoordinator = new SimulationCoordinator({
  getTime: () => simulationRuntimeState.minutes,
  setTime: (value) => {
    const elapsedMinutes = Math.max(0, value - simulationRuntimeState.minutes);
    simulationRuntimeState.setMinutes(value);
    metaState.patch({
      playTimeSeconds: (metaState.current.playTimeSeconds ?? 0) + elapsedMinutes / Math.max(1, simSpeed),
    });
  },
  advanceTrains: () => operationsState.fleets.map((fleet) => fleet.id),
  getDay: (value) => Math.floor(value / 1440),
});

/**
 * 하루 정산마다 세이브 전체를 즉시 저장하면(복제·직렬화·저장소 쓰기) 하루가 넘어갈 때 화면이 잠깐 멈춘다.
 * 빠른 배속에서는 하루가 2초라 자주 보이므로, 정산 저장은 실제 시간 20초에 한 번만 즉시 저장하고
 * 그 사이 날들은 다음 저장(자동 저장·일시정지·앱 전환 때 포함)에 함께 담긴다.
 */
const settlementSaveIntervalMs = 20_000;

/** 브라우저가 한가할 때 실행(없으면 다음 작업으로) */
function scheduleIdle(task: () => void) {
  const idle = (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
  if (idle) idle(task, { timeout: 1000 });
  else window.setTimeout(task, 0);
}
let lastSettlementSaveAt = 0;
function throttleSettlementSave<T extends object>(result: T): T {
  if (!(result as { requiresImmediateSave?: boolean }).requiresImmediateSave) return result;
  const now = performance.now();
  if (now - lastSettlementSaveAt >= settlementSaveIntervalMs) {
    lastSettlementSaveAt = now;
    return result;
  }
  return { ...result, requiresImmediateSave: false };
}

const simulationApplication = new SimulationApplicationOrchestrator({
  settleDay: () => settleSimulationDay(),
  requestRenderDomains: (domains) => requestUpdateDomains(domains),
  pauseSimulation: () => gameLoopController.pause(),
  reportRuntimeError: (error) => console.error("Game loop failed", error),
  showRuntimeError: () => showError("게임 시간 진행 중 오류가 발생해 시뮬레이션을 일시정지했습니다."),
  dispatchSettlement: (result) => void runtimeResultDispatcher.dispatch([throttleSettlementSave(result)]),
  reportSettlementFailure: (error) => {
    console.error("Daily settlement failed", error);
    showError("일일 결산을 적용하지 못해 이전 경제 상태로 복구했습니다.");
  },
});

const gameLoopController = new GameLoopController({
  advanceSimulationTick: (deltaMinutes) => simulationCoordinator.advance(deltaMinutes),
  onGameDayChanged: (result) => simulationApplication.handleGameDayChanged(result),
  requestRenderDomains: (request) => simulationApplication.handleRenderRequest(request),
  onRuntimeError: (error) => simulationApplication.handleRuntimeError(error),
  renderIntervalMs: settings.performanceMode === "battery" ? 66 : 16,
});

const constructionCoordinator = new ConstructionCoordinator<ConstructionProject>();
const eventRuntimeAdapter = new EventRuntimeAdapter<NewsEvent, NewsEvent[], NewsEvent>();
const networkInvalidation = new NetworkInvalidation();
const simulationRuntimeEffects = new SimulationRuntimeEffects(
  () => networkInvalidation.evaluate(["segment-add"]),
  transitRouterCache,
);
const runtimeResultDispatcher = new RuntimeResultDispatcher<NewsEvent>({
  requestUpdates: (domains) => requestUpdateDomains(domains),
  requestSave: (mode) => requestStateSave(mode === "immediate" ? "immediate" : "normal"),
  appendNews: (events) => newsEventState.appendMany(events),
  invalidateNetwork: () => simulationRuntimeEffects.invalidateStructuralNetwork(),
  reportError: (error) => console.error("Runtime result dispatch failed", error),
});
const eventCoordinator = new EventCoordinator<NewsEvent>({
  create: (day) => createNewsEvent(day),
  affectsDemand: (event) => event.demandMultiplier !== 1,
  affectsFinance: (event) => event.operatingCostMultiplier !== 1,
  minimumGapDays: 4,
  maximumActive: 3,
  maximumHistory: 80,
});
const saveFacade = new SaveFacade<SaveState>({
  capture: () => measureTask("save-serialization", cloneState),
  currentSlotId: () => metaState.current.slotId,
  service: getSaveSlotService,
  prepareForScheduledSave: synchronizeGraphReferences,
  delayMs: 240,
  onError: (error) => console.warn("[save] 상태 저장 실패", error),
});
const bootstrapController = new BootstrapController({
  createShell: () => initializeGameShell({
    applySettingsToUi,
    renderCityOptions: () => titleMenu.renderCityOptions(),
    listSaveSlots,
    setSlotSummaries: (slots) => { slotSummaries = slots; },
    loadSavedState,
    getCityId: () => metaState.current.cityId,
    applyCityMapConstraints,
    updateEconomyHud,
    renderStartScreen: () => titleMenu.render(),
    showStartScreen: (visible) => {
      if (visible && startScreen) startScreen.hidden = false;
    },
    hasNetworkRoutes: () => networkState.routes.length > 0,
    activateSession: () => { hasActiveGameSession = true; },
    resetMeta: () => metaState.reset(createDefaultMeta()),
    saveCurrentSlot,
    startAutoSave,
    updateCacheReadout,
  }),
  initializeStorage: () => { getSaveSlotService(); },
  loadSettings: () => undefined,
  loadState: () => undefined,
  initializeMap: () => {
    railLayer.addTo(map);
  },
  initializeUi: () => undefined,
  initializeScheduler: () => undefined,
  initializeLoop: () => {
    gameLoopController.setSpeed(simSpeed);
  },
  initialReconcile: () => {
    renderAll();
    updateLod();
    updateDynamicLayers();
  },
  connectAutosave: () => undefined,
  startLoop: () => {
    gameLoopController.start();
  },
});

const mapContainer = map.getContainer();
const toolTouches = new Set<number>();
let pendingToolTouch: PointerEvent | null = null;
let navigatingWithTouches = false;
const mapInputListeners = new ListenerRegistry();
mapInputListeners.add("map:pointerdown", mapContainer, "pointerdown", onPointerDown, { passive: false });
mapInputListeners.add("map:pointermove", mapContainer, "pointermove", onPointerMove, { passive: false });
mapInputListeners.add("map:pointerup", mapContainer, "pointerup", onPointerUp, { passive: false });
mapInputListeners.add("map:pointercancel", mapContainer, "pointercancel", onPointerCancel, { passive: false });
mapInputListeners.add("window:pointermove-fallback", window, "pointermove", onWindowPointerMove, { passive: false, capture: true });
mapInputListeners.add("window:pointerup-fallback", window, "pointerup", onWindowPointerUp, { passive: false, capture: true });
mapInputListeners.add("window:pointercancel-fallback", window, "pointercancel", onWindowPointerCancel, { passive: false, capture: true });

registerMapLifecycle(map, baseLayer, {
  // 지도가 이미 준비된 상태면 Leaflet의 whenReady는 모듈 평가 중에 동기로 이 콜백을 부른다.
  // 그러면 뒤에서 선언되는 titleMenu 같은 const를 시작 단계가 읽어 TDZ 오류가 난다: 평가가 끝난 뒤로 미룬다.
  onReady: () => {
    queueMicrotask(() => {
      void bootstrapController.initialize().then(() => {
        updateLoadingProgress(52, "기본 지도를 불러오고 있습니다");
      }).catch((error) => {
        console.error("Bootstrap failed", error);
        showError("게임을 초기화하지 못했습니다.");
      });
    });
  },
  onBaseLayerLoad: () => finishLoading(),
  onBaseLayerError: () => {
    if (tileErrorReported) return;
    tileErrorReported = true;
    showToast("일부 지도 타일을 불러오지 못했습니다. 캐시 지도를 사용합니다.");
    window.setTimeout(() => {
      tileErrorReported = false;
    }, 12000);
  },
  onViewportChange: (event) => {
    if (event.type === "zoomend") requestUpdate("viewport", selectedRouteId ?? undefined);
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      updateDynamicLayers();
    }, 220);
  },
  onDragEnd: () => recordTutorialSignal("mapMoved"),
  onZoomEnd: () => recordTutorialSignal("mapZoomed"),
  onLoadingTimeout: () => finishLoading(),
});

routeTool?.addEventListener("click", () => setTool(activeTool === "route" ? "pan" : "route"));
modifyToolsButton?.addEventListener("click", () => {
  if (!modifyToolsCard) return;
  modifyToolsCard.hidden = !modifyToolsCard.hidden;
  modifyToolsButton.setAttribute("aria-expanded", String(!modifyToolsCard.hidden));
});
// 모드 선택 펼치기·접기: 레일 높이를 부드럽게 바꾼다. 펼친 목록은 현재 모드가 맨 위(현재 모드 칸 자리)에 온다(hud.css).
function setRailModesOpen(open: boolean) {
  animateHeightChange(workspaceModeBar, () => {
    railModeNowButton?.setAttribute("aria-expanded", String(open));
    workspaceModeBar?.classList.toggle("game-mode-rail--modes-open", open);
    layoutRailTools();
  });
}
railModeNowButton?.addEventListener("click", () => setRailModesOpen(railModeNowButton.getAttribute("aria-expanded") !== "true"));
// 펼친 모드 목록은 바깥을 누르거나 Esc를 누르면 접는다(누른 곳의 동작은 그대로 진행).
const railModesList = workspaceModeBar?.querySelector<HTMLElement>(".dg-rail__modes");
document.addEventListener("pointerdown", (event) => {
  if (railModeNowButton?.getAttribute("aria-expanded") !== "true") return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (railModesList?.contains(target) || railModeNowButton.contains(target)) return;
  setRailModesOpen(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || railModeNowButton?.getAttribute("aria-expanded") !== "true") return;
  setRailModesOpen(false);
  railModeNowButton.focus();
});
// 이름 칸에서 엔터를 누르면 옆의 저장 버튼을 누른 것과 같게 한다(바로 반영되는 칸은 입력만 마친다).
// 한글 조합 중 엔터는 조합을 끝내는 키이므로, 조합이 끝난 뒤(compositionend) 저장한다.
const enterSaveTargets: Record<string, string | null | (() => void)> = {
  lineNameInput: () => saveLineManager(true),
  stationManagerName: null,
  planNameInput: null,
  networkTitleInput: "#saveNetworkTitleButton",
  draftRouteNameInput: null,
};
function submitNameInput(input: HTMLInputElement) {
  const selector = enterSaveTargets[input.id];
  if (selector === undefined || input.readOnly || input.disabled) return;
  if (selector === null) {
    input.blur();
    playFeedback("confirm");
    return;
  }
  if (typeof selector === "function") {
    selector();
    input.blur();
    return;
  }
  const button = (input.closest(".dg-panel, .dg-dialog, section") ?? document).querySelector<HTMLButtonElement>(selector)
    ?? document.querySelector<HTMLButtonElement>(selector);
  if (button && !button.disabled && !button.hidden) {
    button.click();
    input.blur();
  }
}
document.addEventListener("keydown", (event) => {
  const input = event.target;
  if (event.key !== "Enter" || !(input instanceof HTMLInputElement) || !(input.id in enterSaveTargets)) return;
  event.preventDefault();
  if (event.isComposing) {
    const afterComposition = () => setTimeout(() => submitNameInput(input), 0);
    input.addEventListener("compositionend", afterComposition, { once: true });
    // 조합 종료가 오지 않으면 다음 입력의 조합 종료에 저장되지 않게 대기를 거둔다.
    setTimeout(() => input.removeEventListener("compositionend", afterComposition), 1000);
    return;
  }
  submitNameInput(input);
});
compactRailQuery.addEventListener("change", () => syncRail());
// 작도 시작(첫 터치)·끝을 레일 밀도에 바로 반영한다. 작도 처리기가 상태를 바꾼 뒤 확인한다.
for (const type of ["pointerdown", "pointerup", "pointercancel"] as const) {
  document.addEventListener(type, () => requestAnimationFrame(syncRailDensity), { capture: true, passive: true });
}
// compact 화면에서 검토 중에는 노선 설정을 머리글만 남기고, 필요할 때 펼친다.
const routeSettingsExpandButton = document.querySelector<HTMLButtonElement>("#routeSettingsExpandButton");
routeSettingsExpandButton?.addEventListener("click", () => {
  animateHeightChange(routeSettingsCard, () => {
    const expanded = routeSettingsCard?.classList.toggle("is-expanded") ?? false;
    routeSettingsExpandButton.setAttribute("aria-expanded", String(expanded));
  });
});
window.addEventListener("resize", () => layoutRailTools());
document.addEventListener("pointerdown", (event) => {
  if (!modifyToolsCard || modifyToolsCard.hidden) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (modifyToolsCard.contains(target) || modifyToolsButton?.contains(target)) return;
  modifyToolsCard.hidden = true;
  modifyToolsButton?.setAttribute("aria-expanded", "false");
  // 창을 닫으면 켜져 있던 더보기 도구가 더보기 자리로 돌아간다(닫히는 모션이 끝난 뒤).
  layoutRailTools();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !modifyToolsCard || modifyToolsCard.hidden) return;
  modifyToolsCard.hidden = true;
  modifyToolsButton?.setAttribute("aria-expanded", "false");
  modifyToolsButton?.focus();
});
workspaceModeTabs.forEach((tab) => tab.addEventListener("click", () => {
  const mode = tab.dataset.workspaceMode as WorkspaceMode;
  // 이미 선택된 모드를 누르면 목록만 접는다(도구·작도를 초기화하지 않는다).
  if (mode === workspaceMode) {
    setRailModesOpen(false);
    return;
  }
  animateHeightChange(workspaceModeBar, () => setWorkspaceMode(mode));
}));
selectTool?.addEventListener("click", () => {
  // 노선 목록이 열려 있으면 닫고 탐색으로 돌아온다.
  if (leftRouteWindow && !leftRouteWindow.hidden) closeLeftRouteWindow();
  setTool("pan");
});
manageLineTool?.addEventListener("click", () => {
  toggleLeftRouteWindow();
});
// 노선 목록은 닫기 버튼·다른 패널 열기·노선 선택 등 여러 경로로 닫히므로 패널의 hidden 상태를 그대로 버튼에 반영한다.
if (manageLineTool && leftRouteWindow) {
  // 노선 목록이 열려 있는 동안에는 노선 목록만 눌린 상태로 보이고, 탐색은 눌림 표시를 내려놓는다.
  const syncManageLineTool = () => {
    manageLineTool.setAttribute("aria-pressed", String(!leftRouteWindow.hidden));
    const exploring = activeTool === "pan" && leftRouteWindow.hidden;
    selectTool?.setAttribute("aria-pressed", String(exploring));
    selectTool?.classList.toggle("active", exploring);
  };
  // 닫힐 때 이탈 모션(.is-leaving) 동안에도 hidden은 이미 true이므로 class 변화에도 바로 맞춘다.
  new MutationObserver(syncManageLineTool).observe(leftRouteWindow, { attributes: true, attributeFilter: ["hidden", "class"] });
  syncManageLineTool();
}
closeLeftRouteWindowButton?.addEventListener("click", closeLeftRouteWindow);
leftRouteNewButton?.addEventListener("click", () => {
  closeLeftRouteWindow();
  setWorkspaceMode("planning");
  setTool("route");
  showToast("새 노선 건설 도구가 선택되었습니다. 지도를 터치하여 역을 연결하세요.");
});
manageOperationsTool?.addEventListener("click", () => {
  openStatisticsScreen();
});
manageMapTool?.addEventListener("click", openDiagramScreen);
extendTool?.addEventListener("click", () => setTool(activeTool === "extend" ? "pan" : "extend"));
editTool?.addEventListener("click", () => setTool(activeTool === "edit" ? "pan" : "edit"));
eraserTool?.addEventListener("click", () => setTool(activeTool === "eraser" ? "pan" : "eraser"));
eraserSizeRange?.addEventListener("input", () => {
  eraserRadiusPx = Math.max(12, Math.min(48, Number(eraserSizeRange.value) || 20));
  setText(eraserSizeValue, String(eraserRadiusPx));
});
reconnectTool?.addEventListener("click", () => setTool(activeTool === "reconnect" ? "pan" : "reconnect"));
branchTool?.addEventListener("click", () => setTool(activeTool === "branch" ? "pan" : "branch"));
mergeTool?.addEventListener("click", () => setTool(activeTool === "merge" ? "pan" : "merge"));
stationTool?.addEventListener("click", () => setTool(activeTool === "station" ? "pan" : "station"));
transferTool?.addEventListener("click", () => setTool(activeTool === "transfer" ? "pan" : "transfer"));
depotTool?.addEventListener("click", () => setTool(activeTool === "depot" ? "pan" : "depot"));
planningModeButton?.addEventListener("click", openPlanningDialog);
planManagerButton?.addEventListener("click", openPlanningDialog);
planOverviewButton?.addEventListener("click", openPlanningDialog);
constructionManagerButton?.addEventListener("click", openConstructionManager);
constructionOverviewButton?.addEventListener("click", openConstructionManager);
closeConstructionManagerButton?.addEventListener("click", closeConstructionManager);
if (constructionManagerDialog) bindBackdropDismiss(constructionManagerDialog, closeConstructionManager);
constructionProjectList?.addEventListener("click", handleConstructionManagerClick);
closePlanningButton?.addEventListener("click", closePlanningDialog);
if (planningDialog) bindBackdropDismiss(planningDialog, closePlanningDialog);
planBackButton?.addEventListener("click", () => {
  planUi.view = "list";
  setPlanPopover(null);
  renderPlanningDialog();
});
newPlanButton?.addEventListener("click", () => createNewPlan());
newPlanGroupButton?.addEventListener("click", () => {
  openNewPlanGroupEditor();
});
duplicatePlanButton?.addEventListener("click", () => {
  setPlanPopover(null);
  duplicateActivePlan();
});
deletePlanButton?.addEventListener("click", () => {
  setPlanPopover(null);
  deleteActivePlan();
});
for (const control of [planNameInput, planStatusSelect, planPrioritySelect, planNotesInput]) control?.addEventListener("change", applyActivePlanMetadata);
planDetail?.addEventListener("click", handlePlanDetailClick);
planMoveMenu?.addEventListener("click", handlePlanMoveClick);
// 캡처 단계에서 누른 곳을 기록해 둔다: 누름 처리기가 줄을 다시 그려 떼어 내기 전의 위치로 팝오버 안쪽인지 가른다.
planningDialog?.addEventListener("click", (event) => {
  planUi.noteClickOrigin(Boolean((event.target as HTMLElement).closest("#planMoreMenu, #planMoveMenu, [data-plan-popover]")));
}, true);
planningDialog?.addEventListener("click", () => {
  if (planUi.closesOnOutsideClick()) setPlanPopover(null);
});
planningDialog?.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !planUi.popover) return;
  event.stopPropagation();
  setPlanPopover(null);
});
closePlanConversionButton?.addEventListener("click", closePlanConversionDialog);
cancelPlanConversionButton?.addEventListener("click", closePlanConversionDialog);
if (planConversionDialog) bindBackdropDismiss(planConversionDialog, closePlanConversionDialog);
planConversionItems?.addEventListener("change", handlePlanConversionSelectionChange);
selectAllPlanConversionButton?.addEventListener("click", () => setAllPlanConversionSelection(true));
clearPlanConversionButton?.addEventListener("click", () => setAllPlanConversionSelection(false));
fundPlanWithLoanButton?.addEventListener("click", fundPlanWithLoan);
confirmPlanConversionButton?.addEventListener("click", confirmPlanConversion);
undoButton?.addEventListener("click", undo);
redoButton?.addEventListener("click", redo);
document.getElementById("closeTrainInfoButton")?.addEventListener("click", () => closeTrainInfo());
closeConstructionPreviewButton?.addEventListener("click", cancelActiveReview);
// 건설 검토 창 최소화: 머리글과 확정 줄(취소·비용·확정)만 남긴다. 한 번 접으면 다음 검토도 접힌 채로 연다.
let constructionPreviewMinimized = false;
function syncConstructionPreviewMinimized() {
  constructionPreviewPanel?.classList.toggle("game-review--minimized", constructionPreviewMinimized);
  minimizeConstructionPreviewButton?.setAttribute("aria-expanded", String(!constructionPreviewMinimized));
  minimizeConstructionPreviewButton?.setAttribute("aria-label", constructionPreviewMinimized ? "검토 창 펼치기" : "검토 창 접기");
}
minimizeConstructionPreviewButton?.addEventListener("click", () => {
  constructionPreviewMinimized = !constructionPreviewMinimized;
  animateHeightChange(constructionPreviewPanel, syncConstructionPreviewMinimized);
  playFeedback("select");
});
// 접은 상태에서도 확인할 경고가 있다는 것을 머리글에 개수로 보인다(비용이 드는 확정 전 영향 표시).
function syncConstructionPreviewAlert() {
  if (!constructionWarnings || !constructionPreviewAlert) return;
  const errors = constructionWarnings.querySelectorAll(".dg-notice--danger").length;
  const cautions = constructionWarnings.querySelectorAll(".dg-notice:not(.dg-notice--danger):not(.dg-notice--ok):not(.dg-notice--info)").length;
  constructionPreviewAlert.hidden = errors + cautions === 0;
  constructionPreviewAlert.classList.toggle("dg-tag--error", errors > 0);
  constructionPreviewAlert.textContent = errors > 0 ? `✕ 확인 ${errors}${cautions > 0 ? ` · △ ${cautions}` : ""}` : `△ 주의 ${cautions}`;
}
if (constructionWarnings) new MutationObserver(syncConstructionPreviewAlert).observe(constructionWarnings, { childList: true });
// 철거 검토가 닫히거나(확정·취소·도구 전환) 다른 검토로 바뀌면 드래그 범위 표시도 지운다.
if (constructionPreviewPanel) {
  new MutationObserver(() => {
    if (!constructionPreviewPanel.hidden && constructionPreviewPanel.dataset.reviewTool === "eraser") return;
    clearDemolitionRange();
  }).observe(constructionPreviewPanel, { attributes: true, attributeFilter: ["hidden", "class", "data-review-tool"] });
}
syncConstructionPreviewMinimized();
cancelConstructionButton?.addEventListener("click", cancelActiveReview);
confirmConstructionButton?.addEventListener("click", () => void confirmActiveReview());
headerConfirmConstructionButton?.addEventListener("click", () => void confirmActiveReview());
manageLineButton?.addEventListener("click", openLineManager);
selectedLineColor?.addEventListener("click", openLineManager);
lineAutoFareButton?.addEventListener("click", () => {
  financeState.economy = { ...financeState.economy, autoFare: !financeState.economy.autoFare };
  if (financeState.economy.autoFare) financeState.economy.fare = calculateAutoFare();
  if (lineFareInput) lineFareInput.value = String(financeState.economy.fare);
  if (lineAutoFareButton) {
    lineAutoFareButton.classList.toggle("active", financeState.economy.autoFare);
    lineAutoFareButton.textContent = financeState.economy.autoFare ? "자동 요금 적용 중" : "수동 요금";
  }
  requestStateSave();
  updateEconomyHud();
});
closeLineButton?.addEventListener("click", () => selectRoute(null));
closeRouteChoiceButton?.addEventListener("click", closeRouteChoice);
if (routeChoiceDialog) bindBackdropDismiss(routeChoiceDialog, closeRouteChoice);
closeLineManagerButton?.addEventListener("click", () => {
  closeLineManager();
  selectRoute(null);
});
cancelLineManagerButton?.addEventListener("click", () => {
  closeLineManager();
  selectRoute(null);
});
openTrainManagerFromLineCardButton?.addEventListener("click", () => {
  if (!selectedOperatingServiceId || !operationsState.services.some((service) => service.id === selectedOperatingServiceId)) {
    showToast("먼저 관리할 운행 계통을 선택하세요.");
    return;
  }
  fleetOperations.openTrainManagerForService(selectedOperatingServiceId);
});
lineTabButtons.forEach((button) => {
  button.addEventListener("click", () => setLineTab(button.dataset.lineTab as LineTab));
  button.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = lineTabButtons[(lineTabButtons.indexOf(button) + step + lineTabButtons.length) % lineTabButtons.length];
    setLineTab(next.dataset.lineTab as LineTab);
    next.focus();
  });
});
addOperatingServiceButton?.addEventListener("click", () => openOperatingServiceEditor());
cancelOperatingServiceButton?.addEventListener("click", closeOperatingServiceEditor);
closeServiceEditorButton?.addEventListener("click", () => {
  closeLineManager();
  selectRoute(null);
});
operatingServiceMoreButton?.addEventListener("click", () => setOperatingServiceMoreOpen(operatingServiceMore?.hidden ?? false));
operatingServiceNameInput?.addEventListener("input", () => setText(operatingServiceEditorTitle, operatingServiceNameInput.value.trim() || "계통 이름"));
operatingServicePathChoices?.addEventListener("click", (event) => {
  const choice = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-path-option]");
  if (!choice || choice.disabled || choice.dataset.pathOption === operatingServicePathOptionId) return;
  operatingServicePathOptionId = choice.dataset.pathOption ?? "";
  syncOperatingServicePathChoices();
  fleetOperations.renderStopChoices();
  playFeedback("select");
});
editOperatingServiceStopsOnMapButton?.addEventListener("click", beginOperatingServiceMapEdit);
cancelOperatingServiceMapEditButton?.addEventListener("click", cancelOperatingServiceMapEdit);
applyOperatingServiceMapEditButton?.addEventListener("click", applyOperatingServiceMapEdit);
operatingServiceEditor?.addEventListener("submit", (event) => {
  event.preventDefault();
  fleetOperations.saveServiceDraft({ allocate: editingOperatingServiceId === null });
});
operatingServiceList?.addEventListener("click", handleOperatingServiceListClick);
// 정차역 목록·정차 프리셋 버튼은 편성/운행 컨트롤러가 한 번만 연결한다.
fleetOperations.install();
deleteOperatingServiceButton?.addEventListener("click", deleteSelectedOperatingService);
closeTrainManagerButton?.addEventListener("click", closeTrainManagerModal);
if (trainManagerDialog) bindBackdropDismiss(trainManagerDialog, closeTrainManagerModal);
saveLineManagerButton?.addEventListener("click", () => saveLineManager());
deleteLineManagerButton?.addEventListener("click", requestWholeLineDemolition);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && operatingServiceMapEditActive) {
    event.preventDefault();
    cancelOperatingServiceMapEdit();
    return;
  }
  if (event.key === "Escape" && mergeDialog && !mergeDialog.hidden) closeMergeDialog();
  if (event.key === "Escape" && decisionDialog && !decisionDialog.hidden) closeDecisionDialog();
});
operationRouteSelect?.addEventListener("change", () => {
  selectedOperationRouteId = operationRouteSelect.value;
  updateExpressButton();
  requestUpdate("selection", selectedOperationRouteId);
});
cashPill?.addEventListener("click", () => financeDialogController.open());
closeFinanceButton?.addEventListener("click", () => financeDialogController.close());
if (financeDialog) bindBackdropDismiss(financeDialog, () => financeDialogController.close());
closeRegionPurchaseButton?.addEventListener("click", () => closeRegionPurchaseSheet());
cancelRegionPurchaseButton?.addEventListener("click", () => closeRegionPurchaseSheet());
confirmRegionPurchaseButton?.addEventListener("click", () => { void confirmRegionPurchase(); });
if (regionPurchaseDialog) bindBackdropDismiss(regionPurchaseDialog, () => closeRegionPurchaseSheet());
satisfactionPill?.addEventListener("click", openSatisfactionDialog);
closeSatisfactionButton?.addEventListener("click", closeSatisfactionDialog);
if (satisfactionDialog) bindBackdropDismiss(satisfactionDialog, closeSatisfactionDialog);
menuButton?.addEventListener("click", openInGameMenu);
closeInGameMenuButton?.addEventListener("click", closeInGameMenu);
if (inGameMenuDialog) bindBackdropDismiss(inGameMenuDialog, closeInGameMenu);
menuSaveTabButton?.addEventListener("click", () => switchInGameMenuTab("save"));
menuLoadTabButton?.addEventListener("click", () => switchInGameMenuTab("load"));
menuQuickSaveButton?.addEventListener("click", async () => {
  const button = menuQuickSaveButton as HTMLButtonElement;
  if (button.disabled) return;
  button.disabled = true;
  if (menuSaveStatusReadout) menuSaveStatusReadout.textContent = "저장 중…";
  try {
    const saved = await saveCurrentSlot("수동 저장");
    if (!saved) {
      if (menuSaveStatusReadout) menuSaveStatusReadout.textContent = "저장 실패 · 다시 시도해 주세요";
      return;
    }
    if (menuSaveStatusReadout) {
      const timeStr = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      menuSaveStatusReadout.textContent = `저장 완료! (${timeStr})`;
    }
    showToast("게임을 저장했습니다!");
  } catch {
    if (menuSaveStatusReadout) menuSaveStatusReadout.textContent = "저장 실패 · 다시 시도해 주세요";
    showError("게임을 저장하지 못했습니다. 다시 시도해 주세요.");
  } finally {
    button.disabled = false;
  }
});
menuOpenSettingsButton?.addEventListener("click", () => {
  closeInGameMenu();
  openSettings();
});
menuReturnTitleButton?.addEventListener("click", () => {
  closeInGameMenu();
  if (startScreen) startScreen.hidden = false;
  // 게임을 시작할 때 열려 있던 안내판은 닫고 타이틀로 돌아온다.
  titleMenu.showSheet(null);
  titleMenu.render();
});
menuResumeGameButton?.addEventListener("click", closeInGameMenu);

buyTrainButton?.addEventListener("click", () => fleetOperations.buyTrainsForSelectedRoute());
expressButton?.addEventListener("click", () => fleetOperations.toggleExpressForSelectedRoute());
analysisButton?.addEventListener("click", openAnalysisScreen);
closeAnalysisButton?.addEventListener("click", closeAnalysisScreen);
refreshAnalysisButton?.addEventListener("click", () => {
  refreshOperationSuggestions(true);
  renderAnalysisScreen();
});
analysisFilter?.addEventListener("change", renderAnalysisScreen);
[analysisUrgentList, analysisReportList].forEach((list) => {
  list?.addEventListener("click", handleSuggestionClick);
});
statisticsButton?.addEventListener("click", openStatisticsScreen);
closeStatisticsButton?.addEventListener("click", closeStatisticsScreen);

closeStationManagerButton?.addEventListener("click", closeStationManager);
closeDepotManagerButton?.addEventListener("click", () => fleetOperations.dismissDepotManager());
newsButton?.addEventListener("click", openNewsScreen);
closeNewsButton?.addEventListener("click", closeNewsScreen);
newsFilter?.addEventListener("change", renderNewsFeed);
newsFeed?.addEventListener("click", handleNewsFeedClick);
saveNetworkTitleButton?.addEventListener("click", saveNetworkTitle);
statisticsTabs.forEach((button) => {
  button.addEventListener("click", () => {
    activeStatisticsTab = (button.dataset.statisticsTab as typeof activeStatisticsTab) || "overview";
    renderStatisticsScreen();
  });
});
fareInput?.addEventListener("change", () => {
  financeState.economy = { ...financeState.economy, fare: clampInteger(Number(fareInput.value), 900, 4200), autoFare: false };
  updateAutoFareButton();
  requestStateSave();
  requestUpdate("fare", selectedOperationRouteId);
});
autoFareButton?.addEventListener("click", () => {
  financeState.economy = { ...financeState.economy, autoFare: !financeState.economy.autoFare };
  if (financeState.economy.autoFare) financeState.economy.fare = calculateAutoFare();
  updateAutoFareButton();
  requestStateSave();
  requestUpdate("fare", selectedOperationRouteId);
});
loanButton?.addEventListener("click", takeLoan);
repayButton?.addEventListener("click", repayLoan);
saveButton?.addEventListener("click", () => saveCurrentSlot("수동 저장"));
openDiagramButton?.addEventListener("click", openDiagramScreen);
diagramToolButton?.addEventListener("click", openDiagramScreen);
helpButton?.addEventListener("click", () => {
  closeInGameMenu();
  openTutorial(true);
});
guideButton?.addEventListener("click", () => openTutorial(true));
closeRouteSettingsButton?.addEventListener("click", () => setTool("pan"));
// 노선 이름과 색은 따로 적용 버튼 없이 바로 반영한다.
draftRouteNameInput?.addEventListener("input", applyDraftRouteName);
draftRouteColorInput?.addEventListener("input", applyDraftRouteColor);
// 설정 대화상자: 열고 닫기·컨트롤 변경·현재 설정을 화면에 반영하는 일은 컨트롤러가 맡는다(값 저장은 updateSettings).
const settingsDialogController = new SettingsDialogController({
  dialog: settingsDialog,
  closeButton: closeSettingsButton,
  soundToggle,
  hapticsToggle,
  performanceSelect,
  mapThemeSelect,
  trainStyleSelect,
  screenOrientationSelect,
  reducedMotionToggle,
  sandboxConstructionTimeToggle,
  autoStationNamingToggle,
  autoSaveToggle,
  autoSaveIntervalSelect,
  clearCacheButton,
}, {
  getSettings: () => settings,
  updateSettings,
  applyDocumentTheme,
  applyScreenOrientation,
  onTrainStyleChanged: () => {
    trainRenderer.clear();
    requestUpdate("full");
  },
  onMapThemeChanged: () => {
    // 테마 토큰으로 칠하는 지도 기호를 새 테마 색으로 다시 그린다. 렌더러는 바뀐 객체만 다시 칠하므로 비우고 전체 갱신한다.
    updateDynamicLayers();
    for (const renderer of [lineRenderer, stationRenderer, depotRenderer, blueprintRenderer, constructionRenderer]) renderer.clear();
    requestUpdate("full");
  },
  refreshCacheReadout: updateCacheReadout,
  clearMapCache,
  playFeedback,
  trainSymbolStyles: TRAIN_SYMBOL_STYLES,
  screenOrientationSettings: SCREEN_ORIENTATION_SETTINGS,
  root: document.body,
  bindBackdropDismiss,
});
settingsDialogController.install();
tutorialNextButton?.addEventListener("click", advanceTutorial);
tutorialSkipButton?.addEventListener("click", () => completeTutorial(true));
errorDismissButton?.addEventListener("click", clearError);
errorRetryButton?.addEventListener("click", () => {
  const action = retryAction;
  clearError();
  action?.();
});
/** 배속 순서. 배속 칸을 누를 때마다 다음 값으로 넘어간다(docs/design/DESIGN_SYSTEM.md §9). */
/**
 * 배속 = 실제 1초에 흐르는 게임 분. 게임 하루(1440분)가 실제 1분·20초·6초·2초(2026-10-11).
 * 공사 기간(게임 130~400일)을 최고 배속에서 실제 4~13분에 기다릴 수 있게 했다. 화면에는 가장 느린 단계를 ×1로 표시한다.
 */
const speedSteps = [24, 72, 240, 720] as const;

function speedLabel(speed: number) {
  return `×${Math.round(speed / speedSteps[0])}`;
}
let lastRunningSpeed: number = speedSteps[0];

function nextSpeedStep(speed: number) {
  const index = speedSteps.indexOf(speed as (typeof speedSteps)[number]);
  return speedSteps[(index + 1) % speedSteps.length];
}

function setSimulationSpeed(nextSpeed: number) {
  simSpeed = nextSpeed;
  if (simSpeed > 0) lastRunningSpeed = simSpeed;
  gameLoopController.setSpeed(simSpeed);
  if (simSpeed === 0) gameLoopController.pause();
  else gameLoopController.resume();
  if (simSpeed > 0) recordTutorialSignal("timeStarted", false);
  syncSpeedControls();
  setText(modeLabel, simSpeed === 0 ? "일시정지" : `운영 ${speedLabel(simSpeed)}`);
  // 정산 저장은 20초에 한 번이므로, 멈출 때 지금까지의 날들을 저장해 둔다.
  if (simSpeed === 0) requestStateSave();
  updateTutorialProgress();
  playFeedback("select");
}

pauseToggleButton?.addEventListener("click", () => setSimulationSpeed(simSpeed === 0 ? lastRunningSpeed : 0));
// 정지 중에 누르면 다음 배속으로 재개한다.
speedCycleButton?.addEventListener("click", () => setSimulationSpeed(nextSpeedStep(simSpeed === 0 ? lastRunningSpeed : simSpeed)));
syncSpeedControls();

// 정보판이 큰 글자로 줄바꿈되어도 레일·지도 컨트롤이 그 아래에 오도록 실제 아래쪽 위치를 반영한다.
const topPlates = [byId("financePlate"), byId("timePlate")].filter((plate): plate is HTMLElement => Boolean(plate));
if (topPlates.length && "ResizeObserver" in window) {
  // 배치를 바꾸면 정보판 크기도 바뀌므로 관찰 콜백 안에서 바로 바꾸지 않고 다음 프레임에 한 번 맞춘다(ResizeObserver 반복 방지).
  let topHudFrame = 0;
  const observer = new ResizeObserver(() => {
    if (topHudFrame) return;
    topHudFrame = window.requestAnimationFrame(() => {
      topHudFrame = 0;
      syncTopHud();
    });
  });
  topPlates.forEach((plate) => observer.observe(plate));
  // 두 줄일 때는 정보판이 폭을 채워 크기가 그대로이므로, 글자(자금·시각)가 바뀔 때도 다시 잰다.
  const plateTextObserver = new MutationObserver(() => {
    if (topHudFrame || !isPortraitLayout()) return;
    topHudFrame = window.requestAnimationFrame(() => {
      topHudFrame = 0;
      syncTopHud();
    });
  });
  topPlates.forEach((plate) => plateTextObserver.observe(plate, { childList: true, characterData: true, subtree: true }));
}
document.addEventListener("pointerdown", (event) => {
  const layerMenu = document.querySelector<HTMLDetailsElement>(".game-layer-menu");
  if (layerMenu?.open && !(event.target as Element).closest(".game-layer-menu")) layerMenu.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const layerMenu = document.querySelector<HTMLDetailsElement>(".game-layer-menu");
  if (layerMenu?.open) layerMenu.open = false;
});

layerButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const key = button.dataset.layer as OverlayKey;
    overlayState[key] = !overlayState[key];
    button.classList.toggle("active", overlayState[key]);
    button.setAttribute("aria-pressed", String(overlayState[key]));
    applyLayerVisibility(key);
    updateDynamicLayers();
    // 행정구역을 켜면 화면 범위의 시·도 조각을 받아 경계를 그린다.
    if (key === "administrative" && overlayState.administrative && hasActiveGameSession) void loadViewportRegionGeometry();
  });
});

// 가상키보드가 입력칸을 가릴 때 입력 중인 내용을 화면 가운데에 보여 준다.
installKeyboardPreview();
// 키보드가 덮은 높이를 --keyboard-inset으로 알려 아래에 붙은 정보창·작업 막대가 가려지지 않게 한다.
installKeyboardInset();
installExitMotion();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => undefined));
}

/**
 * 설정의 화면 방향을 적용한다. 안드로이드 앱은 MainActivity의 DrawGyotongNative.setOrientation으로
 * (자동 = 기기의 자동 회전 설정을 따름, 꺼져 있으면 지금 방향 유지), 설치한 웹 앱·브라우저는 Screen Orientation API로 잠근다.
 * 화면 배치는 방향이 아니라 화면 비율로 정하므로(hud.css 세로 화면 구획) 잠그지 못해도 게임은 그대로 된다.
 */
async function applyScreenOrientation() {
  const mode = settings.screenOrientation;
  const native = (window as Window & { DrawGyotongNative?: { setOrientation?: (mode: string) => void } }).DrawGyotongNative;
  if (native?.setOrientation) {
    native.setOrientation(mode);
    return;
  }
  try {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: "landscape" | "portrait") => Promise<void>; unlock?: () => void };
    if (mode === "auto") orientation.unlock?.();
    else if (orientation.lock) await orientation.lock(mode);
  } catch {
    // iOS Safari처럼 잠금을 허용하지 않거나 전체 화면에서만 허용하는 브라우저
  }
}

void applyScreenOrientation();

window.addEventListener("error", (event) => {
  console.error(event.error ?? event.message);
  showError("예상치 못한 오류가 발생했습니다. 저장된 게임은 유지됩니다.", () => window.location.reload());
});
window.addEventListener("unhandledrejection", (event) => {
  console.error(event.reason);
  showError("데이터를 불러오는 중 문제가 발생했습니다. 네트워크를 확인해 주세요.", () => updateDynamicLayers());
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void applyScreenOrientation();
    if (simSpeed > 0) gameLoopController.resume();
  }
  if (document.visibilityState === "hidden" && hasActiveGameSession) void saveCurrentSlot("백그라운드 저장");
});

// ===== 연장 대상 =====
// 연장 도구는 먼저 연장할 노선을 고른다(노선 설정 상자의 목록 또는 지도에서 노선 탭). 고른 노선의 끝점에서만 드래그해 연장한다.
// 연장은 대상 노선의 이름·색을 그대로 따르므로 이름·색 입력은 보이지 않는다.
let extendTarget: { kind: "actual" | "planned"; id: string } | null = null;

/**
 * 연장 도구에서 노선 하나 = 운영 노선(또는 처음 계획 노선) + 그 노선의 연장 조각들.
 * 조각을 고르면 뿌리 노선을 고른 것으로 보고, 연장은 묶인 전체의 바깥 끝에서만 시작한다.
 */
function normalizeExtendTarget(target: { kind: "actual" | "planned"; id: string }, plan = getActivePlan(false)): { kind: "actual" | "planned"; id: string } {
  if (target.kind !== "planned") return target;
  let route = plan?.routes.find((item) => item.id === target.id);
  const visited = new Set<string>();
  while (route && !visited.has(route.id)) {
    visited.add(route.id);
    const rootId = extensionRootId(route);
    if (!rootId) return { kind: "planned", id: route.id };
    if (networkState.routes.some((item) => item.id === rootId)) return { kind: "actual", id: rootId };
    route = plan?.routes.find((item) => item.id === rootId);
  }
  return target;
}

/** 기획안 노선이 속한 노선 묶음의 열쇠(연장 조각은 뿌리 노선의 열쇠) */
function planLineKey(routeId: string, plan: ConstructionPlan) {
  const root = normalizeExtendTarget({ kind: "planned", id: routeId }, plan);
  return `${root.kind}:${root.id}`;
}

/** 기획안을 나누는 노선 묶음 열쇠: 운영 노선 지선은 그 운영 노선과 한 묶음 */
function planGroupKey(route: PlannedRoute, plan: ConstructionPlan) {
  if (route.actualBranch) return `actual:${route.actualBranch.routeId}`;
  return planLineKey(route.id, plan);
}

/** 기획안이 담은 노선의 이름(운영 노선의 연장·지선이면 운영 노선 이름) */
function planLineName(plan: ConstructionPlan) {
  const key = planLineKeys(plan, planGroupKey)[0];
  if (!key) return null;
  const id = key.slice(key.indexOf(":") + 1);
  if (key.startsWith("actual:")) return networkState.routes.find((route) => route.id === id)?.name ?? null;
  return plan.routes.find((route) => route.id === id)?.name ?? null;
}

/** 새 계획 노선 기본 이름: 기획안이 노선마다 나뉘므로 도시의 모든 기획안에서 쓰지 않은 번호를 고른다. */
function nextPlannedRouteName() {
  const used = new Set(cityPlans().flatMap((plan) => plan.routes.map((route) => route.name)));
  let index = 1;
  while (used.has(`계획 노선 ${index}`)) index += 1;
  return `계획 노선 ${index}`;
}

function cityPlans() {
  return constructionState.plans.filter((plan) => plan.cityId === metaState.current.cityId);
}

function findPlanOfPlannedRoute(routeId: string) {
  return cityPlans().find((plan) => plan.routes.some((route) => route.id === routeId));
}

/** 다른 기획안의 계획 노선을 고르면 그 노선의 기획안으로 바꾼다. */
function activatePlanOfPlannedRoute(routeId: string) {
  const plan = findPlanOfPlannedRoute(routeId);
  if (!plan || plan.id === activePlanId) return;
  activePlanId = plan.id;
  planUi.selectedGroupId = null;
  requestUpdate("blueprint-preview");
}

/**
 * 노선 묶음(lineKey)이 들어갈 기획안: 이미 그 노선을 담은 기획안, 없으면 비어 있는 지금 기획안, 그것도 없으면 새 기획안.
 * 새로 만든 기획안은 이름을 노선명으로 자동으로 맞춘다.
 */
function planForLine(lineKey: string | null) {
  if (lineKey) {
    const existing = cityPlans().find((plan) => plan.routes.some((route) => planGroupKey(route, plan) === lineKey));
    if (existing) return existing;
  }
  const active = getActivePlan(false);
  if (active && active.routes.length === 0 && (active.connections ?? []).length === 0) {
    if (isDefaultPlanName(active.name) && !active.autoName) updatePlan(active.id, (item) => ({ ...item, autoName: true }));
    return constructionState.plans.find((plan) => plan.id === active.id)!;
  }
  const plan = createPlanRecord(undefined, true);
  constructionState.replacePlans([...constructionState.plans, plan]);
  return plan;
}

/** 기획안의 연장 조각마다 "동쪽 2/3" 같은 방향·순서 이름(같은 노선 묶음끼리 센다) */
function planExtensionLabels(plan: ConstructionPlan) {
  const groups = new Map<string, PlannedRoute[]>();
  for (const route of plan.routes) {
    const key = planLineKey(route.id, plan);
    if (key === `planned:${route.id}`) continue;
    groups.set(key, [...(groups.get(key) ?? []), route]);
  }
  const labels = new Map<string, ExtensionPieceLabel>();
  for (const pieces of groups.values()) labelExtensionPieces(pieces).forEach((label, id) => labels.set(id, label));
  return labels;
}

/** 계획 노선을 지울 때 함께 지울 노선: 그 노선 + 거기서 이어 연장한 바깥 조각들(계획 노선 뿌리면 그 노선의 연장 조각 전부) */
function plannedRouteDeletionIds(plan: ConstructionPlan, routeId: string) {
  const ids = new Set([routeId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const route of plan.routes) {
      if (ids.has(route.id)) continue;
      if ((route.parentBlueprintId && ids.has(route.parentBlueprintId)) || (route.operationKind === "extension" && route.rootLineId && ids.has(route.rootLineId))) {
        ids.add(route.id);
        changed = true;
      }
    }
  }
  return ids;
}

/** 공사 목록에 쓰는 이름: 기획안 연장 조각 공사는 방향·순서를 붙인다(예: "Manual Main 연장 (동쪽 2/3)") */
function constructionProjectDisplayName(project: ConstructionProject) {
  if (project.kind !== "extension" || !project.sourcePlanId || !project.blueprintId) return project.name;
  const plan = constructionState.plans.find((item) => item.id === project.sourcePlanId);
  const label = plan ? planExtensionLabels(plan).get(project.blueprintId)?.label : undefined;
  return label ? `${project.name} (${label})` : project.name;
}

/** 아직 짓지 않았거나 공사 중인 연장 조각(완공되면 운영 노선에 합쳐져 빠진다) */
function isLiveExtensionPiece(route: PlannedRoute) {
  return route.segments.some((segment) => !route.completedSegmentIds.includes(segment.id))
    || constructionState.projects.some((project) => project.blueprintId === route.id && project.status !== "operating");
}

function extendLineMembers(target: { kind: "actual" | "planned"; id: string } | null) {
  if (!target) return [];
  const plan = getActivePlan(false);
  const root = normalizeExtendTarget(target);
  const members: Array<ExtensionChainMember & { color: string; paths: LatLng[][] }> = [];
  if (root.kind === "actual") {
    const actual = networkState.routes.find((item) => item.id === root.id);
    if (actual) members.push({ owner: root, coordinates: actual.coordinates, color: actual.color, paths: getRoutePaths(actual) });
  } else {
    const planned = plan?.routes.find((item) => item.id === root.id);
    if (planned) members.push({ owner: root, coordinates: planned.coordinates, color: planned.color, paths: [planned.coordinates.map(([lat, lng]) => L.latLng(lat, lng))] });
  }
  for (const piece of plan?.routes ?? []) {
    if (piece.id === root.id || piece.coordinates.length < 2 || !isLiveExtensionPiece(piece)) continue;
    const pieceRoot = normalizeExtendTarget({ kind: "planned", id: piece.id });
    if (pieceRoot.kind !== root.kind || pieceRoot.id !== root.id) continue;
    members.push({ owner: { kind: "planned", id: piece.id }, coordinates: piece.coordinates, color: piece.color, paths: [piece.coordinates.map(([lat, lng]) => L.latLng(lat, lng))] });
  }
  return members;
}

function extendLineEndpoints(target = extendTarget) {
  const members = extendLineMembers(target);
  const color = members[0]?.color ?? "#ffffff";
  return freeExtensionEndpoints(members).map((end) => ({ ...end, latLng: L.latLng(end.position[0], end.position[1]), color }));
}

function extendTargetRoute(): (RouteLine | PlannedRoute) | null {
  if (!extendTarget) return null;
  const route = extendTarget.kind === "actual"
    ? networkState.routes.find((item) => item.id === extendTarget?.id)
    : getActivePlan(false)?.routes.find((item) => item.id === extendTarget?.id);
  return route ?? null;
}

function setExtendTarget(target: { kind: "actual" | "planned"; id: string }) {
  extendTarget = normalizeExtendTarget(target);
  const route = extendTargetRoute();
  if (!route) {
    extendTarget = null;
    renderExtendTargetList();
    return;
  }
  showRouteSettingsTarget(route, target.kind);
  setText(routeSettingsTargetMeta, "노선 끝의 둥근 점에서 드래그해 연장하세요.");
  renderExtendTargetList();
  requestUpdate("blueprint-preview");
  setText(facilityReadout, `${route.name}의 끝점에서 드래그해 연장하세요`);
  playFeedback("select");
}

function renderExtendTargetList() {
  const list = routeSettingsTargetList;
  if (!list) return;
  list.hidden = activeTool !== "extend";
  if (list.hidden) return;
  // 연장 조각은 따로 줄을 만들지 않고 뿌리 노선 줄에 "계획 연장 n구간"으로 묶는다.
  const planned = cityPlans().flatMap((plan) => plan.routes.filter((route) => {
    if (route.coordinates.length < 2) return false;
    const root = normalizeExtendTarget({ kind: "planned", id: route.id }, plan);
    return root.kind === "planned" && root.id === route.id;
  }));
  const actual = networkState.routes.filter((route) => route.coordinates.length >= 2);
  const item = (route: Pick<RouteLine, "id" | "name" | "color">, kind: "actual" | "planned") => {
    const selected = extendTarget?.kind === kind && extendTarget.id === route.id;
    const pieces = extendLineMembers({ kind, id: route.id }).length - 1;
    const meta = `${kind === "actual" ? "운영 노선" : "계획 노선"}${pieces > 0 ? ` · 계획 연장 ${pieces}구간` : ""}`;
    return `<button class="game-route-item" type="button" data-extend-target-kind="${kind}" data-extend-target-id="${escapeHtml(route.id)}" aria-pressed="${selected}">${lineMarkHtml(route)}<span class="game-route-item__text"><strong>${escapeHtml(route.name)}</strong><small>${meta}</small></span></button>`;
  };
  const html = [...actual.map((route) => item(route, "actual")), ...planned.map((route) => item(route, "planned"))].join("")
    || `<p class="game-inspector__note">연장할 노선이 없습니다.</p>`;
  if (list.innerHTML !== html) list.innerHTML = html;
}

/** 지도에서 누른 곳의 노선(운영·계획 중 가장 가까운 것) */
function findExtendTargetAtPoint(point: L.Point, pointerType: string): { kind: "actual" | "planned"; id: string } | null {
  const threshold = pointerType === "touch" ? 24 : 16;
  const actual = findRoutesAtPoint(point, threshold)[0];
  const plannedSnap = findNearestPlannedRoutePoint(point);
  const planned = plannedSnap && plannedSnap.distancePx <= threshold ? plannedSnap : null;
  if (actual && planned) {
    const actualDistance = nearestScreenPathDistance(point, actual.coordinates);
    if (actualDistance <= planned.distancePx) return { kind: "actual", id: actual.id };
    activatePlanOfPlannedRoute(planned.route.id);
    return { kind: "planned", id: planned.route.id };
  }
  if (actual) return { kind: "actual", id: actual.id };
  if (planned) {
    activatePlanOfPlannedRoute(planned.route.id);
    return { kind: "planned", id: planned.route.id };
  }
  return null;
}

// ===== 도구 호버 (마우스 전용, §13) =====
// 지도는 캔버스로 그려 CSS 호버가 닿지 않으므로, 마우스 위치에서 대상을 찾아 강조를 따로 그린다.
// - 연장: 고른 노선의 끝점 핸들 위면 고리로 강조, 그 밖에서는 누르면 고를 수 있는 노선 전체를 강조
// - 분기: 분기를 시작할 수 있는 노선(기획은 계획 노선, 공사는 운영 노선) 전체를 강조
const toolHoverLayer = L.layerGroup().addTo(map);
const finePointer = window.matchMedia?.("(hover: hover) and (pointer: fine)");
let toolHoverFrame = 0;
let toolHoverPoint: L.Point | null = null;

function clearToolHover() {
  toolHoverLayer.clearLayers();
  map.getContainer().style.cursor = "";
}

function drawRouteHover(paths: LatLng[][], color: string) {
  for (const path of paths) {
    if (path.length < 2) continue;
    L.polyline(path, { color, weight: 18, opacity: 0.32, lineCap: "round", lineJoin: "round", interactive: false, pane: "mapGuidePane" }).addTo(toolHoverLayer);
  }
}

function updateToolHover() {
  toolHoverFrame = 0;
  clearToolHover();
  const point = toolHoverPoint;
  if (!point || activePointerId !== null || mapPanning) return;
  const threshold = 16;
  let hovered = false;
  if (activeTool === "extend" && planningMode) {
    // 고른 노선(조각까지 묶은 전체)의 바깥 끝점 위면 고리, 아니면 누르면 고를 노선 전체(조각 포함)를 띠로.
    const end = extendTarget ? extendLineEndpoints().find((item) => map.latLngToContainerPoint(item.latLng).distanceTo(point) <= threshold) : undefined;
    if (end) {
      L.circleMarker(end.latLng, { radius: 14, color: themeTokenColor("--text-1", "#15171A"), weight: 3, fill: false, interactive: false, pane: "mapGuidePane" }).addTo(toolHoverLayer);
      hovered = true;
    }
    if (!hovered) {
      const picked = findExtendTargetAtPoint(point, "mouse");
      const members = extendLineMembers(picked);
      for (const member of members) drawRouteHover(member.paths, member.color);
      hovered = members.length > 0;
    }
  } else if (activeTool === "branch" && pendingBranchJunction) {
    // 분기점(점선 원)을 만든 뒤에는 그 분기점에서 드래그하므로 분기점만 강조한다.
    const junction = L.latLng(pendingBranchJunction.position.lat, pendingBranchJunction.position.lng);
    if (map.latLngToContainerPoint(junction).distanceTo(point) <= threshold + 4) {
      L.circleMarker(junction, { radius: 16, color: themeTokenColor("--text-1", "#15171A"), weight: 3, fill: false, interactive: false, pane: "mapGuidePane" }).addTo(toolHoverLayer);
      hovered = true;
    }
  } else if (activeTool === "branch") {
    // 기획 모드 분기는 계획 노선과 운영 노선 모두에서 시작할 수 있다.
    const snap = planningMode ? findNearestPlannedRoutePoint(point) : null;
    if (snap && snap.distancePx <= threshold) {
      drawRouteHover([snap.route.coordinates.map(([lat, lng]) => L.latLng(lat, lng))], snap.route.color);
      hovered = true;
    } else {
      const route = findRoutesAtPoint(point, threshold)[0];
      if (route) {
        drawRouteHover(getRoutePaths(route), route.color);
        hovered = true;
      }
    }
  } else if (activeTool === "merge" && planningMode) {
    // 연결은 노선 끝점에서 끌어 시작하므로, 시작할 수 있는 끝점에 고리를 두고 그 노선을 띠로 강조한다(판정 거리는 연결 시작과 같음).
    const source = findNearestPlanningConnectEndpoint(point, 36);
    if (source) {
      const planned = source.kind === "planned" ? getActivePlan(false)?.routes.find((item) => item.id === source.routeId) : undefined;
      const actual = source.kind === "actual" ? networkState.routes.find((item) => item.id === source.routeId) : undefined;
      if (planned) drawRouteHover([planned.coordinates.map(([lat, lng]) => L.latLng(lat, lng))], planned.color);
      if (actual) drawRouteHover(getRoutePaths(actual), actual.color);
      L.circleMarker(map.containerPointToLatLng(source.endpoint), { radius: 14, color: themeTokenColor("--text-1", "#15171A"), weight: 3, fill: false, interactive: false, pane: "mapGuidePane" }).addTo(toolHoverLayer);
      hovered = true;
    }
  }
  if (hovered) map.getContainer().style.cursor = "pointer";
}

map.getContainer().addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || !finePointer?.matches) return;
  if (activeTool !== "extend" && activeTool !== "branch" && activeTool !== "merge") {
    if (toolHoverLayer.getLayers().length > 0) clearToolHover();
    return;
  }
  toolHoverPoint = containerPointFromEvent(event);
  if (!toolHoverFrame) toolHoverFrame = requestAnimationFrame(updateToolHover);
});
map.getContainer().addEventListener("pointerleave", () => {
  toolHoverPoint = null;
  clearToolHover();
});
map.getContainer().addEventListener("pointerdown", () => clearToolHover());

function findPlanningRouteContinuation(point: L.Point, thresholdPx = 56): PlanningRouteContinuation | null {
  if (!planningMode || activeTool !== "extend") return null;
  // 연장은 고른 노선의 끝점에서만 시작한다.
  if (!extendTarget) return null;
  // 고른 노선과 그 연장 조각들을 한 노선으로 보고, 묶인 전체의 바깥 끝점에서만 연장한다.
  // 새 조각은 그 끝점부터 새 구간만 담는다(끝점이 운영 노선이면 운영 노선 연장, 계획 조각이면 그 조각의 이어 연장).
  const candidates: PlanningRouteContinuation[] = extendLineEndpoints().map((end) => ({
    atStart: end.atStart,
    anchor: map.latLngToContainerPoint(end.latLng),
    basePoints: [end.latLng],
    ...(end.owner.kind === "actual" ? { actualRouteId: end.owner.id } : { plannedRouteId: end.owner.id }),
    color: end.color,
  }));
  return candidates
    .map((candidate) => ({ candidate, distance: point.distanceTo(candidate.anchor) }))
    .filter((item) => item.distance <= thresholdPx)
    .sort((a, b) => a.distance - b.distance)[0]?.candidate ?? null;
}

function combinePlanningContinuation(points: LatLng[]) {
  const continuation = activePlanningContinuation;
  if (!continuation) return points;
  // 연장 조각은 [붙는 끝점, …새 구간] 순서로 새 구간만 담는다.
  return [...continuation.basePoints, ...points.slice(1)];
}

function nearestScreenPathDistance(point: L.Point, coordinates: Array<[number, number]>) {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 1; index < coordinates.length; index += 1) {
    const start = map.latLngToContainerPoint(L.latLng(...coordinates[index - 1]));
    const end = map.latLngToContainerPoint(L.latLng(...coordinates[index]));
    best = Math.min(best, distanceToSegment(point, start, end));
  }
  return best;
}

/**
 * 탭 지점 사전 필터. rankMapTargets는 hit인 후보만 쓰므로, 화면에서 이 반경(px) 밖의
 * 대상은 투영 전에 빼도 선택 결과·우선순위·순서가 달라지지 않는다. 반경은 모든 hit
 * 판정 반경과 열차 판정 상자(가로×세로)의 대각, 좌표 반올림 오차를 덮는다.
 */
function mapHitPrefilterRadiusPx(pointerType: string) {
  const trainHalfHeight = pointerType === "touch" ? 16 : 10;
  const hitRadii = (["train", "station", "transfer", "route", "construction", "blueprint"] as const)
    .map((kind) => getTargetHitRadius(kind, pointerType));
  return Math.max(...hitRadii, Math.hypot(getTargetHitRadius("train", pointerType), trainHalfHeight)) + 4;
}

/** 탭 지점 주변 사전 필터 상자. 화면 밖으로 나간 대상도 탭 가까이 있으면 남는다. */
function mapHitPrefilterBounds(point: L.Point, pointerType: string) {
  const radiusPx = mapHitPrefilterRadiusPx(pointerType);
  return L.latLngBounds(
    map.containerPointToLatLng(L.point(point.x - radiusPx, point.y - radiusPx)),
    map.containerPointToLatLng(L.point(point.x + radiusPx, point.y + radiusPx)),
  );
}

/**
 * 투영 없이 위·경도 범위만으로 탭 상자와 겹치는지 본다(끝점이 밖이어도 구간이 상자를 지날 수 있다).
 * 가져온 저장의 좌표는 숫자 문자열일 수 있고 Leaflet 투영은 이를 숫자로 읽으므로 경계 계산도 같은
 * 숫자 의미를 쓴다(문자열끼리 비교하면 사전순이 되어 실제 범위와 달라진다). 숫자로 읽을 수 없는
 * 값은 투영과 같은 판단을 할 수 없으므로 컬링하지 않고 기존 경로로 넘긴다.
 */
function coordinatesMeetTapBounds(coordinates: Array<[number | string, number | string]>, bounds: L.LatLngBounds) {
  let minLatitude = Number.POSITIVE_INFINITY;
  let maxLatitude = Number.NEGATIVE_INFINITY;
  let minLongitude = Number.POSITIVE_INFINITY;
  let maxLongitude = Number.NEGATIVE_INFINITY;
  for (const [latitude, longitude] of coordinates) {
    const numericLatitude = Number(latitude);
    const numericLongitude = Number(longitude);
    if (!Number.isFinite(numericLatitude) || !Number.isFinite(numericLongitude)) return true;
    if (numericLatitude < minLatitude) minLatitude = numericLatitude;
    if (numericLatitude > maxLatitude) maxLatitude = numericLatitude;
    if (numericLongitude < minLongitude) minLongitude = numericLongitude;
    if (numericLongitude > maxLongitude) maxLongitude = numericLongitude;
  }
  return maxLatitude >= bounds.getSouth() && minLatitude <= bounds.getNorth()
    && maxLongitude >= bounds.getWest() && minLongitude <= bounds.getEast();
}

function collectMapHitCandidates(point: L.Point, pointerType: string): MapHitCandidate[] {
  const touch = pointerType === "touch";
  const candidates: MapHitCandidate[] = [];
  const tapBounds = mapHitPrefilterBounds(point, pointerType);
  if (workspaceMode === "management" && map.getZoom() >= 14) {
    for (const target of trainHitTargets.values()) {
      if (!tapBounds.contains(L.latLng(...target.position))) continue;
      const targetPoint = map.latLngToContainerPoint(L.latLng(...target.position));
      const dx = Math.abs(point.x - targetPoint.x);
      const dy = Math.abs(point.y - targetPoint.y);
      const halfWidth = getTargetHitRadius("train", pointerType);
      const halfHeight = touch ? 16 : 10;
      candidates.push({
        id: target.key,
        kind: "train",
        label: target.label,
        distancePx: Math.hypot(dx, dy),
        hit: dx <= halfWidth && dy <= halfHeight,
        data: { kind: "train", target } satisfies MapSelectionData,
      });
    }
  }
  if (map.getZoom() >= stationMinZoom) {
    const stationRadius = getTargetHitRadius("station", pointerType);
    for (const station of networkState.stations) {
      if (!tapBounds.contains(L.latLng(...station.position))) continue;
      const distancePx = point.distanceTo(map.latLngToContainerPoint(L.latLng(...station.position)));
      candidates.push({
        id: station.id,
        kind: "station",
        label: station.name,
        distancePx,
        hit: distancePx <= stationRadius,
        data: { kind: "station", stationId: station.id } satisfies MapSelectionData,
      });
    }
    for (const transfer of networkState.transfers) {
      const transferStations = transfer.stationIds.map((id) => networkState.stations.find((station) => station.id === id)).filter(Boolean) as Station[];
      if (transferStations.length < 2) continue;
      const centre = L.latLng(
        transferStations.reduce((sum, station) => sum + station.position[0], 0) / transferStations.length,
        transferStations.reduce((sum, station) => sum + station.position[1], 0) / transferStations.length,
      );
      if (!tapBounds.contains(centre)) continue;
      const distancePx = point.distanceTo(map.latLngToContainerPoint(centre));
      candidates.push({
        id: transfer.id,
        kind: "transfer",
        label: resolveTransferStationName(transferStations.map((station) => station.name)),
        distancePx,
        hit: distancePx <= getTargetHitRadius("transfer", pointerType),
        data: { kind: "station", stationId: transferStations[0].id } satisfies MapSelectionData,
      });
    }
  }
  for (const depot of networkState.depots) {
    const label = depotRenderer.labelTarget(depot.id);
    const labelHit = label === null ? null : depotLabelHit(point, map.latLngToContainerPoint(L.latLng(...label.placement.point)), label.placement.side, label.size);
    if (labelHit === null && !coordinatesMeetTapBounds(depot.polygon, tapBounds)) continue;
    const polygon = depot.polygon.map((coordinate) => map.latLngToContainerPoint(L.latLng(...coordinate)));
    const insidePolygon = hitPointInPolygon(point, polygon);
    const inside = labelHit !== null || insidePolygon;
    candidates.push({
      id: depot.id,
      kind: "depot",
      label: depot.name,
      distancePx: inside ? 0 : Number.POSITIVE_INFINITY,
      hit: inside,
      // 그려진 기호·꼬리표나 부지를 누르면 기지, 덧댄 여백만 닿았으면 그 자리의 노선·역·열차가 먼저다.
      weak: labelHit === "padding" && !insidePolygon,
      data: { kind: "depot", depotId: depot.id } satisfies MapSelectionData,
    });
  }
  if (workspaceMode === "construction") {
    for (const project of constructionState.projects.filter((item) => item.status !== "operating" && item.coordinates.length >= 2)) {
      if (!coordinatesMeetTapBounds(project.coordinates, tapBounds)) continue;
      const distancePx = nearestScreenPathDistance(point, project.coordinates);
      candidates.push({
        id: project.id,
        kind: "construction",
        label: project.name,
        distancePx,
        hit: distancePx <= getTargetHitRadius("construction", pointerType),
        data: { kind: "construction", projectId: project.id } satisfies MapSelectionData,
      });
    }
  }
  if (workspaceMode === "planning" || planningMode) {
    for (const plan of constructionState.plans.filter((item) => item.cityId === metaState.current.cityId)) {
      for (const route of plan.routes) {
        if (!coordinatesMeetTapBounds(route.coordinates, tapBounds)) continue;
        const distancePx = nearestScreenPathDistance(point, route.coordinates);
        candidates.push({
          id: route.id,
          kind: "blueprint",
          label: route.name,
          distancePx,
          hit: distancePx <= getTargetHitRadius("blueprint", pointerType),
          data: { kind: "blueprint", planId: plan.id, assetId: route.id, assetKind: "route" } satisfies MapSelectionData,
        });
      }
      for (const station of plan.stations.filter((item) => !item.completed)) {
        if (!tapBounds.contains(L.latLng(station.position[0], station.position[1]))) continue;
        const distancePx = point.distanceTo(map.latLngToContainerPoint(L.latLng(station.position[0], station.position[1])));
        candidates.push({
          id: `planned-station:${plan.id}:${station.id}`,
          kind: "blueprint",
          label: station.name,
          distancePx,
          hit: distancePx <= getTargetHitRadius("station", pointerType),
          data: { kind: "blueprint", planId: plan.id, assetId: station.id, assetKind: "station" } satisfies MapSelectionData,
        });
      }
    }
  }
  const routeRadius = getTargetHitRadius("route", pointerType);
  for (const route of networkState.routes) {
    const routePaths = getRoutePathCoordinates(route);
    if (!routePaths.some((path) => coordinatesMeetTapBounds(path, tapBounds))) continue;
    const distancePx = Math.min(...routePaths.map((path) => nearestScreenPathDistance(point, path)));
    candidates.push({
      id: route.id,
      kind: "route",
      label: route.name,
      distancePx,
      hit: distancePx <= routeRadius,
      data: { kind: "route", routeId: route.id } satisfies MapSelectionData,
    });
  }
  return candidates;
}

/** 기지 패널이 닫히거나 빈 지도를 누르면 지도의 기지 선택 표시도 푼다. */
function clearMapDepotSelection() {
  if (selectedDepotId === null) return;
  selectedDepotId = null;
  requestUpdateDomains(["map-depots"]);
}

function activateMapSelection(data: MapSelectionData) {
  playFeedback("select");
  if (data.kind === "train") {
    // 열차를 누르면 그 열차 정보만 연다(노선 선택·강조는 하지 않는다).
    openTrainInfo(data.target.key);
  } else if (data.kind === "station") {
    openStationManager(data.stationId);
  } else if (data.kind === "depot") {
    fleetOperations.openDepotManager(data.depotId);
    selectedDepotId = data.depotId;
    requestUpdateDomains(["map-depots"]);
  } else if (data.kind === "route") {
    selectRoute(data.routeId);
    openLineManager();
  } else if (data.kind === "construction") {
    openConstructionManager();
  } else {
    if (data.assetKind === "station") {
      openPlannedStationManager(data.planId, data.assetId);
    } else {
      activePlanId = data.planId;
      openPlanningDialog();
    }
  }
}

const mapTargetKindLabels: Record<MapHitCandidate["kind"], string> = {
  train: "열차",
  station: "역",
  transfer: "환승",
  depot: "차량기지",
  route: "노선",
  construction: "공사",
  blueprint: "계획",
};

function openMapTargetChoice(candidates: Array<MapHitCandidate & { score: number }>) {
  if (!routeChoiceDialog || !routeChoiceList) return;
  routeChoiceList.innerHTML = candidates.map((candidate, index) =>
    `<button class="game-route-item" type="button" data-map-target-index="${index}"><span class="dg-tag">${mapTargetKindLabels[candidate.kind]}</span><span class="game-route-item__text"><strong>${escapeHtml(candidate.label)}</strong></span></button>`
  ).join("");
  routeChoiceList.querySelectorAll<HTMLButtonElement>("[data-map-target-index]").forEach((button) => {
    button.addEventListener("click", () => {
      const candidate = candidates[Number(button.dataset.mapTargetIndex)];
      if (candidate?.data) activateMapSelection(candidate.data as MapSelectionData);
      closeRouteChoice();
    });
  });
  routeChoiceDialog.hidden = false;
}

const mapSelectionApplicationController = new MapSelectionApplicationController<RankedMapTarget>({
  // 빈 지도 탭은 선택을 해제하고 열린 inspector를 닫는다(MOBILE_UX §5, §7.1).
  clearSelection: () => {
    selectRoute(null);
    closeStationManager();
    fleetOperations.closeDepotManager();
    clearMapDepotSelection();
  },
  openAlternatives: (candidates) => openMapTargetChoice(candidates),
  activateSelection: (selection) => {
    if (!selection.data) return;
    closeRegionPurchaseSheet();
    activateMapSelection(selection.data as MapSelectionData);
  },
  // 지도에서 정차역을 고르는 동안 역을 빗맞힌 탭이 노선 선택을 풀면 편집이 닫히며 고른 정차역이 사라진다.
  isSuspended: () => operatingServiceMapEditActive,
});

function handleUnifiedMapSelection(point: L.Point, pointerType: string) {
  const result = resolveMapTarget(collectMapHitCandidates(point, pointerType), pointerType, 7, workspaceMode);
  if (!mapSelectionApplicationController.apply(result)) return;
  if (!result.selected && activeTool === "pan" && workspaceMode === "management" && !planningMode && startScreen?.hidden !== false) {
    openRegionPurchaseAt(map.containerPointToLatLng(point));
  }
}

function resetRouteDrawingHudProximity() {
  document.body.classList.remove("route-drawing-hud-proximity");
  document.body.style.removeProperty("--route-drawing-top-opacity");
  document.body.style.removeProperty("--route-drawing-top-shift");
  document.body.style.removeProperty("--route-drawing-bottom-opacity");
  document.body.style.removeProperty("--route-drawing-bottom-shift");
}

function updateRouteDrawingHudProximity(clientY: number) {
  if (activePointerId === null || !routeStrokeHudTools.has(activeTool)) {
    resetRouteDrawingHudProximity();
    return;
  }

  const proximity = calculateEdgeHudProximity(clientY, window.innerHeight);

  document.body.classList.add("route-drawing-hud-proximity");
  document.body.style.setProperty("--route-drawing-top-opacity", proximity.topOpacity.toFixed(3));
  document.body.style.setProperty("--route-drawing-top-shift", `${proximity.topShiftPx}px`);
  document.body.style.setProperty("--route-drawing-bottom-opacity", proximity.bottomOpacity.toFixed(3));
  document.body.style.setProperty("--route-drawing-bottom-shift", `${proximity.bottomShiftPx}px`);
}

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  const pointerTarget = event.target as HTMLElement;
  if (operatingServiceMapEditActive && pointerTarget.closest(".operating-service-station-target")) return;
  if (pointerTarget.closest(".hud, .dg-hud, .route-sheet, .selected-line-panel, .right-line-control-card, .construction-preview-panel, .dialog-backdrop")) return;
  if (demolitionReview) return;
  if (event.pointerType === "touch" && activeTool !== "pan") {
    toolTouches.add(event.pointerId);
    if (toolTouches.size > 1) {
      navigatingWithTouches = true;
      pendingToolTouch = null;
      if (activePointerId !== null) cancelActiveDrawing();
    } else {
      pendingToolTouch = event;
      if (!constructionDraft) map.dragging.disable();
    }
    return;
  }
  beginToolPointer(event);
}

function beginToolPointer(event: PointerEvent) {
  const point = containerPointFromEvent(event);
  if (activeTool === "pan") {
    mapSelectionGestureController.begin(event.pointerId, event.pointerType, point);
    return;
  }
  let planningContinuation = findPlanningRouteContinuation(point);
  // 연장: 고른 노선 끝점 근처라도 다른 노선의 선 위를 누르면(끝점에서 20px 넘게 떨어짐) 그 노선을 고르는 것으로 본다.
  if (planningMode && activeTool === "extend" && planningContinuation && point.distanceTo(planningContinuation.anchor) > 20) {
    const picked = findExtendTargetAtPoint(point, event.pointerType);
    const pickedRoot = picked ? normalizeExtendTarget(picked) : null;
    if (pickedRoot && (pickedRoot.kind !== extendTarget?.kind || pickedRoot.id !== extendTarget?.id)) planningContinuation = null;
  }
  if (constructionDraft && activePointerId === null && !planningContinuation) {
    map.dragging.enable();
    return;
  }

  if (activePointerId === null) map.dragging.disable();
  if (activeTool === "edit") {
    event.preventDefault();
    const handle = findNearestEditHandle(point, 32);
    if (!handle) {
      const hits = findRoutesAtPoint(point, 26);
      if (hits.length === 1) selectRoute(hits[0].id);
      else setText(facilityReadout, "밝은 편집 핸들을 드래그하세요");
      return;
    }
    selectRoute(handle.routeId, false);
    activeHandleMove = handle;
    activePointerId = event.pointerId;
    handlePreviewCoordinates = handle.originalCoordinates.map((coordinate) => [...coordinate] as [number, number]);
    map.dragging.disable();
    captureDrawingPointer(event.pointerId);
    return;
  }
  if (activeTool === "station") {
    event.preventDefault();
    createStationAt(point);
    return;
  }
  if (activeTool === "transfer") {
    event.preventDefault();
    selectTransferStation(point);
    return;
  }
  if (activeTool === "expressStop") {
    event.preventDefault();
    toggleExpressStopAt(point);
    return;
  }
  if (activeTool === "eraser") {
    event.preventDefault();
    if (!planningMode) {
      const station = findNearestStationAtPoint(point, Math.max(22, eraserRadiusPx + 4));
      if (station) {
        requestStationDemolition(station);
        return;
      }
    }
    beginEraserStroke(event, point);
    return;
  }
  if (activeTool === "merge") {
    event.preventDefault();
    beginConnectionDrawing(event, point);
    updateRouteDrawingHudProximity(event.clientY);
    return;
  }
  if (activeTool !== "route" && activeTool !== "extend" && activeTool !== "reconnect" && activeTool !== "branch" && activeTool !== "depot" && !(planningMode && activeTool === "eraser")) return;
  if (activePointerId !== null) return;

  if (constructionDraft && !planningContinuation) cancelConstructionDraft();
  activePlanningContinuation = planningContinuation;
  if (planningContinuation) selectedColor = planningContinuation.color;
  replacingPlannedRouteId = planningContinuation?.plannedRouteId ?? null;
  if (planningContinuation) {
    const targetRoute = planningContinuation.plannedRouteId
      ? getActivePlan(false)?.routes.find((route) => route.id === planningContinuation.plannedRouteId)
      : networkState.routes.find((route) => route.id === planningContinuation.actualRouteId);
    if (targetRoute) showRouteSettingsTarget(targetRoute, planningContinuation.plannedRouteId ? "planned" : "actual");
  }

  event.preventDefault();
  if (activeTool === "extend") {
    if (planningMode) {
      if (!planningContinuation) {
        // 끝점이 아닌 곳을 누르면: 노선 위면 그 노선을 연장 대상으로 고른다.
        const picked = findExtendTargetAtPoint(point, event.pointerType);
        if (picked) {
          map.dragging.enable();
          setExtendTarget(picked);
          return;
        }
        setText(facilityReadout, extendTarget ? "고른 노선의 끝점에서 드래그하세요" : "연장할 노선을 목록이나 지도에서 먼저 고르세요");
        map.dragging.enable();
        return;
      }
    } else {
    const extension = findNearestRouteEndpoint(point, 56, selectedRouteId);
    if (!extension) {
      setText(facilityReadout, "노선 끝점을 누른 뒤 드래그하세요");
      return;
    }
    activeExtension = extension;
    selectRoute(extension.routeId, false);
    const targetRoute = networkState.routes.find((route) => route.id === extension.routeId);
    if (targetRoute) showRouteSettingsTarget(targetRoute, "actual");
    }
  }
  if (activeTool === "branch") {
    // 분기는 기획 모드에서만 한다. 계획 노선 위면 계획 노선의 분기, 운영 노선 위면 분기점 방식의 운영 노선 분기를 기획안에 넣는다.
    const plannedSnap = planningMode ? findNearestPlannedRoutePoint(point) : null;
    const actualSnapForBranch = planningMode ? findNearestRoutePoint(point, selectedRouteId ?? undefined) : null;
    const usePlannedBranch = Boolean(
      plannedSnap && plannedSnap.distancePx <= 56 && !pendingBranchJunction &&
      (!actualSnapForBranch || actualSnapForBranch.distancePx > 34 || plannedSnap.distancePx <= actualSnapForBranch.distancePx),
    );
    if (usePlannedBranch && plannedSnap) {
      activatePlanOfPlannedRoute(plannedSnap.route.id);
      activePlanningBranch = { routeId: plannedSnap.route.id, junction: map.latLngToContainerPoint(plannedSnap.latLng), junctionLatLng: plannedSnap.latLng, color: plannedSnap.route.color };
      selectedColor = plannedSnap.route.color;
      showRouteSettingsTarget(plannedSnap.route, "planned");
    } else {
    const snap = findNearestRoutePoint(point, selectedRouteId ?? undefined);
    if (!snap || snap.distancePx > 34) {
      setText(facilityReadout, "분기할 노선 위에서 드래그를 시작하세요");
      return;
    }
    const station = findNearestStation(point, 30);
    const stationOnRoute = station?.connectedRouteIds.includes(snap.route.id) ? station : null;
    const existingJunction = (snap.route.nodes ?? [])
      .filter((node) => node.kind === "branch")
      .map((node) => ({ node, distance: point.distanceTo(map.latLngToContainerPoint(L.latLng(...node.position))) }))
      .filter((item) => item.distance <= 30)
      .sort((a, b) => a.distance - b.distance)[0]?.node;
    const preparedJunction =
      pendingBranchJunction?.targetLineId === snap.route.id &&
      point.distanceTo(map.latLngToContainerPoint(L.latLng(pendingBranchJunction.position.lat, pendingBranchJunction.position.lng))) <= 36
        ? pendingBranchJunction
        : null;
    if (!stationOnRoute && !existingJunction && !preparedJunction) {
      const segmentMatch = findRouteSegmentAtPoint(snap.route, point);
      if (!segmentMatch) {
        setText(facilityReadout, "분기점을 만들 선로 구간을 찾을 수 없습니다.");
        return;
      }
      const junction = createJunctionBlueprint({
        id: createId("junction-blueprint"),
        targetLineId: snap.route.id,
        sourceSegmentId: segmentMatch.segment.id,
        position: { lat: segmentMatch.latLng.lat, lng: segmentMatch.latLng.lng },
        splitRatio: segmentMatch.splitRatio,
        createsStation: false,
      });
      openDecisionDialog(
        "이 선로 위치에 분기점을 만들까요?",
        "분기점을 먼저 만든 뒤, 그 자리에서 지선 경로를 드래그합니다. 역은 자동으로 생기지 않습니다.",
        "분기점 만들기",
        () => {
          pendingBranchJunction = junction;
          mapLayers.clear("edit-guide");
          L.circleMarker(L.latLng(junction.position.lat, junction.position.lng), {
            radius: 12, color: "#ffffff", weight: 3, fillColor: snap.route.color,
            fillOpacity: 0.75, dashArray: "4 3", interactive: false, pane: "mapGuidePane",
          }).addTo(editGuideLayer);
          setText(facilityReadout, "생성할 분기점에서 지선 종점까지 드래그하세요");
        },
      );
      return;
    }
    const junctionLatLng = preparedJunction
      ? L.latLng(preparedJunction.position.lat, preparedJunction.position.lng)
      : existingJunction
        ? L.latLng(...existingJunction.position)
        : L.latLng(...stationOnRoute!.position);
    pendingBranchJunction = null;
    selectRoute(snap.route.id, false);
    showRouteSettingsTarget(snap.route, "actual");
    activeBranch = {
      routeId: snap.route.id,
      junction: map.latLngToContainerPoint(junctionLatLng),
      junctionLatLng,
      junctionBlueprint: preparedJunction ?? undefined,
    };
    }
  }
  if (activeTool === "reconnect") {
    const repair = findNearestRepairEndpoint(point, 36);
    if (!repair) {
      setText(facilityReadout, "붉은 수정 지점에서 시작하세요");
      return;
    }
    activeRepair = repair;
  }
  const sourceLineId =
    activeExtension?.routeId ??
    activePlanningContinuation?.actualRouteId ??
    activePlanningContinuation?.plannedRouteId ??
    activeBranch?.routeId ??
    activePlanningBranch?.routeId;
  routePlanningController.beginDrawing({
    sourceEntityId: sourceLineId,
    sourceLineId: activePlanningContinuation?.actualRouteId ?? activeExtension?.routeId ?? activeBranch?.routeId,
    sourceBlueprintId: activePlanningContinuation?.plannedRouteId ?? activePlanningBranch?.routeId,
  });
  activePointerId = event.pointerId;
  updateRouteDrawingHudProximity(event.clientY);
  rawDrawPoints = activeExtension
    ? [activeExtension.endpoint]
    : activeRepair
      ? [activeRepair.start, point]
      : activeBranch
        ? [activeBranch.junction]
        : activePlanningBranch
          ? [activePlanningBranch.junction]
        : activePlanningContinuation
          ? [activePlanningContinuation.anchor]
          : [point];
  captureDrawingPointer(event.pointerId);
  mapLayers.clear("construction-preview");

  if (activeTool === "route" || activeTool === "extend" || activeTool === "reconnect" || activeTool === "branch") {
    const color = activeExtension
      ? getRouteColor(activeExtension.routeId)
      : activeRepair
        ? getRouteColor(activeRepair.routeId)
        : activeBranch
          ? getRouteColor(activeBranch.routeId)
          : activePlanningBranch
            ? activePlanningBranch.color
          : activePlanningContinuation?.color ?? selectedColor;
    previewPolyline = L.polyline(rawDrawPoints.map((screenPoint) => map.containerPointToLatLng(screenPoint)), routeStyle(color, 7, 0.92)).addTo(previewLayer);
  } else {
    previewPolygon = L.polygon([map.containerPointToLatLng(point)], {
      color: themeTokenColor("--signal-caution", "#F2BE00"),
      fillColor: themeTokenColor("--signal-caution", "#F2BE00"),
      fillOpacity: 0.2,
      weight: 2,
      interactive: false,
    }).addTo(previewLayer);
  }
}

function onPointerMove(event: PointerEvent) {
  if (toolTouches.has(event.pointerId)) {
    if (navigatingWithTouches) return;
    const start = pendingToolTouch;
    if (start) {
      if (["station", "transfer", "expressStop"].includes(activeTool) ||
          Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) return;
      pendingToolTouch = null;
      beginToolPointer(start);
    }
  }
  if (activeTool === "pan") {
    mapSelectionGestureController.move(event.pointerId, event.pointerType, containerPointFromEvent(event));
    return;
  }
  if (event.pointerId !== activePointerId) return;
  event.preventDefault();
  const point = containerPointFromEvent(event);
  if (activeTool === "edit" && activeHandleMove) {
    const preview = moveRouteControlPoint(activeHandleMove.originalCoordinates, activeHandleMove.coordinateIndex, map.containerPointToLatLng(point));
    handlePreviewCoordinates = preview;
    mapLayers.clear("construction-preview");
    L.polyline(
      preview.map(([lat, lng]) => L.latLng(lat, lng)),
      routeStyle(getRouteColor(activeHandleMove.routeId), 8, 0.95),
    ).addTo(previewLayer);
    updateEditCostPreview(activeHandleMove.routeId, preview);
    stageLiveEditDraft(activeHandleMove, preview);
    return;
  }
  const isEraserStroke = activeTool === "eraser";
  if (activeTool !== "route" && activeTool !== "extend" && activeTool !== "reconnect" && activeTool !== "branch" && activeTool !== "merge" && activeTool !== "depot" && !isEraserStroke) return;
  const lastPoint = rawDrawPoints[rawDrawPoints.length - 1];
  if (point.distanceTo(lastPoint) < 5) return;
  rawDrawPoints.push(point);
  routePlanningController.updateDraftCoordinates(() => rawDrawPoints.map((screenPoint) => {
    const coordinate = map.containerPointToLatLng(screenPoint);
    return { lat: coordinate.lat, lng: coordinate.lng };
  }));

  if ((activeTool === "route" || activeTool === "extend" || activeTool === "reconnect" || activeTool === "branch" || activeTool === "merge") && previewPolyline) {
    const smoothed = smoothScreenPoints(rawDrawPoints);
    previewPolyline.setLatLngs(smoothed.map((screenPoint) => map.containerPointToLatLng(screenPoint)));
    updateLiveConstructionDraft(smoothed);
  }
  if (isEraserStroke && previewPolyline) {
    previewPolyline.setLatLngs(rawDrawPoints.map((screenPoint) => map.containerPointToLatLng(screenPoint)));
  }
  if (activeTool === "depot" && previewPolygon) {
    const polygonPoints = smoothScreenPoints(rawDrawPoints);
    previewPolygon.setLatLngs(polygonPoints.map((screenPoint) => map.containerPointToLatLng(screenPoint)));
    updateDepotPreviewConnection(polygonPoints);
    updateLiveDepotDraft(polygonPoints);
  }
}

function pointerTargetsMap(event: PointerEvent) {
  return event.target instanceof Node && mapContainer.contains(event.target);
}

function captureDrawingPointer(pointerId: number) {
  try {
    mapContainer.setPointerCapture(pointerId);
  } catch {
    // Some Android WebViews can reject capture while their gesture recognizer
    // is changing state. Window-level fallbacks keep the stroke continuous.
  }
}

function releaseDrawingPointer(pointerId: number | null) {
  if (pointerId === null) return;
  try {
    if (mapContainer.hasPointerCapture(pointerId)) mapContainer.releasePointerCapture(pointerId);
  } catch {
    // Pointer capture may already have been released by the browser.
  }
}

function onWindowPointerMove(event: PointerEvent) {
  if ((!toolTouches.has(event.pointerId) && event.pointerId !== activePointerId) || pointerTargetsMap(event)) return;
  onPointerMove(event);
}

function onWindowPointerUp(event: PointerEvent) {
  if ((!toolTouches.has(event.pointerId) && event.pointerId !== activePointerId) || pointerTargetsMap(event)) return;
  onPointerUp(event);
}

function onWindowPointerCancel(event: PointerEvent) {
  if ((!toolTouches.has(event.pointerId) && event.pointerId !== activePointerId) || pointerTargetsMap(event)) return;
  onPointerCancel(event);
}

function onPointerCancel(event: PointerEvent) {
  if (toolTouches.delete(event.pointerId)) {
    pendingToolTouch = null;
    if (!toolTouches.size) navigatingWithTouches = false;
    if (activePointerId === null) map.dragging.enable();
  }
  if (activeTool === "pan") {
    mapSelectionGestureController.cancel(event.pointerId);
    return;
  }
  if (event.pointerId !== activePointerId) return;
  updateRouteDrawingHudProximity(event.clientY);
  event.preventDefault();
  cancelActiveDrawing();
}

function onPointerUp(event: PointerEvent) {
  if (toolTouches.delete(event.pointerId)) {
    if (navigatingWithTouches) {
      if (!toolTouches.size) {
        navigatingWithTouches = false;
        map.dragging.enable();
      }
      return;
    }
    const start = pendingToolTouch;
    pendingToolTouch = null;
    if (start && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) beginToolPointer(start);
    if (activePointerId === null) map.dragging.enable();
  }
  if (activeTool === "pan") {
    const result = mapSelectionGestureController.end(event.pointerId);
    if (result?.shouldSelect) {
      handleUnifiedMapSelection(containerPointFromEvent(event), result.pointerType);
    }
    return;
  }
  if (event.pointerId !== activePointerId) return;
  event.preventDefault();
  resetRouteDrawingHudProximity();
  if (activeTool === "edit" && activeHandleMove) {
    const handle = activeHandleMove;
    const preview = handlePreviewCoordinates;
    releaseDrawingPointer(activePointerId);
    activePointerId = null;
    activeHandleMove = null;
    handlePreviewCoordinates = null;
    mapLayers.clear("construction-preview");
    map.dragging.enable();
    if (preview) stageEditDraft(handle, preview);
    if (constructionDraft) map.dragging.enable();
    return;
  }
  // pointermove can lag behind pointerup on touch devices. Always preserve the
  // actual release coordinate so endpoint snapping uses where the user lifted
  // their finger, not the previous sampled move position.
  const releasePoint = containerPointFromEvent(event);
  if (rawDrawPoints.length === 0 || releasePoint.distanceTo(rawDrawPoints.at(-1)!) >= 1) {
    rawDrawPoints.push(releasePoint);
  }
  const finishedPoints = smoothScreenPoints(rawDrawPoints);
  const extension = activeExtension;
  const repair = activeRepair;
  const branch = activeBranch;
  const planningBranch = activePlanningBranch;
  const connectionSource = activeConnectionSource;
  releaseDrawingPointer(activePointerId);
  activePointerId = null;
  activeExtension = null;
  activeRepair = null;
  activeBranch = null;
  activePlanningBranch = null;
  activeConnectionSource = null;
  rawDrawPoints = [];
  mapLayers.clear("construction-preview");
  if (activeTool !== "merge") {
    routePlanningController.finishDrawing(() => finishedPoints.map((screenPoint) => {
      const coordinate = map.containerPointToLatLng(screenPoint);
      return { lat: coordinate.lat, lng: coordinate.lng };
    }));
  }

  if (activeTool === "eraser") finishEraserStroke(finishedPoints);
  if (activeTool === "route" || activeTool === "extend") finishRouteDrawing(finishedPoints, extension);
  if (activeTool === "reconnect") finishRepairDrawing(finishedPoints, repair);
  if (activeTool === "branch") {
    if (planningBranch) finishPlanningBranchDrawing(finishedPoints, planningBranch);
    else finishBranchDrawing(finishedPoints, branch);
  }
  if (activeTool === "merge") finishConnectionDrawing(finishedPoints, connectionSource);
  if (activeTool === "depot") finishDepotDrawing(finishedPoints);
  activePlanningContinuation = null;
  if (constructionDraft) map.dragging.enable();
}

function beginEraserStroke(event: PointerEvent, point: L.Point) {
  activePointerId = event.pointerId;
  rawDrawPoints = [point];
  map.dragging.disable();
  captureDrawingPointer(event.pointerId);
  mapLayers.clear("construction-preview");
  previewPolyline = L.polyline([map.containerPointToLatLng(point)], {
    color: themeTokenColor("--signal-danger", "#C8242C"),
    weight: eraserRadiusPx * 2,
    opacity: 0.52,
    dashArray: "2 8",
    lineCap: "round",
    interactive: false,
  }).addTo(previewLayer);
  setText(facilityReadout, planningMode ? "지울 계획 시설을 가로질러 드래그하세요" : "철거할 건설 시설을 가로질러 드래그하세요");
}

// 철거 검토가 열려 있는 동안 실제로 철거되는 노선 구간·역·기지를 지도에 강조한다.
const demolitionRangeLayer = L.layerGroup().addTo(map);

// 인쇄 지도의 "철거 예정" 표기: 대상 노선을 바탕색으로 흐리게 덮고 가는 위험색 점선을 얹는다.
// 역은 작은 ✕ 표식, 기지는 점선 경계. 색만이 아니라 점선·✕ 모양으로도 철거 대상임을 알린다.
// 굵기는 노선 렌더러(lineRenderer)의 확대 단계별 굵기에 맞춘다. 멀리서 볼 때 노선보다 굵은 띠가 생기지 않게 한다.
const demolitionStyleByLod = {
  // 멀리서는 역 기호를 그리지 않으므로 ✕ 표식도 두지 않는다(mark 0).
  overview: { cover: 7, dash: 2, dashArray: "4 4", mark: 0 },
  district: { cover: 10, dash: 2.5, dashArray: "6 5", mark: 14 },
  build: { cover: 14, dash: 3, dashArray: "8 6", mark: 18 },
} as const;
let demolitionTargetsShown: DemolitionTargets | null = null;

function showDemolitionTargets(targets: DemolitionTargets) {
  demolitionTargetsShown = targets;
  demolitionRangeLayer.clearLayers();
  const style = demolitionStyleByLod[getLodMode(map.getZoom())];
  const danger = themeTokenColor("--signal-danger", "#C8242C");
  const ground = themeTokenColor("--surface-0", "#FFFFFF");
  for (const segment of targets.segments) {
    L.polyline(segment, { color: ground, weight: style.cover, opacity: 0.72, lineCap: "butt", lineJoin: "round", interactive: false, pane: "mapGuidePane" }).addTo(demolitionRangeLayer);
    L.polyline(segment, { color: danger, weight: style.dash, opacity: 1, dashArray: style.dashArray, lineCap: "butt", lineJoin: "round", interactive: false, pane: "mapGuidePane" }).addTo(demolitionRangeLayer);
  }
  for (const polygon of targets.depots) {
    L.polygon(polygon, { color: danger, weight: 2, dashArray: "6 4", fillColor: danger, fillOpacity: 0.08, interactive: false, pane: "mapGuidePane" }).addTo(demolitionRangeLayer);
  }
  if (style.mark === 0) return;
  const half = style.mark / 2;
  const mark = L.divIcon({ className: `game-demolish-mark game-demolish-mark--${style.mark}`, html: "<span aria-hidden=\"true\">✕</span>", iconSize: [style.mark, style.mark], iconAnchor: [half, half] });
  for (const position of targets.stations) {
    L.marker(position, { icon: mark, interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(demolitionRangeLayer);
  }
}

map.on("zoomend", () => {
  if (demolitionTargetsShown && demolitionRangeLayer.getLayers().length > 0) showDemolitionTargets(demolitionTargetsShown);
});

function clearDemolitionRange() {
  demolitionTargetsShown = null;
  demolitionRangeLayer.clearLayers();
}

/** 노선별 철거 구간 번호를 지도 좌표 구간 목록으로 바꾼다. */
function demolitionSegments(routes: ReadonlyArray<{ id: string; coordinates: ReadonlyArray<[number, number]> }>, routeHits: Map<string, Set<number>>) {
  const segments: Array<Array<[number, number]>> = [];
  for (const [routeId, hits] of routeHits) {
    const route = routes.find((item) => item.id === routeId);
    if (!route) continue;
    for (const index of hits) {
      const pair = route.coordinates.slice(index, index + 2);
      if (pair.length === 2) segments.push(pair);
    }
  }
  return segments;
}

function finishEraserStroke(points: L.Point[]) {
  if (points.length < 2) {
    if (points[0]) selectDeletePoint(points[0]);
    return;
  }
  if (planningMode) requestPlannedAssetsErase(points);
  else requestBuiltAssetsErase(points);
}

function strokeTouchesSegment(stroke: L.Point[], start: L.Point, end: L.Point, radiusPx: number) {
  if (stroke.length === 1) return pointLineDistance(stroke[0], start, end) <= radiusPx;
  for (let index = 1; index < stroke.length; index += 1) {
    const brushStart = stroke[index - 1];
    const brushEnd = stroke[index];
    if (segmentsIntersect(brushStart, brushEnd, start, end)) return true;
    if (
      pointLineDistance(start, brushStart, brushEnd) <= radiusPx ||
      pointLineDistance(end, brushStart, brushEnd) <= radiusPx ||
      pointLineDistance(brushStart, start, end) <= radiusPx ||
      pointLineDistance(brushEnd, start, end) <= radiusPx
    ) return true;
  }
  return false;
}

function strokeTouchesPoint(stroke: L.Point[], point: L.Point, radiusPx: number) {
  if (stroke.some((item) => item.distanceTo(point) <= radiusPx)) return true;
  for (let index = 1; index < stroke.length; index += 1) {
    if (pointLineDistance(point, stroke[index - 1], stroke[index]) <= radiusPx) return true;
  }
  return false;
}

function strokeTouchesPolygon(stroke: L.Point[], polygon: L.Point[], radiusPx: number) {
  if (polygon.length < 3) return false;
  if (stroke.some((point) => pointInPolygon(point, polygon))) return true;
  for (let index = 0; index < polygon.length; index += 1) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    if (strokeTouchesSegment(stroke, start, end, radiusPx)) return true;
  }
  return false;
}

function findHitCoordinateSegments(coordinates: Array<[number, number]>, stroke: L.Point[], radiusPx: number) {
  const hits = new Set<number>();
  for (let index = 1; index < coordinates.length; index += 1) {
    const start = map.latLngToContainerPoint(L.latLng(...coordinates[index - 1]));
    const end = map.latLngToContainerPoint(L.latLng(...coordinates[index]));
    if (strokeTouchesSegment(stroke, start, end, radiusPx)) hits.add(index - 1);
  }
  return hits;
}

function groupKeptSegmentIndices(segmentCount: number, removed: Set<number>) {
  const groups: number[][] = [];
  let current: number[] = [];
  for (let index = 0; index < segmentCount; index += 1) {
    if (removed.has(index)) {
      if (current.length > 0) groups.push(current);
      current = [];
    } else {
      current.push(index);
    }
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

function getPlannedEraseSelection(plan: ConstructionPlan, stroke: L.Point[]) {
  const radius = eraserRadiusPx + 8;
  const routeHits = new Map<string, Set<number>>();
  for (const route of plan.routes) {
    const rawHits = findHitCoordinateSegments(route.coordinates, stroke, radius);
    const removableHits = new Set(Array.from(rawHits).filter((index) => {
      const segment = route.segments[index];
      return segment && !route.completedSegmentIds.includes(segment.id);
    }));
    if (removableHits.size > 0) routeHits.set(route.id, removableHits);
  }
  const stationIds = new Set(
    plan.stations
      .filter((station) => !station.completed && strokeTouchesPoint(stroke, map.latLngToContainerPoint(L.latLng(...station.position)), radius + 4))
      .map((station) => station.id),
  );
  const depotIds = new Set(
    plan.depots
      .filter((depot) => !depot.completed && strokeTouchesPolygon(stroke, depot.polygon.map((point) => map.latLngToContainerPoint(L.latLng(...point))), radius))
      .map((depot) => depot.id),
  );
  return { routeHits, stationIds, depotIds };
}

function requestPlannedAssetsErase(points: L.Point[]) {
  const plan = getActivePlan(false);
  if (!plan) {
    setText(facilityReadout, "삭제할 기획안이 없습니다");
    return;
  }
  const selection = getPlannedEraseSelection(plan, points);
  const segmentCount = Array.from(selection.routeHits.values()).reduce((sum, hits) => sum + hits.size, 0);
  if (segmentCount + selection.stationIds.size + selection.depotIds.size === 0) {
    setText(facilityReadout, "드래그 범위에 삭제할 계획 시설이 없습니다");
    return;
  }
  const lengthKm = Array.from(selection.routeHits).reduce((sum, [routeId, hits]) => {
    const route = plan.routes.find((item) => item.id === routeId);
    if (!route) return sum;
    return sum + Array.from(hits).reduce((routeSum, index) => routeSum + (route.segments[index]?.lengthKm ?? 0), 0);
  }, 0);
  openDemolitionReview({
    planning: true,
    routeCount: selection.routeHits.size,
    segmentCount,
    stationCount: selection.stationIds.size,
    depotCount: selection.depotIds.size,
    lengthKm,
    refund: 0,
    description: "드래그 범위의 계획 시설만 삭제합니다. 이미 건설된 계획 항목은 그대로 유지됩니다.",
    confirmLabel: "계획 삭제 확정",
    confirm: () => erasePlannedAssets(plan.id, selection),
    targets: {
      segments: demolitionSegments(plan.routes, selection.routeHits),
      stations: plan.stations.filter((station) => selection.stationIds.has(station.id)).map((station) => station.position),
      depots: plan.depots.filter((depot) => selection.depotIds.has(depot.id)).map((depot) => depot.polygon),
    },
  });
}

function erasePlannedAssets(
  planId: string,
  selection: { routeHits: Map<string, Set<number>>; stationIds: Set<string>; depotIds: Set<string> },
) {
  const plan = constructionState.plans.find((item) => item.id === planId);
  if (!plan) return;
  pushHistory();
  const replacements = new Map<string, PlannedRoute[]>();
  const nextRoutes = plan.routes.flatMap((route) => {
    const hits = selection.routeHits.get(route.id);
    if (!hits?.size) return [route];
    const sections = groupKeptSegmentIndices(route.segments.length, hits).map((group, groupIndex) => {
      const first = group[0];
      const last = group[group.length - 1];
      const segments = route.segments.slice(first, last + 1);
      const coordinates = segments.flatMap((segment, index) => index === 0 ? segment.coordinates : segment.coordinates.slice(1));
      return createPlannedRouteSection(
        route,
        groupIndex === 0 ? route.id : createId("planned-route"),
        groupIndex === 0 ? route.name : `${route.name} 분리 ${groupIndex + 1}`,
        coordinates,
        segments,
      );
    });
    replacements.set(route.id, sections);
    return sections;
  });
  const nextStations = plan.stations
    .filter((station) => !selection.stationIds.has(station.id))
    .map((station) => {
      let plannedRouteIds = [...station.plannedRouteIds];
      for (const [oldRouteId, sections] of replacements) {
        if (!plannedRouteIds.includes(oldRouteId)) continue;
        plannedRouteIds = plannedRouteIds.filter((id) => id !== oldRouteId);
        const nearSections = sections
          .map((section) => ({ id: section.id, distance: distanceToCoordinatesMeters(L.latLng(...station.position), section.coordinates) }))
          .filter((item) => item.distance <= 75)
          .sort((a, b) => a.distance - b.distance);
        if (nearSections[0]) plannedRouteIds.push(nearSections[0].id);
      }
      return { ...station, plannedRouteIds: Array.from(new Set(plannedRouteIds)) };
    })
    .filter((station) => station.completed || station.plannedRouteIds.length > 0 || station.actualRouteIds.length > 0);
  const remainingStationIds = new Set(nextStations.map((station) => station.id));
  const nextDepots = plan.depots
    .filter((depot) => !selection.depotIds.has(depot.id))
    .map((depot) => {
      let routeIds = [...depot.connectedPlannedRouteIds];
      for (const [oldRouteId, sections] of replacements) {
        if (!routeIds.includes(oldRouteId)) continue;
        routeIds = routeIds.filter((id) => id !== oldRouteId);
        const polygon = depot.polygon.map(([lat, lng]) => L.latLng(lat, lng));
        routeIds.push(...sections.filter((section) => section.coordinates.some(([lat, lng]) => polygon.some((point) => map.distance(point, L.latLng(lat, lng)) <= 45))).map((section) => section.id));
      }
      return { ...depot, connectedPlannedRouteIds: Array.from(new Set(routeIds)) };
    });
  updatePlan(planId, (item) => ({
    ...item,
    routes: nextRoutes,
    stations: nextStations,
    depots: nextDepots,
    transfers: item.transfers.filter((transfer) => {
      const plannedCount = transfer.stationIds.filter((id) => remainingStationIds.has(id)).length;
      return transfer.completed || plannedCount + (transfer.actualStationIds?.length ?? 0) >= 2;
    }),
  }));
  selectedPlannedStationIds = selectedPlannedStationIds.filter((id) => remainingStationIds.has(id));
  redoStack = [];
  requestStateSave("immediate");
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  showToast("드래그 범위의 계획 시설을 삭제했습니다.");
  playFeedback("demolish");
}

function getBuiltEraseSelection(stroke: L.Point[]) {
  const radius = eraserRadiusPx + 8;
  const routeHits = new Map<string, Set<number>>();
  for (const route of networkState.routes) {
    const hits = findHitCoordinateSegments(route.coordinates, stroke, radius);
    if (hits.size > 0) routeHits.set(route.id, hits);
  }
  const stationIds = new Set(
    networkState.stations
      .filter((station) => strokeTouchesPoint(stroke, map.latLngToContainerPoint(L.latLng(...station.position)), radius + 4))
      .flatMap((station) => getStationManagerMembers(station).map((member) => member.id)),
  );
  const depotIds = new Set(
    networkState.depots
      .filter((depot) => strokeTouchesPolygon(stroke, depot.polygon.map((point) => map.latLngToContainerPoint(L.latLng(...point))), radius))
      .map((depot) => depot.id),
  );
  return { routeHits, stationIds, depotIds };
}

function requestBuiltAssetsErase(points: L.Point[]) {
  const selection = getBuiltEraseSelection(points);
  const segmentCount = Array.from(selection.routeHits.values()).reduce((sum, hits) => sum + hits.size, 0);
  if (segmentCount + selection.stationIds.size + selection.depotIds.size === 0) {
    setText(facilityReadout, "드래그 범위에 철거할 건설 시설이 없습니다");
    return;
  }
  const lengthKm = Array.from(selection.routeHits).reduce((sum, [routeId, hits]) => {
    const route = networkState.routes.find((item) => item.id === routeId);
    if (!route) return sum;
    return sum + Array.from(hits).reduce((routeSum, index) => {
      const pair = route.coordinates.slice(index, index + 2).map(([lat, lng]) => L.latLng(lat, lng));
      return routeSum + calculateLengthKmPrecise(pair);
    }, 0);
  }, 0);
  openDemolitionReview({
    planning: false,
    routeCount: selection.routeHits.size,
    segmentCount,
    stationCount: selection.stationIds.size,
    depotCount: selection.depotIds.size,
    lengthKm,
    refund: Math.round(lengthKm * baseCostPerKm * 0.35),
    description: "드래그 범위의 실제 건설 시설을 철거합니다. 환승역은 관리상 하나의 역으로 함께 처리됩니다.",
    confirmLabel: "철거 확정",
    confirm: () => demolishBuiltAssets(selection),
    targets: {
      segments: demolitionSegments(networkState.routes, selection.routeHits),
      stations: networkState.stations.filter((station) => selection.stationIds.has(station.id)).map((station) => station.position),
      depots: networkState.depots.filter((depot) => selection.depotIds.has(depot.id)).map((depot) => depot.polygon),
    },
  });
}

function demolishBuiltAssets(selection: { routeHits: Map<string, Set<number>>; stationIds: Set<string>; depotIds: Set<string> }) {
  pushHistory();
  const oldRoutes = new Map(networkState.routes.map((route) => [route.id, route]));
  const replacements = new Map<string, RouteLine[]>();
  let removedLength = 0;
  networkState.routes = networkState.routes.flatMap((route) => {
    const hits = selection.routeHits.get(route.id);
    if (!hits?.size) return [route];
    removedLength += Array.from(hits).reduce((sum, index) => {
      const coordinates = route.coordinates.slice(index, index + 2).map(([lat, lng]) => L.latLng(lat, lng));
      return sum + calculateLengthKmPrecise(coordinates);
    }, 0);
    const groups = groupKeptSegmentIndices(route.coordinates.length - 1, hits);
    const sections = groups.map((group, groupIndex) => {
      const coordinates = route.coordinates.slice(group[0], group[group.length - 1] + 2);
      const lengthKm = Math.round(calculateLengthKmPrecise(coordinates.map(([lat, lng]) => L.latLng(lat, lng))) * 10) / 10;
      return rebuildRouteGraph({
        ...route,
        id: groupIndex === 0 ? route.id : createId("route"),
        name: groupIndex === 0 ? route.name : `${route.name} 분리 ${groupIndex + 1}`,
        coordinates,
        lengthKm,
        constructionCost: Math.round(route.constructionCost * (lengthKm / Math.max(route.lengthKm, 0.1))),
        disabledSegments: [],
        branches: [],
      });
    });
    replacements.set(route.id, sections);
    return sections;
  });
  networkState.stations = networkState.stations
    .filter((station) => !selection.stationIds.has(station.id))
    .map((station) => {
      let connectedRouteIds = [...station.connectedRouteIds];
      for (const [oldRouteId, sections] of replacements) {
        if (!connectedRouteIds.includes(oldRouteId)) continue;
        connectedRouteIds = connectedRouteIds.filter((id) => id !== oldRouteId);
        const nearSections = sections
          .map((section) => ({ id: section.id, distance: distanceToCoordinatesMeters(L.latLng(...station.position), section.coordinates) }))
          .filter((item) => item.distance <= 75)
          .sort((a, b) => a.distance - b.distance);
        if (nearSections[0]) connectedRouteIds.push(nearSections[0].id);
      }
      return { ...station, connectedRouteIds: Array.from(new Set(connectedRouteIds)) };
    })
    .filter((station) => station.connectedRouteIds.length > 0);
  const stationIds = new Set(networkState.stations.map((station) => station.id));
  networkState.depots = networkState.depots
    .filter((depot) => !selection.depotIds.has(depot.id))
    .map((depot) => {
      let routeIds = [...depot.connectedRouteIds];
      for (const [oldRouteId, sections] of replacements) {
        if (!routeIds.includes(oldRouteId)) continue;
        routeIds = routeIds.filter((id) => id !== oldRouteId);
        routeIds.push(...sections.filter((section) => depotTouchesRoute(depot, section)).map((section) => section.id));
      }
      return { ...depot, connectedRouteIds: Array.from(new Set(routeIds)) };
    });
  const depotIds = new Set(networkState.depots.map((depot) => depot.id));
  operationsState.fleets = operationsState.fleets.flatMap((fleet) => {
    const sections = replacements.get(fleet.routeId);
    if (!sections) return [fleet];
    return sections[0] ? [{ ...fleet, routeId: sections[0].id }] : [];
  });
  operationsState.expressConfigs = operationsState.expressConfigs.flatMap((config) => {
    const sections = replacements.get(config.routeId);
    if (!sections) return [{ ...config, stopStationIds: config.stopStationIds.filter((id) => stationIds.has(id)) }];
    return sections[0] ? [{ ...config, routeId: sections[0].id, stopStationIds: config.stopStationIds.filter((id) => networkState.stations.find((station) => station.id === id)?.connectedRouteIds.includes(sections[0].id)) }] : [];
  });
  constructionState.replaceProjects(constructionState.projects
    .map((project) => ({
      ...project,
      routeIds: project.routeIds.flatMap((id) => replacements.has(id) ? replacements.get(id)!.map((route) => route.id) : oldRoutes.has(id) ? [id] : []),
      stationIds: project.stationIds.filter((id) => stationIds.has(id)),
      depotIds: project.depotIds.filter((id) => depotIds.has(id)),
    }))
    .filter((project) => project.routeIds.length > 0 || project.stationIds.length > 0 || project.depotIds.length > 0));
  cleanupTransferData();
  synchronizeGraphReferences();
  const refund = Math.round(removedLength * baseCostPerKm * 0.35);
  financeState.economy = { ...financeState.economy, cash: financeState.economy.cash + refund, constructionSpent: Math.max(0, financeState.economy.constructionSpent - refund) };
  if (selectedStationManagerId && !stationIds.has(selectedStationManagerId)) closeStationManager();
  if (selectedDepotManagerId && !depotIds.has(selectedDepotManagerId)) fleetOperations.closeDepotManager();
  if (selectedRouteId && !networkState.routes.some((route) => route.id === selectedRouteId)) selectedRouteId = networkState.routes[0]?.id ?? null;
  redoStack = [];
  requestStateSave("immediate");
  requestUpdate("network-structure", selectedRouteId ?? undefined);
  showToast(`범위 안의 건설 시설을 철거했습니다${refund > 0 ? ` · ${formatCost(refund)} 환급` : ""}.`);
  playFeedback("demolish");
}

function findNearestStationAtPoint(point: L.Point, thresholdPx: number) {
  return networkState.stations
    .map((station) => ({ station, distancePx: point.distanceTo(map.latLngToContainerPoint(L.latLng(station.position[0], station.position[1]))) }))
    .filter((item) => item.distancePx <= thresholdPx)
    .sort((a, b) => a.distancePx - b.distancePx)[0]?.station;
}

function requestStationDemolition(station: Station) {
  const connectedRoutes = station.connectedRouteIds.map((id) => networkState.routes.find((route) => route.id === id)?.name).filter(Boolean);
  const memberIds = getStationManagerMembers(station).map((member) => member.id);
  openDemolitionReview({
    planning: false,
    routeCount: connectedRoutes.length,
    segmentCount: 0,
    stationCount: memberIds.length,
    depotCount: 0,
    lengthKm: 0,
    refund: 0,
    description: connectedRoutes.length > 0 ? `${connectedRoutes.join(", ")} 운행과 환승 연결에서 이 역을 제거합니다.` : "이 역의 환승 연결을 함께 정리합니다.",
    confirmLabel: memberIds.length > 1 ? "환승역 철거 확정" : "역 철거 확정",
    confirm: () => demolishStations(memberIds),
    targets: {
      segments: [],
      stations: networkState.stations.filter((item) => memberIds.includes(item.id)).map((item) => item.position),
      depots: [],
    },
  });
}

function demolishStations(stationIds: string[]) {
  const removedIds = new Set(stationIds);
  if (removedIds.size === 0) return;
  pushHistory();
  networkState.stations = networkState.stations.filter((station) => !removedIds.has(station.id));
  networkState.transfers = networkState.transfers.map((transfer) => ({ ...transfer, stationIds: transfer.stationIds.filter((id) => !removedIds.has(id)) }));
  operationsState.expressConfigs = operationsState.expressConfigs.map((config) => ({ ...config, stopStationIds: config.stopStationIds.filter((id) => !removedIds.has(id)) }));
  constructionState.replaceProjects(constructionState.projects
    .map((project) => ({ ...project, stationIds: project.stationIds.filter((id) => !removedIds.has(id)) }))
    .filter((project) => project.routeIds.length > 0 || project.stationIds.length > 0 || project.depotIds.length > 0));
  cleanupTransferData();
  redoStack = [];
  requestStateSave("immediate");
  requestUpdate("network-structure", selectedRouteId ?? undefined);
  showToast(`${removedIds.size}개 역을 철거했습니다.`);
  playFeedback("demolish");
}

function finishRouteDrawing(points: L.Point[], extension: RouteExtension | null = null) {
  const latLngs = combinePlanningContinuation(points.map((point) => map.containerPointToLatLng(point)));
  if (points.length < 2) {
    setText(selectedRouteName, "노선을 더 길게 그려주세요");
    return;
  }
  const plannedExtension = activePlanningContinuation?.actualRouteId
    ? { routeId: activePlanningContinuation.actualRouteId, atStart: activePlanningContinuation.atStart }
    : undefined;
  const plannedRouteExtension = activePlanningContinuation?.plannedRouteId
    ? { routeId: activePlanningContinuation.plannedRouteId, atStart: activePlanningContinuation.atStart }
    : undefined;
  stageRouteDraft(extension || activeTool === "extend" ? "extension" : "route", latLngs, {
    extension,
    plannedExtension,
    plannedRouteExtension,
  });
  playFeedback("select");
}

function finishBranchDrawing(points: L.Point[], branch: RouteBranchDraft | null) {
  if (!branch) return;
  const latLngs = points.map((point) => map.containerPointToLatLng(point));
  if (points.length < 2) {
    setText(facilityReadout, "분기를 더 길게 그려주세요");
    return;
  }
  stageRouteDraft("branch", latLngs, { branch });
  playFeedback("select");
}

function finishPlanningBranchDrawing(points: L.Point[], branch: PlanningBranchDraft | null) {
  if (!branch || points.length < 2) {
    setText(facilityReadout, "분기 계획을 더 길게 그려주세요");
    return;
  }
  const latLngs = points.map((point) => map.containerPointToLatLng(point));
  stageRouteDraft("branch", latLngs, { planningBranch: branch });
  playFeedback("select");
}

function finishRepairDrawing(points: L.Point[], repair: RouteRepair | null) {
  if (!repair) return;
  const lastPoint = points[points.length - 1];
  if (!lastPoint || lastPoint.distanceTo(repair.end) > 42) {
    setText(facilityReadout, "반대쪽 붉은 수정 지점까지 연결하세요");
    return;
  }
  const snappedPoints = [...points.slice(0, -1), repair.end];
  if (snappedPoints.length < 2 || polylinePixelLength(snappedPoints) < 24) {
    setText(facilityReadout, "수정 구간이 너무 짧음");
    return;
  }
  const latLngs = snappedPoints.map((point) => map.containerPointToLatLng(point));
  stageRouteDraft("repair", latLngs, { repair });
  playFeedback("select");
}

function finishDepotDrawing(points: L.Point[]) {
  if (points.length < 4 || polygonAreaPx(points) < 1200) {
    setText(facilityReadout, "기지 영역이 너무 작음");
    return;
  }
  const latLngs = closeLatLngRing(points.map((point) => map.containerPointToLatLng(point)));
  const connectedRouteIds = findRoutesNearPolygon(latLngs, 30);
  const connectedPlannedRouteIds = planningMode ? findPlannedRoutesNearPolygon(latLngs, 30) : [];
  stageDepotDraft(latLngs, connectedRouteIds, connectedPlannedRouteIds);
  playFeedback("select");
}

function prepareDraftAnalysis(analysis: ConstructionAnalysis) {
  if (!planningMode) return analysis;
  return {
    ...analysis,
    balanceAfter: financeState.economy.cash,
    warnings: analysis.warnings.filter((warning) => warning.code !== "insufficient-funds"),
  };
}

function stageRouteDraft(
  kind: Extract<ConstructionDraftKind, "route" | "extension" | "branch" | "repair">,
  points: LatLng[],
  context: {
    extension?: RouteExtension | null;
    plannedExtension?: { routeId: string; atStart: boolean };
    plannedRouteExtension?: { routeId: string; atStart: boolean };
    branch?: RouteBranchDraft | null;
    planningBranch?: PlanningBranchDraft | null;
    repair?: RouteRepair | null;
  },
) {
  const routeId =
    context.extension?.routeId ??
    context.plannedExtension?.routeId ??
    context.plannedRouteExtension?.routeId ??
    context.branch?.routeId ??
    context.planningBranch?.routeId ??
    context.repair?.routeId;
  const choices = constructionDraft?.kind === kind ? constructionDraft.analysis.riverCrossings : [];
  constructionDraft = {
    id: constructionDraft?.id ?? createId("draft"),
    kind,
    points,
    routeId,
    extension: context.extension,
    plannedExtension: context.plannedExtension,
    plannedRouteExtension: context.plannedRouteExtension,
    branch: context.branch,
    planningBranch: context.planningBranch,
    repair: context.repair,
    analysis: prepareDraftAnalysis(analyzeConstruction(kind, points, routeId, choices)),
  };
  renderConstructionDraft();
}

function stageDepotDraft(polygon: LatLng[], connectedRouteIds: string[], connectedPlannedRouteIds: string[] = []) {
  const areaHa = calculatePolygonAreaHa(polygon);
  const totalCost = Math.round(areaHa * 680 * cityConfigs[metaState.current.cityId].constructionMultiplier * difficultyConfigs[metaState.current.difficulty].costMultiplier);
  const warnings: ConstructionWarning[] = [];
  if (metaState.current.mode === "career" && totalCost > financeState.economy.cash)
    warnings.push({ code: "insufficient-funds", severity: "error", message: `자금이 ${formatCost(subsidizedCost(totalCost) - financeState.economy.cash)} 부족합니다.` });
  const regionWarning = constructionRegionWarning(polygon);
  if (regionWarning) warnings.push(regionWarning);
  const analysis: ConstructionAnalysis = {
    segments: [],
    lengthKm: 0,
    baseCost: totalCost,
    mountainLengthKm: 0,
    mountainCost: 0,
    riverCrossings: [],
    riverCost: 0,
    stationInstallCount: 0,
    depotConnected: connectedRouteIds.length > 0 || connectedPlannedRouteIds.length > 0,
    totalCost,
    balanceAfter: planningMode ? financeState.economy.cash : financeState.economy.cash - subsidizedCost(totalCost),
    durationDays: Math.max(45, Math.round(areaHa * 32)),
    warnings: planningMode
      ? warnings.filter((warning) => warning.code !== "insufficient-funds" && !(warning.code === "depot-unconnected" && connectedPlannedRouteIds.length > 0))
      : warnings,
  };
  constructionDraft = {
    id: constructionDraft?.kind === "depot" ? constructionDraft.id : createId("draft"),
    kind: "depot",
    points: polygon,
    polygon,
    connectedRouteIds,
    connectedPlannedRouteIds,
    analysis,
  };
  renderConstructionDraft();
}

function updateLiveConstructionDraft(points: L.Point[]) {
  const latLngs = points.map((point) => map.containerPointToLatLng(point));
  if (activeTool === "route") stageRouteDraft("route", combinePlanningContinuation(latLngs), {});
  if (activeTool === "extend")
    stageRouteDraft(
      "extension",
      planningMode ? combinePlanningContinuation(latLngs) : latLngs,
      planningMode && activePlanningContinuation?.actualRouteId
        ? { plannedExtension: { routeId: activePlanningContinuation.actualRouteId, atStart: activePlanningContinuation.atStart } }
        : planningMode && activePlanningContinuation?.plannedRouteId
          ? { plannedRouteExtension: { routeId: activePlanningContinuation.plannedRouteId, atStart: activePlanningContinuation.atStart } }
        : planningMode
          ? {}
          : { extension: activeExtension },
    );
  if (activeTool === "branch")
    stageRouteDraft("branch", latLngs, planningMode ? { planningBranch: activePlanningBranch } : { branch: activeBranch });
  if (activeTool === "reconnect") stageRouteDraft("repair", latLngs, { repair: activeRepair });
}

function updateLiveDepotDraft(points: L.Point[]) {
  if (points.length < 3) return;
  const polygon = closeLatLngRing(points.map((point) => map.containerPointToLatLng(point)));
  stageDepotDraft(polygon, findRoutesNearPolygon(polygon, 30), planningMode ? findPlannedRoutesNearPolygon(polygon, 30) : []);
}

function stageLiveEditDraft(handle: RouteHandleMove, coordinates: Array<[number, number]>) {
  const route = networkState.routes.find((item) => item.id === handle.routeId);
  if (!route) return;
  const points = coordinates.map(([lat, lng]) => L.latLng(lat, lng));
  const newLength = calculateLengthKmPrecise(points);
  const physicalDeltaCost = calculateEditCostDelta(newLength - route.lengthKm);
  const existingChoices = constructionDraft?.kind === "edit" ? constructionDraft.analysis.riverCrossings : [];
  const analysis = analyzeConstruction("edit", points, route.id, existingChoices);
  analysis.baseCost = physicalDeltaCost;
  analysis.totalCost = directBuildTotal(physicalDeltaCost + analysis.mountainCost + analysis.riverCost);
  analysis.balanceAfter = financeState.economy.cash - subsidizedCost(analysis.totalCost);
  analysis.durationDays = Math.max(7, Math.round(Math.abs(newLength - route.lengthKm) * baseConstructionDaysPerKm));
  if (metaState.current.mode === "career" && subsidizedCost(analysis.totalCost) > financeState.economy.cash)
    analysis.warnings.push({ code: "insufficient-funds", severity: "error", message: `자금이 ${formatCost(subsidizedCost(analysis.totalCost) - financeState.economy.cash)} 부족합니다.` });
  constructionDraft = {
    id: constructionDraft?.kind === "edit" ? constructionDraft.id : createId("draft"),
    kind: "edit",
    points,
    routeId: route.id,
    editHandle: handle,
    analysis,
  };
  renderConstructionPanel();
}

function stageEditDraft(handle: RouteHandleMove, coordinates: Array<[number, number]>) {
  stageLiveEditDraft(handle, coordinates);
  renderConstructionDraft();
}



function renderConstructionDraft() {
  renderConstructionPanel();
  renderConstructionDraftMap();
}

function renderConstructionPanel() {
  if (!constructionDraft || !constructionPreviewPanel) return;
  document.body.classList.add("construction-reviewing");
  const analysis = constructionDraft.analysis;
  constructionPreviewPanel.hidden = false;
  constructionPreviewPanel.dataset.reviewMode = planningMode ? "planning" : "construction";
  constructionPreviewPanel.dataset.reviewTool = constructionDraft.kind;
  setText(constructionPreviewKicker, planningMode ? "기획" : "공사");
  // 철거 검토가 제목을 바꾸므로 건설 쪽 검토도 열 때마다 종류에 맞는 제목을 다시 쓴다.
  const reviewTitles: Record<ConstructionDraftKind, string> = { route: "건설 검토", extension: "연장 검토", branch: "분기 검토", repair: "복구 검토", edit: "수정 검토", depot: "기지 검토" };
  setText(constructionPreviewTitle, reviewTitles[constructionDraft.kind]);
  const d = constructionDraft;
  const plannedTarget = d.plannedRouteExtension?.routeId ?? (d.kind === "route" ? replacingPlannedRouteId : null);
  const actualTarget = d.plannedExtension?.routeId ?? d.extension?.routeId ?? d.routeId;
  const targetName = (plannedTarget ? getActivePlan(false)?.routes.find(r => r.id === plannedTarget) : networkState.routes.find(r => r.id === actualTarget))?.name;
  const distance = analysis.lengthKm < 1 ? `${Math.round(analysis.lengthKm * 1000)}m` : `${analysis.lengthKm.toFixed(2)}km`;
  const isExtension = d.kind === "extension";
  const routeResult = isExtension ? `${targetName ?? "대상 노선"}에 ${distance} 연장`
    : d.kind === "route" ? `${targetName ? `${targetName} 경로 변경` : `${draftRouteName || "새 노선"} 신설`} · ${distance}` : "";
  if (routeResult) setText(constructionPreviewTitle, routeResult);
  // 공사 모드의 일반 안내 문장은 숨기고, 기획 모드에서는 자금이 차감되지 않는다는 결과만 알린다.
  setText(constructionPreviewSubtitle, planningMode ? "기획안에만 추가 · 자금 차감 없음" : "");
  if (constructionPreviewSubtitle) constructionPreviewSubtitle.hidden = !planningMode;
  setText(previewTotalCostLabel, planningMode ? "계획 예상비" : "예상 총비용");
  setText(previewBalanceLabel, planningMode ? "현재 단계" : "건설 후 잔액");
  setText(previewDurationLabel, planningMode ? "예상 공기" : "예상 공기");
  setText(previewLengthLabel, "총 길이");
  setText(previewBaseCostLabel, "기본 건설비");
  setText(previewMountainLabel, "산악 구간");
  setText(previewRiverCountLabel, "강 통과");
  setText(previewStationCountLabel, "역 연결/설치");
  setText(previewDepotConnectionLabel, "차량기지 연결");
  const costStr = analysis.totalCost < 0 ? `${formatCost(Math.abs(analysis.totalCost))} 환급` : formatCost(analysis.totalCost);
  // 공사 모드: 확정 줄 비용은 국비 보조를 뺀 실부담, 사업비 줄에 보조율과 보조액을 적는다.
  const subsidy = planningMode ? 0 : constructionSubsidy(analysis.totalCost, constructionSubsidyRate());
  setText(previewTotalCost, subsidy > 0 ? `${costStr} · 국비 −${formatCost(subsidy)}` : costStr);
  setText(headerPreviewCost, subsidy > 0 ? formatCost(subsidizedCost(analysis.totalCost)) : costStr);
  setText(previewBalance, planningMode ? "기획안 저장" : formatSignedCost(analysis.balanceAfter));
  setText(previewDuration, formatConstructionDuration(analysis.durationDays));
  setText(previewLength, analysis.lengthKm < 1 ? `${Math.round(analysis.lengthKm * 1000)}m` : `${analysis.lengthKm.toFixed(2)}km`);
  setText(previewBaseCost, analysis.baseCost < 0 ? `${formatCost(Math.abs(analysis.baseCost))} 환급` : formatCost(analysis.baseCost));
  setText(
    previewMountain,
    analysis.mountainLengthKm > 0 ? `${analysis.mountainLengthKm.toFixed(2)}km · +${formatCost(analysis.mountainCost)}` : "없음",
  );
  setText(
    previewRiverCount,
    analysis.riverCrossings.length > 0 ? `${analysis.riverCrossings.length}회 · ${formatCost(analysis.riverCost)}` : "없음",
  );
  setText(previewStationCount, `${analysis.stationInstallCount}개`);
  setText(previewDepotConnection, analysis.depotConnected ? "연결됨" : constructionDraft.kind === "depot" ? "단독 건설" : "미연결");
  // 펼친 상태의 정보량을 줄인다: 확정 줄 비용과 겹치는 행, 값이 없는 행, 경고와 겹치는 행은 숨긴다.
  const showRow = (value: HTMLElement | null, visible: boolean) => {
    const row = value?.closest<HTMLElement>(".dg-row");
    if (row) row.hidden = !visible;
  };
  showRow(previewTotalCost, subsidy > 0);
  if (subsidy > 0) setText(previewTotalCostLabel, `사업비 (국비 ${Math.round(constructionSubsidyRate() * 100)}% 보조)`);
  // 길이와 공기는 한 줄로 합친다.
  setText(previewDurationLabel, "길이 · 공기");
  setText(previewDuration, `${previewLength?.textContent ?? ""} · ${formatConstructionDuration(analysis.durationDays)}`);
  showRow(previewLength, false);
  showRow(previewBalance, !planningMode);
  showRow(previewBaseCost, analysis.baseCost !== analysis.totalCost);
  showRow(previewMountain, analysis.mountainLengthKm > 0);
  showRow(previewRiverCount, analysis.riverCrossings.length > 0);
  showRow(previewStationCount, analysis.stationInstallCount > 0);
  showRow(previewDepotConnection, constructionDraft.kind === "depot");
  renderRiverChoices();
  if (constructionWarnings) {
    constructionWarnings.innerHTML =
      analysis.warnings.length === 0
        ? ""
        : analysis.warnings
            .map((warning) => {
              const lead = warning.severity === "error" ? "✕ 확인 필요" : warning.severity === "warning" ? "△ 주의" : "i 안내";
              const variant = warning.severity === "error" ? " dg-notice--danger" : warning.severity === "warning" ? "" : " dg-notice--info";
              return `<div class="dg-notice${variant}"><span class="dg-notice__lead">${lead}</span><span>${escapeHtml(warning.message)}</span></div>`;
            })
            .join("");
    constructionWarnings.hidden = analysis.warnings.length === 0;
  }
  const blocked = analysis.warnings.some((warning) => warning.severity === "error");
  if (confirmConstructionButton) {
    confirmConstructionButton.disabled = blocked;
    confirmConstructionButton.textContent = planningMode ? "기획안에 추가" : constructionDraft.kind === "edit" ? "수정 확정" : constructionDraft.kind === "repair" ? "복구 확정" : "건설 확정";
  }
  if (headerConfirmConstructionButton) {
    headerConfirmConstructionButton.disabled = blocked;
    headerConfirmConstructionButton.textContent = planningMode ? "기획 추가" : constructionDraft.kind === "edit" ? "수정 확정" : constructionDraft.kind === "repair" ? "복구 확정" : "건설 확정";
  }
  if (routeResult) {
    const action = `${isExtension ? "연장" : targetName ? "경로 변경" : "신설"} ${planningMode ? "계획 추가" : "확정"}`;
    setText(confirmConstructionButton, action);
    setText(headerConfirmConstructionButton, action);
  }
}

function renderRiverChoices() {
  if (!constructionDraft || !riverChoiceList) return;
  const crossings = constructionDraft.analysis.riverCrossings;
  // 차종이 허용하지 않는 방식은 고를 수 없다 (트램: 지하 불가, GTX: 교량 불가).
  const rule = constructionDraft.kind === "depot" ? null : trainConstructionRules[draftTrainType(constructionDraft.routeId ?? constructionDraft.plannedExtension?.routeId)];
  riverChoiceList.hidden = crossings.length === 0;
  riverChoiceList.innerHTML = crossings
    .map(
      (crossing, index) => `
        <div class="dg-row">
          <span class="dg-row__label">강 통과 ${index + 1}</span>
          <div class="dg-seg" role="group" aria-label="강 통과 ${index + 1} 방식">
            <button class="dg-seg__item" type="button" data-crossing-id="${crossing.id}" data-mode="bridge" aria-pressed="${crossing.mode === "bridge"}"${rule && !rule.allowBridge ? " disabled" : ""}>교량</button>
            <button class="dg-seg__item" type="button" data-crossing-id="${crossing.id}" data-mode="tunnel" aria-pressed="${crossing.mode === "tunnel"}"${rule && !rule.allowTunnel ? " disabled" : ""}>지하</button>
          </div>
        </div>`,
    )
    .join("");
  riverChoiceList.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
    button.addEventListener("click", () => chooseRiverCrossingMode(button.dataset.crossingId ?? "", button.dataset.mode === "tunnel" ? "tunnel" : "bridge"));
  });
}

function chooseRiverCrossingMode(crossingId: string, mode: ConstructionMode) {
  if (!constructionDraft) return;
  const nextChoices = constructionDraft.analysis.riverCrossings.map((crossing) => (crossing.id === crossingId ? { ...crossing, mode } : crossing));
  if (constructionDraft.kind === "edit" && constructionDraft.editHandle) {
    const coordinates = constructionDraft.points.map((point) => [point.lat, point.lng] as [number, number]);
    constructionDraft.analysis.riverCrossings = nextChoices;
    stageLiveEditDraft(constructionDraft.editHandle, coordinates);
  } else {
    constructionDraft.analysis = prepareDraftAnalysis(analyzeConstruction(
      constructionDraft.kind,
      constructionDraft.points,
      constructionDraft.routeId,
      nextChoices,
    ));
  }
  renderConstructionDraft();
  playFeedback("select");
}

function openDemolitionReview(review: DemolitionReview) {
  if (!constructionPreviewPanel) return;
  if (constructionDraft) cancelConstructionDraft();
  demolitionReview = review;
  if (review.targets) showDemolitionTargets(review.targets);
  else clearDemolitionRange();
  document.body.classList.add("construction-reviewing");
  constructionPreviewPanel.hidden = false;
  constructionPreviewPanel.dataset.reviewMode = review.planning ? "planning" : "construction";
  constructionPreviewPanel.dataset.reviewTool = "eraser";
  if (constructionPreviewDetails) constructionPreviewDetails.hidden = false;
  setText(constructionPreviewKicker, review.planning ? "기획 철거" : "철거");
  setText(constructionPreviewTitle, "철거 검토");
  setText(constructionPreviewSubtitle, review.description);
  setText(previewTotalCostLabel, review.planning ? "계획 비용" : "예상 환급");
  setText(previewBalanceLabel, "처리 대상");
  setText(previewDurationLabel, "처리 시점");
  const demoCostStr = review.planning ? "차감 없음" : review.refund > 0 ? formatCost(review.refund) : "환급 없음";
  setText(previewTotalCost, demoCostStr);
  setText(headerPreviewCost, demoCostStr);
  setText(previewBalance, `${review.routeCount + review.stationCount + review.depotCount}개 시설`);
  setText(previewDuration, "확정 즉시");
  setText(previewLengthLabel, "삭제 노선 길이");
  setText(previewBaseCostLabel, "대상 노선");
  setText(previewMountainLabel, "대상 구간");
  setText(previewRiverCountLabel, "대상 역");
  setText(previewStationCountLabel, "대상 차량기지");
  setText(previewDepotConnectionLabel, "보호 항목");
  setText(previewLength, review.lengthKm < 1 ? `${Math.round(review.lengthKm * 1000)}m` : `${review.lengthKm.toFixed(2)}km`);
  setText(previewBaseCost, `${review.routeCount}개`);
  setText(previewMountain, `${review.segmentCount}구간`);
  setText(previewRiverCount, `${review.stationCount}개`);
  setText(previewStationCount, `${review.depotCount}개`);
  setText(previewDepotConnection, review.planning ? "건설 완료 시설" : "범위 밖 시설");
  // 철거는 되돌릴 수 없으므로 대상 행을 모두 보인다(확정 줄 비용과 겹치는 첫 행만 숨김).
  if (constructionPreviewSubtitle) constructionPreviewSubtitle.hidden = false;
  [previewTotalCost, previewBalance, previewDuration, previewLength, previewBaseCost, previewMountain, previewRiverCount, previewStationCount, previewDepotConnection].forEach((value) => {
    const row = value?.closest<HTMLElement>(".dg-row");
    if (row) row.hidden = value === previewTotalCost;
  });
  if (riverChoiceList) {
    riverChoiceList.hidden = true;
    riverChoiceList.innerHTML = "";
  }
  if (constructionWarnings) {
    constructionWarnings.innerHTML = `<div class="dg-notice dg-notice--danger"><span class="dg-notice__lead">△ 삭제 주의</span><span>${escapeHtml(review.description)}</span></div>`;
    constructionWarnings.hidden = false;
  }
  if (confirmConstructionButton) {
    confirmConstructionButton.disabled = false;
    confirmConstructionButton.textContent = review.confirmLabel;
  }
  if (headerConfirmConstructionButton) {
    headerConfirmConstructionButton.disabled = false;
    headerConfirmConstructionButton.textContent = review.confirmLabel;
  }
  playFeedback("select");
}

function cancelDemolitionReview() {
  demolitionReview = null;
  document.body.classList.remove("construction-reviewing");
  if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
  setText(facilityReadout, "철거 검토를 취소했습니다");
}

function cancelActiveReview() {
  if (demolitionReview || constructionDraft) playFeedback("cancel");
  if (demolitionReview) {
    cancelDemolitionReview();
    return;
  }
  cancelConstructionDraft();
}

async function confirmActiveReview() {
  if (demolitionReview) {
    const confirm = demolitionReview.confirm;
    demolitionReview = null;
    document.body.classList.remove("construction-reviewing");
    if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
    confirm();
    return;
  }
  await confirmConstructionDraft();
}

function cancelConstructionDraft() {
  constructionDraft = null;
  document.body.classList.remove("construction-reviewing");
  mapLayers.clear("construction-preview");
  if (routePlanningController.session && routePlanningController.session.stage !== "completed") {
    routePlanningController.cancel();
  }
  if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
  if (activeTool !== "pan") map.dragging.disable();
  setText(facilityReadout, "건설 계획을 취소했습니다");
  requestUpdateDomains(
    ["map-blueprints", "map-construction", "map-selection", "hud-status", "active-panel"],
    selectedRouteId ?? undefined,
  );
}

async function confirmConstructionDraft() {
  const draft = constructionDraft;
  if (!draft || draft.analysis.warnings.some((warning) => warning.severity === "error")) return;
  // 확정은 저장이 끝날 때까지 constructionDraft를 비우지 않는다. 그 사이 들어온 연타·재진입까지 처리하면
  // 같은 초안이 계획 노선 여러 개로 저장되므로(예: 중복된 계획 노선 뿌리) 확정 한 번만 실행한다.
  await constructionSubmissionGuard.run(() => submitConstructionDraft(draft));
}

async function submitConstructionDraft(draft: ConstructionDraft) {
  if (routePlanningController.session?.stage === "reviewing") {
    routePlanningController.transition("committing");
  }
  if (planningMode) {
    await confirmPlanningDraft(draft);
    if (routePlanningController.session?.stage === "committing") {
      routePlanningController.transition("completed");
    }
    return;
  }
  const before = cloneState();
  try {
    const selectedId = commitConstructionDraft(draft);
    financeState.economy = {
      ...financeState.economy,
      // 국비 보조를 뺀 실부담만 낸다(환급이면 그대로).
      cash: financeState.economy.cash - subsidizedCost(draft.analysis.totalCost),
      constructionSpent: Math.max(0, financeState.economy.constructionSpent + subsidizedCost(draft.analysis.totalCost)),
    };
    synchronizeGraphReferences();
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    constructionDraft = null;
    draftRouteName = "";
    document.body.classList.remove("construction-reviewing");
    if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
    mapLayers.clear("construction-preview");
    if (activeTool !== "pan") map.dragging.disable();
    selectRoute(selectedId, false);
    requestUpdate("network-structure", selectedId);
    setText(facilityReadout, usesConstructionTimeline() ? "공사 예정으로 등록했습니다" : "건설을 확정하고 저장했습니다");
    if (routePlanningController.session?.stage === "committing") {
      routePlanningController.transition("completed");
    }
    playFeedback("build");
  } catch (error) {
    document.body.classList.remove("construction-reviewing");
    constructionDraft = null;
    if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
    mapLayers.clear("construction-preview");
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["network", "routes", "demand", "capacity", "congestion", "map-lines", "map-stations", "map-trains", "map-construction", "hud-finance", "hud-status", "active-panel"],
      rebuildRouter: true,
    });
    try {
      await flushStateSave();
    } catch {
      // The in-memory rollback is still authoritative for this session.
    }
    showError("건설 처리 중 문제가 발생해 모든 변경을 되돌렸습니다.");
    console.error(error);
  }
}

/**
 * 공사 초안을 실제 망·공사 일정에 반영한다(자금은 부르는 쪽이 처리). 공사 모드 확정과 기획 전환(운영 노선 분기)이 함께 쓴다.
 * 공사 기간을 쓰면 연장·분기점 분기는 완공 때 반영하고, 나머지는 바로 반영한 뒤 공사 일정을 만든다.
 */
function commitConstructionDraft(draft: ConstructionDraft, projectExtras: Partial<ConstructionProject> = {}) {
  const deferExtension = usesConstructionTimeline() && draft.kind === "extension" && Boolean(draft.extension);
  const deferJunctionBranch = usesConstructionTimeline() && draft.kind === "branch" && Boolean(draft.branch?.junctionBlueprint);
  const selectedId = deferExtension
    ? draft.extension!.routeId
    : deferJunctionBranch
      ? draft.branch!.routeId
      : applyConstructionDraft(draft);
  captureTutorialConstruction(draft.kind, selectedId);
  if (usesConstructionTimeline()) {
    constructionState.replaceProjects([...constructionState.projects, { ...createConstructionProjectFromDraft(draft, selectedId), ...projectExtras }]);
    applyTutorialConstructionBoost(draft.kind, selectedId);
  }
  return selectedId;
}

function applyConstructionDraft(draft: ConstructionDraft) {
  if (draft.kind === "depot") return applyDepotConstructionDraft(draft);
  if (draft.kind === "edit") return applyEditConstructionDraft(draft);
  return applyRouteConstructionDraft(draft);
}

function createConstructionProjectFromDraft(draft: ConstructionDraft, selectedId: string): ConstructionProject {
  const kind: ConstructionProjectKind =
    draft.kind === "route"
      ? "route"
      : draft.kind === "extension"
        ? "extension"
        : draft.kind === "branch"
          ? "branch"
          : draft.kind === "repair"
            ? "repair"
            : draft.kind === "edit"
              ? "edit"
              : "depot";
  const route = networkState.routes.find((item) => item.id === selectedId);
  const depot = networkState.depots.find((item) => item.id === selectedId);
  const durationDays = calculateCareerConstructionDuration(draft);
  return {
    id: createId("construction"),
    name: depot?.name ?? route?.name ?? "건설 프로젝트",
    kind,
    status: "scheduled",
    routeIds: route ? [route.id] : draft.connectedRouteIds ?? [],
    stationIds: [],
    depotIds: depot ? [depot.id] : [],
    coordinates: draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
    startedDay: analysisStateOwner.current.dayIndex,
    durationDays,
    elapsedDays: 0,
    expectedCompletionDay: analysisStateOwner.current.dayIndex + durationDays,
    baseCost: Math.max(0, draft.analysis.totalCost),
    additionalCost: 0,
    delayDays: 0,
    events: [],
    pendingExtension: draft.kind === "extension" && draft.extension
      ? createLineExtensionPayload(
          draft.extension.routeId,
          draft.extension.atStart,
          draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
          draft.analysis.lengthKm,
          draft.analysis.totalCost,
          draft.analysis.riverCrossings.length,
          draft.analysis.segments.filter((segment) => segment.mountainLengthKm > 0).length,
        )
      : undefined,
    junctionBlueprint: draft.kind === "branch" && draft.branch?.junctionBlueprint
      ? transitionBlueprint(transitionBlueprint(draft.branch.junctionBlueprint, "approved"), "scheduled")
      : undefined,
  };
}

/**
 * 샌드박스(공사 기간 끔)에서는 건설이 즉시 끝나야 한다. 튜토리얼이 안내하는 동안만 공사 기간을 쓰는데,
 * 튜토리얼을 건너뛰거나 끝내면 그때 만든 공사가 게임 시간이 흘러야만 끝나는 상태로 남았다.
 * 튜토리얼 안내가 끝난 샌드박스에서는 남은 공사를 바로 끝낸다: 기지·역은 운영, 노선·연장 등은 개통 준비(튜토리얼과 같은 처리).
 */
function finishSandboxConstruction() {
  if (metaState.current.mode !== "sandbox" || settings.sandboxConstructionTime || isTutorialGuidedBuild()) return false;
  const pending = constructionState.projects.filter((project) => project.status === "planned" || project.status === "scheduled" || project.status === "building");
  if (pending.length === 0) return false;
  const today = analysisStateOwner.current.dayIndex;
  const pendingIds = new Set(pending.map((project) => project.id));
  constructionState.replaceProjects(constructionState.projects.map((project) => {
    if (!pendingIds.has(project.id)) return project;
    const finished = { ...project, elapsedDays: project.durationDays + project.delayDays, expectedCompletionDay: today };
    return project.kind === "depot" || project.kind === "station"
      ? { ...finished, status: "operating" as const, openedAtDay: today }
      : { ...finished, status: "opening-ready" as const };
  }));
  pruneFinishedPlans();
  return true;
}

function usesConstructionTimeline() {
  return metaState.current.mode === "career" || (metaState.current.mode === "sandbox" && settings.sandboxConstructionTime) || isTutorialGuidedBuild();
}

function calculateCareerConstructionDuration(draft: ConstructionDraft) {
  const difficultyFactor = metaState.current.difficulty === "easy" ? 0.85 : metaState.current.difficulty === "hard" ? 1.2 : 1;
  const stationDays = draft.analysis.stationInstallCount * 55;
  const depotDays =
    draft.kind === "depot" && draft.polygon
      ? Math.max(60, calculatePolygonAreaHa(draft.polygon) * 32)
      : 0;
  return Math.max(1, Math.round(Math.max(draft.analysis.durationDays, depotDays) * difficultyFactor + stationDays));
}

function createStationConstructionProject(station: Station): ConstructionProject {
  const difficultyFactor = metaState.current.difficulty === "easy" ? 0.85 : metaState.current.difficulty === "hard" ? 1.2 : 1;
  const durationDays = Math.round(90 * difficultyFactor);
  return {
    id: createId("construction"),
    name: station.name,
    kind: "station",
    status: "scheduled",
    routeIds: station.connectedRouteIds,
    stationIds: [station.id],
    depotIds: [],
    coordinates: [station.position],
    startedDay: analysisStateOwner.current.dayIndex,
    durationDays,
    elapsedDays: 0,
    expectedCompletionDay: analysisStateOwner.current.dayIndex + durationDays,
    baseCost: 0,
    additionalCost: 0,
    delayDays: 0,
    events: [],
  };
}

function createStagedPlanConstructionProject(
  plan: ConstructionPlan,
  plannedRoute: PlannedRoute,
  actualRoute: RouteLine,
  group: RouteSegment[],
  isAddition: boolean,
  landIndex: number,
): ConstructionProject {
  const difficultyFactor = metaState.current.difficulty === "easy" ? 0.85 : metaState.current.difficulty === "hard" ? 1.2 : 1;
  const durationDays = Math.max(7, Math.round(group.reduce((sum, segment) => sum +
    segment.lengthKm * baseConstructionDaysPerKm + segment.terrainImpact.mountainSegments * 80 +
    segment.terrainImpact.riverCrossings * (segment.constructionMode === "tunnel" ? tunnelConstructionDays : bridgeConstructionDays), 0) * difficultyFactor));
  return {
    id: createId("construction"), name: plannedRoute.name, kind: isAddition ? "extension" : "plan", status: "scheduled",
    routeIds: [actualRoute.id], stationIds: [], depotIds: [],
    coordinates: group.flatMap((segment, index) => index === 0 ? segment.coordinates : segment.coordinates.slice(1)),
    startedDay: analysisStateOwner.current.dayIndex, durationDays, elapsedDays: 0,
    expectedCompletionDay: analysisStateOwner.current.dayIndex + durationDays,
    baseCost: group.reduce((sum, segment) => sum + segmentCostWithLand(segment.constructionCost, landIndex), 0), additionalCost: 0, delayDays: 0, events: [],
    sourcePlanId: plan.id,
    pendingPlanAddition: isAddition ? { route: structuredClone(plannedRoute), segmentIds: group.map((segment) => segment.id) } : undefined,
  };
}

function createPlanConstructionProjects(
  plan: ConstructionPlan,
  routeIds: string[],
  stationIds: string[],
  depotIds: string[],
) {
  const difficultyFactor = metaState.current.difficulty === "easy" ? 0.85 : metaState.current.difficulty === "hard" ? 1.2 : 1;
  const projects: ConstructionProject[] = [];
  for (const routeId of routeIds) {
    const route = networkState.routes.find((item) => item.id === routeId);
    if (!route) continue;
    const durationDays = Math.max(
      7,
      Math.round(
        (route.lengthKm * baseConstructionDaysPerKm +
          route.mountainSegments * 80 +
          route.riverCrossings * (route.riverMode === "tunnel" ? tunnelConstructionDays : bridgeConstructionDays)) *
          difficultyFactor,
      ),
    );
    projects.push({
      id: createId("construction"),
      name: route.name,
      kind: "plan",
      status: "scheduled",
      routeIds: [route.id],
      stationIds: [],
      depotIds: [],
      coordinates: route.coordinates,
      startedDay: analysisStateOwner.current.dayIndex,
      durationDays,
      elapsedDays: 0,
      expectedCompletionDay: analysisStateOwner.current.dayIndex + durationDays,
      baseCost: route.constructionCost,
      additionalCost: 0,
      delayDays: 0,
      events: [],
      sourcePlanId: plan.id,
    });
  }
  for (const stationId of stationIds) {
    const station = networkState.stations.find((item) => item.id === stationId);
    if (station) projects.push({ ...createStationConstructionProject(station), sourcePlanId: plan.id });
  }
  for (const depotId of depotIds) {
    const depot = networkState.depots.find((item) => item.id === depotId);
    if (!depot) continue;
    const durationDays = Math.max(60, Math.round((depot.constructionDays ?? depot.areaHa * 32) * difficultyFactor));
    projects.push({
      id: createId("construction"),
      name: depot.name,
      kind: "depot",
      status: "scheduled",
      routeIds: depot.connectedRouteIds,
      stationIds: [],
      depotIds: [depot.id],
      coordinates: depot.polygon,
      startedDay: analysisStateOwner.current.dayIndex,
      durationDays,
      elapsedDays: 0,
      expectedCompletionDay: analysisStateOwner.current.dayIndex + durationDays,
      baseCost: depot.constructionCost ?? 0,
      additionalCost: 0,
      delayDays: 0,
      events: [],
      sourcePlanId: plan.id,
    });
  }
  return projects;
}

function normalizeConstructionProjects(source?: ConstructionProject[]) {
  if (!Array.isArray(source)) return [];
  return source.map((project) => ({
    ...project,
    routeIds: project.routeIds ?? [],
    stationIds: project.stationIds ?? [],
    depotIds: project.depotIds ?? [],
    coordinates: project.coordinates ?? [],
    events: project.events ?? [],
    elapsedDays: Math.max(0, project.elapsedDays ?? 0),
    additionalCost: Math.max(0, project.additionalCost ?? 0),
    delayDays: Math.max(0, project.delayDays ?? 0),
    pendingExtension: project.pendingExtension
      ? {
          ...project.pendingExtension,
          coordinates: project.pendingExtension.coordinates ?? [],
        }
      : undefined,
  }));
}

function isRouteOperational(routeId: string) {
  return !constructionState.projects.some(
    (project) =>
      project.routeIds.includes(routeId) &&
      !["depot", "station"].includes(project.kind) &&
      project.kind !== "extension" &&
      project.status !== "operating",
  );
}

function isStationOperational(stationId: string) {
  return !constructionState.projects.some((project) => project.stationIds.includes(stationId) && project.status !== "operating");
}

function updateConstructionProjectsForDay() {
  const startedBlueprints: Array<{ planId: string; blueprintId: string }> = [];
  const result = constructionCoordinator.advanceDay(constructionState.projects, {
    onStarted: (project) => {
      if (project.kind === "plan" && project.sourcePlanId && project.blueprintId) {
        startedBlueprints.push({ planId: project.sourcePlanId, blueprintId: project.blueprintId });
      }
    },
    prepare: (project) => {
      let next = project.status === "scheduled" && project.junctionBlueprint?.status === "scheduled"
        ? { ...project, junctionBlueprint: transitionBlueprint(project.junctionBlueprint, "under-construction") }
        : project;
      const appliedEvents = next.events.map((event) => {
      if (event.applied || event.triggerDay > analysisStateOwner.current.dayIndex) return event;
      if (event.kind === "delay") {
        const delay = Math.max(0, event.delayDays ?? 0);
        next = { ...next, delayDays: next.delayDays + delay, expectedCompletionDay: next.expectedCompletionDay + delay };
      } else {
        const extraCost = Math.max(0, event.extraCost ?? 0);
        next = { ...next, additionalCost: next.additionalCost + extraCost };
        financeState.economy = { ...financeState.economy, constructionSpent: financeState.economy.constructionSpent + extraCost };
      }
      return { ...event, applied: true };
      });
      return { ...next, events: appliedEvents };
    },
    requiresOpening: (project) => ["route", "extension", "branch", "repair", "edit", "plan"].includes(project.kind),
    networkChanged: (project) => ["route", "extension", "branch", "plan"].includes(project.kind),
  });
  constructionState.replaceProjects(result.projects.map((project) =>
    project.status === "operating" && project.openedAtDay === undefined
      ? { ...project, openedAtDay: analysisStateOwner.current.dayIndex }
      : project,
  ));
  pruneFinishedPlans();
  for (const started of startedBlueprints) {
    updatePlan(started.planId, (plan) => ({
      ...plan,
      connections: (plan.connections ?? []).map((connection) =>
        connection.id === started.blueprintId && connection.status === "scheduled"
          ? transitionBlueprint(connection, "under-construction")
          : connection,
      ),
    }));
  }
  const becameReady = result.completed.filter((completion) =>
    constructionState.projects.some((project) => project.id === completion.projectId && project.status === "opening-ready"),
  ).length;
  if (becameReady > 0) showToast(`${becameReady}개 공사가 완료되었습니다. 개통 조건을 확인하세요.`);
  if (result.changedProjectIds.length > 0) requestUpdateDomains(result.updateDomains);
  updateConstructionBadge();
}

function getOpeningRequirements(project: ConstructionProject) {
  if (project.kind === "plan" && project.sourcePlanId && project.blueprintId) {
    const connection = constructionState.plans.find((plan) => plan.id === project.sourcePlanId)?.connections?.find((item) => item.id === project.blueprintId);
    if (!connection) return [{ code: "blueprint", label: "연결 설계", met: false, action: "route" }];
    const dependency = project.dependsOnProjectId
      ? [{
          code: "parent-extension",
          label: "선행 연장 개통",
          met: constructionState.projects.some((item) => item.id === project.dependsOnProjectId && item.status === "operating"),
          action: "route",
        }]
      : [];
    if (connection.connectionType === "line-merge") {
      const plan = constructionState.plans.find((item) => item.id === project.sourcePlanId);
      const routeId = plan ? resolveConnectionRouteId(plan, connection, "source") : undefined;
      const targetId = plan ? resolveConnectionRouteId(plan, connection, "target") : undefined;
      const route = networkState.routes.find((item) => item.id === routeId);
      const target = networkState.routes.find((item) => item.id === targetId);
      let endpointsReady = false;
      if (route && target) {
        try {
          const bridge = getPhysicalConnectionCoordinates(connection, route, target);
          if (route.id === target.id) closeRouteGeometry(route.coordinates, bridge);
          endpointsReady = true;
        } catch { /* 선행 구간이 개통되면 다시 확인한다. */ }
      }
      return [...dependency, { code: "loop-endpoints", label: "양 끝 구간 개통", met: endpointsReady, action: "route" }];
    }
    if (connection.connectionType !== "physical-track") return dependency;
    const [sourceRouteId, targetRouteId] = project.routeIds;
    const sourceStation = sourceRouteId ? findConnectionStation(sourceRouteId, connection.coordinates?.[0]) : undefined;
    const targetStation = targetRouteId ? findConnectionStation(targetRouteId, connection.coordinates?.at(-1)) : undefined;
    return [
      ...dependency,
      { code: "connection-stations", label: "양 끝점 역", met: Boolean(sourceStation && targetStation), action: "station" },
    ];
  }
  const projectRoutes = project.routeIds.map((id) => networkState.routes.find((route) => route.id === id)).filter(Boolean) as RouteLine[];
  let openingRoutes = projectRoutes;
  let additionValid = true;
  if (project.pendingPlanAddition) {
    try {
      openingRoutes = projectRoutes.map((route) => addStagedPlanSegments(route, project.pendingPlanAddition!.route, project.pendingPlanAddition!.segmentIds));
    } catch {
      additionValid = false;
    }
  }
  const hasDepot =
    projectRoutes.length > 0 &&
    projectRoutes.every((route) =>
      networkState.depots.some((depot) => isDepotOperational(depot.id, constructionState.projects) && depot.connectedRouteIds.includes(route.id)),
    );
  const hasTrains =
    projectRoutes.length > 0 &&
    projectRoutes.every((route) => operationsState.fleets.some((fleet) => fleet.routeId === route.id && fleet.sets > 0));
  const hasStations =
    projectRoutes.length > 0 &&
    projectRoutes.every((route) => networkState.stations.some((station) => isStationOperational(station.id) && station.connectedRouteIds.includes(route.id)));
  const validPath =
    additionValid &&
    projectRoutes.length > 0 &&
    openingRoutes.every((route) => route.coordinates.length >= 2 && !hasRouteGaps(route) && (route.segments ?? []).some((segment) => segment.enabled));
  return [
    ...(project.dependsOnProjectId
      ? [{
          code: "parent-extension",
          label: "선행 연장 개통",
          met: constructionState.projects.some((item) => item.id === project.dependsOnProjectId && item.status === "operating"),
          action: "route",
        }]
      : []),
    { code: "depot", label: "차량기지 연결", met: hasDepot, action: "depot" },
    { code: "trains", label: "열차 구매 및 배정", met: hasTrains, action: "trains" },
    { code: "stations", label: "최소 1개 역", met: hasStations, action: "station" },
    { code: "path", label: "유효한 운행 경로", met: validPath, action: "route" },
  ];
}

function openConstructionManager() {
  renderConstructionManager();
  if (constructionManagerDialog) constructionManagerDialog.hidden = false;
}

function closeConstructionManager() {
  if (constructionManagerDialog) constructionManagerDialog.hidden = true;
}

function renderConstructionManager() {
  if (!constructionProjectList) return;
  updateConstructionBadge();
  if (constructionState.projects.length === 0) {
    constructionProjectList.innerHTML = `<p class="dg-panel__section game-inspector__note"><strong>진행 중인 공사가 없습니다.</strong> <span>${metaState.current.mode === "sandbox" && !settings.sandboxConstructionTime ? "샌드박스 모드에서는 건설이 즉시 완료됩니다." : "건설을 확정하면 공사 일정이 이곳에 표시됩니다."}</span></p>`;
    return;
  }
  const statusOrder: Record<ConstructionProjectStatus, number> = { "opening-ready": 0, building: 1, scheduled: 2, planned: 3, operating: 4 };
  constructionProjectList.innerHTML = [...constructionState.projects]
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || b.startedDay - a.startedDay)
    .map(renderConstructionProjectCard)
    .join("");
}

// ===== 공사 취소 =====
// 공사 예정·공사 중인 공사만 취소한다(개통 준비·운영 중은 완공된 시설이라 철거 도구를 쓴다).
// 환급은 실제로 낸 사업비(baseCost) 중 남은 공정만큼이다. 기획안에서 착공한 시설은 기획안의 "아직 짓지 않은 설계"로 되돌린다.
const cancellableProjectStatuses = new Set<ConstructionProjectStatus>(["planned", "scheduled", "building"]);

type ConstructionCancelPlan = {
  projects: ConstructionProject[];
  removeRouteIds: string[];
  removeStationIds: string[];
  removeDepotIds: string[];
};

function constructionProjectProgress(project: ConstructionProject) {
  return clampNumber(project.elapsedDays / Math.max(1, project.durationDays + project.delayDays), 0, 1);
}

function constructionProjectRefund(project: ConstructionProject) {
  // 사업비 중 회사가 낸 몫(국비 보조 제외)의 남은 공정만큼 돌려받는다.
  return Math.round(projectPayableCost(project, Math.max(0, project.baseCost) * (1 - constructionProjectProgress(project))));
}

function isConnectionConstructionProject(project: ConstructionProject) {
  return Boolean(project.blueprintId && constructionState.plans.some((plan) => plan.connections?.some((item) => item.id === project.blueprintId)));
}

function planConstructionCancel(project: ConstructionProject): ConstructionCancelPlan | { reason: string } {
  if (!cancellableProjectStatuses.has(project.status)) return { reason: "이미 완공된 공사입니다. 철거 도구를 쓰세요." };
  const dependent = constructionState.projects.find((item) => item.dependsOnProjectId === project.id && cancellableProjectStatuses.has(item.status));
  if (dependent) return { reason: `이어지는 공사 “${constructionProjectDisplayName(dependent)}”을 먼저 취소하세요.` };
  // 완공 때 망에 반영되는 공사: 공사만 없애면 된다.
  if (project.pendingExtension || project.junctionBlueprint || project.pendingPlanAddition || (project.kind === "plan" && isConnectionConstructionProject(project))) {
    return { projects: [project], removeRouteIds: [], removeStationIds: [], removeDepotIds: [] };
  }
  // 착공할 때 새로 생긴 노선: 노선과 그 노선만 쓰는 역을 지우고, 같은 노선의 다른 진행 중 공사도 함께 취소한다.
  if (project.kind === "route" || (project.kind === "plan" && !project.blueprintId)) {
    const routeId = project.routeIds[0];
    if (!routeId || !networkState.routes.some((route) => route.id === routeId)) return { reason: "공사 대상 노선을 찾을 수 없습니다." };
    const related = constructionState.projects.filter((item) => item.routeIds.includes(routeId) && ["route", "plan", "extension", "branch"].includes(item.kind));
    if (related.some((item) => !cancellableProjectStatuses.has(item.status))) return { reason: "같은 노선의 일부 구간이 이미 완공됐습니다. 철거 도구를 쓰세요." };
    const removeStationIds = networkState.stations
      .filter((station) => station.connectedRouteIds.length === 1 && station.connectedRouteIds[0] === routeId)
      .map((station) => station.id);
    const siblings = constructionState.projects.filter((item) =>
      item.id !== project.id &&
      cancellableProjectStatuses.has(item.status) &&
      (related.includes(item) || item.stationIds.some((id) => removeStationIds.includes(id))));
    return { projects: [project, ...siblings], removeRouteIds: [routeId], removeStationIds, removeDepotIds: [] };
  }
  if (project.kind === "depot" && project.depotIds.length > 0) {
    return { projects: [project], removeRouteIds: [], removeStationIds: [], removeDepotIds: project.depotIds };
  }
  if (project.kind === "station" && project.stationIds.length > 0) {
    return { projects: [project], removeRouteIds: [], removeStationIds: project.stationIds, removeDepotIds: [] };
  }
  return { reason: "기존 노선에 이미 반영된 공사(경로 수정·복구·분기)입니다. 철거 도구를 쓰세요." };
}

function requestConstructionCancel(project: ConstructionProject) {
  const plan = planConstructionCancel(project);
  if ("reason" in plan) {
    showError(plan.reason);
    return;
  }
  const refund = plan.projects.reduce((sum, item) => sum + constructionProjectRefund(item), 0);
  const routeNames = plan.removeRouteIds.map((id) => networkState.routes.find((route) => route.id === id)?.name).filter(Boolean);
  const depotNames = plan.removeDepotIds.map((id) => networkState.depots.find((depot) => depot.id === id)?.name).filter(Boolean);
  const effects = [
    routeNames.length > 0 ? `노선 ${routeNames.join(", ")} 삭제` : "",
    plan.removeStationIds.length > 0 ? `역 ${plan.removeStationIds.length}개 삭제` : "",
    depotNames.length > 0 ? `차량기지 ${depotNames.join(", ")} 삭제` : "",
    plan.projects.length > 1 ? `함께 취소되는 공사 ${plan.projects.length - 1}건` : "",
    plan.projects.some((item) => item.sourcePlanId) ? "기획안 설계로 되돌림" : "",
  ].filter(Boolean);
  const progress = Math.round(constructionProjectProgress(project) * 100);
  openDecisionDialog(
    `“${constructionProjectDisplayName(project)}” 공사를 취소할까요?`,
    `진행률 ${progress}% · 환급 ${formatCost(refund)}(남은 공정만큼)${effects.length > 0 ? ` · ${effects.join(" · ")}` : ""}. 이미 진행한 공정의 비용은 돌려받지 못합니다.`,
    "공사 취소",
    () => cancelConstructionProjects(plan, refund),
    "danger",
    "공사 취소",
  );
}

function cancelConstructionProjects(plan: ConstructionCancelPlan, refund: number) {
  pushHistory();
  const cancelled = plan.projects;
  const cancelledIds = new Set(cancelled.map((item) => item.id));
  const removedRoutes = new Set(plan.removeRouteIds);
  const removedStations = new Set(plan.removeStationIds);
  const removedDepots = new Set(plan.removeDepotIds);
  networkState.routes = networkState.routes.filter((route) => !removedRoutes.has(route.id));
  networkState.stations = networkState.stations
    .filter((station) => !removedStations.has(station.id))
    .map((station) => station.connectedRouteIds.some((id) => removedRoutes.has(id))
      ? { ...station, connectedRouteIds: station.connectedRouteIds.filter((id) => !removedRoutes.has(id)) }
      : station);
  networkState.transfers = networkState.transfers.map((transfer) => ({ ...transfer, stationIds: transfer.stationIds.filter((id) => !removedStations.has(id)) }));
  networkState.depots = networkState.depots
    .filter((depot) => !removedDepots.has(depot.id))
    .map((depot) => depot.connectedRouteIds.some((id) => removedRoutes.has(id))
      ? { ...depot, connectedRouteIds: depot.connectedRouteIds.filter((id) => !removedRoutes.has(id)) }
      : depot);
  operationsState.expressConfigs = operationsState.expressConfigs
    .filter((config) => !removedRoutes.has(config.routeId))
    .map((config) => ({ ...config, stopStationIds: config.stopStationIds.filter((id) => !removedStations.has(id)) }));
  constructionState.replaceProjects(constructionState.projects
    .filter((item) => !cancelledIds.has(item.id))
    .map((item) => ({
      ...item,
      routeIds: item.routeIds.filter((id) => !removedRoutes.has(id)),
      stationIds: item.stationIds.filter((id) => !removedStations.has(id)),
      depotIds: item.depotIds.filter((id) => !removedDepots.has(id)),
    })));
  // 기획안에서 착공한 시설은 기획안의 아직 짓지 않은 설계로 되돌린다.
  constructionState.replacePlans(constructionState.plans.map((item) => {
    const touched = cancelled.some((project) => project.sourcePlanId === item.id) ||
      item.routes.some((route) => route.actualRouteId && removedRoutes.has(route.actualRouteId)) ||
      item.stations.some((station) => station.actualStationId && removedStations.has(station.actualStationId)) ||
      item.depots.some((depot) => depot.actualDepotId && removedDepots.has(depot.actualDepotId));
    if (!touched) return item;
    return recalculatePlan({
      ...item,
      routes: item.routes.map((route) => {
        let completedSegmentIds = route.completedSegmentIds;
        let actualRouteId = route.actualRouteId;
        for (const project of cancelled) {
          const addition = project.pendingPlanAddition;
          if (addition?.route.id === route.id) completedSegmentIds = completedSegmentIds.filter((id) => !addition.segmentIds.includes(id));
          if (project.blueprintId === route.id) completedSegmentIds = [];
        }
        if (actualRouteId && removedRoutes.has(actualRouteId)) {
          completedSegmentIds = [];
          actualRouteId = undefined;
        }
        return { ...route, completedSegmentIds, actualRouteId };
      }),
      stations: item.stations.map((station) => station.actualStationId && removedStations.has(station.actualStationId)
        ? { ...station, completed: false, actualStationId: undefined }
        : station),
      depots: item.depots.map((depot) => depot.actualDepotId && removedDepots.has(depot.actualDepotId)
        ? { ...depot, completed: false, actualDepotId: undefined }
        : depot),
      connections: (item.connections ?? []).map((connection) => cancelled.some((project) => project.blueprintId === connection.id)
        ? { ...connection, status: "approved" as const, projectId: undefined }
        : connection),
    });
  }));
  financeState.economy = {
    ...financeState.economy,
    cash: financeState.economy.cash + refund,
    constructionSpent: Math.max(0, financeState.economy.constructionSpent - refund),
  };
  cleanupTransferData();
  synchronizeGraphReferences();
  if (selectedRouteId && removedRoutes.has(selectedRouteId)) selectedRouteId = null;
  redoStack = [];
  requestStateSave("immediate");
  requestUpdates(["network-structure", "plan-conversion", "construction-progress"]);
  renderConstructionManager();
  showToast(`공사 ${cancelled.length}건을 취소했습니다 · ${formatCost(refund)} 환급`);
  playFeedback("cancel");
}

function renderConstructionProjectCard(project: ConstructionProject) {
  const labels: Record<ConstructionProjectStatus, string> = {
    planned: "계획",
    scheduled: "공사 예정",
    building: "공사 중",
    "opening-ready": "개통 준비",
    operating: "운영 중",
  };
  const progress = project.status === "operating" || project.status === "opening-ready" ? 1 : clampNumber(project.elapsedDays / Math.max(1, project.durationDays + project.delayDays), 0, 1);
  const requirements = project.status === "opening-ready" ? getOpeningRequirements(project) : [];
  const ready = requirements.length > 0 && requirements.every((item) => item.met);
  const eventMarkup =
    project.events.length > 0
      ? `<ul class="game-inspector__list">${project.events.map((event) => `<li>${event.applied ? "✓ " : "△ "}${escapeHtml(event.message)}</li>`).join("")}</ul>`
      : "";
  const cancelPlan = planConstructionCancel(project);
  // 이어 연장 공사는 안쪽 구간이 개통한 뒤에 공사를 시작한다.
  const parentProject = project.dependsOnProjectId ? constructionState.projects.find((item) => item.id === project.dependsOnProjectId) : undefined;
  const orderNote = parentProject && parentProject.status !== "operating" && project.status !== "operating"
    ? `<p class="game-inspector__note">안쪽 구간 “${escapeHtml(constructionProjectDisplayName(parentProject))}” 개통 후 공사를 시작합니다.</p>`
    : "";
  const statusTag = project.status === "operating" ? "dg-tag--ok" : project.status === "planned" ? "dg-tag--plan" : project.status === "opening-ready" ? "dg-tag--express" : "dg-tag--build";
  return `<section class="dg-panel__section game-project" data-project-id="${project.id}">
    <div class="game-project__head"><span class="dg-tag ${statusTag}"><i class="dg-tag__icon" aria-hidden="true"></i>${labels[project.status]}</span><strong>${escapeHtml(constructionProjectDisplayName(project))}</strong><span class="dg-row__value">${Math.round(progress * 100)}%</span></div>
    <div class="dg-meter game-project__progress" role="progressbar" aria-label="공사 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress * 100)}"><span class="dg-meter__fill" style="width:${Math.round(progress * 100)}%"></span></div>
    <div class="dg-row"><span class="dg-row__label">공사 기간</span><span class="dg-row__value">${formatConstructionDuration(project.durationDays + project.delayDays)}</span></div>
    <div class="dg-row"><span class="dg-row__label">완공 예정</span><span class="dg-row__value">게임 ${project.expectedCompletionDay + 1}일차</span></div>
    <div class="dg-row"><span class="dg-row__label">사업비</span><span class="dg-row__value">${formatCost(project.baseCost + project.additionalCost)}</span></div>
    ${requirements.length > 0 ? `<h4 class="dg-panel__section-label">개통 조건</h4><div class="game-project__requirements">${requirements.map((item) => `<button class="game-route-item" type="button" data-project-action="${item.action}"><span class="${item.met ? "game-inspector__plus" : "game-inspector__minus"}" aria-hidden="true">${item.met ? "✓" : "!"}</span><span class="game-route-item__text"><strong>${item.label}</strong><small>${item.met ? "충족" : "미충족 · 눌러서 해결"}</small></span></button>`).join("")}</div>` : ""}
    ${orderNote}
    ${eventMarkup}
    <div class="game-project__actions">
      <button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-focus-project>지도에서 보기</button>
      ${project.status === "opening-ready" ? `<button class="dg-btn dg-btn--primary dg-btn--compact" type="button" data-open-project ${ready ? "" : "disabled"}>노선 개통</button>` : ""}
      ${cancellableProjectStatuses.has(project.status) && !("reason" in cancelPlan) ? `<button class="dg-btn dg-btn--danger-quiet dg-btn--compact" type="button" data-cancel-project>공사 취소</button>` : ""}
    </div>
    ${cancellableProjectStatuses.has(project.status) && "reason" in cancelPlan ? `<p class="game-inspector__note">공사 취소 불가 · ${escapeHtml(cancelPlan.reason)}</p>` : ""}
  </section>`;
}

function handleConstructionManagerClick(event: Event) {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
  const card = button?.closest<HTMLElement>("[data-project-id]");
  const project = constructionState.projects.find((item) => item.id === card?.dataset.projectId);
  if (!button || !project) return;
  if (button.hasAttribute("data-open-project")) {
    openConstructionProject(project.id);
    return;
  }
  if (button.hasAttribute("data-cancel-project")) {
    requestConstructionCancel(project);
    return;
  }
  const action = button.dataset.projectAction;
  if (action === "depot") {
    closeConstructionManager();
    selectedOperationRouteId = project.routeIds[0] ?? selectedOperationRouteId;
    setTool("depot");
    showToast("차량기지 건설 도구를 열었습니다.");
  } else if (action === "trains") {
    closeConstructionManager();
    selectedOperationRouteId = project.routeIds[0] ?? selectedOperationRouteId;
    updateOperationRouteOptions();
    buyTrainButton?.focus();
    showToast("열차 종류와 편성 수를 선택한 뒤 구매하세요.");
  } else if (action === "station") {
    closeConstructionManager();
    setTool("station");
    showToast("공사가 끝난 노선 위에 역을 설치하세요.");
  } else if (action === "route") {
    closeConstructionManager();
    selectRoute(project.routeIds[0] ?? null);
  } else if (button.hasAttribute("data-focus-project")) {
    closeConstructionManager();
    focusConstructionProject(project);
  }
}

async function openConstructionProject(projectId: string) {
  const project = constructionState.projects.find((item) => item.id === projectId);
  if (!project || project.status !== "opening-ready") return;
  if (project.dependsOnProjectId) {
    const parent = constructionState.projects.find((item) => item.id === project.dependsOnProjectId);
    if (!parent || parent.status !== "operating") {
      showToast(`선행 공사 ${parent?.name ?? project.dependsOnProjectId}의 개통을 먼저 완료해야 합니다.`);
      return;
    }
  }
  const requirements = getOpeningRequirements(project);
  if (!requirements.every((item) => item.met)) {
    const missing = requirements.filter((item) => !item.met).map((item) => item.label);
    showToast(`아직 개통할 수 없습니다. ${missing.join(" · ")} 조건을 완료해 주세요.`);
    renderConstructionManager();
    return;
  }
  const before = cloneState();
  try {
    if (project.pendingExtension) applyPendingLineExtension(project.pendingExtension);
    if (project.pendingPlanAddition) {
      const target = networkState.routes.find((route) => route.id === project.routeIds[0]);
      if (!target) throw new Error("분할 건설의 대상 노선이 없습니다.");
      const updated = rebuildRouteGraph(addStagedPlanSegments(target, project.pendingPlanAddition.route, project.pendingPlanAddition.segmentIds));
      networkState.routes = networkState.routes.map((route) => route.id === target.id ? updated : route);
    }
    if (project.kind === "plan" && project.sourcePlanId && project.blueprintId) applyCompletedConnectionProject(project);
    if (project.junctionBlueprint) applyCompletedJunctionProject(project);
    constructionState.replaceProjects(constructionState.projects.map((item) =>
      item.id === projectId && isValidConstructionStatusTransition(item.status, "operating")
        ? { ...item, status: "operating", openedAtDay: analysisStateOwner.current.dayIndex, pendingExtension: undefined, pendingPlanAddition: undefined }
        : item,
    ));
    synchronizeGraphReferences();
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    renderConstructionManager();
    requestUpdate("network-structure", project.routeIds[0]);
    pruneFinishedPlans();
    showToast(`${project.name} 운행을 시작했습니다.`);
    playFeedback("confirm");
  } catch (error) {
    if (routePlanningController.session?.stage === "committing") {
      routePlanningController.transition("reviewing", {
        validationErrors: [{ code: "atomic-commit-failed", message: "확정에 실패해 이전 상태로 복구했습니다.", severity: "error" }],
      });
    }
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["map-blueprints", "map-construction", "map-selection", "hud-finance", "hud-status", "active-panel"],
      rebuildRouter: false,
    });
    renderConstructionManager();
    requestUpdate("construction-progress", project.routeIds[0]);
    showError("개통 처리 중 문제가 발생해 전체 변경을 되돌렸습니다.");
    console.error(error);
  }
}

function getConnectionBlueprintRuntime() {
  const completedConnections = constructionState.plans.flatMap((plan) => plan.connections ?? []).filter((connection) => connection.status === "completed" && Boolean(connection.appliedAt));
  return {
    entityIds: new Set([...networkState.routes.map((route) => route.id), ...networkState.stations.map((station) => station.id), ...networkState.depots.map((depot) => depot.id)]),
    routeIds: new Set(networkState.routes.map((route) => route.id)),
    depotIds: new Set(networkState.depots.map((depot) => depot.id)),
    transfers: networkState.transfers
      .filter((transfer) => transfer.stationIds.length >= 2)
      .map((transfer) => ({ id: transfer.id, stationIds: [transfer.stationIds[0], transfer.stationIds[1]] as [string, string], walkMin: transfer.transferTimeMin, resistance: transfer.resistance, connectionBlueprintId: transfer.id })),
    physicalConnections: completedConnections
      .filter((connection) => connection.connectionType === "physical-track" && connection.sourceLineId && connection.targetLineId)
      .map((connection) => ({ id: connection.id, sourceLineId: connection.sourceLineId!, targetLineId: connection.targetLineId!, coordinates: connection.coordinates ?? [], connectionBlueprintId: connection.id })),
    depotAccess: completedConnections
      .filter((connection) => connection.connectionType === "depot-access")
      .map((connection) => ({ id: connection.id, depotId: connection.sourceEntityType === "depot-access" ? connection.sourceEntityId : connection.targetEntityId, lineId: connection.sourceLineId ?? connection.targetLineId ?? "", connectionBlueprintId: connection.id }))
      .filter((connection) => Boolean(connection.lineId)),
    crossings: completedConnections
      .filter((connection) => connection.connectionType === "crossing-only")
      .map((connection) => ({ id: connection.id, sourceEntityId: connection.sourceEntityId, targetEntityId: connection.targetEntityId, connectionBlueprintId: connection.id })),
    graphVersion: completedConnections.filter((connection) => connection.connectionType !== "crossing-only").length,
  };
}

function advanceConnectionToConstruction(connection: ConnectionBlueprint) {
  let next = connection;
  if (next.status === "draft") next = transitionBlueprint(next, "approved");
  if (next.status === "approved") next = transitionBlueprint(next, "scheduled");
  if (next.status === "scheduled") next = transitionBlueprint(next, "under-construction");
  if (next.status !== "under-construction") throw new Error(`Connection blueprint '${connection.id}' cannot enter construction.`);
  return next;
}

function resolveConnectionRouteId(plan: ConstructionPlan, connection: ConnectionBlueprint, side: "source" | "target") {
  return resolvePlanConnectionRouteId(plan.routes, connection, side, networkState.routes.map((route) => route.id));
}

function findConnectionStation(routeId: string, coordinate?: { lat: number; lng: number }) {
  const route = networkState.routes.find((item) => item.id === routeId);
  const fallback = route?.coordinates[0];
  const point: [number, number] | null = coordinate ? [coordinate.lat, coordinate.lng] : fallback ?? null;
  if (!point) return undefined;
  return findNearestConnectionStation({ coordinate: point, stations: [...networkState.stations], routeId })?.station;
}

function getPhysicalConnectionCoordinates(connection: ConnectionBlueprint, sourceRoute: RouteLine, targetRoute: RouteLine) {
  const declared = (connection.coordinates ?? []).map((coordinate) => [roundCoord(coordinate.lat), roundCoord(coordinate.lng)] as [number, number]);
  const plannedRoutes = constructionState.plans.find((plan) => plan.connections?.some((item) => item.id === connection.id))?.routes ?? [];
  const sourceAnchor = resolvePlanConnectionEndpoint(plannedRoutes, connection, "source", sourceRoute.nodes?.map((node) => node.position) ?? sourceRoute.coordinates);
  const targetAnchor = resolvePlanConnectionEndpoint(plannedRoutes, connection, "target", targetRoute.nodes?.map((node) => node.position) ?? targetRoute.coordinates);
  if ((connection.sourceEntityType === "blueprint-endpoint" && !sourceAnchor) ||
      (connection.targetEntityType === "blueprint-endpoint" && !targetAnchor)) {
    throw new Error("Planned connection endpoint no longer matches the built line.");
  }
  return normalizeConnectionPolyline({
    sourceEndpoints: sourceAnchor ? [sourceAnchor] : [...sourceRoute.coordinates.slice(0, 1), ...sourceRoute.coordinates.slice(-1)],
    targetEndpoints: targetAnchor ? [targetAnchor] : [...targetRoute.coordinates.slice(0, 1), ...targetRoute.coordinates.slice(-1)],
    drawnCoordinates: declared,
    sourceEndpoint: connection.sourceEndpoint,
    targetEndpoint: connection.targetEndpoint,
  }).coordinates;
}

function appendPhysicalConnectionSegment(connection: ConnectionBlueprint, sourceRoute: RouteLine, targetRoute: RouteLine) {
  const segmentId = stableEntityId("connection-segment", connection.id);
  if ((sourceRoute.segments ?? []).some((segment) => segment.id === segmentId)) return [segmentId];
  const coordinates = getPhysicalConnectionCoordinates(connection, sourceRoute, targetRoute);
  const sourceCoordinate = coordinates[0];
  const sourceNode = (sourceRoute.nodes ?? [])
    .filter((node) => coordinatesEqual(node.position, sourceCoordinate))
    .find((node) => node.kind === "endpoint") ?? (sourceRoute.nodes ?? []).find((node) => coordinatesEqual(node.position, sourceCoordinate));
  if (!sourceNode) throw new Error("Physical connection source endpoint is missing.");
  const existingTargetNode = sourceRoute.id === targetRoute.id
    ? (sourceRoute.nodes ?? []).find((node) => coordinatesEqual(node.position, coordinates.at(-1)!))
    : undefined;
  const terminalNodeId = existingTargetNode?.id ?? stableEntityId("connection-node", connection.id);
  const branchId = stableEntityId("connection-branch", connection.id);
  const segment = createConnectionSegment({
    id: segmentId,
    fromNodeId: sourceNode.id,
    toNodeId: terminalNodeId,
    coordinates,
    constructionCost: 0,
  });
  const lengthKm = segment.lengthKm;
  const branch: Branch = {
    id: branchId,
    name: `${targetRoute.name} 연결선`,
    junctionNodeId: sourceNode.id,
    terminalNodeId,
    segmentIds: [segmentId],
    dispatchWeight: 0,
  };
  const updated: RouteLine = {
    ...sourceRoute,
    nodes: dedupeById([...(sourceRoute.nodes ?? []), { id: terminalNodeId, position: coordinates.at(-1)!, kind: "endpoint" }]),
    segments: [...(sourceRoute.segments ?? []), segment],
    branches: [...(sourceRoute.branches ?? []), branch],
    servicePatterns: upsertEqualBranchPattern(sourceRoute.servicePatterns ?? [], [...(sourceRoute.branches ?? []).map((item) => item.id), branchId], sourceRoute.id),
    lengthKm: Math.round((sourceRoute.lengthKm + lengthKm) * 1000) / 1000,
  };
  networkState.routes = networkState.routes.map((route) => route.id === sourceRoute.id ? updated : route);
  return [segmentId, terminalNodeId, branchId];
}

function appendDepotAccessSegment(connection: ConnectionBlueprint, depot: Depot, route: RouteLine) {
  const segmentId = stableEntityId("depot-access-segment", connection.id);
  if ((route.segments ?? []).some((segment) => segment.id === segmentId)) return [segmentId];
  const depotPoint: [number, number] = depot.polygon.reduce(
    (sum, point) => [sum[0] + point[0] / depot.polygon.length, sum[1] + point[1] / depot.polygon.length] as [number, number],
    [0, 0],
  );
  const declared = (connection.coordinates ?? []).map((point) => [roundCoord(point.lat), roundCoord(point.lng)] as [number, number]);
  const normalized = normalizeConnectionPolyline({
    sourceEndpoints: [...route.coordinates.slice(0, 1), ...route.coordinates.slice(-1)],
    targetEndpoints: [depotPoint],
    drawnCoordinates: declared,
  });
  const coordinates = normalized.coordinates;
  const source = coordinates[0];
  const sourceNode = (route.nodes ?? []).find((node) => coordinatesEqual(node.position, source));
  if (!sourceNode) throw new Error("Depot access source endpoint is missing.");
  const terminalNodeId = stableEntityId("depot-access-node", connection.id);
  const branchId = stableEntityId("depot-access-branch", connection.id);
  const segment = createConnectionSegment({
    id: segmentId,
    fromNodeId: sourceNode.id,
    toNodeId: terminalNodeId,
    coordinates,
    constructionCost: 0,
  });
  const lengthKm = segment.lengthKm;
  const branch: Branch = {
    id: branchId,
    name: `${depot.name} depot access`,
    junctionNodeId: sourceNode.id,
    terminalNodeId,
    segmentIds: [segmentId],
    dispatchWeight: 0,
  };
  networkState.routes = networkState.routes.map((item) => item.id === route.id ? {
    ...item,
    nodes: dedupeById([...(item.nodes ?? []), { id: terminalNodeId, position: coordinates.at(-1)!, kind: "endpoint" }]),
    segments: [...(item.segments ?? []), segment],
    branches: [...(item.branches ?? []), branch],
    servicePatterns: upsertEqualBranchPattern(item.servicePatterns ?? [], [...(item.branches ?? []).map((branch) => branch.id), branchId], item.id),
    lengthKm: Math.round((item.lengthKm + lengthKm) * 1000) / 1000,
  } : item);
  return [segmentId, terminalNodeId, branchId];
}

// 여러 도메인 참조를 함께 바꾸는 원자적 트랜잭션이다. 부분 이전은 이중 적용·복구 오류를 만들 수 있어 중앙 GameState 도입 전까지 이 경계를 유지한다.
function applyCompletedConnectionProject(project: ConstructionProject) {
  const plan = constructionState.plans.find((item) => item.id === project.sourcePlanId);
  const connection = plan?.connections?.find((item) => item.id === project.blueprintId);
  if (!plan || !connection) throw new Error("Connection blueprint is missing from its construction project.");
  if (connection.status === "completed") {
    if (!connection.appliedAt || !(connection.actualEntityIds?.length)) throw new Error(`Completed connection '${connection.id}' has no applied runtime result.`);
    return connection.actualEntityIds;
  }
  const sourceRouteId = resolveConnectionRouteId(plan, connection, "source");
  const targetRouteId = resolveConnectionRouteId(plan, connection, "target");
  const sourceRoute = sourceRouteId ? networkState.routes.find((route) => route.id === sourceRouteId) : undefined;
  const targetRoute = targetRouteId ? networkState.routes.find((route) => route.id === targetRouteId) : undefined;
  const sourceStation = connection.sourceStationId ? networkState.stations.find((station) => station.id === connection.sourceStationId) : sourceRouteId ? findConnectionStation(sourceRouteId, connection.coordinates?.[0]) : undefined;
  const targetStation = connection.targetStationId ? networkState.stations.find((station) => station.id === connection.targetStationId) : targetRouteId ? findConnectionStation(targetRouteId, connection.coordinates?.at(-1)) : undefined;
  const sourceDepot = connection.sourceEntityType === "depot-access" ? networkState.depots.find((depot) => depot.id === connection.sourceEntityId) : undefined;
  const targetDepot = connection.targetEntityType === "depot-access" ? networkState.depots.find((depot) => depot.id === connection.targetEntityId) : undefined;
  const staged = advanceConnectionToConstruction(connection);
  const runtimeConnection: ConnectionBlueprint = {
    ...staged,
    sourceEntityId: sourceStation?.id ?? sourceDepot?.id ?? sourceRouteId ?? staged.sourceEntityId,
    targetEntityId: targetStation?.id ?? targetDepot?.id ?? targetRouteId ?? staged.targetEntityId,
    sourceLineId: sourceRouteId ?? staged.sourceLineId,
    targetLineId: targetRouteId ?? staged.targetLineId,
  };
  const runtime = getConnectionBlueprintRuntime();
  let actualEntityIds: string[] = [];
  if (connection.connectionType === "transfer") {
    if (!sourceStation || !targetStation) throw new Error("Transfer stations are missing.");
    completeConnectionBlueprint(runtime, runtimeConnection, { stationIds: [sourceStation.id, targetStation.id] });
    createTransferGroup([sourceStation.id, targetStation.id], false);
    const transferId = networkState.transfers.find((transfer) => transfer.stationIds.includes(sourceStation.id) && transfer.stationIds.includes(targetStation.id))?.id;
    actualEntityIds = [sourceStation.id, targetStation.id, ...(transferId ? [transferId] : [])];
  } else if (connection.connectionType === "physical-track") {
    if (!sourceRoute || !targetRoute || !sourceStation || !targetStation) throw new Error("Physical connection endpoints are incomplete.");
    completeConnectionBlueprint(runtime, runtimeConnection);
    actualEntityIds = [sourceRoute.id, targetRoute.id, sourceStation.id, targetStation.id, ...appendPhysicalConnectionSegment(connection, sourceRoute, targetRoute)];
  } else if (connection.connectionType === "depot-access") {
    const depot = sourceDepot ?? targetDepot;
    const lineId = sourceRouteId ?? targetRouteId;
    if (!depot || !lineId) throw new Error("Depot access target is missing.");
    completeConnectionBlueprint(runtime, runtimeConnection, { depotId: depot.id });
    networkState.depots = networkState.depots.map((item) => item.id === depot.id ? { ...item, connectedRouteIds: Array.from(new Set([...item.connectedRouteIds, lineId])) } : item);
    const route = networkState.routes.find((item) => item.id === lineId);
    if (!route) throw new Error("Depot access route is missing.");
    actualEntityIds = [depot.id, lineId, ...appendDepotAccessSegment(connection, depot, route)];
  } else if (connection.connectionType === "crossing-only") {
    completeConnectionBlueprint(runtime, runtimeConnection);
    actualEntityIds = [runtimeConnection.sourceEntityId, runtimeConnection.targetEntityId];
  } else {
    if (!sourceRoute || !targetRoute) throw new Error("Line merge targets are invalid.");
    const isLoop = sourceRoute.id === targetRoute.id;
    if (isLoop && (!connection.sourceEndpoint || !connection.targetEndpoint ||
      (connection.sourceEntityId === connection.targetEntityId && connection.sourceEndpoint === connection.targetEndpoint))) throw new Error("Loop endpoints are invalid.");
    completeConnectionBlueprint(runtime, runtimeConnection, {
      keepLineId: sourceRoute.id,
      merge: () => isLoop ? closeCompletedRoute(sourceRoute, getPhysicalConnectionCoordinates(connection, sourceRoute, targetRoute), connection.estimatedCost) : mergeCompletedConnectionRoutes(sourceRoute, targetRoute, connection),
    });
    actualEntityIds = [sourceRoute.id];
  }
  updatePlan(plan.id, (item) => ({
    ...item,
    connections: (item.connections ?? []).map((candidate) => candidate.id === connection.id
      ? { ...runtimeConnection, status: "completed", projectId: project.id, sourceStationId: sourceStation?.id, targetStationId: targetStation?.id, appliedAt: Date.now(), actualEntityIds }
      : candidate),
  }));
  if (connection.connectionType !== "crossing-only") {
    transitRouterCache.invalidate();
  }
  return actualEntityIds;
}

function closeCompletedRoute(route: RouteLine, bridge: Array<[number, number]>, cost: number) {
  const coordinates = closeRouteGeometry(route.coordinates, bridge);
  const closed = rebuildRouteGraph({
    ...route,
    coordinates,
    lengthKm: Math.round(polylineLengthMeters(coordinates)) / 1000,
    constructionCost: route.constructionCost + cost,
  });
  networkState.routes = networkState.routes.map((item) => item.id === route.id ? closed : item);
  operationsState.services = operationsState.services.map((service) => {
    if (service.ownerRouteId !== route.id || service.routeIds.length !== 1 || service.branchIds.length !== 0 || service.pathOptionId !== `${route.id}:trunk`) return service;
    const direction = routePathDirection(route.coordinates, service.pathCoordinates);
    return direction ? { ...service, pathCoordinates: direction === "reverse" ? [...coordinates].reverse() : coordinates } : service;
  });
  synchronizeGraphReferences();
}

function mergeCompletedConnectionRoutes(first: RouteLine, second: RouteLine, connection: ConnectionBlueprint) {
  const bridge = getPhysicalConnectionCoordinates(connection, first, second);
  const sourceHint = bridge[0];
  const targetHint = bridge.at(-1)!;
  const mergedGeometry = mergeRouteGeometry({
    first: first.coordinates,
    second: second.coordinates,
    firstHint: sourceHint,
    secondHint: targetHint,
    bridge,
  });
  const merged = rebuildRouteGraph({
    ...first,
    coordinates: mergedGeometry.coordinates,
    lengthKm: Math.round((first.lengthKm + second.lengthKm + polylineLengthMeters(bridge) / 1000) * 1000) / 1000,
    constructionCost: first.constructionCost + second.constructionCost,
    riverCrossings: first.riverCrossings + second.riverCrossings,
    mountainSegments: first.mountainSegments + second.mountainSegments,
    branches: [...(first.branches ?? []), ...(second.branches ?? [])],
    nodes: [...(first.nodes ?? []), ...(second.nodes ?? [])],
    segments: [...(first.segments ?? []), ...(second.segments ?? [])],
  });
  networkState.routes = networkState.routes.filter((route) => route.id !== second.id).map((route) => route.id === first.id ? merged : route);
  networkState.stations = mergeDuplicateStations(networkState.stations.map((station) => ({ ...station, connectedRouteIds: Array.from(new Set(station.connectedRouteIds.map((id) => id === second.id ? first.id : id))) })));
  operationsState.fleets = operationsState.fleets.map((fleet) => fleet.routeId === second.id ? { ...fleet, routeId: first.id } : fleet);
  networkState.depots = networkState.depots.map((depot) => ({ ...depot, connectedRouteIds: Array.from(new Set(depot.connectedRouteIds.map((id) => id === second.id ? first.id : id))) }));
  operationsState.expressConfigs = mergeExpressConfigs(first.id, second.id);
  constructionState.replaceProjects(constructionState.projects.map((project) => ({
    ...project,
    routeIds: Array.from(new Set(project.routeIds.map((id) => id === second.id ? first.id : id))),
    pendingExtension: project.pendingExtension?.targetLineId === second.id
      ? { ...project.pendingExtension, targetLineId: first.id }
      : project.pendingExtension,
  })));
  constructionState.replacePlans(constructionState.plans.map((plan) => ({
    ...plan,
    routes: plan.routes.map((route) => ({
      ...route,
      actualRouteId: route.actualRouteId === second.id ? first.id : route.actualRouteId,
      rootLineId: route.rootLineId === second.id ? first.id : route.rootLineId,
      targetLineId: route.targetLineId === second.id ? first.id : route.targetLineId,
      actualExtension: route.actualExtension?.routeId === second.id ? { ...route.actualExtension, routeId: first.id } : route.actualExtension,
    })),
    connections: (plan.connections ?? []).map((item) => ({
      ...item,
      sourceLineId: item.sourceLineId === second.id ? first.id : item.sourceLineId,
      targetLineId: item.targetLineId === second.id ? first.id : item.targetLineId,
      sourceEntityId: item.sourceEntityId === second.id ? first.id : item.sourceEntityId,
      targetEntityId: item.targetEntityId === second.id ? first.id : item.targetEntityId,
    })),
  })));
  cleanupTransferData();
}

function advanceJunctionToConstruction(junction: JunctionBlueprint) {
  let next = junction;
  if (next.status === "draft") next = transitionBlueprint(next, "approved");
  if (next.status === "approved") next = transitionBlueprint(next, "scheduled");
  if (next.status === "scheduled") next = transitionBlueprint(next, "under-construction");
  if (next.status !== "under-construction") throw new Error(`Junction blueprint '${junction.id}' cannot enter construction.`);
  return next;
}

// 노선·segment·branch·blueprint를 함께 바꾸는 원자적 트랜잭션이다. 중앙 GameState 없이 부분 이전하지 않는다.
function applyCompletedJunctionProject(project: ConstructionProject) {
  const junction = project.junctionBlueprint;
  const targetRoute = junction ? networkState.routes.find((route) => route.id === junction.targetLineId) : undefined;
  if (!junction || !targetRoute) throw new Error("Junction construction target is missing.");
  if (junction.status === "completed") return targetRoute.id;
  const staged = advanceJunctionToConstruction(junction);
  const sourceSegment = (targetRoute.segments ?? []).find((segment) => segment.id === staged.sourceSegmentId);
  if (!sourceSegment) throw new Error("Junction source segment is missing.");
  const junctionNodeId = stableEntityId("junction-node", staged.id);
  const branchId = stableEntityId("branch", staged.id);
  completeJunctionBlueprint(
    {
      lineId: targetRoute.id,
      segments: targetRoute.segments ?? [],
      nodes: (targetRoute.nodes ?? []).map((node) => ({
        ...node,
        kind: node.kind === "endpoint" ? "endpoint" as const : "control" as const,
      })),
      branches: (targetRoute.branches ?? []).map((branch) => ({ id: branch.id, junctionNodeId: branch.junctionNodeId })),
    },
    staged,
    { junctionNodeId, branchId },
  );
  const [left, right] = splitSegmentAtJunction(sourceSegment, staged, junctionNodeId);
  const branchCoordinates = [...project.coordinates];
  const junctionPosition: [number, number] = [roundCoord(staged.position.lat), roundCoord(staged.position.lng)];
  if (!branchCoordinates[0] || !coordinatesEqual(branchCoordinates[0], junctionPosition)) branchCoordinates.unshift(junctionPosition);
  if (branchCoordinates.length < 2) throw new Error("Junction branch geometry is invalid.");
  const terminalNodeId = stableEntityId("branch-terminal", staged.id);
  const branchSegmentId = stableEntityId("branch-segment", staged.id);
  const branchLength = polylineLengthMeters(branchCoordinates) / 1000;
  const branchSegment: RouteSegment = {
    id: branchSegmentId,
    fromNodeId: junctionNodeId,
    toNodeId: terminalNodeId,
    coordinates: branchCoordinates,
    lengthKm: branchLength,
    terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
    constructionMode: "bridge",
    constructionCost: project.baseCost,
    enabled: true,
  };
  const insertionIndex = findPolylineInsertionIndex(targetRoute.coordinates, junctionPosition);
  const coordinates = targetRoute.coordinates.some((coordinate) => coordinatesEqual(coordinate, junctionPosition))
    ? targetRoute.coordinates
    : [...targetRoute.coordinates.slice(0, insertionIndex), junctionPosition, ...targetRoute.coordinates.slice(insertionIndex)];
  const branch: Branch = {
    id: branchId,
    name: `${targetRoute.name} branch ${(targetRoute.branches?.length ?? 0) + 1}`,
    junctionNodeId,
    terminalNodeId,
    segmentIds: [branchSegmentId],
    dispatchWeight: 1,
  };
  const updated: RouteLine = {
    ...targetRoute,
    coordinates,
    nodes: dedupeById([...(targetRoute.nodes ?? []), { id: junctionNodeId, position: junctionPosition, kind: "branch" }, { id: terminalNodeId, position: branchCoordinates.at(-1)!, kind: "endpoint" }]),
    segments: (targetRoute.segments ?? []).flatMap((segment) => segment.id === sourceSegment.id ? [left, right, branchSegment] : [segment]),
    branches: [...(targetRoute.branches ?? []), branch],
    servicePatterns: upsertEqualBranchPattern(targetRoute.servicePatterns ?? [], [...(targetRoute.branches ?? []).map((item) => item.id), branchId], targetRoute.id),
    lengthKm: Math.round((targetRoute.lengthKm + branchLength) * 1000) / 1000,
    constructionCost: targetRoute.constructionCost + project.baseCost,
  };
  networkState.routes = networkState.routes.map((route) => route.id === targetRoute.id ? updated : route);
  constructionState.replaceProjects(constructionState.projects.map((item) => item.id === project.id ? { ...item, junctionBlueprint: { ...staged, status: "completed" } } : item));
  transitRouterCache.invalidate();
  return updated.id;
}

function applyPendingLineExtension(extension: LineExtensionPayload) {
  const targetRoute = networkState.routes.find((route) => route.id === extension.targetLineId);
  if (!targetRoute) throw new Error("Extension target route missing.");
  const updated = rebuildRouteGraph(mergeLineExtension(targetRoute, extension));
  networkState.routes = networkState.routes.map((route) => route.id === targetRoute.id ? updated : route);
}

function createLineExtensionPayload(
  targetLineId: string,
  atStart: boolean,
  coordinates: Array<[number, number]>,
  lengthKm: number,
  constructionCost: number,
  riverCrossings: number,
  mountainSegments: number,
): LineExtensionPayload {
  return {
    targetLineId,
    atStart,
    coordinates,
    lengthKm,
    constructionCost,
    riverCrossings,
    mountainSegments,
  };
}

function getPlannedExtensionSegments(route: PlannedRoute, parent: PlannedRoute) {
  // 새 형태 조각은 새 구간만 담고 있다(src/domain/extensionChain.ts).
  if (route.extensionGeometry === "addition") return route.segments;
  const parentSegmentCount = parent.segments.length;
  return route.extensionAtStart
    ? route.segments.slice(0, Math.max(0, route.segments.length - parentSegmentCount))
    : route.segments.slice(Math.min(parentSegmentCount, route.segments.length));
}

function getPlannedExtensionCoordinates(route: PlannedRoute, parent: PlannedRoute): Array<[number, number]> {
  if (route.extensionGeometry === "addition") return route.coordinates;
  const parentCoordinateCount = parent.coordinates.length;
  if (route.extensionAtStart) {
    const addedCoordinateCount = Math.max(0, route.coordinates.length - parentCoordinateCount);
    return route.coordinates.slice(0, addedCoordinateCount + 1).reverse();
  }
  return route.coordinates.slice(Math.max(0, parentCoordinateCount - 1));
}

function createPlannedRouteBase(plannedRoute: PlannedRoute, selectedSegments: readonly RouteSegment[]): RouteLine {
  return {
    id: createId("route"), name: plannedRoute.name, color: plannedRoute.color, trainType: normalizeTrainType(plannedRoute.trainType),
    coordinates: [], lengthKm: 0, constructionCost: 0, riverCrossings: 0, mountainSegments: 0,
    riverMode: selectedSegments.some((segment) => segment.constructionMode === "tunnel") ? "tunnel" : "bridge",
    visibility: "public", localServiceEnabled: true, expressServiceEnabled: false, operationPaused: false,
  };
}

function createPendingExtensionProject(
  targetRoute: RouteLine,
  pendingExtension: LineExtensionPayload,
  durationDays: number,
  sourcePlanId?: string,
  dependsOnProjectId?: string,
  blueprintId?: string,
): ConstructionProject {
  const normalizedDuration = Math.max(1, durationDays);
  return {
    id: createId("construction"),
    name: `${targetRoute.name} 연장`,
    kind: "extension",
    status: "scheduled",
    routeIds: [targetRoute.id],
    stationIds: [],
    depotIds: [],
    coordinates: pendingExtension.coordinates,
    startedDay: analysisStateOwner.current.dayIndex,
    durationDays: normalizedDuration,
    elapsedDays: 0,
    expectedCompletionDay: analysisStateOwner.current.dayIndex + normalizedDuration,
    baseCost: pendingExtension.constructionCost,
    additionalCost: 0,
    delayDays: 0,
    events: [],
    sourcePlanId,
    dependsOnProjectId,
    blueprintId,
    pendingExtension,
  };
}

function focusConstructionProject(project: ConstructionProject) {
  if (project.coordinates.length > 1) {
    map.fitBounds(L.latLngBounds(project.coordinates.map(([lat, lng]) => L.latLng(lat, lng))), { padding: [50, 50], maxZoom: 15 });
  } else if (project.coordinates.length === 1) {
    map.flyTo(L.latLng(project.coordinates[0][0], project.coordinates[0][1]), 16);
  } else if (project.routeIds[0]) {
    selectRoute(project.routeIds[0]);
  }
}

function updateConstructionBadge() {
  const activeCount = constructionState.projects.filter((project) => project.status !== "operating").length;
  if (constructionProjectBadge) {
    constructionProjectBadge.hidden = activeCount === 0;
    constructionProjectBadge.textContent = String(activeCount);
  }
  constructionManagerButton?.classList.toggle("active-projects", activeCount > 0);
}

function applyDepotConstructionDraft(draft: ConstructionDraft) {
  const polygon = draft.polygon;
  if (!polygon) throw new Error("Depot polygon missing");
  const areaHa = calculatePolygonAreaHa(polygon);
  const level = 1;
  const depot: Depot = {
    id: createId("depot"),
    name: `Depot ${networkState.depots.length + 1}`,
    polygon: polygon.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
    areaHa,
    capacity: calculateDepotCapacity(areaHa, level),
    maintenanceCost: calculateDepotMaintenance(areaHa, level),
    connectedRouteIds: draft.connectedRouteIds ?? [],
    level,
    constructionCost: draft.analysis.totalCost,
    constructionDays: draft.analysis.durationDays,
  };
  networkState.depots = [...networkState.depots, depot];
  return depot.id;
}

function applyEditConstructionDraft(draft: ConstructionDraft) {
  const route = networkState.routes.find((item) => item.id === draft.routeId);
  if (!route) throw new Error("Edited route missing");
  const coordinates = draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)] as [number, number]);
  const updated = rebuildRouteGraph({
    ...route,
    coordinates,
    lengthKm: Math.round(calculateLengthKmPrecise(draft.points) * 10) / 10,
    constructionCost: Math.max(0, route.constructionCost + draft.analysis.totalCost),
  });
  networkState.routes = networkState.routes.map((item) => (item.id === route.id ? updated : item));
  return route.id;
}

function applyRouteConstructionDraft(draft: ConstructionDraft) {
  const cost = draft.analysis.totalCost;
  const riverCount = draft.analysis.riverCrossings.length;
  const mountainSegments = draft.analysis.segments.filter((segment) => segment.mountainLengthKm > 0).length;
  if (draft.kind === "branch") {
    const branch = draft.branch;
    const targetRoute = networkState.routes.find((route) => route.id === branch?.routeId);
    if (!branch || !targetRoute) throw new Error("Branch target missing");
    if (branch.junctionBlueprint) {
      return applyCompletedJunctionProject({
        id: createId("construction"),
        name: `${targetRoute.name} branch`,
        kind: "branch",
        status: "opening-ready",
        routeIds: [targetRoute.id],
        stationIds: [],
        depotIds: [],
        coordinates: draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
        startedDay: analysisStateOwner.current.dayIndex,
        durationDays: 1,
        elapsedDays: 1,
        expectedCompletionDay: analysisStateOwner.current.dayIndex,
        baseCost: cost,
        additionalCost: 0,
        delayDays: 0,
        events: [],
        junctionBlueprint: branch.junctionBlueprint,
      });
    }
    const junctionPosition: [number, number] = [roundCoord(branch.junctionLatLng.lat), roundCoord(branch.junctionLatLng.lng)];
    const insertionIndex = findRouteInsertionIndex(targetRoute.coordinates, branch.junctionLatLng);
    const existingCoordinateIndex = targetRoute.coordinates.findIndex((coordinate) => coordinatesEqual(coordinate, junctionPosition));
    const trunkCoordinates =
      existingCoordinateIndex >= 0
        ? targetRoute.coordinates
        : [...targetRoute.coordinates.slice(0, insertionIndex), junctionPosition, ...targetRoute.coordinates.slice(insertionIndex)];
    const migrated = rebuildRouteGraph({ ...targetRoute, coordinates: trunkCoordinates });
    const junctionNode = migrated.nodes?.find((node) => coordinatesEqual(node.position, junctionPosition));
    if (!junctionNode) throw new Error("Branch junction missing");
    junctionNode.kind = "branch";
    const branchGraph = createGraphForDraftPath(draft, junctionNode.id);
    const terminalNode = branchGraph.nodes[branchGraph.nodes.length - 1];
    const nextBranch: Branch = {
      id: createId("branch"),
      name: `${targetRoute.name} 분기 ${(migrated.branches?.length ?? 0) + 1}`,
      junctionNodeId: junctionNode.id,
      terminalNodeId: terminalNode.id,
      segmentIds: branchGraph.segments.map((segment) => segment.id),
      dispatchWeight: 1,
    };
    const branchIds = [...(migrated.branches ?? []).map((item) => item.id), nextBranch.id];
    const updatedRoute: RouteLine = {
      ...migrated,
      nodes: dedupeById([...(migrated.nodes ?? []), ...branchGraph.nodes]),
      segments: [...(migrated.segments ?? []), ...branchGraph.segments],
      branches: [...(migrated.branches ?? []), nextBranch],
      servicePatterns: upsertEqualBranchPattern(migrated.servicePatterns ?? [], branchIds, migrated.id),
      lengthKm: Math.round((migrated.lengthKm + draft.analysis.lengthKm) * 10) / 10,
      constructionCost: migrated.constructionCost + cost,
      riverCrossings: migrated.riverCrossings + riverCount,
      mountainSegments: migrated.mountainSegments + mountainSegments,
    };
    networkState.routes = networkState.routes.map((route) => (route.id === targetRoute.id ? updatedRoute : route));
    return updatedRoute.id;
  }
  if (draft.kind === "repair") {
    const repair = draft.repair;
    const targetRoute = networkState.routes.find((route) => route.id === repair?.routeId);
    if (!repair || !targetRoute) throw new Error("Repair target missing");
    const insertedPointCount = Math.max(0, draft.points.length - 2);
    const removedSegmentLength =
      map.distance(
        L.latLng(targetRoute.coordinates[repair.gapIndex][0], targetRoute.coordinates[repair.gapIndex][1]),
        L.latLng(targetRoute.coordinates[repair.gapIndex + 1][0], targetRoute.coordinates[repair.gapIndex + 1][1]),
      ) / 1000;
    const nextCoordinates = [
      ...targetRoute.coordinates.slice(0, repair.gapIndex + 1),
      ...draft.points.slice(1, -1).map((point) => [roundCoord(point.lat), roundCoord(point.lng)] as [number, number]),
      ...targetRoute.coordinates.slice(repair.gapIndex + 1),
    ];
    const disabledSegments = (targetRoute.disabledSegments ?? [])
      .filter((index) => index !== repair.gapIndex)
      .map((index) => (index > repair.gapIndex ? index + insertedPointCount : index));
    let updatedRoute = rebuildRouteGraph({
      ...targetRoute,
      coordinates: nextCoordinates,
      disabledSegments,
      lengthKm: Math.round(Math.max(0, targetRoute.lengthKm - removedSegmentLength + draft.analysis.lengthKm) * 10) / 10,
      constructionCost: targetRoute.constructionCost + cost,
      riverCrossings: targetRoute.riverCrossings + riverCount,
      mountainSegments: targetRoute.mountainSegments + mountainSegments,
    });
    updatedRoute = applyDraftMetadataToRoute(updatedRoute, draft);
    networkState.routes = networkState.routes.map((route) => (route.id === targetRoute.id ? updatedRoute : route));
    return updatedRoute.id;
  }
  if (draft.kind === "extension") {
    const extension = draft.extension;
    const targetRoute = networkState.routes.find((route) => route.id === extension?.routeId);
    if (!extension || !targetRoute) throw new Error("Extension target missing");
    const payload = createLineExtensionPayload(
      targetRoute.id,
      extension.atStart,
      draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
      draft.analysis.lengthKm,
      cost,
      riverCount,
      mountainSegments,
    );
    let updatedRoute = rebuildRouteGraph(mergeLineExtension(targetRoute, payload));
    updatedRoute = applyDraftMetadataToRoute(updatedRoute, draft);
    networkState.routes = networkState.routes.map((route) => (route.id === targetRoute.id ? updatedRoute : route));
    return updatedRoute.id;
  }
  let route: RouteLine = {
    id: createId("route"),
    name: draftRouteName || `Line ${networkState.routes.length + 1}`,
    trainType: draftRouteTrainType,
    color: selectedColor,
    coordinates: draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
    lengthKm: Math.round(draft.analysis.lengthKm * 10) / 10,
    constructionCost: cost,
    riverCrossings: riverCount,
    mountainSegments,
    riverMode: draft.analysis.riverCrossings.some((crossing) => crossing.mode === "tunnel") ? "tunnel" : "bridge",
    visibility: "public",
    localServiceEnabled: true,
    expressServiceEnabled: false,
    operationPaused: false,
  };
  route = applyDraftMetadataToRoute(rebuildRouteGraph(route), draft);
  networkState.routes = [...networkState.routes, route];
  return route.id;
}

function createGraphForDraftPath(draft: ConstructionDraft, firstNodeId: string) {
  const coordinates = draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)] as [number, number]);
  const nodes = coordinates.map((position, index): RouteNode => ({
    id: index === 0 ? firstNodeId : createId("node"),
    position,
    kind: index === coordinates.length - 1 ? "endpoint" : index === 0 ? "branch" : "control",
  }));
  const segments = draft.analysis.segments.map((impact, index) => createSegmentFromImpact(impact, nodes[index].id, nodes[index + 1].id, draft.analysis.riverCrossings));
  return { nodes, segments };
}

function applyDraftMetadataToRoute(route: RouteLine, draft: ConstructionDraft) {
  const impacts = draft.analysis.segments;
  return {
    ...route,
    segments: (route.segments ?? []).map((segment) => {
      const impact = impacts.find((item) => segmentMatchesImpact(segment, item));
      return impact ? createSegmentFromImpact(impact, segment.fromNodeId, segment.toNodeId, draft.analysis.riverCrossings, segment.id) : segment;
    }),
  };
}

function segmentMatchesImpact(segment: RouteSegment, impact: ConstructionSegmentImpact) {
  const first = segment.coordinates[0];
  const last = segment.coordinates[segment.coordinates.length - 1];
  const [impactFirst, impactLast] = impact.coordinates;
  return (coordinatesEqual(first, impactFirst) && coordinatesEqual(last, impactLast)) || (coordinatesEqual(first, impactLast) && coordinatesEqual(last, impactFirst));
}

function createSegmentFromImpact(
  impact: ConstructionSegmentImpact,
  fromNodeId: string,
  toNodeId: string,
  choices: RiverCrossingChoice[],
  id: string = createId("segment"),
): RouteSegment {
  const crossings = choices
    .filter((choice) => impact.riverCrossingIds.includes(choice.id) && choice.mode)
    .map((choice) => ({
      id: choice.id,
      position: choice.position,
      mode: choice.mode!,
      cost: getRiverCrossingCost(choice.mode!),
    }));
  const riverCost = crossings.reduce((sum, crossing) => sum + crossing.cost, 0);
  const constructionMode = crossings.some((crossing) => crossing.mode === "tunnel") ? "tunnel" : "bridge";
  return {
    id,
    fromNodeId,
    toNodeId,
    coordinates: impact.coordinates,
    lengthKm: impact.lengthKm,
    terrainImpact: { riverCrossings: crossings.length, mountainSegments: impact.mountainLengthKm > 0 ? 1 : 0 },
    constructionMode,
    constructionCost: impact.baseCost + impact.mountainCost + riverCost,
    enabled: true,
    riverCrossings: crossings,
    mountainLengthKm: impact.mountainLengthKm,
    constructionDays: Math.round(
      impact.lengthKm * baseConstructionDaysPerKm +
        impact.mountainLengthKm * 80 +
        crossings.reduce((sum, crossing) => sum + (crossing.mode === "bridge" ? bridgeConstructionDays : tunnelConstructionDays), 0),
    ),
  };
}

const stationNameLookupCache = new Map<string, Promise<NearbyStationNames | null>>();
const placeNameMatchCache = new Map<string, Promise<StationNameMatch[]>>();
const pendingStationNameTargets = new Map<string, { actualStationId?: string }>();

/** 자동 이름·같은 이름 알림의 비동기 흐름. 저장소 변경은 아래 콜백이 맡는다. */
const stationNamingFlow = new StationNamingFlowController({
  fetch: (url, init) => fetch(url, init),
  fetchOverpass: (query, signal, timeoutMs) => fetchOverpass(query, signal, timeoutMs),
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle),
  distanceMeters: geoDistanceMeters,
  getCityId: () => metaState.current.cityId,
  getSlotId: () => metaState.current.slotId,
  isAutoNamingEnabled: () => settings.autoStationNaming,
  getStations: () => networkState.stations,
  getPlans: () => constructionState.plans,
  getRoutes: () => networkState.routes,
  stationNameLookupCache,
  placeNameMatchCache,
  pendingStationNameTargets,
  applyAutomaticName: applyAutomaticStationName,
  isInspectorOpen: () => Boolean(stationManagerDialog && !stationManagerDialog.hidden),
  isInspectorShowingStation: (stationId) => selectedStationManagerId === stationId,
  isNameFieldFocused: () => document.activeElement instanceof HTMLElement && document.activeElement.id === "stationManagerName",
  openInspector: (stationId) => openStationManager(stationId),
  renderInspector: () => renderStationManager(),
  refreshInspectorIfOpen: () => renderStationManagerIfOpen(),
  createTransfer: connectStationsAsTransfer,
  showToast,
});

/** 자동 이름·같은 이름 판정에 쓰는 두 좌표의 거리(m). 지도와 같은 구면 거리. */
function geoDistanceMeters(a: [number, number], b: [number, number]) {
  return map.distance(L.latLng(a[0], a[1]), L.latLng(b[0], b[1]));
}

function createAutomaticStationName(position: LatLng, fallbackName: string, excludingId?: string) {
  if (!settings.autoStationNaming) return fallbackName;
  const places = stationNamePlaces[metaState.current.cityId]
    .map((place) => ({ ...place, distance: map.distance(position, L.latLng(place.position[0], place.position[1])) }))
    .filter((place) => place.distance <= 1500)
    .sort((a, b) => a.distance - b.distance);
  // 주변 역이 이미 쓰는 이름은 건너뛰고 다른 후보를 쓴다. 모두 쓰이고 있으면 가장 가까운 이름을 그대로 쓴다.
  const baseName = stationNamingFlow.availableStationName([position.lat, position.lng], excludingId, places.map((place) => place.name))
    ?? places[0]?.name
    ?? cityConfigs[metaState.current.cityId].name;
  return stationNamingFlow.makeUniqueStationName(baseName, [position.lat, position.lng], excludingId);
}

/** 자동 이름 후보를 찾아 주변 역이 쓰지 않는 이름을 적용한다. 적용은 아래 콜백이 맡는다. */
async function applyAutomaticStationName(input: ApplyAutomaticStationNameInput) {
  const { target, latestId, planned, updatingActual, nextName } = input;
  if (updatingActual) {
    // 환승역은 이름 하나를 함께 쓴다: 자동 이름도 묶인 역 전체에 같은 이름으로 적용한다.
    const groupId = networkState.stations.find((station) => station.id === latestId)?.transferGroupId;
    networkState.stations = networkState.stations.map((station) =>
      station.id === latestId || (groupId !== undefined && station.transferGroupId === groupId)
        ? { ...station, name: nextName }
        : station);
    if (target.kind === "planned" && planned?.name === target.initialName) {
      updatePlan(target.planId, (plan) => ({ ...plan, stations: plan.stations.map((station) => station.id === target.id ? { ...station, name: nextName } : station) }));
    }
  } else if (target.kind === "planned") {
    updatePlan(target.planId, (plan) => ({
      ...plan,
      stations: plan.stations.map((station) => station.id === target.id ? { ...station, name: nextName } : station),
    }));
  }
  requestStateSave();
  if (updatingActual) {
    reconcileMapStations(latestId);
    updateHud();
    if (planned) renderPlanningDialog();
  } else {
    reconcileBlueprints();
    renderPlanningDialog();
  }
  setText(facilityReadout, `${nextName} · 주변 역·지역명 자동 적용`);
  if (updatingActual) {
    // 이름을 함께 바꾼 환승역 구성원 모두에서 같은 이름 역이 생겼는지 확인한다.
    const renamedGroupId = networkState.stations.find((station) => station.id === latestId)?.transferGroupId;
    const renamedStations = networkState.stations.filter((station) =>
      station.id === latestId || (renamedGroupId !== undefined && station.transferGroupId === renamedGroupId));
    const conflicted = renamedStations.find((station) => stationNamingFlow.describeNameConflict(station));
    if (conflicted) stationNamingFlow.revealNameConflict(conflicted);
  }
}

/** 역·기지처럼 한 점에 짓는 시설이 보유 지역 안인지 확인한다. 그 자리의 경계 조각은 미리 불러 둔다. */
function requireOwnedRegionAt(position: LatLng, action: string) {
  const cityId = metaState.current.cityId;
  const owned = currentOwnedRegionIds();
  const region = findRegionAt(cityId, position.lat, position.lng, 300, owned);
  if (!region) {
    // 보유 지역 경계는 항상 불러와 있으므로 여기서 찾지 못하면 관리 지역 밖이다.
    showToast(`관리 지역 밖에는 ${action}할 수 없습니다. 인근 시·군을 먼저 구매하세요.`);
    return false;
  }
  if (!owned.includes(region.id)) {
    showToast(`"${region.name}" 지역을 먼저 구매한 뒤 ${action}하세요.`);
    return false;
  }
  return true;
}

function createStationAt(point: L.Point) {
  if (planningMode) {
    createPlannedStationAt(point);
    return;
  }
  const snap = findNearestRoutePoint(point);
  if (!snap || snap.distancePx > stationSnapPx) {
    showToast("역이 노선에서 너무 멉니다. 확대한 뒤 노선 위를 직접 눌러 주세요.");
    setText(facilityReadout, "노선 위를 터치하세요");
    return;
  }
  if (!requireOwnedRegionAt(snap.latLng, "역을 설치")) return;

  pushHistory();
  const connectedRouteIds = [snap.route.id];
  const stationId = createId("station");
  const stationName = createAutomaticStationName(snap.latLng, `Station ${networkState.stations.length + 1}`, stationId);
  const station: Station = {
    id: stationId,
    name: stationName,
    position: [roundCoord(snap.latLng.lat), roundCoord(snap.latLng.lng)],
    demand: estimateStationDemand(snap.latLng, connectedRouteIds.length),
    connectedRouteIds,
    routeNodeIds: connectedRouteIds
      .map((routeId) => findNearestGraphNodeId(networkState.routes.find((route) => route.id === routeId), snap.latLng))
      .filter((id): id is string => Boolean(id)),
  };
  networkState.stations = [...networkState.stations, station];
  if (usesConstructionTimeline()) {
    constructionState.replaceProjects([...constructionState.projects, createStationConstructionProject(station)]);
    applyTutorialConstructionBoost("station", station.id);
  }
  playFeedback("build");
  redoStack = [];
  requestStateSave();
  requestUpdate("network-structure", station.id);
  if (settings.autoStationNaming) {
    setText(facilityReadout, `${station.name} · 주변 지역명으로 자동 지정`);
    void stationNamingFlow.refineAutomaticStationName({ kind: "actual", id: station.id, initialName: station.name });
  }
  // 같은 이름의 역이 근처에 있으면 역 정보 창에서 이름 변경·환승역 지정을 고르게 한다.
  stationNamingFlow.revealNameConflict(station);
}

function selectTransferStation(point: L.Point) {
  const plan = planningMode ? getActivePlan(false) : null;
  const actual = findNearestStation(point, 28);
  const planned = plan ? findNearestPlannedStation(point, plan, 28) : null;
  const actualDistance = actual ? point.distanceTo(map.latLngToContainerPoint(L.latLng(actual.position[0], actual.position[1]))) : Number.POSITIVE_INFINITY;
  const plannedDistance = planned ? point.distanceTo(map.latLngToContainerPoint(L.latLng(planned.position[0], planned.position[1]))) : Number.POSITIVE_INFINITY;
  const endpoint: ManualTransferEndpoint | null =
    plannedDistance < actualDistance && planned ? { kind: "planned", id: planned.id } : actual ? { kind: "actual", id: actual.id } : planned ? { kind: "planned", id: planned.id } : null;
  if (!endpoint) {
    setText(facilityReadout, planningMode ? "기존역 또는 계획역을 선택하세요" : "해제할 환승역을 선택하세요");
    return;
  }
  if (!planningMode) {
    if (endpoint.kind === "actual" && actual?.transferGroupId) {
      removeTransferGroup(actual.transferGroupId, actual.id);
    } else if (endpoint.kind === "actual" && actual && actual.connectedRouteIds.length > 1) {
      removeStandaloneMultiRouteStation(actual);
    } else {
      selectedManualTransferEndpoints = [];
      selectedTransferStationIds = [];
      selectedPlannedStationIds = [];
      setText(facilityReadout, "일반역입니다 · 해제할 기존 환승역을 선택하세요");
      showToast("공사 모드에서는 기존 환승 연결 해제만 지원합니다.");
      requestUpdate("network-structure", actual?.id);
    }
    return;
  }
  selectedManualTransferEndpoints = [...selectedManualTransferEndpoints.filter((item) => item.kind !== endpoint.kind || item.id !== endpoint.id), endpoint].slice(-2);
  selectedTransferStationIds = selectedManualTransferEndpoints.filter((item) => item.kind === "actual").map((item) => item.id);
  selectedPlannedStationIds = selectedManualTransferEndpoints.filter((item) => item.kind === "planned").map((item) => item.id);
  const label = endpoint.kind === "actual" ? actual?.name ?? "기존역" : planned?.name ?? "계획역";
  if (selectedManualTransferEndpoints.length < 2) {
    playFeedback("select");
    setText(facilityReadout, `${label} 선택 · 연결할 두 번째 역을 선택하세요`);
    requestUpdate("selection", endpoint.kind === "actual" ? endpoint.id : undefined);
    return;
  }

  const actualStationIds = selectedManualTransferEndpoints.filter((item) => item.kind === "actual").map((item) => item.id);
  const plannedStationIds = selectedManualTransferEndpoints.filter((item) => item.kind === "planned").map((item) => item.id);
  pushHistory();
  if (plannedStationIds.length === 0) {
    createTransferGroup(actualStationIds, false);
    showToast("기존역 환승 그룹을 만들었습니다.");
    playFeedback("build");
  } else if (plan) {
    const selectedPoints = [
      ...actualStationIds.map((id) => networkState.stations.find((station) => station.id === id)).filter(Boolean).map((station) => L.latLng((station as Station).position[0], (station as Station).position[1])),
      ...plannedStationIds.map((id) => plan.stations.find((station) => station.id === id)).filter(Boolean).map((station) => L.latLng((station as PlannedStation).position[0], (station as PlannedStation).position[1])),
    ];
    const distance = selectedPoints.length === 2 ? map.distance(selectedPoints[0], selectedPoints[1]) : 0;
    const duplicate = plan.transfers.some(
      (transfer) =>
        transfer.stationIds.length === plannedStationIds.length &&
        transfer.actualStationIds?.length === actualStationIds.length &&
        plannedStationIds.every((id) => transfer.stationIds.includes(id)) &&
        actualStationIds.every((id) => transfer.actualStationIds?.includes(id)),
    );
    if (!duplicate)
      updatePlan(plan.id, (item) => ({
        ...item,
        transfers: [...item.transfers, { id: createId("planned-transfer"), stationIds: plannedStationIds, actualStationIds, expectedEffect: Math.round(Math.max(4, 22 - distance / 80)), completed: false }],
      }));
    showToast(duplicate ? "이미 같은 환승 계획이 있습니다." : "환승 계획을 추가했습니다.");
    playFeedback(duplicate ? "select" : "plan");
  }
  selectedManualTransferEndpoints = [];
  selectedTransferStationIds = [];
  selectedPlannedStationIds = [];
  redoStack = [];
  requestStateSave();
  requestUpdate("network-structure", actualStationIds[0]);
}

function removeTransferGroup(transferGroupId: string, focusedStationId?: string) {
  const transfer = networkState.transfers.find((item) => item.id === transferGroupId);
  if (!transfer) {
    const staleMemberIds = new Set(
      networkState.stations.filter((station) => station.transferGroupId === transferGroupId).map((station) => station.id),
    );
    if (staleMemberIds.size > 0) {
      pushHistory();
      separateTransferStations(staleMemberIds);
      diagramStateOwner.removeNodes(new Set([`transfer:${transferGroupId}`]));
      redoStack = [];
    }
    cleanupTransferData();
    requestStateSave();
    requestUpdate("network-structure", focusedStationId);
    renderStationManagerIfOpen();
    diagramDialogLoader.current?.refreshIfOpen();
    setText(facilityReadout, "남아 있던 환승 정보를 정리하고 각 노선의 일반역으로 분리했습니다");
    showToast("손상된 환승 연결을 복구하고 일반역으로 분리했습니다.");
    playFeedback("demolish");
    return;
  }

  const memberIds = new Set([
    ...transfer.stationIds,
    ...networkState.stations.filter((station) => station.transferGroupId === transferGroupId).map((station) => station.id),
  ]);
  const members = networkState.stations.filter((station) => memberIds.has(station.id));
  const transferName = resolveTransferStationName(transferStationNamesInOrder(members, transfer.stationIds));
  pushHistory();
  const removedTransferIds = new Set(
    networkState.transfers
      .filter((item) => item.id === transferGroupId || item.stationIds.some((stationId) => memberIds.has(stationId)))
      .map((item) => item.id),
  );
  networkState.transfers = networkState.transfers.filter((item) => !removedTransferIds.has(item.id));
  separateTransferStations(memberIds);
  cleanupTransferData();
  const removedDiagramNodeIds = new Set(Array.from(removedTransferIds, (id) => `transfer:${id}`));
  diagramStateOwner.removeNodes(removedDiagramNodeIds);
  selectedManualTransferEndpoints = [];
  selectedTransferStationIds = [];
  selectedPlannedStationIds = [];
  redoStack = [];
  requestStateSave();
  requestUpdate("network-structure", focusedStationId);
  renderStationManagerIfOpen();
  diagramDialogLoader.current?.refreshIfOpen();
  setText(facilityReadout, "환승 해제 완료 · 각 노선의 역을 개별 일반역으로 전환했습니다");
  showToast(`${transferName || "환승역"} 환승을 해제하고 각 노선의 일반역으로 분리했습니다.`);
  playFeedback("demolish");
}

function removeStandaloneMultiRouteStation(station: Station) {
  pushHistory();
  separateTransferStations(new Set([station.id]));
  diagramStateOwner.invalidateNetwork();
  selectedManualTransferEndpoints = [];
  selectedTransferStationIds = [];
  selectedPlannedStationIds = [];
  redoStack = [];
  requestStateSave();
  requestUpdate("network-structure", station.id);
  renderStationManagerIfOpen();
  diagramDialogLoader.current?.refreshIfOpen();
  setText(facilityReadout, "잔존 환승역을 각 노선의 개별 일반역으로 분리했습니다");
  showToast(`${station.name}역의 남아 있던 환승 취급을 해제했습니다.`);
  playFeedback("demolish");
}

function separateTransferStations(memberIds: Set<string>) {
  const members = networkState.stations.filter((station) => memberIds.has(station.id));
  if (members.length === 0) return;

  const routeIds = Array.from(new Set(members.flatMap((station) => station.connectedRouteIds)))
    .filter((routeId) => networkState.routes.some((route) => route.id === routeId));
  const assignedRoutes = new Map<string, string[]>();
  const unusedRouteIds = new Set(routeIds);
  const stationCandidates = members
    .map((station) => ({
      station,
      candidates: station.connectedRouteIds
        .filter((routeId) => unusedRouteIds.has(routeId))
        .map((routeId) => ({
          routeId,
          distance: distanceToCoordinatesMeters(
            L.latLng(station.position[0], station.position[1]),
            networkState.routes.find((route) => route.id === routeId)?.coordinates ?? [],
          ),
        }))
        .sort((a, b) => a.distance - b.distance),
    }))
    .sort((a, b) => a.candidates.length - b.candidates.length);

  for (const { station, candidates } of stationCandidates) {
    const routeId = candidates.find((candidate) => unusedRouteIds.has(candidate.routeId))?.routeId;
    if (!routeId) continue;
    assignedRoutes.set(station.id, [routeId]);
    unusedRouteIds.delete(routeId);
  }
  for (const routeId of unusedRouteIds) {
    const closest = members
      .filter((station) => station.connectedRouteIds.includes(routeId))
      .map((station) => ({
        station,
        distance: distanceToCoordinatesMeters(
          L.latLng(station.position[0], station.position[1]),
          networkState.routes.find((route) => route.id === routeId)?.coordinates ?? [],
        ),
      }))
      .sort((a, b) => a.distance - b.distance)[0]?.station;
    if (closest) assignedRoutes.set(closest.id, [...(assignedRoutes.get(closest.id) ?? []), routeId]);
  }

  const splitIds = new Map<string, Array<{ id: string; routeId: string }>>();
  const separatedStations: Station[] = [];
  for (const station of networkState.stations) {
    if (!memberIds.has(station.id)) {
      separatedStations.push(station);
      continue;
    }
    const stationRouteIds = assignedRoutes.get(station.id) ?? station.connectedRouteIds.slice(0, 1);
    const count = Math.max(1, stationRouteIds.length);
    const demandParts = stationRouteIds.map((_, index) =>
      Math.floor(station.demand / count) + (index < station.demand % count ? 1 : 0),
    );
    const replacements = stationRouteIds.map((routeId, index) => {
      const id = index === 0 ? station.id : createId("station");
      const position = count > 1 ? offsetSeparatedStationPosition(station.position, index, count) : station.position;
      const route = networkState.routes.find((item) => item.id === routeId);
      const separated: Station = {
        ...station,
        id,
        position,
        demand: demandParts[index],
        connectedRouteIds: [routeId],
        routeNodeIds: route ? [findNearestGraphNodeId(route, L.latLng(position[0], position[1]))].filter((nodeId): nodeId is string => Boolean(nodeId)) : [],
        transferGroupId: undefined,
      };
      separatedStations.push(separated);
      return { id, routeId };
    });
    splitIds.set(station.id, replacements);
  }
  networkState.stations = separatedStations;

  operationsState.expressConfigs = operationsState.expressConfigs.map((config) => {
    const nextStopIds = config.stopStationIds.flatMap((stationId) => {
      const replacements = splitIds.get(stationId);
      if (!replacements) return [stationId];
      return replacements.filter((item) => item.routeId === config.routeId).map((item) => item.id);
    });
    return { ...config, stopStationIds: Array.from(new Set(nextStopIds)) };
  });
  analysisStateOwner.current = {
    ...analysisStateOwner.current,
    demandHistory: analysisStateOwner.current.demandHistory.map((snapshot) => {
      const stationDemand = { ...snapshot.stationDemand };
      for (const [sourceId, replacements] of splitIds) {
        const sourceDemand = stationDemand[sourceId];
        if (sourceDemand === undefined || replacements.length <= 1) continue;
        delete stationDemand[sourceId];
        replacements.forEach((replacement, index) => {
          stationDemand[replacement.id] =
            Math.floor(sourceDemand / replacements.length) + (index < sourceDemand % replacements.length ? 1 : 0);
        });
      }
      return { ...snapshot, stationDemand };
    }),
  };
}

function offsetSeparatedStationPosition(position: [number, number], index: number, count: number): [number, number] {
  const angle = (Math.PI * 2 * index) / count;
  const distanceM = 10;
  const latitudeOffset = (Math.sin(angle) * distanceM) / 111_320;
  const longitudeScale = Math.max(0.2, Math.cos((position[0] * Math.PI) / 180));
  const longitudeOffset = (Math.cos(angle) * distanceM) / (111_320 * longitudeScale);
  return [roundCoord(position[0] + latitudeOffset), roundCoord(position[1] + longitudeOffset)];
}

function createTransferGroup(stationIds: string[], automatic: boolean) {
  const mutation = buildTransferGroupMutation({
    stationIds,
    automatic,
    stations: networkState.stations,
    transfers: networkState.transfers,
    createId: () => createId("transfer"),
    calculateMetrics: calculateTransferMetrics,
  });
  if (!mutation) return;
  networkState.replace({
    routes: networkState.routes,
    stations: mutation.stations,
    transfers: mutation.transfers,
    depots: networkState.depots,
  });
  renderStationManagerIfOpen();
}

function calculateTransferMetrics(selectedStations: Station[]) {
  const distanceM = calculateTransferDistance(selectedStations);
  const congestion = Math.min(2.4, selectedStations.reduce((sum, station) => sum + station.demand, 0) / 22000);
  const effectiveDistanceM = Math.max(0, distanceM - 10);
  const congestionExposure = Math.min(1, effectiveDistanceM / 140);
  const walkTimeMin = effectiveDistanceM / 80;
  const congestionDelayMin = congestion * 1.1 * congestionExposure;
  const transferTimeMin = Math.round((0.15 + walkTimeMin + congestionDelayMin) * 10) / 10;
  const resistance = Math.round(
    (effectiveDistanceM * 0.025 + transferTimeMin * 8 + congestion * 12 * congestionExposure) * 10,
  ) / 10;
  return { distanceM, congestion, transferTimeMin, resistance };
}

function refreshTransferMetrics() {
  networkState.transfers = networkState.transfers.map((transfer) => {
    const transferStations = transfer.stationIds
      .map((id) => networkState.stations.find((station) => station.id === id))
      .filter(Boolean) as Station[];
    return transferStations.length >= 2 ? { ...transfer, ...calculateTransferMetrics(transferStations) } : transfer;
  });
}

/**
 * 노선도 화면 열기. 불러오는 동안(또는 이미 열려 있는 동안) 다시 눌러도 한 번만 연다.
 * 첫 청크를 받는 사이에 두 번 눌러도 화면이 두 번 그려지지 않는다.
 */
function openDiagramScreen(): Promise<void> {
  return diagramOpenRequest.run(async () => {
    if (!diagramScreen) return;
    // 불러오지 못하면 화면 상태를 건드리지 않고 그대로 둔다(토스트는 로더가 알린다).
    const dialog = await ensureDiagramDialog();
    if (!dialog) return;
    closeRegionPurchaseSheet();
    setTool("pan");
    if (startScreen) startScreen.hidden = true;
    if (!dialog.isOpen) dialog.open();
    // 노선도 배경 행정구역은 지금 불러온 조각으로 그리고, 나머지는 조각을 받은 뒤 새로고침한다.
    void ensureOwnedRegionGeometry().then(() => {
      void loadViewportRegionGeometry();
      dialog.refreshIfOpen();
    });
  });
}

function buildDiagramGraph(): DiagramGraph {
  const visibleRoutes = networkState.routes
    .filter((route) => route.coordinates.length >= 2 && route.visibility !== "planning")
    .filter((route) => diagramStateOwner.current.selectedRouteId === "all" || route.id === diagramStateOwner.current.selectedRouteId)
    .sort((a, b) => a.id.localeCompare(b.id));
  const visibleRouteIds = new Set(visibleRoutes.map((route) => route.id));
  const nodes = new Map<string, DiagramNode>();
  const paths: DiagramPath[] = [];
  const adjacency = new Map<string, Set<string>>();
  const stationToDiagramNode = new Map<string, string>();
  const logicalGroups = new Map<string, Station[]>();
  const visibleStations = networkState.stations
    .filter((station) => station.connectedRouteIds.some((routeId) => visibleRouteIds.has(routeId)))
    .sort((a, b) => a.id.localeCompare(b.id));
  // 환승역 이름은 화면에 보이는 역만이 아니라 환승으로 묶인 역 전체에서 정한다.
  const stationNameById = new Map(networkState.stations.map((station) => [station.id, station.name]));
  const transferStationNames = new Map(networkState.transfers.map((transfer) => [
    transfer.id,
    transfer.stationIds.map((stationId) => stationNameById.get(stationId) ?? "").filter(Boolean),
  ]));

  for (const station of visibleStations) {
    const key = station.transferGroupId ? `transfer:${station.transferGroupId}` : station.id;
    logicalGroups.set(key, [...(logicalGroups.get(key) ?? []), station]);
    stationToDiagramNode.set(station.id, key);
  }

  for (const [logicalId, members] of logicalGroups) {
    const routeIds = Array.from(new Set(members.flatMap((station) => station.connectedRouteIds)))
      .filter((routeId) => visibleRouteIds.has(routeId))
      .sort();
    const latitude = members.reduce((sum, station) => sum + station.position[0], 0) / members.length;
    const longitude = members.reduce((sum, station) => sum + station.position[1], 0) / members.length;
    const transferGroupId = members.find((station) => station.transferGroupId)?.transferGroupId;
    const name = resolveTransferStationName(
      transferStationNames.get(transferGroupId ?? "") ?? members.map((station) => station.name),
    );
    const representative: Station = {
      ...members[0],
      id: logicalId,
      name,
      position: [latitude, longitude],
      demand: members.reduce((sum, station) => sum + station.demand, 0),
      connectedRouteIds: routeIds,
      routeNodeIds: Array.from(new Set(members.flatMap((station) => station.routeNodeIds ?? []))),
      transferGroupId,
    };
    const express = operationsState.expressConfigs.some(
      (config) => config.enabled && routeIds.includes(config.routeId) && members.some((station) => config.stopStationIds.includes(station.id)),
    );
    const branch = visibleRoutes.some((route) => {
      const junctions = new Set((route.branches ?? []).map((item) => item.junctionNodeId));
      return members.some(
        (station) =>
          station.connectedRouteIds.includes(route.id) &&
          (station.routeNodeIds ?? []).some((nodeId) => junctions.has(nodeId)),
      );
    });
    nodes.set(logicalId, {
      id: logicalId,
      station: representative,
      sourceStationIds: members.map((station) => station.id),
      geo: L.latLng(latitude, longitude),
      routeIds,
      terminal: false,
      branch,
      express,
    });
    adjacency.set(logicalId, new Set());
  }

  for (const route of visibleRoutes) {
    const routePaths = getRoutePaths(route).filter((path) => path.length >= 2);
    const assignments = new Map<number, Array<{ stationId: string; progress: number }>>();
    const routeStations = networkState.stations.filter(
      (station) => station.connectedRouteIds.includes(route.id) && stationToDiagramNode.has(station.id),
    );
    for (const station of routeStations) {
      const stationPoint = L.latLng(...station.position);
      let best: { pathIndex: number; distance: number; progress: number } | null = null;
      for (let pathIndex = 0; pathIndex < routePaths.length; pathIndex += 1) {
        const path = routePaths[pathIndex];
        const result = projectLatLngToDiagramPath(stationPoint, path);
        if (!best || result.distance < best.distance) best = { pathIndex, ...result };
      }
      if (best && best.distance <= 650) {
        const list = assignments.get(best.pathIndex) ?? [];
        list.push({ stationId: stationToDiagramNode.get(station.id)!, progress: best.progress });
        assignments.set(best.pathIndex, list);
      }
    }

    routePaths.forEach((path, pathIndex) => {
      const seenStationIds = new Set<string>();
      const ordered = (assignments.get(pathIndex) ?? [])
        .sort((a, b) => a.progress - b.progress || a.stationId.localeCompare(b.stationId))
        .filter((item) => {
          if (seenStationIds.has(item.stationId)) return false;
          seenStationIds.add(item.stationId);
          return true;
        });
      const stationIds = ordered.map((item) => item.stationId);
      const stationProgress = ordered.map((item) => item.progress);
      const startId = `terminal:${route.id}:${pathIndex}:start`;
      const endId = `terminal:${route.id}:${pathIndex}:end`;
      nodes.set(startId, { id: startId, sourceStationIds: [], geo: path[0], routeIds: [route.id], terminal: true, branch: pathIndex > 0, express: false });
      nodes.set(endId, { id: endId, sourceStationIds: [], geo: path[path.length - 1], routeIds: [route.id], terminal: true, branch: pathIndex > 0, express: false });
      adjacency.set(startId, new Set());
      adjacency.set(endId, new Set());
      const nodeIds = [startId, ...stationIds, endId];
      for (let index = 1; index < nodeIds.length; index += 1) {
        adjacency.get(nodeIds[index - 1])?.add(nodeIds[index]);
        adjacency.get(nodeIds[index])?.add(nodeIds[index - 1]);
      }
      const loop = path.length > 2 && path[0].equals(path[path.length - 1]);
      paths.push({ id: `${route.id}:${pathIndex}`, route, pathIndex, nodeIds, stationIds, track: path, stationProgress, branch: pathIndex > 0, loop });
    });
  }
  return { nodes, paths, adjacency };
}

function projectLatLngToDiagramPath(point: LatLng, path: LatLng[]) {
  const projectedPoint = map.project(point, 12);
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestProgress = 0;
  let traversed = 0;
  let total = 0;
  const lengths: number[] = [];
  for (let index = 1; index < path.length; index += 1) {
    const length = map.project(path[index - 1], 12).distanceTo(map.project(path[index], 12));
    lengths.push(length);
    total += length;
  }
  for (let index = 1; index < path.length; index += 1) {
    const start = map.project(path[index - 1], 12);
    const end = map.project(path[index], 12);
    const projected = projectPointOnSegment(projectedPoint, start, end);
    const distance = projectedPoint.distanceTo(projected.point);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestProgress = total > 0 ? (traversed + lengths[index - 1] * projected.t) / total : 0;
    }
    traversed += lengths[index - 1];
  }
  return { distance: bestDistance * 30, progress: bestProgress };
}

function buildRouteDesignShareData(): RouteDesignShareData {
  return {
    kind: "route-design",
    shareId: createId("share-design"),
    gameVersion,
    cityDataVersion,
    requiredExtensions: [],
    cityId: metaState.current.cityId,
    generatedAt: Date.now(),
    plans: JSON.parse(JSON.stringify(constructionState.plans.filter((plan) => plan.cityId === metaState.current.cityId).map(stripPlanProcedure))) as ConstructionPlan[],
  };
}

/**
 * 공유 JSON 묶음. 노선도 부분은 노선도 컨트롤러가 만든다.
 * 노선도를 한 번도 열지 않았어도 내보낼 수 있게, 여기서 컨트롤러를 준비한 뒤 만든다.
 */
async function buildShareBundle(): Promise<GameShareBundle> {
  const dialog = await ensureDiagramDialog();
  if (!dialog) throw new Error("노선도 데이터를 만들지 못해 공유 파일을 저장하지 않았습니다.");
  return {
    kind: "draw-gyotong-share",
    shareId: createId("share"),
    gameVersion,
    cityDataVersion,
    requiredExtensions: [],
    diagram: dialog.buildShareData(),
    routeDesign: buildRouteDesignShareData(),
  };
}

let shareImportInProgress = false;

async function importShareBundle() {
  // 가져오기는 노선도 화면에서 시작하므로 컨트롤러가 이미 있다. 없으면 할 일이 없다.
  const dialog = diagramDialogLoader.current;
  const file = dialog?.shareImportFile() ?? null;
  if (!dialog || !file || shareImportInProgress) return;
  shareImportInProgress = true;
  const slotId = metaState.current.slotId;
  const cityId = metaState.current.cityId;
  let before: SaveState | undefined;
  let previousActivePlanId = activePlanId;
  let previousUndoStack = undoStack;
  let previousRedoStack = redoStack;
  try {
    if (file.size > maxShareFileBytes) throw new Error("공유 파일은 20MB 이하만 가져올 수 있습니다.");
    const contents = await readShareFileContents(file);
    if (metaState.current.slotId !== slotId || metaState.current.cityId !== cityId) throw new Error("공유 파일을 읽는 동안 현재 게임이 변경되었습니다. 다시 가져오세요.");
    if (contents.length > maxShareFileBytes) throw new Error("공유 데이터가 너무 큽니다.");
    const parsed: unknown = JSON.parse(contents);
    const validation = validateShareBundle(parsed);
    if (!validation.ok || !validation.bundle) throw new Error(validation.error);
    const bundle = validation.bundle;
    const importedPlans = bundle.routeDesign.plans.map((plan) => cloneImportedPlan(plan));
    const knownStationIds = new Set([...networkState.stations.map((station) => station.id), ...(networkState.transfers ?? []).map((transfer) => `transfer:${transfer.id}`)]);
    // 공유 파일의 위치는 화면 좌표라 칸 단위(0.5칸 맞춤)로 바꿔 고정 위치로 넣는다.
    const importedPositions = Object.fromEntries(bundle.diagram.stations.filter((station) => knownStationIds.has(station.id)).map((station) => [
      station.id,
      { x: Math.round((station.position.x / schematicDiagramUnit) * 2) / 2, y: Math.round((station.position.y / schematicDiagramUnit) * 2) / 2 },
    ]));
    before = cloneState();
    previousActivePlanId = activePlanId;
    previousUndoStack = undoStack;
    previousRedoStack = redoStack;
    diagramStateOwner.mergeManualPositions(importedPositions);
    constructionState.replacePlans([...constructionState.plans, ...importedPlans]);
    activePlanId = importedPlans[0]?.id ?? activePlanId;
    dialog.render();
    renderPlanningDialog();
    requestUpdate("blueprint-preview");
    await flushStateSave();
    if (metaState.current.slotId !== slotId || metaState.current.cityId !== cityId) return;
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    showToast(`공유 데이터를 가져왔습니다 · 계획 ${importedPlans.length}개`);
  } catch (error) {
    let message = error instanceof Error ? error.message : "공유 파일을 읽을 수 없습니다.";
    if (before && metaState.current.slotId === slotId && metaState.current.cityId === cityId) {
      // Restore only import-owned domains so elapsed simulation is not rewound.
      constructionState.replacePlans(before.plans ?? []);
      diagramStateOwner.replace(before.diagramState);
      activePlanId = previousActivePlanId;
      undoStack = previousUndoStack;
      redoStack = previousRedoStack;
      requestUpdate("blueprint-preview");
      try { dialog.render(); renderPlanningDialog(); }
      catch (renderError) { console.error("[share] 화면 복구 실패", renderError); }
      try { await flushStateSave(); }
      catch { message += " 현재 게임은 복구했지만 저장 장치 오류로 복구 상태를 저장하지 못했습니다."; }
    }
    showError(message);
  } finally {
    shareImportInProgress = false;
    dialog.clearShareImportSelection();
  }
}

/**
 * 공유 파일 내용(JSON 문자열). 노선도 PNG면 안에 넣어 둔 공유 데이터를 꺼내고,
 * 예전에 저장한 공유 JSON 파일은 그대로 읽는다.
 */
async function readShareFileContents(file: Pick<File, "text"> & Partial<Pick<File, "arrayBuffer">>) {
  if (typeof file.arrayBuffer === "function") {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isPng(bytes)) {
      const embedded = await readShareFromPng(bytes);
      if (embedded === null) throw new Error("이 이미지에는 노선도 공유 데이터가 없습니다. 노선도에서 저장한 원본 이미지를 골라 주세요.");
      return embedded;
    }
  }
  return file.text();
}

function validateShareBundle(value: unknown): { ok: boolean; bundle?: GameShareBundle; error?: string } {
  return validateSharedGameBundle(value, {
    gameVersion, cityDataVersion, cityId: metaState.current.cityId,
    actualRouteIds: new Set(networkState.routes.map((route) => route.id)),
    actualStationIds: new Set(networkState.stations.map((station) => station.id)),
    actualDepotIds: new Set(networkState.depots.map((depot) => depot.id)),
    actualSegments: new Map(networkState.routes.map((route) => [route.id, new Set((route.segments ?? []).map((segment) => segment.id))])),
    actualNodeIds: new Set(networkState.routes.flatMap((route) => (route.nodes ?? []).map((node) => node.id))),
    actualBranchIds: new Set(networkState.routes.flatMap((route) => (route.branches ?? []).map((branch) => branch.id))),
  });
}

function cloneImportedPlan(source: ConstructionPlan) {
  // 공유 파일에 실린 groupId는 이 세이브의 큰 기획을 가리키지 않으므로 가져온 기획안은 묶이지 않은 상태로 들어온다.
  return recalculatePlan({
    ...copyConstructionPlan(source, {
      createId, name: `${source.name} · 가져옴`, cityId: metaState.current.cityId, now: Date.now(),
    }),
    groupId: undefined,
  });
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function createPlanRecord(name = `계획 ${constructionState.plans.length + 1}`, autoName = false): ConstructionPlan {
  return {
    id: createId("plan"),
    name,
    autoName,
    cityId: metaState.current.cityId,
    routes: [],
    stations: [],
    depots: [],
    transfers: [],
    expectedTotalCost: 0,
    remainingCost: 0,
    expectedConstructionDays: 0,
    expectedDemand: 0,
    expectedRevenue: 0,
    terrainDifficulty: 0,
    transferEffect: 0,
    createdAt: Date.now(),
    priority: "normal",
    notes: "",
    status: "draft",
  };
}

function normalizePlanState(source: ConstructionPlan[], groupSource: ConstructionPlanGroup[], projects: readonly ConstructionProject[] = constructionState.projects) {
  const groupIds = new Set(groupSource.map((group) => group.id));
  const normalized = source
    .filter((plan) => plan && plan.id && plan.cityId)
    .map((plan) =>
      recalculatePlan({
        ...createPlanRecord(plan.name || "계획"),
        ...plan,
        groupId: plan.groupId && groupIds.has(plan.groupId) ? plan.groupId : undefined,
        // 예전 세이브의 이어 연장 조각(부모 경로 포함)은 새 구간만 담는 형태로 바꾼다.
        routes: normalizeExtensionChains((plan.routes ?? []).map((route) => ({
          ...route,
          segments: route.segments ?? [],
          completedSegmentIds: route.completedSegmentIds ?? [],
        }))),
        stations: plan.stations ?? [],
        depots: plan.depots ?? [],
        transfers: plan.transfers ?? [],
        connections: plan.connections ?? [],
        junctions: plan.junctions ?? [],
        routePlanningDrafts: plan.routePlanningDrafts ?? [],
      }),
    );
  // 기획안은 노선 하나당 하나: 예전 세이브에서 여러 노선이 섞인 기획안은 착공 전이면 노선별로 나눈다.
  const projectPlanIds = new Set(projects.map((project) => project.sourcePlanId).filter(Boolean));
  const planGroups = [...groupSource];
  const plans = normalized
    .flatMap((plan) => {
      const split = splitPlanIntoGroup(plan, { lineKeyOf: planGroupKey, createId, locked: projectPlanIds.has(plan.id) });
      if (split.group) planGroups.push(split.group);
      return split.plans;
    })
    .map((plan) => recalculatePlan({ ...plan, autoName: plan.autoName ?? isDefaultPlanName(plan.name) }));
  return { plans, planGroups };
}

function getActivePlan(createIfMissing = true) {
  let plan = constructionState.plans.find((item) => item.id === activePlanId && item.cityId === metaState.current.cityId);
  if (!plan) {
    plan = constructionState.plans.find((item) => item.cityId === metaState.current.cityId);
    if (plan) activePlanId = plan.id;
  }
  if (!plan && createIfMissing) {
    plan = createPlanRecord();
    constructionState.replacePlans([...constructionState.plans, plan]);
    activePlanId = plan.id;
  }
  return plan;
}

function updatePlan(planId: string, updater: (plan: ConstructionPlan) => ConstructionPlan) {
  constructionState.replacePlans(updateConstructionPlan(constructionState.plans, planId, updater, recalculatePlan));
}

/** 계획의 땅값 지수: 고시했으면 고시 시점 값에 고정하고, 아니면 오늘 값을 쓴다. */
function planLandIndex(plan: ConstructionPlan) {
  return planLandIndexOn(plan, analysisStateOwner.current.dayIndex);
}

/** 계획의 건설 보조율: 난이도 보조율에, 예타를 통과했으면 보너스를 더한다. */
function planSubsidyRate(plan: ConstructionPlan) {
  return buildSubsidyRate(constructionSubsidyRate(), Boolean(plan.review?.passed));
}

/** 계획 비용에서 국고 보조를 뺀 실부담. */
function planPayableCost(plan: ConstructionPlan, cost: number) {
  return payableConstructionCost(cost, planSubsidyRate(plan));
}

/** 착공 때 정한 보조율이 있으면 그것을, 없으면(예전 공사) 기존 커리어 난이도 보조율을 쓴다. */
function projectPayableCost(project: ConstructionProject, cost: number) {
  return payableConstructionCost(cost, project.subsidyRate ?? constructionSubsidyRate());
}

function getRouteServiceOperations(routeId: string, fleetSource = operationsState.fleets) {
  const route = networkState.routes.find((item) => item.id === routeId);
  const routeStations = networkState.stations.filter((station) => station.connectedRouteIds.includes(routeId) && isStationOperational(station.id));
  const serviceIds = new Set(operationsState.services.filter((service) => service.routeIds.includes(routeId)).map((service) => service.id));
  const routeFleets = fleetSource.filter((fleet) => fleet.serviceId ? serviceIds.has(fleet.serviceId) : fleet.routeId === routeId);
  const express = operationsState.expressConfigs.find((config) => config.routeId === routeId && config.enabled);
  const expressEnabled = Boolean(
    route?.expressServiceEnabled !== false &&
    express &&
    express.stopStationIds.filter((id) => routeStations.some((station) => station.id === id)).length >= 2,
  );
  return calculateServiceOperations({
    routeLengthKm: route?.lengthKm ?? 0,
    routeStationIds: routeStations.map((station) => station.id),
    expressStopStationIds: express?.stopStationIds,
    fleets: routeFleets.map((fleet) => ({
      sets: fleet.sets,
      capacityPerSet: getFleetCapacityPerSet(fleet),
      speedKph: trainCatalog[fleet.trainType].speedKmh,
      trainType: fleet.trainType,
    })),
    servicePathCount: route ? Math.max(1, getTrainServicePaths(route).length) : 1,
    expressEnabled,
    localEnabled: route?.localServiceEnabled !== false,
  });
}

function getCustomServiceOperations(routeId: string, fleetSource = operationsState.fleets) {
  return operationsState.services
    .filter((service) => service.routeIds.includes(routeId))
    .map((service) => ({ service, operation: getOperatingServiceOperation(service, fleetSource) }));
}

function getFleetsServingRoute(routeId: string, fleetSource = operationsState.fleets) {
  const serviceIds = new Set(operationsState.services.filter((service) => service.routeIds.includes(routeId)).map((service) => service.id));
  return fleetSource.filter((fleet) => fleet.serviceId ? serviceIds.has(fleet.serviceId) : fleet.routeId === routeId);
}

/**
 * 계획에 포함된 자산을 기준으로 비용·기간·수요·수익을 다시 집계한다.
 * 계획 자산이 추가/삭제/완공될 때 파생 값을 직접 수정하지 말고 이 함수를 거쳐
 * 요약 수치가 실제 목록과 어긋나지 않게 한다.
 */
function recalculatePlan(plan: ConstructionPlan): ConstructionPlan {
  plan = reconcilePlanProcedure(plan);
  if (plan.autoName) {
    const lineName = planLineName(plan);
    if (lineName && lineName !== plan.name) plan = { ...plan, name: lineName };
  }
  if (plan.connections) plan = { ...plan, connections: filterValidPlanConnections(plan.routes, plan.connections) };
  const landIndex = planLandIndex(plan);
  const remainingRouteCost = plan.routes.reduce(
    (sum, route) => sum + route.segments.filter((segment) => !route.completedSegmentIds.includes(segment.id)).reduce((segmentSum, segment) => segmentSum + segmentCostWithLand(segment.constructionCost, landIndex), 0),
    0,
  );
  const totalRouteCost = plan.routes.reduce((sum, route) => sum + route.segments.reduce((segmentSum, segment) => segmentSum + segmentCostWithLand(segment.constructionCost, landIndex), 0), 0);
  const pendingStations = plan.stations.filter((station) => !station.completed);
  const pendingDepots = plan.depots.filter((depot) => !depot.completed);
  const pendingTransfers = plan.transfers.filter((transfer) => !transfer.completed);
  const pendingConnections = (plan.connections ?? []).filter((connection) => connection.status === "draft" || connection.status === "approved");
  const expectedTotalCost =
    totalRouteCost + plan.stations.length * stationConstructionCost + plan.depots.reduce((sum, depot) => sum + depot.expectedCost, 0) + plan.transfers.length * transferConstructionCost + (plan.connections ?? []).reduce((sum, connection) => sum + connection.estimatedCost, 0);
  const remainingCost =
    remainingRouteCost + pendingStations.length * stationConstructionCost + pendingDepots.reduce((sum, depot) => sum + depot.expectedCost, 0) + pendingTransfers.length * transferConstructionCost + pendingConnections.reduce((sum, connection) => sum + connection.estimatedCost, 0);
  const expectedConstructionDays = Math.max(
    0,
    ...plan.routes.flatMap((route) =>
      route.segments.filter((segment) => !route.completedSegmentIds.includes(segment.id)).map((segment) => segment.constructionDays ?? Math.round(segment.lengthKm * baseConstructionDaysPerKm)),
    ),
    ...pendingDepots.map((depot) => depot.constructionDays),
    ...pendingConnections.map((connection) => connection.estimatedDuration),
  );
  const expectedDemand =
    plan.routes.reduce((sum, route) => sum + route.expectedDemand, 0) +
    pendingStations.reduce((sum, station) => sum + station.expectedDemand, 0);
  const expectedRevenue = plan.routes.reduce((sum, route) => sum + route.expectedRevenue, 0);
  const terrainDifficulty = Math.round(
    plan.routes.reduce(
      (sum, route) =>
        sum +
        route.segments.reduce(
          (segmentSum, segment) =>
            segmentSum + segment.terrainImpact.riverCrossings * 3 + segment.terrainImpact.mountainSegments * 1.5,
          0,
        ),
      0,
    ) * 10,
  ) / 10;
  const transferEffect = Math.round(
    (plan.routes.reduce((sum, route) => sum + route.transferEffect, 0) + pendingTransfers.reduce((sum, transfer) => sum + transfer.expectedEffect, 0)) * 10,
  ) / 10;
  const allRouteSegments = plan.routes.flatMap((route) => route.segments);
  const completedRouteSegments = plan.routes.flatMap((route) => route.completedSegmentIds);
  const totalAssets = allRouteSegments.length + plan.stations.length + plan.depots.length + plan.transfers.length + (plan.connections ?? []).length;
  const completedAssets =
    completedRouteSegments.length +
    plan.stations.filter((station) => station.completed).length +
    plan.depots.filter((depot) => depot.completed).length +
    plan.transfers.filter((transfer) => transfer.completed).length +
    (plan.connections ?? []).filter((connection) => connection.status === "completed").length;
  let status = plan.status;
  if (totalAssets > 0 && completedAssets === totalAssets) status = "completed";
  else if (completedAssets > 0) status = "partial";
  else if (status !== "on-hold" && status !== "review") status = planPayableCost(plan, remainingCost) > financeState.economy.cash && metaState.current.mode === "career" ? "insufficient" : totalAssets > 0 ? "ready" : "draft";
  return { ...plan, expectedTotalCost, remainingCost, expectedConstructionDays, expectedDemand, expectedRevenue, terrainDifficulty, transferEffect, status };
}

function estimatePlannedRouteDemand(points: LatLng[]) {
  if (points.length < 2) return 0;
  const nearbyDemand = networkState.stations
    .filter((station) => distanceToCoordinatesMeters(L.latLng(station.position[0], station.position[1]), points.map((point) => [point.lat, point.lng])) <= 700)
    .reduce((sum, station) => sum + station.demand * 0.36, 0);
  const center = L.latLng(cityConfigs[metaState.current.cityId].center as [number, number]);
  const midpoint = points[Math.floor(points.length / 2)];
  const centrality = Math.max(0.35, 1.3 - map.distance(center, midpoint) / 35000);
  const lengthKm = calculateLengthKmPrecise(points);
  return Math.round((nearbyDemand + lengthKm * 4800 * centrality) * cityConfigs[metaState.current.cityId].demandMultiplier);
}

function estimatePlannedTransferEffect(points: LatLng[]) {
  const intersectingRoutes = networkState.routes.filter((route) =>
    route.coordinates.some(([lat, lng]) => distanceToCoordinatesMeters(L.latLng(lat, lng), points.map((point) => [point.lat, point.lng])) <= 160),
  ).length;
  return Math.round(intersectingRoutes * 12 + Math.min(25, points.length * 0.8));
}

async function confirmPlanningDraft(draft: ConstructionDraft) {
  const before = cloneState();
  const continuingTool = activeTool;
  try {
    const plan = planForDraft(draft);
    if (!plan) throw new Error("Active plan missing");
    activePlanId = plan.id;
    if (draft.kind === "depot") {
      const polygon = draft.polygon;
      if (!polygon) throw new Error("Planned depot polygon missing");
      const areaHa = calculatePolygonAreaHa(polygon);
      const depot: PlannedDepot = {
        id: createId("planned-depot"),
        name: `계획 차량기지 ${plan.depots.length + 1}`,
        polygon: polygon.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
        connectedPlannedRouteIds: draft.connectedPlannedRouteIds ?? [],
        connectedActualRouteIds: draft.connectedRouteIds ?? [],
        expectedCost: draft.analysis.totalCost,
        constructionDays: draft.analysis.durationDays,
        capacity: calculateDepotCapacity(areaHa, 1),
        completed: false,
      };
      updatePlan(plan.id, (item) => ({ ...item, depots: [...item.depots, depot] }));
    } else if (draft.kind === "branch" && draft.branch) {
      // 운영 노선에서 나가는 분기: 기획안에 "운영 노선 분기"로 저장하고, 기획 전환 때 분기점·지선 공사로 만든다.
      const targetRoute = networkState.routes.find((route) => route.id === draft.branch?.routeId);
      if (!targetRoute) throw new Error("Branch target route missing");
      const graph = createGraphForDraftPath(draft, createId("node"));
      const expectedDemand = estimatePlannedRouteDemand(draft.points);
      const plannedBranch: PlannedRoute = {
        id: createId("planned-route"),
        name: `${targetRoute.name} 지선`,
        color: targetRoute.color,
        trainType: routeTrainType(targetRoute),
        coordinates: draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
        segments: graph.segments,
        completedSegmentIds: [],
        expectedCost: draft.analysis.totalCost,
        constructionDays: draft.analysis.durationDays,
        expectedDemand,
        expectedRevenue: estimateAnnualRevenue(expectedDemand),
        transferEffect: estimatePlannedTransferEffect(draft.points),
        operationKind: "branch",
        rootLineId: targetRoute.id,
        targetLineId: targetRoute.id,
        actualBranch: {
          routeId: targetRoute.id,
          junction: [roundCoord(draft.branch.junctionLatLng.lat), roundCoord(draft.branch.junctionLatLng.lng)],
          junctionBlueprint: draft.branch.junctionBlueprint,
        },
        branches: [],
      };
      updatePlan(plan.id, (item) => ({ ...item, routes: [...item.routes, plannedBranch] }));
      pendingBranchJunction = null;
      mapLayers.clear("edit-guide");
    } else if (draft.kind === "branch" && draft.planningBranch) {
      const targetRoute = plan.routes.find((route) => route.id === draft.planningBranch?.routeId);
      if (!targetRoute) throw new Error("Planned branch target missing");
      if (targetRoute.completedSegmentIds.length > 0) throw new Error("A partially built planned route cannot be branched");
      const graph = createGraphForDraftPath(draft, createId("node"));
      const branchId = createId("branch");
      const junctionNodeId =
        targetRoute.segments
          .flatMap((segment) => [segment.fromNodeId, segment.toNodeId])
          .find((nodeId) => nodeId) ?? createId("junction");
      const branchDemand = estimatePlannedRouteDemand(draft.points);
      updatePlan(plan.id, (item) => ({
        ...item,
        routes: item.routes.map((route) =>
          route.id === targetRoute.id
            ? {
                ...route,
                segments: [...route.segments, ...graph.segments],
                expectedCost: route.expectedCost + draft.analysis.totalCost,
                constructionDays: Math.max(route.constructionDays, draft.analysis.durationDays),
                expectedDemand: route.expectedDemand + Math.round(branchDemand * 0.65),
                expectedRevenue: route.expectedRevenue + estimateAnnualRevenue(branchDemand * 0.65),
                transferEffect: route.transferEffect + estimatePlannedTransferEffect(draft.points),
                branches: [
                  ...(route.branches ?? []),
                  { branchId, junctionNodeId, segmentIds: graph.segments.map((segment) => segment.id) },
                ],
              }
            : route,
        ),
      }));
    } else {
      const firstNodeId = createId("node");
      const graph = createGraphForDraftPath(draft, firstNodeId);
      const expectedDemand = estimatePlannedRouteDemand(draft.points);
      const expectedRevenue = estimateAnnualRevenue(expectedDemand);
      const extensionTarget = draft.plannedExtension ? networkState.routes.find((item) => item.id === draft.plannedExtension?.routeId) : undefined;
      const plannedReplacementId = draft.kind === "extension"
        ? null
        : replacingPlannedRouteId ?? draft.plannedRouteExtension?.routeId ?? null;
      const parentBlueprintId = draft.kind === "extension" ? draft.plannedRouteExtension?.routeId : undefined;
      const existingPlannedRoute = plan.routes.find((item) => item.id === (plannedReplacementId ?? parentBlueprintId));
      const plannedRouteId = plannedReplacementId ?? createId("planned-route");
      const rootLineId =
        existingPlannedRoute?.rootLineId ??
        existingPlannedRoute?.targetLineId ??
        draft.plannedExtension?.routeId ??
        plannedRouteId;
      const route: PlannedRoute = {
        id: plannedRouteId,
        name:
          draftRouteName ||
          plan.routes.find((item) => item.id === plannedReplacementId)?.name ||
          extensionTarget?.name ||
          nextPlannedRouteName(),
        color: extensionTarget?.color ?? existingPlannedRoute?.color ?? selectedColor,
        trainType: extensionTarget?.trainType ?? existingPlannedRoute?.trainType ?? draftRouteTrainType,
        coordinates: draft.points.map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
        segments: graph.segments,
        completedSegmentIds: [],
        expectedCost: draft.analysis.totalCost,
        constructionDays: draft.analysis.durationDays,
        expectedDemand,
        expectedRevenue,
        transferEffect: estimatePlannedTransferEffect(draft.points),
        actualExtension: draft.plannedExtension,
        operationKind: draft.kind === "extension" ? "extension" : "new-line",
        rootLineId,
        targetLineId: rootLineId,
        parentBlueprintId,
        // 운영 노선 기준으로 어느 쪽 연장인지: 연장 조각의 바깥 끝에서 이어 연장하면 그 조각과 같은 쪽.
        extensionAtStart: draft.plannedExtension?.atStart
          ?? (existingPlannedRoute && parentBlueprintId && existingPlannedRoute.operationKind === "extension"
            ? existingPlannedRoute.extensionAtStart
            : draft.plannedRouteExtension?.atStart),
        extensionGeometry: parentBlueprintId ? "addition" : undefined,
        branches: existingPlannedRoute?.branches ?? [],
      };
      updatePlan(plan.id, (item) => ({
        ...item,
        routes: plannedReplacementId
          ? item.routes.map((existing) => (existing.id === plannedReplacementId ? route : existing))
          : [...item.routes, route],
      }));
      replacingPlannedRouteId = null;
    }
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    constructionDraft = null;
    draftRouteName = "";
    document.body.classList.remove("construction-reviewing");
    if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
    mapLayers.clear("construction-preview");
    requestUpdate("blueprint-preview");
    resumePlanningTool(continuingTool);
    showToast("계획에 저장했습니다. 같은 도구로 계속 작업할 수 있습니다.");
    playFeedback("plan");
  } catch (error) {
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["map-blueprints", "map-construction", "map-selection", "hud-finance", "hud-status", "active-panel"],
      rebuildRouter: false,
    });
    constructionDraft = null;
    document.body.classList.remove("construction-reviewing");
    if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
    mapLayers.clear("construction-preview");
    resumePlanningTool(continuingTool);
    showError("계획 저장 중 문제가 발생해 변경을 되돌렸습니다.");
    console.error(error);
  }
}

/**
 * 확정하는 설계가 들어갈 기획안(노선 하나당 기획안 하나).
 * 계획 노선을 고치거나 잇는 설계는 그 노선의 기획안, 운영 노선의 연장·지선은 그 운영 노선의 기획안,
 * 새 노선은 새 기획안(지금 기획안이 비어 있으면 그것), 차량기지는 붙은 계획 노선의 기획안에 넣는다.
 */
function planForDraft(draft: ConstructionDraft) {
  const plannedRouteId = draft.kind === "depot"
    ? draft.connectedPlannedRouteIds?.[0]
    : draft.planningBranch?.routeId ?? draft.plannedRouteExtension?.routeId ?? (draft.kind === "extension" ? undefined : replacingPlannedRouteId ?? undefined);
  const owner = plannedRouteId ? findPlanOfPlannedRoute(plannedRouteId) : undefined;
  if (owner) return owner;
  if (draft.kind === "depot") return getActivePlan(true);
  const actualId = draft.branch?.routeId ?? draft.plannedExtension?.routeId;
  return planForLine(actualId ? `actual:${actualId}` : null);
}

function resumePlanningTool(tool: ToolMode) {
  if (workspaceMode !== "planning" || tool === "pan") return;
  activeExtension = null;
  activePlanningContinuation = null;
  activePlanningBranch = null;
  activeBranch = null;
  replacingPlannedRouteId = null;
  rawDrawPoints = [];
  mapLayers.clear("construction-preview");
  setTool(tool);
}

function setWorkspaceMode(nextMode: WorkspaceMode) {
  const changed = workspaceMode !== nextMode;
  if (constructionDraft) cancelConstructionDraft();
  if (demolitionReview) cancelDemolitionReview();
  workspaceMode = nextMode;
  const shouldPlan = nextMode === "planning";
  planningMode = shouldPlan;
  replacingPlannedRouteId = null;
  if (shouldPlan) getActivePlan(true);
  document.body.dataset.workspaceMode = nextMode;
  document.body.classList.toggle("planning-mode", shouldPlan);
  workspaceModeTabs.forEach((tab) => {
    const active = tab.dataset.workspaceMode === nextMode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  railModeNowButton?.setAttribute("aria-expanded", "false");
  workspaceModeBar?.classList.remove("game-mode-rail--modes-open");
  planningModeButton?.classList.toggle("active", shouldPlan);
  planningModeButton?.setAttribute("aria-pressed", String(shouldPlan));
  const transferToolLabel = transferTool?.querySelector("span");
  if (transferToolLabel) transferToolLabel.textContent = nextMode === "construction" ? "환승 해제" : "환승";
  transferTool?.setAttribute("aria-label", nextMode === "construction" ? "기존 환승역 해제" : "환승 연결");
  eraserTool?.setAttribute("aria-label", shouldPlan ? "계획 시설 범위 삭제" : "건설 시설 범위 철거");
  for (const button of [extendTool, editTool, eraserTool, reconnectTool, branchTool, mergeTool]) {
    if (button) button.disabled = false;
  }
  setTool("pan");
  const modeName: Record<WorkspaceMode, string> = {
    management: "관리 모드",
    planning: "기획 모드",
    construction: "공사 모드",
  };
  hudRenderer.update("mode", modeName[nextMode]);
  hudRenderer.update("tool", modeName[nextMode]);
  const hints: Record<WorkspaceMode, string[]> = {
    management: ["지도를 이동하거나 시설을 선택", "운영·노선 정보를 확인"],
    planning: ["건설 전 설계안을 자유롭게 편집", "설계안은 비용이 차감되지 않음"],
    construction: ["공사 목록·환승 해제·시설 철거", "분기·연결은 기획 모드에서 기획안으로"],
  };
  setHint(hints[nextMode]);
  requestUpdate("route-style", selectedRouteId ?? undefined);
  if (changed) playFeedback(`mode-${nextMode}`);
}

function togglePlanningMode() {
  setWorkspaceMode(workspaceMode === "planning" ? "management" : "planning");
}

function createNewPlan(groupId?: string) {
  if (activeTool === "merge") {
    pendingMerge = null;
    closeMergeDialog();
    setTool("pan");
  }
  pushHistory();
  const plan = createPlanRecord();
  constructionState.replacePlans([...constructionState.plans, groupId ? { ...plan, groupId } : plan]);
  activePlanId = plan.id;
  planUi.selectedGroupId = null;
  planUi.view = "detail";
  if (groupId) collapsedPlanGroupIds.delete(groupId);
  redoStack = [];
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  playFeedback("plan");
}

function duplicateActivePlan() {
  const source = getActivePlan(false);
  if (!source) return;
  const copy = recalculatePlan(copyConstructionPlan(source, {
    createId, name: `${source.name} 복사본`, cityId: source.cityId, now: Date.now(),
  }));
  pushHistory();
  constructionState.replacePlans([...constructionState.plans, copy]);
  activePlanId = copy.id;
  planUi.selectedGroupId = null;
  redoStack = [];
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  playFeedback("plan");
}

function deleteActivePlan() {
  const plan = getActivePlan(false);
  if (!plan) return;
  openDecisionDialog(
    `"${plan.name}" 계획과 포함된 예정 노선·시설을 삭제합니다.`,
    "계획 기록은 삭제 후 Undo로 복구할 수 있습니다.",
    "계획 삭제",
    () => {
      pushHistory();
      constructionState.replacePlans(constructionState.plans.filter((item) => item.id !== plan.id));
      activePlanId = constructionState.plans.find((item) => item.cityId === metaState.current.cityId)?.id ?? null;
      planUi.view = "list";
      redoStack = [];
      requestStateSave();
      renderPlanningDialog();
      requestUpdate("blueprint-preview");
      playFeedback("demolish");
    },
  );
}

/** 아직 짓지 않은 계획역. 완공된 계획역은 이미 운영 역으로 수요 구역에 들어 있다. */
function pendingPlanStations(plan: ConstructionPlan) {
  return plan.stations.filter((station) => !station.completed);
}

/** 대기 중인 계획역이 전국 격자 구역에 있는데 격자를 아직 받지 않았는가. */
function planNeedsNationalGrid(plan: ConstructionPlan | undefined) {
  if (!plan || isNationalPopulationReady()) return false;
  const cityId = metaState.current.cityId;
  return pendingPlanStations(plan).some((station) => demandSourceAt(cityId, station.position) === "national-grid");
}

/** 계획역 주변의 전국 수요 구역을 더한 수요 구역. 격자를 받은 뒤에 불러야 구역이 생긴다. */
function planDemandZones(plan: ConstructionPlan): DemandZone[] {
  const cityId = metaState.current.cityId;
  const nationalPositions = pendingPlanStations(plan).map((station) => station.position).filter((position) => demandSourceAt(cityId, position) === "national-grid");
  const zones = [...demandState.demandZones];
  if (nationalPositions.length === 0) return zones;
  const existing = new Set(zones.map((zone) => zone.id));
  for (const zone of createNationalDemandZonesForStations(cityId, nationalPositions, cityConfigs[cityId].demandMultiplier)) {
    if (existing.has(zone.id)) continue;
    existing.add(zone.id);
    zones.push(zone);
  }
  return zones;
}

/** 계획역의 하루 승객: 주어진 수요 구역을 운영 역과 나눠 가진 몫이다. 계획역이 없으면 0명이다. */
function estimatePlanStationRiders(plan: ConstructionPlan, zones: DemandZone[]) {
  return plannedStationRiders({
    plan,
    plannedInputs: withStationProvinceDemandScope(pendingPlanStations(plan).map((station) => ({ id: station.id, position: station.position, operational: true }))),
    existingInputs: getDemandStationInputs(),
    zones,
    day: analysisStateOwner.current.dayIndex,
    period: getDemandPeriod(simulationRuntimeState.clockMinutes),
  });
}

/** 예타 제출: 계획역 승객이 낼 연 수익과 연 운영비(노선·역·열차)로 순수익을 구하고 B/C를 계산해 결과를 기록한다. 고시 중에는 다시 낼 수 없다. */
async function submitActivePlanReview() {
  const initial = getActivePlan(false);
  if (!initial || initial.announcement) return;
  try {
    while (planNeedsNationalGrid(constructionState.plans.find((item) => item.id === initial.id))) await loadNationalPopulationGrid();
  } catch (error) {
    console.warn("[예타] 전국 인구 격자를 불러오지 못했습니다", error);
    showError("전국 인구 자료를 불러오지 못해 예타를 제출하지 않았습니다. 다시 시도하세요.");
    return;
  }
  // 격자를 기다리는 동안 계획이 바뀔 수 있으므로 기다린 뒤 다시 읽고, 그 계획의 수요 구역으로 계산한다.
  const plan = constructionState.plans.find((item) => item.id === initial.id);
  if (!plan || plan.announcement) return;
  if (plan.expectedTotalCost <= 0) {
    showError("예비타당성을 검토할 노선 구간이 없습니다.");
    return;
  }
  const result = evaluatePlanReview(plan, estimatePlanStationRiders(plan, planDemandZones(plan)), estimateAnnualRevenue);
  pushHistory();
  updatePlan(plan.id, (item) => ({
    ...item,
    review: { day: analysisStateOwner.current.dayIndex, assetKey: planAssetKey(item), ...result },
  }));
  finishPlanProcedureChange(`예비타당성 ${result.passed ? "통과" : "미통과"} · B/C ${result.bcRatio.toFixed(2)}`);
}

/** 고시: 예타 대상(총사업비 기준 이상)은 예타를 통과해야 하고, 고시 시점 땅값으로 토지 비용을 고정한다. 착공 중인 계획은 고시를 바꾸지 않는다. */
function announceActivePlan() {
  const plan = getActivePlan(false);
  if (!plan || plan.announcement || planHasActiveConstruction(plan.id)) return;
  if (requiresPreliminaryReview(plan.expectedTotalCost) && !plan.review?.passed) return;
  const day = analysisStateOwner.current.dayIndex;
  pushHistory();
  updatePlan(plan.id, (item) => ({
    ...item,
    announcement: { day, landIndex: landPriceIndex(item.cityId, day), assetKey: planAssetKey(item) },
  }));
  finishPlanProcedureChange("계획을 고시했습니다. 토지 비용이 이 시점 땅값으로 고정됩니다.");
}

/** 고시 철회: 토지 비용은 다시 현재 땅값을 따르고, 아직 짓지 않은 역의 선개발은 0으로 돌아간다. */
function withdrawActivePlanAnnouncement() {
  const plan = getActivePlan(false);
  if (!plan?.announcement || planHasActiveConstruction(plan.id)) return;
  pushHistory();
  updatePlan(plan.id, (item) => ({ ...item, announcement: undefined }));
  finishPlanProcedureChange("고시를 철회했습니다. 토지 비용은 현재 땅값을 따르고 역세권 선개발은 0으로 돌아갑니다.");
}

function finishPlanProcedureChange(message: string) {
  redoStack = [];
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  showToast(message);
  playFeedback("plan");
}

/** 하루가 지나면 고시된 계획의 역세권 선개발을 쌓고, 땅값 지수에 따라 고시 전 계획 비용을 다시 계산한다. */
function advancePlansForDay() {
  constructionState.replacePlans(constructionState.plans.map((plan) => recalculatePlan(advancePlanStationAreas(plan, 1))));
}

/** ⋯ 메뉴의 이름·검토 상태·우선순위·메모는 바꾸는 즉시 적용하고 실행 취소 기록을 남긴다. */
function applyActivePlanMetadata() {
  const plan = getActivePlan(false);
  if (!plan) return;
  const name = planNameInput?.value.trim() || plan.name;
  const status = (planStatusSelect?.value as PlanStatus) || plan.status;
  const priority = (planPrioritySelect?.value as PlanPriority) || plan.priority;
  const notes = planNotesInput?.value.trim() ?? plan.notes;
  if (name === plan.name && status === plan.status && priority === plan.priority && notes === plan.notes) return;
  pushHistory();
  updatePlan(plan.id, (item) => ({
    ...item,
    name,
    // 이름을 직접 바꾸면 그 뒤로는 노선명으로 자동으로 바꾸지 않는다.
    autoName: item.autoName && name === item.name,
    status,
    priority,
    notes,
  }));
  redoStack = [];
  requestStateSave();
  refreshPlanTextInPlace(plan.id);
  requestUpdate("blueprint-preview");
  playFeedback("plan");
}

/** 이름·검토 상태·우선순위 같은 글만 바뀐 때 눌린 버튼을 바꾸지 않고 보이는 글만 고친다. */
function refreshPlanTextInPlace(planId: string) {
  syncHistoryButtons();
  const plan = constructionState.plans.find((item) => item.id === planId);
  if (!plan || !planningDialog) return;
  if (planStatusSelect) planStatusSelect.value = plan.status;
  const markLabel = (html: string) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return holder.textContent ?? "";
  };
  const row = planComparisonList?.querySelector(`[data-plan-id="${plan.id}"]`);
  const showingDetail = plan.id === activePlanId && !planUi.selectedGroupId;
  patchPlanText(
    {
      rowName: row?.querySelector("strong"),
      rowMark: row?.querySelector(".dg-line-mark"),
      headName: showingDetail ? planDetail?.querySelector(".game-plan-detail__name") : null,
      headMark: showingDetail ? planDetail?.querySelector(".game-plan-detail__head .dg-line-mark") : null,
    },
    { name: plan.name, rowMark: markLabel(planMarkHtml(plan, "md")), headMark: markLabel(planMarkHtml(plan, "lg")) },
  );
}
function openPlanningDialog() {
  if (!planningDialog) return;
  getActivePlan(true);
  planUi.view = "list";
  planUi.popover = null;
  renderPlanningDialog();
  planningDialog.hidden = false;
}

function closePlanningDialog() {
  setPlanPopover(null);
  if (planningDialog) planningDialog.hidden = true;
}

function setPlanPopover(kind: "more" | "move" | null) {
  const hadPending = Boolean(planUi.movePendingPlanId);
  planUi.setPopover(kind);
  if (hadPending && !planUi.movePendingPlanId) {
    const plan = getActivePlan(false);
    if (plan) renderPlanMoveMenu(plan);
    renderPlanComparison();
  }
  if (planMoreMenu) planMoreMenu.hidden = kind !== "more";
  if (planMoveMenu) planMoveMenu.hidden = kind !== "move";
  planDetail?.querySelectorAll<HTMLButtonElement>("[data-plan-popover]").forEach((button) => {
    button.setAttribute("aria-expanded", String(button.dataset.planPopover === kind));
  });
}

function selectPlanListItem(planId: string | null, groupId: string | null) {
  if (planId) activePlanId = planId;
  planUi.selectedGroupId = groupId;
  planUi.view = "detail";
  planUi.closeGroupEditor();
  setPlanPopover(null);
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
}

function handlePlanMoveClick(event: MouseEvent) {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-plan-move]");
  const plan = getActivePlan(false);
  if (!button || !plan) return;
  const target = button.dataset.planMove ?? "";
  if (target === "new") {
    planUi.beginMoveToNewGroup(plan.id);
    renderPlanMoveMenu(plan);
    planMoveMenu?.querySelector<HTMLInputElement>("input")?.focus();
    return;
  }
  setPlanPopover(null);
  const groupId = target === "none" ? null : target;
  if ((plan.groupId ?? null) === groupId) return;
  movePlanToGroup(plan.id, groupId);
}

function handlePlanDetailClick(event: MouseEvent) {
  const target = event.target as HTMLElement;
  const procedure = target.closest<HTMLButtonElement>("[data-plan-procedure]")?.dataset.planProcedure;
  if (procedure) {
    if (procedure === "review") void submitActivePlanReview();
    else if (procedure === "announce") announceActivePlan();
    else if (procedure === "withdraw") withdrawActivePlanAnnouncement();
    else if (procedure === "convert") openPlanConversionDialog();
    else if (procedure === "add-station") startPlanStationEditing();
    return;
  }
  const assetButton = target.closest<HTMLButtonElement>("[data-plan-action]");
  if (assetButton) {
    handlePlanAssetAction(assetButton.dataset.planAction ?? "", assetButton.dataset.assetId ?? "");
    return;
  }
  const action = target.closest<HTMLButtonElement>("[data-plan-detail]")?.dataset.planDetail;
  if (action === "more" || action === "move") setPlanPopover(planUi.popover === action ? null : action);
  else if (action === "rename-group" && planUi.selectedGroupId) {
    planUi.beginGroupEditor({ mode: "rename", groupId: planUi.selectedGroupId });
    renderPlanningDialog();
    planDetail?.querySelector<HTMLInputElement>("[data-plan-group-form] input")?.focus();
  } else if (action === "delete-group" && planUi.selectedGroupId) deletePlanGroup(planUi.selectedGroupId);
  else if (action === "add-to-group" && planUi.selectedGroupId) createNewPlan(planUi.selectedGroupId);
}

/** 예타 미통과를 고치려면 지도에서 노선에 역을 더한다: 기획 모드의 역 도구를 연다. */
function startPlanStationEditing() {
  closePlanningDialog();
  if (!planningMode) togglePlanningMode();
  setTool("station");
  showToast("지도에서 계획 노선 위에 역을 추가하면 예타 결과가 지워지고 다시 제출할 수 있습니다.");
}

/** 운영 노선 이름을 바꿨을 때처럼 기획안을 다시 계산하지 않은 경우에도 자동 이름을 노선명에 맞춘다. */
function syncAutoPlanNames() {
  let changed = false;
  const plans = constructionState.plans.map((plan) => {
    const lineName = plan.autoName ? planLineName(plan) : null;
    if (!lineName || lineName === plan.name) return plan;
    changed = true;
    return { ...plan, name: lineName };
  });
  if (changed) constructionState.replacePlans(plans);
}

/** 기획안 노선 정보: 차종·종류·길이·역 수 */
function planLineInfo(plan: ConstructionPlan) {
  const summary = summarizePlanLine(plan, (route) => trainCatalog[route.trainType ? normalizeTrainType(route.trainType) : routeTrainType(networkState.routes.find((item) => item.id === route.rootLineId))].label);
  const lines = planLineKeys(plan, planGroupKey).length;
  const length = planLengthLabel(summary.totalKm, summary.remainingKm);
  return {
    type: summary.trainTypes.join(" · ") || "미정",
    kind: (lines > 1 ? `노선 ${lines}개 · ` : "") + (summary.kinds.join(" · ") || "미정"),
    length,
    short: plan.routes.length === 0 ? "노선 없음" : `${summary.trainTypes.join("·")} · ${summary.kinds.join("·")} · ${summary.totalKm.toFixed(1)}km`,
    stationCount: summary.stationCount,
  };
}

function planProcedureFacts(plan: ConstructionPlan): PlanProcedureFacts {
  const hasAssets = plan.routes.length + plan.stations.length + plan.depots.length + plan.transfers.length + (plan.connections ?? []).length > 0;
  const fullyConverted = hasAssets && isPlanFullyConverted(plan);
  return {
    required: requiresPreliminaryReview(plan.expectedTotalCost),
    review: plan.review,
    announced: Boolean(plan.announcement),
    started: fullyConverted || plan.status === "partial" || planHasActiveConstruction(plan.id),
    fullyConverted,
  };
}

function planMarkHtml(plan: ConstructionPlan, size: "sm" | "md" | "lg") {
  const route = plan.routes[0];
  return lineMarkHtml({ name: route?.name ?? plan.name, color: route?.color ?? "#6B7076" }, size, "plan");
}

function planMiniStepsHtml(plan: ConstructionPlan) {
  const labels = ["예", "고", "착"];
  const names = ["예타", "고시", "착공"];
  const cells = planProcedureView(planProcedureFacts(plan)).steps.map(({ state }, index) => {
    const mark = state === "fail" ? "✕" : state === "done" ? "✓" : labels[index];
    const cls = state === "done" || state === "cur" || state === "fail" ? ` class="${state}"` : "";
    return `<i${cls} title="${names[index]}">${mark}</i>`;
  });
  return `<span class="game-plan-mini" aria-hidden="true">${cells.join("")}</span>`;
}

function renderPlanningDialog() {
  syncHistoryButtons();
  syncAutoPlanNames();
  const groups = cityPlanGroups();
  const selection = resolvePlanSelection(cityPlans().map((item) => item.id), groups.map((item) => item.id), activePlanId, planUi.selectedGroupId);
  activePlanId = selection.planId;
  planUi.selectedGroupId = selection.groupId;
  if (planningPanel) planningPanel.dataset.planView = planUi.view;
  renderPlanComparison();
  const plan = getActivePlan(false);
  const group = groups.find((item) => item.id === planUi.selectedGroupId);
  for (const control of [planNameInput, planStatusSelect, planPrioritySelect, planNotesInput, duplicatePlanButton, deletePlanButton]) if (control) control.disabled = !plan || Boolean(group);
  if (group) {
    setPlanPopover(null);
    renderPlanGroupDetail(group);
    return;
  }
  if (!plan) {
    // 기획안이 없으면 이전 기획안의 입력값이 남지 않게 비운다.
    if (planNameInput) planNameInput.value = "";
    if (planNotesInput) planNotesInput.value = "";
    setPlanPopover(null);
    if (planDetail) planDetail.innerHTML = `<p class="game-inspector__note game-planning__empty">새 기획안을 만들어 미래 노선을 설계하세요.</p>`;
    return;
  }
  setEditableValue(planNameInput, plan.name);
  if (planStatusSelect) planStatusSelect.value = plan.status;
  if (planPrioritySelect) planPrioritySelect.value = plan.priority;
  setEditableValue(planNotesInput, plan.notes);
  renderPlanDetail(plan);
  renderPlanMoveMenu(plan);
  setPlanPopover(planUi.popover);
}

function renderPlanMoveMenu(plan: ConstructionPlan) {
  if (!planMoveMenu) return;
  if (planUi.movePendingPlanId) {
    planMoveMenu.innerHTML = planGroupFormHtml("");
    bindPlanGroupForms(planMoveMenu);
    return;
  }
  planMoveMenu.innerHTML = `<div class="game-plan-menu__label">큰 기획으로 옮기기</div>` + planMoveChoices(cityPlanGroups(), plan.groupId).map((choice) => {
    const key = choice.kind === "group" ? choice.id : choice.kind;
    return `<button type="button" role="menuitem" class="game-plan-menu__item${choice.kind === "new" ? " game-plan-menu__item--sep" : ""}" data-plan-move="${key}"${choice.current ? ' aria-current="true"' : ""}><span>${escapeHtml(choice.label)}</span>${choice.current ? "<span aria-hidden=\"true\">✓</span>" : ""}</button>`;
  }).join("");
}

function planGroupFormHtml(value: string, renameGroupId?: string) {
  return `<form class="game-plan-group-form" data-plan-group-form="${renameGroupId ? "rename" : "create"}"${renameGroupId ? ` data-group-id="${escapeHtml(renameGroupId)}"` : ""}>
        <label class="dg-field"><span class="dg-field__label">큰 기획 이름</span><input class="dg-input" name="planGroupName" maxlength="32" autocomplete="off" enterkeyhint="done" placeholder="예: 지하철 2기" value="${escapeHtml(value)}" required /></label>
        <div class="game-plan-group-form__actions"><button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-plan-group-form-cancel>취소</button><button class="dg-btn dg-btn--primary dg-btn--compact" type="submit">저장</button></div>
      </form>`;
}

function bindPlanGroupForms(root: HTMLElement) {
  root.querySelectorAll<HTMLFormElement>("[data-plan-group-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = form.querySelector<HTMLInputElement>("input")?.value.trim() ?? "";
      if (!name) return;
      if (form.dataset.planGroupForm === "rename") renamePlanGroup(form.dataset.groupId ?? "", name);
      else createPlanGroup(name);
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-plan-group-form-cancel]").forEach((button) => {
    button.addEventListener("click", () => {
      planUi.closeGroupEditor();
      setPlanPopover(null);
      renderPlanningDialog();
    });
  });
}

/** 예타 단계 칸의 글: [값, 설명] */
function planStepText(plan: ConstructionPlan, key: PlanStepKey, state: PlanStepState, facts: PlanProcedureFacts): [string, string] {
  const review = plan.review;
  if (key === "review") {
    if (review) return [`${review.passed ? "통과" : "미통과"} · B/C ${review.bcRatio.toFixed(2)}`, `${review.day + 1}일차 제출`];
    return facts.required ? ["제출 전", "500억 이상이라 필수"] : ["선택", "500억 미만이라 생략 가능"];
  }
  if (key === "announce") {
    if (plan.announcement) return ["고시함", `${plan.announcement.day + 1}일차 · 토지비 지수 ${plan.announcement.landIndex.toFixed(3)} 고정`];
    return state === "locked" ? ["예타 통과 후", "토지비 고정 · 선개발 시작"] : ["지금 할 차례", `토지비 지수 ${planLandIndex(plan).toFixed(3)}로 고정`];
  }
  if (facts.fullyConverted) return ["착공 완료", "모든 항목을 착공"];
  if (facts.started) return ["일부 착공", `남은 건설비 ${formatCost(plan.remainingCost)}`];
  return state === "locked" ? ["고시 후", "실부담 결제"] : ["지금 할 차례", "실부담 결제"];
}

function renderPlanDetail(plan: ConstructionPlan) {
  if (!planDetail) return;
  const facts = planProcedureFacts(plan);
  const view = planProcedureView(facts);
  const info = planLineInfo(plan);
  const constructing = planHasActiveConstruction(plan.id);
  const review = plan.review;
  const landIndex = planLandIndex(plan);
  const landCost = plan.routes.reduce((sum, route) => sum + route.segments.reduce((segmentSum, segment) => segmentSum + segmentCostWithLand(segment.constructionCost, landIndex) - segment.constructionCost, 0), 0);
  const difficultyRate = constructionSubsidyRate();
  const bonusRate = review?.passed && difficultyRate > 0 ? preliminaryReviewSubsidyBonus : 0;
  const cost = planCostBreakdown({ total: plan.expectedTotalCost, land: landCost, difficultyRate, reviewBonus: bonusRate });
  const subsidy = cost.difficultySubsidy + cost.reviewSubsidy;
  const pendingStations = plan.stations.filter((station) => !station.completed);
  const development = pendingStations.length > 0 ? pendingStations.reduce((sum, station) => sum + (station.developmentIndex ?? 0), 0) / pendingStations.length : 0;
  const stepName = { review: "예타", announce: "고시", build: "착공" } as const;
  const steps = view.steps.map(({ key, state }, index) => {
    const [value, note] = planStepText(plan, key, state, facts);
    const glyph = state === "done" ? "✓" : state === "fail" ? "✕" : String(index + 1);
    return `<div class="game-plan-step is-${state}"${state === "cur" ? ' aria-current="step"' : ""}><div class="game-plan-step__k"><span class="game-plan-step__n" aria-hidden="true">${glyph}</span>${stepName[key]}</div><div class="game-plan-step__v">${escapeHtml(value)}</div><div class="game-plan-step__d">${escapeHtml(note)}</div></div>`;
  }).join("");
  const kpi = (label: string, value: string, tone = "") => `<div class="game-plan-kpi"><div class="game-plan-kpi__l">${label}</div><div class="game-plan-kpi__m${tone}">${value}</div></div>`;
  const row = (label: string, value: string, tone = "") => `<div class="game-plan-row-line${tone}"><span>${label}</span><span>${value}</span></div>`;
  const costRows = row("공사비", formatCost(cost.construction))
    + row(`토지비 · 지수 ${landIndex.toFixed(3)}`, formatCost(cost.land))
    + (difficultyRate > 0
      ? row(`난이도 보조 ${Math.round(difficultyRate * 100)}%`, `−${formatCost(cost.difficultySubsidy)}`, " is-minus") + (bonusRate > 0 ? row(`예타 가산 ${Math.round(bonusRate * 100)}%p`, `−${formatCost(cost.reviewSubsidy)}`, " is-minus") : "")
      : row("국고 보조", "없음 · 샌드박스"))
    + row("실부담", formatCost(cost.payable), " is-total");
  const reviewRows = review
    ? row("연 수입", formatCost(review.annualRevenue)) + row("연 운영비(선로·역·열차)", `−${formatCost(review.annualOperatingCost)}`) + row("30년 현가(할인율 4.5%)", formatCost(review.benefit)) + row("검토 시 총사업비", formatCost(review.cost)) + row("B/C", review.bcRatio.toFixed(2), " is-total")
    : `<p class="game-inspector__note">계획역 승객으로 구한 연 수입에서 연 운영비(노선·역·열차)를 뺀 순수익의 30년 현가(할인율 4.5%)를 예상 총사업비로 나눠 B/C를 구합니다.</p>`;
  const extraRows = row("남은 건설비", formatCost(plan.remainingCost))
    + row("공사 기간", plan.expectedConstructionDays > 0 ? formatConstructionDuration(plan.expectedConstructionDays) : "미정")
    + row("지형 난이도", formatPlanDifficulty(plan.terrainDifficulty))
    + row("환승 효과", `+${plan.transferEffect}`)
    + row("역세권 선개발", pendingStations.length > 0 ? `${Math.round(development * 100)}%` : "계획역 없음");
  let failure = "";
  if (review && !review.passed) {
    const reason = pendingStations.length === 0
      ? "계획역이 없어 새 승객이 0명입니다."
      : review.annualRevenue <= review.annualOperatingCost
        ? "연 운영비가 연 수입보다 커 순수익이 없습니다."
        : `B/C ${review.bcRatio.toFixed(2)}로 통과선 1.00에 못 미칩니다.`;
    failure = facts.required
      ? `<div class="game-plan-hint game-plan-hint--danger"><span class="game-plan-hint__ic" aria-hidden="true">✕</span><span><b>${reason}</b> 노선에 역을 추가하거나 경로를 고쳐 다시 제출하세요.</span></div>`
      : `<div class="game-plan-hint game-plan-hint--caution"><span class="game-plan-hint__ic" aria-hidden="true">△</span><span><b>${reason}</b> 500억 미만이라 그대로 고시할 수 있지만, 예타 가산 국비 보조는 통과해야 받습니다.</span></div>`;
  } else if (!plan.announcement) {
    failure = `<div class="game-plan-hint game-plan-hint--caution"><span class="game-plan-hint__ic" aria-hidden="true">△</span><span>고시 전에는 토지비가 땅값 지수를 따라 매일 오릅니다. <b>오늘 지수 ${landIndex.toFixed(3)}</b></span></div>`;
  }
  const primaryLabel: Record<PlanPrimaryAction, string> = { review: "예타 제출", announce: "고시", convert: "착공 · 건설 검토", "add-station": "지도에서 역 추가", none: "" };
  const primaryNote = view.primary === "announce" ? "토지비 고정" : view.primary === "convert" ? `실부담 ${formatCost(planPayableCost(plan, plan.remainingCost))}` : "";
  const why: Record<PlanPrimaryAction, string> = {
    review: "수입·운영비로 B/C를 계산해 바로 결과가 나옵니다.",
    announce: constructing ? "착공 중인 계획은 고시를 바꿀 수 없습니다." : "고시하면 착공 전까지 역 주변 수요가 쌓입니다.",
    convert: "건설 검토에서 착공할 항목을 고릅니다.",
    "add-station": "역을 추가하면 예타 결과가 지워지고 다시 제출할 수 있습니다.",
    none: "모두 착공했습니다. 공사가 끝나면 목록에서 정리됩니다.",
  };
  const secondary = view.secondary.map((kind) => {
    if (kind === "review") return `<button type="button" class="dg-btn dg-btn--secondary" data-plan-procedure="review">${review ? "예타 다시 제출" : "예타 제출"}</button>`;
    if (kind === "withdraw") return `<button type="button" class="dg-btn dg-btn--secondary" data-plan-procedure="withdraw"${constructing ? " disabled" : ""}>고시 철회</button>`;
    return `<button type="button" class="dg-btn dg-btn--secondary" data-plan-procedure="convert">건설 검토</button>`;
  }).join("");
  const primary = view.primary === "none"
    ? ""
    : `<button type="button" class="dg-btn dg-btn--primary" data-plan-procedure="${view.primary}"${view.primary === "announce" && constructing ? " disabled" : ""}>${primaryLabel[view.primary]}${primaryNote ? `<span class="game-plan-cost">${primaryNote}</span>` : ""}</button>`;
  planDetail.innerHTML = `
    <div class="game-plan-detail__head">
      ${planMarkHtml(plan, "lg")}
      <div class="game-plan-detail__title"><div class="game-plan-detail__name">${escapeHtml(plan.name)}</div><div class="game-plan-detail__sub">${escapeHtml(`${info.type} · ${info.kind} · ${info.length} · 역 ${info.stationCount}`)}</div></div>
      <span class="dg-tag dg-tag--plan">◌ 기획</span>
      <button type="button" class="dg-btn dg-btn--quiet" data-plan-detail="move" data-plan-popover="move" aria-haspopup="menu" aria-expanded="false">옮기기</button>
      <button type="button" class="dg-icon-btn" data-plan-detail="more" data-plan-popover="more" aria-haspopup="true" aria-expanded="false" aria-label="기획안 설정 더보기">⋯</button>
    </div>
    <div class="game-plan-detail__scroll">
      <div class="game-plan-steps" role="list" aria-label="사업 절차">${steps}</div>
      ${failure}
      <div class="game-plan-kpis">
        ${kpi("총사업비", formatCost(plan.expectedTotalCost))}
        ${kpi("국비 보조", subsidy > 0 ? `−${formatCost(subsidy)}` : "없음", subsidy > 0 ? " is-minus" : "")}
        ${kpi("실부담", formatCost(cost.payable))}
        ${kpi("예상 수요", `${plan.expectedDemand.toLocaleString("ko-KR")}명`)}
      </div>
      <div class="game-plan-cols">
        <section class="game-plan-sect"><h3>비용 내역</h3>${costRows}</section>
        <section class="game-plan-sect"><h3>예타 근거 · 계획역 승객 기준</h3>${reviewRows}</section>
      </div>
      <section class="game-plan-sect"><h3>포함 항목</h3>${planAssetsHtml(plan)}</section>
      <section class="game-plan-sect"><h3>그 밖의 정보</h3>${extraRows}</section>
    </div>
    <div class="game-plan-actbar"><span class="game-plan-actbar__why">${escapeHtml(why[view.primary])}</span><div class="game-plan-actbar__buttons">${secondary}${primary}</div></div>`;
}

function renderPlanGroupDetail(group: ConstructionPlanGroup) {
  if (!planDetail) return;
  const members = cityPlans().filter((plan) => plan.groupId === group.id);
  const summary = summarizePlanGroup(members, planGroupKey);
  const facts = members.map(planProcedureFacts);
  const bar = (label: string, count: number) => `<div class="game-plan-prog__p"><div class="game-plan-prog__l"><span>${label}</span><span>${count}/${members.length}</span></div><div class="game-plan-prog__bar"><b style="width:${members.length > 0 ? (count / members.length) * 100 : 0}%"></b></div></div>`;
  const editing = planUi.renamingGroup(group.id);
  const payableTotal = members.reduce((sum, plan) => sum + planPayableCost(plan, plan.expectedTotalCost), 0);
  const body = members.length === 0
    ? `<p class="game-inspector__note">묶인 기획안이 없습니다. 기획안의 「옮기기」에서 이 묶음을 고르거나 아래에서 새 기획안을 만드세요.</p>`
    : `<div class="game-plan-table-wrap"><table class="game-plan-table"><thead><tr><th>노선</th><th>절차</th><th class="num">B/C</th><th class="num">총사업비</th><th class="num">실부담</th></tr></thead><tbody>${members.map((plan) => `<tr><td><button type="button" class="game-plan-table__open" data-plan-open="${plan.id}">${planMarkHtml(plan, "sm")}<span>${escapeHtml(plan.name)}</span></button></td><td>${planMiniStepsHtml(plan)}</td><td class="num${plan.review && !plan.review.passed ? " is-fail" : ""}">${plan.review ? plan.review.bcRatio.toFixed(2) : "—"}</td><td class="num">${formatCost(plan.expectedTotalCost)}</td><td class="num">${formatCost(planPayableCost(plan, plan.expectedTotalCost))}</td></tr>`).join("")}<tr class="is-total"><td>합계</td><td></td><td></td><td class="num">${formatCost(summary.expectedTotalCost)}</td><td class="num">${formatCost(payableTotal)}</td></tr></tbody></table></div>`;
  planDetail.innerHTML = `
    <div class="game-plan-detail__head">
      <span class="game-plan-group-mark" aria-hidden="true">▤</span>
      ${editing ? `<div class="game-plan-detail__title">${planGroupFormHtml(group.name, group.id)}</div>` : `<div class="game-plan-detail__title"><div class="game-plan-detail__name">${escapeHtml(group.name)}</div><div class="game-plan-detail__sub">큰 기획 · 노선 ${summary.lineCount} · ${planLengthLabel(summary.totalKm, summary.remainingKm)} · 역 ${summary.stationCount}</div></div>
      <button type="button" class="dg-btn dg-btn--quiet" data-plan-detail="rename-group">이름 바꾸기</button>
      <button type="button" class="dg-btn dg-btn--danger-quiet" data-plan-detail="delete-group" aria-label="${escapeHtml(group.name)} 큰 기획 삭제">삭제</button>`}
    </div>
    <div class="game-plan-detail__scroll">
      <div class="game-plan-prog">${bar("예타 통과", facts.filter((item) => item.review?.passed).length)}${bar("고시", facts.filter((item) => item.announced).length)}${bar("착공", facts.filter((item) => item.started).length)}</div>
      ${body}
    </div>
    <div class="game-plan-actbar"><span class="game-plan-actbar__why">큰 기획을 지워도 안의 기획안은 남습니다.</span><div class="game-plan-actbar__buttons"><button type="button" class="dg-btn dg-btn--primary" data-plan-detail="add-to-group">＋ 이 묶음에 기획안</button></div></div>`;
  bindPlanGroupForms(planDetail);
  planDetail.querySelectorAll<HTMLButtonElement>("[data-plan-open]").forEach((button) => {
    button.addEventListener("click", () => selectPlanListItem(button.dataset.planOpen ?? null, null));
  });
}
function planAssetsHtml(plan: ConstructionPlan) {
  // 연장 조각은 따로 노선 줄을 만들지 않고 뿌리 노선(운영 노선이면 머리 줄) 아래에 "동쪽 2/3" 줄로 묶는다.
  const extensionLabels = planExtensionLabels(plan);
  const piecesByLine = new Map<string, PlannedRoute[]>();
  for (const route of plan.routes) {
    if (!extensionLabels.has(route.id)) continue;
    const key = planLineKey(route.id, plan);
    piecesByLine.set(key, [...(piecesByLine.get(key) ?? []), route]);
  }
  const outwardCount = (pieceId: string) => plannedRouteDeletionIds(plan, pieceId).size - 1;
  const pieceRows = (key: string) => (piecesByLine.get(key) ?? [])
    .sort((a, b) => {
      const la = extensionLabels.get(a.id)!;
      const lb = extensionLabels.get(b.id)!;
      return la.side.localeCompare(lb.side) || la.order - lb.order;
    })
    .map((piece) => {
      const label = extensionLabels.get(piece.id)!;
      const km = piece.segments.reduce((sum, segment) => sum + segment.lengthKm, 0);
      const built = piece.segments.length > 0 && piece.segments.every((segment) => piece.completedSegmentIds.includes(segment.id));
      const outward = outwardCount(piece.id);
      return `<div class="game-plan-asset game-plan-asset--piece" data-asset-kind="route">
        <div class="game-plan-asset__main"><span class="game-plan-asset__icon" aria-hidden="true">└</span><span class="game-route-item__text"><strong>${escapeHtml(label.label)}</strong><small>연장 ${km.toFixed(2)}km · ${built ? "착공함" : "미착공"} · ${formatCost(piece.expectedCost)}</small></span></div>
        <div class="game-plan-asset__actions"><button class="dg-btn dg-btn--danger-quiet dg-btn--compact" type="button" data-plan-action="delete-route" data-asset-id="${piece.id}" aria-label="${escapeHtml(label.label)} 연장 삭제${outward > 0 ? `, 바깥 구간 ${outward}개도 함께` : ""}">삭제</button></div>
      </div>`;
    })
    .join("");
  const actualHeads = [...piecesByLine.keys()].filter((key) => key.startsWith("actual:")).map((key) => {
    const actual = networkState.routes.find((route) => route.id === key.slice("actual:".length));
    const pieces = piecesByLine.get(key) ?? [];
    const cost = pieces.reduce((sum, piece) => sum + piece.expectedCost, 0);
    const demand = pieces.reduce((sum, piece) => sum + piece.expectedDemand, 0);
    return `<div class="game-plan-asset" data-asset-kind="route">
        <div class="game-plan-asset__main">${lineMarkHtml({ name: actual?.name ?? pieces[0].name, color: actual?.color ?? pieces[0].color }, "sm", "plan")}<span class="game-route-item__text"><strong>${escapeHtml(actual?.name ?? pieces[0].name)}</strong><small>운영 노선 연장 ${pieces.length}구간 · ${formatCost(cost)} · 수요 ${demand.toLocaleString("ko-KR")}</small></span></div>
      </div>${pieceRows(key)}`;
  }).join("");
  const routeItems = actualHeads + plan.routes
    .filter((route) => !extensionLabels.has(route.id))
    .map((route) => {
      const completed = route.completedSegmentIds.length;
      return `<div class="game-plan-asset" data-asset-kind="route">
        <div class="game-plan-asset__main">${lineMarkHtml(route, "sm", "plan")}<span class="game-route-item__text"><strong>${escapeHtml(route.name)}</strong><small>${completed}/${route.segments.length}구간 완공 · ${formatCost(route.expectedCost)} · 수요 ${route.expectedDemand.toLocaleString("ko-KR")}</small></span></div>
        <div class="game-plan-asset__actions">
          <button class="dg-btn dg-btn--quiet dg-btn--compact" type="button" data-plan-action="redraw-route" data-asset-id="${route.id}">경로 수정</button>
          <button class="dg-btn dg-btn--quiet dg-btn--compact" type="button" data-plan-action="duplicate-route" data-asset-id="${route.id}">복제</button>
          <button class="dg-btn dg-btn--danger-quiet dg-btn--compact" type="button" data-plan-action="delete-route" data-asset-id="${route.id}" aria-label="${escapeHtml(route.name)} 삭제">삭제</button>
        </div>
      </div>${pieceRows(`planned:${route.id}`)}`;
    })
    .join("");
  const facilityRow = (kind: string, icon: string, label: string, name: string, meta: string, assetId: string) =>
    `<div class="game-plan-asset" data-asset-kind="${kind}"><div class="game-plan-asset__main"><span class="game-plan-asset__icon" aria-hidden="true">${icon}</span><span class="game-route-item__text"><strong>${escapeHtml(name)}</strong><small>${label} · ${meta}</small></span></div><div class="game-plan-asset__actions"><button class="dg-btn dg-btn--danger-quiet dg-btn--compact" type="button" data-plan-action="delete-${kind}" data-asset-id="${assetId}" aria-label="${escapeHtml(name)} 삭제">삭제</button></div></div>`;
  const facilities = [
    ...plan.stations.map((station) => facilityRow("station", "○", "역", station.name, `예상 수요 ${station.expectedDemand.toLocaleString("ko-KR")}${station.completed ? " · 완공" : ""}`, station.id)),
    ...plan.depots.map((depot) => facilityRow("depot", "▥", "기지", depot.name, `${depot.capacity}편성 · ${formatCost(depot.expectedCost)}${depot.completed ? " · 완공" : ""}`, depot.id)),
    ...plan.transfers.map((transfer) => facilityRow("transfer", "⇄", "환승", "예정 환승 연결", `환승 효과 +${transfer.expectedEffect}${transfer.completed ? " · 완공" : ""}`, transfer.id)),
    planConnectionRowsHtml((plan.connections ?? []).map((connection) => {
      const routeName = (id: string, lineId?: string) => plan.routes.find((route) => route.id === id)?.name ?? networkState.routes.find((route) => route.id === lineId)?.name ?? "노선";
      const source = routeName(connection.sourceEntityId, connection.sourceLineId);
      const target = routeName(connection.targetEntityId, connection.targetLineId);
      const loop = connection.connectionType === "line-merge" && connection.sourceLineId && connection.sourceLineId === connection.targetLineId;
      return { id: connection.id, title: loop ? `${source} 순환선 연결` : `${source} ↔ ${target} 연결`, status: connection.status, cost: formatCost(connection.estimatedCost) };
    })),
  ].join("");
  return routeItems || facilities ? routeItems + facilities : `<p class="game-inspector__note">기획 모드에서 지도에 노선이나 시설을 추가하세요.</p>`;
}

function deletePlannedStation(planId: string, stationId: string) {
  const plan = constructionState.plans.find((item) => item.id === planId);
  const station = plan?.stations.find((item) => item.id === stationId && !item.completed);
  if (!plan || !station) return;
  pushHistory();
  updatePlan(plan.id, (item) => ({
    ...item,
    stations: item.stations.filter((asset) => asset.id !== stationId),
    transfers: item.transfers.filter((transfer) => !transfer.stationIds.includes(stationId)),
  }));
  selectedPlannedStationIds = selectedPlannedStationIds.filter((id) => id !== stationId);
  selectedManualTransferEndpoints = selectedManualTransferEndpoints.filter((endpoint) => endpoint.kind !== "planned" || endpoint.id !== stationId);
  redoStack = [];
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  showToast("계획역을 삭제했습니다.");
  playFeedback("demolish");
}

function handlePlanAssetAction(action: string, assetId: string) {
  const plan = getActivePlan(false);
  if (!plan) return;
  if (action === "redraw-route") {
    replacingPlannedRouteId = assetId;
    closePlanningDialog();
    if (!planningMode) togglePlanningMode();
    setTool("route");
    showToast("지도에서 새 경로를 그리면 기존 계획 노선을 교체합니다.");
    return;
  }
  if (action === "delete-station") {
    deletePlannedStation(plan.id, assetId);
    return;
  }
  pushHistory();
  if (action === "duplicate-route") {
    const route = plan.routes.find((item) => item.id === assetId);
    if (route) {
      const duplicate: PlannedRoute = {
        ...JSON.parse(JSON.stringify(route)),
        id: createId("planned-route"),
        name: `${route.name} 복사본`,
        segments: route.segments.map((segment) => ({ ...segment, id: createId("plan-segment"), fromNodeId: createId("node"), toNodeId: createId("node") })),
        completedSegmentIds: [],
      };
      updatePlan(plan.id, (item) => ({ ...item, routes: [...item.routes, duplicate] }));
    }
  } else if (action.startsWith("delete-")) {
    updatePlan(plan.id, (item) => ({
      ...item,
      routes: action === "delete-route" ? item.routes.filter((asset) => !plannedRouteDeletionIds(item, assetId).has(asset.id)) : item.routes,
      depots: action === "delete-depot" ? item.depots.filter((asset) => asset.id !== assetId) : item.depots,
      transfers: action === "delete-transfer" ? item.transfers.filter((asset) => asset.id !== assetId) : item.transfers,
      connections: action === "delete-connection" ? (item.connections ?? []).filter((asset) => asset.id !== assetId || (asset.status !== "draft" && asset.status !== "approved")) : item.connections,
    }));
  }
  redoStack = [];
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  playFeedback(action.startsWith("delete-") ? "demolish" : "plan");
}

/** 노선 길이 표시: 착공 후엔 남은 길이를 덧붙인다 */
function planLengthLabel(totalKm: number, remainingKm: number) {
  return remainingKm > 0 && remainingKm < totalKm - 0.005
    ? `${totalKm.toFixed(1)}km (남은 ${remainingKm.toFixed(1)}km)`
    : `${totalKm.toFixed(1)}km`;
}

function cityPlanGroups() {
  return constructionState.planGroups.filter((group) => group.cityId === metaState.current.cityId);
}

function openNewPlanGroupEditor() {
  planUi.beginGroupEditor({ mode: "create" });
  renderPlanningDialog();
  planComparisonList?.querySelector<HTMLInputElement>("[data-plan-group-form] input")?.focus();
}

function createPlanGroup(name: string) {
  pushHistory();
  const group: ConstructionPlanGroup = { id: createId("plan-group"), name, cityId: metaState.current.cityId };
  constructionState.replacePlanGroups([...constructionState.planGroups, group]);
  if (planUi.movePendingPlanId) updatePlan(planUi.movePendingPlanId, (plan) => ({ ...plan, groupId: group.id }));
  planUi.closeGroupEditor();
  planUi.popover = null;
  afterPlanGroupChange("plan");
}

function renamePlanGroup(groupId: string, name: string) {
  pushHistory();
  constructionState.replacePlanGroups(constructionState.planGroups.map((group) => group.id === groupId ? { ...group, name } : group));
  planUi.closeGroupEditor();
  afterPlanGroupChange("plan");
}

function movePlanToGroup(planId: string, groupId: string | null) {
  pushHistory();
  updatePlan(planId, (plan) => ({ ...plan, groupId: groupId ?? undefined }));
  afterPlanGroupChange("plan");
}

function deletePlanGroup(groupId: string) {
  const group = constructionState.planGroups.find((item) => item.id === groupId);
  if (!group) return;
  const memberCount = constructionState.plans.filter((plan) => plan.groupId === groupId).length;
  openDecisionDialog(
    `"${group.name}" 큰 기획을 삭제합니다.`,
    memberCount > 0 ? `안에 든 기획안 ${memberCount}개는 지우지 않고 묶음 없이 남깁니다.` : "비어 있는 큰 기획 묶음만 지웁니다.",
    "큰 기획 삭제",
    () => {
      pushHistory();
      constructionState.replacePlans(ungroupPlans(constructionState.plans, groupId));
      constructionState.replacePlanGroups(constructionState.planGroups.filter((item) => item.id !== groupId));
      collapsedPlanGroupIds.delete(groupId);
      afterPlanGroupChange("demolish");
    },
  );
}

function afterPlanGroupChange(sound: SoundKind) {
  redoStack = [];
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  playFeedback(sound);
}

function renderPlanComparison() {
  if (!planComparisonList) return;
  const plans = cityPlans();
  const groups = cityPlanGroups();
  const planRowHtml = (plan: ConstructionPlan) => {
    const facts = planProcedureFacts(plan);
    const line = planStatusLine({ ...facts, routeCount: plan.routes.length, bcRatio: plan.review?.bcRatio, announcedDay: plan.announcement?.day });
    const selected = !planUi.selectedGroupId && plan.id === activePlanId;
    return `<button type="button" class="game-plan-row" aria-pressed="${selected}" data-plan-id="${plan.id}">${planMarkHtml(plan, "md")}<span class="game-plan-row__text"><strong>${escapeHtml(plan.name)}</strong><small>${escapeHtml(line)}</small></span>${planMiniStepsHtml(plan)}</button>`;
  };
  const planGroupHtml = (group: ConstructionPlanGroup) => {
    const members = plans.filter((plan) => plan.groupId === group.id);
    const summary = summarizePlanGroup(members, planGroupKey);
    const expanded = !collapsedPlanGroupIds.has(group.id);
    const selected = planUi.selectedGroupId === group.id;
    return `<section class="game-plan-group" aria-label="${escapeHtml(group.name)}">
        <div class="game-plan-group__row${selected ? " is-selected" : ""}">
          <button type="button" class="game-plan-group__chev" aria-expanded="${expanded}" aria-label="${escapeHtml(group.name)} ${expanded ? "접기" : "펼치기"}" data-plan-group-toggle="${group.id}">${expanded ? "▾" : "▸"}</button>
          <button type="button" class="game-plan-group__main" aria-pressed="${selected}" data-plan-group-select="${group.id}"><span class="game-plan-group__text"><strong>${escapeHtml(group.name)}</strong><small>노선 ${summary.lineCount} · 예타 ${members.filter((plan) => plan.review?.passed).length}/${members.length} · 고시 ${members.filter((plan) => plan.announcement).length}/${members.length}</small></span><span class="game-plan-group__total">${formatCost(summary.expectedTotalCost)}</span></button>
        </div>
        ${expanded ? members.map(planRowHtml).join("") || `<p class="game-inspector__note game-plan-group__empty">묶인 기획안이 없습니다.</p>` : ""}
      </section>`;
  };
  const ungrouped = plans.filter((plan) => !plan.groupId);
  const createInTree = planUi.createFormInTree();
  planComparisonList.innerHTML = (createInTree ? planGroupFormHtml("") : "")
    + groups.map(planGroupHtml).join("")
    + (groups.length > 0 && ungrouped.length > 0 ? `<p class="game-plan-group__label">묶이지 않은 기획</p>` : "")
    + ungrouped.map(planRowHtml).join("")
    + (plans.length === 0 && groups.length === 0 ? `<p class="game-inspector__note game-planning__empty">기획안이 없습니다. ＋ 기획안으로 시작하세요.</p>` : "");
  planComparisonList.querySelectorAll<HTMLButtonElement>("[data-plan-id]").forEach((button) => {
    button.addEventListener("click", () => selectPlanListItem(button.dataset.planId ?? null, null));
  });
  planComparisonList.querySelectorAll<HTMLButtonElement>("[data-plan-group-select]").forEach((button) => {
    button.addEventListener("click", () => selectPlanListItem(null, button.dataset.planGroupSelect ?? null));
  });
  planComparisonList.querySelectorAll<HTMLButtonElement>("[data-plan-group-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const groupId = button.dataset.planGroupToggle ?? "";
      if (collapsedPlanGroupIds.has(groupId)) collapsedPlanGroupIds.delete(groupId);
      else collapsedPlanGroupIds.add(groupId);
      renderPlanComparison();
    });
  });
  bindPlanGroupForms(planComparisonList);
}
function formatPlanDifficulty(value: number) {
  if (value >= 12) return "매우 높음";
  if (value >= 6) return "높음";
  if (value >= 2) return "보통";
  return "낮음";
}

function createPlannedStationAt(point: L.Point) {
  // 계획 노선 위의 역은 그 노선의 기획안에, 운영 노선 위의 역은 지금 기획안에 넣는다.
  const plannedSnap = findNearestPlannedRoutePoint(point);
  const actualSnap = findNearestRoutePoint(point);
  const usePlanned = Boolean(plannedSnap && (!actualSnap || plannedSnap.distancePx <= actualSnap.distancePx));
  const plan = usePlanned && plannedSnap ? plannedSnap.plan : getActivePlan(true);
  if (!plan) return;
  if (plan.id !== activePlanId) activatePlanOfPlannedRoute(plannedSnap!.route.id);
  const best =
    plannedSnap && (!actualSnap || plannedSnap.distancePx <= actualSnap.distancePx)
      ? { latLng: plannedSnap.latLng, plannedRouteIds: [plannedSnap.route.id], actualRouteIds: [] as string[], distancePx: plannedSnap.distancePx }
      : actualSnap
        ? { latLng: actualSnap.latLng, plannedRouteIds: [] as string[], actualRouteIds: [actualSnap.route.id], distancePx: actualSnap.distancePx }
        : null;
  if (!best || best.distancePx > stationSnapPx) {
    setText(facilityReadout, "계획 또는 실제 노선 위에 역을 배치하세요.");
    return;
  }
  if (!requireOwnedRegionAt(best.latLng, "계획 역을 배치")) return;
  pushHistory();
  const stationId = createId("planned-station");
  const stationName = createAutomaticStationName(best.latLng, `계획 역 ${plan.stations.length + 1}`, stationId);
  const station: PlannedStation = {
    id: stationId,
    name: stationName,
    position: [roundCoord(best.latLng.lat), roundCoord(best.latLng.lng)],
    plannedRouteIds: best.plannedRouteIds,
    actualRouteIds: best.actualRouteIds,
    expectedDemand: estimateStationDemand(best.latLng, best.plannedRouteIds.length + best.actualRouteIds.length),
    completed: false,
  };
  updatePlan(plan.id, (item) => ({ ...item, stations: [...item.stations, station] }));
  redoStack = [];
  requestStateSave();
  requestUpdate("blueprint-preview");
  showToast(settings.autoStationNaming ? `${station.name} 예정 역을 계획에 추가했습니다.` : "예정 역을 계획에 추가했습니다.");
  if (settings.autoStationNaming) {
    void stationNamingFlow.refineAutomaticStationName({ kind: "planned", id: station.id, planId: plan.id, initialName: station.name });
  }
  playFeedback("plan");
}

function reconcileBlueprints() {
  const entities: BlueprintRenderEntity[] = [];
  mapLayers.clear("selection");
  for (const plan of constructionState.plans.filter((item) => item.cityId === metaState.current.cityId)) {
    const isActive = plan.id === activePlanId;
    for (const route of plan.routes) {
      const remainingSegments = route.segments.filter((segment) => !route.completedSegmentIds.includes(segment.id));
      for (const group of groupContiguousPlanSegments(route, remainingSegments)) {
        const points = group.flatMap((segment, index) => index === 0 ? segment.coordinates : segment.coordinates.slice(1));
        if (points.length < 2) continue;
        entities.push({
          id: `blueprint:route:${plan.id}:${route.id}:${group[0]?.id ?? "empty"}`,
          kind: "route",
          points,
          color: route.color,
          selected: isActive,
          canDelete: planningMode && activeTool === "eraser",
          valid: true,
          name: route.name,
        });
      }
      const showPlannedHandles = activeTool === "merge";
      if (planningMode && showPlannedHandles && isActive && remainingSegments.length > 0) {
        renderExtensionEndpointHandle(L.latLng(...route.coordinates[0]), route.color);
        renderExtensionEndpointHandle(L.latLng(...route.coordinates[route.coordinates.length - 1]), route.color);
      }
    }
    // 기획안의 노선 연결 설계(아직 짓지 않은 것)도 기획 선으로 보인다. 비용 계산과 같은 곡선(두 끝점 사이 smoothCoordinateBridge)으로 그린다.
    for (const connection of (plan.connections ?? []).filter((item) => item.status === "draft" || item.status === "approved" || item.status === "scheduled")) {
      const coordinates = connection.coordinates ?? [];
      if (coordinates.length < 2) continue;
      const start = coordinates[0];
      const end = coordinates[coordinates.length - 1];
      const sourceRoute = plan.routes.find((route) => route.id === connection.sourceEntityId) ?? networkState.routes.find((route) => route.id === connection.sourceLineId);
      entities.push({
        id: `blueprint:connection:${plan.id}:${connection.id}`,
        kind: "route",
        points: smoothCoordinateBridge([start.lat, start.lng], [end.lat, end.lng]),
        color: sourceRoute?.color ?? "#56636b",
        selected: isActive,
        canDelete: false,
        valid: true,
        name: "연결",
      });
    }
    for (const transfer of plan.transfers.filter((item) => !item.completed)) {
      const transferPoints = [
        ...transfer.stationIds.map((id) => plan.stations.find((station) => station.id === id)).filter(Boolean).map((station) => (station as PlannedStation).position),
        ...(transfer.actualStationIds ?? []).map((id) => networkState.stations.find((station) => station.id === id)).filter(Boolean).map((station) => (station as Station).position),
      ];
      if (transferPoints.length === 2) {
        entities.push({
          id: `blueprint:transfer:${plan.id}:${transfer.id}`,
          kind: "transfer",
          points: transferPoints,
          color: "#c8d2d8",
          selected: isActive,
          canDelete: false,
          valid: true,
        });
      }
    }
    for (const station of plan.stations.filter((item) => !item.completed)) {
      const selected = selectedPlannedStationIds.includes(station.id);
      const canDelete = planningMode && activeTool === "eraser";
      entities.push({
        id: `blueprint:station:${plan.id}:${station.id}`,
        kind: "station",
        points: [station.position],
        color: "#56636b",
        selected,
        canDelete,
        valid: station.plannedRouteIds.length + station.actualRouteIds.length > 0,
        name: station.name,
      });
    }
    for (const depot of plan.depots.filter((item) => !item.completed)) {
      const canDelete = planningMode && activeTool === "eraser";
      entities.push({
        id: `blueprint:depot:${plan.id}:${depot.id}`,
        kind: "depot",
        points: depot.polygon,
        color: "#77848b",
        selected: isActive,
        canDelete,
        valid: true,
        name: depot.name,
      });
    }
  }
  blueprintRenderer.reconcileEntities(entities);
  renderExtensionJoints();
  if (planningMode && activeTool === "extend") {
    for (const member of extendLineMembers(extendTarget)) {
      for (const path of member.paths) {
        L.polyline(path, { color: member.color, weight: 12, opacity: 0.3, interactive: false, pane: "mapGuidePane" }).addTo(mapLayers.get("selection"));
      }
    }
    for (const end of extendLineEndpoints()) renderExtensionEndpointHandle(end.latLng, end.color);
  }
}

/**
 * 계획 연장 구간의 이음매(조각이 안쪽 노선에 붙는 점)에 노선을 가로지르는 짧은 먹 눈금을 둔다.
 * 한 노선으로 읽히면서도 착공 단위(구간)가 어디서 나뉘는지 보인다. 화면 크기 고정(14px).
 */
function renderExtensionJoints() {
  const plan = getActivePlan(false);
  if (!plan) return;
  const labels = planExtensionLabels(plan);
  const selectionLayer = mapLayers.get("selection");
  for (const piece of plan.routes) {
    // 운영 노선과 계획 구간 사이는 실선·점선으로 이미 구분되고 끝 역 기호에 가리므로, 계획 구간끼리 이어지는 곳만.
    if (!labels.has(piece.id) || !piece.parentBlueprintId || piece.coordinates.length < 2) continue;
    if (piece.segments.every((segment) => piece.completedSegmentIds.includes(segment.id))) continue;
    const [from, next] = piece.coordinates;
    const dx = (next[1] - from[1]) * Math.cos((from[0] * Math.PI) / 180);
    const dy = next[0] - from[0];
    const angle = (Math.atan2(-dy, dx) * 180) / Math.PI;
    L.marker(from, {
      interactive: false,
      keyboard: false,
      pane: "mapGuidePane",
      icon: L.divIcon({ className: "game-extension-joint", iconSize: [14, 14], html: `<span style="transform: rotate(${angle.toFixed(1)}deg)"></span>` }),
    }).addTo(selectionLayer);
  }
}

function renderExtensionEndpointHandle(point: LatLng, color: string) {
  const selectionLayer = mapLayers.get("selection");
  L.circleMarker(point, { radius: 10, color: "#ffffff", weight: 3, fillColor: "#071116", fillOpacity: 0.95, interactive: false, pane: "mapGuidePane" }).addTo(selectionLayer);
  L.circleMarker(point, { radius: 5, color, weight: 2, fillColor: color, fillOpacity: 1, interactive: false, pane: "mapGuidePane" }).addTo(selectionLayer);
}

/** 가장 가까운 계획 노선 지점. 기획안을 주지 않으면 이 도시의 모든 기획안(노선마다 하나)에서 찾는다. */
function findNearestPlannedRoutePoint(point: L.Point, onlyPlan?: ConstructionPlan | null) {
  const plans = onlyPlan === undefined ? cityPlans() : onlyPlan ? [onlyPlan] : [];
  let best: { plan: ConstructionPlan; route: PlannedRoute; latLng: LatLng; distancePx: number; coordinateIndex: number } | null = null;
  for (const plan of plans) for (const route of plan.routes) {
    for (let index = 1; index < route.coordinates.length; index += 1) {
      const start = map.latLngToContainerPoint(L.latLng(...route.coordinates[index - 1]));
      const end = map.latLngToContainerPoint(L.latLng(...route.coordinates[index]));
      const projected = projectPointOnSegment(point, start, end);
      const distancePx = point.distanceTo(projected.point);
      const coordinateIndex = projected.point.distanceTo(start) <= projected.point.distanceTo(end) ? index - 1 : index;
      if (!best || distancePx < best.distancePx) best = { plan, route, latLng: map.containerPointToLatLng(projected.point), distancePx, coordinateIndex };
    }
  }
  return best;
}

function findNearestPlannedStation(point: L.Point, plan: ConstructionPlan, maxDistancePx: number) {
  let best: { station: PlannedStation; distance: number } | null = null;
  for (const station of plan.stations.filter((item) => !item.completed)) {
    const distance = map.latLngToContainerPoint(L.latLng(...station.position)).distanceTo(point);
    if (distance <= maxDistancePx && (!best || distance < best.distance)) best = { station, distance };
  }
  return best?.station ?? null;
}

function findPlannedRoutesNearPolygon(polygon: LatLng[], maxDistanceM: number) {
  const plan = getActivePlan(false);
  if (!plan) return [];
  return plan.routes
    .filter((route) => routeNearPolygonMeters(route, polygon, maxDistanceM))
    .map((route) => route.id);
}

function openPlanConversionDialog() {
  const plan = getActivePlan(false);
  if (!plan || !planConversionDialog || !planConversionItems) return;
  const routeItems: string[] = [];
  const facilityItems: string[] = [];
  const remainingOf = (route: PlannedRoute) => route.segments.filter((segment) => !route.completedSegmentIds.includes(segment.id));
  // 연장 조각은 뿌리 노선(운영 노선 또는 처음 계획 노선) 한 줄로 묶고, 펼치면 "동쪽 2/3"처럼 방향·순서로 고른다.
  const extensionLabels = planExtensionLabels(plan);
  const lineGroups = new Map<string, PlannedRoute[]>();
  for (const route of plan.routes) {
    const key = planLineKey(route.id, plan);
    lineGroups.set(key, [...(lineGroups.get(key) ?? []), route]);
  }
  const groupedRouteIds = new Set<string>();
  for (const [key, routes] of lineGroups) {
    const pieces = routes.filter((route) => extensionLabels.has(route.id));
    if (pieces.length === 0) continue;
    routes.forEach((route) => groupedRouteIds.add(route.id));
    const rootPlanned = routes.find((route) => !extensionLabels.has(route.id));
    const rootRemaining = rootPlanned ? remainingOf(rootPlanned) : [];
    const livePieces = pieces
      .filter((piece) => remainingOf(piece).length > 0)
      .sort((a, b) => {
        const la = extensionLabels.get(a.id)!;
        const lb = extensionLabels.get(b.id)!;
        return la.side.localeCompare(lb.side) || la.order - lb.order;
      });
    if (rootRemaining.length === 0 && livePieces.length === 0) continue;
    const lineRoot = key.startsWith("actual:")
      ? networkState.routes.find((route) => route.id === key.slice("actual:".length))
      : rootPlanned;
    const lineName = lineRoot?.name ?? pieces[0].name;
    const lineMark = lineMarkHtml({ name: lineName, color: lineRoot?.color ?? pieces[0].color }, "sm", "plan");
    const allSegments = [...rootRemaining, ...livePieces.flatMap(remainingOf)];
    const lineLength = allSegments.reduce((sum, segment) => sum + segment.lengthKm, 0);
    const lineCost = allSegments.reduce((sum, segment) => sum + segment.constructionCost, 0);
    const meta = `${rootRemaining.length > 0 ? `본선 ${rootRemaining.length}구간 · ` : ""}연장 ${livePieces.length}구간 · ${lineLength.toFixed(2)}km`;
    routeItems.push(`
      <div class="game-conversion__route" data-conversion-line="${escapeHtml(key)}">
        <label class="game-conversion__item">
          <input type="checkbox" checked data-line-toggle />
          ${lineMark}
          <span class="game-route-item__text"><strong>${escapeHtml(lineName)}</strong><small>${rootPlanned ? `본선 ${plan.routes.indexOf(rootPlanned) + 1} · ` : ""}${meta}</small></span>
          <span class="game-conversion__cost">${formatCost(lineCost)}</span>
        </label>
        <details class="game-fold game-conversion__segments">
          <summary class="game-fold__summary"><span class="game-inspector__muted">구간별 선택 · 바깥 구간은 안쪽 구간과 함께</span></summary>
          <div>`);
    rootPlanned?.segments.forEach((segment, index) => {
      if (rootPlanned.completedSegmentIds.includes(segment.id)) return;
      routeItems.push(`<label class="game-conversion__item"><input type="checkbox" checked data-convert-kind="segment" data-line-root data-route-id="${rootPlanned.id}" data-asset-id="${segment.id}" /><span class="game-route-item__text"><strong>본선 ${index + 1}구간</strong><small>${segment.lengthKm.toFixed(2)}km</small></span><span class="game-conversion__cost">${formatCost(segment.constructionCost)}</span></label>`);
    });
    for (const piece of livePieces) {
      const segments = remainingOf(piece);
      const label = extensionLabels.get(piece.id)!;
      routeItems.push(`<label class="game-conversion__item"><input type="checkbox" checked data-piece-toggle="${piece.id}" data-piece-parent="${piece.parentBlueprintId ?? ""}" /><span class="game-route-item__text"><strong>${escapeHtml(label.label)}</strong><small>연장 · ${segments.reduce((sum, segment) => sum + segment.lengthKm, 0).toFixed(2)}km</small></span><span class="game-conversion__cost">${formatCost(segments.reduce((sum, segment) => sum + segment.constructionCost, 0))}</span></label>`);
      routeItems.push(segments.map((segment) => `<input type="checkbox" checked hidden data-convert-kind="segment" data-piece-segment="${piece.id}" data-route-id="${piece.id}" data-asset-id="${segment.id}" />`).join(""));
    }
    routeItems.push(`</div></details></div>`);
  }
  for (const route of plan.routes) {
    if (groupedRouteIds.has(route.id)) continue;
    const remainingSegments = route.segments.filter((segment) => !route.completedSegmentIds.includes(segment.id));
    if (remainingSegments.length === 0) continue;
    const routeLength = remainingSegments.reduce((sum, segment) => sum + segment.lengthKm, 0);
    const routeCost = remainingSegments.reduce((sum, segment) => sum + segment.constructionCost, 0);
    routeItems.push(`
      <div class="game-conversion__route" data-conversion-route="${route.id}">
        <label class="game-conversion__item">
          <input type="checkbox" checked data-route-toggle="${route.id}" />
          ${lineMarkHtml(route, "sm", "plan")}
          <span class="game-route-item__text"><strong>${escapeHtml(route.name)}</strong><small>${!route.parentBlueprintId && !route.actualExtension && !route.actualBranch ? `본선 ${plan.routes.indexOf(route) + 1} · ` : ""}${remainingSegments.length}개 구간 · ${routeLength.toFixed(2)}km</small></span>
          <span class="game-conversion__cost">${formatCost(routeCost)}</span>
        </label>
        <details class="game-fold game-conversion__segments">
          <summary class="game-fold__summary"><span class="game-inspector__muted">구간별 선택</span></summary>
          <div>`);
    route.segments.forEach((segment, index) => {
      if (route.completedSegmentIds.includes(segment.id)) return;
      routeItems.push(`<label class="game-conversion__item"><input type="checkbox" checked data-convert-kind="segment" data-route-id="${route.id}" data-asset-id="${segment.id}" /><span class="game-route-item__text"><strong>${index + 1}구간</strong><small>${segment.lengthKm.toFixed(2)}km</small></span><span class="game-conversion__cost">${formatCost(segment.constructionCost)}</span></label>`);
    });
    routeItems.push(`</div></details></div>`);
  }
  const facilityItem = (kind: string, assetId: string, icon: string, name: string, meta: string, cost: number) =>
    `<label class="game-conversion__item"><input type="checkbox" checked data-convert-kind="${kind}" data-asset-id="${assetId}" /><span class="game-plan-asset__icon" aria-hidden="true">${icon}</span><span class="game-route-item__text"><strong>${escapeHtml(name)}</strong><small>${meta}</small></span><span class="game-conversion__cost">${formatCost(cost)}</span></label>`;
  for (const station of plan.stations.filter((item) => !item.completed))
    facilityItems.push(facilityItem("station", station.id, "○", station.name, `역 건설 · 연결 노선 ${station.plannedRouteIds.length + station.actualRouteIds.length}개`, stationConstructionCost));
  for (const depot of plan.depots.filter((item) => !item.completed))
    facilityItems.push(facilityItem("depot", depot.id, "▥", depot.name, `차량기지 · ${depot.capacity}편성 수용`, depot.expectedCost));
  for (const transfer of plan.transfers.filter((item) => !item.completed))
    facilityItems.push(facilityItem("transfer", transfer.id, "⇄", "환승 연결", `예상 환승 효과 +${transfer.expectedEffect}`, transferConstructionCost));
  for (const connection of (plan.connections ?? []).filter((item) => item.status === "draft" || item.status === "approved"))
    facilityItems.push(facilityItem("connection", connection.id, "↔", connection.connectionType, `연결 설계 · ${formatConstructionDuration(connection.estimatedDuration)}`, connection.estimatedCost));
  const sections = [
    routeItems.length > 0 ? `<h4 class="game-conversion__group">노선과 구간</h4>${routeItems.join("")}` : "",
    facilityItems.length > 0 ? `<h4 class="game-conversion__group">역·차량기지·환승</h4><p class="game-inspector__note">선택한 노선 구간과 연결되는 시설만 건설할 수 있습니다.</p>${facilityItems.join("")}` : "",
  ].filter(Boolean);
  planConversionItems.innerHTML = sections.join("") || `<p class="game-inspector__note">건설할 미완료 항목이 없습니다.</p>`;
  setText(planConversionPlanName, `${plan.name} · 남은 계획비 ${formatCost(plan.remainingCost)}`);
  setText(planConversionCurrentCash, formatCash(financeState.economy.cash));
  if (selectAllPlanConversionButton) selectAllPlanConversionButton.disabled = sections.length === 0;
  if (clearPlanConversionButton) clearPlanConversionButton.disabled = sections.length === 0;
  planConversionDialog.hidden = false;
  renderPlanConversionSummary();
}

/**
 * 연장 묶음 선택 규칙: 바깥 구간을 고르면 안쪽 구간(본선 포함)도 고르고, 안쪽 구간을 빼면 그 바깥 구간도 뺀다.
 * 연장 조각은 통째로만 지을 수 있으므로 조각의 구간 입력(숨김)은 조각 선택을 따른다.
 */
function syncConversionLine(container: HTMLElement, input: HTMLInputElement) {
  const pieceToggles = Array.from(container.querySelectorAll<HTMLInputElement>("input[data-piece-toggle]"));
  const rootSegments = Array.from(container.querySelectorAll<HTMLInputElement>("input[data-line-root]"));
  const byPiece = new Map(pieceToggles.map((toggle) => [toggle.dataset.pieceToggle ?? "", toggle]));
  const uncheckOutward = (removed: Set<string>) => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const toggle of pieceToggles) {
        if (toggle.checked && removed.has(toggle.dataset.pieceParent ?? "")) {
          toggle.checked = false;
          removed.add(toggle.dataset.pieceToggle ?? "");
          changed = true;
        }
      }
    }
  };
  if (input.hasAttribute("data-line-toggle")) {
    [...pieceToggles, ...rootSegments].forEach((item) => (item.checked = input.checked));
  } else if (input.dataset.pieceToggle) {
    if (input.checked) {
      let parentId = input.dataset.pieceParent;
      while (parentId && byPiece.has(parentId)) {
        const parent = byPiece.get(parentId)!;
        parent.checked = true;
        parentId = parent.dataset.pieceParent;
      }
      if (parentId && rootSegments.some((segment) => segment.dataset.routeId === parentId)) rootSegments.forEach((segment) => (segment.checked = true));
    } else {
      uncheckOutward(new Set([input.dataset.pieceToggle]));
    }
  } else if (input.hasAttribute("data-line-root") && !input.checked) {
    uncheckOutward(new Set([input.dataset.routeId ?? ""]));
  }
  for (const toggle of pieceToggles) {
    container.querySelectorAll<HTMLInputElement>(`input[data-piece-segment="${CSS.escape(toggle.dataset.pieceToggle ?? "")}"]`).forEach((segment) => (segment.checked = toggle.checked));
  }
  const lineToggle = container.querySelector<HTMLInputElement>("input[data-line-toggle]");
  const segments = Array.from(container.querySelectorAll<HTMLInputElement>('input[data-convert-kind="segment"]'));
  const selectedCount = segments.filter((segment) => segment.checked).length;
  if (lineToggle) {
    lineToggle.checked = selectedCount === segments.length;
    lineToggle.indeterminate = selectedCount > 0 && selectedCount < segments.length;
  }
}

function handlePlanConversionSelectionChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const lineContainer = input.closest<HTMLElement>("[data-conversion-line]");
  if (lineContainer) {
    syncConversionLine(lineContainer, input);
    renderPlanConversionSummary();
    return;
  }
  const routeContainer = input.closest<HTMLElement>("[data-conversion-route]");
  if (routeContainer) {
    const routeToggle = routeContainer.querySelector<HTMLInputElement>("input[data-route-toggle]");
    const segmentInputs = Array.from(routeContainer.querySelectorAll<HTMLInputElement>('input[data-convert-kind="segment"]'));
    if (input.dataset.routeToggle) {
      segmentInputs.forEach((segment) => (segment.checked = input.checked));
    } else if (routeToggle) {
      const selectedCount = segmentInputs.filter((segment) => segment.checked).length;
      routeToggle.checked = selectedCount === segmentInputs.length;
      routeToggle.indeterminate = selectedCount > 0 && selectedCount < segmentInputs.length;
    }
  }
  renderPlanConversionSummary();
}

function setAllPlanConversionSelection(checked: boolean) {
  const inputs = Array.from(planConversionItems?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? []);
  inputs.forEach((input) => {
    input.checked = checked;
    input.indeterminate = false;
  });
  renderPlanConversionSummary();
  playFeedback("select");
}

let conversionComparisonMap: L.Map | null = null;

function clearConversionComparisonMap() {
  conversionComparisonMap?.remove();
  conversionComparisonMap = null;
}

function closePlanConversionDialog() {
  clearConversionComparisonMap();
  if (planConversionDialog) planConversionDialog.hidden = true;
}

function getPlanConversionSelection() {
  return Array.from(planConversionItems?.querySelectorAll<HTMLInputElement>("input[data-convert-kind]:checked") ?? []).map((input) => ({
    kind: input.dataset.convertKind ?? "",
    assetId: input.dataset.assetId ?? "",
    routeId: input.dataset.routeId ?? "",
  }));
}

function renderPlanConversionSummary() {
  const plan = getActivePlan(false);
  if (!plan || !planConversionSummary) return;
  const selection = getPlanConversionSelection();
  const availableCount = planConversionItems?.querySelectorAll<HTMLInputElement>("input[data-convert-kind]").length ?? 0;
  const segmentCount = selection.filter((item) => item.kind === "segment").length;
  const stationCount = selection.filter((item) => item.kind === "station").length;
  const depotCount = selection.filter((item) => item.kind === "depot").length;
  const transferCount = selection.filter((item) => item.kind === "transfer").length;
  const connectionCount = selection.filter((item) => item.kind === "connection").length;
  // 연장 조각은 뿌리 노선과 한 노선으로 센다.
  const routeCount = new Set(selection.filter((item) => item.kind === "segment").map((item) => planLineKey(item.routeId, plan))).size;
  const cost = calculatePlanConversionCost(plan, selection, planLandIndex(plan));
  const overlaps = overlappingPlanRoots(plan.routes, selection);
  const pendingParents = new Map(constructionState.projects.flatMap(project =>
    project.sourcePlanId === plan.id && project.blueprintId && project.pendingExtension
      ? [[project.blueprintId, project.pendingExtension] as const] : []));
  const forecast = previewPlanRouteCounts({ routes: plan.routes, connections: plan.connections, selection, actualRoutes: networkState.routes, pendingParents });
  clearConversionComparisonMap();
  // 국비 보조를 뺀 실부담으로 자금 부족을 판단한다.
  const payable = planPayableCost(plan, cost);
  const subsidy = Math.max(0, cost - payable);
  const difficultySubsidy = constructionSubsidy(cost, constructionSubsidyRate());
  const reviewBonus = Math.max(0, subsidy - difficultySubsidy);
  const shortfall = Math.max(0, payable - financeState.economy.cash);
  const regionWarning = selection.length > 0 ? planConversionRegionWarning(plan, selection) : null;
  const invalidFacilities = selection.filter((entry) => {
    if (entry.kind === "station") {
      const station = plan.stations.find((item) => item.id === entry.assetId);
      return Boolean(station && !isPlannedStationBuildable(plan, station, selection));
    }
    if (entry.kind === "depot") {
      const depot = plan.depots.find((item) => item.id === entry.assetId);
      return Boolean(depot && !isPlannedDepotBuildable(plan, depot, selection));
    }
    if (entry.kind === "transfer") {
      const transfer = plan.transfers.find((item) => item.id === entry.assetId);
      return Boolean(
        transfer &&
          transfer.stationIds.some((stationId) => {
            const station = plan.stations.find((item) => item.id === stationId);
            return station && !station.actualStationId && !selection.some((selected) => selected.kind === "station" && selected.assetId === stationId);
          }),
      );
    }
    return false;
  }).length;
  const affordableSegments = plan.routes
    .flatMap((route) => route.segments.filter((segment) => !route.completedSegmentIds.includes(segment.id)))
    .sort((a, b) => a.constructionCost - b.constructionCost)
    .reduce(
      (state, segment) => {
        const segmentPayable = planPayableCost(plan, segmentCostWithLand(segment.constructionCost, planLandIndex(plan)));
        return state.cost + segmentPayable <= financeState.economy.cash ? { count: state.count + 1, cost: state.cost + segmentPayable } : state;
      },
      { count: 0, cost: 0 },
    );
  const state = selection.length === 0 ? "empty" : regionWarning ? "region" : invalidFacilities > 0 ? "invalid" : metaState.current.mode === "career" && shortfall > 0 ? "shortfall" : "ready";
  planConversionSummary.dataset.state = state;
  const notice =
    state === "empty"
      ? { tone: "", lead: "선택 필요", message: "실제 공사로 전환할 항목을 선택하세요." }
      : state === "region"
        ? { tone: "dg-notice--danger", lead: "✕ 지역 확인", message: regionWarning!.message }
        : state === "invalid"
        ? { tone: "dg-notice--danger", lead: "✕ 연결 확인", message: `${invalidFacilities}개 시설을 건설할 수 없습니다. 해당 시설과 연결되는 노선 구간을 함께 선택하세요.` }
        : state === "shortfall"
          ? { tone: "dg-notice--danger", lead: `✕ ${formatCost(shortfall)} 부족`, message: `현재 자금으로 저비용 구간 기준 최대 ${affordableSegments.count}개 구간을 건설할 수 있습니다.` }
          : { tone: "dg-notice--ok", lead: "✓ 건설 가능", message: "확정하면 선택 항목이 실제 건설 프로젝트로 등록됩니다." };
  planConversionSummary.innerHTML = `
    <h3 class="dg-panel__section-label">선택 요약 <span class="game-inspector__section-meta">${selection.length} / ${availableCount}개 항목</span></h3>
    ${metricRowsHtml([
      { label: "완공 후 예상 노선 수", value: forecast.after === null ? "계산 불가" : `현재 ${forecast.current}개 → ${forecast.after}개` },
      ...(forecast.after === null ? [] : [{ label: "노선 수 변화", value: `신설 +${forecast.created}개 · 병합 −${forecast.merged}개` }]),
    ])}
    ${[...new Set(forecast.uncertainties.map(note => note.message))].map(message => `<p class="game-inspector__note">${escapeHtml(message)}</p>`).join("")}
    <div class="dg-notice ${notice.tone}"><span class="dg-notice__lead">${notice.lead}</span><span>${notice.message}</span></div>
    ${overlaps.length ? `<div class="dg-notice"><span class="dg-notice__lead">중복 선로 확인</span><span>이름과 선로가 겹치는 본선이 선택됐습니다. 별도 노선이 필요하지 않으면 한쪽을 선택 해제하세요.</span></div>
      ${overlaps.map(([a,b], index) => `<button type="button" class="dg-btn dg-btn--secondary" data-compare-pair="${index}">${escapeHtml(plan.routes.find(r => r.id === a)!.name)} · 본선 ${plan.routes.findIndex(r=>r.id===a)+1} / ${plan.routes.findIndex(r=>r.id===b)+1} 지도 비교</button>`).join("")}
      <div data-comparison-host hidden></div>` : ""}
    ${metricRowsHtml([
      { label: "선택 공사비", value: formatCost(cost) },
      ...(subsidy > 0 ? [
        ...(difficultySubsidy > 0 ? [{ label: `난이도 국비 보조 (${Math.round(constructionSubsidyRate() * 100)}%)`, value: `−${formatCost(difficultySubsidy)}` }] : []),
        ...(reviewBonus > 0 ? [{ label: `예타 통과 보너스 (+${Math.round(preliminaryReviewSubsidyBonus * 100)}%p)`, value: `−${formatCost(reviewBonus)}` }] : []),
        { label: "실부담", value: formatCost(payable) },
      ] : []),
      { label: "건설 후 자금", value: formatSignedCost(financeState.economy.cash - payable), tone: financeState.economy.cash - payable < 0 ? "danger" : undefined },
      { label: "대상 노선", value: `${routeCount}개` },
      { label: "노선 구간", value: `${segmentCount}개` },
      { label: "역", value: `${stationCount}개` },
      { label: "차량기지", value: `${depotCount}개` },
      { label: "환승 연결", value: `${transferCount}개` },
      { label: "연결 공사", value: `${connectionCount}개` },
    ])}`;
  const host = planConversionSummary.querySelector<HTMLElement>("[data-comparison-host]");
  planConversionSummary.querySelectorAll<HTMLButtonElement>("[data-compare-pair]").forEach(button => {
    button.onclick = () => {
      if (!host) return;
      clearConversionComparisonMap();
      host.hidden = false;
      const pair = overlaps[Number(button.dataset.comparePair)];
      host.innerHTML = `<p class="game-inspector__note">본선 ${plan.routes.findIndex(r=>r.id===pair[0])+1}: 굵은 실선 · 본선 ${plan.routes.findIndex(r=>r.id===pair[1])+1}: 가는 점선</p><div style="height:180px" aria-label="선택한 두 본선의 경로 비교 지도"></div>`;
      const mini = L.map(host.lastElementChild as HTMLElement, { zoomControl: false, scrollWheelZoom: false });
      conversionComparisonMap = mini;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap 기여자" }).addTo(mini);
      const bounds = L.latLngBounds([]);
      pair.forEach((id, index) => {
        const ids = new Set(selection.filter(s => s.kind === "segment" && s.routeId === id).map(s => s.assetId));
        const paths = plan.routes.find(r => r.id === id)!.segments.filter(s => ids.has(s.id)).map(s => s.coordinates);
        const line = L.polyline(paths, { color: index ? "#fff" : "#17467b", weight: index ? 3 : 8, opacity: 1, dashArray: index ? "5 5" : undefined, interactive: false }).addTo(mini);
        bounds.extend(line.getBounds());
      });
      mini.fitBounds(bounds, { padding: [12,12], maxZoom: 17 });
      host.scrollIntoView({ block: "nearest" });
    };
  });
  setText(planConversionDialog?.querySelector<HTMLElement>("#planConversionCost") ?? null, formatCost(payable));
  if (confirmPlanConversionButton)
    confirmPlanConversionButton.disabled = selection.length === 0 || Boolean(regionWarning) || invalidFacilities > 0 || (metaState.current.mode === "career" && shortfall > 0);
  const confirmLabel = confirmPlanConversionButton?.querySelector("span");
  if (confirmLabel) confirmLabel.textContent = selection.length > 0 ? `${selection.length}개 항목 건설` : "항목 선택 필요";
  if (fundPlanWithLoanButton) fundPlanWithLoanButton.hidden = metaState.current.mode !== "career" || shortfall <= 0;
}

function isPlannedStationBuildable(plan: ConstructionPlan, station: PlannedStation, selection: Array<{ kind: string; assetId: string; routeId: string }>) {
  const point = L.latLng(...station.position);
  if (findRoutesNearLatLng(point, 70).length > 0) return true;
  return selection.some((entry) => {
    if (entry.kind !== "segment") return false;
    const segment = plan.routes.find((route) => route.id === entry.routeId)?.segments.find((item) => item.id === entry.assetId);
    return Boolean(segment && distanceToCoordinatesMeters(point, segment.coordinates) <= 70);
  });
}

function isPlannedDepotBuildable(plan: ConstructionPlan, depot: PlannedDepot, selection: Array<{ kind: string; assetId: string; routeId: string }>) {
  const polygon = depot.polygon.map(([lat, lng]) => L.latLng(lat, lng));
  if (findRoutesNearPolygon(polygon, 30).length > 0) return true;
  return selection.some((entry) => {
    if (entry.kind !== "segment") return false;
    const segment = plan.routes.find((route) => route.id === entry.routeId)?.segments.find((item) => item.id === entry.assetId);
    return Boolean(segment && routeNearPolygonMeters(segment, polygon, 30));
  });
}

function fundPlanWithLoan() {
  if (metaState.current.mode !== "career") return;
  financeDialogController.openLoanDecision(() => {
    updateEconomyHud();
    setText(planConversionCurrentCash, formatCash(financeState.economy.cash));
    renderPlanConversionSummary();
  });
}

async function confirmPlanConversion() {
  const plan = getActivePlan(false);
  if (!plan || planConversionsInFlight.has(plan.id)) return;
  const selection = getPlanConversionSelection().filter((entry) => {
    if (entry.kind === "segment") {
      const route = plan.routes.find((item) => item.id === entry.routeId);
      return Boolean(route?.segments.some((segment) => segment.id === entry.assetId) && !route.completedSegmentIds.includes(entry.assetId));
    }
    if (entry.kind === "station") return plan.stations.some((item) => item.id === entry.assetId && !item.completed);
    if (entry.kind === "depot") return plan.depots.some((item) => item.id === entry.assetId && !item.completed);
    if (entry.kind === "transfer") return plan.transfers.some((item) => item.id === entry.assetId && !item.completed);
    if (entry.kind === "connection") return (plan.connections ?? []).some((item) => item.id === entry.assetId && (item.status === "draft" || item.status === "approved"));
    return false;
  });
  const landIndex = planLandIndex(plan);
  const cost = calculatePlanConversionCost(plan, selection, landIndex);
  if (selection.length === 0 || (metaState.current.mode === "career" && planPayableCost(plan, cost) > financeState.economy.cash)) return;
  const regionWarning = planConversionRegionWarning(plan, selection);
  if (regionWarning) {
    showError(regionWarning.message);
    renderPlanConversionSummary();
    return;
  }
  const before = cloneState();
  planConversionsInFlight.add(plan.id);
  const projectIdsBefore = new Set(constructionState.projects.map((project) => project.id));
  const createdRouteIds: string[] = [];
  const createdStationIds: string[] = [];
  const createdDepotIds: string[] = [];
  const actualRouteByBlueprint = new Map(plan.routes.flatMap((route) => route.actualRouteId ? [[route.id, route.actualRouteId] as const] : []));
  const constructionProjectByBlueprint = new Map(
    constructionState.projects
      .filter((project) => project.sourcePlanId === plan.id && Boolean(project.blueprintId))
      .map((project) => [project.blueprintId!, project.id]),
  );
  try {
    for (const plannedRoute of plan.routes) {
      const selectedIds = selection.filter((item) => item.kind === "segment" && item.routeId === plannedRoute.id).map((item) => item.assetId);
      if (selectedIds.length === 0) continue;
      if (plannedRoute.actualBranch) {
        // 운영 노선 분기: 공사 모드 분기와 같은 처리(분기점 → 지선, 공사 기간이 있으면 완공 때 반영).
        if (selectedIds.length !== plannedRoute.segments.length) throw new Error("An actual-route branch must be built as a complete route.");
        const targetRoute = networkState.routes.find((route) => route.id === plannedRoute.actualBranch?.routeId);
        if (!targetRoute) throw new Error("Branch target route is missing.");
        const points = plannedRoute.coordinates.map(([lat, lng]) => L.latLng(lat, lng));
        const junctionLatLng = L.latLng(...plannedRoute.actualBranch.junction);
        const analysis = analyzeConstruction("branch", points, targetRoute.id, []);
        analysis.totalCost = plannedRoute.segments.reduce((sum, segment) => sum + segmentCostWithLand(segment.constructionCost, landIndex), 0);
        analysis.durationDays = plannedRoute.constructionDays;
        commitConstructionDraft({
          id: createId("draft"),
          kind: "branch",
          points,
          routeId: targetRoute.id,
          branch: { routeId: targetRoute.id, junction: map.latLngToContainerPoint(junctionLatLng), junctionLatLng, junctionBlueprint: plannedRoute.actualBranch.junctionBlueprint },
          analysis,
        }, {
          sourcePlanId: plan.id,
          blueprintId: plannedRoute.id,
          name: plannedRoute.name,
          // 계획 연장처럼 기획안에 보인 공기를 그대로 쓴다.
          durationDays: Math.max(1, plannedRoute.constructionDays),
          expectedCompletionDay: analysisStateOwner.current.dayIndex + Math.max(1, plannedRoute.constructionDays),
        });
        actualRouteByBlueprint.set(plannedRoute.id, targetRoute.id);
        continue;
      }
      if (plannedRoute.parentBlueprintId) {
        if (selectedIds.length !== plannedRoute.segments.length) throw new Error("A chained extension must be built as a complete route.");
        const parent = plan.routes.find((route) => route.id === plannedRoute.parentBlueprintId);
        const parentActualRouteId = actualRouteByBlueprint.get(plannedRoute.parentBlueprintId);
        const targetRoute = parentActualRouteId ? networkState.routes.find((route) => route.id === parentActualRouteId) : undefined;
        if (!parent || !targetRoute) throw new Error(`Parent extension '${plannedRoute.parentBlueprintId}' must be converted first.`);
        const extensionSegments = getPlannedExtensionSegments(plannedRoute, parent);
        const extensionCoordinates = getPlannedExtensionCoordinates(plannedRoute, parent);
        const parentProjectId = constructionProjectByBlueprint.get(parent.id);
        const pendingParent = parentProjectId && constructionState.projects.find((item) => item.id === parentProjectId)?.pendingExtension;
        const attachmentLine = pendingParent ? mergeLineExtension(targetRoute, pendingParent).coordinates : targetRoute.coordinates;
        if (!extensionAttachesToLine(extensionCoordinates, attachmentLine, Boolean(plannedRoute.extensionAtStart))) {
          // 편집으로 붙는 점이 부모 노선 끝에서 떨어진 조각은 선로를 덧붙이지 않고
          // 별도 운영 노선으로 만든 뒤, 선택된 연결 공사가 그린 선로로 두 끝을 잇게 한다.
          const actualRoute = rebuildRouteGraph(addStagedPlanSegments(
            createPlannedRouteBase(plannedRoute, extensionSegments),
            plannedRoute,
            selectedIds,
          ));
          networkState.routes = [...networkState.routes, actualRoute];
          createdRouteIds.push(actualRoute.id);
          actualRouteByBlueprint.set(plannedRoute.id, actualRoute.id);
          if (usesConstructionTimeline()) {
            const groups = groupContiguousPlanSegments(plannedRoute, extensionSegments);
            constructionState.replaceProjects([
              ...constructionState.projects,
              ...groups.map((group) => createStagedPlanConstructionProject(plan, plannedRoute, actualRoute, group, false, landIndex)),
            ]);
          }
          continue;
        }
        const extensionPayload = createLineExtensionPayload(
          targetRoute.id,
          Boolean(plannedRoute.extensionAtStart),
          extensionCoordinates,
          extensionSegments.reduce((sum, segment) => sum + segment.lengthKm, 0),
          extensionSegments.reduce((sum, segment) => sum + segmentCostWithLand(segment.constructionCost, landIndex), 0),
          extensionSegments.reduce((sum, segment) => sum + segment.terrainImpact.riverCrossings, 0),
          extensionSegments.reduce((sum, segment) => sum + segment.terrainImpact.mountainSegments, 0),
        );
        if (usesConstructionTimeline()) {
          const project = createPendingExtensionProject(
            targetRoute,
            extensionPayload,
            plannedRoute.constructionDays,
            plan.id,
            parentProjectId,
            plannedRoute.id,
          );
          constructionState.replaceProjects([...constructionState.projects, project]);
          constructionProjectByBlueprint.set(plannedRoute.id, project.id);
        } else {
          applyPendingLineExtension(extensionPayload);
        }
        actualRouteByBlueprint.set(plannedRoute.id, targetRoute.id);
        continue;
      }
      if (plannedRoute.actualExtension) {
        if (selectedIds.length !== plannedRoute.segments.length) {
          throw new Error("An extension plan must be built as a complete route.");
        }
        const targetRoute = networkState.routes.find((route) => route.id === plannedRoute.actualExtension?.routeId);
        if (!targetRoute) throw new Error("Extension target route missing.");
        const extensionLength = plannedRoute.segments.reduce((sum, segment) => sum + segment.lengthKm, 0);
        const extensionCost = plannedRoute.segments.reduce((sum, segment) => sum + segmentCostWithLand(segment.constructionCost, landIndex), 0);
        const extensionRiverCrossings = plannedRoute.segments.reduce((sum, segment) => sum + segment.terrainImpact.riverCrossings, 0);
        const extensionMountainSegments = plannedRoute.segments.reduce((sum, segment) => sum + segment.terrainImpact.mountainSegments, 0);
        const extensionPayload = createLineExtensionPayload(
          targetRoute.id,
          plannedRoute.actualExtension.atStart,
          plannedRoute.coordinates,
          extensionLength,
          extensionCost,
          extensionRiverCrossings,
          extensionMountainSegments,
        );
        if (usesConstructionTimeline()) {
          const project = createPendingExtensionProject(targetRoute, extensionPayload, plannedRoute.constructionDays, plan.id, undefined, plannedRoute.id);
          constructionState.replaceProjects([...constructionState.projects, project]);
          constructionProjectByBlueprint.set(plannedRoute.id, project.id);
        } else {
          applyPendingLineExtension(extensionPayload);
        }
        actualRouteByBlueprint.set(plannedRoute.id, targetRoute.id);
        continue;
      }
      const selectedSegments = plannedRoute.segments.filter((segment) => selectedIds.includes(segment.id) && !plannedRoute.completedSegmentIds.includes(segment.id));
      if (!selectedSegments.length) continue;
      const groups = groupContiguousPlanSegments(plannedRoute, selectedSegments);
      const previous = plannedRoute.actualRouteId ? networkState.routes.find((route) => route.id === plannedRoute.actualRouteId) : undefined;
      if (plannedRoute.actualRouteId && !previous) throw new Error("분할 건설의 기존 노선을 찾을 수 없습니다.");
      const base: RouteLine = previous ?? createPlannedRouteBase(plannedRoute, selectedSegments);
      const actualRoute = previous && usesConstructionTimeline()
        ? previous
        : rebuildRouteGraph(addStagedPlanSegments(base, plannedRoute, selectedSegments.map((segment) => segment.id)));
      networkState.routes = previous
        ? networkState.routes.map((route) => route.id === previous.id ? actualRoute : route)
        : [...networkState.routes, actualRoute];
      if (!previous) createdRouteIds.push(actualRoute.id);
      actualRouteByBlueprint.set(plannedRoute.id, actualRoute.id);
      if (usesConstructionTimeline()) {
        constructionState.replaceProjects([
          ...constructionState.projects,
          ...groups.map((group) => createStagedPlanConstructionProject(plan, plannedRoute, actualRoute, group, Boolean(previous), landIndex)),
        ]);
      }
    }
    updatePlan(plan.id, (item) => ({
      ...item,
      routes: item.routes.map((route) => ({
        ...route,
        actualRouteId: actualRouteByBlueprint.get(route.id) ?? route.actualRouteId,
        completedSegmentIds: Array.from(new Set([...route.completedSegmentIds, ...selection.filter((entry) => entry.kind === "segment" && entry.routeId === route.id).map((entry) => entry.assetId)])),
      })),
    }));
    const currentPlan = constructionState.plans.find((item) => item.id === plan.id)!;
    for (const entry of selection.filter((item) => item.kind === "station")) {
      const plannedStation = currentPlan.stations.find((station) => station.id === entry.assetId);
      if (!plannedStation || plannedStation.completed) continue;
      const point = L.latLng(...plannedStation.position);
      const plannedTargetRouteIds = currentPlan.routes
        .filter((route) => plannedStation.plannedRouteIds.includes(route.id))
        .map((route) => actualRouteByBlueprint.get(route.id) ?? route.actualRouteId ?? route.actualExtension?.routeId)
        .filter((routeId): routeId is string => Boolean(routeId));
      const intendedRouteIds = Array.from(new Set([
        ...(plannedStation.actualRouteIds ?? []),
        ...plannedTargetRouteIds,
      ])).filter((routeId) => networkState.routes.some((route) => route.id === routeId));
      // Legacy/partial plans may not carry a blueprint-to-route reference.
      // Fall back to one nearest route, never every nearby route, so proximity
      // alone cannot silently create an interchange.
      const connectedRouteIds = intendedRouteIds.length > 0
        ? intendedRouteIds
        : findRoutesNearLatLng(point, 70).slice(0, 1);
      const station: Station = {
        id: createId("station"),
        name: plannedStation.name.replace(/^계획 /, ""),
        position: plannedStation.position,
        demand: plannedStation.expectedDemand,
        ...(plannedStation.developmentIndex ? { areaDevelopment: plannedStation.developmentIndex } : {}),
        connectedRouteIds,
        routeNodeIds: connectedRouteIds.map((routeId) => findNearestGraphNodeId(networkState.routes.find((route) => route.id === routeId), point)).filter((id): id is string => Boolean(id)),
      };
      networkState.stations = [...networkState.stations, station];
      createdStationIds.push(station.id);
      const pendingName = pendingStationNameTargets.get(JSON.stringify([metaState.current.slotId, metaState.current.cityId, plan.id, plannedStation.id]));
      if (pendingName) pendingName.actualStationId = station.id;
      updatePlan(plan.id, (item) => ({ ...item, stations: item.stations.map((planned) => planned.id === plannedStation.id ? { ...planned, completed: true, actualStationId: station.id } : planned) }));
    }
    for (const entry of selection.filter((item) => item.kind === "depot")) {
      const plannedDepot = constructionState.plans.find((item) => item.id === plan.id)?.depots.find((depot) => depot.id === entry.assetId);
      if (!plannedDepot || plannedDepot.completed) continue;
      const polygon = plannedDepot.polygon.map(([lat, lng]) => L.latLng(lat, lng));
      const areaHa = calculatePolygonAreaHa(polygon);
      const depot: Depot = {
        id: createId("depot"),
        name: plannedDepot.name.replace(/^계획 /, ""),
        polygon: plannedDepot.polygon,
        areaHa,
        capacity: plannedDepot.capacity,
        maintenanceCost: calculateDepotMaintenance(areaHa, 1),
        connectedRouteIds: findRoutesNearPolygon(polygon, 30),
        level: 1,
        constructionCost: plannedDepot.expectedCost,
        constructionDays: plannedDepot.constructionDays,
      };
      networkState.depots = [...networkState.depots, depot];
      createdDepotIds.push(depot.id);
      updatePlan(plan.id, (item) => ({ ...item, depots: item.depots.map((planned) => planned.id === plannedDepot.id ? { ...planned, completed: true, actualDepotId: depot.id } : planned) }));
    }
    for (const entry of selection.filter((item) => item.kind === "transfer")) {
      const current = constructionState.plans.find((item) => item.id === plan.id);
      const plannedTransfer = current?.transfers.find((transfer) => transfer.id === entry.assetId);
      if (!plannedTransfer || plannedTransfer.completed) continue;
      // 계획역과 기존역이 섞인 환승은 기존역을 앞에 둔다. 환승역 이름도 이 순서에서 앞선 역을 따른다.
      const actualStationIds = [
        ...(plannedTransfer.actualStationIds ?? []),
        ...plannedTransfer.stationIds.map((id) => current?.stations.find((station) => station.id === id)?.actualStationId).filter((id): id is string => Boolean(id)),
      ];
      if (actualStationIds.length >= 2) createTransferGroup(actualStationIds, false);
      updatePlan(plan.id, (item) => ({ ...item, transfers: item.transfers.map((transfer) => transfer.id === entry.assetId ? { ...transfer, completed: actualStationIds.length >= 2 } : transfer) }));
    }
    for (const entry of selection.filter((item) => item.kind === "connection")) {
      const current = constructionState.plans.find((item) => item.id === plan.id);
      const connection = current?.connections?.find((item) => item.id === entry.assetId);
      if (!current || !connection || connection.status === "completed") continue;
      if (constructionProjectByBlueprint.has(connection.id)) continue;
      const sourceRouteId = resolveConnectionRouteId(current, connection, "source");
      const targetRouteId = resolveConnectionRouteId(current, connection, "target");
      if (connection.connectionType === "physical-track" && (!sourceRouteId || !targetRouteId)) {
        throw new Error("Physical connection routes must be converted before its construction project is created.");
      }
      const projectId = createId("construction");
      const durationDays = Math.max(1, connection.estimatedDuration);
      const project: ConstructionProject = {
        id: projectId,
        name: `${networkState.routes.find((route) => route.id === sourceRouteId)?.name ?? "노선"} ↔ ${networkState.routes.find((route) => route.id === targetRouteId)?.name ?? "노선"} 연결`,
        kind: "plan",
        status: usesConstructionTimeline() ? "scheduled" : "opening-ready",
        routeIds: [sourceRouteId, targetRouteId].filter((id): id is string => Boolean(id)),
        stationIds: [],
        depotIds: [],
        coordinates: (connection.coordinates ?? []).map((point) => [roundCoord(point.lat), roundCoord(point.lng)]),
        startedDay: analysisStateOwner.current.dayIndex,
        durationDays,
        elapsedDays: usesConstructionTimeline() ? 0 : durationDays,
        expectedCompletionDay: analysisStateOwner.current.dayIndex + durationDays,
        baseCost: connection.estimatedCost,
        additionalCost: 0,
        delayDays: 0,
        events: [],
        sourcePlanId: current.id,
        blueprintId: connection.id,
      };
      let scheduled = connection;
      if (scheduled.status === "draft") scheduled = transitionBlueprint(scheduled, "approved");
      if (scheduled.status === "approved") scheduled = transitionBlueprint(scheduled, "scheduled");
      updatePlan(current.id, (item) => ({
        ...item,
        connections: (item.connections ?? []).map((candidate) => candidate.id === connection.id ? { ...scheduled, projectId } : candidate),
      }));
      constructionState.replaceProjects([...constructionState.projects, project]);
      constructionProjectByBlueprint.set(connection.id, projectId);
      if (!usesConstructionTimeline()) {
        updatePlan(current.id, (item) => ({
          ...item,
          connections: (item.connections ?? []).map((candidate) => candidate.id === connection.id ? advanceConnectionToConstruction(candidate) : candidate),
        }));
        applyCompletedConnectionProject(project);
        constructionState.replaceProjects(constructionState.projects.map((item) => item.id === projectId ? { ...item, status: "operating", openedAtDay: analysisStateOwner.current.dayIndex } : item));
      }
    }
    // 국비 보조를 뺀 실부담만 낸다.
    const payable = planPayableCost(plan, cost);
    financeState.economy = { ...financeState.economy, cash: financeState.economy.cash - payable, constructionSpent: financeState.economy.constructionSpent + payable };
    if (usesConstructionTimeline()) {
      constructionState.replaceProjects([
        ...constructionState.projects,
        ...createPlanConstructionProjects(plan, [], createdStationIds, createdDepotIds),
      ]);
      applyTutorialPlanConversionBoost(createdRouteIds, createdStationIds, createdDepotIds);
    }
    // 이번 전환으로 만든 공사에 보조율을 기록해 나중의 취소 환급이 같은 비율을 쓰게 한다.
    const subsidyRate = planSubsidyRate(plan);
    constructionState.replaceProjects(constructionState.projects.map((project) =>
      project.sourcePlanId === plan.id && !projectIdsBefore.has(project.id) ? { ...project, subsidyRate } : project));
    constructionState.replacePlans(constructionState.plans.map((item) => item.id === plan.id ? recalculatePlan(item) : item));
    const convertedPlan = constructionState.plans.find((item) => item.id === plan.id);
    const planCompleted = convertedPlan ? isPlanFullyConverted(convertedPlan) && !planHasActiveConstruction(convertedPlan.id) : false;
    if (planCompleted) {
      constructionState.replacePlans(constructionState.plans.filter((item) => item.id !== plan.id));
      if (activePlanId === plan.id) activePlanId = null;
    }
    synchronizeGraphReferences();
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    closePlanConversionDialog();
    renderPlanningDialog();
    // Converting a plan changes both the real network and the blueprint layer.
    // Refresh them atomically so completed plan dashes cannot remain over the built line.
    requestUpdate("plan-conversion");
    showToast(planCompleted
      ? "계획 전체를 실제 건설로 전환해 목록에서 정리했습니다."
      : convertedPlan && isPlanFullyConverted(convertedPlan)
        ? "계획 전체를 착공했습니다. 공사가 모두 끝나면 기획 목록에서 정리됩니다."
        : "선택한 계획 항목을 실제 건설로 전환했습니다.");
    playFeedback("build");
    // 계획역에서 올라온 역이 주변에 같은 이름의 역과 겹치면 그 역의 정보 창에서 정리하게 한다.
    const conflictedStation = createdStationIds
      .map((stationId) => networkState.stations.find((station) => station.id === stationId))
      .find((station): station is Station => Boolean(station && stationNamingFlow.describeNameConflict(station)));
    if (conflictedStation) stationNamingFlow.revealNameConflict(conflictedStation);
  } catch (error) {
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["network", "routes", "demand", "capacity", "congestion", "map-lines", "map-stations", "map-trains", "map-depots", "map-blueprints", "map-construction", "hud-finance", "hud-status", "active-panel"],
      rebuildRouter: true,
    });
    try {
      await flushStateSave();
    } catch {
      // In-memory rollback remains authoritative.
    }
    showError("계획 전환 중 문제가 발생해 전체 작업을 되돌렸습니다.");
    console.error(error);
  } finally {
    planConversionsInFlight.delete(plan.id);
  }
}

function groupContiguousPlanSegments(route: PlannedRoute, selected: RouteSegment[]) {
  const selectedIds = new Set(selected.map((segment) => segment.id));
  const groups: RouteSegment[][] = [];
  let current: RouteSegment[] = [];
  for (const segment of route.segments) {
    const previous = current.at(-1);
    const previousEnd = previous?.coordinates.at(-1);
    const nextStart = segment.coordinates[0];
    const connectedToCurrent = !previousEnd || !nextStart || coordinatesEqual(previousEnd, nextStart);
    if (selectedIds.has(segment.id) && connectedToCurrent) current.push(segment);
    else if (selectedIds.has(segment.id)) {
      if (current.length > 0) groups.push(current);
      current = [segment];
    }
    else if (current.length > 0) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

/** 이 기획안에서 착공해 아직 개통·완료되지 않은 공사가 있는지 */
function planHasActiveConstruction(planId: string) {
  return constructionState.projects.some((project) => project.sourcePlanId === planId && project.status !== "operating");
}

/** 모두 착공했고 그 공사도 모두 끝난 기획안을 목록에서 정리한다. */
function pruneFinishedPlans() {
  const finished = constructionState.plans.filter((plan) => isPlanFullyConverted(plan) && !planHasActiveConstruction(plan.id));
  if (finished.length === 0) return;
  const finishedIds = new Set(finished.map((plan) => plan.id));
  constructionState.replacePlans(constructionState.plans.filter((plan) => !finishedIds.has(plan.id)));
  if (activePlanId && finishedIds.has(activePlanId)) activePlanId = null;
}

function isPlanFullyConverted(plan: ConstructionPlan) {
  return (
    plan.routes.every((route) => route.segments.every((segment) => route.completedSegmentIds.includes(segment.id))) &&
    plan.stations.every((station) => station.completed) &&
    plan.depots.every((depot) => depot.completed) &&
    plan.transfers.every((transfer) => transfer.completed) &&
    (plan.connections ?? []).every((connection) => connection.status === "completed")
  );
}

/**
 * 현재 게임 상태를 지도와 HUD 전체에 반영하는 중앙 렌더 함수.
 * 상태를 변경한 호출자는 개별 화면을 빠뜨리지 않도록 가능하면 이 진입점을 사용한다.
 * selectedId가 있으면 다시 그린 뒤에도 해당 노선의 선택 강조를 유지한다.
 */
function requestUpdate(reason: UpdateReason, selectedId?: string) {
  requestUpdates([reason], selectedId);
}

let updateFrame = 0;
let pendingUpdateSelectedId: string | undefined;

function scheduleUpdateFlush(selectedId?: string) {
  pendingUpdateSelectedId = selectedId ?? pendingUpdateSelectedId;
  if (updateFrame) return;
  updateFrame = requestAnimationFrame(() => {
    updateFrame = 0;
    const target = pendingUpdateSelectedId;
    pendingUpdateSelectedId = undefined;
    flushUpdates(target);
  });
}

function requestUpdates(reasons: readonly UpdateReason[], selectedId?: string) {
  for (const reason of reasons) updateScheduler.mark(reason);
  scheduleUpdateFlush(selectedId);
}

function requestUpdateDomains(domains: readonly UpdateDomain[], selectedId?: string) {
  updateScheduler.markDomains(domains, "clock");
  scheduleUpdateFlush(selectedId);
}

function flushUpdates(selectedId?: string) {
  const domains = new Set<UpdateDomain>(updateScheduler.consume());
  if (domains.size === 0) return;
  if (finishSandboxConstruction()) {
    for (const domain of domainsForUpdate("construction-progress")) domains.add(domain);
    for (const domain of domainsForUpdate("network-structure")) domains.add(domain);
  }
  try {
    if (selectedRouteId && !networkState.routes.some((route) => route.id === selectedRouteId)) selectedRouteId = null;
    if (selectedId && networkState.routes.some((route) => route.id === selectedId)) selectedRouteId = selectedId;
    document.body.classList.toggle("has-network", networkState.routes.length > 0);
    document.body.classList.toggle("has-route-selection", Boolean(selectedRouteId));
    document.body.dataset.activeTool = activeTool;
    syncRailDensity();
    if (domains.has("network")) {
      refreshDepotConnections();
      refreshTransferMetrics();
    }
    if (domains.has("demand") || domains.has("congestion")) measureTask("demand", ensureDemandSimulation);
    if (domains.has("network") || domains.has("routes") || domains.has("capacity")) updateOperationRouteOptions();
    if (domains.has("routes") || domains.has("map-lines") || domains.has("map-selection")) {
      measureTask("map-entities", () => reconcileMapLines(selectedRouteId ?? selectedId));
    }
    if (domains.has("map-construction")) reconcileConstructionProjects();
    if (domains.has("map-blueprints")) {
      reconcileBlueprints();
      renderConstructionDraftMap();
    }
    if (domains.has("map-depots")) reconcileMapDepots(selectedId);
    if (domains.has("map-stations")) reconcileMapStations(selectedId);
    if (domains.has("map-trains")) measureTask("trains", reconcileMapTrains);
    if (domains.has("map-lod")) {
      updateLod();
    }
    if (domains.has("hud-clock")) updateGameClockHud();
    if (domains.has("hud-finance")) updateEconomyHud();
    if (domains.has("hud-status")) {
      measureTask("hud", () => updateHud(selectedRouteId ?? selectedId));
      updateOperationHud();
    }
    if (domains.has("notifications")) {
      updateAnalysisBadge();
      updateConstructionBadge();
      updateNewsBadge();
    }
    if (domains.has("workflow")) updateTutorialProgress();
    if (domains.has("active-panel")) {
      updateSelectedLinePanel();
      renderStationManagerIfOpen();
      if (selectedDepotManagerId && depotManagerDialog && !depotManagerDialog.hidden) fleetOperations.renderDepotManager();
      if (trainManagerDialog && !trainManagerDialog.hidden) fleetOperations.renderTrainManager();
      if (statisticsScreen && !statisticsScreen.hidden) renderStatisticsScreen();
      refreshOperationSuggestions();
    }
  } finally {
    updateScheduler.finishFlush();
    if (updateScheduler.hasPending && !updateFrame) requestUpdates([]);
  }
}

function renderAll(selectedId?: string) {
  updateScheduler.mark("full");
  flushUpdates(selectedId);
}

function getUnlockedCityIds() {
  const unlocked = new Set<CityId>(["seoul"]);
  for (const slot of slotSummaries) slot.unlockedCityIds.forEach((cityId) => unlocked.add(cityId));
  if (financeState.economy.cash >= cityUnlockCash.daejeon) unlocked.add("daejeon");
  if (financeState.economy.cash >= cityUnlockCash.gwangju) unlocked.add("gwangju");
  if (financeState.economy.cash >= cityUnlockCash.busan) unlocked.add("busan");
  return Array.from(unlocked);
}

async function createNewGame(mode: GameMode, difficulty: Difficulty, cityId: CityId, slotName: string) {
  resetWorld();
  // resetWorld는 기획 상태(planningMode)만 끄므로 화면의 작업 모드도 관리로 맞춘다. 맞추지 않으면 "기획" 화면에서 도구가 실제 건설로 동작한다.
  setWorkspaceMode("management");
  hasActiveGameSession = true;
  const now = Date.now();
  metaState.replace({
    slotId: createId("slot"),
    slotName: slotName.trim() || `${cityConfigs[cityId].name} 계획`,
    mode,
    difficulty,
    cityId,
    unlockedCityIds: mode === "sandbox" ? (Object.keys(cityConfigs) as CityId[]) : ["seoul"],
    ownedRegionIds: initialOwnedRegionIds(cityId),
    createdAt: now,
    updatedAt: now,
    bankrupt: false,
    playTimeSeconds: 0,
    tutorialStep: 0,
    tutorialCompleted: false,
    tutorialProgress: createTutorialProgress(),
  });
  financeState.economy = {
    ...defaultEconomy,
    cash: mode === "sandbox" ? 999999999 : difficultyConfigs[difficulty].startCash,
  };
  updateEconomyHud();
  newsEventState.replace([createNewsEvent(0)]);
  applyCityMapConstraints(cityId);
  if (newGameButton) newGameButton.disabled = true;
  const saved = await saveCurrentSlot("새 세이브", false, true);
  if (newGameButton) newGameButton.disabled = false;
  if (startScreen) startScreen.hidden = true;
  startAutoSave();
  requestUpdate("blueprint-preview");
  if (!saved) {
    setText(saveStatus, "저장 비활성");
    showToast("게임은 시작했지만 현재 브라우저에 저장할 수 없습니다. 저장 권한과 여유 공간을 확인해 주세요.");
  }
}

function resetWorld() {
  closeRegionPurchaseSheet(true);
  cancelActiveDrawing();
  constructionDraft = null;
  lineTab = "overview";
  lineTabRouteId = null;
  demolitionReview = null;
  routePlanningController.reset();
  pendingBranchJunction = null;
  activeConnectionSource = null;
  pendingMerge = null;
  pendingDecision = null;
  replacingPlannedRouteId = null;
  selectedConnectionChoice = "merge";
  selectedColor = routeColors[0];
  draftRouteName = "";
  fleetOperations.resetPreset();
  networkState.reset();
  demandState.reset();
  demandRuntimeCache.invalidate();
  transitRouterCache.invalidate();
  congestionRuntimeState.reset();
  constructionState.reset();
  diagramStateOwner.reset();
  analysisStateOwner.current = { ...defaultAnalysisState, demandHistory: [], suggestions: [], decisions: {} };
  financeState.reset({ ...defaultEconomy }, { ...defaultStatisticsState, dailyRecords: [] });
  newsEventState.reset();
  operationsState.reset();
  loanState.reset();
  undoStack = [];
  redoStack = [];
  planUi.reset();
  selectedOperationRouteId = "";
  selectedRouteId = null;
  activePlanId = null;
  planningMode = false;
  selectedDepotId = null;
  selectedDepotManagerId = null;
  selectedStationManagerId = null;
  selectedOperatingServiceId = null;
  editingOperatingServiceId = null;
  selectedTrainFleetId = null;
  selectedTrainSetNumber = null;
  selectedTransferStationIds = [];
  selectedPlannedStationIds = [];
  selectedManualTransferEndpoints = [];
  deleteAnchor = null;
  plannedDeleteAnchor = null;
  simSpeed = 0;
  gameLoopController.setSpeed(0);
  gameLoopController.pause();
  syncSpeedControls();
  simulationRuntimeState.reset(360);
}

function closeSlotScopedSurfaces() {
  closeInGameMenu();
  closeRegionPurchaseSheet(true);
  closePlanningDialog();
  closePlanConversionDialog();
  closeConstructionManager();
  closeDecisionDialog();
  closeMergeDialog();
  closeLineManager();
  closeTrainManagerModal();
  closeStationManager();
  fleetOperations.closeDepotManager();
  if (constructionPreviewPanel) constructionPreviewPanel.hidden = true;
  if (routeSettingsCard) routeSettingsCard.hidden = true;
  document.body.classList.remove("construction-reviewing");
  mapLayers.clear("construction-preview");
  mapLayers.clear("edit-guide");
}

async function loadSlot(slotId: string) {
  if (!slotId) return;
  const requestId = ++slotLoadRequestId;
  const previousState = hasActiveGameSession ? cloneState() : null;
  const previousWorkspaceMode = workspaceMode;
  let replacedCurrentSession = false;
  try {
    if (hasActiveGameSession) await flushStateSave();
    if (requestId !== slotLoadRequestId) return;
    const state = await readSaveSlot(slotId);
    if (requestId !== slotLoadRequestId || !state) return;
    await ensureSaveRegionGeometry(state);
    if (requestId !== slotLoadRequestId) return;

    saveFacade.cancel();
    closeSlotScopedSurfaces();
    resetWorld();
    replacedCurrentSession = true;
    applyState(state);
    hasActiveGameSession = true;
    metaState.patch({ slotId });
    setWorkspaceMode("management");
    updateEconomyHud();
    applyCityMapConstraints(metaState.current.cityId);
    if (startScreen) startScreen.hidden = true;
    if (tutorialPanel) tutorialPanel.hidden = Boolean(metaState.current.tutorialCompleted);
    if (!metaState.current.tutorialCompleted) updateTutorialProgress();
    startAutoSave();
    renderAll();
    requestStateSave();
    setText(saveStatus, "불러옴");
  } catch (error) {
    if (replacedCurrentSession && previousState) {
      try {
        resetWorld();
        applyState(previousState);
        hasActiveGameSession = true;
        setWorkspaceMode(previousWorkspaceMode);
        applyCityMapConstraints(metaState.current.cityId);
        startAutoSave();
        renderAll();
      } catch (recoveryError) {
        console.error("[save] 이전 슬롯 복구 실패", recoveryError);
      }
    }
    console.error("[save] 슬롯 불러오기 실패", error);
    showError("세이브를 불러오지 못했습니다. 현재 게임은 변경되지 않았습니다.");
  }
}

async function saveCurrentSlot(label: string, reportError = true, createOnly = false): Promise<boolean> {
  if (!hasActiveGameSession) return false;
  const slotId = metaState.current.slotId;
  metaState.replace({
    ...metaState.current,
    updatedAt: Date.now(),
    unlockedCityIds: metaState.current.mode === "sandbox" ? (Object.keys(cityConfigs) as CityId[]) : getUnlockedCityIds(),
  });
  try {
    if (createOnly) {
      const state = cloneState();
      await saveFacade.create(state);
    } else {
      await saveFacade.flush();
    }
    slotSummaries = await listSaveSlots();
    if (!hasActiveGameSession || metaState.current.slotId !== slotId) return false;
    setText(saveStatus, label);
    return true;
  } catch (error) {
    console.error("[save] 슬롯 저장 실패", error);
    setText(saveStatus, "저장 실패");
    const storageErrors = error instanceof AggregateError ? error.errors : [error];
    const storageNames = storageErrors.map((cause) =>
      cause instanceof DOMException
        ? cause.name
        : cause instanceof Error
          ? cause.name
          : "UnknownError",
    );
    const storageReason =
      storageErrors.some((cause) => cause instanceof DOMException && cause.name === "QuotaExceededError")
        ? `브라우저 저장 공간이 가득 찼습니다. 오래된 세이브를 삭제해 주세요. (${storageNames.join(" / ")})`
        : `IndexedDB와 로컬 백업에 모두 저장하지 못했습니다. 시크릿 모드·사이트 저장 권한을 확인해 주세요. (${storageNames.join(" / ")})`;
    if (reportError) showError(storageReason);
    return false;
  }
}

function startAutoSave() {
  if (autoSaveTimer) window.clearInterval(autoSaveTimer);
  autoSaveTimer = 0;
  if (!hasActiveGameSession || !settings.autoSaveEnabled) return;
  autoSaveTimer = window.setInterval(() => void saveCurrentSlot("자동 저장"), settings.autoSaveIntervalSeconds * 1000);
}

function isActiveSaveSlot(slotId: string) {
  return hasActiveGameSession && slotId === metaState.current.slotId;
}

function createDefaultMeta(): GameMeta {
  const now = Date.now();
  return {
    slotId: "legacy",
    slotName: "서울 계획",
    mode: "career",
    difficulty: "normal",
    cityId: "seoul",
    unlockedCityIds: ["seoul"],
    ownedRegionIds: initialOwnedRegionIds("seoul"),
    createdAt: now,
    updatedAt: now,
    bankrupt: false,
    playTimeSeconds: 0,
    tutorialStep: 0,
    tutorialCompleted: false,
    tutorialProgress: createTutorialProgress(),
  };
}

function migrateGameSave(input: unknown): SaveState {
  return migrateSaveStateRecord<SaveState>(input, {
    defaultEconomy,
    completedTutorialStep: tutorialSteps.length - 1,
  });
}

function getSaveSlotService() {
  saveSlotServiceInstance ??= createSaveSlotService<SaveState>({
    databaseName: "draw-gyotong-saves",
    version: saveDatabaseVersion,
    storeName: "slots",
    keyPath: "meta.slotId",
    migrate: migrateGameSave,
  }, {
    storage: localStorage,
    key: fallbackSaveKey,
    maxEntries: 2,
  });
  return saveSlotServiceInstance;
}

async function readSaveSlot(slotId: string): Promise<SaveState | null> {
  return saveFacade.load(slotId);
}

async function listSaveSlots(): Promise<SaveSlotSummary[]> {
  return (await saveFacade.list())
    .filter((state) => state.meta)
    .map((state) => ({
      slotId: state.meta!.slotId,
      slotName: state.meta!.slotName,
      mode: state.meta!.mode,
      difficulty: state.meta!.difficulty,
      cityId: state.meta!.cityId,
      cash: state.economy?.cash ?? 0,
      unlockedCityIds: state.meta!.unlockedCityIds,
      updatedAt: state.meta!.updatedAt,
      createdAt: state.meta!.createdAt,
      networkTitle: state.meta!.networkTitle,
      playTimeSeconds: state.meta!.playTimeSeconds ?? 0,
      bankrupt: state.meta!.bankrupt,
      routeCount: state.routes?.length ?? 0,
      stationCount: state.stations?.length ?? 0,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

const titleMenu = new TitleMenuController<SaveState, GameMeta>({
  startScreen,
  slotList: byId("slotList"),
  continueButton: document.querySelector<HTMLButtonElement>("#continueButton"),
  continueSlotMeta: byId("continueSlotMeta"),
  loadSlotCount: byId("loadSlotCount"),
  modeSelect: document.querySelector<HTMLSelectElement>("#modeSelect"),
  difficultySelect: document.querySelector<HTMLSelectElement>("#difficultySelect"),
  citySelect: document.querySelector<HTMLSelectElement>("#citySelect"),
  cityPicker: byId("cityPicker"),
  cityNote: byId("cityNote"),
  slotNameInput: document.querySelector<HTMLInputElement>("#slotNameInput"),
  newGameButton: document.querySelector<HTMLButtonElement>("#newGameButton"),
  saveEditorDialog: byId("saveEditorDialog"),
  saveEditorForm: document.querySelector<HTMLFormElement>("#saveEditorForm"),
  closeSaveEditorButton: document.querySelector<HTMLButtonElement>("#closeSaveEditorButton"),
  cancelSaveEditorButton: document.querySelector<HTMLButtonElement>("#cancelSaveEditorButton"),
  submitSaveEditorButton: document.querySelector<HTMLButtonElement>("#submitSaveEditorButton"),
  saveEditorNameInput: document.querySelector<HTMLInputElement>("#saveEditorNameInput"),
  saveEditorModeSelect: document.querySelector<HTMLSelectElement>("#saveEditorModeSelect"),
  saveEditorDifficultySelect: document.querySelector<HTMLSelectElement>("#saveEditorDifficultySelect"),
  saveEditorNetworkTitleInput: document.querySelector<HTMLInputElement>("#saveEditorNetworkTitleInput"),
  saveEditorCityReadout: byId("saveEditorCityReadout"),
  saveEditorError: byId("saveEditorError"),
}, {
  getSlots: () => slotSummaries,
  cities: cityConfigs,
  difficulties: difficultyConfigs,
  getUnlockedCityIds,
  createNewGame: ({ mode, difficulty, cityId, slotName }) => {
    void createNewGame(mode, difficulty as Difficulty, cityId as CityId, slotName);
  },
  loadSlot: (slotId) => { void loadSlot(slotId); },
  openSettings,
  isActiveSlot: isActiveSaveSlot,
  getActiveSlotId: () => metaState.current.slotId,
  flushActiveSlot: flushStateSave,
  readSlot: async (slotId) => {
    const state = await readSaveSlot(slotId);
    return state?.meta ? { state, meta: state.meta } : null;
  },
  buildMeta: (meta, input, updatedAt): GameMeta => ({
    ...meta,
    slotName: input.slotName,
    mode: input.mode,
    difficulty: input.difficulty,
    networkTitle: input.networkTitle || undefined,
    unlockedCityIds: input.mode === "sandbox" ? (Object.keys(cityConfigs) as CityId[]) : meta.unlockedCityIds,
    updatedAt,
  }),
  updateSlot: async (state, meta) => { await saveFacade.update({ ...state, meta }); },
  applyActiveMeta: (nextMeta) => {
    metaState.replace({ ...metaState.current, ...nextMeta });
    renderAll();
  },
  refreshSlots: async () => { slotSummaries = await listSaveSlots(); },
  refreshViews: () => {
    titleMenu.render();
    renderInGameSlotList();
  },
  setStatus: (status) => setText(saveStatus, status),
  notifySaveEdited: () => {
    showToast("세이브 이름과 설정을 변경했습니다.");
    playFeedback("confirm");
  },
  removeSlot: (slotId) => saveFacade.remove(slotId),
  cancelActiveSession: () => {
    hasActiveGameSession = false;
    if (autoSaveTimer) window.clearInterval(autoSaveTimer);
    autoSaveTimer = 0;
    saveFacade.cancel();
  },
  discardActiveSession: () => {
    localRecoveryStore.clear();
    if (autoSaveTimer) window.clearInterval(autoSaveTimer);
    autoSaveTimer = 0;
    hasActiveGameSession = false;
    resetWorld();
    setWorkspaceMode("management");
    metaState.reset(createDefaultMeta());
    renderAll();
  },
  restoreActiveSession: () => {
    hasActiveGameSession = true;
    startAutoSave();
  },
  openDeleteConfirm: (title, detail, confirmLabel, action) => openDecisionDialog(title, detail, confirmLabel, action),
  showToast,
  playFeedback,
  showError,
  reportError: (error) => console.error(error),
  history: window.history,
  windowTarget: window,
  documentTarget: document,
});

function hasRouteGaps(route: RouteLine) {
  return (route.disabledSegments?.length ?? 0) > 0;
}

function getRoutePaths(route: RouteLine) {
  return getRoutePathCoordinates(route).map((path) => path.map(([lat, lng]) => L.latLng(lat, lng)));
}

function reconcileMapLines(selectedId?: string) {
  const lod = getLodMode(map.getZoom());
  const entities: LineRenderEntity[] = networkState.routes.map((route) => ({
    id: route.id,
    paths: getRoutePathCoordinates(route),
    color: route.color,
    selected: route.id === selectedId,
    underConstruction: !isRouteOperational(route.id),
    planning: route.visibility === "planning",
    paused: Boolean(route.operationPaused),
    lod,
  }));
  lineRenderer.reconcileEntities(entities);
}

function reconcileConstructionProjects() {
  constructionRenderer.reconcileEntities(buildConstructionRenderEntities(constructionState.projects));
}

/** 떨어진 역을 묶은 환승역이 화면에서 이 거리(px) 안으로 붙으면 환승 원 하나로 그린다. */
const mergedTransferSpreadPx = 14;

/** 역 기호는 줌 11부터 보이고, 13 미만에서는 작은 기호로 그린다(역명은 15부터). */
const stationMinZoom = 11;
const stationCompactBelowZoom = 13;

function reconcileMapStations(selectedId?: string) {
  mapLayers.setVisible("stations", map.getZoom() >= stationMinZoom);
  const compact = map.getZoom() < stationCompactBelowZoom;
  // 떨어진 역을 묶은 환승역: 화면에서 따로 보이면 각자의 일반역 기호 + 점선 환승 통로,
  // 줌을 줄여 겹쳐 보일 만큼 붙으면 역들 가운데에 환승 원 하나(역명도 하나)로 그린다.
  const connectionEntities: TransferConnectionEntity[] = [];
  const mergedEntities: StationRenderEntity[] = [];
  const mergedStationIds = new Set<string>();
  const spreadStationIds = new Set<string>();
  for (const transfer of networkState.transfers) {
    const transferStations = transfer.stationIds
      .map((id) => networkState.stations.find((station) => station.id === id))
      .filter(Boolean) as Station[];
    const transferInfo = transferStations[0] ? selectStationTransferInfo(transferStations[0].id) : null;
    if (transferStations.length < 2 || !transferInfo?.isTransfer) continue;
    const points = transferStations.map((station) => map.latLngToContainerPoint(station.position));
    const spread = Math.max(...points.flatMap((a) => points.map((b) => a.distanceTo(b))));
    if (spread > mergedTransferSpreadPx) {
      connectionEntities.push({
        id: `transfer:${transfer.id}`,
        positions: transferStations.map((station) => station.position),
        // 통로가 레이블보다 충분히 길 때만(역명과 같은 줌 15부터) 환승 시간을 붙인다.
        label: map.getZoom() >= 15 && spread >= 48 ? `환승 ${Math.max(1, Math.round(transfer.transferTimeMin))}분` : undefined,
      });
      transferStations.forEach((station) => spreadStationIds.add(station.id));
      continue;
    }
    transferStations.forEach((station) => mergedStationIds.add(station.id));
    // 대표 역: 노선이 가장 많이 지나는 역(같으면 목록의 앞 역)
    const representative = transferStations.reduce((best, station) => station.connectedRouteIds.length > best.connectedRouteIds.length ? station : best);
    const selected = transferStations.some((station) => station.id === selectedId || selectedTransferStationIds.includes(station.id));
    mergedEntities.push({
      id: `transfer-merged:${transfer.id}`,
      name: representative.name,
      position: [
        transferStations.reduce((sum, station) => sum + station.position[0], 0) / transferStations.length,
        transferStations.reduce((sum, station) => sum + station.position[1], 0) / transferStations.length,
      ],
      color: transferInfo.connectedLines[0]?.color ?? "#ffffff",
      selected,
      express: false,
      transfer: true,
      operational: transferStations.every((station) => isStationOperational(station.id)),
      showLabel: selected || map.getZoom() >= 15,
      radius: Math.max(8, spread / 2 + 4),
      compact,
    });
  }
  const stationEntities: StationRenderEntity[] = networkState.stations.filter((station) => !mergedStationIds.has(station.id)).map((station) => {
    const isSelected = station.id === selectedId || selectedTransferStationIds.includes(station.id);
    const expressConfig = operationsState.expressConfigs.find((config) => config.routeId === selectedOperationRouteId);
    const isExpressStop = Boolean(expressConfig?.enabled && expressConfig.stopStationIds.includes(station.id));
    const transferInfo = selectStationTransferInfo(station.id);
    // 따로 보이는 묶음 환승역의 각 역은 자기 노선의 일반역으로 그리고 환승은 점선 통로로 보인다.
    const isTransferStation = spreadStationIds.has(station.id) ? station.connectedRouteIds.length > 1 : Boolean(transferInfo?.isTransfer);
    const routeColor = (spreadStationIds.has(station.id) ? undefined : transferInfo?.connectedLines[0]?.color)
      ?? networkState.routes.find((route) => route.id === station.connectedRouteIds[0])?.color
      ?? "#ffffff";
    return {
      id: station.id,
      name: station.name,
      position: station.position,
      color: routeColor,
      selected: isSelected,
      express: isExpressStop,
      transfer: isTransferStation,
      operational: isStationOperational(station.id),
      showLabel: isSelected || map.getZoom() >= 15,
      compact,
    };
  });
  stationRenderer.reconcileEntities([...stationEntities, ...mergedEntities], connectionEntities);
}

function reconcileMapDepots(selectedId?: string) {
  depotRenderer.reconcileEntities(buildDepotRenderEntities(networkState.depots, {
    selectedId,
    selectedDepotId,
    isOperational: (depotId: string) => isDepotOperational(depotId, constructionState.projects),
    routes: networkState.routes,
    stations: networkState.stations,
    fleets: operationsState.fleets,
    projects: constructionState.projects,
  }));
}

// 열차 기호는 매 프레임 갱신되므로 경로 누적 거리와 정차역 투영은 노선·정차역·역 위치가 바뀔 때만 다시 만든다.
const trainPathGeometryCache = new TrainPathGeometryCache();

/** 열차 경로 캐시가 무효화될 때만 쓰는 역 위치 조회기. */
function findStationPosition(stationId: string) {
  return networkState.stations.find((station) => station.id === stationId)?.position;
}

/** 기호 회전을 계산할, 진행 방향으로 경로 비율 0.004 만큼 앞선 지점. */
function pointAhead(geometry: TrainPathGeometry, travelProgress: number, forward: boolean) {
  const [latitude, longitude] = pointAtProgress(geometry, travelProgress + (forward ? 0.004 : -0.004));
  return L.latLng(latitude, longitude);
}

/**
 * 지도가 쓰는 것과 같은 구면 거리. 35 m 경계의 부동소수 판정만 이 정확한 식으로 확정한다.
 */
function leafletDistanceMeters(from: [number, number], to: [number, number]) {
  return map.distance(L.latLng(from[0], from[1]), L.latLng(to[0], to[1]));
}

type VisibleServiceTrain = {
  service: OperatingService;
  ownerRoute: RouteLine;
  operation: ReturnType<typeof getOperatingServiceOperation>;
  displayedTrain: { fleet: TrainFleet; setNumber: number };
  geometry: TrainPathGeometry;
  index: number;
  progress: number;
  circular: boolean;
  forward: boolean;
  travelProgress: number;
  position: LatLng;
  nearStation: boolean;
  crowded: boolean;
  stationPair: StationPairPosition | null;
};

type ServiceStationProgressCacheEntry = {
  pathCoordinates: OperatingService["pathCoordinates"];
  stationsToken: unknown;
  stationIdsKey: string;
  entries: StationProgressEntry[];
};

const serviceStationProgressCache = new Map<string, ServiceStationProgressCacheEntry>();

/** 서비스 경로 위 역 진행률. 경로·역 목록·역 좌표가 그대로면 다시 투영하지 않는다. */
function getServiceStationProgress(service: OperatingService) {
  const stationIdsKey = service.stationIds.join("\u0000");
  const cached = serviceStationProgressCache.get(service.id);
  if (
    cached
    && cached.pathCoordinates === service.pathCoordinates
    && cached.stationsToken === networkState.stations
    && cached.stationIdsKey === stationIdsKey
  ) return cached.entries;
  const path = service.pathCoordinates.map(([latitude, longitude]) => L.latLng(latitude, longitude));
  const entries: StationProgressEntry[] = [];
  for (const stationId of service.stationIds) {
    const station = networkState.stations.find((candidate) => candidate.id === stationId);
    if (!station) continue;
    const projection = projectLatLngToDiagramPath(L.latLng(station.position[0], station.position[1]), path);
    if (projection.distance <= 650) entries.push({ stationId, progress: projection.progress });
  }
  entries.sort((left, right) => left.progress - right.progress || left.stationId.localeCompare(right.stationId));
  // 순환선은 마지막 역에서 첫 역으로 돌아가는 구간이 있어, 첫 역을 경로 끝(1)에도 한 번 둔다.
  if (entries.length > 0 && service.pathCoordinates.length > 2 && coordinatesEqual(service.pathCoordinates[0], service.pathCoordinates.at(-1)!)) {
    const first = entries[0];
    if (first.progress < 0.01 && entries.at(-1)?.progress !== 1) entries.push({ stationId: first.stationId, progress: 1 });
  }
  serviceStationProgressCache.set(service.id, {
    pathCoordinates: service.pathCoordinates,
    stationsToken: networkState.stations,
    stationIdsKey,
    entries,
  });
  return entries;
}

/** 지도와 노선도가 같은 열차 위치 계산을 쓰도록 한 번만 훑는다. */
function forEachVisibleServiceTrain(visit: (train: VisibleServiceTrain) => void, includeStationPair = false) {
  const maxVisiblePerService = settings.performanceMode === "battery" ? 8 : 18;
  for (const service of operationsState.services) {
    const ownerRoute = networkState.routes.find((route) => route.id === service.ownerRouteId);
    const serviceRoutes = service.routeIds
      .map((id) => networkState.routes.find((route) => route.id === id))
      .filter((route): route is RouteLine => Boolean(route));
    if (!ownerRoute || serviceRoutes.length !== service.routeIds.length) continue;
    if (serviceRoutes.some((route) => !isRouteOperational(route.id) || hasRouteGaps(route) || route.operationPaused || route.visibility === "planning")) continue;

    const operation = getOperatingServiceOperation(service);
    const displayedFleetSets = operationsState.fleets
      .filter((fleet) => fleet.serviceId === service.id)
      .flatMap((fleet) => Array.from({ length: fleet.sets }, (_, setIndex) => ({ fleet, setNumber: setIndex + 1 })));
    const totalSets = displayedFleetSets.length;
    if (!operation.enabled || totalSets === 0 || service.pathCoordinates.length < 2) continue;

    const displaySets = Math.min(totalSets, maxVisiblePerService);
    const geometry = trainPathGeometryCache.get({
      serviceId: service.id,
      coordinates: service.pathCoordinates,
      stopStationIds: operation.stopStationIds,
      stationsToken: networkState.stations,
      resolveStationPosition: findStationPosition,
    });
    const stationProgress = includeStationPair ? getServiceStationProgress(service) : null;
    for (let index = 0; index < displaySets; index += 1) {
      const displayedTrain = displayedFleetSets[index];
      if (!displayedTrain) continue;
      const progressBase = (simulationRuntimeState.clockMinutes % Math.max(operation.roundTripMin, 12)) / Math.max(operation.roundTripMin, 12);
      const progress = (progressBase + index / displaySets) % 1;
      const circular = service.pathCoordinates.length > 2 && coordinatesEqual(service.pathCoordinates[0], service.pathCoordinates.at(-1)!);
      const loopPosition = circular ? circularTrainProgress(progressBase, index, displaySets) : null;
      const forward = loopPosition?.forward ?? progress <= 0.5;
      const travelProgress = loopPosition?.progress ?? (progress <= 0.5 ? progress * 2 : (1 - progress) * 2);
      const [latitude, longitude] = pointAtProgress(geometry, travelProgress);
      const nearStation = stationNearProgress(geometry, travelProgress, leafletDistanceMeters);
      let stationPair = stationProgress ? stationPairAtProgress(stationProgress, travelProgress) : null;
      if (nearStation && stationProgress && stationProgress.length > 0) {
        // 지도에서 역에 정차한 열차는 다이어그램에서도 그 역 위에 정확히 선다.
        const nearest = stationProgress.reduce((best, entry) => (
          Math.abs(entry.progress - travelProgress) < Math.abs(best.progress - travelProgress) ? entry : best
        ));
        stationPair = { fromStationId: nearest.stationId, toStationId: nearest.stationId, fraction: 0 };
      }
      visit({
        service,
        ownerRoute,
        operation,
        displayedTrain,
        geometry,
        index,
        progress,
        circular,
        forward,
        travelProgress,
        position: L.latLng(latitude, longitude),
        nearStation,
        crowded: isRouteCrowdedCached(ownerRoute.id),
        stationPair,
      });
    }
  }
}

function reconcileMapTrains() {
  mapLayers.setVisible("trains", map.getZoom() >= 14);
  if (performance.now() < trainInteractionLockedUntil) return;

  const trainEntities: TrainRenderEntity[] = [];
  forEachVisibleServiceTrain((train) => {
    const { service, ownerRoute, operation, displayedTrain, progress, circular, forward, travelProgress, position, nearStation } = train;
    const key = `${service.id}:${displayedTrain.fleet.id}:${displayedTrain.setNumber}`;
    const state = !circular && (progress < 0.02 || Math.abs(progress - 0.5) < 0.02) ? "turning" : nearStation ? "stopped" : "running";
    trainHitTargets.set(key, {
      key,
      routeId: ownerRoute.id,
      fleetId: displayedTrain.fleet.id,
      setNumber: displayedTrain.setNumber,
      label: `${service.name} ${displayedTrain.setNumber}편성`,
      position: [position.lat, position.lng],
      serviceId: service.id,
      state,
      forward,
      travelProgress,
      path: service.pathCoordinates,
      stopStationIds: operation.stopStationIds,
    });
    trainEntities.push({
      id: key,
      position: [position.lat, position.lng],
      color: ownerRoute.color,
      serviceKind: "local",
      label: `${service.name} ${displayedTrain.setNumber}편성 열차`,
      title: `${service.name} · ${displayedTrain.fleet.cars}량 ${displayedTrain.setNumber}편성`,
      state,
      ...trainSymbolFields(ownerRoute, position, pointAhead(train.geometry, travelProgress, forward), displayedTrain.fleet.cars),
    });
  });
  const visibleKeys = new Set(trainEntities.map((entity) => entity.id));
  trainRenderer.reconcileEntities(trainEntities, { cull: !trainViewportZooming });
  for (const key of trainHitTargets.keys()) {
    if (!visibleKeys.has(key)) trainHitTargets.delete(key);
  }
  refreshTrainInfoIfOpen();
}

/** 노선도 운행 보기에 넘길 열차 위치. 지도와 같은 진행률을 역-역 구간 위치로 바꿔 넘긴다. */
function collectDiagramTrains() {
  const trains: Array<{
    routeId: string;
    routeIds: readonly string[];
    fromStationId: string;
    toStationId: string;
    fraction: number;
    forward: boolean;
    crowded: boolean;
  }> = [];
  forEachVisibleServiceTrain((train) => {
    if (!train.stationPair) return;
    trains.push({
      routeId: train.ownerRoute.id,
      routeIds: train.service.routeIds,
      fromStationId: train.stationPair.fromStationId,
      toStationId: train.stationPair.toStationId,
      fraction: train.stationPair.fraction,
      forward: train.forward,
      crowded: train.crowded,
    });
  }, true);
  return trains;
}

// 지도를 끌거나 확대하면 화면에 새로 들어온 열차를 같은 프레임에 맞춘다.
// 열차가 화면 밖에서 움직인 뒤 지도를 되돌렸을 때 옛 자리 마커가 남지 않게 한다.
let trainViewportZooming = false;
let trainViewportSyncHandle: number | null = null;
function scheduleTrainViewportSync() {
  if (trainViewportSyncHandle !== null) return;
  trainViewportSyncHandle = window.requestAnimationFrame(() => {
    trainViewportSyncHandle = null;
    reconcileMapTrains();
  });
}
// 확대 애니메이션은 마커를 저장된 좌표로 다시 그린다: 시작할 때 화면 밖 열차까지 위치를 맞춰 둔다.
map.on("zoomstart", () => {
  trainViewportZooming = true;
  reconcileMapTrains();
});
map.on("zoomend", () => {
  trainViewportZooming = false;
  reconcileMapTrains();
});
map.on("move", scheduleTrainViewportSync);

// 열차 기호는 매 프레임 갱신되므로 노선 혼잡 여부는 0.5초 동안 재사용한다.
const routeCrowdingCache = new Map<string, { at: number; crowded: boolean }>();
function isRouteCrowdedCached(routeId: string) {
  const now = performance.now();
  const cached = routeCrowdingCache.get(routeId);
  if (cached && now - cached.at < 500) return cached.crowded;
  const crowded = calculateRouteOperation(routeId).crowding >= 1;
  routeCrowdingCache.set(routeId, { at: now, crowded });
  return crowded;
}

/** 지도 열차 기호에 넣는 값: 설정한 모양, 화면 기준 진행 방향, 편성 량수, 노선 혼잡, 노선 표기 */
function trainSymbolFields(route: RouteLine, position: LatLng, ahead: LatLng, cars: number) {
  const from = map.latLngToContainerPoint(position);
  const to = map.latLngToContainerPoint(ahead);
  return {
    style: settings.trainStyle,
    headingDeg: from.distanceTo(to) > 0.01 ? (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI : 0,
    cars,
    crowded: isRouteCrowdedCached(route.id),
    lineLabel: lineMarkLabel(route.name),
  };
}

function getTrainServicePaths(route: RouteLine) {
  const trunk = route.coordinates.map(([lat, lng]) => L.latLng(lat, lng));
  const paths: LatLng[][] = [trunk];
  for (const branch of route.branches ?? []) {
    const junction = route.nodes?.find((node) => node.id === branch.junctionNodeId);
    const segment = route.segments?.find((item) => branch.segmentIds.includes(item.id) && item.enabled);
    if (!junction || !segment) continue;
    const junctionLatLng = L.latLng(junction.position[0], junction.position[1]);
    const nearestIndex = findNearestCoordinateIndex(route.coordinates, junctionLatLng);
    const prefix = trunk.slice(0, nearestIndex + 1);
    const branchPoints = segment.coordinates.map(([lat, lng]) => L.latLng(lat, lng));
    paths.push([...prefix, junctionLatLng, ...branchPoints.slice(1)]);
  }
  return paths.filter((path) => path.length > 1);
}

function serviceStationsAlongPath(points: LatLng[], routeIds: string[]) {
  return networkState.stations
    .filter((station) => station.connectedRouteIds.some((routeId) => routeIds.includes(routeId)))
    .map((station) => ({ station, projection: projectLatLngToDiagramPath(L.latLng(...station.position), points) }))
    .filter((entry) => entry.projection.distance <= 650)
    .sort((a, b) => a.projection.progress - b.projection.progress)
    .map((entry) => entry.station.id)
    .filter((id, index, source) => source.indexOf(id) === index);
}

function orientPathToStation(points: LatLng[], station: Station, stationAtEnd: boolean) {
  const stationPoint = L.latLng(...station.position);
  const firstDistance = map.distance(points[0], stationPoint);
  const lastDistance = map.distance(points[points.length - 1], stationPoint);
  const currentlyAtEnd = lastDistance <= firstDistance;
  return currentlyAtEnd === stationAtEnd ? [...points] : [...points].reverse();
}

function trimPathToConnectionStation(points: LatLng[], station: Station, stationAtEnd: boolean) {
  const stationPoint = L.latLng(...station.position);
  const nearestIndex = points.reduce(
    (best, point, index) => map.distance(point, stationPoint) < best.distance ? { index, distance: map.distance(point, stationPoint) } : best,
    { index: 0, distance: Number.POSITIVE_INFINITY },
  ).index;
  const left = [...points.slice(0, nearestIndex), stationPoint];
  const right = [stationPoint, ...points.slice(nearestIndex + 1)];
  const selected = polylineLengthMeters(left.map((point) => [point.lat, point.lng] as [number, number])) >=
    polylineLengthMeters(right.map((point) => [point.lat, point.lng] as [number, number]))
    ? left
    : right;
  return orientPathToStation(selected, station, stationAtEnd);
}

function getOperatingServicePathOptions(ownerRouteId: string): OperatingServicePathOption[] {
  const route = networkState.routes.find((item) => item.id === ownerRouteId);
  if (!route) return [];
  const options: OperatingServicePathOption[] = getTrainServicePaths(route).map((points, index) => {
    const branch = index > 0 ? route.branches?.[index - 1] : undefined;
    return {
      id: `${route.id}:${branch?.id ?? "trunk"}`,
      label: branch ? `${branch.name || `분기 ${index}`} 방향` : "본선 전체",
      routeIds: [route.id],
      branchIds: branch ? [branch.id] : [],
      points,
      stationIds: serviceStationsAlongPath(points, [route.id]),
    };
  });

  const physicalConnections = constructionState.plans
    .flatMap((plan) => plan.connections ?? [])
    .filter((connection) =>
      connection.status === "completed" && connection.appliedAt && connection.connectionType === "physical-track" &&
      (connection.sourceLineId === ownerRouteId || connection.targetLineId === ownerRouteId),
    );
  for (const connection of physicalConnections) {
    const ownerIsSource = connection.sourceLineId === ownerRouteId;
    const otherRouteId = ownerIsSource ? connection.targetLineId : connection.sourceLineId;
    const ownerStationId = ownerIsSource ? connection.sourceStationId : connection.targetStationId;
    const otherStationId = ownerIsSource ? connection.targetStationId : connection.sourceStationId;
    const otherRoute = networkState.routes.find((item) => item.id === otherRouteId);
    const ownerStation = networkState.stations.find((item) => item.id === ownerStationId);
    const otherStation = networkState.stations.find((item) => item.id === otherStationId);
    if (!otherRoute || !ownerStation || !otherStation) continue;
    const ownerBasePath = getTrainServicePaths(route)[0];
    const otherBasePath = getTrainServicePaths(otherRoute)[0];
    if (!ownerBasePath || !otherBasePath) continue;
    const ownerPath = trimPathToConnectionStation(ownerBasePath, ownerStation, true);
    const otherPath = trimPathToConnectionStation(otherBasePath, otherStation, false);
    let bridge = (connection.coordinates ?? []).map((point) => L.latLng(point.lat, point.lng));
    if (bridge.length < 2) bridge = [L.latLng(...ownerStation.position), L.latLng(...otherStation.position)];
    bridge = orientPathToStation(bridge, ownerStation, false);
    const points = [...ownerPath, ...bridge.slice(1), ...otherPath.slice(1)];
    const routeIds = [route.id, otherRoute.id];
    options.push({
      id: `${route.id}:direct:${connection.id}`,
      label: `${route.name} → ${otherRoute.name} 직통`,
      routeIds,
      branchIds: [],
      points,
      stationIds: serviceStationsAlongPath(points, routeIds),
    });
  }
  return options.filter((option) => option.stationIds.length >= 2);
}

function servicePathLengthKm(service: OperatingService) {
  return cachedPolylineLengthMeters(service.pathCoordinates) / 1000;
}

function getOperatingServiceOperation(service: OperatingService, fleetSource = operationsState.fleets) {
  return calculateOperatingServiceOperation({
    serviceId: service.id,
    routeLengthKm: servicePathLengthKm(service),
    stopStationIds: service.stopStationIds,
    fleets: fleetSource.filter((fleet) => fleet.serviceId === service.id).map((fleet) => ({
      sets: fleet.sets,
      capacityPerSet: getFleetCapacityPerSet(fleet),
      speedKph: trainCatalog[fleet.trainType].speedKmh,
    })),
  });
}

function toggleExpressStopAt(point: L.Point) {
  const routeId = selectedOperationRouteId || networkState.routes[0]?.id;
  const config = operationsState.expressConfigs.find((item) => item.routeId === routeId && item.enabled);
  if (!config) {
    setText(facilityReadout, "급행을 먼저 켜세요");
    return;
  }
  const station = findNearestStation(point, 26);
  if (!station || !station.connectedRouteIds.includes(routeId)) {
    setText(facilityReadout, "해당 노선 역을 선택");
    return;
  }
  const routeStationIds = networkState.stations
    .filter((item) => item.connectedRouteIds.includes(routeId))
    .map((item) => item.id);
  const routeStationIndex = routeStationIds.indexOf(station.id);
  if (config.stopStationIds.includes(station.id) && (routeStationIndex === 0 || routeStationIndex === routeStationIds.length - 1)) {
    setText(facilityReadout, "급행은 양 끝 종착역에 정차해야 합니다.");
    showToast("급행은 양 끝 종착역에 정차해야 합니다.");
    return;
  }
  pushHistory();
  const hasStop = config.stopStationIds.includes(station.id);
  operationsState.expressConfigs = operationsState.expressConfigs.map((item) =>
    item.routeId === routeId
      ? { ...item, stopStationIds: hasStop ? item.stopStationIds.filter((id) => id !== station.id) : [...item.stopStationIds, station.id] }
      : item,
  );
  redoStack = [];
  requestStateSave();
  requestUpdate("express-stops", station.id);
}

/**
 * 배정 차량, 역별 수요, 급행 설정으로부터 한 노선의 배차·혼잡·비용을 계산한다.
 * 반환값은 표시용 캐시가 아니라 현재 상태에서 언제든 다시 만들 수 있는 파생 데이터다.
 */
function calculateLegacyRouteOperation(routeId: string, fleetSource = operationsState.fleets): RouteOperation {
  const route = networkState.routes.find((item) => item.id === routeId);
  const routeStations = networkState.stations.filter((station) => station.connectedRouteIds.includes(routeId));
  const routeFleets = getFleetsServingRoute(routeId, fleetSource);
  const dailyDemand = routeStations.reduce((sum, station) => sum + station.demand, 0);
  if (route && !isRouteOperational(route.id)) {
    const fleetMaintenance = routeFleets.reduce((sum, fleet) => sum + getFleetMaintenanceCost(fleet), 0);
    return { routeId, headwayMin: 0, crowding: 0, waitMin: 0, dailyDemand: 0, hourlyCapacity: 0, operatingCost: fleetMaintenance };
  }
  if (route && (hasRouteGaps(route) || route.operationPaused || route.visibility === "planning")) {
    const fleetMaintenance = routeFleets.reduce((sum, fleet) => sum + getFleetMaintenanceCost(fleet), 0);
    return { routeId, headwayMin: 0, crowding: 2.4, waitMin: 30, dailyDemand, hourlyCapacity: 0, operatingCost: fleetMaintenance };
  }
  const customOperations = getCustomServiceOperations(routeId, fleetSource).map(({ operation }) => operation);
  const hourlyCapacity = customOperations.reduce((sum, operation) => sum + operation.hourlyCapacity, 0);
  const frequencyPerHour = customOperations.reduce((sum, operation) => sum + (operation.enabled && operation.headwayMin > 0 ? 60 / operation.headwayMin : 0), 0);
  const headwayMin = frequencyPerHour > 0 ? Math.round((60 / frequencyPerHour) * 10) / 10 : 0;
  // 분기마다 모든 열차가 완전히 분리된다고 보던 기존 방식은 혼잡을 지나치게 키웠다.
  // 본선 공용 운행을 고려해 추가 분기 하나당 배차 손실을 55%만 반영한다.
  // 일 수요의 10.5%가 첨두 한 시간에 발생하고 그중 58%가 혼잡 방향에 몰린다고 본다.
  const hourlyDemand = dailyDemand * peakDirectionalDemandShare;
  const crowding = hourlyCapacity > 0 ? Math.round((hourlyDemand / hourlyCapacity) * 100) / 100 : 0;
  const waitMin = routeWaitMin(headwayMin, crowding);
  const fleetMaintenance = routeFleets.reduce((sum, fleet) => sum + getFleetMaintenanceCost(fleet), 0);
  const operatingCost = fleetMaintenance;
  return { routeId, headwayMin, crowding, waitMin, dailyDemand, hourlyCapacity, operatingCost };
}

function getRoutingServiceCapacities(routeId?: string, fleetSource = operationsState.fleets): ServiceCapacity[] {
  return operationsState.services.flatMap((service) => {
    if (routeId && !service.routeIds.includes(routeId)) return [];
    const ownerRoute = networkState.routes.find((route) => route.id === service.ownerRouteId);
    if (!ownerRoute || service.routeIds.some((id) => {
      const route = networkState.routes.find((item) => item.id === id);
      return !route || !isRouteOperational(id) || route.operationPaused || route.visibility === "planning";
    })) return [];
    const operation = getOperatingServiceOperation(service, fleetSource);
    return operation.enabled && operation.hourlyCapacity > 0 ? [{
      serviceId: service.id,
      routeId: service.ownerRouteId,
      serviceKind: "local" as const,
      hourlyCapacity: operation.hourlyCapacity,
      headwayMin: operation.headwayMin,
    }] : [];
  });
}

function calculateRouteOperation(routeId: string): RouteOperation {
  const base = calculateLegacyRouteOperation(routeId);
  const route = networkState.routes.find((item) => item.id === routeId);
  if (!route || !isRouteOperational(routeId)) return { ...base, dailyDemand: 0, crowding: 0 };
  const dailyDemand = demandState.passengerGroups
    .filter((group) => group.journey?.routeIds.includes(routeId) ?? group.routeIds.includes(routeId))
    .reduce((sum, group) => sum + group.activeDemand, 0);
  const summary = congestionRuntimeState.routeCongestionSummaries.find((item) => item.routeId === routeId);
  const hourlyCapacity = getRoutingServiceCapacities(routeId).reduce((sum, capacity) => sum + capacity.hourlyCapacity, 0);
  const crowding = summary?.representativeCrowding ?? 0;
  const waitMin = routeWaitMin(base.headwayMin, crowding);
  return { ...base, dailyDemand, hourlyCapacity, crowding, waitMin };
}

function normalizeAnalysisState(state?: OperationAnalysisState): OperationAnalysisState {
  return {
    ...defaultAnalysisState,
    ...(state ?? {}),
    dayIndex: Math.max(0, Math.round(state?.dayIndex ?? 0)),
    demandHistory: Array.isArray(state?.demandHistory) ? state.demandHistory.slice(-30) : [],
    suggestions: Array.isArray(state?.suggestions) ? state.suggestions : [],
    decisions: state?.decisions && typeof state.decisions === "object" ? state.decisions : {},
  };
}

function buildAnalysisFingerprint() {
  return JSON.stringify({
    fare: financeState.economy.fare,
    satisfaction: financeState.economy.satisfaction,
    routes: networkState.routes.map((route) => [route.id, route.lengthKm, route.operationPaused, route.visibility]),
    stations: networkState.stations.map((station) => [station.id, station.demand, station.connectedRouteIds]),
    services: operationsState.services.map((service) => [service.id, service.ownerRouteId, service.routeIds, service.pathOptionId, service.stopStationIds]),
    fleets: operationsState.fleets.map((fleet) => [fleet.id, fleet.routeId, fleet.serviceId, fleet.sets, fleet.cars, fleet.trainType]),
    depots: networkState.depots.map((depot) => [depot.id, depot.capacity, depot.connectedRouteIds]),
    transfers: networkState.transfers.map((transfer) => [transfer.id, transfer.resistance]),
    plans: constructionState.plans.map((plan) => [plan.id, plan.status, plan.remainingCost, plan.expectedDemand]),
    day: analysisStateOwner.current.dayIndex,
  });
}

/**
 * 운영 지표를 점검해 수송력·재정·환승 관련 개선 제안을 갱신한다.
 * fingerprint가 같으면 중복 계산/알림을 피하고, force일 때만 같은 상태도 재평가한다.
 */
function refreshOperationSuggestions(force = false) {
  const fingerprint = buildAnalysisFingerprint();
  if (!force && fingerprint === analysisStateOwner.current.lastFingerprint) return;
  const day = analysisStateOwner.current.dayIndex;
  const existing = new Map(analysisStateOwner.current.suggestions.map((suggestion) => [suggestion.id, suggestion]));
  const proposals: OperationSuggestion[] = [];
  const add = (
    code: string,
    severity: AnalysisSeverity,
    category: OperationSuggestion["category"],
    targetType: OperationSuggestion["targetType"],
    targetId: string,
    targetLabel: string,
    title: string,
    cause: string,
    recommendation: string,
    expectedEffect: string,
    estimatedCost: number,
    actionKind: SuggestionActionKind,
    actionLabel: string,
    actionValue?: number,
  ) => {
    const id = `ops:${code}:${targetType}:${targetId}`;
    const previous = existing.get(id);
    const decision = analysisStateOwner.current.decisions[id];
    let status: SuggestionStatus = previous?.status ?? "active";
    let remindAtDay = previous?.remindAtDay;
    if (decision?.status === "hidden") status = "hidden";
    if (decision?.status === "later") {
      if ((decision.untilDay ?? 0) > day) {
        status = "later";
        remindAtDay = decision.untilDay;
      } else {
        status = "active";
        delete analysisStateOwner.current.decisions[id];
      }
    }
    proposals.push({
      id,
      code,
      severity,
      category,
      targetType,
      targetId,
      targetLabel,
      title,
      cause,
      recommendation,
      expectedEffect,
      estimatedCost: Math.max(0, Math.round(estimatedCost)),
      actionKind,
      actionLabel,
      actionValue,
      generatedDay: previous?.generatedDay ?? day,
      lastSeenDay: day,
      status,
      remindAtDay,
      estimated: true,
    });
  };

  const totalRouteDemand = networkState.routes.reduce((sum, route) => sum + calculateRouteOperation(route.id).dailyDemand, 0);
  for (const route of networkState.routes.filter((item) => item.visibility !== "planning" && !item.operationPaused && isRouteOperational(item.id))) {
    const operation = calculateRouteOperation(route.id);
    const routeFleets = getFleetsServingRoute(route.id);
    const sets = routeFleets.reduce((sum, fleet) => sum + fleet.sets, 0);
    const connectedCapacity = networkState.depots
      .filter((depot) => depot.connectedRouteIds.includes(route.id))
      .reduce((sum, depot) => sum + depot.capacity, 0);
    const commonFleet = routeFleets[0];
    const trainType = routeTrainType(route);
    const cars = commonFleet?.cars ?? defaultCars(trainType);
    const costPerSet = trainCatalog[trainType].pricePerCar * cars;

    if (operation.dailyDemand > 0 && sets === 0) {
      const recommendedSets = initialRecommendedSets(route.lengthKm);
      add(
        "train-shortage",
        "critical",
        "capacity",
        "route",
        route.id,
        route.name,
        `${route.name}에 운행 열차가 없습니다`,
        `일 수요 ${operation.dailyDemand.toLocaleString("ko-KR")}명을 처리할 편성이 배정되지 않았습니다.`,
        `${recommendedSets}편성을 구매해 기본 운행을 시작하세요.`,
        `운행 개시 후 배차와 혼잡도가 계산됩니다.`,
        costPerSet * recommendedSets,
        connectedCapacity > 0 ? "buy-trains" : "build-depot",
        connectedCapacity > 0 ? "구매 화면 열기" : "차량기지 건설",
        recommendedSets,
      );
    } else if (sets > 0 && operation.crowding >= highCrowdingLevel) {
      const additionalSets = additionalSetsForCrowding(sets, operation.crowding);
      const projectedCrowding = Math.max(0.2, operation.crowding * (sets / (sets + additionalSets)));
      add(
        "high-crowding",
        operation.crowding >= 1.35 ? "critical" : "warning",
        "capacity",
        "route",
        route.id,
        route.name,
        `${route.name} 혼잡도 ${Math.round(operation.crowding * 100)}%`,
        `현재 ${sets}편성으로 시간당 ${operation.hourlyCapacity.toLocaleString("ko-KR")}명을 수송하고 있습니다.`,
        `열차 ${additionalSets}편성을 추가하는 방안을 검토하세요.`,
        `혼잡도 약 ${Math.round(projectedCrowding * 100)}%로 감소할 것으로 추정됩니다.`,
        costPerSet * additionalSets,
        connectedCapacity >= sets + additionalSets ? "buy-trains" : "build-depot",
        connectedCapacity >= sets + additionalSets ? "구매 화면 열기" : "기지 용량 확인",
        additionalSets,
      );
    } else if (sets > 0 && operation.waitMin >= longWaitMin) {
      const additionalSets = additionalSetsForWait(sets, operation.waitMin);
      add(
        "long-wait",
        operation.waitMin >= 12 ? "critical" : "warning",
        "service",
        "route",
        route.id,
        route.name,
        `${route.name} 평균 대기시간 ${operation.waitMin.toFixed(1)}분`,
        `노선 길이와 현재 ${sets}편성의 운행 주기로 배차간격이 ${operation.headwayMin.toFixed(1)}분입니다.`,
        `열차 ${additionalSets}편성을 추가해 배차간격을 줄이세요.`,
        `평균 대기시간이 약 ${Math.max(2, operation.waitMin * (sets / (sets + additionalSets))).toFixed(1)}분으로 줄어들 것으로 추정됩니다.`,
        costPerSet * additionalSets,
        connectedCapacity >= sets + additionalSets ? "buy-trains" : "build-depot",
        connectedCapacity >= sets + additionalSets ? "구매 화면 열기" : "기지 용량 확인",
        additionalSets,
      );
    } else if (sets >= 3 && operation.crowding <= 0.28 && operation.headwayMin > 0 && operation.headwayMin < 5) {
      add(
        "over-service",
        "info",
        "finance",
        "route",
        route.id,
        route.name,
        `${route.name} 배차가 수요보다 많습니다`,
        `혼잡도 ${Math.round(operation.crowding * 100)}%, 평균 대기 ${operation.waitMin.toFixed(1)}분으로 공급 여유가 큽니다.`,
        `편성 재배치 또는 운행 계획 조정을 검토하세요.`,
        `유지비를 줄이면서도 목표 대기시간을 유지할 가능성이 있습니다.`,
        0,
        "focus-route",
        "노선 운영 보기",
      );
    } else if (sets > 0 && operation.dailyDemand < Math.max(3500, route.lengthKm * 420) && operation.crowding < 0.22) {
      add(
        "low-utilization",
        "info",
        "passenger",
        "route",
        route.id,
        route.name,
        `${route.name} 이용률이 낮습니다`,
        `일 수요 ${operation.dailyDemand.toLocaleString("ko-KR")}명, 혼잡도 ${Math.round(operation.crowding * 100)}%입니다.`,
        `역 접근성과 요금, 인접 노선 환승을 함께 점검하세요.`,
        `수요가 늘지 않으면 배차 조정으로 적자를 줄일 수 있습니다.`,
        0,
        "focus-route",
        "노선 운영 보기",
      );
    }

    if (connectedCapacity < sets || (sets > 0 && connectedCapacity - sets <= 1 && operation.crowding >= 0.95)) {
      const shortage = Math.max(1, sets + 2 - connectedCapacity);
      add(
        "depot-capacity",
        connectedCapacity < sets ? "critical" : "warning",
        "capacity",
        "route",
        route.id,
        route.name,
        `${route.name} 차량기지 용량이 부족합니다`,
        `연결 기지는 ${connectedCapacity}편성을 수용하며 현재 ${sets}편성이 배정되어 있습니다.`,
        `최소 ${shortage}편성 규모의 기지 용량을 추가하세요.`,
        `증편 여유와 운영 안정성이 높아질 것으로 추정됩니다.`,
        shortage * 900,
        "build-depot",
        "차량기지 건설",
        shortage,
      );
    }

    const estimatedRevenue = Math.round(estimateAnnualRevenue(operation.dailyDemand) / 365);
    if (sets > 0 && operation.operatingCost > estimatedRevenue * 1.12) {
      add(
        "route-deficit",
        operation.operatingCost > estimatedRevenue * 1.6 ? "warning" : "info",
        "finance",
        "route",
        route.id,
        route.name,
        `${route.name}의 추정 운영수지가 적자입니다`,
        `추정 일 수입 ${formatCost(estimatedRevenue)} 대비 운영비가 ${formatCost(operation.operatingCost)}입니다.`,
        `배차, 요금, 이용률을 함께 검토하세요.`,
        `현재 조건에서는 일 ${formatCost(operation.operatingCost - estimatedRevenue)} 절감이 손익분기점입니다.`,
        0,
        "focus-route",
        "노선 운영 보기",
      );
    }

    const routeStationCount = networkState.stations.filter((station) => station.connectedRouteIds.includes(route.id)).length;
    const express = operationsState.expressConfigs.find((config) => config.routeId === route.id && config.enabled);
    if (!express && routeStationCount >= 8 && route.lengthKm >= 10 && operation.dailyDemand >= Math.max(18000, totalRouteDemand * 0.2)) {
      add(
        "express-opportunity",
        "info",
        "service",
        "route",
        route.id,
        route.name,
        `${route.name}에 급행 도입 여지가 있습니다`,
        `${routeStationCount}개 역, ${route.lengthKm.toFixed(1)}km 구간에 일 수요 ${operation.dailyDemand.toLocaleString("ko-KR")}명이 있습니다.`,
        `주요 수요역 중심의 급행 정차 패턴을 검토하세요.`,
        `장거리 승객의 통행시간 감소가 예상되지만 운영비는 증가합니다.`,
        getExpressConfig(route.id).unlocked ? 0 : getExpressConfig(route.id).unlockCost,
        "review-express",
        "급행 설정 열기",
      );
    }
  }

  if (financeState.economy.fare >= (financeState.economy.autoFare ? 2300 : 1900)) {
    const farePenalty = Math.round((financeState.economy.fare - 1450) / 55);
    add(
      "high-fare",
      financeState.economy.fare >= 2500 ? "warning" : "info",
      "passenger",
      "network",
      "network",
      "전체 네트워크",
      `현재 요금이 ${financeState.economy.fare.toLocaleString("ko-KR")}원입니다`,
      `기준 요금 대비 만족도 계산에서 약 ${farePenalty}점의 부담이 반영됩니다.`,
      financeState.economy.autoFare ? `운영비와 혼잡 원인을 낮춘 뒤 자동 요금 추정치를 다시 확인하세요.` : `자동 요금 또는 단계적 인하 효과를 비교하세요.`,
      `요금을 1,450원으로 조정하면 만족도가 최대 ${farePenalty}점 개선될 수 있습니다.`,
      0,
      "review-fare",
      "요금 설정 열기",
    );
  }

  const oldSnapshot = [...analysisStateOwner.current.demandHistory].reverse().find((snapshot) => snapshot.day <= day - 7);
  if (oldSnapshot && oldSnapshot.satisfaction - financeState.economy.satisfaction >= 8) {
    add(
      "satisfaction-drop",
      oldSnapshot.satisfaction - financeState.economy.satisfaction >= 15 ? "critical" : "warning",
      "passenger",
      "network",
      "network",
      "전체 네트워크",
      `시민 만족도가 ${oldSnapshot.satisfaction - financeState.economy.satisfaction}점 하락했습니다`,
      `최근 기준 ${oldSnapshot.satisfaction}점에서 현재 ${financeState.economy.satisfaction}점으로 낮아졌습니다.`,
      `혼잡, 대기시간, 요금 관련 우선 제안을 먼저 확인하세요.`,
      `원인 지표를 개선하면 수요 회복 가능성이 있습니다.`,
      0,
      "review-fare",
      "운영 지표 보기",
    );
  }

  for (const transfer of networkState.transfers.filter((item) => item.resistance >= 72).sort((a, b) => b.resistance - a.resistance).slice(0, 4)) {
    const transferStations = transfer.stationIds.map((id) => networkState.stations.find((station) => station.id === id)).filter(Boolean) as Station[];
    const label = resolveTransferStationName(transferStations.map((station) => station.name)) || "환승 연결";
    add(
      "transfer-resistance",
      transfer.resistance >= 110 ? "warning" : "info",
      "network",
      "transfer",
      transfer.id,
      label,
      `${label} 환승 저항이 높습니다`,
      `환승거리 ${Math.round(transfer.distanceM)}m, 예상 소요 ${transfer.transferTimeMin.toFixed(1)}분, 저항 지수 ${transfer.resistance}입니다.`,
      `환승 연결 위치와 동선을 다시 지정하세요.`,
      `환승 저항 감소 시 해당 경로의 활성 수요가 증가할 수 있습니다.`,
      1200,
      "review-transfer",
      "환승 도구 열기",
    );
  }

  const stationOperationMetrics = networkState.stations
    .map((station) => {
      const operations = station.connectedRouteIds.map((routeId) => calculateRouteOperation(routeId)).filter((operation) => operation.hourlyCapacity > 0);
      return {
        station,
        crowding: operations.length > 0 ? operations.reduce((sum, operation) => sum + operation.crowding, 0) / operations.length : 0,
        waitMin: operations.length > 0 ? operations.reduce((sum, operation) => sum + operation.waitMin, 0) / operations.length : 0,
      };
    });
  for (const metric of stationOperationMetrics.filter((item) => item.crowding >= 1.25 && item.station.demand >= 9000).sort((a, b) => b.station.demand - a.station.demand).slice(0, 2)) {
    add(
      "station-crowding",
      metric.crowding >= 1.5 ? "critical" : "warning",
      "capacity",
      "station",
      metric.station.id,
      metric.station.name,
      `${metric.station.name} 이용객이 혼잡 영향을 크게 받고 있습니다`,
      `연결 노선 평균 혼잡도 ${Math.round(metric.crowding * 100)}%, 평균 대기 ${metric.waitMin.toFixed(1)}분, 역 수요 ${metric.station.demand.toLocaleString("ko-KR")}명입니다.`,
      `연결 노선의 증편과 환승 동선을 함께 검토하세요.`,
      `혼잡 완화 시 이 역을 이용하는 승객 만족도가 개선될 수 있습니다.`,
      0,
      "focus-route",
      "역 운영 보기",
    );
  }
  const lowUseStations = stationOperationMetrics
    .filter((item) => item.station.demand < 2400 && item.station.connectedRouteIds.length > 0)
    .sort((a, b) => a.station.demand - b.station.demand)
    .slice(0, 2);
  for (const metric of lowUseStations) {
    add(
      "station-low-use",
      "info",
      "passenger",
      "station",
      metric.station.id,
      metric.station.name,
      `${metric.station.name} 이용률이 낮습니다`,
      `현재 역 수요는 ${metric.station.demand.toLocaleString("ko-KR")}명으로 네트워크 내 낮은 수준입니다.`,
      `역 접근성, 인접 토지 수요와 역 간격을 확인하세요.`,
      `접근성 개선이 어렵다면 운영 비용 대비 역 역할을 재검토할 수 있습니다.`,
      0,
      "focus-route",
      "역 운영 보기",
    );
  }

  if (oldSnapshot) {
    const growingStations = networkState.stations
      .map((station) => {
        const oldDemand = oldSnapshot.stationDemand[station.id] ?? station.demand;
        return { station, growth: oldDemand > 0 ? station.demand / oldDemand - 1 : 0 };
      })
      .filter((item) => item.growth >= 0.15 && item.station.demand >= 5000)
      .sort((a, b) => b.growth - a.growth)
      .slice(0, 3);
    for (const { station, growth } of growingStations) {
      add(
        "demand-growth",
        growth >= 0.28 ? "warning" : "info",
        "planning",
        "station",
        station.id,
        station.name,
        `${station.name} 주변 수요가 ${Math.round(growth * 100)}% 증가했습니다`,
        `최근 7일 이상 누적된 실제 역 수요 추세를 기준으로 감지했습니다.`,
        `인접 역 신설 또는 노선 연장을 계획 모드에서 검토하세요.`,
        `증가 추세가 유지되면 신규 시설의 초기 수요 확보 가능성이 있습니다.`,
        0,
        "open-plan",
        "계획 모드 열기",
      );
    }
  }

  for (const plan of constructionState.plans.filter((item) => item.status !== "completed" && item.status !== "on-hold")) {
    const canAfford = metaState.current.mode === "sandbox" || plan.remainingCost <= financeState.economy.cash;
    if (plan.remainingCost > 0 && canAfford && plan.expectedDemand >= 12000) {
      add(
        "plan-ready",
        plan.priority === "critical" ? "warning" : "info",
        "planning",
        "plan",
        plan.id,
        plan.name,
        `${plan.name}을 건설할 조건이 갖춰졌습니다`,
        `예상 수요 ${plan.expectedDemand.toLocaleString("ko-KR")}명, 남은 비용 ${formatCost(plan.remainingCost)}이며 현재 자금으로 건설 가능합니다.`,
        `계획 항목과 예상 영향을 확인한 뒤 건설 전환을 검토하세요.`,
        `완공 시 연 ${formatCost(plan.expectedRevenue)}의 예상 수익이 반영됩니다.`,
        plan.remainingCost,
        "open-plan",
        "계획 검토하기",
      );
    }
  }

  analysisStateOwner.current = { ...analysisStateOwner.current, suggestions: proposals, lastFingerprint: fingerprint };
  updateAnalysisBadge();
}

function recordDemandSnapshot() {
  const snapshot: DemandSnapshot = {
    day: analysisStateOwner.current.dayIndex,
    totalDemand: financeState.economy.demand,
    satisfaction: financeState.economy.satisfaction,
    stationDemand: Object.fromEntries(networkState.stations.map((station) => [station.id, station.demand])),
  };
  analysisStateOwner.current = {
    ...analysisStateOwner.current,
    demandHistory: [...analysisStateOwner.current.demandHistory.filter((item) => item.day !== snapshot.day), snapshot].slice(-30),
    lastFingerprint: "",
  };
}

function openAnalysisScreen() {
  refreshOperationSuggestions();
  renderAnalysisScreen();
  if (analysisScreen) analysisScreen.hidden = false;
  document.body.classList.add("analysis-open");
  syncWorkspaceClocks();
}

function closeAnalysisScreen() {
  if (analysisScreen) analysisScreen.hidden = true;
  document.body.classList.remove("analysis-open");
}

function renderAnalysisScreen() {
  refreshOperationSuggestions();
  const filter = analysisFilter?.value || "active";
  const visible = analysisStateOwner.current.suggestions.filter((suggestion) => {
    if (filter === "all") return true;
    return suggestion.status === filter;
  });
  const active = analysisStateOwner.current.suggestions.filter((suggestion) => suggestion.status === "active");
  const critical = active.filter((suggestion) => suggestion.severity === "critical").length;
  const warning = active.filter((suggestion) => suggestion.severity === "warning").length;
  const info = active.filter((suggestion) => suggestion.severity === "info").length;
  const health = Math.max(0, 100 - critical * 18 - warning * 8 - info * 2);
  if (analysisScreen) {
    analysisScreen.dataset.health = health >= 86 ? "stable" : health >= 65 ? "warning" : "critical";
  }
  setText(analysisUpdatedAt, `${analysisStateOwner.current.demandHistory.length}일 추세 기준`);
  setText(analysisHealthScore, String(health));
  setText(analysisHealthLabel, health >= 86 ? "안정적" : health >= 65 ? "점검 필요" : "집중 개선");
  setText(analysisCriticalCount, String(critical));
  setText(analysisWarningCount, String(warning));
  setText(analysisInfoCount, String(info));
  setText(analysisUrgentLabel, critical > 0 ? `${critical}건 우선 확인` : "긴급 제안 없음");

  const urgent = visible.filter((suggestion) => suggestion.severity === "critical");
  const reports = visible.filter((suggestion) => suggestion.severity !== "critical");
  if (analysisUrgentList) analysisUrgentList.innerHTML = urgent.map(renderSuggestionCard).join("");
  if (analysisReportList) analysisReportList.innerHTML = reports.map(renderSuggestionCard).join("");
  if (analysisEmptyState) analysisEmptyState.hidden = visible.length > 0;
  document.querySelector("[data-analysis-urgent]")?.toggleAttribute("hidden", urgent.length === 0);
  syncWorkspaceClocks();
}

function renderSuggestionCard(suggestion: OperationSuggestion) {
  const severityLabel = suggestion.severity === "critical" ? "긴급" : suggestion.severity === "warning" ? "주의" : "참고";
  const severityIcon = suggestion.severity === "critical" ? "!" : suggestion.severity === "warning" ? "△" : "i";
  const statusLabel =
    suggestion.status === "later"
      ? `${Math.max(0, (suggestion.remindAtDay ?? analysisStateOwner.current.dayIndex) - analysisStateOwner.current.dayIndex)}일 후 다시 표시`
      : suggestion.status === "hidden"
        ? "숨김됨"
        : "현재 제안";
  const severityTag = suggestion.severity === "critical" ? "dg-tag--error" : "";
  return `<article class="game-suggestion" data-suggestion-id="${escapeHtml(suggestion.id)}" data-severity="${suggestion.severity}" data-status="${suggestion.status}">
    <header class="game-news-item__head">
      <span class="dg-tag ${severityTag}"><i class="dg-tag__icon" aria-hidden="true">${severityIcon}</i>${severityLabel}</span>
      <h4>${escapeHtml(suggestion.title)}</h4>
      <span class="game-news-item__time">${statusLabel}</span>
    </header>
    <p class="game-suggestion__target">${escapeHtml(suggestion.targetLabel)}</p>
    <dl class="game-suggestion__facts">
      <dt>원인</dt><dd>${escapeHtml(suggestion.cause)}</dd>
      <dt>추천 행동</dt><dd>${escapeHtml(suggestion.recommendation)}</dd>
      <dt>예상 효과</dt><dd>${escapeHtml(suggestion.expectedEffect)}</dd>
      <dt>예상 비용</dt><dd>${suggestion.estimatedCost > 0 ? `${formatCost(suggestion.estimatedCost)} (추정)` : "추가 비용 없음"}</dd>
    </dl>
    <div class="game-news-item__actions">
      ${
        suggestion.status === "hidden"
          ? `<button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-command="restore">다시 표시</button>`
          : `<button class="dg-btn dg-btn--quiet dg-btn--compact" type="button" data-command="hide">숨기기</button><button class="dg-btn dg-btn--quiet dg-btn--compact" type="button" data-command="later">나중에 보기</button><button class="dg-btn dg-btn--primary dg-btn--compact" type="button" data-command="execute">${escapeHtml(suggestion.actionLabel)}</button>`
      }
    </div>
  </article>`;
}

function focusRouteOnMap(routeId: string, openManager = false) {
  const route = networkState.routes.find((item) => item.id === routeId);
  if (!route) return false;
  selectRoute(route.id, false);
  selectedOperationRouteId = route.id;
  if (operationRouteSelect) operationRouteSelect.value = route.id;
  updateOperationRouteOptions();
  updateOperationHud();
  if (route.coordinates.length > 1) {
    map.fitBounds(
      L.latLngBounds(route.coordinates.map(([lat, lng]) => L.latLng(lat, lng))),
      { padding: [56, 56], maxZoom: 15, animate: true },
    );
  } else if (route.coordinates.length === 1) {
    map.flyTo(L.latLng(route.coordinates[0][0], route.coordinates[0][1]), Math.max(map.getZoom(), 15));
  }
  if (openManager) openLineManager();
  return true;
}

function focusStationOnMap(stationId: string, openManager = false) {
  const station = networkState.stations.find((item) => item.id === stationId);
  if (!station) return false;
  const connectedRoute = networkState.routes.find((route) => station.connectedRouteIds.includes(route.id));
  if (connectedRoute) {
    selectedRouteId = connectedRoute.id;
    selectedOperationRouteId = connectedRoute.id;
    if (operationRouteSelect) operationRouteSelect.value = connectedRoute.id;
    updateOperationRouteOptions();
    updateOperationHud();
  }
  map.flyTo(L.latLng(station.position[0], station.position[1]), Math.max(map.getZoom(), 15), { animate: true });
  if (openManager) openStationManager(station.id);
  return true;
}

function focusDepotOnMap(depotId: string, openManager = false) {
  const depot = networkState.depots.find((item) => item.id === depotId);
  if (!depot) return false;
  if (depot.polygon.length > 2) {
    map.fitBounds(
      L.latLngBounds(depot.polygon.map(([lat, lng]) => L.latLng(lat, lng))),
      { padding: [56, 56], maxZoom: 16, animate: true },
    );
  }
  if (openManager) fleetOperations.openDepotManager(depot.id);
  return true;
}

function focusTransferOnMap(transferId: string, openManager = false) {
  const transfer = networkState.transfers.find((item) => item.id === transferId);
  const stationId = transfer?.stationIds.find((id) => networkState.stations.some((station) => station.id === id));
  return stationId ? focusStationOnMap(stationId, openManager) : false;
}

function handleSuggestionClick(event: Event) {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-command]");
  const card = button?.closest<HTMLElement>("[data-suggestion-id]");
  const suggestion = analysisStateOwner.current.suggestions.find((item) => item.id === card?.dataset.suggestionId);
  if (!button || !suggestion) return;
  const command = button.dataset.command;
  if (command === "hide" || command === "later" || command === "restore") {
    pushHistory();
    redoStack = [];
  }
  if (command === "hide") {
    setSuggestionDecision(suggestion.id, "hidden");
  } else if (command === "later") {
    setSuggestionDecision(suggestion.id, "later", analysisStateOwner.current.dayIndex + (suggestion.severity === "critical" ? 3 : 7));
  } else if (command === "restore") {
    setSuggestionDecision(suggestion.id, "active");
  } else if (command === "execute") {
    executeSuggestion(suggestion);
    return;
  }
  renderAnalysisScreen();
  requestStateSave();
}

function setSuggestionDecision(id: string, status: SuggestionStatus, untilDay?: number) {
  const decisions = { ...analysisStateOwner.current.decisions };
  if (status === "active") delete decisions[id];
  else decisions[id] = { status, untilDay };
  analysisStateOwner.current = {
    ...analysisStateOwner.current,
    decisions,
    suggestions: analysisStateOwner.current.suggestions.map((suggestion) =>
      suggestion.id === id ? { ...suggestion, status, remindAtDay: untilDay } : suggestion,
    ),
  };
  updateAnalysisBadge();
}

function executeSuggestion(suggestion: OperationSuggestion) {
  closeAnalysisScreen();
  if (suggestion.targetType === "route") {
    focusRouteOnMap(suggestion.targetId);
  }
  if (suggestion.actionKind === "buy-trains") {
    openLineManager();
    openTrainManagerModal();
    showToast(`열차 관리 화면을 열었습니다. ${suggestion.actionValue ?? 1}편성을 확인해 주세요.`);
  } else if (suggestion.actionKind === "review-fare") {
    if (networkState.routes.length > 0) {
      focusRouteOnMap(selectedRouteId ?? networkState.routes[0].id, true);
      lineFareInput?.focus();
      lineFareInput?.select();
      showToast("노선 설정의 운임 입력 위치로 이동했습니다. 현재 운임을 확인해 주세요.");
    } else {
      financeDialogController.open();
      showToast("재정 관리 화면을 열었습니다. 현재 수요와 자금을 확인해 주세요.");
    }
  } else if (suggestion.actionKind === "review-transfer") {
    focusTransferOnMap(suggestion.targetId);
    if (workspaceMode === "management") setWorkspaceMode("planning");
    setTool("transfer");
    showToast("환승 도구를 열었습니다. 두 역을 선택하면 실제 연결 정보를 검토할 수 있습니다.");
  } else if (suggestion.actionKind === "build-depot") {
    if (workspaceMode === "management") setWorkspaceMode("planning");
    setTool("depot");
    showToast("차량기지 건설 도구를 열었습니다. 지도에 영역을 그리면 비용 미리보기가 표시됩니다.");
  } else if (suggestion.actionKind === "review-express") {
    openLineManager();
    expressServiceToggle?.focus();
    expressServiceToggle?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    showToast("급행 설정 위치로 이동했습니다. 설정을 확인하세요.");
  } else if (suggestion.actionKind === "open-plan") {
    if (suggestion.targetType === "plan") activePlanId = suggestion.targetId;
    openPlanningDialog();
  } else if (suggestion.actionKind === "focus-route") {
    if (suggestion.targetType === "route") focusRouteOnMap(suggestion.targetId, true);
    else if (suggestion.targetType === "station") focusStationOnMap(suggestion.targetId, true);
    else if (suggestion.targetType === "depot") focusDepotOnMap(suggestion.targetId, true);
    else if (suggestion.targetType === "transfer") focusTransferOnMap(suggestion.targetId, true);
    else financeDialogController.open();
    showToast(`${suggestion.targetLabel} 운영 화면으로 이동했습니다.`);
  } else {
    requestUpdate("selection", suggestion.targetId);
    showToast(`${suggestion.targetLabel} 운영 화면으로 이동했습니다.`);
  }
}

function updateAnalysisBadge() {
  const urgentCount = analysisStateOwner.current.suggestions.filter((suggestion) => suggestion.status === "active" && suggestion.severity === "critical").length;
  if (analysisBadge) {
    analysisBadge.hidden = urgentCount === 0;
    analysisBadge.textContent = String(urgentCount);
  }
  analysisButton?.classList.toggle("has-alert", urgentCount > 0);
}

function normalizeStatisticsState(state?: StatisticsState): StatisticsState {
  return {
    totalPassengers: Math.max(0, Math.round(state?.totalPassengers ?? 0)),
    totalLoanRepaid: Math.max(0, Math.round(state?.totalLoanRepaid ?? 0)),
    dailyRecords: Array.isArray(state?.dailyRecords) ? state.dailyRecords.slice(-90) : [],
  };
}

function isNewsEventActive(event: NewsEvent) {
  return analysisStateOwner.current.dayIndex >= event.startedDay && analysisStateOwner.current.dayIndex < event.startedDay + event.durationDays;
}

function normalizeNewsEvents(source?: NewsEvent[]) {
  if (!Array.isArray(source)) return [];
  return source
    .filter((event) => event && typeof event.id === "string" && newsEventCatalog[event.kind])
    .map((event) => ({
      ...event,
      relatedStationIds: Array.isArray(event.relatedStationIds) ? event.relatedStationIds : [],
      relatedRouteIds: Array.isArray(event.relatedRouteIds) ? event.relatedRouteIds : [],
      read: Boolean(event.read),
      responsePrepared: Boolean(event.responsePrepared),
    }))
    .slice(-80);
}

function hashNewsSeed(day: number, salt: string) {
  let hash = day * 2654435761;
  for (let index = 0; index < salt.length; index += 1) hash = Math.imul(hash ^ salt.charCodeAt(index), 16777619);
  return Math.abs(hash >>> 0);
}

function updateNewsEventsForDay(dispatch = true) {
  const day = analysisStateOwner.current.dayIndex;
  const result = eventCoordinator.advanceDay(newsEventState.current, day, hashNewsSeed(day, metaState.current.slotId));
  newsEventState.replace(result.events);
  const runtimeResult = eventRuntimeAdapter.process({
    started: result.started,
    expiredIds: result.expiredIds,
    domains: result.updateDomains,
    capture: () => newsEventState.capture(),
    restore: (snapshot) => { newsEventState.restore(snapshot); },
    applyStarted: (event) => {
      if (event.kind === "construction-delay") attachConstructionDelayFromNews(event);
      // 새 이벤트는 토스트 대신 이벤트 안내판으로 알린다.
      queueEventNotices([event]);
    },
    removeExpired: () => undefined,
    toNews: (event) => event,
  });
  if (dispatch) void runtimeResultDispatcher.dispatch([runtimeResult]);
  updateNewsBadge();
  return runtimeResult;
}

// ===== 실제 장소·지형 기반 이벤트 =====
// 운영 중인 노선을 따라가는 띠 안의 OpenStreetMap 장소를 받아 두고(브라우저 저장소에 보관),
// 이벤트를 실제 장소 이름·위치로 만든다(src/events/siteEvents.ts). 받기·보관·후보 만들기는
// src/events/siteEventController.ts가 맡고, 여기서는 지금 노선망과 역·노선 목록만 꺼내 준다.
const eventSiteController = new SiteEventController({
  storage: localStorage,
  fetchOverpass: (query, signal, timeoutMs) => fetchOverpass(query, signal, timeoutMs),
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle),
  now: () => Date.now(),
  getArea: () => buildEventSiteArea(
    metaState.current.cityId,
    networkState.routes.filter((route) => isRouteOperational(route.id)),
  ),
  getCandidatesContext: () => ({
    stations: networkState.stations
      .filter((station) => isStationOperational(station.id))
      .map((station) => ({ id: station.id, name: station.name, position: station.position, routeIds: station.connectedRouteIds.filter(isRouteOperational) })),
    routes: networkState.routes
      .filter((route) => isRouteOperational(route.id))
      .map((route) => ({
        id: route.id,
        name: route.name,
        coordinates: route.coordinates,
        riverCrossingPositions: (route.segments ?? []).flatMap((segment) => (segment.riverCrossings ?? []).map((crossing) => crossing.position)),
        mountainSegments: route.mountainSegments ?? 0,
      })),
    // 진행 중이거나 최근 6개 이벤트에 나온 장소는 잠시 빼서 같은 장소가 연달아 나오지 않게 한다.
    recentTitles: [...getActiveNewsEvents(), ...newsEventState.current.slice(-6)].map((event) => event.title),
  }),
});

function createNewsEvent(day: number): NewsEvent {
  // City development is not generated from railway performance. Legacy
  // new-town/commercial events still load safely, but new automatic events are
  // limited to temporary trip-generating occasions.
  // 장소 데이터가 없을 때(오프라인 등) 예전 방식으로 임의의 역에 거는 종류
  const opportunityKinds: NewsEventKind[] = ["festival", "concert", "sports", "tourism", "university"];
  const changeKinds: NewsEventKind[] = ["heavy-rain", "heavy-snow", "roadworks"];
  // 도시 전역에 거는 종류
  const allCityWideOpportunityKinds: NewsEventKind[] = ["fuel-price", "transit-campaign"];
  const allCityWideChangeKinds: NewsEventKind[] = ["demand-decline", "operating-cost", "construction-delay", "recession", "heatwave", "cold-wave", "fine-dust", "holiday", "bus-strike"];
  // 도시 전역 이벤트도 진행 중이거나 최근 6개에 나온 종류는 잠시 뺀다(전부 빠지면 그대로 쓴다).
  const recentKinds = new Set([...getActiveNewsEvents(), ...newsEventState.current.slice(-6)].map((event) => event.kind));
  const freshKinds = (kinds: NewsEventKind[]) => {
    const fresh = kinds.filter((kind) => !recentKinds.has(kind));
    return fresh.length > 0 ? fresh : kinds;
  };
  const cityWideOpportunityKinds = freshKinds(allCityWideOpportunityKinds);
  const cityWideChangeKinds = freshKinds(allCityWideChangeKinds);
  const seed = hashNewsSeed(day, `${metaState.current.slotId}:${metaState.current.cityId}:${newsEventState.length}`);
  const opportunity = seed % 100 < 62;
  // 세이브를 막 불러온 직후에도 받아 둔 장소 데이터를 쓰도록 먼저 꺼내 둔다(받기는 비동기라 이번에는 기다리지 않는다).
  eventSiteController.ensureFeatures();
  // 실제 장소·노선 후보 중 이번 성격(기회/도시 변화)에 맞는 것. 최근에 나온 종류는 다른 종류가 있으면 뺀다.
  // 신호 장애는 모든 노선에 생길 수 있어 후보가 많으므로 세 번에 한 번만 후보로 둔다.
  const toneCandidates = eventSiteController.currentCandidates()
    .filter((candidate) => (newsEventCatalog[candidate.kind].tone === "opportunity") === opportunity)
    .filter((candidate) => candidate.kind !== "signal-failure" || (seed >>> 13) % 3 === 0);
  const freshCandidates = toneCandidates.filter((candidate) => !recentKinds.has(candidate.kind));
  const siteCandidates = freshCandidates.length > 0 ? freshCandidates : toneCandidates;
  const hasSiteData = eventSiteController.hasFeatures();
  // 기회: 장소 후보 + 도시 전역 기회. 도시 변화: 장소·노선 후보와 도시 전역 변화를 반반(한쪽으로 쏠리지 않게).
  const choices: Array<SiteEventCandidate | NewsEventKind> = !hasSiteData
    ? freshKinds(opportunity ? [...opportunityKinds, ...allCityWideOpportunityKinds] : [...changeKinds, ...allCityWideChangeKinds])
    : opportunity
      ? [...siteCandidates, ...cityWideOpportunityKinds]
      : siteCandidates.length > 0 && (seed >>> 3) % 2 === 0 ? siteCandidates : cityWideChangeKinds;
  // 장소가 많은 종류(관광지 등)로 쏠리지 않게, 종류를 먼저 고르게 고른 뒤 그 종류 안에서 장소를 고른다.
  const pickByKind = (items: Array<SiteEventCandidate | NewsEventKind>) => {
    const kinds = [...new Set(items.map((item) => (typeof item === "string" ? `city:${item}` : item.kind)))];
    const kind = kinds[(seed >>> 5) % kinds.length];
    const sameKind = items.filter((item) => (typeof item === "string" ? `city:${item}` : item.kind) === kind);
    return sameKind[(seed >>> 11) % sameKind.length];
  };
  const picked = pickByKind(choices);
  // 장소 데이터가 없을 때 고른 장소형 종류는 예전 방식(임의의 역)으로 아래에서 만든다.
  const siteChoice = typeof picked === "string" && !allCityWideOpportunityKinds.includes(picked) && !allCityWideChangeKinds.includes(picked) ? undefined : picked;
  if (siteChoice && typeof siteChoice !== "string") {
    const template = newsEventCatalog[siteChoice.kind];
    const durationRange = template.duration[1] - template.duration[0] + 1;
    return {
      id: createId("news"),
      kind: siteChoice.kind,
      tone: template.tone,
      title: siteChoice.title,
      summary: siteChoice.summary,
      regionName: siteChoice.regionName,
      position: [siteChoice.position[0], siteChoice.position[1]],
      startedDay: day,
      durationDays: template.duration[0] + ((seed >>> 9) % durationRange),
      demandMultiplier: template.demandMultiplier,
      operatingCostMultiplier: template.operatingCostMultiplier,
      relatedStationIds: siteChoice.stationIds,
      relatedRouteIds: siteChoice.routeIds,
      action: template.action,
      actionLabel: template.actionLabel,
      read: false,
      responsePrepared: false,
    };
  }
  // 장소 후보와 함께 뽑힌 도시 전체 이벤트(물가·경기·수요 감소·공사 지연)는 특정 역이 아니라 도시 전역에 건다.
  if (siteChoice) {
    const template = newsEventCatalog[siteChoice];
    const durationRange = template.duration[1] - template.duration[0] + 1;
    const city = cityConfigs[metaState.current.cityId];
    return {
      id: createId("news"),
      kind: siteChoice,
      tone: template.tone,
      title: template.title,
      summary: template.summary,
      regionName: `${city.name} 전역`,
      position: [(city.center as [number, number])[0], (city.center as [number, number])[1]],
      startedDay: day,
      durationDays: template.duration[0] + ((seed >>> 9) % durationRange),
      demandMultiplier: template.demandMultiplier,
      operatingCostMultiplier: template.operatingCostMultiplier,
      relatedStationIds: [],
      relatedRouteIds: [],
      action: template.action,
      actionLabel: template.actionLabel,
      read: false,
      responsePrepared: false,
    };
  }
  const kind = picked as NewsEventKind;
  const template = newsEventCatalog[kind];
  const stationPool = networkState.stations.filter((station) => isStationOperational(station.id));
  const station = stationPool.length > 0 ? stationPool[(seed >>> 5) % stationPool.length] : undefined;
  const relatedRouteIds = station?.connectedRouteIds.filter(isRouteOperational) ?? [];
  const position = station?.position ?? (cityConfigs[metaState.current.cityId].center as [number, number]);
  const durationRange = template.duration[1] - template.duration[0] + 1;
  return {
    id: createId("news"),
    kind,
    tone: template.tone,
    title: template.title,
    summary: template.summary,
    regionName: station ? `${station.name} 일대` : `${cityConfigs[metaState.current.cityId].name} 전역`,
    position: [position[0], position[1]],
    startedDay: day,
    durationDays: template.duration[0] + ((seed >>> 9) % durationRange),
    demandMultiplier: template.demandMultiplier,
    operatingCostMultiplier: template.operatingCostMultiplier,
    relatedStationIds: station ? [station.id] : [],
    relatedRouteIds,
    action: template.action,
    actionLabel: template.actionLabel,
    read: false,
    responsePrepared: false,
  };
}

function attachConstructionDelayFromNews(event: NewsEvent) {
  constructionState.replaceProjects(constructionState.projects.map((project) => {
    if (!["scheduled", "building"].includes(project.status)) return project;
    const relevant = event.relatedRouteIds.length === 0 || project.routeIds.some((routeId) => event.relatedRouteIds.includes(routeId));
    if (!relevant) return project;
    const delayDays = metaState.current.difficulty === "hard" ? 4 : metaState.current.difficulty === "easy" ? 2 : 3;
    return {
      ...project,
      events: [
        ...project.events,
        {
          id: createId("construction-event"),
          kind: "delay",
          triggerDay: analysisStateOwner.current.dayIndex,
          delayDays,
          message: `${event.title}: 안전 점검 ${delayDays}일 추가`,
          applied: false,
        },
      ],
    };
  }));
}

function getActiveNewsEvents() {
  return newsEventState.current.filter(isNewsEventActive);
}

function getNewsOperatingCostMultiplier() {
  return getActiveNewsEvents().reduce((multiplier, event) => multiplier * event.operatingCostMultiplier, 1);
}

function openNewsScreen() {
  newsEventState.markReadWhere(isNewsEventActive);
  renderNewsFeed();
  updateNewsBadge();
  requestStateSave();
  if (newsScreen) newsScreen.hidden = false;
  document.body.classList.add("news-open");
  syncWorkspaceClocks();
}

function closeNewsScreen() {
  if (newsScreen) newsScreen.hidden = true;
  document.body.classList.remove("news-open");
}

function renderNewsFeed() {
  if (!newsFeed) return;
  const active = getActiveNewsEvents();
  setText(activeNewsCount, String(active.length));
  setText(opportunityNewsCount, String(active.filter((event) => event.tone === "opportunity").length));
  setText(changeNewsCount, String(active.filter((event) => event.tone === "change").length));
  const visible = (newsFilter?.value ?? "active") === "all" ? [...newsEventState.current] : active;
  if (visible.length === 0) {
    newsFeed.innerHTML = `<p class="game-news__empty"><strong>전해진 도시 뉴스가 없습니다</strong><span class="game-inspector__note">게임 시간이 흐르면 지역 행사와 도시 변화가 이곳에 정리됩니다.</span></p>`;
    return;
  }
  newsFeed.innerHTML = visible
    .sort((a, b) => b.startedDay - a.startedDay)
    .map(renderNewsCard)
    .join("");
}

function renderNewsCard(event: NewsEvent) {
  const active = isNewsEventActive(event);
  const remaining = Math.max(0, event.startedDay + event.durationDays - analysisStateOwner.current.dayIndex);
  const demandPercent = Math.round((event.demandMultiplier - 1) * 100);
  const costPercent = Math.round((event.operatingCostMultiplier - 1) * 100);
  const routeNames = event.relatedRouteIds.map((id) => networkState.routes.find((route) => route.id === id)?.name).filter(Boolean);
  const stationNames = event.relatedStationIds.map((id) => networkState.stations.find((station) => station.id === id)?.name).filter(Boolean);
  const impact = [
    demandPercent === 0 ? "" : `수요 ${demandPercent > 0 ? "+" : ""}${demandPercent}%`,
    costPercent === 0 ? "" : `운영비 +${costPercent}%`,
  ].filter(Boolean);
  const opportunity = event.tone === "opportunity";
  return `<article class="game-news-item" data-news-id="${event.id}" data-expired="${!active}">
    <header class="game-news-item__head">
      <span class="dg-tag ${opportunity ? "dg-tag--ok" : ""}"><i class="dg-tag__icon" aria-hidden="true">${opportunity ? "▲" : "△"}</i>${opportunity ? "기회" : "도시 변화"}</span>
      <h3>${escapeHtml(event.title)}</h3>
      <span class="game-news-item__time">${active ? `${remaining}일 남음` : "종료"}</span>
    </header>
    <p class="game-news-item__summary">${escapeHtml(event.summary)}</p>
    <div class="game-news-item__facts">
      <div class="dg-row"><span class="dg-row__label">발생 지역</span><span class="dg-row__value">${escapeHtml(event.regionName)}</span></div>
      <div class="dg-row"><span class="dg-row__label">기간</span><span class="dg-row__value">게임 ${event.startedDay + 1}일차부터 ${event.durationDays}일</span></div>
      <div class="dg-row"><span class="dg-row__label">영향</span><span class="dg-row__value">${impact.length > 0 ? impact.join(" · ") : "직접 비용 변화 없음"}</span></div>
      <div class="dg-row"><span class="dg-row__label">관련 교통망</span><span class="dg-row__value">${escapeHtml([...stationNames, ...routeNames].join(" · ") || "도시 전체")}</span></div>
    </div>
    <div class="game-news-item__actions">
      <button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-news-command="focus">지도에서 보기</button>
      ${active ? `<button class="dg-btn dg-btn--primary dg-btn--compact" type="button" data-news-command="respond">${event.responsePrepared ? "대응 준비됨" : escapeHtml(event.actionLabel)}</button>` : ""}
    </div>
  </article>`;
}

function handleNewsFeedClick(event: Event) {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-news-command]");
  const card = button?.closest<HTMLElement>("[data-news-id]");
  const newsEvent = newsEventState.findById(card?.dataset.newsId);
  if (!button || !newsEvent) return;
  if (button.dataset.newsCommand === "focus") {
    focusNewsEvent(newsEvent);
    return;
  }
  prepareNewsResponse(newsEvent);
}

// ===== 이벤트 안내판 =====
// 새 랜덤 이벤트를 위쪽 가운데 알림 묶음에 짧게 알린다(DESIGN_SYSTEM §12 Notifications의 alert queue).
// 위에서 미끄러져 내려오고 6초 뒤(마우스를 올리거나 버튼에 초점이 있으면 멈춤) 위로 빠지며 닫힌다. 여러 개면 차례로, 한꺼번에 많으면 최신 2개만.
const eventNotice = byId("eventNotice");
const eventNoticeMark = byId("eventNoticeMark");
const eventNoticeTitle = byId("eventNoticeTitle");
const eventNoticeMeta = byId("eventNoticeMeta");
const eventNoticeTimer = byId("eventNoticeTimer");
const eventNoticeDurationMs = 6000;
let eventNoticeQueue: NewsEvent[] = [];
let eventNoticeCurrent: NewsEvent | null = null;
let eventNoticeRemainingMs = 0;
let eventNoticeStartedAt = 0;
let eventNoticeTimeout = 0;

function eventNoticeImpact(event: NewsEvent) {
  const demandPercent = Math.round((event.demandMultiplier - 1) * 100);
  const costPercent = Math.round((event.operatingCostMultiplier - 1) * 100);
  return [
    event.regionName,
    demandPercent === 0 ? "" : `수요 ${demandPercent > 0 ? "+" : ""}${demandPercent}%`,
    costPercent === 0 ? "" : `운영비 +${costPercent}%`,
    `${event.durationDays}일`,
  ].filter(Boolean).join(" · ");
}

function queueEventNotices(events: readonly NewsEvent[]) {
  if (!hasActiveGameSession || document.hidden) return;
  eventNoticeQueue = [...eventNoticeQueue, ...events].slice(-2);
  if (!eventNoticeCurrent) showNextEventNotice();
}

function showNextEventNotice() {
  const next = eventNoticeQueue.shift();
  eventNoticeCurrent = next ?? null;
  if (!next || !eventNotice) return;
  const opportunity = next.tone === "opportunity";
  eventNotice.dataset.tone = opportunity ? "opportunity" : "change";
  setText(eventNoticeMark, opportunity ? "▲" : "△");
  setText(eventNoticeTitle, next.title);
  setText(eventNoticeMeta, eventNoticeImpact(next));
  eventNotice.setAttribute("aria-label", `${opportunity ? "기회" : "도시 변화"} 이벤트: ${next.title}`);
  // 진입 애니메이션과 남은 시간 막대를 처음부터 다시 돌린다.
  eventNotice.hidden = true;
  eventNotice.hidden = false;
  eventNoticeTimer?.style.setProperty("--notice-duration", `${eventNoticeDurationMs}ms`);
  eventNoticeTimer?.classList.remove("is-running");
  void eventNoticeTimer?.offsetWidth;
  eventNoticeTimer?.classList.add("is-running");
  eventNoticeRemainingMs = eventNoticeDurationMs;
  startEventNoticeTimer();
  playFeedback("select");
}

function startEventNoticeTimer() {
  window.clearTimeout(eventNoticeTimeout);
  eventNoticeStartedAt = performance.now();
  eventNoticeTimer?.classList.remove("is-paused");
  eventNoticeTimeout = window.setTimeout(closeEventNotice, eventNoticeRemainingMs);
}

function pauseEventNoticeTimer() {
  if (!eventNoticeCurrent) return;
  window.clearTimeout(eventNoticeTimeout);
  eventNoticeRemainingMs = Math.max(800, eventNoticeRemainingMs - (performance.now() - eventNoticeStartedAt));
  eventNoticeTimer?.classList.add("is-paused");
}

function closeEventNotice() {
  window.clearTimeout(eventNoticeTimeout);
  if (eventNotice) eventNotice.hidden = true;
  eventNoticeCurrent = null;
  // 다음 안내는 이탈 모션이 끝난 뒤 보인다.
  if (eventNoticeQueue.length > 0) window.setTimeout(showNextEventNotice, 220);
}

eventNotice?.addEventListener("pointerenter", pauseEventNoticeTimer);
eventNotice?.addEventListener("pointerleave", () => { if (eventNoticeCurrent && !eventNotice.contains(document.activeElement)) startEventNoticeTimer(); });
eventNotice?.addEventListener("focusin", pauseEventNoticeTimer);
eventNotice?.addEventListener("focusout", (event) => { if (eventNoticeCurrent && !eventNotice.contains(event.relatedTarget as Node | null)) startEventNoticeTimer(); });
byId("eventNoticeCloseButton")?.addEventListener("click", closeEventNotice);
byId("eventNoticeFocusButton")?.addEventListener("click", () => {
  const current = eventNoticeCurrent;
  closeEventNotice();
  if (!current) return;
  newsEventState.markReadWhere((item) => item.id === current.id);
  updateNewsBadge();
  focusNewsEvent(current);
});

function focusNewsEvent(event: NewsEvent) {
  closeNewsScreen();
  if (event.relatedRouteIds[0]) {
    selectedOperationRouteId = event.relatedRouteIds[0];
    selectRoute(event.relatedRouteIds[0], false);
  }
  map.flyTo(L.latLng(event.position[0], event.position[1]), Math.max(14, map.getZoom()));
  showToast(`${event.regionName} 위치로 이동했습니다.`);
}

function prepareNewsResponse(event: NewsEvent) {
  pushHistory();
  newsEventState.prepareResponse(event.id);
  redoStack = [];
  requestStateSave();
  closeNewsScreen();
  if (event.relatedRouteIds[0]) {
    selectedOperationRouteId = event.relatedRouteIds[0];
    if (operationRouteSelect) operationRouteSelect.value = selectedOperationRouteId;
    selectRoute(selectedOperationRouteId, false);
  }
  if (event.action === "add-service") {
    if (setCountInput) setCountInput.value = "1";
    buyTrainButton?.focus();
    showToast("관련 노선을 선택하고 구매 수량을 1편성으로 설정했습니다. 구매 전 비용을 확인하세요.");
  } else if (event.action === "review-area") {
    focusNewsEvent(event);
    showToast("수요 지역으로 이동했습니다. 새 역이나 노선 연장을 직접 검토하세요.");
  } else if (event.action === "review-fare") {
    fareInput?.focus();
    showToast("현재 운임과 운영 현황을 확인하세요. 자동으로 변경하지 않았습니다.");
  } else {
    openConstructionManager();
    showToast("공사 일정과 지연 영향을 확인하세요.");
  }
  requestUpdate("notifications", selectedOperationRouteId);
}

function updateNewsBadge() {
  const unread = newsEventState.current.filter((event) => isNewsEventActive(event) && !event.read).length;
  if (newsBadge) {
    newsBadge.hidden = unread === 0;
    newsBadge.textContent = String(unread);
  }
  newsButton?.classList.toggle("has-news", unread > 0);
}

/**
 * 갱신 중에 입력칸 값을 다시 쓸 때 쓴다. 사용자가 그 칸에 입력 중(포커스)이면 건드리지 않는다.
 * 입력 중에 값을 덮어쓰면 모바일 한글 조합(모아쓰기)이 끊긴다.
 */
function setEditableValue(input: HTMLInputElement | HTMLTextAreaElement | null | undefined, value: string) {
  if (!input || document.activeElement === input || input.value === value) return;
  input.value = value;
}

function getNetworkTitle() {
  return metaState.current.networkTitle?.trim() || `${cityConfigs[metaState.current.cityId].name} 철도망`;
}

function openStatisticsScreen() {
  operationsPanel?.open(activeStatisticsTab);
  renderStatisticsScreen();
  document.body.classList.add("statistics-open");
}

function closeStatisticsScreen() {
  operationsPanel?.close();
  document.body.classList.remove("statistics-open");
}

function saveNetworkTitle() {
  const value = networkTitleInput?.value.trim() ?? "";
  pushHistory();
  metaState.patch({ networkTitle: value || undefined });
  redoStack = [];
  requestStateSave();
  void saveCurrentSlot("철도망 제목 저장");
  renderStatisticsScreen();
  diagramDialogLoader.current?.refreshIfOpen();
  showToast(value ? "철도망 제목을 저장했습니다." : `${cityConfigs[metaState.current.cityId].name} 철도망을 기본 제목으로 사용합니다.`);
  playFeedback("confirm");
}

function calculateNetworkFinancials() {
  return calculateNetworkFinancialsModel({
    economy: financeState.economy,
    routes: networkState.routes,
    depots: networkState.depots,
    fleets: operationsState.fleets,
    loans: loanState.current,
    statistics: financeState.statistics,
    stationPotentialDemand: demandState.stationDemandStates.map((state) => state.potentialDemand),
    dailyMaintenance: calculateDailyMaintenance(),
  });
}

function calculateRouteStatistics(route: RouteLine) {
  const operation = calculateRouteOperation(route.id);
  const congestionSegments = congestionRuntimeState.segmentCongestion.filter((segment) => segment.routeId === route.id);
  const groups = demandState.passengerGroups.filter((group) => group.routeIds.includes(route.id));
  const passengers = Math.round(groups.reduce((sum, group) => sum + group.activeDemand / Math.max(1, group.routeIds.length), 0));
  const totalPassengers = demandState.passengerGroups.reduce((sum, group) => sum + group.activeDemand, 0);
  const fareRevenue = totalPassengers > 0 ? Math.round((passengers / totalPassengers) * calculateNetworkFinancials().dailyRevenue) : 0;
  const maintenance = operation.operatingCost;
  const averageTravelTime =
    groups.length > 0
      ? groups.reduce((sum, group) => {
          const speed = operationsState.fleets.some((fleet) => fleet.routeId === route.id) ? weightedAverageSpeed(operationsState.fleets.filter((fleet) => fleet.routeId === route.id)) : 32;
          return sum + (group.distanceKm / speed) * 60 + group.waitMin;
        }, 0) / groups.length
      : route.lengthKm > 0
        ? (route.lengthKm / 32) * 30 + operation.waitMin
        : 0;
  const satisfaction = groups.length > 0 ? groups.reduce((sum, group) => sum + group.satisfaction, 0) / groups.length : financeState.economy.satisfaction;
  const sets = operationsState.fleets.filter((fleet) => fleet.routeId === route.id).reduce((sum, fleet) => sum + fleet.sets, 0);
  const depotCapacity = networkState.depots.filter((depot) => depot.connectedRouteIds.includes(route.id)).reduce((sum, depot) => sum + depot.capacity, 0);
  const express = operationsState.expressConfigs.find((config) => config.routeId === route.id && config.enabled);
  const expressUsage =
    express && groups.length > 0
      ? clampNumber(groups.filter((group) => group.distanceKm >= route.lengthKm * 0.35).reduce((sum, group) => sum + group.activeDemand, 0) / Math.max(1, groups.reduce((sum, group) => sum + group.activeDemand, 0)), 0, 1)
      : 0;
  return {
    route,
    operation,
    congestionSegments,
    passengers,
    fareRevenue,
    maintenance,
    netProfit: fareRevenue - maintenance,
    averageTravelTime,
    satisfaction,
    sets,
    expressUsage,
    depotCapacity,
    depotUsage: depotCapacity > 0 ? sets / depotCapacity : sets > 0 ? 1 : 0,
  };
}

function stationRelatedGroups(stationId: string) {
  return demandState.passengerGroups.filter((group) => group.originStationId === stationId || group.destinationStationId === stationId);
}

/** 역의 하루 승하차: 역 통계의 「일일 승하차」와 같은 값 */
function stationDailyBoardings(stationId: string) {
  return stationRelatedGroups(stationId).reduce((sum, group) => sum + group.activeDemand, 0);
}

function calculateStationStatistics(station: Station) {
  const stationDemandState = demandState.stationDemandStates.find((state) => state.stationId === station.id);
  const relatedGroups = stationRelatedGroups(station.id);
  const boardings = relatedGroups.reduce((sum, group) => sum + group.activeDemand, 0);
  const transferPassengers = relatedGroups.filter((group) => group.routeIds.length > 1).reduce((sum, group) => sum + group.activeDemand, 0);
  const operations = station.connectedRouteIds.map((routeId) => calculateRouteOperation(routeId));
  const crowding = operations.length > 0 ? operations.reduce((sum, operation) => sum + operation.crowding, 0) / operations.length : 0;
  const waitMin = operations.length > 0 ? operations.reduce((sum, operation) => sum + (operation.waitMin || 0), 0) / operations.length : 0;
  const potentialDemand = stationDemandState?.potentialDemand ?? station.potentialDemand ?? station.demand;
  const realizedDemand = stationDemandState?.realizedDemand ?? station.realizedDemand ?? station.demand;
  const previousDemand = stationDemandState?.previousRealizedDemand ?? realizedDemand;
  const growth = previousDemand > 0 ? realizedDemand / previousDemand - 1 : 0;
  const profileWeights = [0.025, 0.018, 0.015, 0.014, 0.018, 0.035, 0.07, 0.115, 0.095, 0.055, 0.04, 0.038, 0.042, 0.04, 0.043, 0.052, 0.075, 0.105, 0.075, 0.045, 0.032, 0.025, 0.018, 0.013];
  const hourly = profileWeights.map((weight, hour) => ({ hour, passengers: Math.round(boardings * weight) }));
  return {
    station,
    boardings,
    transferPassengers,
    crowding,
    waitMin,
    potentialDemand,
    realizedDemand,
    captureRate: stationDemandState?.transitCaptureRate ?? (potentialDemand > 0 ? realizedDemand / potentialDemand : 0),
    growth,
    trend: stationDemandState?.trend ?? "stable",
    positiveReasons: stationDemandState?.positiveReasons ?? [],
    negativeReasons: stationDemandState?.negativeReasons ?? [],
    hourly,
  };
}

function openStationManager(stationId: string) {
  const station = networkState.stations.find((item) => item.id === stationId);
  if (!station || !stationPanel) return;
  selectedPlannedStationManager = null;
  selectedStationManagerId = station.id;
  renderStationManager();
}

function openPlannedStationManager(planId: string, stationId: string) {
  const plan = constructionState.plans.find((item) => item.id === planId && item.cityId === metaState.current.cityId);
  const station = plan?.stations.find((item) => item.id === stationId && !item.completed);
  if (!plan || !station || !stationPanel) return;
  activePlanId = plan.id;
  selectedStationManagerId = null;
  selectedPlannedStationManager = { planId: plan.id, stationId: station.id };
  renderPlannedStationManager();
}

function closeStationManager() {
  stationPanel?.close();
  selectedStationManagerId = null;
  selectedPlannedStationManager = null;
}

function renderStationManagerIfOpen() {
  if (!stationManagerDialog || stationManagerDialog.hidden) return;
  if (selectedPlannedStationManager) renderPlannedStationManager();
  else if (selectedStationManagerId) renderStationManager();
}

function getStationManagerMembers(station: Station) {
  return selectStationTransferInfo(station.id)?.members as Station[] ?? [station];
}

/** 같은 이름으로 가까이 있는 두 역을 환승역 하나로 묶는다. 이름은 환승역 규칙으로 하나가 된다. */
function connectStationsAsTransfer(station: Station, target: Station) {
  const connectedLineCount = new Set([...station.connectedRouteIds, ...target.connectedRouteIds]).size;
  if (connectedLineCount <= 1 || station.transferGroupId || target.transferGroupId) {
    showToast("이 두 역은 환승역으로 묶을 수 없습니다.");
    return;
  }
  pushHistory();
  createTransferGroup([station.id, target.id], false);
  redoStack = [];
  requestStateSave();
  const name = networkState.stations.find((item) => item.id === station.id)?.name ?? station.name;
  renderStationManager();
  requestUpdate("network-structure", station.id);
  showToast(`가까운 두 역을 ${name}역 환승역으로 묶었습니다.`);
  playFeedback("confirm");
}

function renderStationManager() {
  const station = networkState.stations.find((item) => item.id === selectedStationManagerId);
  if (!station || !stationPanel) {
    closeStationManager();
    return;
  }
  const transferInfo = selectStationTransferInfo(station.id);
  const members = transferInfo?.members as Station[] ?? [station];
  const memberStatistics = members.map(calculateStationStatistics);
  const statistics = {
    boardings: memberStatistics.reduce((sum, item) => sum + item.boardings, 0),
    transferPassengers: transferInfo?.transferPassengers ?? 0,
    crowding: memberStatistics.reduce((sum, item) => sum + item.crowding, 0) / members.length,
    waitMin: memberStatistics.reduce((sum, item) => sum + item.waitMin, 0) / members.length,
    growth: memberStatistics.reduce((sum, item) => sum + item.growth, 0) / members.length,
    potentialDemand: memberStatistics.reduce((sum, item) => sum + item.potentialDemand, 0),
    realizedDemand: memberStatistics.reduce((sum, item) => sum + item.realizedDemand, 0),
  };
  const transfer = transferInfo?.transferLinks[0];
  const routesForStation = transferInfo?.connectedLines ?? [];
  const operational = members.every((item) => isStationOperational(item.id));
  const stationName = transferInfo?.stationName || station.name;
  const combinedDemand = statistics.realizedDemand;
  const captureRate = statistics.potentialDemand > 0 ? combinedDemand / statistics.potentialDemand : 0;
  const reasonEntries = [
    ...memberStatistics.flatMap((item) => item.positiveReasons.map((reason) => ({ reason, positive: true }))),
    ...memberStatistics.flatMap((item) => item.negativeReasons.map((reason) => ({ reason, positive: false }))),
  ].filter((entry, index, source) => source.findIndex((candidate) => candidate.reason === entry.reason) === index).slice(0, 3);
  const trend = statistics.growth > 0.003 ? "상승" : statistics.growth < -0.003 ? "하락" : "유지";
  const growth = statistics.growth >= 0.03 ? `+${Math.round(statistics.growth * 100)}%` : `${Math.round(statistics.growth * 100)}%`;
  stationPanel.renderView({
    entityId: station.id,
    nameCandidates: stationNamingFlow.nameCandidatesFor(station.id),
    nameConflict: stationNamingFlow.describeNameConflict(station),
    title: stationName,
    name: stationName,
    status: operational ? "operational" : "building",
    statusLabel: operational ? "운영 중" : "공사·설치 중",
    metrics: [
      { label: "일일 승하차", value: `${statistics.boardings.toLocaleString("ko-KR")}명` },
      { label: "지역 잠재 수요", value: `${statistics.potentialDemand.toLocaleString("ko-KR")}명` },
      { label: "실제 일간 이용객", value: `${combinedDemand.toLocaleString("ko-KR")}명` },
      { label: "철도 이용 전환율", value: `${Math.round(captureRate * 100)}%` },
      { label: "환승 승객", value: `${statistics.transferPassengers.toLocaleString("ko-KR")}명` },
      { label: "혼잡도", value: statistics.crowding > 0 ? `${Math.round(statistics.crowding * 100)}%` : "-" },
      { label: "평균 대기", value: statistics.waitMin > 0 ? `${statistics.waitMin.toFixed(1)}분` : "-" },
      { label: "전일 대비", value: growth, tone: statistics.growth < 0 ? "down" : "up" },
      { label: "현재 추세", value: trend, tone: statistics.growth < 0 ? "down" : "up" },
    ],
    reasons: reasonEntries.map((entry) => ({ text: entry.reason, positive: entry.positive })),
    reasonsNote: "서비스 조건이 안정적입니다.",
    routes: routesForStation.map((route) => ({ name: route.name, color: route.color, status: formatTransferRouteStatus(route) })),
    transferKind: transferInfo?.isTransfer ? "환승역" : "일반역",
    transfer: transferInfo?.isTransfer ? {
      metrics: [
        { label: "평균 환승시간", value: `${transferInfo.transferTimeMin.toFixed(1)}분` },
        { label: "환승저항", value: formatTransferResistance(transferInfo.transferResistance) },
        { label: "일간 환승객", value: `${Math.round(transferInfo.transferPassengers).toLocaleString("ko-KR")}명` },
        { label: "환승 혼잡도", value: `${Math.round(transferInfo.transferCrowding * 100)}%` },
      ],
      notes: [`${transferInfo.automatic === true ? "자동 생성 환승" : transferInfo.automatic === false ? "사용자 지정 환승" : "동일 역 노선 환승"} · ${formatTransferOperationalStatus(transferInfo.operationalStatus)}`],
      pairs: transferInfo.transferPairs.map(([firstId, secondId]) => {
        const first = transferInfo.connectedLines.find((route) => route.id === firstId);
        const second = transferInfo.connectedLines.find((route) => route.id === secondId);
        return `${first?.name ?? firstId} ↔ ${second?.name ?? secondId}`;
      }),
      warning: transferInfo.integrityIssues.length > 0 ? `연결 데이터 점검 필요 · ${transferInfo.integrityIssues.length}건` : undefined,
    } : undefined,
    transferNote: "현재 연결된 환승 시설이 없습니다.",
    dangerTitle: transfer ? "환승역 전체 철거" : "역 철거",
    dangerDescription: transfer ? `${members.length}개 노선 역을 하나의 환승역으로 함께 철거합니다.` : "이 역과 관련된 운행·환승 참조를 정리합니다.",
    dangerAction: transfer ? "환승역 철거" : "역 철거",
  }, handleStationManagerClick);
}

function renderPlannedStationManager() {
  const selection = selectedPlannedStationManager;
  const plan = selection ? constructionState.plans.find((item) => item.id === selection.planId && item.cityId === metaState.current.cityId) : undefined;
  const station = plan?.stations.find((item) => item.id === selection?.stationId && !item.completed);
  if (!plan || !station || !stationPanel) {
    closeStationManager();
    return;
  }
  const plannedRoutes = station.plannedRouteIds
    .map((routeId) => plan.routes.find((route) => route.id === routeId))
    .filter(Boolean) as PlannedRoute[];
  const actualRoutes = station.actualRouteIds
    .map((routeId) => networkState.routes.find((route) => route.id === routeId))
    .filter(Boolean) as RouteLine[];
  const transferCount = plan.transfers.filter((transfer) => !transfer.completed && transfer.stationIds.includes(station.id)).length;
  stationPanel.renderView({
    entityId: `planned-station:${plan.id}:${station.id}`,
    nameCandidates: stationNamingFlow.nameCandidatesFor(`planned-station:${plan.id}:${station.id}`),
    title: station.name,
    name: station.name,
    status: "planned",
    statusLabel: "계획 중",
    metrics: [
      { label: "예상 수요", value: `${station.expectedDemand.toLocaleString("ko-KR")}명` },
      { label: "계획 노선", value: `${plannedRoutes.length}개` },
      { label: "기존 연결 노선", value: `${actualRoutes.length}개` },
    ],
    reasons: [],
    reasonsNote: `계획안 · ${plan.name}. 운영 통계는 건설 후 생성됩니다.`,
    routes: [
      ...plannedRoutes.map((route) => ({ name: route.name, color: route.color, status: "계획 노선" })),
      ...actualRoutes.map((route) => ({ name: route.name, color: route.color, status: "기존 노선" })),
    ],
    transferKind: transferCount > 0 ? "예정 환승" : "없음",
    transferNote: transferCount > 0 ? `이 역을 포함한 환승 계획 ${transferCount}건` : "현재 연결된 환승 계획이 없습니다.",
    dangerTitle: "계획역 삭제",
    dangerDescription: "이 계획역만 삭제하며 연결된 계획 노선과 다른 시설은 유지합니다.",
    dangerAction: "계획역 삭제",
    dangerActionId: "delete-planned",
  }, handleStationManagerClick);
}

function selectStationTransferInfo(stationId: string) {
  return getStationTransferInfo({
    stationId,
    stations: [...networkState.stations],
    routes: networkState.routes.map((route) => ({
      id: route.id,
      name: route.name,
      color: route.color,
      operational: isRouteOperational(route.id),
      paused: Boolean(route.operationPaused),
      underConstruction: !isRouteOperational(route.id) || route.visibility === "planning",
    })),
    transfers: [...networkState.transfers],
    passengerGroups: [...demandState.passengerGroups],
  });
}

function formatTransferRouteStatus(route: { operational: boolean; paused: boolean; underConstruction: boolean }) {
  if (route.underConstruction) return "공사 중";
  if (route.paused) return "운행 중지";
  return route.operational ? "운행 중" : "폐쇄";
}

function formatTransferResistance(value: number) {
  const label = value < 25 ? "낮음" : value < 55 ? "보통" : "높음";
  return `${label} · ${value.toFixed(1)}`;
}

function formatTransferOperationalStatus(status: "operational" | "partial" | "closed" | "invalid") {
  return {
    operational: "모든 환승 경로 운영 중",
    partial: "일부 노선 공사·운행 중지",
    closed: "환승 경로 이용 불가",
    invalid: "연결 데이터 불일치",
  }[status];
}

// 역 이름은 저장 버튼 없이 바로 반영한다: 엔터(입력 마침)나 칸에서 벗어날 때(change) 저장.
document.addEventListener("change", (event) => {
  if ((event.target as HTMLElement | null)?.id === "stationManagerName") {
    handleStationManagerClick(event, "save-name");
    stationNamingFlow.flushPendingNameConflict();
  }
});

function handleStationManagerClick(event: Event, forcedAction?: string) {
  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-station-manager-action]");
  let action = forcedAction ?? target?.dataset.stationManagerAction;
  if (!action) return;
  // 이름 후보 접기·펼치기: 높이를 부드럽게 바꾸고, 다시 그릴 때를 위해 상태를 기억한다.
  if (action === "toggle-name-candidates") {
    event.preventDefault();
    const details = target?.closest("details");
    if (!details) return;
    animateHeightChange(details, () => { details.open = !details.open; });
    stationNamingFlow.setNameCandidatesCollapsed(!details.open);
    return;
  }
  // 이름 후보를 누르면 그 이름을 칸에 넣고 저장과 같게 처리한다.
  if (action === "pick-name") {
    const input = document.querySelector<HTMLInputElement>("#stationManagerName");
    if (!input || !target?.dataset.name) return;
    input.value = target.dataset.name;
    action = "save-name";
  }
  // 같은 이름 알림의 "이름 바꾸기": 이름 칸으로 초점을 옮겨 바로 고쳐 쓰게 한다.
  if (action === "focus-name") {
    const input = document.querySelector<HTMLInputElement>("#stationManagerName");
    input?.focus();
    input?.select();
    return;
  }
  if (selectedPlannedStationManager) {
    const { planId, stationId } = selectedPlannedStationManager;
    const plan = constructionState.plans.find((item) => item.id === planId && item.cityId === metaState.current.cityId);
    const station = plan?.stations.find((item) => item.id === stationId && !item.completed);
    if (!plan || !station) return;
    if (action === "load-name-candidates") {
      void stationNamingFlow.loadNameCandidates(`planned-station:${plan.id}:${station.id}`, station.position);
      return;
    }
    if (action === "save-name") {
      // 계획 역 이름: 기획안에만 바꾸고, 착공·완공 때 이 이름이 실제 역으로 이어진다.
      const nameInput = document.querySelector<HTMLInputElement>("#stationManagerName");
      const name = nameInput?.value.trim();
      if (!name) {
        showToast("역 이름을 입력해 주세요.");
        if (nameInput) nameInput.value = station.name;
        return;
      }
      if (name === station.name) return;
      pushHistory();
      updatePlan(plan.id, (item) => ({
        ...item,
        stations: item.stations.map((asset) => asset.id === station.id ? { ...asset, name } : asset),
      }));
      redoStack = [];
      requestStateSave();
      renderPlannedStationManager();
      requestUpdate("blueprint-preview");
      showToast("계획 역 이름을 저장했습니다.");
      return;
    }
    if (action !== "delete-planned") return;
    openDecisionDialog(
      `“${station.name}” 계획역을 삭제할까요?`,
      "이 계획역만 삭제하며 연결된 계획 노선과 다른 시설은 유지합니다. 계획 환승 연결이 있으면 함께 정리됩니다.",
      "계획역 삭제",
      () => {
        closeStationManager();
        deletePlannedStation(plan.id, station.id);
      },
    );
    return;
  }
  if (!selectedStationManagerId) return;
  const selectedStation = networkState.stations.find((station) => station.id === selectedStationManagerId);
  if (!selectedStation) return;
  // 이름 칸은 그려질 때의 역을 기억한다: 창이 다른 역으로 바뀌는 순간에도 엉뚱한 역을 바꾸지 않는다.
  const nameInput = document.querySelector<HTMLInputElement>("#stationManagerName");
  const nameStationId = nameInput?.dataset.stationId;
  const renameStation = (nameStationId && networkState.stations.find((station) => station.id === nameStationId)) || selectedStation;
  // 같은 이름 알림의 "환승역으로 지정": 가장 가까운 같은 이름 역과 이 역을 환승역으로 묶는다.
  if (action === "make-transfer") {
    const targetStationId = target?.dataset.targetStationId;
    if (targetStationId) stationNamingFlow.makeTransfer(selectedStation, targetStationId);
    return;
  }
  if (action === "load-name-candidates") {
    void stationNamingFlow.loadNameCandidates(selectedStation.id, selectedStation.position);
    return;
  }
  if (action === "delete") {
    const members = getStationManagerMembers(selectedStation);
    const routeNames = Array.from(new Set(members.flatMap((station) => station.connectedRouteIds)))
      .map((id) => networkState.routes.find((route) => route.id === id)?.name)
      .filter(Boolean);
    openDecisionDialog(
      `“${selectedStation.name}” ${members.length > 1 ? "환승역" : "역"}을 철거할까요?`,
      `${members.length > 1 ? `관리상 하나로 묶인 역 ${members.length}개를 함께 철거합니다.` : "역을 철거하고 관련 참조를 정리합니다."}${routeNames.length > 0 ? ` 영향 노선: ${routeNames.join(", ")}.` : ""}`,
      members.length > 1 ? "환승역 철거" : "역 철거",
      () => {
        closeStationManager();
        demolishStations(members.map((station) => station.id));
      },
    );
    return;
  }
  if (action !== "save-name") return;
  const input = nameInput;
  const name = input?.value.trim();
  if (!name) {
    showToast("역 이름을 입력해 주세요.");
    if (input) input.value = renameStation.name;
    return;
  }
  if (name === renameStation.name) return;
  const memberIds = new Set(getStationManagerMembers(renameStation).map((station) => station.id));
  networkState.stations = networkState.stations.map((station) => memberIds.has(station.id) ? { ...station, name } : station);
  selectedStationManagerId = renameStation.id;
  requestStateSave();
  renderStationManager();
  requestUpdate("station-label", renameStation.id);
  showToast("역 이름을 저장했습니다.");
}

function demolishDepots(depotIdsToRemove: string[]) {
  const removedIds = new Set(depotIdsToRemove);
  if (removedIds.size === 0) return;
  pushHistory();
  networkState.depots = networkState.depots.filter((depot) => !removedIds.has(depot.id));
  constructionState.replaceProjects(constructionState.projects
    .map((project) => ({ ...project, depotIds: project.depotIds.filter((id) => !removedIds.has(id)) }))
    .filter((project) => project.routeIds.length > 0 || project.stationIds.length > 0 || project.depotIds.length > 0));
  redoStack = [];
  requestStateSave("immediate");
  // 지도 위 기지 면과, 그 기지 수용량에 기대던 노선 운행·수송력을 다시 그린다.
  requestUpdate("network-structure", selectedRouteId ?? undefined);
  requestUpdate("blueprint-preview", selectedRouteId ?? undefined);
  showToast(`${removedIds.size}개 차량기지를 철거했습니다.`);
  playFeedback("demolish");
}

function renderStatisticsScreen() {
  const city = cityConfigs[metaState.current.cityId];
  setText(statisticsNetworkTitle, getNetworkTitle());
  setText(statisticsCityLabel, city.name);
  setText(
    statisticsSaveMeta,
    `${metaState.current.slotName} · ${metaState.current.mode === "sandbox" ? "샌드박스" : "커리어"} · ${difficultyConfigs[metaState.current.difficulty].label} · 플레이 ${formatPlayTime(metaState.current.playTimeSeconds ?? 0)}`,
  );
  if (networkTitleInput && document.activeElement !== networkTitleInput) networkTitleInput.value = metaState.current.networkTitle ?? "";
  statisticsTabs.forEach((button) => {
    const active = button.dataset.statisticsTab === activeStatisticsTab;
    button.setAttribute("aria-pressed", String(active));
  });
  syncWorkspaceClocks();
  if (!operationsPanel) return;
  const html =
    activeStatisticsTab === "routes"
      ? renderRouteStatistics()
      : activeStatisticsTab === "stations"
        ? renderStationStatistics()
        : activeStatisticsTab === "city"
          ? renderCityStatistics()
          : renderOverviewStatistics();
  operationsPanel.render(html, handleStatisticsClick);
}

function renderOverviewStatistics() {
  const finances = calculateNetworkFinancials();
  const totalSets = operationsState.fleets.reduce((sum, fleet) => sum + fleet.sets, 0);
  const totalLength = networkState.routes.reduce((sum, route) => sum + route.lengthKm, 0);
  const transferStationIds = new Set(networkState.transfers.flatMap((transfer) => transfer.stationIds));
  const previous = financeState.statistics.dailyRecords.at(-2);
  const latest = financeState.statistics.dailyRecords.at(-1);
  const passengerChange = latest && previous && previous.passengers > 0 ? (latest.passengers / previous.passengers - 1) * 100 : null;
  const profitChange = latest && previous && Math.abs(previous.revenue - previous.expenses) > 0 ? ((latest.revenue - latest.expenses) / Math.abs(previous.revenue - previous.expenses) - 1) * 100 : null;
  const dailyNet = finances.dailyRevenue - finances.dailyExpenses;
  const rows = [
    ["현재 자금", formatCash(financeState.economy.cash), null],
    ["총자산", formatCost(finances.assets), null],
    ["총부채", formatCost(finances.liabilities), null],
    ["대출 상환액", `${formatCost(financeState.statistics.totalLoanRepaid)} 누적`, null],
    ["일간 수익", formatCost(finances.dailyRevenue), null],
    ["그중 부대 수입(상가·광고)", formatCost((finances.dailyRevenue * ancillaryRevenueShare) / (1 + ancillaryRevenueShare)), null],
    ["일간 지출", formatCost(finances.dailyExpenses), null],
    ["월간 수익", formatCost(finances.monthlyRevenue), null],
    ["월간 지출", formatCost(finances.monthlyExpenses), null],
    ["순이익", formatSignedCost(dailyNet), profitChange],
    ["누적 승객", `${financeState.statistics.totalPassengers.toLocaleString("ko-KR")}명`, passengerChange],
    ["시민 만족도", `${financeState.economy.satisfaction}점`, null],
    ["대중교통 이용률", `${Math.round(finances.transitShare * 100)}%`, null],
  ] as Array<[string, string, number | null]>;
  return `<div class="game-stats__page">
    <section class="game-stats__lead">
      <div class="game-stats__lead-figure">
        <span class="dg-panel__section-label">오늘의 순이익</span>
        <strong class="game-stats__big${dailyNet < 0 ? " dg-row__value--danger" : ""}">${dailyNet < 0 ? "▼ " : ""}${formatSignedCost(dailyNet)}</strong>
        <span class="game-inspector__note">수익 ${formatCost(finances.dailyRevenue)} · 지출 ${formatCost(finances.dailyExpenses)}</span>
      </div>
      ${renderMiniTrend(financeState.statistics.dailyRecords.slice(-14).map((item) => item.revenue - item.expenses), "최근 14일 순이익")}
    </section>
    <section class="game-stats__section">
      <h3 class="dg-panel__section-label">운영 핵심 지표 <span class="game-inspector__section-meta">최근 변화가 있는 값만 증감률 표시</span></h3>
      <div class="game-stats__rows">${rows.map(([label, value, change]) => renderMetricCard(label, value, change)).join("")}</div>
    </section>
    <details class="game-fold game-stats__section">
      <summary class="game-fold__summary"><span class="dg-panel__section-label">철도망 규모</span></summary>
      <div class="game-stats__rows">
        ${renderMetricCard("보유 열차", `${totalSets}편성`, null)}
        ${renderMetricCard("총 노선 길이", `${totalLength.toFixed(1)}km`, null)}
        ${renderMetricCard("노선", `${networkState.routes.length}개`, null)}
        ${renderMetricCard("역", `${networkState.stations.length}개`, null)}
        ${renderMetricCard("환승역", `${transferStationIds.size}개`, null)}
        ${renderMetricCard("차량기지", `${networkState.depots.length}개`, null)}
      </div>
    </details>
    <section class="game-stats__section">
      <h3 class="dg-panel__section-label">세이브 정보</h3>
      <div class="game-stats__rows">
        ${renderMetricCard("세이브 이름", metaState.current.slotName, null)}
        ${renderMetricCard("게임 설정", `${metaState.current.mode === "sandbox" ? "샌드박스" : "커리어"} · ${difficultyConfigs[metaState.current.difficulty].label}`, null)}
        ${renderMetricCard("현재 도시", cityConfigs[metaState.current.cityId].name, null)}
        ${renderMetricCard("생성 날짜", formatDate(metaState.current.createdAt), null)}
        ${renderMetricCard("마지막 플레이", formatDate(metaState.current.updatedAt, true), null)}
        ${renderMetricCard("플레이 시간", formatPlayTime(metaState.current.playTimeSeconds ?? 0), null)}
      </div>
    </section>
  </div>`;
}

function renderRouteStatistics() {
  if (networkState.routes.length === 0) return renderStatisticsEmpty("노선 통계가 없습니다", "노선을 건설하면 승객과 수익, 배차 통계가 표시됩니다.");
  if (!networkState.routes.some((route) => route.id === selectedStatisticsRouteId)) selectedStatisticsRouteId = networkState.routes[0].id;
  const routeStats = networkState.routes.map(calculateRouteStatistics);
  const selected = routeStats.find((item) => item.route.id === selectedStatisticsRouteId)!;
  return `<div class="game-stats__split">
    <nav class="game-stats__list" aria-label="노선 목록">
      ${routeStats.map((item) => `<button type="button" class="game-route-item" data-stat-route="${item.route.id}" aria-pressed="${item.route.id === selected.route.id}">
        ${lineMarkHtml(item.route, "sm")}<span class="game-route-item__text"><strong>${escapeHtml(item.route.name)}</strong><small>${item.passengers.toLocaleString("ko-KR")}명 · ${formatSignedCost(item.netProfit)}</small></span>
      </button>`).join("")}
    </nav>
    <article class="game-stats__detail">
      <header class="game-stats__detail-head">${lineMarkHtml(selected.route, "lg")}<h3>${escapeHtml(selected.route.name)}</h3><button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-focus-route="${selected.route.id}">지도에서 보기</button></header>
      <div class="game-stats__rows">
        ${renderMetricCard("승객 수", `${selected.passengers.toLocaleString("ko-KR")}명`, null)}
        ${renderMetricCard("운임 수익", formatCost(selected.fareRevenue), null)}
        ${renderMetricCard("유지비", formatCost(selected.maintenance), null)}
        ${renderMetricCard("순이익", formatSignedCost(selected.netProfit), null)}
        ${renderMetricCard("혼잡도", `${Math.round(selected.operation.crowding * 100)}%`, null)}
        ${renderMetricCard("평균 대기", selected.operation.waitMin > 0 ? `${selected.operation.waitMin.toFixed(1)}분` : "-", null)}
        ${renderMetricCard("평균 이동", `${selected.averageTravelTime.toFixed(1)}분`, null)}
        ${renderMetricCard("시민 만족도", `${Math.round(selected.satisfaction)}점`, null)}
        ${renderMetricCard("열차 편성", `${selected.sets}편성`, null)}
        ${renderMetricCard("배차 간격", selected.operation.headwayMin > 0 ? `${selected.operation.headwayMin.toFixed(1)}분` : "-", null)}
        ${renderMetricCard("급행 이용률", `${Math.round(selected.expressUsage * 100)}%`, null, true)}
        ${renderMetricCard("기지 사용률", selected.depotCapacity > 0 ? `${Math.round(selected.depotUsage * 100)}%` : "미연결", null)}
      </div>
      ${renderProgressComparison([
        ["혼잡도", selected.operation.crowding, 1.4],
        ["기지 사용률", selected.depotUsage, 1],
        ["급행 이용률", selected.expressUsage, 1],
      ])}
    </article>
  </div>`;
}

function renderStationStatistics() {
  if (networkState.stations.length === 0) return renderStatisticsEmpty("역 통계가 없습니다", "역을 설치하면 승하차와 시간대별 이용량이 표시됩니다.");
  if (!networkState.stations.some((station) => station.id === selectedStatisticsStationId)) selectedStatisticsStationId = [...networkState.stations].sort((a, b) => b.demand - a.demand)[0].id;
  const ranked = [...networkState.stations].map(calculateStationStatistics).sort((a, b) => b.boardings - a.boardings);
  const selected = ranked.find((item) => item.station.id === selectedStatisticsStationId)!;
  const maxHourly = Math.max(1, ...selected.hourly.map((item) => item.passengers));
  const trendLabel = selected.trend === "rising" ? "상승" : selected.trend === "falling" ? "하락" : "유지";
  return `<div class="game-stats__split">
    <nav class="game-stats__list" aria-label="역 목록 (승하차 순)">
      ${ranked.map((item, index) => `<button type="button" class="game-route-item" data-stat-station="${item.station.id}" aria-pressed="${item.station.id === selected.station.id}">
        <span class="game-stats__rank" aria-hidden="true">${index + 1}</span><span class="game-route-item__text"><strong>${escapeHtml(item.station.name)}</strong><small>${item.boardings.toLocaleString("ko-KR")}명 · ${item.station.connectedRouteIds.length}개 노선</small></span>
      </button>`).join("")}
    </nav>
    <article class="game-stats__detail">
      <header class="game-stats__detail-head"><h3>${escapeHtml(selected.station.name)}</h3><button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-focus-station="${selected.station.id}">지도에서 보기</button></header>
      <div class="game-stats__rows">
        ${renderMetricCard("승하차 인원", `${selected.boardings.toLocaleString("ko-KR")}명`, null)}
        ${renderMetricCard("환승 인원", `${selected.transferPassengers.toLocaleString("ko-KR")}명`, null)}
        ${renderMetricCard("혼잡도", `${Math.round(selected.crowding * 100)}%`, null)}
        ${renderMetricCard("지역 잠재 수요", `${selected.potentialDemand.toLocaleString("ko-KR")}명`, null, true)}
        ${renderMetricCard("실제 일간 이용객", `${selected.realizedDemand.toLocaleString("ko-KR")}명`, null)}
        ${renderMetricCard("철도 이용 전환율", `${Math.round(selected.captureRate * 100)}%`, null)}
        ${renderMetricCard("연결 노선", `${selected.station.connectedRouteIds.length}개`, null)}
        ${renderMetricCard("평균 대기", selected.waitMin > 0 ? `${selected.waitMin.toFixed(1)}분` : "-", null)}
        ${renderMetricCard("전일 대비", `${selected.growth >= 0 ? "+" : ""}${(selected.growth * 100).toFixed(1)}%`, selected.growth * 100)}
        ${renderMetricCard("현재 추세", trendLabel, selected.growth * 100)}
      </div>
      <section class="game-stats__section">
        <h3 class="dg-panel__section-label">시간대별 이용량 <span class="game-inspector__section-meta">현재 일 수요 기반 추정</span></h3>
        <div class="game-stats__hourly" role="img" aria-label="시간대별 이용량 막대 그래프">${selected.hourly.map((item) => `<i style="height:${Math.max(3, (item.passengers / maxHourly) * 100)}%" title="${item.hour}시 ${item.passengers.toLocaleString("ko-KR")}명"><span>${item.hour % 3 === 0 ? item.hour : ""}</span></i>`).join("")}</div>
      </section>
      <section class="game-stats__section">
        <h3 class="dg-panel__section-label">연결 노선</h3>
        <div class="game-stats__chips">${selected.station.connectedRouteIds.map((id) => {
          const route = networkState.routes.find((item) => item.id === id);
          return route ? `<button class="dg-btn dg-btn--quiet dg-btn--compact" type="button" data-focus-route="${route.id}">${lineMarkHtml(route, "sm")}${escapeHtml(route.name)}</button>` : "";
        }).join("")}</div>
      </section>
    </article>
  </div>`;
}

function renderCityStatistics() {
  const finances = calculateNetworkFinancials();
  const city = cityConfigs[metaState.current.cityId];
  const center = L.latLng(city.center);
  const oldSnapshot = [...analysisStateOwner.current.demandHistory].reverse().find((snapshot) => snapshot.day <= analysisStateOwner.current.dayIndex - 7);
  const regions = [
    { key: "nw", label: "북서", current: 0, previous: 0 },
    { key: "ne", label: "북동", current: 0, previous: 0 },
    { key: "sw", label: "남서", current: 0, previous: 0 },
    { key: "se", label: "남동", current: 0, previous: 0 },
  ];
  for (const station of networkState.stations) {
    const north = station.position[0] >= center.lat;
    const east = station.position[1] >= center.lng;
    const region = regions.find((item) => item.key === `${north ? "n" : "s"}${east ? "e" : "w"}`)!;
    region.current += station.demand;
    region.previous += oldSnapshot?.stationDemand[station.id] ?? station.demand;
  }
  const networkPotential = demandState.stationDemandStates.reduce((sum, state) => sum + state.potentialDemand, 0);
  const networkRealized = demandState.stationDemandStates.reduce((sum, state) => sum + state.realizedDemand, 0);
  const captureRate = networkPotential > 0 ? networkRealized / networkPotential : 0;
  const congested = networkState.stations
    .map(calculateStationStatistics)
    .filter((item) => item.crowding >= 0.9)
    .sort((a, b) => b.crowding - a.crowding)
    .slice(0, 4);
  const plannedCoverage = constructionState.plans.flatMap((plan) => plan.stations.filter((station) => !station.completed).map((station) => ({ ...station, planName: plan.name }))).slice(0, 4);
  const unlocked = metaState.current.unlockedCityIds.length;
  return `<div class="game-stats__page">
    <section class="game-stats__lead">
      <div class="game-stats__lead-figure">
        <span class="dg-panel__section-label">${escapeHtml(city.name)} 실제 철도 이용객</span>
        <strong class="game-stats__big">${networkRealized.toLocaleString("ko-KR")}명</strong>
        <span class="game-inspector__note">고정 지역 잠재 수요 ${networkPotential.toLocaleString("ko-KR")}명</span>
      </div>
      <div class="game-stats__rows game-stats__rows--single">
        ${renderMetricCard("대중교통 이용률", `${Math.round(finances.transitShare * 100)}%`, null)}
        ${renderMetricCard("시민 만족도", `${financeState.economy.satisfaction}점`, null)}
        ${renderMetricCard("철도 이용 전환율", `${Math.round(captureRate * 100)}%`, null, true)}
        ${renderMetricCard("해금 진행도", `${unlocked}/${Object.keys(cityConfigs).length}`, null)}
      </div>
    </section>
    <section class="game-stats__section">
      <h3 class="dg-panel__section-label">지역별 수요 변화 <span class="game-inspector__section-meta">최근 7일 기준</span></h3>
      <table class="dg-table">
        <thead><tr><th scope="col">지역</th><th scope="col" class="dg-num">역 수요</th><th scope="col" class="dg-num">7일 변화</th></tr></thead>
        <tbody>${regions.map((region) => {
          const change = region.previous > 0 ? (region.current / region.previous - 1) * 100 : 0;
          return `<tr><th scope="row">${region.label}</th><td class="dg-num">${region.current.toLocaleString("ko-KR")}</td><td class="dg-num ${change >= 0 ? "dg-row__value--ok" : "dg-row__value--danger"}">${change >= 0 ? "▲ +" : "▼ "}${change.toFixed(1)}%</td></tr>`;
        }).join("")}</tbody>
      </table>
    </section>
    <div class="game-stats__pair">
      <section class="game-stats__section">
        <h3 class="dg-panel__section-label">혼잡 지역</h3>
        ${congested.length > 0 ? congested.map((item) => `<button type="button" class="game-route-item" data-focus-station="${item.station.id}"><span class="game-route-item__text"><strong>${escapeHtml(item.station.name)}</strong><small>✕ 혼잡 ${Math.round(item.crowding * 100)}%</small></span></button>`).join("") : `<p class="game-inspector__note">현재 뚜렷한 혼잡 지역이 없습니다.</p>`}
      </section>
      <section class="game-stats__section">
        <h3 class="dg-panel__section-label">계획 노선 서비스 후보</h3>
        ${plannedCoverage.length > 0 ? plannedCoverage.map((item) => `<button type="button" class="game-route-item" data-open-plan="${escapeHtml(item.planName)}"><span class="game-route-item__text"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.planName)} · 예상 이용 수요 ${item.expectedDemand.toLocaleString("ko-KR")}</small></span></button>`).join("") : `<p class="game-inspector__note">현재 계획된 서비스 후보가 없습니다.</p>`}
      </section>
    </div>
  </div>`;
}

function handleStatisticsClick(event: Event) {
  const target = (event.target as HTMLElement).closest<HTMLElement>("button");
  if (!target) return;
  if (target.dataset.statRoute) {
    selectedStatisticsRouteId = target.dataset.statRoute;
    renderStatisticsScreen();
  } else if (target.dataset.statStation) {
    selectedStatisticsStationId = target.dataset.statStation;
    renderStatisticsScreen();
  } else if (target.dataset.focusRoute) {
    closeStatisticsScreen();
    selectRoute(target.dataset.focusRoute);
    showToast("선택한 노선을 지도에서 표시했습니다.");
  } else if (target.dataset.focusStation) {
    const station = networkState.stations.find((item) => item.id === target.dataset.focusStation);
    if (!station) return;
    closeStatisticsScreen();
    map.flyTo(L.latLng(station.position[0], station.position[1]), Math.max(15, map.getZoom()));
    requestUpdate("selection", station.id);
    showToast("선택한 역으로 이동했습니다.");
  } else if (target.dataset.openPlan) {
    activePlanId = constructionState.plans.find((plan) => plan.name === target.dataset.openPlan)?.id ?? activePlanId;
    closeStatisticsScreen();
    openPlanningDialog();
  }
}

/** 통계 지표 한 행. 증감은 색과 함께 ▲▼ 모양과 수치로 표시한다. */
function renderMetricCard(label: string, value: string, change: number | null, estimated = false) {
  const changeMarkup =
    change === null || !Number.isFinite(change)
      ? ""
      : Math.abs(change) < 0.05
        ? `<small class="game-stats__change">변화 없음</small>`
        : `<small class="game-stats__change ${change >= 0 ? "dg-row__value--ok" : "dg-row__value--danger"}">${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}%</small>`;
  return `<div class="dg-row"><span class="dg-row__label">${escapeHtml(label)}${estimated ? ` <small class="game-inspector__muted">추정</small>` : ""}</span><span class="dg-row__value">${escapeHtml(value)}${changeMarkup}</span></div>`;
}

function renderMiniTrend(values: number[], label: string) {
  if (values.length < 2) return `<div class="game-stats__trend" data-empty="true"><span class="dg-panel__section-label">${escapeHtml(label)}</span><span class="game-inspector__note">추세 수집 중</span></div>`;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(1, max - min);
  return `<div class="game-stats__trend"><span class="dg-panel__section-label">${escapeHtml(label)}</span><div class="game-stats__trend-bars" role="img" aria-label="${escapeHtml(label)} 막대 그래프">${values.map((value) => `<i style="height:${12 + ((value - min) / range) * 88}%" data-negative="${value < 0}"></i>`).join("")}</div></div>`;
}

function renderProgressComparison(items: Array<[string, number, number]>) {
  return `<section class="game-stats__section">${items.map(([label, value, max]) => `<div class="dg-row dg-row--meter"><span class="dg-row__label">${escapeHtml(label)}</span><span class="dg-meter"><span class="dg-meter__fill${value > max ? " dg-meter__fill--over" : ""}" style="width:${Math.min(100, Math.max(0, (value / max) * 100))}%"></span></span><span class="dg-row__value">${Math.round(value * 100)}%</span></div>`).join("")}</section>`;
}

function renderStatisticsEmpty(title: string, message: string) {
  return `<div class="game-stats__empty"><strong>${escapeHtml(title)}</strong><span class="game-inspector__note">${escapeHtml(message)}</span></div>`;
}

function weightedAverageSpeed(fleets: TrainFleet[]) {
  const totalSets = fleets.reduce((sum, fleet) => sum + fleet.sets, 0);
  if (totalSets === 0) return 32;
  return fleets.reduce((sum, fleet) => sum + trainCatalog[fleet.trainType].speedKmh * fleet.sets, 0) / totalSets;
}

function getExpressConfig(routeId: string): ExpressConfig {
  const existing = operationsState.expressConfigs.find((config) => config.routeId === routeId);
  if (existing) return existing;
  const routeStationIds = networkState.stations
    .filter((station) => station.connectedRouteIds.includes(routeId))
    .map((station) => station.id);
  const stopStationIds = normalizeServiceStops(routeStationIds, []);
  return {
    routeId,
    unlocked: false,
    enabled: false,
    stopStationIds,
    unlockCost: 18000,
    extraOperatingCost: 650,
  };
}

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function updateOperationHud() {
  const targetRoute = selectedRouteId ? networkState.routes.find((item) => item.id === selectedRouteId) : null;
  if (!targetRoute) {
    hudRenderer.updateMany({ headway: "-", crowding: "-", wait: "-" });
    return;
  }
  const operation = calculateRouteOperation(targetRoute.id);
  hudRenderer.updateMany({
    headway: operation.headwayMin > 0 ? `${operation.headwayMin.toFixed(1)}분` : "열차 없음",
    crowding: operation.hourlyCapacity > 0 ? `${Math.round(operation.crowding * 100)}%` : "-",
    wait: operation.waitMin > 0 ? `${operation.waitMin.toFixed(1)}분` : "-",
  });
}

/**
 * 역 수요를 출발-도착 승객 그룹으로 재구성한다.
 * 개별 승객을 시뮬레이션하지 않고 집단 단위로 계산해 노선 탐색 비용을 제한한다.
 */
function buildPassengerRoutingNetwork(): RoutingNetwork {
  const operationalStations = networkState.stations.filter((station) => isStationOperational(station.id));
  const services: RoutingNetwork["services"] = operationsState.services.flatMap((service) => {
    const ownerRoute = networkState.routes.find((route) => route.id === service.ownerRouteId);
    if (!ownerRoute || service.pathCoordinates.length < 2) return [];
    if (service.routeIds.some((id) => {
      const route = networkState.routes.find((item) => item.id === id);
      return !route || !isRouteOperational(id) || hasRouteGaps(route) || route.operationPaused || route.visibility === "planning";
    })) return [];
    const operation = getOperatingServiceOperation(service);
    const stopStationIds = service.stopStationIds.filter((id) => operationalStations.some((station) => station.id === id));
    if (!operation.enabled || operation.hourlyCapacity <= 0 || stopStationIds.length < 2) return [];
    return [{
      id: service.id,
      routeId: service.ownerRouteId,
      kind: "local" as const,
      paths: [{ id: service.pathOptionId || `${service.id}:path`, coordinates: service.pathCoordinates }],
      stopStationIds,
      speedKph: operation.averageSpeedKph,
      headwayMin: operation.headwayMin,
      crowding: congestionRuntimeState.routeCongestionSummaries.find((summary) => summary.routeId === service.ownerRouteId)?.representativeCrowding ?? 0,
    }];
  });
  return {
    stations: operationalStations.map((station) => ({
      id: station.id,
      position: station.position,
      routeIds: station.connectedRouteIds,
    })),
    services,
    transfers: networkState.transfers
      .map((transfer) => ({
        id: transfer.id,
        stationIds: transfer.stationIds.filter((id) => operationalStations.some((station) => station.id === id)),
        walkMin: transfer.transferTimeMin,
        resistance: transfer.resistance,
      }))
      .filter((transfer) => transfer.stationIds.length >= 2),
    physicalLinks: getCompletedPhysicalRoutingLinks(),
  };
}

function getCompletedPhysicalRoutingLinks() {
  return constructionState.plans
    .flatMap((plan) => plan.connections ?? [])
    .filter((connection) =>
      connection.status === "completed" &&
      Boolean(connection.appliedAt) &&
      connection.connectionType === "physical-track" &&
      Boolean(connection.sourceStationId && connection.targetStationId && connection.sourceLineId && connection.targetLineId),
    )
    .map((connection) => {
      const coordinates = connection.coordinates ?? [];
      const distanceKm = coordinates.length >= 2
        ? calculateLengthKmPrecise(coordinates.map((point) => L.latLng(point.lat, point.lng)))
        : 0.2;
      return {
        id: connection.id,
        sourceStationId: connection.sourceStationId!,
        targetStationId: connection.targetStationId!,
        sourceRouteId: connection.sourceLineId!,
        targetRouteId: connection.targetLineId!,
        travelMin: Math.max(0.5, (distanceKm / 35) * 60),
      };
    });
}

function buildLegacyPassengerRoutingNetwork(): RoutingNetwork {
  void buildLegacyPassengerRoutingNetwork;
  const operationalStations = networkState.stations.filter((station) => isStationOperational(station.id));
  const services = networkState.routes.flatMap((route) => {
    if (!isRouteOperational(route.id) || hasRouteGaps(route) || route.operationPaused || route.visibility === "planning") return [];
    const serviceOperations = getRouteServiceOperations(route.id);
    const routeStationIds = operationalStations.filter((station) => station.connectedRouteIds.includes(route.id)).map((station) => station.id);
    const paths = getRoutePaths(route).map((path, index) => ({
      id: `${route.id}:path:${index}`,
      coordinates: path.map((point) => [point.lat, point.lng] as [number, number]),
    }));
    const result: RoutingNetwork["services"] = [];
    for (const kind of ["local", "express"] as TransitServiceKind[]) {
      const serviceId = `${route.id}:${kind}`;
      const operation = kind === "local" ? serviceOperations.local : serviceOperations.express;
      if (!operation.enabled || operation.hourlyCapacity <= 0) continue;
      const stopStationIds = normalizeServiceStops(routeStationIds, operation.stopStationIds);
      if (stopStationIds.length < 2) continue;
      result.push({
        id: serviceId,
        routeId: route.id,
        kind,
        paths,
        stopStationIds,
        speedKph: operation.averageSpeedKph,
        headwayMin: operation.headwayMin,
        crowding: congestionRuntimeState.routeCongestionSummaries.find((summary) => summary.routeId === route.id)?.representativeCrowding ?? 0,
      });
    }
    return result;
  });
  return {
    stations: operationalStations.map((station) => ({
      id: station.id,
      position: station.position,
      routeIds: station.connectedRouteIds,
    })),
    services,
    transfers: networkState.transfers
      .map((transfer) => ({
        id: transfer.id,
        stationIds: transfer.stationIds.filter((id) => operationalStations.some((station) => station.id === id)),
        walkMin: transfer.transferTimeMin,
        resistance: transfer.resistance,
      }))
      .filter((transfer) => transfer.stationIds.length >= 2),
    physicalLinks: constructionState.plans
      .flatMap((plan) => plan.connections ?? [])
      .filter((connection) =>
        connection.status === "completed" &&
        Boolean(connection.appliedAt) &&
        connection.connectionType === "physical-track" &&
        Boolean(connection.sourceStationId && connection.targetStationId && connection.sourceLineId && connection.targetLineId),
      )
      .map((connection) => {
        const coordinates = connection.coordinates ?? [];
        const distanceKm = coordinates.length >= 2
          ? calculateLengthKmPrecise(coordinates.map((point) => L.latLng(point.lat, point.lng)))
          : 0.2;
        return {
          id: connection.id,
          sourceStationId: connection.sourceStationId!,
          targetStationId: connection.targetStationId!,
          sourceRouteId: connection.sourceLineId!,
          targetRouteId: connection.targetLineId!,
          travelMin: Math.max(0.5, (distanceKm / 35) * 60),
        };
      }),
  };
}

// Kept only to read pre-v5 saves while the new service model is active.
const legacyServiceCompatibility = { buildLegacyPassengerRoutingNetwork };
void legacyServiceCompatibility;

function getPassengerRouter() {
  const network = buildPassengerRoutingNetwork();
  const signature = buildNetworkSignature(network);
  if (!transitRouterCache.current || signature !== transitRouterCache.signature) {
    const router = new TransitRouter(network);
    transitRouterCache.set(router, signature);
  } else {
    transitRouterCache.current.updateOperatingState(network.services);
  }
  return transitRouterCache.current!;
}

function getDemandStationInputs() {
  const inputs = networkState.stations.map((station) => ({
    id: station.id,
    position: station.position,
    operational: isStationOperational(station.id),
    legacyDemand: station.realizedDemand ?? station.demand,
  }));
  return withStationProvinceDemandScope(inputs);
}

/**
 * 역마다 위치로 자료를 정한다. 도시 수요 그리드가 덮는 역은 도시 그리드, 그 밖은 전국 격자다.
 * 전국 격자를 아직 받는 중인 역은 받을 구역이 없어 수요가 0이고, 받은 뒤 다시 계산한다.
 * 다른 자료의 구역까지 받으면 한 역이 두 자료에서 수요를 받기 때문이다.
 */
function withStationProvinceDemandScope<T extends { position: [number, number] }>(
  inputs: T[],
): Array<T & { demandSourceScope: DemandSourceScope }> {
  const cityId = metaState.current.cityId;
  return inputs.map((input) => ({ ...input, demandSourceScope: demandSourceAt(cityId, input.position) }));
}

function getDemandEvents(): DemandEvent[] {
  return newsEventState.current
    .filter((event) => event.demandMultiplier !== 1)
    .map((event) => {
      const periods =
        event.kind === "concert" || event.kind === "sports" || event.kind === "festival"
          ? ["evening-peak" as const]
          : event.kind === "university"
            ? ["morning-peak" as const, "daytime" as const]
            : event.kind === "tourism" || event.kind === "commercial-growth" || event.kind === "new-town" || event.kind === "airport"
              ? ["daytime" as const, "evening-peak" as const]
              : event.kind === "exhibition"
                ? ["daytime" as const]
                : event.kind === "industrial" || event.kind === "bus-strike"
                  ? ["morning-peak" as const, "evening-peak" as const]
                  : undefined;
      return {
        id: event.id,
        kind: "temporary" as const,
        position: event.position,
        radiusM: 1_600,
        periods,
        multiplier: event.demandMultiplier,
        startsOnDay: event.startedDay,
        endsOnDay: event.startedDay + event.durationDays - 1,
      };
    });
}

function getPassengerDemandEventMultiplier(origin: Station, destination: Station, routeIds: string[]) {
  const period = getDemandPeriod(simulationRuntimeState.clockMinutes);
  const demandEventsById = new Map(getDemandEvents().map((event) => [event.id, event]));
  return getActiveNewsEvents().reduce((multiplier, event) => {
    const demandEvent = demandEventsById.get(event.id);
    if (demandEvent?.periods && !demandEvent.periods.includes(period)) return multiplier;
    const applies =
      event.relatedStationIds.length === 0 ||
      event.relatedStationIds.includes(origin.id) ||
      event.relatedStationIds.includes(destination.id) ||
      event.relatedRouteIds.some((routeId) => routeIds.includes(routeId));
    return applies ? multiplier * event.demandMultiplier : multiplier;
  }, 1);
}

function synchronizeStationDemandMirrors() {
  const stateByStation = new Map(demandState.stationDemandStates.map((state) => [state.stationId, state]));
  networkState.stations = networkState.stations.map((station) => {
    const state = stateByStation.get(station.id);
    if (!state) return station;
    return {
      ...station,
      demand: state.realizedDemand,
      potentialDemand: state.potentialDemand,
      realizedDemand: state.realizedDemand,
      transitCaptureRate: state.transitCaptureRate,
    };
  });
}

/**
 * 전국 격자가 맡는 역(도시 수요 그리드 밖)이 생기면 그 주변의 전국 인구 수요를 더한다.
 * 전국 격자는 그런 역이 처음 생길 때만 불러오고(확장 시점), 이미 넣은 구역은 다시 넣지 않는다.
 * 예전 세이브의 추정 구역이 닿는 역은 그 구역으로 수요를 받으므로(resolveDemandSourceScopes) 전국 격자를 더하지 않는다.
 */
function withStationProvinceDemandZones(
  inputs: ReturnType<typeof getDemandStationInputs>,
  zones: readonly DemandZone[],
): readonly DemandZone[] {
  const cityId = metaState.current.cityId;
  const nationalStations = resolveDemandSourceScopes(zones, inputs)
    .filter((station) => station.demandSourceScope === "national-grid")
    .map((station) => station.position);
  if (nationalStations.length === 0) {
    nationalDemandPending = false;
    return zones;
  }
  if (!isNationalPopulationReady()) {
    // 격자를 받는 동안 전국 역은 받을 구역이 없어 수요가 0이다. 받은 뒤 한 번 다시 계산한다.
    if (!nationalDemandPending) {
      nationalDemandPending = true;
      void loadNationalPopulationGrid().then(() => {
        nationalDemandPending = false;
        refreshDemandCatchments();
        requestUpdate("network-structure");
      }).catch((error) => {
        nationalDemandPending = false;
        console.warn("[regions] 전국 인구 격자를 불러오지 못했습니다", error);
      });
    }
    return zones;
  }
  const existing = new Set(zones.map((zone) => zone.id));
  const additions: DemandZone[] = [];
  for (const zone of createNationalDemandZonesForStations(cityId, nationalStations, cityConfigs[cityId].demandMultiplier)) {
    if (existing.has(zone.id)) continue;
    existing.add(zone.id);
    additions.push(zone);
  }
  return additions.length > 0 ? [...zones, ...additions] : zones;
}

let nationalDemandPending = false;

function refreshDemandCatchments() {
  const inputs = getDemandStationInputs();
  if (demandState.demandZones.length === 0) {
    demandState.demandZones = createRegionalDemandGrid(
      cityConfigs[metaState.current.cityId].center as [number, number],
      metaState.current.cityId,
      cityConfigs[metaState.current.cityId].demandMultiplier,
    );
  } else if (!demandState.demandZones.some((zone) => zone.id.startsWith(`demand-zone:${metaState.current.cityId}:`))) {
    // Legacy saves retain their inferred regional zones. Adjacent new stations
    // compete for these zones instead of creating another copy of demand.
    demandState.demandZones = createLegacyDemandZones(inputs, [...demandState.demandZones]);
  }
  demandState.demandZones = applyRealPopulationDensity(metaState.current.cityId, demandState.demandZones);
  demandState.demandZones = withStationProvinceDemandZones(inputs, demandState.demandZones);
  const allocation = allocateCatchmentDemand(
    [...demandState.demandZones],
    inputs,
    analysisStateOwner.current.dayIndex,
    getDemandPeriod(simulationRuntimeState.clockMinutes),
  );
  const existingByStation = new Map(demandState.stationDemandStates.map((state) => [state.stationId, state]));
  demandState.stationDemandStates = inputs.map((input) => {
    const existing = existingByStation.get(input.id);
    if (!existing) {
      const initial = createStationDemandState(
        { ...input, legacyDemand: Math.round((allocation.stationPotential.get(input.id) ?? 0) * 0.18) },
        allocation,
        analysisStateOwner.current.dayIndex,
      );
      return initial;
    }
    const potentialDemand = Math.max(0, Math.round(allocation.stationPotential.get(input.id) ?? 0));
    const realizedDemand = Math.min(potentialDemand, Math.max(0, existing.realizedDemand));
    return {
      ...existing,
      potentialDemand,
      realizedDemand,
      previousRealizedDemand: Math.min(potentialDemand, Math.max(0, existing.previousRealizedDemand)),
      transitCaptureRate: potentialDemand > 0 ? realizedDemand / potentialDemand : 0,
      catchmentWeight: allocation.stationCatchmentWeight.get(input.id) ?? 0,
      areaProfile: allocation.stationAreaProfile.get(input.id) ?? existing.areaProfile,
    };
  });
  synchronizeStationDemandMirrors();
  if (overlayState.population) updateDynamicLayers();
}

function buildDemandStructureFingerprint() {
  return JSON.stringify({
    stations: networkState.stations.map((station) => [
      station.id,
      station.position,
      station.connectedRouteIds,
      isStationOperational(station.id),
    ]),
    routes: networkState.routes.map((route) => [
      route.id,
      route.coordinates,
      route.disabledSegments,
      route.operationPaused,
      route.visibility,
      route.localServiceEnabled,
      route.expressServiceEnabled,
    ]),
    transfers: networkState.transfers.map((transfer) => [transfer.id, transfer.stationIds, transfer.resistance]),
    operatingServices: operationsState.services.map((service) => [service.id, service.ownerRouteId, service.routeIds, service.pathCoordinates, service.stopStationIds]),
  });
}

function buildDemandServiceFingerprint() {
  return JSON.stringify({
    fleets: operationsState.fleets.map((fleet) => [fleet.id, fleet.routeId, fleet.serviceId, fleet.sets, fleet.cars, fleet.trainType]),
    fare: financeState.economy.fare,
    events: getActiveNewsEvents().map((event) => [event.id, event.demandMultiplier]),
    period: getDemandPeriod(simulationRuntimeState.clockMinutes),
  });
}

function ensureDemandSimulation() {
  const structure = buildDemandStructureFingerprint();
  const service = buildDemandServiceFingerprint();
  const context = JSON.stringify({
    day: analysisStateOwner.current.dayIndex,
    period: getDemandPeriod(simulationRuntimeState.clockMinutes),
    events: getActiveNewsEvents().map((event) => [event.id, event.demandMultiplier]),
  });
  const structureChanged = structure !== demandRuntimeCache.structureSignature;
  const serviceChanged = service !== demandRuntimeCache.serviceSignature;
  const contextChanged = context !== demandRuntimeCache.contextSignature;
  if (!structureChanged && !serviceChanged && !contextChanged) return;
  if (structureChanged || contextChanged || demandState.stationDemandStates.length !== networkState.stations.length) refreshDemandCatchments();
  regeneratePassengerGroups();
  demandRuntimeCache.setStructureSignature(structure);
  demandRuntimeCache.setServiceSignature(service);
  demandRuntimeCache.setContextSignature(context);
}

function regeneratePassengerGroups() {
  const operationalStations = networkState.stations.filter((station) => isStationOperational(station.id));
  if (operationalStations.length < 2) {
    demandState.passengerGroups = [];
    congestionRuntimeState.reset();
    financeState.economy = { ...financeState.economy, demand: 0 };
    return;
  }
  const router = getPassengerRouter();
  const hour = Math.floor(simulationRuntimeState.clockMinutes / 60) % 24;
  const period = getDemandPeriod(simulationRuntimeState.clockMinutes);
  const stateByStation = new Map(demandState.stationDemandStates.map((state) => [state.stationId, state]));
  const origins = [...operationalStations].sort((a, b) => b.demand - a.demand);
  const destinationStations = operationalStations.map((station) => ({
    id: station.id,
    demand: stateByStation.get(station.id)?.potentialDemand ?? station.demand,
    position: station.position,
    accessibility: 0.72 + Math.min(1.4, station.connectedRouteIds.filter(isRouteOperational).length * 0.28),
    areaFactor: getDestinationPeriodMultiplier(stateByStation.get(station.id)?.areaProfile ?? "mixed", period),
  }));
  const stationById = new Map(operationalStations.map((station) => [station.id, station]));
  const groupsByOd = new Map<string, PassengerGroup>();
  for (const origin of origins) {
    const originDestination = destinationStations.find((station) => station.id === origin.id)!;
    const choices = selectPassengerDestinations(originDestination, destinationStations, {
      seed: `${metaState.current.slotId}:${analysisStateOwner.current.dayIndex}:${hour}`,
      maxDestinations: operationalStations.length > 150 ? 6 : 8,
      distanceKm: (from, to) => map.distance(L.latLng(...from.position), L.latLng(...to.position)) / 1000,
    });
    for (const choice of choices) {
      const destination = stationById.get(choice.destinationId);
      if (!destination) continue;
      const journey = router.findJourney(origin.id, destination.id);
      if (!journey) continue;
      const transferResistance = journey.transferStationIds.reduce((sum, stationId) => {
        const transfer = networkState.transfers.find((item) => item.stationIds.includes(stationId));
        return sum + (transfer?.resistance ?? 8);
      }, 0);
      const operationCrowding = journey.legs.length > 0
        ? journey.legs.reduce((sum, leg) => sum + (congestionRuntimeState.routeCongestionSummaries.find((item) => item.routeId === leg.routeId)?.representativeCrowding ?? 0), 0) / journey.legs.length
        : 0;
      const basePeople = Math.max(1, Math.round((stateByStation.get(origin.id)?.realizedDemand ?? origin.demand) * choice.share));
      const satisfaction = calculatePassengerSatisfaction(journey.waitTimeMin, operationCrowding, transferResistance, financeState.economy.fare);
      const activeDemand = Math.max(
        0,
        Math.round(basePeople * getPassengerDemandEventMultiplier(origin, destination, journey.routeIds)),
      );
      mergeOdPassengerGroup(groupsByOd, {
          id: `${origin.id}:${destination.id}`,
          originStationId: origin.id,
          destinationStationId: destination.id,
          people: basePeople,
          routeIds: journey.routeIds,
          distanceKm: Math.round(choice.distanceKm * 10) / 10,
          transferResistance,
          waitMin: journey.waitTimeMin,
          crowding: operationCrowding,
          satisfaction,
          activeDemand,
          journey,
        });
    }
  }
  demandState.passengerGroups = [...groupsByOd.values()];
  const forecast = calculateCurrentOperatingForecast();
  congestionRuntimeState.replace({ segmentCongestion: forecast.segmentCongestion, routeCongestionSummaries: forecast.routeSummaries });
  demandState.passengerGroups = demandState.passengerGroups.map((group, index) => ({
    ...group,
    crowding: forecast.groupMetrics[index]?.crowding ?? group.crowding,
    waitMin: forecast.groupMetrics[index]?.waitMin ?? group.waitMin,
    satisfaction: forecast.groupMetrics[index]?.satisfaction ?? group.satisfaction,
  }));
  financeState.economy = { ...financeState.economy, demand: forecast.demand, satisfaction: forecast.satisfaction };
}

function calculateCurrentOperatingForecast(
  fleetSource = operationsState.fleets,
  fare = financeState.economy.fare,
): OperatingForecast {
  return calculateOperatingForecastForGroups([...demandState.passengerGroups], fleetSource, fare);
}

function calculateOperatingForecastForGroups(
  groups: PassengerGroup[],
  fleetSource = operationsState.fleets,
  fare = financeState.economy.fare,
  hour = Math.floor(simulationRuntimeState.clockMinutes / 60) % 24,
): OperatingForecast {
  const hourlyDemandShare = hour >= 7 && hour <= 9 ? 0.105 : hour >= 17 && hour <= 19 ? 0.095 : 0.045;
  const forecast = calculateOperatingForecast({
    groups,
    capacities: getRoutingServiceCapacities(undefined, fleetSource),
    fare,
    maintenance: calculateDailyMaintenance(fleetSource),
    loanInterest: 0,
    loanPayment: 0,
    timeBand: `${String(hour).padStart(2, "0")}:00`,
    hourlyDemandShare,
    fallbackSatisfaction: financeState.economy.satisfaction,
    revenueScale: gameRevenueScale,
  });
  const maintenance = calculateDailyMaintenanceBreakdown(fleetSource);
  const preview = calculateDailySettlement({
    gameDay: analysisStateOwner.current.dayIndex + 1,
    gameMode: metaState.current.mode,
    currentMoney: financeState.economy.cash,
    fareRevenue: forecast.revenue,
    otherRevenue: calculateAncillaryRevenue(forecast.revenue),
    lineMaintenanceCost: maintenance.lines,
    stationMaintenanceCost: maintenance.stations,
    trainMaintenanceCost: maintenance.trains,
    depotMaintenanceCost: maintenance.depots,
    expressOperatingCost: maintenance.express,
    constructionCostDue: 0,
    demolitionCostDue: 0,
    reconstructionCostDue: 0,
    loans: loanState.current,
    eventEffects: [],
    bankruptcyRules: { limit: difficultyConfigs[metaState.current.difficulty].bankruptcyLimit },
  }, { preview: true });
  return { ...forecast, expenses: preview.expenses.total, netProfit: preview.netProfit };
}

function calculateStationServiceDemand(
  station: Station,
  fare = financeState.economy.fare,
  groupsSource = demandState.passengerGroups,
  fleetSource = operationsState.fleets,
): { captureRate: number; attractiveness: DemandAttractiveness } {
  const originGroups = groupsSource.filter((group) => group.originStationId === station.id && group.journey);
  const totalWeight = originGroups.reduce((sum, group) => sum + Math.max(1, group.activeDemand), 0);
  const weighted = (select: (group: PassengerGroup) => number, fallback: number) =>
    totalWeight > 0
      ? originGroups.reduce((sum, group) => sum + select(group) * Math.max(1, group.activeDemand), 0) / totalWeight
      : fallback;
  const routeOperations = station.connectedRouteIds.map((routeId) => calculateLegacyRouteOperation(routeId, fleetSource));
  const serviceAvailable =
    isStationOperational(station.id) &&
    routeOperations.some((operation) => operation.hourlyCapacity > 0 && isRouteOperational(operation.routeId));
  const operationalShare = station.connectedRouteIds.length > 0
    ? station.connectedRouteIds.filter(isRouteOperational).length / station.connectedRouteIds.length
    : 0;
  const expressUsed = originGroups.some((group) => group.journey?.legs.some((leg) => leg.serviceKind === "express"));
  return calculateTransitCaptureRate({
    hasAccessibleStation: isStationOperational(station.id),
    reachableDestinationShare: originGroups.length > 0 ? Math.min(1, 0.62 + originGroups.length * 0.045) : 0,
    averageWaitMin: weighted((group) => group.waitMin, serviceAvailable ? 12 : 30),
    averageTravelTimeMin: weighted((group) => group.journey?.totalTimeMin ?? 90, 90),
    averageTransfers: weighted((group) => group.journey?.transferCount ?? 3, 3),
    transferResistance: weighted((group) => group.transferResistance, 80),
    crowding: weighted((group) => group.crowding, serviceAvailable ? 1.2 : 2.4),
    fare,
    reliability: serviceAvailable ? Math.min(1, operationalShare * 0.9 + 0.1) : 0,
    satisfaction: weighted((group) => group.satisfaction, serviceAvailable ? financeState.economy.satisfaction : 10),
    expressTimeSaving: expressUsed ? 0.12 : 0,
    serviceAvailable,
  });
}

function calculateDemandResponsiveForecast(
  fleetSource = operationsState.fleets,
  fare = financeState.economy.fare,
  hour?: number,
): DemandResponsiveForecast {
  const capacityForecast = calculateOperatingForecastForGroups([...demandState.passengerGroups], fleetSource, fare, hour);
  const measuredGroups = demandState.passengerGroups.map((group, index) => ({
    ...group,
    crowding: capacityForecast.groupMetrics[index]?.crowding ?? group.crowding,
    waitMin: capacityForecast.groupMetrics[index]?.waitMin ?? group.waitMin,
    satisfaction: capacityForecast.groupMetrics[index]?.satisfaction ?? group.satisfaction,
  }));
  const projectedByStation = new Map<string, StationDemandState>();
  for (const station of networkState.stations) {
    const state = demandState.stationDemandStates.find((candidate) => candidate.stationId === station.id);
    if (!state) continue;
    const service = calculateStationServiceDemand(station, fare, measuredGroups, fleetSource);
    projectedByStation.set(station.id, previewStationDemand(state, service.captureRate));
  }
  const projectedGroups = demandState.passengerGroups.map((group) => {
    const current = demandState.stationDemandStates.find((state) => state.stationId === group.originStationId);
    const projected = projectedByStation.get(group.originStationId);
    const ratio = current && projected && current.realizedDemand > 0
      ? projected.realizedDemand / current.realizedDemand
      : 1;
    return { ...group, activeDemand: Math.max(0, Math.round(group.activeDemand * ratio)) };
  });
  const forecast = calculateOperatingForecastForGroups(projectedGroups, fleetSource, fare, hour);
  const totalPotential = [...projectedByStation.values()].reduce((sum, state) => sum + state.potentialDemand, 0);
  const totalRealized = [...projectedByStation.values()].reduce((sum, state) => sum + state.realizedDemand, 0);
  return {
    ...forecast,
    captureRate: totalPotential > 0 ? totalRealized / totalPotential : 0,
  };
}

/** 편성 배치 패널의 예상 캐시를 무효로 만드는 입력(날짜·수요·요금·노선/계통 경로)의 지문. */
function trainAllocationForecastVersion() {
  let demand = 0;
  for (const group of demandState.passengerGroups) demand += group.activeDemand + group.waitMin;
  let realized = 0;
  for (const state of demandState.stationDemandStates) realized += state.realizedDemand;
  const routes = networkState.routes.map((route) => `${route.id}:${route.lengthKm}:${route.operationPaused ? 1 : 0}:${route.visibility}`).join(",");
  const services = operationsState.services.map((service) => `${service.id}:${service.stopStationIds.join(".")}:${service.pathCoordinates.length}`).join(",");
  return [analysisStateOwner.current.dayIndex, financeState.economy.fare, demandState.passengerGroups.length, Math.round(demand), Math.round(realized), networkState.stations.length, routes, services].join("|");
}

function advanceDemandForGameDay(gameDay: number, fare = financeState.economy.fare) {
  refreshDemandCatchments();
  const stateByStation = new Map(demandState.stationDemandStates.map((state) => [state.stationId, state]));
  demandState.stationDemandStates = networkState.stations.map((station) => {
    const existing = stateByStation.get(station.id);
    if (!existing) {
      const allocation = allocateCatchmentDemand(
        [...demandState.demandZones],
        getDemandStationInputs(),
        analysisStateOwner.current.dayIndex,
        getDemandPeriod(simulationRuntimeState.clockMinutes),
      );
      return createStationDemandState(
        {
          id: station.id,
          position: station.position,
          operational: isStationOperational(station.id),
          legacyDemand: 0,
        },
        allocation,
        analysisStateOwner.current.dayIndex,
        0,
      );
    }
    const result = calculateStationServiceDemand(station, fare);
    return advanceStationDemand(
      existing,
      existing.potentialDemand,
      result.captureRate + stationAreaCaptureBonusFor(station.areaDevelopment),
      gameDay,
      result.attractiveness,
    );
  });
  synchronizeStationDemandMirrors();
}

/**
 * 게임 날짜가 하루 넘어갈 때 실행하는 일일 결산.
 * 승객/수익/유지비/대출/공사/통계를 같은 시점에 확정해 서로 다른 날짜의 값이
 * 섞이지 않도록 한다.
 */
const dailySettlementContext: DailySettlementRuntimeContext<OperationAnalysisState, GameMeta, NewsEvent> = {
  service: dailySettlementService,
  getGameDay: () => analysisStateOwner.current.dayIndex + 1,
  getLastSettledGameDay: () => metaState.current.lastSettledGameDay ?? -1,
  hasDailyRecord: (day) => financeState.statistics.dailyRecords.some((record) => record.day === day),
  getGameMode: () => metaState.current.mode,
  getBankruptcyLimit: () => difficultyConfigs[metaState.current.difficulty].bankruptcyLimit,
  getEconomy: () => financeState.economy,
  getLoans: () => [...loanState.current],
  getStatistics: () => financeState.statistics,
  getPassengerGroups: () => [...demandState.passengerGroups],
  captureAuxiliary: () => ({
    analysis: { ...analysisStateOwner.current },
    meta: { ...metaState.current },
    constructionProjects: constructionState.projects.map((project) => ({ ...project, events: project.events.map((event) => ({ ...event })) })),
    stationDemandStates: demandState.stationDemandStates.map((state) => ({ ...state })),
  }),
  restoreState: (snapshot) => {
    financeState.economy = snapshot.economy;
    loanState.restore(snapshot.loans);
    financeState.statistics = snapshot.statistics;
    demandState.passengerGroups = snapshot.passengerGroups;
    analysisStateOwner.current = snapshot.auxiliary.analysis;
    metaState.replace(snapshot.auxiliary.meta);
    constructionState.replaceProjects(snapshot.auxiliary.constructionProjects);
    demandState.stationDemandStates = snapshot.auxiliary.stationDemandStates;
  },
  prepareDay: (gameDay) => {
    ensureDemandSimulation();
    if (financeState.economy.autoFare) financeState.economy.fare = calculateAutoFare();
    regeneratePassengerGroups();
    advanceDemandForGameDay(gameDay, financeState.economy.fare);
    regeneratePassengerGroups();
    const forecast = calculateCurrentOperatingForecast(operationsState.fleets, financeState.economy.fare);
    const maintenance = calculateDailyMaintenanceBreakdown();
    const otherRevenue = calculateAncillaryRevenue(forecast.revenue);
    const constructionCostDue = constructionState.projects.flatMap((project) => project.events)
      .filter((event) => !event.applied && event.kind === "extra-cost" && event.triggerDay <= gameDay)
      .reduce((sum, event) => sum + Math.max(0, event.extraCost ?? 0), 0);
    const financesBefore = calculateNetworkFinancials();
    return {
      forecast,
      otherRevenue,
      maintenance,
      constructionCostDue,
      financesBefore,
      totalPotential: demandState.stationDemandStates.reduce((sum, state) => sum + state.potentialDemand, 0),
      totalRealized: demandState.stationDemandStates.reduce((sum, state) => sum + state.realizedDemand, 0),
    };
  },
  applyCommittedState: (state) => {
    financeState.economy = state.economy;
    loanState.replace(state.loans);
    financeState.statistics = state.statistics;
  },
  commitDay: (gameDay, bankrupt) => {
    analysisStateOwner.current = { ...analysisStateOwner.current, dayIndex: gameDay, lastFingerprint: "" };
    metaState.patch({ lastSettledGameDay: gameDay });
    updateCareerProgress(bankrupt);
    const eventResult = updateNewsEventsForDay(false);
    updateConstructionProjectsForDay();
    advancePlansForDay();
    recordDemandSnapshot();
    // 운영 분석 제안은 조언이라 바로 필요하지 않다. 하루가 넘어가는 프레임을 가볍게 하려고 한가할 때 갱신한다.
    scheduleIdle(() => {
      eventSiteController.ensureFeatures();
      refreshOperationSuggestions(true);
      const criticalCount = analysisStateOwner.current.suggestions.filter((suggestion) => suggestion.status === "active" && suggestion.severity === "critical").length;
      if (criticalCount > 0 && analysisStateOwner.current.lastNotifiedDay !== gameDay) {
        analysisStateOwner.current = { ...analysisStateOwner.current, lastNotifiedDay: gameDay };
        showToast(`운영 분석에 우선 확인 제안 ${criticalCount}건이 있습니다.`);
      }
    });
    return { newsEvents: eventResult.newsEvents, updateDomains: eventResult.updateDomains };
  },
};

function settleSimulationDay() {
  const result = dailySettlementRuntime.settleDay(dailySettlementContext);
  simulationApplication.handleSettlementResult(result);
}
function updateCareerProgress(bankrupt: boolean) {
  if (metaState.current.mode === "sandbox") {
    metaState.patch({ unlockedCityIds: Object.keys(cityConfigs) as CityId[], bankrupt: false });
    return;
  }
  const unlocked = new Set(metaState.current.unlockedCityIds);
  if (financeState.economy.cash >= cityUnlockCash.daejeon) unlocked.add("daejeon");
  if (financeState.economy.cash >= cityUnlockCash.gwangju) unlocked.add("gwangju");
  if (financeState.economy.cash >= cityUnlockCash.busan) unlocked.add("busan");
  if (bankrupt) {
    simSpeed = 0;
    gameLoopController.setSpeed(0);
    gameLoopController.pause();
    syncSpeedControls();
    setText(modeLabel, "파산");
  }
  metaState.patch({ unlockedCityIds: Array.from(unlocked), bankrupt });
}

function calculateDailyMaintenance(fleetSource = operationsState.fleets) {
  const breakdown = calculateDailyMaintenanceBreakdown(fleetSource);
  return breakdown.trains + breakdown.depots + breakdown.express + breakdown.lines + breakdown.stations;
}

/** 건설 국비 보조율: 커리어 모드에서 난이도별(쉬움 50% · 보통 40% · 어려움 25%), 샌드박스는 0 */
function constructionSubsidyRate() {
  return metaState.current.mode === "career" ? constructionSubsidyRates[metaState.current.difficulty] ?? 0 : 0;
}

/** 사업비 중 회사가 실제로 내는 금액(국비 보조를 뺀 값) */
function subsidizedCost(cost: number) {
  return payableConstructionCost(cost, constructionSubsidyRate());
}

/** 직접 건설 공사비에 건설일 땅값의 토지보상 항을 더한다. 기획 초안은 실제 공사비가 아니므로 그대로 두고, 고시 때 계획이 고시 지수로 붙인다. */
function directBuildTotal(physicalCost: number) {
  return planningMode ? physicalCost : directBuildCost(physicalCost, metaState.current.cityId, analysisStateOwner.current.dayIndex);
}

/**
 * 운임 외 수입(역 상가 임대·광고 등). 운임 수입에 비례해 40%를 더한다(2026-10-11 조정).
 * 실제 도시철도 운영사도 운임 외 수입이 운임의 수십 % 수준이다. 이 값이 있어야 잘 짠 노선망이 확장 자금을 모은다.
 */
const ancillaryRevenueShare = 0.4;

/** 하루 승객 수로 어림한 연 수입(억): 운임(게임 배율 포함) + 운임 외 수입. 기획안 예상 수익 등에 쓴다. */
function estimateAnnualRevenue(dailyDemand: number) {
  const dailyFare = (dailyDemand * financeState.economy.fare * gameRevenueScale) / 100000000;
  return Math.round(dailyFare * (1 + ancillaryRevenueShare) * 365);
}

function calculateAncillaryRevenue(fareRevenue: number) {
  return Math.round(Math.max(0, fareRevenue) * ancillaryRevenueShare * 100) / 100;
}

function calculateDailyMaintenanceBreakdown(fleetSource = operationsState.fleets) {
  const multiplier = getNewsOperatingCostMultiplier();
  return {
    trains: roundCost(fleetSource.reduce((sum, fleet) => sum + getFleetMaintenanceCost(fleet), 0) * multiplier),
    // 기지 유지비는 월 단위로 정해 두고 하루에 1/30씩 뺀다.
    depots: roundCost((networkState.depots.reduce((sum, depot) => sum + depot.maintenanceCost, 0) / 30) * multiplier),
    lines: roundCost(networkState.routes.filter((route) => isRouteOperational(route.id)).reduce((sum, route) => sum + route.lengthKm, 0) * lineMaintenancePerKmDay * multiplier),
    stations: roundCost(networkState.stations.filter((station) => isStationOperational(station.id)).length * stationMaintenancePerDay * multiplier),
    express: Math.round(operationsState.expressConfigs.filter((config) => config.enabled).reduce((sum, config) => sum + config.extraOperatingCost, 0) * multiplier),
  };
}

function calculateAutoFare() {
  const operatingRoutes = networkState.routes.filter((route) => isRouteOperational(route.id));
  const avgCrowding =
    operatingRoutes.length > 0
      ? operatingRoutes.reduce((sum, route) => sum + calculateRouteOperation(route.id).crowding, 0) / operatingRoutes.length
      : 0.8;
  const target = 1350 + calculateDailyMaintenance() / 16 + Math.max(0, avgCrowding - 1) * 220;
  return clampInteger(Math.round(target / 50) * 50, 1100, 2800);
}

/**
 * 대출 한 건의 원금(억)과 상환 기간. 월 상환액은 연이율로 20년 원리금 균등 상환(보통 난이도 월 약 206억).
 * 예전에는 월 720억 고정이라 운영 흑자로는 갚을 수 없어 대출이 곧 파산으로 이어졌다(2026-10-11 조정).
 */
const loanPrincipal = 9000;
const loanTermMonths = 240;

function currentLoanMonthlyPayment() {
  const monthlyRate = currentLoanInterestRate() / 12;
  return Math.round((loanPrincipal * monthlyRate) / (1 - (1 + monthlyRate) ** -loanTermMonths));
}

function currentLoanInterestRate() {
  return 0.055 * difficultyConfigs[metaState.current.difficulty].loanInterestMultiplier;
}

/** 다음 상환 한 번에 갚을 금액. 갚을 수 없으면 0. */
function nextRepaymentAmount() {
  const firstLoan = loanState.firstOutstanding();
  if (metaState.current.mode === "sandbox" || !firstLoan || financeState.economy.cash <= 0) return 0;
  return Math.min(firstLoan.balance, Math.max(1000, Math.floor(financeState.economy.cash * 0.25)));
}

function takeLoan() {
  if (metaState.current.mode === "sandbox") {
    setText(facilityReadout, "샌드박스는 대출 불필요");
    return;
  }
  pushHistory();
  const principal = loanPrincipal;
  loanState.add({
    id: createId("loan"),
    principal,
    balance: principal,
    interestRate: currentLoanInterestRate(),
    monthlyPayment: currentLoanMonthlyPayment(),
  });
  financeState.economy = { ...financeState.economy, cash: financeState.economy.cash + principal, loanBalance: financeState.economy.loanBalance + principal };
  redoStack = [];
  requestStateSave("immediate");
  requestUpdate("finance-only", selectedOperationRouteId);
}

function repayLoan() {
  if (metaState.current.mode === "sandbox") return;
  const firstLoan = loanState.firstOutstanding();
  if (!firstLoan || financeState.economy.cash <= 0) return;
  pushHistory();
  const payment = nextRepaymentAmount();
  loanState.replace(
    loanState.current
      .map((loan) => (loan.id === firstLoan.id ? { ...loan, balance: loan.balance - payment } : loan))
      .filter((loan) => loan.balance > 0),
  );
  financeState.economy = { ...financeState.economy, cash: financeState.economy.cash - payment, loanBalance: Math.max(0, financeState.economy.loanBalance - payment) };
  redoStack = [];
  requestStateSave("immediate");
  requestUpdate("finance-only", selectedOperationRouteId);
}

function switchInGameMenuTab(tab: "save" | "load") {
  menuSaveTabButton?.setAttribute("aria-pressed", String(tab === "save"));
  menuLoadTabButton?.setAttribute("aria-pressed", String(tab === "load"));
  if (menuSaveTabContent) menuSaveTabContent.hidden = tab !== "save";
  if (menuLoadTabContent) menuLoadTabContent.hidden = tab !== "load";
  if (tab === "load") renderInGameSlotList();
}

function renderInGameSlotList() {
  if (!menuSlotList) return;
  menuSlotList.innerHTML = "";
  if (slotSummaries.length === 0) {
    menuSlotList.innerHTML = `<p class="game-inspector__note">저장된 슬롯이 없습니다.</p>`;
    return;
  }
  slotSummaries.forEach((slot) => {
    const isCurrent = isActiveSaveSlot(slot.slotId);
    const item = document.createElement("div");
    item.className = "game-slot-item";
    const dateStr = new Date(slot.updatedAt).toLocaleDateString("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    item.innerHTML = `
      <span class="game-route-item__text"><strong>${escapeHtml(slot.slotName)}${isCurrent ? " · 현재 슬롯" : ""}</strong><small>마지막 저장 ${dateStr} · 노선 ${slot.routeCount}개 · 역 ${slot.stationCount}개</small></span>
      <button class="dg-btn dg-btn--secondary dg-btn--compact" type="button" data-slot-load>불러오기</button>
    `;
    item.querySelector("[data-slot-load]")?.addEventListener("click", () => {
      closeInGameMenu();
      loadSlot(slot.slotId);
      showToast(`${slot.slotName} 슬롯을 불러왔습니다!`);
    });
    menuSlotList.appendChild(item);
  });
}

function openInGameMenu() {
  if (!inGameMenuDialog) return;
  inGameMenuDialog.hidden = false;
  switchInGameMenuTab("save");
  const currentSlot = slotSummaries.find((slot) => isActiveSaveSlot(slot.slotId));
  if (menuSaveStatusReadout) {
    const slotName = currentSlot ? currentSlot.slotName : metaState.current.slotId;
    menuSaveStatusReadout.textContent = `현재 슬롯: ${slotName}`;
  }
  playFeedback("select");
}

function closeInGameMenu() {
  if (inGameMenuDialog) inGameMenuDialog.hidden = true;
}

// 재정 대화상자: 열고 닫기·현황·운임·대출/상환 확인 흐름은 컨트롤러가 맡는다.
const financeDialogController = new FinanceDialogController(
  {
    dialog: financeDialog,
    cashReadout: financeCashReadout,
    dailyNetReadout: financeDailyNetReadout,
    loanReadout: financeLoanReadout,
    demandReadout: financeDemandReadout,
    loanNote: financeLoanNote,
    forecastContent: financeForecastContent,
    fareInput: dialogFareInput,
    autoFareButton: dialogAutoFareButton,
    loanButton: dialogLoanButton,
    repayButton: dialogRepayButton,
    statisticsButton: openStatisticsFromFinanceButton,
    // 재정 대화상자에는 파산 경고 표시가 없다. 파산 상태는 HUD의 모드 표시가 알린다.
    bankruptcyWarning: null,
  },
  {
    getEconomy: () => financeState.economy,
    setEconomy: (economy) => { financeState.economy = economy; },
    getStatistics: () => financeState.statistics,
    getGameMode: () => metaState.current.mode,
    loanPrincipal,
    currentLoanInterestRate,
    currentLoanMonthlyPayment,
    nextRepaymentAmount,
    takeLoan,
    repayLoan,
    calculateAutoFare,
    calculateDemandResponsiveForecast,
    renderOperatingForecastComparison: (forecast) => renderOperatingForecastTable(forecast, financeState.statistics.dailyRecords.at(-1)),
    formatCost,
    formatSignedCost,
    formatCash,
    updateEconomyHud,
    requestStateSave,
    openDecisionDialog,
    openStatisticsScreen,
    playFeedback,
    isBankrupt: () => metaState.current.bankrupt,
    dialogManager,
  },
);
financeDialogController.install();

function openSatisfactionDialog() {
  if (!satisfactionDialog) return;
  renderSatisfactionDialog();
  satisfactionDialog.hidden = false;
  playFeedback("select");
}

function closeSatisfactionDialog() {
  if (satisfactionDialog) satisfactionDialog.hidden = true;
}

function renderSatisfactionDialog() {
  if (!satisfactionDialogContent || !satisfactionDialog) return;
  const score = financeState.economy.satisfaction;
  const level = score >= 85 ? "excellent" : score >= 70 ? "stable" : score >= 50 ? "warning" : "critical";
  const label = score >= 85 ? "매우 좋음" : score >= 70 ? "안정" : score >= 50 ? "개선 필요" : "불만 집중";
  const groups = demandState.passengerGroups;
  const average = (values: number[]) => values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const averageWait = average(groups.map((group) => group.waitMin));
  const averageCrowding = average(groups.map((group) => group.crowding));
  const transferGroups = groups.filter((group) => group.routeIds.length > 1);
  const averageTransferResistance = average(transferGroups.map((group) => group.transferResistance));
  const waitPenalty = averageWait * 1.8;
  const crowdingPenalty = Math.max(0, averageCrowding - 0.75) * 34;
  const transferPenalty = averageTransferResistance * 0.24;
  const farePenalty = Math.max(0, (financeState.economy.fare - 1450) / 55);
  const factors = [
    {
      key: "wait",
      icon: "◷",
      title: "평균 대기",
      value: groups.length > 0 ? `${averageWait.toFixed(1)}분` : "-",
      note: averageWait <= 5 ? "원활" : averageWait <= 9 ? "보통" : "배차 개선 필요",
      penalty: waitPenalty,
    },
    {
      key: "crowding",
      icon: "◉",
      title: "차내 혼잡",
      value: groups.length > 0 ? `${Math.round(averageCrowding * 100)}%` : "-",
      note: averageCrowding <= 0.75 ? "쾌적" : averageCrowding <= 1 ? "혼잡 주의" : "과밀",
      penalty: crowdingPenalty,
    },
    {
      key: "transfer",
      icon: "⇄",
      title: "환승 부담",
      value: transferGroups.length > 0 ? averageTransferResistance.toFixed(1) : "-",
      note: transferGroups.length === 0 ? "환승 이동 없음" : averageTransferResistance <= 12 ? "낮음" : averageTransferResistance <= 30 ? "보통" : "개선 필요",
      penalty: transferPenalty,
    },
    {
      key: "fare",
      icon: "₩",
      title: "요금 체감",
      value: `${financeState.economy.fare.toLocaleString("ko-KR")}원`,
      note: farePenalty === 0 ? "기준 요금 이하" : farePenalty <= 8 ? "수용 가능" : "부담 증가",
      penalty: farePenalty,
    },
  ];
  const previousRecord = [...financeState.statistics.dailyRecords].reverse().find((record) => record.day < analysisStateOwner.current.dayIndex);
  const change = previousRecord ? score - previousRecord.satisfaction : null;
  const trendValues = financeState.statistics.dailyRecords
    .slice(-6)
    .map((record) => ({ day: record.day + 1, value: record.satisfaction }));
  if (trendValues.at(-1)?.day !== analysisStateOwner.current.dayIndex + 1) trendValues.push({ day: analysisStateOwner.current.dayIndex + 1, value: score });
  const worstGroups = [...groups].sort((a, b) => a.satisfaction - b.satisfaction || b.activeDemand - a.activeDemand).slice(0, 3);
  const dominantFactor = [...factors].sort((a, b) => b.penalty - a.penalty)[0];
  const recommendations: Array<{ icon: string; title: string; text: string }> = [];
  if (groups.length === 0) {
    recommendations.push({ icon: "＋", title: "운행 데이터가 필요합니다", text: "역과 운행 열차를 연결하면 승객 이동이 생성되고 만족도 원인을 분석할 수 있습니다." });
  } else {
    if (averageWait > 7) recommendations.push({ icon: "◷", title: "배차 간격 단축", text: "차량을 추가하거나 운행 중지 노선을 재개해 평균 대기시간을 줄여보세요." });
    if (averageCrowding > 0.85) recommendations.push({ icon: "▦", title: "수송력 증대", text: "혼잡 노선의 편성 수 또는 차량 수를 늘리면 차내 혼잡을 빠르게 낮출 수 있습니다." });
    if (averageTransferResistance > 20) recommendations.push({ icon: "⇄", title: "환승 동선 점검", text: "환승 거리가 긴 역을 재검토하면 환승 승객의 체감 부담이 줄어듭니다." });
    if (farePenalty > 6) recommendations.push({ icon: "₩", title: "요금 부담 확인", text: "현재 요금이 만족도를 낮추고 있습니다. 수익과 승객 체감의 균형을 검토하세요." });
    if (recommendations.length === 0) recommendations.push({ icon: "✓", title: "현재 서비스 유지", text: "뚜렷한 위험 요인이 없습니다. 승객 증가에 맞춰 혼잡과 대기 추세를 계속 확인하세요." });
  }
  satisfactionDialog.dataset.level = level;
  const scoreMark = score >= 70 ? "●" : score >= 50 ? "△" : "✕";
  const scoreTone = score >= 70 ? "ok" : score >= 50 ? "caution" : "danger";
  satisfactionDialogContent.innerHTML = `
    <section class="dg-panel__section game-report__summary">
      <div class="game-report__score"><span class="game-report__mark game-report__mark--${scoreTone}" aria-hidden="true">${scoreMark}</span><strong>${score}</strong><span class="game-inspector__muted">/ 100 · ${label}</span></div>
      <p class="game-inspector__note">${groups.length > 0 ? `${groups.length.toLocaleString("ko-KR")}개 이동 그룹의 현재 체감입니다.` : "운행 초기 기준 만족도입니다."} ${dominantFactor.penalty > 0.5 ? `가장 큰 감점 요인은 ‘${dominantFactor.title}’입니다.` : "뚜렷한 감점 요인이 없습니다."}</p>
      <div class="dg-row"><span class="dg-row__label">직전 기록 대비</span><span class="dg-row__value${change === null ? "" : change >= 0 ? " dg-row__value--ok" : " dg-row__value--danger"}">${change === null ? "기록 대기" : `${change >= 0 ? "▲ +" : "▼ "}${change}점`}</span></div>
    </section>
    <section class="dg-panel__section">
      <h3 class="dg-panel__section-label">구성 요인<span class="game-inspector__section-meta">막대가 길수록 감점이 큽니다</span></h3>
      ${factors.map((factor) => `
        <div class="game-report__factor">
          <div class="dg-row dg-row--meter"><span class="dg-row__label">${factor.title}</span><span class="dg-meter" aria-hidden="true"><span class="dg-meter__fill${factor.penalty >= 12 ? " dg-meter__fill--over" : ""}" style="width:${Math.min(100, Math.round((factor.penalty / 25) * 100))}%"></span></span><span class="dg-row__value">${factor.value}</span></div>
          <small class="game-report__factor-note">${factor.note} · ${factor.penalty > 0 ? `-${factor.penalty.toFixed(1)}점` : "감점 없음"}</small>
        </div>`).join("")}
    </section>
    <section class="dg-panel__section">
      <h3 class="dg-panel__section-label">최근 추세</h3>
      ${trendValues.length < 2 ? "<p class=\"game-inspector__note\">하루가 지나면 변화 추세가 표시됩니다.</p>" : trendValues.map((item) => `<div class="dg-row dg-row--meter"><span class="dg-row__label">${item.day}일차</span><span class="dg-meter" aria-hidden="true"><span class="dg-meter__fill" style="width:${Math.max(0, Math.min(100, item.value))}%"></span></span><span class="dg-row__value">${item.value}점</span></div>`).join("")}
    </section>
    <section class="dg-panel__section">
      <h3 class="dg-panel__section-label">개선 우선 이동</h3>
      ${worstGroups.length > 0 ? worstGroups.map((group) => {
        const origin = networkState.stations.find((station) => station.id === group.originStationId)?.name ?? "출발역";
        const destination = networkState.stations.find((station) => station.id === group.destinationStationId)?.name ?? "도착역";
        return `<div class="dg-row"><span class="dg-row__label game-route-item__text"><strong>${escapeHtml(origin)} → ${escapeHtml(destination)}</strong><small>${group.routeIds.length > 1 ? `${group.routeIds.length - 1}회 환승 · ` : ""}${group.activeDemand.toLocaleString("ko-KR")}명</small></span><span class="dg-row__value">${group.satisfaction}점</span></div>`;
      }).join("") : "<p class=\"game-inspector__note\">분석할 승객 이동이 아직 없습니다.</p>"}
    </section>
    <section class="dg-panel__section">
      <h3 class="dg-panel__section-label">추천 개선 방향</h3>
      <ul class="game-inspector__list">${recommendations.slice(0, 3).map((item) => `<li><span class="game-report__icon" aria-hidden="true">${item.icon}</span><span><strong>${item.title}</strong> · ${item.text}</span></li>`).join("")}</ul>
    </section>
  `;
}

/** 보유 자금 표시. 샌드박스는 자금 제한이 없으므로 금액 대신 무한 기호를 쓴다. */
function formatCash(cash: number) {
  return metaState.current.mode === "sandbox" ? "∞" : formatSignedCost(cash);
}

function updateEconomyHud() {
  if (fareInput && document.activeElement !== fareInput) fareInput.value = String(financeState.economy.fare);
  const satisfactionLabel = financeState.economy.satisfaction >= 85 ? "매우 좋음" : financeState.economy.satisfaction >= 70 ? "안정" : financeState.economy.satisfaction >= 50 ? "주의" : "불만";
  // 상태는 색과 함께 표식 모양(● △ ✕)과 문구로 구분한다.
  const satisfactionLevel = financeState.economy.satisfaction >= 70 ? "ok" : financeState.economy.satisfaction >= 50 ? "caution" : "danger";
  const satisfactionMark = satisfactionLevel === "ok" ? "●" : satisfactionLevel === "caution" ? "△" : "✕";
  hudRenderer.update("satisfaction", String(financeState.economy.satisfaction));
  setText(satisfactionLevelReadout, satisfactionLabel);
  if (satisfactionIcon) {
    hudRenderer.update("satisfactionIcon", satisfactionMark);
    satisfactionIcon.dataset.level = satisfactionLevel;
  }
  hudRenderer.update("demand", financeState.economy.demand.toLocaleString("ko-KR"));
  const latestRecord = financeState.statistics.dailyRecords.at(-1);
  const dailyNet = latestRecord ? latestRecord.revenue - latestRecord.expenses : financeState.economy.revenue - financeState.economy.maintenance;
  hudRenderer.updateFinance(formatCash(financeState.economy.cash), formatSignedCost(dailyNet), dailyNet < 0);

  // 재정 대화상자 현황·입력은 컨트롤러가 그린다.
  financeDialogController.renderReadouts();

  hudRenderer.update("city", `${cityConfigs[metaState.current.cityId].name} 관제`);
  updateGameClockHud();
  updateAutoFareButton();
  if (satisfactionDialog && !satisfactionDialog.hidden) renderSatisfactionDialog();
}

function updateGameClockHud() {
  const hours = Math.floor(simulationRuntimeState.clockMinutes / 60) % 24;
  const minutes = Math.floor(simulationRuntimeState.clockMinutes % 60);
  hudRenderer.updateClock(
    `${analysisStateOwner.current.dayIndex + 1}일차`,
    `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
  );
  syncWorkspaceClocks();
  diagramDialogLoader.current?.refreshTrainsIfOpen();
}

/** 열린 전체 화면 제목 띠에 지도 HUD와 같은 시간·재생 상태를 적는다. */
function syncWorkspaceClocks() {
  const clocks = document.querySelectorAll<HTMLElement>(".dg-workspace:not([hidden]) [data-workspace-clock]");
  if (clocks.length === 0) return;
  const text = `${gameDayReadout?.textContent ?? ""} ${gameClockReadout?.textContent ?? ""} · ${simSpeed === 0 ? "‖ 정지" : `▶ ${speedLabel(simSpeed)}`}`;
  clocks.forEach((clock) => {
    if (clock.textContent !== text) clock.textContent = text;
  });
}

function updateAutoFareButton() {
  if (!autoFareButton) return;
  autoFareButton.classList.toggle("active", financeState.economy.autoFare);
  autoFareButton.setAttribute("aria-pressed", String(financeState.economy.autoFare));
  autoFareButton.textContent = financeState.economy.autoFare ? "자동" : "수동";
}

function updateOperationRouteOptions() {
  if (!operationRouteSelect) return;
  const previous = selectedOperationRouteId || operationRouteSelect.value;
  operationRouteSelect.innerHTML = networkState.routes.map((route) => `<option value="${route.id}">${route.name}</option>`).join("");
  selectedOperationRouteId = networkState.routes.some((route) => route.id === previous) ? previous : networkState.routes[0]?.id ?? "";
  operationRouteSelect.value = selectedOperationRouteId;
  updateExpressButton();
}

function updateExpressButton() {
  if (!expressButton) return;
  const routeId = selectedOperationRouteId || selectedRouteId || networkState.routes[0]?.id || "";
  const config = operationsState.expressConfigs.find((item) => item.routeId === routeId);
  expressButton.classList.toggle("active", Boolean(config?.enabled));
  expressButton.setAttribute("aria-pressed", String(Boolean(config?.enabled)));
  expressButton.disabled = !routeId;
  const label = config?.unlocked ? (config.enabled ? "급행중" : "급행") : "급행 해금";
  if (expressButtonLabel) expressButtonLabel.textContent = label;
  else expressButton.textContent = label;
}

function updateHud(selectedId?: string) {
  const selectedRoute = networkState.routes.find((route) => route.id === selectedId) ?? networkState.routes.at(-1);
  const selectedStation = networkState.stations.find((station) => station.id === selectedId);
  const selectedDepot = networkState.depots.find((depot) => depot.id === selectedId || depot.id === selectedDepotId);
  const sumCost = networkState.routes.reduce((sum, route) => sum + route.constructionCost, 0);
  hudRenderer.updateMany({
    routeCount: `${networkState.routes.length}개 노선`,
    stationCount: `${networkState.stations.length}개 역`,
    depotCount: `${networkState.depots.length}개 기지`,
    selectedRoute: selectedRoute ? `${selectedRoute.name} · ${selectedRoute.lengthKm.toFixed(1)} km` : "건설 대기",
    totalCost: formatCost(sumCost),
    cost: selectedRoute ? formatCost(selectedRoute.constructionCost) : "0억",
  });
  if (selectedStation) {
    const transfer = networkState.transfers.find((item) => item.id === selectedStation.transferGroupId);
    hudRenderer.update("facility", transfer ? `환승저항 ${transfer.resistance}` : `수요 ${selectedStation.demand.toLocaleString("ko-KR")}`);
  } else if (selectedDepot) {
    hudRenderer.update("facility", `${selectedDepot.capacity}편성 · ${formatCost(selectedDepot.maintenanceCost)}/월`);
  } else {
    hudRenderer.update("facility", networkState.transfers.length > 0 ? `${networkState.transfers.length}개 환승` : "시설 대기");
  }
  if (planningMode) {
    const plan = getActivePlan(false);
    hudRenderer.updateMany({
      routeCount: `${networkState.routes.length}개 노선 · 계획 ${constructionState.plans.filter((item) => item.cityId === metaState.current.cityId).length}`,
      selectedRoute: plan ? `${plan.name} · ${plan.routes.length}개 예정 노선` : "새 계획 대기",
      stationCount: `${networkState.stations.length}개 역 · 예정 ${plan?.stations.filter((item) => !item.completed).length ?? 0}`,
      depotCount: `${networkState.depots.length}개 기지 · 예정 ${plan?.depots.filter((item) => !item.completed).length ?? 0}`,
      totalCost: formatCost(plan?.remainingCost ?? 0),
      cost: formatCost(plan?.remainingCost ?? 0),
      facility: plan ? `예상 수요 ${plan.expectedDemand.toLocaleString("ko-KR")}` : "계획 시설 대기",
    });
  }
  syncHistoryButtons();
}

function syncHistoryButtons() {
  syncHistoryButtonState({ undo: undoButton, redo: redoButton }, { undo: undoStack.length, redo: redoStack.length });
}

function setTool(tool: ToolMode) {
  const allowedTools: Record<WorkspaceMode, ToolMode[]> = {
    management: ["pan", "expressStop"],
    planning: ["pan", "route", "extend", "station", "transfer", "depot", "eraser", "branch", "merge"],
    // 분기·연결은 기획 모드로 합쳤다(운영 노선도 기획안을 거쳐 착공).
    construction: ["pan", "transfer", "eraser"],
  };
  if (!allowedTools[workspaceMode].includes(tool)) {
    const targetMode = ["route", "extend", "station", "transfer", "depot", "branch", "merge"].includes(tool)
      ? "기획"
      : tool === "pan"
        ? "관리"
        : "공사";
    showToast(`${targetMode} 모드에서 사용할 수 있는 도구입니다.`);
    return;
  }
  if (planningMode && ["edit", "reconnect", "expressStop"].includes(tool)) {
    showToast("이 도구는 실제 건설 모드에서 사용할 수 있습니다.");
    return;
  }
  const planningTool: RoutePlanningTool | null =
    tool === "extend" ? "extend" : tool === "merge" ? "connect" : tool === "branch" ? "branch" : null;
  if (routePlanningController.shouldConfirmToolChange(planningTool)) {
    openPlanningToolChangeDialog(tool);
    return;
  }
  if (constructionDraft) cancelConstructionDraft();
  if (demolitionReview) cancelDemolitionReview();
  pendingToolTouch = null;
  toolTouches.clear();
  navigatingWithTouches = false;
  activeTool = tool;
  if (planningTool) routePlanningController.start(planningTool, createId("route-planning"));
  else routePlanningController.replace(null);
  document.body.dataset.activeTool = tool;
  if (modifyToolsCard) modifyToolsCard.hidden = true;
  modifyToolsButton?.setAttribute("aria-expanded", "false");
  updateRouteSettingsCard(tool);
  if (eraserSizeControl) eraserSizeControl.hidden = tool !== "eraser";
  cancelActiveDrawing();
  if (tool !== "branch") pendingBranchJunction = null;
  if (tool !== "eraser") {
    deleteAnchor = null;
    plannedDeleteAnchor = null;
  }
  toolButtons.forEach((button) => {
    const isActive =
      (button === selectTool && tool === "pan" && Boolean(leftRouteWindow?.hidden ?? true)) ||
      (button === routeTool && tool === "route") ||
      (button === extendTool && tool === "extend") ||
      (button === editTool && tool === "edit") ||
      (button === eraserTool && tool === "eraser") ||
      (button === reconnectTool && tool === "reconnect") ||
      (button === branchTool && tool === "branch") ||
      (button === mergeTool && tool === "merge") ||
      (button === stationTool && tool === "station") ||
      (button === transferTool && tool === "transfer") ||
      (button === depotTool && tool === "depot");
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  document.body.dataset.tool = tool;
  syncRail();
  updateExpressButton();
  if (tool === "pan") {
    map.dragging.enable();
    map.doubleClickZoom.enable();
    selectedTransferStationIds = [];
    selectedPlannedStationIds = [];
    selectedManualTransferEndpoints = [];
    mapLayers.clear("depot-guide");
    mapLayers.clear("repair-guide");
    mapLayers.clear("edit-guide");
    deleteAnchor = null;
    updateLod();
    requestUpdate("route-style", selectedRouteId ?? undefined);
    return;
  }
  map.dragging.disable();
  map.doubleClickZoom.disable();
  const labels: Record<ToolMode, [string, string[]]> = {
    pan: ["지도 탐색", ["한 손가락 이동", "핀치 줌"]],
    route: ["노선 건설", ["드래그로 노선", "확정 후 같은 도구로 계속 건설"]],
    extend: planningMode ? ["노선 연장", ["연장할 노선을 목록이나 지도에서 고르기", "고른 노선의 끝점에서 드래그"]] : ["노선 연장", ["기존 노선의 끝점에서 시작", "끝점을 누른 뒤 드래그"]],
    edit: ["경로 편집", ["노선 선택 후 핸들 드래그", "비용·환급 자동 계산"]],
    eraser: planningMode
      ? ["계획 시설 지우개", ["지울 계획 시설을 가로질러 드래그", "확정 후 계속 다른 범위를 삭제"]]
      : ["시설 철거", ["철거할 실제 시설을 가로질러 드래그", "범위와 영향을 검토 후 확정"]],
    reconnect: ["노선 수정", ["붉은 수정 지점에서 시작", "반대쪽 지점까지 드래그"]],
    branch: planningMode ? ["분기", ["노선 위에서 시작", "운영 노선은 분기점부터"]] : ["분기 건설", ["기존 노선 위에서 시작", "완공 후 균등 배차"]],
    merge: planningMode ? ["노선 연결", ["끝점에서 끝점까지 드래그", "병합·환승 선택"]] : ["노선 연결", ["첫 노선 끝점 선택", "다른 노선 끝점 선택", "거리와 비용을 확인한 뒤 확정"]],
    station: ["역 배치", ["완성 노선 위 터치", "가까운 노선 자동 연결"]],
    transfer: planningMode
      ? ["수동 환승 계획", ["첫 번째 기존역 또는 계획역 선택", "두 번째 역 선택", "계획에 환승 연결 저장"]]
      : ["환승 해제", ["해제할 기존 환승역을 선택", "그룹의 모든 역이 개별 일반역으로 전환", "실행 취소로 복원 가능"]],
    depot: ["차량기지", ["부지 영역을 드래그", "노선 연결 없이도 단독 건설 가능"]],
    expressStop: ["급행 정차역", ["정차역 터치 토글", "급행 운영비 추가"]],
  };
  hudRenderer.update("tool", labels[tool][0]);
  setHint(labels[tool][1]);
  if (planningMode) {
    hudRenderer.update("tool", `계획 · ${labels[tool][0]}`);
    setHint(labels[tool][1]);
  }
  if (tool === "depot") renderDepotConnectionGuide();
  else mapLayers.clear("depot-guide");
  if (tool === "reconnect") renderRepairGuide();
  else mapLayers.clear("repair-guide");
  if (tool === "edit") renderEditHandles();
  else if (tool === "eraser") renderDeleteGuide();
  else if (tool === "merge") renderMergeGuide();
  else mapLayers.clear("edit-guide");
  reconcileBlueprints();
  updateDynamicLayers();
  playFeedback("select");
}

function cancelActiveDrawing() {
  resetRouteDrawingHudProximity();
  mapSelectionGestureController.reset();
  releaseDrawingPointer(activePointerId);
  activePointerId = null;
  activeExtension = null;
  activeRepair = null;
  activeBranch = null;
  activePlanningContinuation = null;
  activeHandleMove = null;
  handlePreviewCoordinates = null;
  rawDrawPoints = [];
  mapLayers.clear("construction-preview");
  map.dragging.enable();
}

function selectRoute(routeId: string | null, shouldRender = true) {
  selectedRouteId = routeId && networkState.routes.some((route) => route.id === routeId) ? routeId : null;
  if (selectedRouteId) {
    selectedOperationRouteId = selectedRouteId;
    const route = networkState.routes.find((item) => item.id === selectedRouteId);
    if (route) selectedColor = route.color;
  } else {
    linePanel.close();
  }
  updateExpressButton();
  deleteAnchor = null;
  plannedDeleteAnchor = null;
  if (shouldRender) requestUpdate("route-style", selectedRouteId ?? undefined);
}

function findRoutesAtPoint(point: L.Point, thresholdPx: number) {
  return networkState.routes
    .map((route) => ({
      route,
      distance: Math.min(
        ...getRoutePaths(route).flatMap((path) =>
          path.slice(1).map((end, index) => {
            const startPoint = map.latLngToContainerPoint(path[index]);
            const endPoint = map.latLngToContainerPoint(end);
            return pointLineDistance(point, startPoint, endPoint);
          }),
        ),
      ),
    }))
    .filter((item) => item.distance <= thresholdPx)
    .sort((a, b) => a.distance - b.distance)
    .map((item) => item.route);
}

function openRouteChoice(hitRoutes: RouteLine[]) {
  if (!routeChoiceDialog || !routeChoiceList) return;
  routeChoiceList.innerHTML = hitRoutes
    .map(
      (route) =>
        `<button class="game-route-item" type="button" data-route-id="${route.id}">${lineMarkHtml(route)}<span class="game-route-item__text"><strong>${escapeHtml(route.name)}</strong><small>${route.lengthKm.toFixed(1)}km · ${(route.branches?.length ?? 0)}개 분기</small></span></button>`,
    )
    .join("");
  routeChoiceList.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
    button.addEventListener("click", () => {
      selectRoute(button.dataset.routeId ?? null);
      openLineManager();
      closeRouteChoice();
    });
  });
  routeChoiceDialog.hidden = false;
}

void openRouteChoice;

function openLeftRouteWindow() {
  if (!leftRouteWindow) return;
  renderLeftRouteWindow();
  playFeedback("select");
}

function closeLeftRouteWindow() {
  panelManager.close("route-list");
}

function toggleLeftRouteWindow() {
  if (leftRouteWindow?.hidden) {
    openLeftRouteWindow();
  } else {
    closeLeftRouteWindow();
  }
}

function renderLeftRouteWindow() {
  if (!leftRouteList) return;
  const totalKm = networkState.routes.reduce((sum, r) => sum + r.lengthKm, 0);
  setText(leftRouteTotalCount, `${networkState.routes.length}개`);
  setText(leftRouteTotalKm, `${totalKm.toFixed(1)} km`);
  linePanel.renderRouteList(networkState.routes.map((route) => ({
    id: route.id,
    name: route.name,
    color: route.color,
    meta: `${trainCatalog[routeTrainType(route)].label} · ${route.lengthKm.toFixed(1)}km · 역 ${networkState.stations.filter((station) => station.connectedRouteIds.includes(route.id)).length}개 · 운행 계통 ${operationsState.services.filter((service) => service.ownerRouteId === route.id).length}개`,
    selected: route.id === selectedRouteId,
  })), (routeId) => {
    selectedRouteId = routeId;
    requestUpdate("route-style", routeId);
    renderLeftRouteWindow();
    openLineManager();
    playFeedback("select");
  });
}

function closeRouteChoice() {
  if (routeChoiceDialog) routeChoiceDialog.hidden = true;
}

function updateSelectedLinePanel() {
  const route = networkState.routes.find((item) => item.id === selectedRouteId);
  if (!route) {
    if (selectedLineTitle) selectedLineTitle.textContent = "노선 선택";
    if (selectedLineMeta) selectedLineMeta.textContent = "지도를 눌러 노선을 선택하세요";
    if (selectedLineColor) selectedLineColor.style.background = "#94a3b8";
    return;
  }
  const status = route.operationPaused ? "운행 중지" : route.visibility === "planning" ? "계획 공개" : "운행 중";
  const branchLabel = (route.branches?.length ?? 0) > 0 ? ` · 분기 ${route.branches!.length}` : "";
  if (selectedLineTitle) selectedLineTitle.textContent = route.name;
  if (selectedLineMeta) selectedLineMeta.textContent = `${route.lengthKm.toFixed(1)}km · ${status}${branchLabel}`;
  if (selectedLineColor) selectedLineColor.style.background = route.color;
}

function renderOperatingServiceMapOverlay(service?: OperatingService, changedStationId?: string) {
  mapLayers.clear("operating-service");
  if (!service || service.pathCoordinates.length < 2) return;
  const layer = mapLayers.get("operating-service");
  const routeColor = networkState.routes.find((route) => route.id === service.ownerRouteId)?.color ?? "#4ce0c3";
  const stopIds = new Set(service.stopStationIds);
  const terminalIds = new Set([service.stationIds[0], service.stationIds[service.stationIds.length - 1]]);
  L.polyline(service.pathCoordinates, {
    color: "#07131d",
    weight: 13,
    opacity: 0.9,
    lineCap: "round",
    lineJoin: "round",
    interactive: false,
  }).addTo(layer);
  L.polyline(service.pathCoordinates, {
    color: routeColor,
    weight: 7,
    opacity: 0.94,
    lineCap: "round",
    lineJoin: "round",
    interactive: false,
  }).addTo(layer);
  for (const stationId of service.stationIds) {
    const station = networkState.stations.find((item) => item.id === stationId);
    if (!station) continue;
    const stop = stopIds.has(stationId);
    const terminal = terminalIds.has(stationId);
    const glyph = document.createElement("span");
    glyph.className = `operating-service-stop-glyph${stop ? " stop" : " pass"}${terminal ? " terminal" : ""}${stationId === changedStationId ? " changed" : ""}`;
    glyph.style.setProperty("--service-color", routeColor);
    const marker = L.marker(station.position, {
      interactive: operatingServiceMapEditActive,
      keyboard: operatingServiceMapEditActive,
      bubblingMouseEvents: false,
      title: terminal
        ? `${station.name}, 시·종착역. 필수 정차역`
        : `${station.name}, ${stop ? "정차역" : "통과역"}. 선택하여 ${stop ? "통과역" : "정차역"}으로 변경`,
      icon: L.divIcon({
        className: `operating-service-station-target${operatingServiceMapEditActive ? " editable" : ""}`,
        html: glyph,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      }),
    }).addTo(layer);
    if (operatingServiceMapEditActive) {
      marker.on("click", () => fleetOperations.toggleStopOnMap(stationId));
    }
    const stationIndex = service.stationIds.indexOf(stationId);
    const direction = stationIndex % 2 === 0 ? "top" : "bottom";
    marker.bindTooltip(
      stop
        ? `<span class="operating-service-stop-label-kind">${terminal ? "시·종착" : "정차"}</span><strong>${escapeHtml(station.name)}</strong>`
        : `<span class="operating-service-stop-label-kind">통과</span><strong>${escapeHtml(station.name)}</strong>`,
      {
        permanent: true,
        direction,
        offset: direction === "top" ? [0, stop ? -12 : -8] : [0, stop ? 12 : 8],
        className: `operating-service-stop-label${terminal ? " terminal" : ""}${stop ? "" : " is-pass"}`,
        interactive: false,
        opacity: 1,
      },
    ).openTooltip();
  }
}

function setLineTab(tab: LineTab) {
  lineTab = tab;
  lineTabButtons.forEach((button) => {
    const on = button.dataset.lineTab === tab;
    button.setAttribute("aria-selected", String(on));
    button.tabIndex = on ? 0 : -1;
  });
  lineTabPanels.forEach((panel) => { panel.hidden = panel.dataset.lineTabPanel !== tab; });
  rightLineControlCard?.setAttribute("data-line-tab", tab);
}

/** 열차 편성이 없는 계통은 1편성 기준의 왕복 시간만 낸다(같은 게임 규칙). */
function getServiceDisplayOperation(service: OperatingService, fleetSource = operationsState.fleets): DraftOperation {
  const operation = getOperatingServiceOperation(service, fleetSource);
  if (operation.trainSets > 0) return { trainSets: operation.trainSets, roundTripMin: operation.roundTripMin, headwayMin: operation.headwayMin };
  const route = networkState.routes.find((item) => item.id === service.ownerRouteId);
  const trainType = routeTrainType(route);
  const spec = trainCatalog[trainType];
  const reference = calculateOperatingServiceOperation({
    serviceId: service.id,
    routeLengthKm: servicePathLengthKm(service),
    stopStationIds: service.stopStationIds,
    fleets: [{ sets: 1, capacityPerSet: spec.capacityPerCar * defaultCars(trainType), speedKph: spec.speedKmh }],
  });
  return { trainSets: 0, roundTripMin: reference.roundTripMin, headwayMin: 0 };
}

function renderOperatingServiceList(routeId: string) {
  const services = operationsState.services.filter((service) => service.ownerRouteId === routeId);
  setText(operatingServiceCount, String(services.length));
  if (!operatingServiceList) return;
  if (services.length > 0 && !services.some((service) => service.id === selectedOperatingServiceId)) selectedOperatingServiceId = services[0].id;
  const color = networkState.routes.find((route) => route.id === routeId)?.color ?? "";
  const stationName = (id: string | undefined) => networkState.stations.find((station) => station.id === id)?.name ?? "";
  operatingServiceList.innerHTML = services.length === 0
    ? `<p class="game-inspector__note">등록된 운행 계통이 없습니다. 「＋ 계통 추가」로 경로와 정차 패턴을 정해 첫 계통을 만드세요.</p>`
    : services.map((service) => {
      const operation = getServiceDisplayOperation(service);
      return renderServiceRow({
        id: service.id,
        name: service.name,
        kind: deriveServiceKind(service.stationIds, service.stopStationIds),
        color,
        selected: service.id === selectedOperatingServiceId,
        sets: operation.trainSets,
        headwayMin: operation.headwayMin,
        stopFlags: service.stationIds.map((id) => service.stopStationIds.includes(id)),
        fromName: stationName(service.stationIds[0]),
        toName: stationName(service.stationIds[service.stationIds.length - 1]),
        roundTripMin: operation.roundTripMin,
      });
    }).join("");
  const selected = services.find((service) => service.id === selectedOperatingServiceId);
  const trainButton = openTrainManagerFromLineCardButton as HTMLButtonElement | null;
  if (trainButton) {
    trainButton.disabled = !selected;
    trainButton.innerHTML = selected
      ? `<span class="game-svc-actions__label">${escapeHtml(selected.name)} · 열차 배치</span><span class="game-svc-actions__sets">${getOperatingServiceOperation(selected).trainSets}편성</span>`
      : "열차 배치";
  }
  setText(operatingServiceListHint, services.length === 0 ? "계통이 있어야 열차를 배치할 수 있습니다." : "계통을 누르면 정차 패턴을 고칩니다.");
}

function syncOperatingServicePathChoices() {
  operatingServicePathChoices?.querySelectorAll<HTMLButtonElement>("[data-path-option]").forEach((choice) => {
    choice.setAttribute("aria-checked", String(choice.dataset.pathOption === operatingServicePathOptionId));
  });
}

function setOperatingServiceMoreOpen(open: boolean) {
  if (operatingServiceMore) operatingServiceMore.hidden = !open;
  operatingServiceMoreButton?.setAttribute("aria-expanded", String(open));
}

function updateOperatingServiceMapEditChrome(stopIds = fleetOperations.draftStopIds()) {
  if (editOperatingServiceStopsOnMapButton) {
    editOperatingServiceStopsOnMapButton.setAttribute("aria-pressed", String(operatingServiceMapEditActive));
    editOperatingServiceStopsOnMapButton.textContent = operatingServiceMapEditActive ? "지도 편집 중" : "지도에서 고르기";
  }
  const option = currentOperatingServicePathOption();
  const draft = fleetOperations.draftService(stopIds);
  if (!option || !draft) return;
  const existing = editingOperatingServiceId ? operationsState.services.find((item) => item.id === editingOperatingServiceId) : undefined;
  const savedStopIds = existing && existing.pathOptionId === option.id ? existing.stopStationIds : undefined;
  const draftOperation = getServiceDisplayOperation(draft);
  const transferIds = new Set(networkState.transfers.flatMap((transfer) => transfer.stationIds));
  const summary = buildServiceDraftSummary({
    isNew: !existing,
    stationIds: option.stationIds,
    stationNames: Object.fromEntries(option.stationIds.map((id) => [id, networkState.stations.find((station) => station.id === id)?.name ?? id])),
    transferIds,
    savedStopIds,
    draftStopIds: draft.stopStationIds,
    savedOperation: existing ? getServiceDisplayOperation(existing) : undefined,
    draftOperation,
    boardings: Object.fromEntries(option.stationIds.map((id) => [id, stationDailyBoardings(id)])),
    otherServiceStops: operationsState.services.filter((item) => item.id !== existing?.id).map((item) => item.stopStationIds),
  });
  setText(operatingServiceMapEditCount, `정차 ${summary.stops} · 통과 ${summary.passes} · ${summary.roundTripLabel}`);
  if (!existing) setText(operatingServiceEditorTitle, operatingServiceNameInput?.value.trim() || "새 계통");
  setText(operatingServiceEditorSub, `${networkState.routes.find((route) => route.id === selectedRouteId)?.name ?? ""} 운행 계통 · ${serviceKindLabel[summary.kind]}`);
  const hints = summary.hints.slice(0, 3).map((hint) => `<p class="game-svc-hint"><i aria-hidden="true">!</i><span>${escapeHtml(hint)}</span></p>`);
  if (summary.hints.length > 3) hints.push(`<p class="game-svc-hint"><i aria-hidden="true">!</i><span>그 밖에 ${summary.hints.length - 3}건</span></p>`);
  if (operatingServiceSummary) {
    operatingServiceSummary.innerHTML = `<div class="game-svc-summary__tables">${renderCompareTable(summary.timing, "운행 시간 비교")}${renderCompareTable(summary.reach, "이용객 영향 비교")}</div>${hints.join("")}`;
  }
  const changedNames = summary.changedIds.map((id) => networkState.stations.find((station) => station.id === id)?.name ?? id);
  setText(
    operatingServiceEditorWhy,
    !existing
      ? `${summary.line}${draftOperation.trainSets === 0 ? " · 열차를 배치해야 운행을 시작합니다." : ""}`
      : changedNames.length === 0
        ? "정차 패턴을 바꾸면 소요 시간과 영향이 바로 보입니다."
        : changedNames.length === 1
          ? `${changedNames[0]}을(를) ${draft.stopStationIds.includes(summary.changedIds[0]) ? "정차" : "통과"}로 바꿨습니다.`
          : `${changedNames.length}개 역을 바꿨습니다.`,
  );
  const presetCounts = { all: option.stationIds.length, transfer: applyStopPreset("transfer", option.stationIds, transferIds).length, terminal: applyStopPreset("terminal", option.stationIds, transferIds).length };
  document.querySelectorAll<HTMLElement>("[data-preset-count]").forEach((element) => {
    element.textContent = `${presetCounts[element.dataset.presetCount as keyof typeof presetCounts]}역 정차`;
  });
}

function finishOperatingServiceMapEdit() {
  operatingServiceMapEditActive = false;
  operatingServiceMapEditInitialStops = [];
  document.body.classList.remove("operating-service-map-editing");
  if (operatingServiceMapEditBar) operatingServiceMapEditBar.hidden = true;
  setOperatingServicePathChoicesDisabled(false);
  updateOperatingServiceMapEditChrome();
  hudRenderer.update("tool", "지도 탐색");
  setHint(["한 손가락 이동", "핀치 줌"]);
  map.dragging.enable();
  map.doubleClickZoom.enable();
}

function beginOperatingServiceMapEdit() {
  if (operatingServiceMapEditActive) {
    applyOperatingServiceMapEdit();
    return;
  }
  const option = currentOperatingServicePathOption();
  if (!option || option.stationIds.length < 2) {
    showToast("지도에서 편집할 수 있는 운행 경로가 없습니다.");
    return;
  }
  setTool("pan");
  operatingServiceMapEditActive = true;
  operatingServiceMapEditInitialStops = fleetOperations.draftStopIds();
  document.body.classList.add("operating-service-map-editing");
  if (operatingServiceMapEditBar) operatingServiceMapEditBar.hidden = false;
  setOperatingServicePathChoicesDisabled(true);
  updateOperatingServiceMapEditChrome(operatingServiceMapEditInitialStops);
  hudRenderer.update("tool", `${operatingServiceNameInput?.value.trim() || "운행 계통"} · 정차역 편집`);
  setHint(["역을 터치해 정차·통과 전환", "빈 지도를 드래그해 이동"]);
  fleetOperations.renderStopChoices(operatingServiceMapEditInitialStops);
  playFeedback("select");
}

function cancelOperatingServiceMapEdit() {
  if (!operatingServiceMapEditActive) return;
  const initialStops = [...operatingServiceMapEditInitialStops];
  finishOperatingServiceMapEdit();
  fleetOperations.renderStopChoices(initialStops);
  showToast("지도 정차역 변경을 취소했습니다.");
}

function applyOperatingServiceMapEdit() {
  if (!operatingServiceMapEditActive) return;
  const stops = fleetOperations.draftStopIds();
  finishOperatingServiceMapEdit();
  fleetOperations.renderStopChoices(stops);
  showToast(`정차 ${stops.length}개를 계통 초안에 적용했습니다.`);
  playFeedback("confirm");
}

function setOperatingServicePathChoicesDisabled(disabled: boolean) {
  operatingServicePathChoices?.querySelectorAll<HTMLButtonElement>("[data-path-option]").forEach((choice) => { choice.disabled = disabled; });
}

function closeOperatingServiceEditor() {
  if (operatingServiceMapEditActive) finishOperatingServiceMapEdit();
  editingOperatingServiceId = null;
  if (operatingServiceEditor) operatingServiceEditor.hidden = true;
  if (operatingServiceListView) operatingServiceListView.hidden = false;
  rightLineControlCard?.classList.remove("is-editing-service");
  renderOperatingServiceMapOverlay();
  updateSelectedLinePanel();
  if (selectedRouteId) renderOperatingServiceList(selectedRouteId);
}

function openOperatingServiceEditor(serviceId?: string) {
  const route = networkState.routes.find((item) => item.id === selectedRouteId);
  if (!route || !operatingServiceEditor) return;
  if (operatingServiceMapEditActive) finishOperatingServiceMapEdit();
  setLineTab("services");
  const keepMoreOpen = serviceId !== undefined && editingOperatingServiceId === serviceId && operatingServiceMore?.hidden === false;
  editingOperatingServiceId = serviceId ?? null;
  const service = serviceId ? operationsState.services.find((item) => item.id === serviceId) : undefined;
  const options = getOperatingServicePathOptions(route.id);
  const stationName = (id: string | undefined) => networkState.stations.find((station) => station.id === id)?.name ?? "";
  operatingServicePathOptionId = service?.pathOptionId && options.some((option) => option.id === service.pathOptionId)
    ? service.pathOptionId
    : options[0]?.id ?? "";
  if (operatingServicePathChoices) {
    operatingServicePathChoices.innerHTML = options.map((option) =>
      `<button type="button" class="dg-seg__item" role="radio" aria-checked="false" data-path-option="${escapeHtml(option.id)}"><span>${escapeHtml(option.label)}</span><small>${escapeHtml(stationName(option.stationIds[0]))} – ${escapeHtml(stationName(option.stationIds[option.stationIds.length - 1]))}</small></button>`
    ).join("");
  }
  syncOperatingServicePathChoices();
  setEditableValue(operatingServiceNameInput, service?.name ?? `${route.name} 계통 ${operationsState.services.filter((item) => item.ownerRouteId === route.id).length + 1}`);
  fleetOperations.beginDraft(service?.preset ?? "all", !service);
  operatingServiceEditor.classList.toggle("is-new", !service);
  setText(operatingServiceEditorTitle, service?.name ?? "새 계통");
  setText(operatingServiceEditorSub, `${route.name} 운행 계통`);
  if (operatingServiceEditorMark) operatingServiceEditorMark.innerHTML = lineMarkHtml(route, "sm");
  setText(document.querySelector("#saveOperatingServiceButton"), service ? "계통 저장" : "계통 만들고 열차 배치 ›");
  if (operatingServiceMoreButton) operatingServiceMoreButton.hidden = !service;
  setOperatingServiceMoreOpen(!service || keepMoreOpen);
  if (deleteOperatingServiceButton) deleteOperatingServiceButton.hidden = !service;
  rightLineControlCard?.classList.add("is-editing-service");
  if (operatingServiceListView) operatingServiceListView.hidden = true;
  operatingServiceEditor.hidden = false;
  operatingServiceEditor.querySelector<HTMLElement>(".game-svc-editor__body")?.scrollTo({ top: 0 });
  fleetOperations.renderStopChoices(service?.stopStationIds);
}

function currentOperatingServicePathOption() {
  const routeId = selectedRouteId;
  if (!routeId) return undefined;
  return getOperatingServicePathOptions(routeId).find((option) => option.id === operatingServicePathOptionId);
}

function handleOperatingServiceListClick(event: Event) {
  const card = (event.target as HTMLElement).closest<HTMLElement>("[data-operating-service-id]");
  const serviceId = card?.dataset.operatingServiceId;
  if (!serviceId) return;
  selectedOperatingServiceId = serviceId;
  const service = operationsState.services.find((item) => item.id === serviceId);
  openOperatingServiceEditor(serviceId);
  renderOperatingServiceMapOverlay(service);
  playFeedback("select");
}

function deleteSelectedOperatingService() {
  const serviceId = editingOperatingServiceId;
  const service = operationsState.services.find((item) => item.id === serviceId);
  if (!service) return;
  pushHistory();
  const remaining = removeOperatingService(operationsState.services, operationsState.fleets, service.id);
  operationsState.services = remaining.services;
  operationsState.fleets = remaining.fleets;
  selectedOperatingServiceId = null;
  closeOperatingServiceEditor();
  renderOperatingServiceMapOverlay();
  renderOperatingServiceList(service.ownerRouteId);
  requestStateSave("immediate");
  requestUpdate("fleet-service", service.ownerRouteId);
  showToast(`${service.name} 운행계통을 삭제했습니다.`);
}

function openLineManager() {
  const route = networkState.routes.find((item) => item.id === selectedRouteId) || networkState.routes[0];
  if (!route) {
    showToast("먼저 노선을 선택하세요");
    return;
  }
  selectedRouteId = route.id;
  selectedOperationRouteId = route.id;
  if (!operationsState.services.some((service) => service.id === selectedOperatingServiceId && service.ownerRouteId === route.id)) {
    selectedOperatingServiceId = null;
    closeOperatingServiceEditor();
    renderOperatingServiceMapOverlay();
  }
  setLineTab(lineTabOnOpen({ tab: lineTab, routeId: lineTabRouteId }, route.id));
  lineTabRouteId = route.id;
  updateExpressButton();
  const status = route.operationPaused ? "운행 중지" : route.visibility === "planning" ? "계획 공개" : "운행 중";
  const branchLabel = (route.branches?.length ?? 0) > 0 ? ` · 분기 ${route.branches!.length}` : "";
  linePanel.render({
    id: route.id,
    name: route.name,
    color: route.color,
    meta: `${trainCatalog[routeTrainType(route)].label} · ${route.lengthKm.toFixed(1)}km · ${status}${branchLabel}`,
    summary: `${route.lengthKm.toFixed(1)}km · 역 ${networkState.stations.filter((station) => station.connectedRouteIds.includes(route.id)).length}개 · 분기 ${(route.branches?.length ?? 0)}개`,
    visibility: route.visibility ?? "public",
    localService: route.localServiceEnabled !== false,
    expressService: route.expressServiceEnabled === true || getExpressConfig(route.id).enabled,
    paused: route.operationPaused === true,
    fare: String(financeState.economy.fare),
    autoFare: financeState.economy.autoFare,
  });
  colorPicker.syncInput(lineColorInput);
  renderOperatingServiceList(route.id);
  playFeedback("select");
}

function closeLineManager() {
  closeOperatingServiceEditor();
  renderOperatingServiceMapOverlay();
  linePanel.close();
}

// ===== 열차 정보 =====
// 지도에서 누른 열차 한 편성의 정보. 열차는 계속 움직이므로 열려 있는 동안 0.5초마다 다시 그린다.
// 그 열차에 관한 정보만 보인다(노선 전체 수치·노선 이동은 넣지 않는다).
let selectedTrainKey: string | null = null;
let trainInfoRenderedAt = 0;

function openTrainInfo(key: string) {
  selectedTrainKey = key;
  renderTrainInfo();
  playFeedback("select");
}

function closeTrainInfo() {
  selectedTrainKey = null;
  panelManager.close("train-info");
}

function refreshTrainInfoIfOpen() {
  if (!selectedTrainKey || panelManager.current?.kind !== "train-info") return;
  const now = performance.now();
  if (now - trainInfoRenderedAt < 500) return;
  renderTrainInfo();
}

/** 경로(0~1) 위에서 좌표가 있는 위치: 각 구간에 수직으로 투영해 가장 가까운 점까지의 누적 거리 비율 */
function pathFraction(path: LatLng[], point: LatLng) {
  if (path.length < 2) return 0;
  // 짧은 구간이라 위도 보정한 평면 좌표(미터)로 투영한다.
  const k = Math.cos((point.lat * Math.PI) / 180);
  const xy = (latLng: LatLng) => [latLng.lng * 111320 * k, latLng.lat * 110540] as const;
  const [px, py] = xy(point);
  let total = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestAlong = 0;
  for (let index = 1; index < path.length; index += 1) {
    const [ax, ay] = xy(path[index - 1]);
    const [bx, by] = xy(path[index]);
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    const t = length > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (length * length))) : 0;
    const distance = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (distance < bestDistance) {
      bestDistance = distance;
      bestAlong = total + t * length;
    }
    total += length;
  }
  return total > 0 ? bestAlong / total : 0;
}

function renderTrainInfo() {
  if (!selectedTrainKey || !trainInfoContent) return;
  trainInfoRenderedAt = performance.now();
  const target = trainHitTargets.get(selectedTrainKey);
  const fleet = operationsState.fleets.find((item) => item.id === (target?.fleetId ?? selectedTrainKey?.split(":")[1]));
  const route = networkState.routes.find((item) => item.id === (target?.routeId ?? fleet?.routeId));
  if (!fleet || !route) {
    closeTrainInfo();
    return;
  }
  const service = operationsState.services.find((item) => item.id === (target?.serviceId ?? fleet.serviceId));
  const spec = trainCatalog[fleet.trainType];
  const setNumber = target?.setNumber ?? Number(selectedTrainKey.split(":")[2] ?? 0);
  setText(byId("trainInfoTitle"), `${route.name} ${setNumber}편성`);
  byId("trainInfoSwatch")?.style.setProperty("background-color", route.color);

  // 위치·방향에서 다음 역과 행선(종착역) 계산
  let stateLabel = "지도에서 보이지 않음";
  let nextStopLabel = "-";
  let destinationLabel = "-";
  if (target?.path && target.stopStationIds && target.travelProgress !== undefined) {
    const path = target.path.map(([lat, lng]) => L.latLng(lat, lng));
    const here = L.latLng(...target.position);
    const stops = target.stopStationIds
      .map((id) => networkState.stations.find((station) => station.id === id))
      .filter((station): station is Station => Boolean(station))
      .map((station) => ({ station, fraction: pathFraction(path, L.latLng(...station.position)) }));
    const progress = target.travelProgress;
    const forward = target.forward !== false;
    const ahead = stops
      .filter((stop) => (forward ? stop.fraction > progress + 0.001 : stop.fraction < progress - 0.001))
      .sort((a, b) => (forward ? a.fraction - b.fraction : b.fraction - a.fraction));
    const terminal = [...stops].sort((a, b) => (forward ? b.fraction - a.fraction : a.fraction - b.fraction))[0];
    const atStation = stops.find((stop) => map.distance(here, L.latLng(...stop.station.position)) <= 35);
    destinationLabel = terminal ? `${terminal.station.name} 방면` : "-";
    if (target.state === "turning") {
      stateLabel = "종착역 회차";
      // 회차 중에는 이제 갈 반대쪽 종착역이 행선이다.
      const sorted = [...stops].sort((a, b) => a.fraction - b.fraction);
      const opposite = progress > 0.5 ? sorted[0] : sorted.at(-1);
      destinationLabel = opposite ? `${opposite.station.name} 방면` : destinationLabel;
      nextStopLabel = atStation ? `${atStation.station.name} (회차 중)` : "-";
    } else if (target.state === "stopped" && atStation) {
      stateLabel = "역 정차";
      nextStopLabel = `${atStation.station.name} (정차 중)`;
    } else {
      stateLabel = "운행 중";
      nextStopLabel = ahead[0] ? ahead[0].station.name : terminal ? terminal.station.name : "-";
    }
  }
  const row = (label: string, value: string) => `<div class="dg-row"><span class="dg-row__label">${label}</span><span class="dg-row__value">${escapeHtml(value)}</span></div>`;
  const html = `
    <div class="dg-panel__body">
      <section class="dg-panel__section game-inspector__identity">
        <div class="game-inspector__tags"><span class="dg-tag">${escapeHtml(spec.label)}</span><span class="game-inspector__muted">${escapeHtml(service?.name ?? "운행 계통 없음")}</span></div>
      </section>
      <section class="dg-panel__section">
        ${row("상태", stateLabel)}
        ${row("행선", destinationLabel)}
        ${row("다음 역", nextStopLabel)}
      </section>
      <section class="dg-panel__section">
        ${row("편성", `${fleet.cars}량 · ${setNumber}번째 편성`)}
        ${row("정원", `${(spec.capacityPerCar * fleet.cars).toLocaleString("ko-KR")}명`)}
        ${row("평균 속도", `${spec.speedKmh}km/h`)}
      </section>
    </div>
    <div class="dg-panel__actions">
      <button class="dg-btn dg-btn--primary dg-btn--compact dg-panel__actions-push" type="button" data-train-info-action="fleet">편성 관리</button>
    </div>`;
  panelManager.render("train-info", selectedTrainKey, html);
  panelManager.bind("train-info", "actions", trainInfoContent, "click", (event) => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-train-info-action]")?.dataset.trainInfoAction;
    if (action === "fleet") {
      closeTrainInfo();
      openTrainManagerForFleet(fleet.id, setNumber);
    }
  });
}

function openTrainManagerModal() {
  if (!selectedOperatingServiceId || !operationsState.services.some((service) => service.id === selectedOperatingServiceId)) {
    showToast("먼저 관리할 운행 계통을 선택하세요.");
    return;
  }
  selectedTrainFleetId = null;
  selectedTrainSetNumber = null;
  showTrainManagerModal();
}

function openTrainManagerForFleet(fleetId: string, setNumber: number) {
  selectedTrainFleetId = fleetId;
  selectedTrainSetNumber = setNumber;
  // 편성이 속한 운행 계통을 함께 고른다(고르지 않으면 "선택된 운행 계통이 없습니다"만 보임).
  const fleetServiceId = operationsState.fleets.find((fleet) => fleet.id === fleetId)?.serviceId;
  if (fleetServiceId) selectedOperatingServiceId = fleetServiceId;
  showTrainManagerModal();
}

function showTrainManagerModal() {
  if (!trainPanel) return;
  fleetOperations.openTrainManager();
  playFeedback("select");
}

function closeTrainManagerModal() {
  trainPanel?.close();
}

/** keepOpen: 이름 칸 엔터 저장처럼 창을 닫지 않고 저장만 한다. */
function saveLineManager(keepOpen = false) {
  const route = networkState.routes.find((item) => item.id === selectedRouteId);
  if (!route) return;
  const nextName = lineNameInput?.value.trim() || route.name;
  const nextColor = lineColorInput?.value || route.color;
  const nextFare = Number.isNaN(parseInt(lineFareInput?.value || "", 10))
    ? financeState.economy.fare
    : clampInteger(parseInt(lineFareInput?.value || "", 10), 900, 4200);
  const serviceChanged =
    route.visibility !== (lineVisibilitySelect?.value === "planning" ? "planning" : "public") ||
    route.operationPaused !== (operationPausedToggle?.checked ?? false);
  const styleChanged = route.name !== nextName || route.color !== nextColor;
  const fareChanged = financeState.economy.fare !== nextFare;
  pushHistory();
  const fareVal = parseInt(lineFareInput?.value || "", 10);
  if (!isNaN(fareVal)) {
    financeState.economy = { ...financeState.economy, fare: clampInteger(fareVal, 900, 4200) };
  }
  networkState.routes = networkState.routes.map((item) =>
    item.id === route.id
      ? {
          ...item,
          name: nextName,
          color: nextColor,
          visibility: lineVisibilitySelect?.value === "planning" ? "planning" : "public",
          operationPaused: operationPausedToggle?.checked ?? false,
        }
      : item,
  );
  redoStack = [];
  requestStateSave("immediate");
  if (!keepOpen) closeLineManager();
  requestUpdates([
    serviceChanged ? "network-structure" : styleChanged ? "route-style" : "fleet-service",
    ...(fareChanged && !serviceChanged ? ["fare" as const] : []),
  ], route.id);
  showToast(`${nextName} 설정을 저장했습니다`);
  playFeedback("confirm");
}

function requestWholeLineDemolition() {
  const route = networkState.routes.find((item) => item.id === selectedRouteId);
  if (!route) return;
  const exclusiveStations = networkState.stations.filter((station) => station.connectedRouteIds.length === 1 && station.connectedRouteIds.includes(route.id));
  const sharedStations = networkState.stations.filter((station) => station.connectedRouteIds.length > 1 && station.connectedRouteIds.includes(route.id));
  const fleetCount = getFleetsServingRoute(route.id).reduce((sum, fleet) => sum + fleet.sets, 0);
  openDecisionDialog(
    `“${route.name}” 노선 전체를 철거할까요?`,
    `노선과 전용 역 ${exclusiveStations.length}개를 함께 삭제합니다.${sharedStations.length > 0 ? ` 환승역 ${sharedStations.length}개는 다른 노선에 남기고 이 노선 연결만 해제합니다.` : ""}${fleetCount > 0 ? ` 배정 차량 ${fleetCount}편성도 운행에서 해제됩니다.` : ""}`,
    "노선·역 전체 철거",
    () => demolishWholeLine(route.id),
  );
}

function demolishWholeLine(routeId: string) {
  const route = networkState.routes.find((item) => item.id === routeId);
  if (!route) return;
  const removableStationIds = new Set(networkState.stations.filter((station) => station.connectedRouteIds.length === 1 && station.connectedRouteIds.includes(routeId)).map((station) => station.id));
  pushHistory();
  networkState.routes = networkState.routes.filter((item) => item.id !== routeId);
  networkState.stations = networkState.stations
    .filter((station) => !removableStationIds.has(station.id))
    .map((station) => (station.connectedRouteIds.includes(routeId) ? { ...station, connectedRouteIds: station.connectedRouteIds.filter((id) => id !== routeId) } : station));
  operationsState.expressConfigs = operationsState.expressConfigs.map((config) => ({ ...config, stopStationIds: config.stopStationIds.filter((id) => !removableStationIds.has(id)) }));
  constructionState.replaceProjects(constructionState.projects
    .map((project) => ({
      ...project,
      routeIds: project.routeIds.filter((id) => id !== routeId),
      stationIds: project.stationIds.filter((id) => !removableStationIds.has(id)),
    }))
    .filter((project) => project.routeIds.length > 0 || project.stationIds.length > 0 || project.depotIds.length > 0));
  cleanupTransferData();
  synchronizeGraphReferences();
  selectedRouteId = null;
  selectedOperationRouteId = networkState.routes[0]?.id ?? "";
  redoStack = [];
  requestStateSave();
  closeLineManager();
  requestUpdate("network-structure");
  showToast(`${route.name} 노선과 전용 역 ${removableStationIds.size}개를 철거했습니다.`);
  playFeedback("demolish");
}

function renderEditHandles() {
  mapLayers.clear("edit-guide");
  const route = networkState.routes.find((item) => item.id === selectedRouteId);
  if (!route) {
    setText(facilityReadout, "먼저 편집할 노선을 선택하세요");
    return;
  }
  const indices = getVisibleHandleIndices(route.coordinates.length, map.getZoom());
  for (const index of indices) {
    const coordinate = route.coordinates[index];
    const endpoint = index === 0 || index === route.coordinates.length - 1;
    L.circleMarker(L.latLng(coordinate[0], coordinate[1]), {
      radius: endpoint ? 10 : 7,
      color: themeTokenColor("--text-1", "#15171A"),
      weight: 3,
      fillColor: endpoint ? themeTokenColor("--surface-0", "#FBFAF6") : themeTokenColor("--signal-info", "#1D5FC2"),
      fillOpacity: 1,
      interactive: false,
    }).addTo(editGuideLayer);
  }
}

function getVisibleHandleIndices(coordinateCount: number, zoom: number) {
  if (coordinateCount <= 2) return Array.from({ length: coordinateCount }, (_, index) => index);
  const maxHandles = zoom >= 16 ? 22 : zoom >= 14 ? 12 : 6;
  const step = Math.max(1, Math.ceil((coordinateCount - 1) / (maxHandles - 1)));
  const result = [0];
  for (let index = step; index < coordinateCount - 1; index += step) result.push(index);
  result.push(coordinateCount - 1);
  return result;
}

function findNearestEditHandle(point: L.Point, thresholdPx: number): RouteHandleMove | null {
  const route = networkState.routes.find((item) => item.id === selectedRouteId);
  if (!route) return null;
  let best: { index: number; distance: number } | null = null;
  for (const index of getVisibleHandleIndices(route.coordinates.length, map.getZoom())) {
    const coordinate = route.coordinates[index];
    const distance = point.distanceTo(map.latLngToContainerPoint(L.latLng(coordinate[0], coordinate[1])));
    if (distance <= thresholdPx && (!best || distance < best.distance)) best = { index, distance };
  }
  return best ? { routeId: route.id, coordinateIndex: best.index, originalCoordinates: route.coordinates.map((coordinate) => [...coordinate] as [number, number]) } : null;
}

function moveRouteControlPoint(coordinates: Array<[number, number]>, index: number, position: LatLng) {
  const moved = coordinates.map((coordinate) => [...coordinate] as [number, number]);
  moved[index] = [roundCoord(position.lat), roundCoord(position.lng)];
  if (index > 0 && index < moved.length - 1) {
    for (const offset of [-2, -1, 1, 2]) {
      const neighborIndex = index + offset;
      if (neighborIndex <= 0 || neighborIndex >= moved.length - 1) continue;
      const influence = Math.abs(offset) === 1 ? 0.22 : 0.08;
      moved[neighborIndex] = [
        roundCoord(coordinates[neighborIndex][0] * (1 - influence) + position.lat * influence),
        roundCoord(coordinates[neighborIndex][1] * (1 - influence) + position.lng * influence),
      ];
    }
  }
  return moved;
}

function updateEditCostPreview(routeId: string, coordinates: Array<[number, number]>) {
  const route = networkState.routes.find((item) => item.id === routeId);
  if (!route) return;
  const lengthKm = calculateLengthKmPrecise(coordinates.map(([lat, lng]) => L.latLng(lat, lng)));
  const deltaKm = lengthKm - route.lengthKm;
  const deltaCost = directBuildTotal(calculateEditCostDelta(deltaKm));
  setText(costReadout, formatSignedCost(deltaCost));
  setText(facilityReadout, `${deltaKm >= 0 ? "+" : ""}${deltaKm.toFixed(2)}km · ${deltaCost < 0 ? "환급" : "추가"} ${formatCost(Math.abs(deltaCost))}`);
}

function calculateEditCostDelta(deltaKm: number) {
  const raw = deltaKm * baseCostPerKm * cityConfigs[metaState.current.cityId].constructionMultiplier * difficultyConfigs[metaState.current.difficulty].costMultiplier;
  return Math.round(raw >= 0 ? raw : raw * 0.45);
}

function selectDeletePoint(point: L.Point) {
  if (planningMode) {
    selectPlannedRouteForErase(point);
    return;
  }
  const snap = findNearestRouteCoordinate(point, selectedRouteId ?? undefined, 30);
  if (!snap) {
    setText(facilityReadout, "삭제할 노선의 첫 지점을 선택하세요");
    return;
  }
  if (!deleteAnchor) {
    selectRoute(snap.route.id, false);
    deleteAnchor = { routeId: snap.route.id, coordinateIndex: snap.coordinateIndex, point: snap.point };
    renderDeleteGuide();
    setText(facilityReadout, "삭제 구간의 반대쪽 지점을 선택하세요");
    return;
  }
  if (snap.route.id !== deleteAnchor.routeId) {
    setText(facilityReadout, "같은 노선에서 두 번째 지점을 선택하세요");
    return;
  }
  const startIndex = Math.min(deleteAnchor.coordinateIndex, snap.coordinateIndex);
  const endIndex = Math.max(deleteAnchor.coordinateIndex, snap.coordinateIndex);
  if (endIndex - startIndex < 1) {
    setText(facilityReadout, "더 떨어진 두 지점을 선택하세요");
    return;
  }
  const route = snap.route;
  const removed = route.coordinates.slice(startIndex, endIndex + 1);
  const removedLength = calculateLengthKmPrecise(removed.map(([lat, lng]) => L.latLng(lat, lng)));
  const affectedStations = networkState.stations.filter(
    (station) => station.connectedRouteIds.includes(route.id) && distanceToCoordinatesMeters(L.latLng(station.position[0], station.position[1]), removed) < 75,
  );
  const fleetCount = getFleetsServingRoute(route.id).reduce((sum, fleet) => sum + fleet.sets, 0);
  const transferCount = new Set(affectedStations.map((station) => station.transferGroupId).filter(Boolean)).size;
  const keepsFirstSide = startIndex > 0;
  const keepsSecondSide = endIndex < route.coordinates.length - 1;
  const outcome =
    keepsFirstSide && keepsSecondSide
      ? "남는 양쪽 구간은 두 개의 독립 노선이 됩니다."
      : keepsFirstSide || keepsSecondSide
        ? "남는 한쪽 구간은 같은 노선으로 유지됩니다."
        : "남는 구간이 없어 노선 전체가 철거됩니다.";
  const warningParts = [
    fleetCount > 0 && keepsFirstSide && keepsSecondSide ? `운행 열차 ${fleetCount}편성은 두 노선에 균등 배분됩니다.` : "",
    fleetCount > 0 && !keepsFirstSide && !keepsSecondSide ? `운행 열차 ${fleetCount}편성도 함께 운행에서 제외됩니다.` : "",
    affectedStations.length > 0 ? `삭제 구간 주변 역 ${affectedStations.length}개를 다시 연결합니다.` : "",
    transferCount > 0 ? `환승 관계 ${transferCount}건을 재검증합니다.` : "",
  ].filter(Boolean);
  openDecisionDialog(
    `${route.name}의 ${removedLength.toFixed(2)}km 구간을 철거할까요? ${outcome}`,
    warningParts.join(" "),
    "선택 구간 철거",
    () => splitRouteAtRange(route.id, startIndex, endIndex, removedLength),
  );
  deleteAnchor = null;
  renderDeleteGuide();
}

function selectPlannedRouteForErase(point: L.Point) {
  if (cityPlans().every((item) => item.routes.length === 0)) {
    showToast("지울 계획 노선이 없습니다.");
    return;
  }
  // 첫 지점은 모든 기획안에서 찾고(그 노선의 기획안으로 바꿈), 두 번째 지점은 같은 기획안에서 찾는다.
  const snap = plannedDeleteAnchor ? findNearestPlannedRoutePoint(point, getActivePlan(false)) : findNearestPlannedRoutePoint(point);
  if (!snap || snap.distancePx > 28) {
    setText(facilityReadout, "지울 범위의 시작점 또는 끝점을 점선 계획 노선에서 터치하세요");
    return;
  }
  if (!plannedDeleteAnchor) {
    activatePlanOfPlannedRoute(snap.route.id);
    plannedDeleteAnchor = { routeId: snap.route.id, coordinateIndex: snap.coordinateIndex };
    renderDeleteGuide();
    setText(facilityReadout, "같은 계획 노선에서 지울 범위의 반대쪽 지점을 터치하세요");
    return;
  }
  if (snap.route.id !== plannedDeleteAnchor.routeId) {
    setText(facilityReadout, "같은 계획 노선에서 두 번째 지점을 터치하세요");
    return;
  }
  const startIndex = Math.min(plannedDeleteAnchor.coordinateIndex, snap.coordinateIndex);
  const endIndex = Math.max(plannedDeleteAnchor.coordinateIndex, snap.coordinateIndex);
  if (endIndex - startIndex < 1) {
    setText(facilityReadout, "조금 더 떨어진 두 지점을 선택하세요");
    return;
  }
  openPlannedRouteEraseRange(snap.plan, snap.route, startIndex, endIndex);
  plannedDeleteAnchor = null;
  renderDeleteGuide();
}

function openPlannedRouteEraseRange(plan: ConstructionPlan, route: PlannedRoute, startIndex: number, endIndex: number) {
  const removedCoordinates = route.coordinates.slice(startIndex, endIndex + 1);
  const removedLength = calculateLengthKmPrecise(removedCoordinates.map(([lat, lng]) => L.latLng(lat, lng)));
  const affectedStationCount = plan.stations.filter(
    (station) => station.plannedRouteIds.includes(route.id) && distanceToCoordinatesMeters(L.latLng(...station.position), removedCoordinates) < 75,
  ).length;
  openDecisionDialog(
    `${route.name}의 ${removedLength.toFixed(2)}km 계획 구간을 지울까요?`,
    `삭제 후 남는 구간은 별도의 계획 노선으로 유지됩니다.${affectedStationCount > 0 ? ` 범위 안의 계획 역 ${affectedStationCount}개는 연결을 다시 확인합니다.` : ""}`,
    "선택 구간 지우기",
    () => void erasePlannedRouteRange(plan.id, route.id, startIndex, endIndex),
  );
}

async function erasePlannedRouteRange(planId: string, routeId: string, startIndex: number, endIndex: number) {
  const before = cloneState();
  try {
    const plan = constructionState.plans.find((item) => item.id === planId);
    const route = plan?.routes.find((item) => item.id === routeId);
    if (!plan || !route || startIndex < 0 || endIndex >= route.coordinates.length || endIndex - startIndex < 1) return;
    const removedSegmentIds = new Set(route.segments.slice(startIndex, endIndex).map((segment) => segment.id));
    if (route.completedSegmentIds.some((id) => removedSegmentIds.has(id))) {
      showToast("실제 건설로 전환된 계획 구간은 지울 수 없습니다.");
      return;
    }
    const firstCoordinates = route.coordinates.slice(0, startIndex + 1);
    const secondCoordinates = route.coordinates.slice(endIndex);
    const firstSegments = route.segments.slice(0, startIndex);
    const secondSegments = route.segments.slice(endIndex);
    if (firstCoordinates.length < 2 && secondCoordinates.length < 2) {
      showToast("노선 전체 삭제는 계획 목록의 삭제 기능을 사용하세요.");
      return;
    }
    const firstRoute = firstCoordinates.length >= 2 ? createPlannedRouteSection(route, route.id, route.name, firstCoordinates, firstSegments) : null;
    const secondRoute =
      secondCoordinates.length >= 2
        ? createPlannedRouteSection(route, createId("planned-route"), `${route.name} 분리`, secondCoordinates, secondSegments)
        : null;
    const remainingRoutes = [firstRoute, secondRoute].filter(Boolean) as PlannedRoute[];
    const orphanStationIds = new Set(
      plan.stations
        .filter(
          (station) =>
            !station.completed &&
            station.plannedRouteIds.includes(routeId) &&
            station.plannedRouteIds.filter((id) => id !== routeId).length === 0 &&
            station.actualRouteIds.length === 0 &&
            remainingRoutes.every((candidate) => distanceToCoordinatesMeters(L.latLng(...station.position), candidate.coordinates) > 75),
        )
        .map((station) => station.id),
    );
    updatePlan(planId, (item) => ({
      ...item,
      routes: item.routes.flatMap((candidate) => (candidate.id === routeId ? remainingRoutes : [candidate])),
      stations: item.stations
        .filter((station) => !orphanStationIds.has(station.id))
        .map((station) => {
          if (!station.plannedRouteIds.includes(routeId)) return station;
          const replacement = remainingRoutes
            .map((candidate) => ({ id: candidate.id, distance: distanceToCoordinatesMeters(L.latLng(...station.position), candidate.coordinates) }))
            .filter((candidate) => candidate.distance <= 75)
            .sort((a, b) => a.distance - b.distance)[0];
          return {
            ...station,
            plannedRouteIds: Array.from(new Set([...station.plannedRouteIds.filter((id) => id !== routeId), ...(replacement ? [replacement.id] : [])])),
          };
        }),
      depots: item.depots.map((depot) => ({
        ...depot,
        connectedPlannedRouteIds: depot.connectedPlannedRouteIds.filter((id) => id !== routeId),
      })),
      transfers: item.transfers.filter((transfer) => !transfer.stationIds.some((stationId) => orphanStationIds.has(stationId))),
    }));
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    renderPlanningDialog();
    requestUpdate("blueprint-preview");
    showToast("선택한 계획 구간을 지웠습니다. 실행 취소로 복원할 수 있습니다.");
    playFeedback("demolish");
  } catch (error) {
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["map-blueprints", "map-construction", "map-selection", "hud-status", "active-panel"],
      rebuildRouter: false,
    });
    requestStateSave();
    showError("계획 구간을 지우는 중 문제가 발생해 변경을 되돌렸습니다.");
    console.error(error);
  }
}

function createPlannedRouteSection(
  source: PlannedRoute,
  id: string,
  name: string,
  coordinates: Array<[number, number]>,
  segments: RouteSegment[],
): PlannedRoute {
  const points = coordinates.map(([lat, lng]) => L.latLng(lat, lng));
  const expectedDemand = estimatePlannedRouteDemand(points);
  return {
    ...source,
    id,
    name,
    coordinates,
    segments,
    completedSegmentIds: source.completedSegmentIds.filter((segmentId) => segments.some((segment) => segment.id === segmentId)),
    expectedCost: segments.reduce((sum, segment) => sum + segment.constructionCost, 0),
    constructionDays: Math.max(0, ...segments.map((segment) => segment.constructionDays ?? Math.round(segment.lengthKm * baseConstructionDaysPerKm))),
    expectedDemand,
    expectedRevenue: estimateAnnualRevenue(expectedDemand),
    transferEffect: estimatePlannedTransferEffect(points),
  };
}

function renderDeleteGuide() {
  mapLayers.clear("edit-guide");
  if (planningMode && plannedDeleteAnchor) {
    const route = getActivePlan(false)?.routes.find((item) => item.id === plannedDeleteAnchor!.routeId);
    const coordinate = route?.coordinates[plannedDeleteAnchor.coordinateIndex];
    if (!coordinate) return;
    L.circleMarker(L.latLng(coordinate[0], coordinate[1]), {
      radius: 11,
      color: "#ffffff",
      weight: 3,
      fillColor: "#d5dee3",
      fillOpacity: 1,
      dashArray: "3 2",
      interactive: false,
    }).addTo(editGuideLayer);
    return;
  }
  if (!deleteAnchor) return;
  const route = networkState.routes.find((item) => item.id === deleteAnchor!.routeId);
  if (!route) return;
  const coordinate = route.coordinates[deleteAnchor.coordinateIndex];
  L.circleMarker(L.latLng(coordinate[0], coordinate[1]), {
    radius: 11,
    color: themeTokenColor("--surface-0", "#FBFAF6"),
    weight: 3,
    fillColor: themeTokenColor("--signal-danger", "#C8242C"),
    fillOpacity: 1,
    interactive: false,
  }).addTo(editGuideLayer);
}

function openDecisionDialog(message: string, warning: string, confirmLabel: string, action: () => void, intent: "danger" | "build" = "danger", title?: string) {
  if (!decisionDialog) return;
  decisionDialog.dataset.decisionIntent = intent;
  setText(byId("decisionKicker"), title ?? (intent === "build" ? "시설 확장 검토" : "작업 확인"));
  setText(decisionMessage, message);
  setText(decisionWarning, warning);
  if (decisionWarning) decisionWarning.hidden = !warning;
  if (decisionConfirmButton) decisionConfirmButton.textContent = confirmLabel;
  if (decisionSaveDraftButton) decisionSaveDraftButton.hidden = true;
  pendingDecision = action;
  dialogManager.open("decision");
  bindDecisionDialogListeners();
  playFeedback("select");
}

function closeDecisionDialog() {
  pendingDecision = null;
  if (decisionDialog) delete decisionDialog.dataset.decisionIntent;
  routePlanningController.clearPendingToolChange();
  if (decisionSaveDraftButton) decisionSaveDraftButton.hidden = true;
  dialogManager.close("decision");
}

function bindDecisionDialogListeners() {
  if (decisionCancelButton) dialogManager.bind("decision", "cancel", decisionCancelButton, "click", closeDecisionDialog);
  if (closeDecisionButton) dialogManager.bind("decision", "close", closeDecisionButton, "click", closeDecisionDialog);
  if (decisionSaveDraftButton) dialogManager.bind("decision", "save-draft", decisionSaveDraftButton, "click", saveRoutePlanningDraftAndChangeTool);
  if (decisionDialog) {
    dialogManager.bindBackdropDismiss("decision", decisionDialog, closeDecisionDialog);
  }
  if (decisionConfirmButton) {
    dialogManager.bindConfirmation("decision", decisionConfirmButton, () => {
      const action = pendingDecision;
      closeDecisionDialog();
      action?.();
    });
  }
}

function openPlanningToolChangeDialog(tool: ToolMode) {
  if (!decisionDialog || !routePlanningController.session) return;
  routePlanningController.requestToolChange(tool);
  setText(decisionMessage, "진행 중인 설계가 있습니다.");
  setText(decisionWarning, "임시 저장하거나 현재 작업을 취소한 뒤 도구를 변경할 수 있습니다. 창을 닫으면 계속 편집합니다.");
  if (decisionWarning) decisionWarning.hidden = false;
  if (decisionSaveDraftButton) decisionSaveDraftButton.hidden = false;
  if (decisionConfirmButton) decisionConfirmButton.textContent = "현재 작업 취소 후 변경";
  pendingDecision = () => {
    routePlanningToolChangeController.cancelAndChange();
  };
  dialogManager.open("decision");
  bindDecisionDialogListeners();
}

function saveRoutePlanningDraftAndChangeTool() {
  routePlanningToolChangeController.saveDraftAndChange();
}

function splitRouteAtRange(routeId: string, startIndex: number, endIndex: number, removedLength: number) {
  const route = networkState.routes.find((item) => item.id === routeId);
  if (!route) return;
  const firstCoordinates = route.coordinates.slice(0, startIndex + 1);
  const secondCoordinates = route.coordinates.slice(endIndex);
  if (firstCoordinates.length < 2 || secondCoordinates.length < 2) {
    eraseRouteEndRange(route, firstCoordinates.length >= 2 ? firstCoordinates : secondCoordinates, removedLength);
    return;
  }
  if (firstCoordinates.length < 2 || secondCoordinates.length < 2) {
    showToast("끝 구간 삭제는 편집 핸들 이동 또는 연장을 이용하세요");
    return;
  }
  pushHistory();
  const first = rebuildRouteGraph({
    ...route,
    coordinates: firstCoordinates,
    lengthKm: Math.round(calculateLengthKmPrecise(firstCoordinates.map(([lat, lng]) => L.latLng(lat, lng))) * 10) / 10,
    constructionCost: Math.max(0, route.constructionCost - Math.round(removedLength * baseCostPerKm * 0.35)),
    disabledSegments: [],
    branches: [],
  });
  const secondId = createId("route");
  const second = rebuildRouteGraph({
    ...route,
    id: secondId,
    name: `${route.name} 분리선`,
    coordinates: secondCoordinates,
    lengthKm: Math.round(calculateLengthKmPrecise(secondCoordinates.map(([lat, lng]) => L.latLng(lat, lng))) * 10) / 10,
    constructionCost: Math.round(route.constructionCost * (secondCoordinates.length / route.coordinates.length)),
    disabledSegments: [],
    branches: [],
  });
  networkState.routes = networkState.routes.flatMap((item) => (item.id === routeId ? [first, second] : [item]));
  networkState.stations = networkState.stations.map((station) => {
    if (!station.connectedRouteIds.includes(routeId)) return station;
    const point = L.latLng(station.position[0], station.position[1]);
    const firstDistance = distanceToCoordinatesMeters(point, first.coordinates);
    const secondDistance = distanceToCoordinatesMeters(point, second.coordinates);
    const replacement = firstDistance <= secondDistance ? routeId : secondId;
    return { ...station, connectedRouteIds: Array.from(new Set(station.connectedRouteIds.map((id) => (id === routeId ? replacement : id)))) };
  });
  splitFleetBetweenRoutes(routeId, secondId);
  networkState.depots = networkState.depots.map((depot) =>
    depot.connectedRouteIds.includes(routeId) && depotTouchesRoute(depot, second)
      ? { ...depot, connectedRouteIds: Array.from(new Set([...depot.connectedRouteIds, secondId])) }
      : depot,
  );
  operationsState.expressConfigs = operationsState.expressConfigs.flatMap((config) =>
    config.routeId === routeId ? [{ ...config, stopStationIds: config.stopStationIds.filter((id) => networkState.stations.find((station) => station.id === id)?.connectedRouteIds.includes(routeId)) }] : [config],
  );
  cleanupTransferData();
  const refund = Math.round(removedLength * baseCostPerKm * 0.35);
  financeState.economy = { ...financeState.economy, cash: financeState.economy.cash + refund, constructionSpent: Math.max(0, financeState.economy.constructionSpent - refund) };
  redoStack = [];
  requestStateSave();
  selectRoute(routeId, false);
  requestUpdate("network-structure", routeId);
  showToast(`${route.name}을 두 노선으로 분리했습니다 · ${formatCost(refund)} 환급`);
  playFeedback("demolish");
}

function eraseRouteEndRange(route: RouteLine, remainingCoordinates: Array<[number, number]>, removedLength: number) {
  pushHistory();
  const remaining = remainingCoordinates.length >= 2
    ? rebuildRouteGraph({
        ...route,
        coordinates: remainingCoordinates,
        lengthKm: Math.round(calculateLengthKmPrecise(remainingCoordinates.map(([lat, lng]) => L.latLng(lat, lng))) * 10) / 10,
        constructionCost: Math.round(route.constructionCost * (calculateLengthKmPrecise(remainingCoordinates.map(([lat, lng]) => L.latLng(lat, lng))) / Math.max(0.001, route.lengthKm))),
        disabledSegments: [],
        branches: [],
      })
    : null;
  networkState.routes = remaining ? networkState.routes.map((item) => (item.id === route.id ? remaining : item)) : networkState.routes.filter((item) => item.id !== route.id);
  networkState.stations = networkState.stations
    .map((station) => {
      if (!station.connectedRouteIds.includes(route.id)) return station;
      const staysConnected = remaining && distanceToCoordinatesMeters(L.latLng(...station.position), remaining.coordinates) <= 75;
      return { ...station, connectedRouteIds: staysConnected ? station.connectedRouteIds : station.connectedRouteIds.filter((id) => id !== route.id) };
    })
    .filter((station) => station.connectedRouteIds.length > 0);
  if (!remaining) operationsState.fleets = operationsState.fleets.filter((fleet) => fleet.routeId !== route.id);
  networkState.depots = networkState.depots.map((depot) =>
    depot.connectedRouteIds.includes(route.id) && (!remaining || !depotTouchesRoute(depot, remaining))
      ? { ...depot, connectedRouteIds: depot.connectedRouteIds.filter((id) => id !== route.id) }
      : depot,
  );
  operationsState.expressConfigs = operationsState.expressConfigs
    .filter((config) => remaining || config.routeId !== route.id)
    .map((config) => config.routeId === route.id ? { ...config, stopStationIds: config.stopStationIds.filter((id) => networkState.stations.some((station) => station.id === id)) } : config);
  cleanupTransferData();
  const refund = Math.round(removedLength * baseCostPerKm * 0.35);
  financeState.economy = { ...financeState.economy, cash: financeState.economy.cash + refund, constructionSpent: Math.max(0, financeState.economy.constructionSpent - refund) };
  redoStack = [];
  requestStateSave();
  selectRoute(remaining?.id ?? null, false);
  requestUpdate("network-structure", remaining?.id);
  showToast(remaining ? route.name + "의 끝 구간을 철거했습니다 · " + formatCost(refund) + " 환급" : route.name + "을 철거했습니다 · " + formatCost(refund) + " 환급");
  playFeedback("demolish");
}

function splitFleetBetweenRoutes(firstId: string, secondId: string) {
  operationsState.fleets = operationsState.fleets.flatMap((fleet) => {
    if (fleet.routeId !== firstId || fleet.sets < 2) return [fleet];
    const secondSets = Math.floor(fleet.sets / 2);
    return [
      updateFleetSetCount(fleet, fleet.sets - secondSets),
      { ...updateFleetSetCount(fleet, secondSets), id: createId("fleet"), routeId: secondId },
    ];
  });
}

function beginConnectionDrawing(event: PointerEvent, point: L.Point) {
  if (activePointerId !== null) return;
  const source = planningMode
    ? findNearestPlanningConnectEndpoint(point, event.pointerType === "touch" ? 56 : 36)
    : findNearestRouteEndpoint(point, event.pointerType === "touch" ? 56 : 36);
  if (!source) {
    setText(facilityReadout, "연결할 노선 끝점에서 대상까지 드래그하세요");
    return;
  }
  activeConnectionSource = source;
  activePointerId = event.pointerId;
  rawDrawPoints = [source.endpoint];
  captureDrawingPointer(event.pointerId);
  map.dragging.disable();
  mapLayers.clear("construction-preview");
  const sourceKind: "actual" | "planned" = "kind" in source ? (source as PlanningConnectEndpoint).kind : "actual";
  const route = sourceKind === "planned"
    ? getActivePlan(false)?.routes.find((item) => item.id === source.routeId)
    : networkState.routes.find((item) => item.id === source.routeId);
  if (route) showRouteSettingsTarget(route, sourceKind);
  routePlanningController.beginDrawing({
    sourceEntityId: source.routeId,
    sourceLineId: sourceKind === "actual" ? source.routeId : undefined,
    sourceBlueprintId: sourceKind === "planned" ? source.routeId : undefined,
  });
  previewPolyline = L.polyline(
    [map.containerPointToLatLng(source.endpoint)],
    { ...routeStyle(route?.color ?? selectedColor, 7, 0.72), dashArray: "8 10", interactive: false },
  ).addTo(previewLayer);
  setText(facilityReadout, "연결할 노선 끝점까지 드래그하세요");
}

/**
 * 연결 작업 한 번을 끝낸다. 확정이면 완료로, 아니면 취소로 기록하고, 연결 도구가 켜져 있으면 다음 연결을 받을 새 작업을 연다.
 * 끝내지 않으면 작업이 "진행 중"으로 남아 도구·모드 전환 때마다 "진행 중인 설계가 있습니다" 확인이 뜬다.
 */
function endConnectionSession(outcome: "completed" | "cancelled") {
  const session = routePlanningController.session;
  if (session?.tool !== "connect") return;
  if (outcome === "completed" && session.stage === "reviewing") {
    routePlanningController.transition("committing");
    routePlanningController.transition("completed");
  } else if (routePlanningController.isInProgress) {
    routePlanningController.cancel();
  }
  if (activeTool === "merge") routePlanningController.start("connect", createId("route-planning"));
}

function finishConnectionDrawing(
  points: L.Point[],
  source: PlannedRouteMergeEndpoint | RouteMergeEndpoint | null,
) {
  if (!source) return;
  const releasePoint = points.at(-1) ?? source.endpoint;
  let target = planningMode
    ? findNearestPlanningConnectEndpoint(releasePoint, 56, source.routeId)
    : findNearestRouteEndpoint(releasePoint, 56, undefined, source.routeId);
  const sourceKind = "kind" in source ? (source as PlanningConnectEndpoint).kind : "actual";
  const sourceRoute = sourceKind === "planned"
    ? getActivePlan(false)?.routes.find((route) => route.id === source.routeId)
    : networkState.routes.find((route) => route.id === source.routeId);
  if (sourceRoute && sourceRoute.coordinates.length >= 2 && !coordinatesEqual(sourceRoute.coordinates[0], sourceRoute.coordinates.at(-1)!)) {
    const opposite = source.atStart ? sourceRoute.coordinates.at(-1)! : sourceRoute.coordinates[0];
    const endpoint = map.latLngToContainerPoint(L.latLng(...opposite));
    const distance = releasePoint.distanceTo(endpoint);
    if (distance <= 56 && (!target || distance < releasePoint.distanceTo(target.endpoint))) {
      target = sourceKind === "planned"
        ? { routeId: source.routeId, atStart: !source.atStart, endpoint, kind: "planned" } as PlanningConnectEndpoint
        : { routeId: source.routeId, atStart: !source.atStart, endpoint, ...(planningMode ? { kind: "actual" as const } : {}) };
    }
  }
  if (!target) {
    endConnectionSession("cancelled");
    setText(facilityReadout, "연결 가능한 다른 끝점에 놓으세요");
    return;
  }
  const firstPoint = map.containerPointToLatLng(source.endpoint);
  const secondPoint = map.containerPointToLatLng(target.endpoint);
  const snappedConnectionCoordinates = [
    { lat: firstPoint.lat, lng: firstPoint.lng },
    ...points.slice(1, -1).map((screenPoint) => {
      const coordinate = map.containerPointToLatLng(screenPoint);
      return { lat: coordinate.lat, lng: coordinate.lng };
    }),
    { lat: secondPoint.lat, lng: secondPoint.lng },
  ];
  routePlanningController.reviewConnection({
    targetEntityId: target.routeId,
    targetLineId: planningMode ? undefined : target.routeId,
    draftCoordinates: snappedConnectionCoordinates,
  });
  if (planningMode) {
    // 기획 모드 연결: 운영·계획 노선 끝점을 잇고, 연결 방식(노선 병합·환승 연결)을 골라 기획안에 넣는다.
    const firstKind = "kind" in source ? (source as PlanningConnectEndpoint).kind : "planned";
    const secondKind = "kind" in target ? (target as PlanningConnectEndpoint).kind : "planned";
    const bridgeLengthKm = calculateLengthKmPrecise(
      smoothCoordinateBridge([firstPoint.lat, firstPoint.lng], [secondPoint.lat, secondPoint.lng])
        .map(([lat, lng]) => L.latLng(lat, lng)),
    );
    const bridgeCost = Math.round(
      bridgeLengthKm * baseCostPerKm * cityConfigs[metaState.current.cityId].constructionMultiplier *
      difficultyConfigs[metaState.current.difficulty].costMultiplier,
    );
    pendingMerge = {
      first: { routeId: source.routeId, atStart: source.atStart, endpoint: source.endpoint },
      second: { routeId: target.routeId, atStart: target.atStart, endpoint: target.endpoint },
      bridgeLengthKm,
      bridgeCost,
      plan: { firstKind, secondKind, coordinates: snappedConnectionCoordinates },
    };
    openMergeDialog(pendingMerge);
    return;
  }
  const bridgeLengthKm = calculateLengthKmPrecise(
    smoothCoordinateBridge([firstPoint.lat, firstPoint.lng], [secondPoint.lat, secondPoint.lng])
      .map(([lat, lng]) => L.latLng(lat, lng)),
  );
  const bridgeCost = Math.round(
    bridgeLengthKm * baseCostPerKm * cityConfigs[metaState.current.cityId].constructionMultiplier *
    difficultyConfigs[metaState.current.difficulty].costMultiplier,
  );
  pendingMerge = { first: source, second: target, bridgeLengthKm, bridgeCost };
  openMergeDialog(pendingMerge);
}

function renderMergeGuide() {
  mapLayers.clear("edit-guide");
  if (pendingMerge) {
    const first = networkState.routes.find((route) => route.id === pendingMerge!.first.routeId);
    const second = networkState.routes.find((route) => route.id === pendingMerge!.second.routeId);
    const firstPoint = map.containerPointToLatLng(pendingMerge.first.endpoint);
    const secondPoint = map.containerPointToLatLng(pendingMerge.second.endpoint);
    L.polyline([firstPoint, secondPoint], {
      color: "#ffffff",
      weight: 8,
      opacity: 0.34,
      dashArray: "8 7",
      interactive: false,
    }).addTo(editGuideLayer);
    L.circleMarker(firstPoint, {
      radius: 11, color: "#ffffff", weight: 3, fillColor: first?.color ?? "#4ce0c3", fillOpacity: 1, interactive: false,
    }).addTo(editGuideLayer);
    L.circleMarker(secondPoint, {
      radius: 11, color: "#ffffff", weight: 3, fillColor: second?.color ?? "#f3ca52", fillOpacity: 1, interactive: false,
    }).addTo(editGuideLayer);
    return;
  }
  if (!activeConnectionSource) return;
  const point = map.containerPointToLatLng(activeConnectionSource.endpoint);
  L.circleMarker(point, {
    radius: 12,
    color: "#ffffff",
    weight: 3,
    fillColor: planningMode ? themeTokenColor("--signal-info", "#1D5FC2") : themeTokenColor("--signal-caution", "#F2BE00"),
    fillOpacity: 1,
    dashArray: planningMode ? "3 2" : undefined,
    interactive: false,
  }).addTo(editGuideLayer);
}

/** 기획 모드 연결: 운영 노선과 계획 노선 끝점 중 가장 가까운 것 */
function findNearestPlanningConnectEndpoint(point: L.Point, thresholdPx: number, excludedRouteId?: string): PlanningConnectEndpoint | null {
  const planned = findNearestPlannedRouteEndpoint(point, thresholdPx, excludedRouteId);
  const actual = findNearestRouteEndpoint(point, thresholdPx, undefined, excludedRouteId);
  const plannedDistance = planned ? point.distanceTo(planned.endpoint) : Number.POSITIVE_INFINITY;
  const actualDistance = actual ? point.distanceTo(actual.endpoint) : Number.POSITIVE_INFINITY;
  if (planned && plannedDistance <= actualDistance) return { routeId: planned.routeId, atStart: planned.atStart, endpoint: planned.endpoint, kind: "planned" };
  if (actual) return { routeId: actual.routeId, atStart: actual.atStart, endpoint: actual.endpoint, kind: "actual" };
  return null;
}

/** 연결 대화상자에 보일 노선 정보(운영 또는 계획 노선) */
function connectRouteInfo(routeId: string, kind: "actual" | "planned") {
  if (kind === "planned") {
    const route = getActivePlan(false)?.routes.find((item) => item.id === routeId);
    return route ? { id: route.id, name: route.name, color: route.color, trainType: normalizeTrainType(route.trainType), lineId: route.rootLineId ?? route.id } : null;
  }
  const route = networkState.routes.find((item) => item.id === routeId);
  return route ? { id: route.id, name: route.name, color: route.color, trainType: routeTrainType(route), lineId: route.id } : null;
}

function findNearestPlannedRouteEndpoint(point: L.Point, thresholdPx: number, excludedRouteId?: string): PlannedRouteMergeEndpoint | null {
  const plan = getActivePlan(false);
  let best: { endpoint: PlannedRouteMergeEndpoint; distance: number } | null = null;
  for (const route of plan?.routes ?? []) {
    if (route.id === excludedRouteId || route.coordinates.length < 2 || coordinatesEqual(route.coordinates[0], route.coordinates.at(-1)!)) continue;
    for (const [atStart, coordinate] of [
      [true, route.coordinates[0]],
      [false, route.coordinates[route.coordinates.length - 1]],
    ] as const) {
      const endpoint = map.latLngToContainerPoint(L.latLng(...coordinate));
      const distance = point.distanceTo(endpoint);
      if (distance <= thresholdPx && (!best || distance < best.distance)) best = { endpoint: { routeId: route.id, atStart, endpoint }, distance };
    }
  }
  return best?.endpoint ?? null;
}

function openMergeDialog(merge: PendingMerge) {
  const first = connectRouteInfo(merge.first.routeId, merge.plan?.firstKind ?? "actual");
  const second = connectRouteInfo(merge.second.routeId, merge.plan?.secondKind ?? "actual");
  if (!first || !second || !mergeDialog) return;
  connectionDialogMode = "merge";
  const planned = Boolean(merge.plan);
  const loop = first.lineId === second.lineId;
  const transferStationIds = getMergeTransferStationIds(merge);
  // 한 노선에는 한 차종만 다닌다. 차종이 다르면 하나로 잇지 않고 환승 연결만 고를 수 있다.
  const sameTrainType = first.trainType === second.trainType;
  const choiceModel = getConnectionChoices({
    canMerge: sameTrainType,
    canTransfer: !loop && Boolean(transferStationIds),
  });
  selectedConnectionChoice = choiceModel.defaultChoice;
  setText(
    mergeDescription,
    loop ? `${first.name}의 양 끝을 연결해 순환선으로 만듭니다.` : sameTrainType
      ? `${first.name}과 ${second.name}의 끝점이 만났습니다. 연결 결과를 선택하세요.`
      : `${first.name}(${trainCatalog[first.trainType].label})과 ${second.name}(${trainCatalog[second.trainType].label})은 차종이 달라 한 노선으로 이을 수 없습니다. 환승 연결만 가능합니다.`,
  );
  if (mergeConnectionSummary) {
    mergeConnectionSummary.innerHTML = `
      ${renderConnectionTargetCard(escapeHtml(first.name), escapeHtml(first.color), merge.first.atStart ? "시점" : "종점", "A")}
      ${renderConnectionTargetCard(escapeHtml(second.name), escapeHtml(second.color), merge.second.atStart ? "시점" : "종점", "B")}
      <div class="dg-row"><span class="dg-row__label">연결 거리</span><span class="dg-row__value">${merge.bridgeLengthKm.toFixed(2)}km</span></div>
      <div class="dg-row"><span class="dg-row__label">예상 비용</span><span class="dg-row__value dg-row__value--metric">${formatCost(merge.bridgeCost)}</span></div>
      <div class="dg-row"><span class="dg-row__label">완공</span><span class="dg-row__value">${planned ? "기획안에 추가 · 착공 후 공사 기간" : "확정 즉시"}</span></div>
      ${planned && !loop ? `<div class="dg-row"><span class="dg-row__label">병합 후 이름·색</span><span class="dg-row__value">${escapeHtml(first.name)}(A)</span></div>` : ""}
      ${!loop ? `<div class="dg-row"><span class="dg-row__label">환승 연결</span><span class="dg-row__value${transferStationIds ? " dg-row__value--ok" : ""}">${transferStationIds ? "● 사용 가능" : "대상 역 없음"}</span></div>` : ""}`;
  }
  if (mergeChoiceList) {
    mergeChoiceList.innerHTML = `
      <legend class="dg-sr-only">연결 방식</legend>
      ${choiceModel.choices.map((choice) =>
        renderConnectionChoice(choice.id, escapeHtml(loop && choice.id === "merge" ? "순환선 연결" : choice.title), escapeHtml(loop && choice.id === "merge" ? "노선의 양 끝을 이어 순환선으로 만듭니다." : choice.description), choice.id === choiceModel.defaultChoice)
      ).join("")}`;
  }
  // 기획 연결의 병합 결과 이름·색은 A 노선을 따른다(병합은 완공 때 적용).
  if (mergeLegacyFields) mergeLegacyFields.hidden = planned || loop;
  if (mergeNameSelect) mergeNameSelect.innerHTML = `<option value="${first.id}">${escapeHtml(first.name)}</option><option value="${second.id}">${escapeHtml(second.name)}</option>`;
  if (mergeColorSelect)
    mergeColorSelect.innerHTML = `<option value="${first.id}" style="color:${first.color}">${escapeHtml(first.name)} 색상</option><option value="${second.id}" style="color:${second.color}">${escapeHtml(second.name)} 색상</option>`;
  if (confirmMergeButton) {
    confirmMergeButton.disabled = false;
    confirmMergeButton.textContent = connectionActionLabel(choiceModel.defaultChoice, planned, loop);
  }
  dialogManager.open("connection");
  bindConnectionDialogListeners(planned, loop);
  renderMergeGuide();
}

function closeMergeDialog() {
  endConnectionSession("cancelled");
  pendingMerge = null;
  connectionDialogMode = null;
  dialogManager.close("connection");
  if (confirmMergeButton) confirmMergeButton.disabled = false;
  // 연결이 끝나거나 취소되면 노선 설정의 연결 대상 안내를 처음 단계로 되돌린다.
  if (activeTool === "merge") updateRouteSettingsCard(activeTool);
  requestUpdate("selection", selectedRouteId ?? undefined);
}

function connectionActionLabel(choice: ConnectionChoiceId, planned: boolean, loop: boolean) {
  if (choice === "cross") return "연결 없이 종료";
  const result = choice === "transfer" ? "노선 유지 · 환승 연결" : loop ? "순환선 연결" : "두 노선 병합";
  return `${result} ${planned ? "계획 추가" : "확정"}`;
}

function bindConnectionDialogListeners(planned: boolean, loop: boolean) {
  if (closeMergeButton) dialogManager.bind("connection", "close", closeMergeButton, "click", closeMergeDialog);
  if (cancelMergeButton) dialogManager.bind("connection", "cancel", cancelMergeButton, "click", closeMergeDialog);
  if (redesignMergeButton) dialogManager.bind("connection", "redesign", redesignMergeButton, "click", redesignConnection);
  if (confirmMergeButton) dialogManager.bindConfirmation("connection", confirmMergeButton, () => confirmConnectionDialog());
  if (mergeDialog) {
    dialogManager.bindBackdropDismiss("connection", mergeDialog, closeMergeDialog);
  }
  if (mergeChoiceList) {
    dialogManager.bind("connection", "choice", mergeChoiceList, "change", (event) => {
      const input = (event.target as HTMLElement).closest<HTMLInputElement>("input[name='connectionChoice']");
      if (!input) return;
      selectedConnectionChoice = input.value as typeof selectedConnectionChoice;
      if (mergeLegacyFields) mergeLegacyFields.hidden = selectedConnectionChoice !== "merge" || Boolean(pendingMerge?.plan);
      if (confirmMergeButton) {
        confirmMergeButton.textContent = connectionActionLabel(selectedConnectionChoice, planned, loop);
      }
    });
  }
}

async function confirmConnectionDialog() {
  if (!connectionDialogMode) return;
  await connectionSubmissionGuard.run(async () => {
    if (confirmMergeButton) confirmMergeButton.disabled = true;
    try {
      if (!pendingMerge) return;
      if (pendingMerge.plan && selectedConnectionChoice !== "cross") {
        savePlannedConnection(pendingMerge);
        return;
      }
      if (selectedConnectionChoice === "cross") {
        closeMergeDialog();
        showToast("노선을 연결하지 않고 별도 노선으로 유지했습니다.");
        return;
      }
      if (selectedConnectionChoice === "transfer") {
        await confirmMergeAsTransfer();
        return;
      }
      await confirmRouteMerge();
    } finally {
      if (confirmMergeButton && mergeDialog && !mergeDialog.hidden) confirmMergeButton.disabled = false;
    }
  });
}

/** 기획 모드 연결 확정: 고른 방식(노선 병합 = line-merge, 환승 연결 = transfer)으로 기획안에 연결 설계를 넣는다. */
function savePlannedConnection(merge: PendingMerge) {
  const planInfo = merge.plan;
  const plan = getActivePlan(true);
  const first = planInfo ? connectRouteInfo(merge.first.routeId, planInfo.firstKind) : null;
  const second = planInfo ? connectRouteInfo(merge.second.routeId, planInfo.secondKind) : null;
  if (!planInfo || !plan || !first || !second) return;
  const transfer = selectedConnectionChoice === "transfer";
  const stationIds = transfer ? getMergeTransferStationIds(merge) : null;
  if (transfer && !stationIds) {
    showError("환승으로 이을 두 역을 찾을 수 없습니다.");
    return;
  }
  const endpointTarget = (routeId: string, kind: "actual" | "planned", lineId: string, atStart: boolean) => ({
    id: routeId,
    type: (kind === "planned" ? "blueprint-endpoint" : "line-endpoint") as ConnectionEntityType,
    lineId,
    endpoint: (atStart ? "start" : "end") as "start" | "end",
  });
  let connection: ConnectionBlueprint;
  try {
    connection = createConnectionBlueprint({
      id: createId("connection-blueprint"),
      source: transfer
        ? { id: stationIds![0], type: "station", lineId: first.lineId }
        : endpointTarget(first.id, planInfo.firstKind, first.lineId, merge.first.atStart),
      target: transfer
        ? { id: stationIds![1], type: "station", lineId: second.lineId }
        : endpointTarget(second.id, planInfo.secondKind, second.lineId, merge.second.atStart),
      connectionType: transfer ? "transfer" : "line-merge",
      coordinates: planInfo.coordinates,
      estimatedCost: transfer ? 0 : merge.bridgeCost,
      estimatedDuration: transfer ? 1 : Math.max(1, Math.round(merge.bridgeLengthKm * baseConstructionDaysPerKm)),
      existing: plan.connections ?? [],
    });
  } catch {
    showError("두 노선 사이에 이미 같은 방식의 연결 설계가 있거나 이 방식으로 이을 수 없습니다.");
    return;
  }
  if (transfer) connection = { ...connection, sourceStationId: stationIds![0], targetStationId: stationIds![1], sourceLineId: first.lineId, targetLineId: second.lineId };
  updatePlan(plan.id, (item) => ({ ...item, connections: [...(item.connections ?? []), connection] }));
  requestStateSave();
  renderPlanningDialog();
  requestUpdate("blueprint-preview");
  endConnectionSession("completed");
  closeMergeDialog();
  showToast(transfer
    ? `${first.name} ↔ ${second.name} 환승 연결 설계를 기획안에 넣었습니다.`
    : first.lineId === second.lineId
    ? `${first.name} 순환선 연결 설계를 기획안에 넣었습니다. 착공해 공사가 끝나면 순환선이 됩니다.`
    : `${first.name} ↔ ${second.name} 노선 병합 설계를 기획안에 넣었습니다. 착공해 공사가 끝나면 하나의 노선이 됩니다.`);
  playFeedback("plan");
}

function redesignConnection() {
  closeMergeDialog();
  setTool("merge");
  showToast("연결할 두 노선의 끝점을 다시 선택하세요.");
}

function getMergeTransferStationIds(merge: PendingMerge): [string, string] | null {
  const first = findNearestStation(merge.first.endpoint, 56);
  const second = findNearestStation(merge.second.endpoint, 56);
  return first && second && first.id !== second.id ? [first.id, second.id] : null;
}

async function confirmMergeAsTransfer() {
  const merge = pendingMerge;
  const stationIds = merge ? getMergeTransferStationIds(merge) : null;
  if (!merge || !stationIds) {
    showError("환승으로 연결할 두 역을 찾을 수 없습니다.");
    return;
  }
  const before = cloneState();
  try {
    createTransferGroup(stationIds, false);
    synchronizeGraphReferences();
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    endConnectionSession("completed");
    closeMergeDialog();
    renderStationManagerIfOpen();
    showToast("두 노선은 유지하고 끝점 역을 환승으로 연결했습니다.");
    playFeedback("confirm");
  } catch (error) {
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["network", "routes", "demand", "capacity", "congestion", "map-lines", "map-stations", "map-trains", "map-depots", "map-construction", "hud-finance", "hud-status", "active-panel"],
      rebuildRouter: true,
    });
    requestUpdate("network-structure");
    showError("환승 연결 중 문제가 발생해 전체 변경을 되돌렸습니다.");
    console.error(error);
  }
}

async function confirmRouteMerge() {
  const merge = pendingMerge;
  if (!merge) return;
  const first = networkState.routes.find((route) => route.id === merge.first.routeId);
  const second = networkState.routes.find((route) => route.id === merge.second.routeId);
  if (!first || !second) return;
  if (routeTrainType(first) !== routeTrainType(second)) {
    showError("차종이 다른 노선은 하나로 이을 수 없습니다. 환승 연결을 선택하세요.");
    return;
  }
  if (metaState.current.mode === "career" && merge.bridgeCost > financeState.economy.cash) {
    showError(`연결 구간 건설비가 ${formatCost(merge.bridgeCost - financeState.economy.cash)} 부족합니다.`);
    return;
  }
  const before = cloneState();
  try {
    const bridgeCost = merge.bridgeCost;
    if (first.id === second.id) {
      if (merge.first.atStart === merge.second.atStart) throw new Error("Loop endpoints are invalid.");
      const bridge = smoothCoordinateBridge(first.coordinates.at(-1)!, first.coordinates[0]);
      closeCompletedRoute(first, bridge, bridgeCost);
      financeState.economy = { ...financeState.economy, cash: financeState.economy.cash - subsidizedCost(bridgeCost), constructionSpent: financeState.economy.constructionSpent + subsidizedCost(bridgeCost) };
      metaState.patch({ updatedAt: Date.now() });
      await flushStateSave();
      undoStack = [...undoStack, before].slice(-maxHistory);
      redoStack = [];
      endConnectionSession("completed");
      closeMergeDialog();
      selectRoute(first.id, false);
      requestUpdate("network-structure", first.id);
      showToast(`${first.name}을 순환선으로 연결했습니다 · ${formatCost(bridgeCost)} 반영`);
      playFeedback("confirm");
      return;
    }
    const firstCoordinates = merge.first.atStart ? [...first.coordinates].reverse() : first.coordinates;
    const secondCoordinates = merge.second.atStart ? second.coordinates : [...second.coordinates].reverse();
    const bridgeCoordinates = smoothCoordinateBridge(firstCoordinates.at(-1)!, secondCoordinates[0]);
    const mergedCoordinates = [...firstCoordinates, ...bridgeCoordinates.slice(1, -1), ...secondCoordinates];
    const selectedNameRoute = networkState.routes.find((route) => route.id === mergeNameSelect?.value) ?? first;
    const selectedColorRoute = networkState.routes.find((route) => route.id === mergeColorSelect?.value) ?? first;
    const mergeNodes: RouteNode[] = [
      { id: createId("node"), position: firstCoordinates.at(-1)!, kind: "merge" },
      { id: createId("node"), position: secondCoordinates[0], kind: "merge" },
    ];
    const merged = rebuildRouteGraph({
      ...first,
      name: selectedNameRoute.name,
      color: selectedColorRoute.color,
      coordinates: mergedCoordinates,
      lengthKm: Math.round(calculateLengthKmPrecise(mergedCoordinates.map(([lat, lng]) => L.latLng(lat, lng))) * 10) / 10,
      constructionCost: first.constructionCost + second.constructionCost + bridgeCost,
      riverCrossings: first.riverCrossings + second.riverCrossings,
      mountainSegments: first.mountainSegments + second.mountainSegments,
      branches: [...(first.branches ?? []), ...(second.branches ?? [])],
      nodes: [...mergeNodes, ...(first.nodes ?? []), ...(second.nodes ?? [])],
      segments: [...(first.segments ?? []), ...(second.segments ?? [])],
      servicePatterns: upsertEqualBranchPattern(
        [...(first.servicePatterns ?? []), ...(second.servicePatterns ?? [])],
        [...(first.branches ?? []), ...(second.branches ?? [])].map((branch) => branch.id),
        first.id,
      ),
    });
    networkState.routes = networkState.routes.filter((route) => route.id !== second.id).map((route) => (route.id === first.id ? merged : route));
    networkState.stations = mergeDuplicateStations(
      networkState.stations.map((station) => ({
        ...station,
        connectedRouteIds: Array.from(new Set(station.connectedRouteIds.map((id) => (id === second.id ? first.id : id)))),
      })),
    );
    operationsState.fleets = operationsState.fleets.map((fleet) => (fleet.routeId === second.id ? { ...fleet, routeId: first.id } : fleet));
    networkState.depots = networkState.depots.map((depot) => ({
      ...depot,
      connectedRouteIds: Array.from(new Set(depot.connectedRouteIds.map((id) => (id === second.id ? first.id : id)))),
    }));
    operationsState.expressConfigs = mergeExpressConfigs(first.id, second.id);
    financeState.economy = { ...financeState.economy, cash: financeState.economy.cash - subsidizedCost(bridgeCost), constructionSpent: financeState.economy.constructionSpent + subsidizedCost(bridgeCost) };
    cleanupTransferData();
    synchronizeGraphReferences();
    metaState.patch({ updatedAt: Date.now() });
    await flushStateSave();
    undoStack = [...undoStack, before].slice(-maxHistory);
    redoStack = [];
    endConnectionSession("completed");
    closeMergeDialog();
    selectRoute(first.id, false);
    requestUpdate("network-structure", first.id);
    showToast(`${merged.name}으로 연결했습니다 · ${formatCost(bridgeCost)} 반영`);
    playFeedback("confirm");
  } catch (error) {
    stateRecoveryCoordinator.recover(before, {
      scope: "partial",
      domains: ["network", "routes", "demand", "capacity", "congestion", "map-lines", "map-stations", "map-trains", "map-depots", "hud-finance", "hud-status", "active-panel"],
      rebuildRouter: true,
    });
    showError("노선 연결 중 문제가 발생해 전체 변경을 되돌렸습니다.");
    console.error(error);
  }
}

function findNearestRoutePoint(point: L.Point, preferredRouteId?: string) {
  let best: { route: RouteLine; latLng: LatLng; distancePx: number } | null = null;
  const orderedRoutes = preferredRouteId ? [...networkState.routes].sort((a, b) => Number(b.id === preferredRouteId) - Number(a.id === preferredRouteId)) : networkState.routes;
  for (const route of orderedRoutes) {
    for (const latLngs of getRoutePaths(route)) {
      for (let i = 1; i < latLngs.length; i += 1) {
        const start = map.latLngToContainerPoint(latLngs[i - 1]);
        const end = map.latLngToContainerPoint(latLngs[i]);
        const projected = projectPointOnSegment(point, start, end);
        const distancePx = point.distanceTo(projected.point);
        const preferredBias = route.id === preferredRouteId ? -4 : 0;
        if (!best || distancePx + preferredBias < best.distancePx) best = { route, latLng: map.containerPointToLatLng(projected.point), distancePx };
      }
    }
  }
  return best;
}

function findRouteSegmentAtPoint(route: RouteLine, point: L.Point) {
  let best: { segment: RouteSegment; latLng: LatLng; splitRatio: number; distance: number } | null = null;
  for (const segment of route.segments ?? []) {
    const startCoordinate = segment.coordinates[0];
    const endCoordinate = segment.coordinates.at(-1);
    if (!startCoordinate || !endCoordinate) continue;
    const start = map.latLngToContainerPoint(L.latLng(...startCoordinate));
    const end = map.latLngToContainerPoint(L.latLng(...endCoordinate));
    const projection = projectPointOnSegment(point, start, end);
    const distance = point.distanceTo(projection.point);
    if (!best || distance < best.distance) {
      best = {
        segment,
        latLng: map.containerPointToLatLng(projection.point),
        splitRatio: Math.max(0.001, Math.min(0.999, projection.t)),
        distance,
      };
    }
  }
  return best && best.distance <= 36 ? best : null;
}

function findNearestRouteCoordinate(point: L.Point, preferredRouteId: string | undefined, thresholdPx: number) {
  let best: { route: RouteLine; coordinateIndex: number; point: L.Point; distance: number } | null = null;
  const candidates = preferredRouteId ? networkState.routes.filter((route) => route.id === preferredRouteId) : networkState.routes;
  for (const route of candidates) {
    for (let index = 0; index < route.coordinates.length; index += 1) {
      const coordinate = route.coordinates[index];
      const screenPoint = map.latLngToContainerPoint(L.latLng(coordinate[0], coordinate[1]));
      const distance = point.distanceTo(screenPoint);
      if (distance <= thresholdPx && (!best || distance < best.distance)) best = { route, coordinateIndex: index, point: screenPoint, distance };
    }
  }
  if (best || !preferredRouteId) {
    if (best) return best;
    const lineSnap = findNearestRoutePoint(point, preferredRouteId);
    if (lineSnap && lineSnap.distancePx <= thresholdPx) {
      const coordinateIndex = lineSnap.route.coordinates
        .map((coordinate, index) => ({ index, distance: map.latLngToContainerPoint(L.latLng(...coordinate)).distanceTo(point) }))
        .sort((a, b) => a.distance - b.distance)[0]?.index;
      if (coordinateIndex !== undefined) {
        const coordinate = lineSnap.route.coordinates[coordinateIndex];
        return { route: lineSnap.route, coordinateIndex, point: map.latLngToContainerPoint(L.latLng(...coordinate)), distance: lineSnap.distancePx };
      }
    }
    return null;
  }
  return findNearestRouteCoordinate(point, undefined, thresholdPx);
}

/**
 * 좌표 기반 노선을 노드/세그먼트 그래프로 다시 정규화한다.
 * 편집·분기·병합 후 생길 수 있는 중복 노드를 정리하고 기존 세그먼트의 공사 속성은
 * 가능한 한 보존한다. 이후 역·분기·운행 패턴은 이 그래프 ID를 참조한다.
 */
function rebuildRouteGraph(route: RouteLine): RouteLine {
  if (route.coordinates.length < 2) return route;
  const branchSegmentIds = new Set((route.branches ?? []).flatMap((branch) => branch.segmentIds));
  const branchSegments = (route.segments ?? []).filter((segment) => branchSegmentIds.has(segment.id));
  const branchNodeIds = new Set([...(route.branches ?? []).flatMap((branch) => [branch.junctionNodeId, branch.terminalNodeId]), ...branchSegments.flatMap((segment) => [segment.fromNodeId, segment.toNodeId])]);
  const trunkNodes = route.coordinates.map((coordinate, index) => {
    const matchingNodes = (route.nodes ?? []).filter((node) => coordinatesEqual(node.position, coordinate));
    const existing = matchingNodes.find((node) => node.kind === "merge") ?? matchingNodes.find((node) => branchNodeIds.has(node.id)) ?? matchingNodes[0];
    return {
      id: existing?.id ?? stableEntityId("node", `${route.id}:${index}:${coordinate.join(",")}`),
      position: coordinate,
      kind: existing?.kind ?? ((index === 0 || index === route.coordinates.length - 1 ? "endpoint" : "control") as RouteNodeKind),
    };
  });
  const trunkNodeIds = new Set(trunkNodes.map((node) => node.id));
  const branchNodes = (route.nodes ?? []).filter((node) => branchNodeIds.has(node.id) && !trunkNodeIds.has(node.id));
  const existingTrunkSegments = (route.segments ?? []).filter((segment) => !branchSegmentIds.has(segment.id));
  const branchCost = branchSegments.reduce((sum, segment) => sum + segment.constructionCost, 0);
  const branchRiver = branchSegments.reduce((sum, segment) => sum + segment.terrainImpact.riverCrossings, 0);
  const branchMountain = branchSegments.reduce((sum, segment) => sum + segment.terrainImpact.mountainSegments, 0);
  const trunkCost = Math.max(0, route.constructionCost - branchCost);
  const trunkRiver = Math.max(0, route.riverCrossings - branchRiver);
  const trunkMountain = Math.max(0, route.mountainSegments - branchMountain);
  const rawSegmentLengths = route.coordinates.slice(1).map((coordinate, index) =>
    calculateLengthKmPrecise([
      L.latLng(route.coordinates[index][0], route.coordinates[index][1]),
      L.latLng(coordinate[0], coordinate[1]),
    ]),
  );
  const trunkLength = rawSegmentLengths.reduce((sum, length, index) => sum + ((route.disabledSegments ?? []).includes(index) ? 0 : length), 0) || 1;
  const trunkSegments = rawSegmentLengths.map((lengthKm, index): RouteSegment => {
    const fromNode = trunkNodes[index];
    const toNode = trunkNodes[index + 1];
    const existing = existingTrunkSegments.find(
      (segment) =>
        coordinatesEqual(segment.coordinates[0], fromNode.position) &&
        coordinatesEqual(segment.coordinates[segment.coordinates.length - 1], toNode.position),
    );
    const enabled = !(route.disabledSegments ?? []).includes(index);
    const ratio = enabled ? lengthKm / trunkLength : 0;
    return {
      id: existing?.id ?? stableEntityId("segment", `${route.id}:${fromNode.id}:${toNode.id}`),
      fromNodeId: fromNode.id,
      toNodeId: toNode.id,
      coordinates: [fromNode.position, toNode.position],
      lengthKm: Math.round(lengthKm * 1000) / 1000,
      terrainImpact: {
        riverCrossings: enabled && index < trunkRiver ? 1 : 0,
        mountainSegments: enabled && index < trunkMountain ? 1 : 0,
      },
      constructionMode: existing?.constructionMode ?? route.riverMode,
      constructionCost: Math.round(trunkCost * ratio),
      enabled,
    };
  });
  const branchIds = (route.branches ?? []).map((branch) => branch.id);
  const patterns = upsertEqualBranchPattern(route.servicePatterns ?? [], branchIds, route.id);
  return {
    ...route,
    nodes: dedupeById([...trunkNodes, ...branchNodes]),
    segments: dedupeById([...trunkSegments, ...branchSegments]),
    branches: route.branches ?? [],
    servicePatterns: patterns,
    visibility: route.visibility ?? "public",
    localServiceEnabled: route.localServiceEnabled ?? true,
    expressServiceEnabled: route.expressServiceEnabled ?? false,
    operationPaused: route.operationPaused ?? false,
  };
}

function upsertEqualBranchPattern(patterns: ServicePattern[], branchIds: string[], scopeId = branchIds.join(":") || "route") {
  const local = patterns.find((pattern) => pattern.kind === "local");
  const express = patterns.find((pattern) => pattern.kind === "express");
  return [
    {
      id: local?.id ?? stableEntityId("pattern", `${scopeId}:local`),
      name: local?.name ?? "일반 균등 운행",
      kind: "local" as const,
      branchIds,
      enabled: local?.enabled ?? true,
      dispatchMode: "equal" as const,
    },
    {
      id: express?.id ?? stableEntityId("pattern", `${scopeId}:express`),
      name: express?.name ?? "급행 균등 운행",
      kind: "express" as const,
      branchIds,
      enabled: express?.enabled ?? false,
      dispatchMode: "equal" as const,
    },
  ];
}

function dedupeById<T extends { id: string }>(items: T[]) {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

function coordinatesEqual(a: [number, number], b: [number, number]) {
  return Math.abs(a[0] - b[0]) < 0.000001 && Math.abs(a[1] - b[1]) < 0.000001;
}

function calculateLengthKmPrecise(points: LatLng[]) {
  let meters = 0;
  for (let index = 1; index < points.length; index += 1) meters += map.distance(points[index - 1], points[index]);
  return meters / 1000;
}

function distanceToCoordinatesMeters(point: LatLng, coordinates: Array<[number, number]>) {
  if (coordinates.length < 2) return Number.POSITIVE_INFINITY;
  const screenPoint = map.latLngToContainerPoint(point);
  let bestPx = Number.POSITIVE_INFINITY;
  for (let index = 1; index < coordinates.length; index += 1) {
    const start = map.latLngToContainerPoint(L.latLng(coordinates[index - 1][0], coordinates[index - 1][1]));
    const end = map.latLngToContainerPoint(L.latLng(coordinates[index][0], coordinates[index][1]));
    bestPx = Math.min(bestPx, pointLineDistance(screenPoint, start, end));
  }
  return bestPx * metersPerPixel();
}

function findNearestCoordinateIndex(coordinates: Array<[number, number]>, point: LatLng) {
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  coordinates.forEach((coordinate, index) => {
    const distance = map.distance(point, L.latLng(coordinate[0], coordinate[1]));
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });
  return bestIndex;
}

function findRouteInsertionIndex(coordinates: Array<[number, number]>, point: LatLng) {
  const screenPoint = map.latLngToContainerPoint(point);
  let bestIndex = 1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 1; index < coordinates.length; index += 1) {
    const start = map.latLngToContainerPoint(L.latLng(coordinates[index - 1][0], coordinates[index - 1][1]));
    const end = map.latLngToContainerPoint(L.latLng(coordinates[index][0], coordinates[index][1]));
    const distance = pointLineDistance(screenPoint, start, end);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function findNearestGraphNodeId(route: RouteLine | undefined, point: LatLng) {
  if (!route?.nodes?.length) return undefined;
  return route.nodes.reduce(
    (best, node) => {
      const distance = map.distance(point, L.latLng(node.position[0], node.position[1]));
      return distance < best.distance ? { id: node.id, distance } : best;
    },
    { id: route.nodes[0].id, distance: Number.POSITIVE_INFINITY },
  ).id;
}

function depotTouchesRoute(depot: Depot, route: RouteLine) {
  return routeNearPolygonMeters(route, depot.polygon.map(([lat, lng]) => L.latLng(lat, lng)), 30);
}

function cleanupTransferData() {
  const normalized = normalizeTransferLinks([...networkState.stations], [...networkState.transfers]);
  networkState.replace({
    routes: networkState.routes,
    stations: normalized.stations,
    transfers: normalized.transfers,
    depots: networkState.depots,
  });
}

/**
 * 노선 그래프를 재생성한 뒤 역과 분기 등이 가리키는 node/segment ID를 동기화한다.
 * 편집 후 존재하지 않는 ID가 저장 데이터에 남는 것을 막는 참조 무결성 정리 단계다.
 */
function synchronizeGraphReferences() {
  const synchronized = synchronizeNetworkReferences({
    routeIds: networkState.routes.map((route) => route.id),
    stations: [...networkState.stations],
    transfers: [...networkState.transfers],
    depots: [...networkState.depots],
    fleets: [...operationsState.fleets],
    expressConfigs: [...operationsState.expressConfigs],
    passengerGroups: [...demandState.passengerGroups],
    projects: [...constructionState.projects],
  });
  operationsState.fleets = synchronized.fleets;
  operationsState.expressConfigs = synchronized.expressConfigs;
  demandState.passengerGroups = synchronized.passengerGroups;
  constructionState.replaceProjects(synchronized.projects);
  const synchronizedStations = synchronized.stations.map((station) => {
    const connectedRouteIds = station.connectedRouteIds;
    const point = L.latLng(station.position[0], station.position[1]);
    return {
      ...station,
      connectedRouteIds,
      routeNodeIds: connectedRouteIds.map((routeId) => findNearestGraphNodeId(networkState.routes.find((route) => route.id === routeId), point)).filter((id): id is string => Boolean(id)),
    };
  });
  networkState.replace({
    routes: networkState.routes,
    stations: synchronizedStations,
    transfers: synchronized.transfers,
    depots: synchronized.depots,
  });
  const validRouteIds = new Set(networkState.routes.map((route) => route.id));
  const validStationIds = new Set(networkState.stations.map((station) => station.id));
  operationsState.services = operationsState.services
    .filter((service) => validRouteIds.has(service.ownerRouteId) && service.routeIds.length > 0 && service.routeIds.every((id) => validRouteIds.has(id)))
    .map((service) => normalizeOperatingService({
      ...service,
      stationIds: service.stationIds.filter((id) => validStationIds.has(id)),
      stopStationIds: service.stopStationIds.filter((id) => validStationIds.has(id)),
    }, validRouteIds))
    .filter((service) => service.stationIds.length >= 2 && service.pathCoordinates.length >= 2);
  const validServiceIds = new Set(operationsState.services.map((service) => service.id));
  operationsState.fleets = operationsState.fleets.filter((fleet) => !fleet.serviceId || validServiceIds.has(fleet.serviceId));
  trainPathGeometryCache.invalidate();
  reportIntegrityIssues();
}

function reportIntegrityIssues() {
  const issues = validateNetworkIntegrity({
    routeIds: networkState.routes.map((route) => route.id),
    stations: [...networkState.stations],
    transfers: [...networkState.transfers],
    depots: [...networkState.depots],
    fleets: [...operationsState.fleets],
    expressConfigs: [...operationsState.expressConfigs],
    passengerGroups: [...demandState.passengerGroups],
    projects: [...constructionState.projects],
    blueprintIds: constructionState.plans.flatMap((plan) => [
      plan.id,
      ...plan.routes.flatMap((route) => [route.id, ...route.segments.map((segment) => segment.id)]),
      ...plan.stations.map((station) => station.id),
      ...plan.depots.map((depot) => depot.id),
      ...(plan.connections ?? []).map((connection) => connection.id),
      ...(plan.junctions ?? []).map((junction) => junction.id),
    ]),
    numericState: { economy: financeState.economy, stationDemandStates: demandState.stationDemandStates, analysisState: analysisStateOwner.current, statisticsState: financeState.statistics },
  });
  if (issues.length > 0 && import.meta.env.DEV) {
    console.warn(`[integrity] ${issues.length} recoverable issue(s) detected`, issues);
  }
}

function mergeDuplicateStations(source: Station[]) {
  const result: Station[] = [];
  const replacementIds = new Map<string, string>();
  for (const station of source) {
    const duplicate = result.find((item) => map.distance(L.latLng(item.position[0], item.position[1]), L.latLng(station.position[0], station.position[1])) <= 18);
    if (!duplicate) {
      result.push(station);
      continue;
    }
    replacementIds.set(station.id, duplicate.id);
    duplicate.connectedRouteIds = Array.from(new Set([...duplicate.connectedRouteIds, ...station.connectedRouteIds]));
    duplicate.demand = Math.max(duplicate.demand, station.demand);
  }
  if (replacementIds.size > 0) {
    networkState.transfers = networkState.transfers.map((transfer) => ({
      ...transfer,
      stationIds: Array.from(new Set(transfer.stationIds.map((id) => replacementIds.get(id) ?? id))),
    }));
    operationsState.expressConfigs = operationsState.expressConfigs.map((config) => ({
      ...config,
      stopStationIds: Array.from(new Set(config.stopStationIds.map((id) => replacementIds.get(id) ?? id))),
    }));
  }
  return result;
}

function mergeExpressConfigs(firstId: string, secondId: string) {
  const first = operationsState.expressConfigs.find((config) => config.routeId === firstId) ?? getExpressConfig(firstId);
  const second = operationsState.expressConfigs.find((config) => config.routeId === secondId) ?? getExpressConfig(secondId);
  return [
    ...operationsState.expressConfigs.filter((config) => config.routeId !== firstId && config.routeId !== secondId),
    {
      ...first,
      routeId: firstId,
      unlocked: first.unlocked || second.unlocked,
      enabled: first.enabled || second.enabled,
      stopStationIds: Array.from(new Set([...first.stopStationIds, ...second.stopStationIds])),
    },
  ];
}

function smoothCoordinateBridge(a: [number, number], b: [number, number]) {
  const deltaLat = b[0] - a[0];
  const deltaLng = b[1] - a[1];
  const bendLat = -deltaLng * 0.09;
  const bendLng = deltaLat * 0.09;
  return [
    a,
    [roundCoord(a[0] + deltaLat * 0.33 + bendLat), roundCoord(a[1] + deltaLng * 0.33 + bendLng)] as [number, number],
    [roundCoord(a[0] + deltaLat * 0.67 + bendLat), roundCoord(a[1] + deltaLng * 0.67 + bendLng)] as [number, number],
    b,
  ];
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character] ?? character);
}

function findNearestRepairEndpoint(point: L.Point, thresholdPx: number): RouteRepair | null {
  let best: RouteRepair & { distancePx: number } | null = null;
  for (const route of networkState.routes) {
    for (const gapIndex of route.disabledSegments ?? []) {
      const before = map.latLngToContainerPoint(L.latLng(route.coordinates[gapIndex][0], route.coordinates[gapIndex][1]));
      const after = map.latLngToContainerPoint(L.latLng(route.coordinates[gapIndex + 1][0], route.coordinates[gapIndex + 1][1]));
      for (const candidate of [
        { start: before, end: after },
        { start: after, end: before },
      ]) {
        const distancePx = point.distanceTo(candidate.start);
        if (distancePx <= thresholdPx && (!best || distancePx < best.distancePx)) best = { routeId: route.id, gapIndex, ...candidate, distancePx };
      }
    }
  }
  return best ? { routeId: best.routeId, gapIndex: best.gapIndex, start: best.start, end: best.end } : null;
}

function renderRepairGuide() {
  mapLayers.clear("repair-guide");
  if (activeTool !== "reconnect") return;
  for (const route of networkState.routes) {
    for (const gapIndex of route.disabledSegments ?? []) {
      const start = L.latLng(route.coordinates[gapIndex][0], route.coordinates[gapIndex][1]);
      const end = L.latLng(route.coordinates[gapIndex + 1][0], route.coordinates[gapIndex + 1][1]);
      const danger = themeTokenColor("--signal-danger", "#C8242C");
      L.polyline([start, end], { color: danger, weight: 2, opacity: 0.9, dashArray: "4 5", interactive: false }).addTo(repairGuideLayer);
      for (const endpoint of [start, end]) {
        L.circleMarker(endpoint, { radius: 9, color: themeTokenColor("--surface-0", "#FBFAF6"), weight: 2, fillColor: danger, fillOpacity: 1, interactive: false }).addTo(repairGuideLayer);
      }
    }
  }
}

function findRoutesNearLatLng(point: LatLng, thresholdM: number) {
  return networkState.routes.filter((route) => distanceToRouteMeters(point, route) <= thresholdM).map((route) => route.id);
}

function findNearestRouteEndpoint(point: L.Point, thresholdPx: number, preferredRouteId?: string | null, excludedRouteId?: string): RouteExtension | null {
  let best: RouteExtension & { distancePx: number } | null = null;
  const orderedRoutes = preferredRouteId ? [...networkState.routes].sort((a, b) => Number(b.id === preferredRouteId) - Number(a.id === preferredRouteId)) : networkState.routes;
  for (const route of orderedRoutes) {
    if (route.id === excludedRouteId) continue;
    if (route.coordinates.length < 2 || coordinatesEqual(route.coordinates[0], route.coordinates.at(-1)!)) continue;
    const endpointCandidates = [
      { atStart: true, coordinate: route.coordinates[0] },
      { atStart: false, coordinate: route.coordinates[route.coordinates.length - 1] },
    ];
    for (const candidate of endpointCandidates) {
      const endpoint = map.latLngToContainerPoint(L.latLng(candidate.coordinate[0], candidate.coordinate[1]));
      const distancePx = point.distanceTo(endpoint);
      const adjustedDistance = distancePx + (route.id === preferredRouteId ? -5 : 0);
      if (distancePx > thresholdPx || (best && adjustedDistance >= best.distancePx)) continue;
      best = { routeId: route.id, atStart: candidate.atStart, endpoint, distancePx: adjustedDistance };
    }
  }
  return best ? { routeId: best.routeId, atStart: best.atStart, endpoint: best.endpoint } : null;
}

/**
 * 차량기지와 노선의 연결을 다시 계산한다. 연결은 기지를 지을 때만 정해져서, 나중에 노선을 기지까지 연장하거나
 * 기지 옆에 새 노선을 깔아도 연결되지 않았다(기지가 "안 지어진 것"처럼 보임). 건설 때와 같은 30m 규칙으로 새로 닿은 노선을 더하고,
 * 사라진 노선은 뺀다. 기존 연결은 유지한다.
 */
function refreshDepotConnections() {
  const routeIds = new Set(networkState.routes.map((route) => route.id));
  let changed = false;
  const depots = networkState.depots.map((depot) => {
    const near = findRoutesNearPolygon(depot.polygon.map(([lat, lng]) => L.latLng(lat, lng)), 30);
    const next = Array.from(new Set([...depot.connectedRouteIds.filter((id) => routeIds.has(id)), ...near]));
    if (next.length === depot.connectedRouteIds.length && next.every((id, index) => id === depot.connectedRouteIds[index])) return depot;
    changed = true;
    return { ...depot, connectedRouteIds: next };
  });
  if (changed) networkState.depots = depots;
}

function findRoutesNearPolygon(points: LatLng[], thresholdM: number) {
  return networkState.routes
    .filter((route) => routeNearPolygonMeters(route, points, thresholdM))
    .map((route) => route.id);
}

/**
 * 노선이 기지 경계 안을 지나거나 thresholdM 안에 닿는지.
 * 화면 픽셀 좌표는 Leaflet이 정수로 반올림해 멀리 볼 때(1px ≈ 30m) 30m 판정이 틀어지므로,
 * 확대 단계와 상관없이 같은 결과가 나오도록 반올림 없는 메르카토르 미터 좌표에서 판정한다.
 */
function routeNearPolygonMeters(route: Pick<RouteLine, "coordinates">, points: LatLng[], thresholdM: number) {
  if (points.length === 0) return false;
  const project = (latLng: LatLng) => L.CRS.EPSG3857.project(latLng);
  const latitude = points.reduce((sum, point) => sum + point.lat, 0) / points.length;
  const threshold = thresholdM / Math.cos((latitude * Math.PI) / 180);
  return routeTouchesDepotArea(route.coordinates.map(([lat, lng]) => project(L.latLng(lat, lng))), points.map(project), threshold);
}

function routeTouchesDepotArea(routePoints: L.Point[], polygon: L.Point[], thresholdPx: number) {
  for (let routeIndex = 1; routeIndex < routePoints.length; routeIndex += 1) {
    const start = routePoints[routeIndex - 1];
    const end = routePoints[routeIndex];
    if (pointInPolygon(start, polygon) || pointInPolygon(end, polygon)) return true;
    for (let polygonIndex = 0; polygonIndex < polygon.length; polygonIndex += 1) {
      const sideStart = polygon[polygonIndex];
      const sideEnd = polygon[(polygonIndex + 1) % polygon.length];
      if (segmentsIntersect(start, end, sideStart, sideEnd)) return true;
      if (pointLineDistance(start, sideStart, sideEnd) <= thresholdPx || pointLineDistance(end, sideStart, sideEnd) <= thresholdPx) return true;
      if (pointLineDistance(sideStart, start, end) <= thresholdPx || pointLineDistance(sideEnd, start, end) <= thresholdPx) return true;
    }
  }
  return false;
}

function pointInPolygon(point: L.Point, polygon: L.Point[]) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index];
    const prior = polygon[previous];
    const intersects = current.y > point.y !== prior.y > point.y && point.x < ((prior.x - current.x) * (point.y - current.y)) / (prior.y - current.y) + current.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function segmentsIntersect(a: L.Point, b: L.Point, c: L.Point, d: L.Point) {
  const orientation = (first: L.Point, second: L.Point, third: L.Point) => (second.x - first.x) * (third.y - first.y) - (second.y - first.y) * (third.x - first.x);
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  return (abC === 0 && pointLineDistance(c, a, b) < 0.01) || (abD === 0 && pointLineDistance(d, a, b) < 0.01) || (cdA === 0 && pointLineDistance(a, c, d) < 0.01) || (cdB === 0 && pointLineDistance(b, c, d) < 0.01) || (abC > 0) !== (abD > 0) && (cdA > 0) !== (cdB > 0);
}

function metersPerPixel() {
  return map.distance(map.containerPointToLatLng([0, 0]), map.containerPointToLatLng([1, 0]));
}

function renderDepotConnectionGuide() {
  mapLayers.clear("depot-guide");
  if (activeTool !== "depot") return;
  if (networkState.routes.length === 0) {
    setText(facilityReadout, "노선 없이도 차량기지를 단독 건설할 수 있습니다");
    return;
  }
  for (const route of networkState.routes) {
    L.polyline(route.coordinates.map(([lat, lng]) => L.latLng(lat, lng)), {
      color: themeTokenColor("--signal-ok", "#1D7F47"),
      weight: 18,
      opacity: 0.22,
      lineCap: "round",
      lineJoin: "round",
      interactive: false,
    }).addTo(depotGuideLayer);
  }
}

function updateDepotPreviewConnection(points: L.Point[]) {
  if (!previewPolygon) return;
  const polygon = closeLatLngRing(points.map((point) => map.containerPointToLatLng(point)));
  const connected = findRoutesNearPolygon(polygon, 30).length > 0;
  const depotColor = connected ? themeTokenColor("--signal-ok", "#1D7F47") : themeTokenColor("--signal-info", "#1D5FC2");
  previewPolygon.setStyle({ color: depotColor, fillColor: depotColor });
  setText(facilityReadout, connected ? "노선 연결 가능" : "단독 차량기지로 건설 가능");
}

function findNearestStation(point: L.Point, thresholdPx: number) {
  let best: { station: Station; distancePx: number } | null = null;
  for (const station of networkState.stations) {
    const stationPoint = map.latLngToContainerPoint(L.latLng(station.position[0], station.position[1]));
    const distancePx = stationPoint.distanceTo(point);
    if (distancePx <= thresholdPx && (!best || distancePx < best.distancePx)) best = { station, distancePx };
  }
  return best?.station ?? null;
}

function distanceToRouteMeters(point: LatLng, route: RouteLine) {
  const screenPoint = map.latLngToContainerPoint(point);
  let bestPx = Number.POSITIVE_INFINITY;
  for (const path of getRoutePaths(route)) {
    for (let i = 1; i < path.length; i += 1) {
      const start = map.latLngToContainerPoint(path[i - 1]);
      const end = map.latLngToContainerPoint(path[i]);
      bestPx = Math.min(bestPx, pointLineDistance(screenPoint, start, end));
    }
  }
  const meterPerPx = map.distance(map.containerPointToLatLng([0, 0]), map.containerPointToLatLng([1, 0]));
  return bestPx * meterPerPx;
}

function estimateStationDemand(position: LatLng, routeCountAtStation: number) {
  const center = L.latLng(cityConfigs[metaState.current.cityId].center);
  const centrality = Math.max(0.35, 1.5 - map.distance(position, center) / 18000);
  const city = cityConfigs[metaState.current.cityId];
  const difficulty = difficultyConfigs[metaState.current.difficulty];
  return Math.round((5200 + routeCountAtStation * 2100) * centrality * city.demandMultiplier * difficulty.demandMultiplier);
}

function calculateTransferDistance(selectedStations: Station[]) {
  let distance = 0;
  for (let i = 1; i < selectedStations.length; i += 1) {
    const a = L.latLng(selectedStations[i - 1].position[0], selectedStations[i - 1].position[1]);
    const b = L.latLng(selectedStations[i].position[0], selectedStations[i].position[1]);
    distance += map.distance(a, b);
  }
  return Math.round(distance);
}

/**
 * 사용자가 그린 공사안을 구간별로 분석해 비용·기간·지형 영향·경고를 만든다.
 * 하천 교차는 사용자가 교량/터널을 선택해야 최종 비용이 정해지며, previousChoices로
 * 다시 그리는 동안 이미 선택한 방식을 유지한다.
 */
function analyzeConstruction(
  kind: ConstructionDraftKind,
  points: LatLng[],
  routeId?: string,
  previousChoices: RiverCrossingChoice[] = [],
): ConstructionAnalysis {
  const city = cityConfigs[metaState.current.cityId];
  const difficulty = difficultyConfigs[metaState.current.difficulty];
  const trainType = kind === "depot" ? null : draftTrainType(routeId);
  // 차종별 km당 공사비 배율 (트램 낮음 · GTX 대심도 높음)
  const typeCost = trainType ? trainConstructionRules[trainType].costMultiplier : 1;
  const screenPoints = points.map((point) => map.latLngToContainerPoint(point));
  const crossings = detectRiverCrossings(screenPoints, previousChoices);
  const crossingIdsBySegment = new Map<number, string[]>();
  crossings.forEach((crossing) => {
    crossingIdsBySegment.set(crossing.segmentIndex, [...(crossingIdsBySegment.get(crossing.segmentIndex) ?? []), crossing.id]);
  });
  const mountainObstacles = knownObstacles.filter((obstacle) => obstacle.kind === "mountain");
  const segments: ConstructionSegmentImpact[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const lengthKm = map.distance(points[index], points[index + 1]) / 1000;
    const mountainHit = mountainObstacles.some((obstacle) =>
      obstacle.points.some((obstaclePoint) => pointLineDistance(obstaclePoint, screenPoints[index], screenPoints[index + 1]) <= 24),
    );
    const mountainLengthKm = mountainHit ? lengthKm : 0;
    segments.push({
      index,
      coordinates: [
        [roundCoord(points[index].lat), roundCoord(points[index].lng)],
        [roundCoord(points[index + 1].lat), roundCoord(points[index + 1].lng)],
      ],
      lengthKm: Math.round(lengthKm * 1000) / 1000,
      mountainLengthKm: Math.round(mountainLengthKm * 1000) / 1000,
      riverCrossingIds: crossingIdsBySegment.get(index) ?? [],
      baseCost: Math.round(lengthKm * baseCostPerKm * city.constructionMultiplier * difficulty.costMultiplier * typeCost),
      mountainCost: Math.round(mountainLengthKm * mountainCostPerKm * city.mountainMultiplier * difficulty.costMultiplier * typeCost),
    });
  }
  const lengthKm = segments.reduce((sum, segment) => sum + segment.lengthKm, 0);
  const baseCost = segments.reduce((sum, segment) => sum + segment.baseCost, 0);
  const mountainLengthKm = segments.reduce((sum, segment) => sum + segment.mountainLengthKm, 0);
  const mountainCost = segments.reduce((sum, segment) => sum + segment.mountainCost, 0);
  const riverCost = Math.round(crossings.reduce((sum, crossing) => sum + (crossing.mode ? getRiverCrossingCost(crossing.mode) : 0), 0) * typeCost);
  const totalCost = directBuildTotal(baseCost + mountainCost + riverCost);
  const stationInstallCount = countStationsNearDraft(points, routeId);
  const depotConnected = isDraftDepotConnected(points, routeId);
  const durationDays = Math.max(
    kind === "depot" ? 0 : 7,
    Math.round(
      lengthKm * baseConstructionDaysPerKm +
        mountainLengthKm * 80 +
        crossings.reduce((sum, crossing) => sum + (crossing.mode === "bridge" ? bridgeConstructionDays : crossing.mode === "tunnel" ? tunnelConstructionDays : 0), 0),
    ),
  );
  const warnings = collectConstructionWarnings({
    kind,
    points,
    routeId,
    lengthKm,
    totalCost,
    crossings,
    depotConnected,
    stationInstallCount,
    trainType,
    screenPoints,
  });
  return {
    segments,
    lengthKm,
    baseCost,
    mountainLengthKm,
    mountainCost,
    riverCrossings: crossings,
    riverCost,
    stationInstallCount,
    depotConnected,
    totalCost,
    balanceAfter: financeState.economy.cash - subsidizedCost(totalCost),
    durationDays,
    warnings,
  };
}

function detectRiverCrossings(routePoints: L.Point[], previousChoices: RiverCrossingChoice[]) {
  const riverObstacles = knownObstacles.filter((obstacle) => obstacle.kind === "river");
  const crossings: RiverCrossingChoice[] = [];
  riverObstacles.forEach((obstacle, obstacleIndex) => {
    let best: { segmentIndex: number; distance: number; position: L.Point } | null = null;
    for (let segmentIndex = 0; segmentIndex < routePoints.length - 1; segmentIndex += 1) {
      for (const obstaclePoint of obstacle.points) {
        const projected = projectPointOnSegment(obstaclePoint, routePoints[segmentIndex], routePoints[segmentIndex + 1]).point;
        const distance = obstaclePoint.distanceTo(projected);
        if (distance <= 18 && (!best || distance < best.distance)) best = { segmentIndex, distance, position: projected };
      }
    }
    if (!best) return;
    const latLng = map.containerPointToLatLng(best.position);
    const id = `river-${obstacleIndex}-${best.segmentIndex}`;
    const previous = previousChoices.find((choice) => choice.id === id);
    crossings.push({
      id,
      segmentIndex: best.segmentIndex,
      position: [roundCoord(latLng.lat), roundCoord(latLng.lng)],
      mode: previous?.mode ?? null,
    });
  });
  return crossings.slice(0, 12);
}

function getRiverCrossingCost(mode: ConstructionMode) {
  const city = cityConfigs[metaState.current.cityId];
  const difficulty = difficultyConfigs[metaState.current.difficulty];
  return Math.round(
    (mode === "bridge" ? bridgeCostPerCrossing : tunnelCostPerCrossing) *
      city.riverMultiplier *
      city.constructionMultiplier *
      difficulty.costMultiplier,
  );
}

/**
 * 보유하지 않은 시·군을 지나면 그 지역 이름을 알려 준다. 예전 65km 반경 규칙을 대신한다.
 * 건설 검토는 매번 그리며 도는 경로라 동기로 판정하고, 판정에 필요한 조각은 미리 불러 두었다고 본다
 * (보유 지역과 그 이웃은 applyState·구매 때 ensureOwnedRegionGeometry로 받아 둔다).
 */
function constructionRegionWarning(points: LatLng[]): ConstructionWarning | null {
  const cityId = metaState.current.cityId;
  if (!getCoreRegionId(cityId) || points.length === 0) return null;
  const owned = currentOwnedRegionIds();
  const violation = regionAccessViolation(cityId, owned, {
    polylines: [points.map((point) => [point.lat, point.lng] as [number, number])],
  });
  const message = describeRegionAccessViolation(cityId, owned, violation);
  if (!message) return null;
  // 먼 지역까지 그리려 할 때는 그 시·도 조각을 받아 두고, 다음 표본부터 정확히 판정한다.
  void ensureRegionGeometry(regionIdsNearGeometry({ polylines: [points.map((point) => [point.lat, point.lng] as [number, number])] }));
  return { code: "unsupported-area", severity: "error", message };
}

/** 계획 전환에서 선택한 선로·역·기지·연결 공사가 모두 보유 지역 안인지 검사한다. */
function planConversionRegionWarning(
  plan: ConstructionPlan,
  selection: Array<{ kind: string; assetId: string; routeId: string }>,
): ConstructionWarning | null {
  const cityId = metaState.current.cityId;
  const owned = currentOwnedRegionIds();
  const violation = planConversionRegionViolation(cityId, plan, selection, owned);
  const message = describeRegionAccessViolation(cityId, owned, violation);
  return message ? { code: "unsupported-area", severity: "error", message } : null;
}

function collectConstructionWarnings(input: {
  kind: ConstructionDraftKind;
  points: LatLng[];
  routeId?: string;
  lengthKm: number;
  totalCost: number;
  crossings: RiverCrossingChoice[];
  depotConnected: boolean;
  stationInstallCount: number;
  trainType?: TrainType | null;
  screenPoints?: L.Point[];
}) {
  const warnings: ConstructionWarning[] = [];
  if (input.trainType) {
    const spec = trainCatalog[input.trainType];
    warnings.push({ code: "train-type", severity: "info", message: `${spec.label} 기준: ${trainConstructionRules[input.trainType].summary}` });
    for (const violation of checkTrainRules({
      trainType: input.trainType,
      label: spec.label,
      turnAnglesDeg: turnAngles(input.screenPoints ?? []),
      stationSpacingsKm: nearestStationSpacingsKm(input.points, input.routeId),
      crossingModes: input.crossings.map((crossing) => crossing.mode),
    })) warnings.push(violation);
  }
  if (input.kind !== "depot" && input.lengthKm * 1000 < 50)
    warnings.push({ code: "too-short", severity: "error", message: `구간 길이가 ${Math.round(input.lengthKm * 1000)}m입니다. 50m 이상이어야 합니다.` });
  else if (input.kind !== "depot" && input.lengthKm * 1000 < 180)
    warnings.push({ code: "short-section", severity: "warning", message: "매우 짧은 구간입니다. 향후 선형 수정이 어려울 수 있습니다." });
  if (metaState.current.mode === "career" && input.totalCost > financeState.economy.cash)
    warnings.push({ code: "insufficient-funds", severity: "error", message: `자금이 ${formatCost(subsidizedCost(input.totalCost) - financeState.economy.cash)} 부족합니다.` });
  if (input.crossings.some((crossing) => !crossing.mode))
    warnings.push({ code: "river-choice", severity: "error", message: "각 강 통과 지점의 교량 또는 지하 방식을 선택하세요." });
  if (!input.depotConnected && input.kind !== "repair" && input.kind !== "edit")
    warnings.push({ code: "depot-unconnected", severity: "warning", message: "차량기지와 연결되지 않았습니다. 열차 투입 전 기지를 연결하세요." });
  if (hasAbnormalSelfIntersection(input.points))
    warnings.push({ code: "self-intersection", severity: "warning", message: "노선이 비정상적으로 자기 교차합니다. 경로를 확인하세요." });
  const regionWarning = constructionRegionWarning(input.points);
  if (regionWarning) warnings.push(regionWarning);
  if (!input.trainType && hasShortStationSpacing(input.points, input.routeId))
    warnings.push({ code: "station-spacing", severity: "warning", message: "일부 역 간격이 250m 미만입니다. 운행 효율이 낮아질 수 있습니다." });
  if ((input.kind === "edit" || input.kind === "repair") && countOrphanedStations(input.points, input.routeId) > 0)
    warnings.push({
      code: "orphaned-station",
      severity: "warning",
      message: `수정 후 ${countOrphanedStations(input.points, input.routeId)}개 역이 노선에서 고립될 수 있습니다.`,
    });
  const capacityShortage = calculateDepotCapacityShortage(input.routeId);
  if (capacityShortage > 0)
    warnings.push({ code: "depot-capacity", severity: "warning", message: `차량기지 수용량이 ${capacityShortage}편성 부족합니다.` });
  if (input.stationInstallCount === 0 && input.kind === "route")
    warnings.push({ code: "no-stations", severity: "info", message: "현재 계획에 연결되는 역이 없습니다. 완공 후 역을 설치할 수 있습니다." });
  return warnings;
}

function countStationsNearDraft(points: LatLng[], routeId?: string) {
  return networkState.stations.filter((station) => {
    if (routeId && station.connectedRouteIds.includes(routeId)) return true;
    return distanceToCoordinatesMeters(L.latLng(station.position[0], station.position[1]), points.map((point) => [point.lat, point.lng])) <= 55;
  }).length;
}

function isDraftDepotConnected(points: LatLng[], routeId?: string) {
  if (routeId && networkState.depots.some((depot) => depot.connectedRouteIds.includes(routeId))) return true;
  const draftRoute = {
    id: "draft",
    name: "draft",
    color: "#fff",
    coordinates: points.map((point) => [point.lat, point.lng] as [number, number]),
    lengthKm: 0,
    constructionCost: 0,
    riverCrossings: 0,
    mountainSegments: 0,
    riverMode: "bridge" as const,
  };
  return networkState.depots.some((depot) => routeNearPolygonMeters(draftRoute, depot.polygon.map(([lat, lng]) => L.latLng(lat, lng)), 30));
}

/** 작도 중인 노선의 차종. 연장·편집은 대상 노선(실제·계획) 차종, 새 노선은 노선 설정에서 고른 차종. */
function draftTrainType(routeId?: string): TrainType {
  if (routeId) {
    const actual = networkState.routes.find((route) => route.id === routeId);
    if (actual) return routeTrainType(actual);
    const planned = constructionState.plans.flatMap((plan) => plan.routes).find((route) => route.id === routeId);
    if (planned) return normalizeTrainType(planned.trainType);
  }
  return draftRouteTrainType;
}

/** 노선 위(또는 작도 경로 가까이)의 역마다 가장 가까운 다른 역까지 거리(km). */
function nearestStationSpacingsKm(points: LatLng[], routeId?: string) {
  const relevant = networkState.stations.filter((station) => {
    if (routeId && station.connectedRouteIds.includes(routeId)) return true;
    return distanceToCoordinatesMeters(L.latLng(station.position[0], station.position[1]), points.map((point) => [point.lat, point.lng])) <= 55;
  });
  return relevant.map((station, index) => {
    let nearest = Infinity;
    relevant.forEach((other, otherIndex) => {
      if (otherIndex !== index) nearest = Math.min(nearest, map.distance(L.latLng(station.position[0], station.position[1]), L.latLng(other.position[0], other.position[1])) / 1000);
    });
    return nearest;
  }).filter(Number.isFinite);
}

function hasShortStationSpacing(points: LatLng[], routeId?: string) {
  const relevant = networkState.stations.filter((station) => {
    if (routeId && station.connectedRouteIds.includes(routeId)) return true;
    return distanceToCoordinatesMeters(L.latLng(station.position[0], station.position[1]), points.map((point) => [point.lat, point.lng])) <= 55;
  });
  for (let first = 0; first < relevant.length; first += 1) {
    for (let second = first + 1; second < relevant.length; second += 1) {
      if (
        map.distance(
          L.latLng(relevant[first].position[0], relevant[first].position[1]),
          L.latLng(relevant[second].position[0], relevant[second].position[1]),
        ) < 250
      )
        return true;
    }
  }
  return false;
}

function countOrphanedStations(points: LatLng[], routeId?: string) {
  if (!routeId) return 0;
  const coordinates = points.map((point) => [point.lat, point.lng] as [number, number]);
  return networkState.stations.filter(
    (station) =>
      station.connectedRouteIds.length === 1 &&
      station.connectedRouteIds[0] === routeId &&
      distanceToCoordinatesMeters(L.latLng(station.position[0], station.position[1]), coordinates) > 75,
  ).length;
}

function calculateDepotCapacityShortage(routeId?: string) {
  if (!routeId) return 0;
  const fleetSets = getFleetsServingRoute(routeId).reduce((sum, fleet) => sum + fleet.sets, 0);
  const capacity = networkState.depots.filter((depot) => depot.connectedRouteIds.includes(routeId)).reduce((sum, depot) => sum + depot.capacity, 0);
  return Math.max(0, fleetSets - capacity);
}

function hasAbnormalSelfIntersection(points: LatLng[]) {
  const screen = points.map((point) => map.latLngToContainerPoint(point));
  for (let first = 0; first < screen.length - 1; first += 1) {
    for (let second = first + 2; second < screen.length - 1; second += 1) {
      if (first === 0 && second === screen.length - 2) continue;
      if (segmentsIntersect(screen[first], screen[first + 1], screen[second], screen[second + 1])) return true;
    }
  }
  return false;
}

function renderConstructionDraftMap() {
  if (!constructionDraft) {
    constructionRenderer.reconcileDrafts([]);
    return;
  }
  const hasError = constructionDraft.analysis.warnings.some((warning) => warning.severity === "error");
  const entity: ConstructionDraftRenderEntity = {
    id: `draft:${constructionDraft.id}`,
    lines: [],
    markers: [],
    valid: !hasError,
  };
  if (constructionDraft.kind === "depot" && constructionDraft.polygon) {
    entity.polygon = constructionDraft.polygon.map((point) => [point.lat, point.lng]);
    constructionRenderer.reconcileDrafts([entity]);
    return;
  }
  const color = resolveReferencedLineColor(
    constructionDraft.routeId,
    networkState.routes,
    getActivePlan(false)?.routes ?? [],
    selectedColor,
  );
  const points = constructionDraft.points.map((point) => [point.lat, point.lng] as [number, number]);
  entity.lines.push(
    { points, color: "#ffffff", weight: 12, opacity: 0.76, dashArray: "12 9" },
    { points, color, weight: 7, opacity: 0.82, dashArray: "12 9" },
  );
  for (const segment of constructionDraft.analysis.segments.filter((item) => item.mountainLengthKm > 0)) {
    entity.lines.push({ points: segment.coordinates, color: themeTokenColor("--signal-caution", "#F2BE00"), weight: 9, opacity: 0.9, dashArray: "5 5" });
  }
  for (const crossing of constructionDraft.analysis.riverCrossings) {
    const colorForCrossing = crossing.mode === "bridge"
      ? themeTokenColor("--signal-caution", "#F2BE00")
      : crossing.mode === "tunnel"
        ? themeTokenColor("--signal-info", "#1D5FC2")
        : themeTokenColor("--signal-danger", "#C8242C");
    entity.markers.push({ position: crossing.position, color: colorForCrossing });
  }
  constructionRenderer.reconcileDrafts([entity]);
}

function formatConstructionDuration(days: number) {
  if (days < 60) return `${Math.max(1, Math.round(days))}일`;
  return `약 ${(days / 30).toFixed(days >= 300 ? 0 : 1)}개월`;
}

function smoothScreenPoints(points: L.Point[]) {
  const simplified = simplifyPoints(points, 8);
  const resampled = resamplePoints(simplified, 24);
  return chaikin(resampled, 2);
}

function simplifyPoints(points: L.Point[], tolerance: number) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  simplifySection(points, 0, points.length - 1, tolerance, keep);
  return points.filter((_, index) => keep[index] === 1);
}

function simplifySection(points: L.Point[], first: number, last: number, tolerance: number, keep: Uint8Array) {
  let maxDistance = 0;
  let index = first;
  for (let i = first + 1; i < last; i += 1) {
    const distance = pointLineDistance(points[i], points[first], points[last]);
    if (distance > maxDistance) {
      maxDistance = distance;
      index = i;
    }
  }
  if (maxDistance <= tolerance) return;
  keep[index] = 1;
  simplifySection(points, first, index, tolerance, keep);
  simplifySection(points, index, last, tolerance, keep);
}

function resamplePoints(points: L.Point[], spacing: number) {
  if (points.length <= 2) return points;
  const result = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const segmentLength = start.distanceTo(end);
    if (segmentLength === 0) continue;
    let distance = spacing - carry;
    while (distance < segmentLength) {
      const ratio = distance / segmentLength;
      result.push(L.point(start.x + (end.x - start.x) * ratio, start.y + (end.y - start.y) * ratio));
      distance += spacing;
    }
    carry = segmentLength - (distance - spacing);
  }
  result.push(points[points.length - 1]);
  return result;
}

function chaikin(points: L.Point[], iterations: number) {
  let current = points;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    if (current.length <= 2) return current;
    const next = [current[0]];
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i];
      const b = current[i + 1];
      next.push(L.point(a.x * 0.75 + b.x * 0.25, a.y * 0.75 + b.y * 0.25));
      next.push(L.point(a.x * 0.25 + b.x * 0.75, a.y * 0.25 + b.y * 0.75));
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

function pointLineDistance(point: L.Point, start: L.Point, end: L.Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return point.distanceTo(start);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
  return point.distanceTo(L.point(start.x + t * dx, start.y + t * dy));
}

function projectPointOnSegment(point: L.Point, start: L.Point, end: L.Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const denominator = dx * dx + dy * dy;
  const t = denominator === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / denominator));
  return { point: L.point(start.x + t * dx, start.y + t * dy), t };
}

function calculatePolygonAreaHa(points: LatLng[]) {
  const origin = points[0];
  const projected = points.map((point) => {
    const x = map.distance(origin, L.latLng(origin.lat, point.lng)) * (point.lng < origin.lng ? -1 : 1);
    const y = map.distance(origin, L.latLng(point.lat, origin.lng)) * (point.lat < origin.lat ? -1 : 1);
    return { x, y };
  });
  let area = 0;
  for (let i = 0; i < projected.length; i += 1) {
    const next = projected[(i + 1) % projected.length];
    area += projected[i].x * next.y - next.x * projected[i].y;
  }
  return Math.round((Math.abs(area) / 2 / 10000) * 10) / 10;
}

function polylinePixelLength(points: L.Point[]) {
  let length = 0;
  for (let i = 1; i < points.length; i += 1) length += points[i - 1].distanceTo(points[i]);
  return length;
}

function polygonAreaPx(points: L.Point[]) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    area += points[i].x * next.y - next.x * points[i].y;
  }
  return Math.abs(area) / 2;
}

function closeLatLngRing(points: LatLng[]) {
  const first = points[0];
  const last = points[points.length - 1];
  if (first.distanceTo(last) < 1) return points;
  return [...points, first];
}

// 변경 직전의 전체 상태 스냅샷을 보관한다. 편집 작업은 mutate 전에 호출해야 한다.
function pushHistory() {
  undoStack = [...undoStack, cloneState()].slice(-maxHistory);
}

function undo() {
  if (undoStack.length === 0) return;
  redoStack = [...redoStack, cloneState()].slice(-maxHistory);
  stateRecoveryCoordinator.recover(undoStack[undoStack.length - 1], {
    scope: "full",
    domains: [],
    rebuildRouter: true,
  });
  undoStack = undoStack.slice(0, -1);
  requestStateSave();
  playFeedback("cancel");
}

function redo() {
  if (redoStack.length === 0) return;
  undoStack = [...undoStack, cloneState()].slice(-maxHistory);
  stateRecoveryCoordinator.recover(redoStack[redoStack.length - 1], {
    scope: "full",
    domains: [],
    rebuildRouter: true,
  });
  redoStack = redoStack.slice(0, -1);
  requestStateSave();
  playFeedback("confirm");
}

function cloneState(): SaveState {
  const network = networkState.snapshot();
  return captureGameState<SaveState>(
    currentSaveSchemaVersion,
    metaState.snapshot(),
    network.routes,
    network.stations,
    network.transfers,
    network.depots,
    constructionState.plans,
    constructionState.planGroups,
    diagramStateOwner.current,
    analysisStateOwner.current,
    financeState.statistics,
    constructionState.projects,
    newsEventState.current,
    operationsState.fleets,
    operationsState.services,
    operationsState.expressConfigs,
    [...demandState.passengerGroups],
    loanState.current,
    financeState.economy,
    [...demandState.demandZones],
    [...demandState.stationDemandStates],
  );
}

function migrateLegacyFleetsToOperatingServices() {
  for (const route of networkState.routes) {
    const legacyFleets = operationsState.fleets.filter((fleet) => fleet.routeId === route.id && !fleet.serviceId);
    if (legacyFleets.length === 0) continue;
    let service = operationsState.services.find((item) => item.ownerRouteId === route.id);
    if (!service) {
      const option = getOperatingServicePathOptions(route.id)[0];
      const routeStationIds = option?.stationIds ?? networkState.stations.filter((station) => station.connectedRouteIds.includes(route.id)).map((station) => station.id);
      service = {
        id: stableEntityId("service", `${route.id}:legacy-default`),
        name: `${route.name} 기본 계통`,
        ownerRouteId: route.id,
        routeIds: [route.id],
        branchIds: option?.branchIds ?? [],
        pathOptionId: option?.id ?? `${route.id}:trunk`,
        pathCoordinates: option?.points.map((point) => [point.lat, point.lng]) ?? route.coordinates,
        stationIds: routeStationIds,
        stopStationIds: routeStationIds,
        preset: "all",
        createdAt: metaState.current.createdAt,
      };
      operationsState.replaceServices([...operationsState.services, service]);
    }
    operationsState.fleets = operationsState.fleets.map((fleet) =>
      fleet.routeId === route.id && !fleet.serviceId ? { ...fleet, serviceId: service!.id } : fleet
    );
  }
}

function applyState(state: SaveState) {
  state = migrateGameSave(state);
  const restoredMeta = { ...createDefaultMeta(), ...(state.meta ?? metaState.current) };
  const cityId = cityConfigs[restoredMeta.cityId] ? restoredMeta.cityId : "seoul";
  metaState.replace({
    ...restoredMeta,
    cityId,
    ownedRegionIds: normalizeOwnedRegionIds(cityId, restoredMeta.ownedRegionIds),
  });
  networkState.replace({
    routes: (state.routes ?? []).map((route) => rebuildRouteGraph(route)),
    stations: state.stations,
    transfers: state.transfers,
    // 기지 유지비는 저장값 대신 지금 식으로 다시 계산한다(예전 세이브의 과도한 값 정리).
    depots: (state.depots ?? []).map((depot) => ({ ...depot, maintenanceCost: calculateDepotMaintenance(depot.areaHa, depot.level ?? 1) })),
  });
  demandState.demandZones = state.demandZones ?? [];
  demandState.stationDemandStates = state.stationDemandStates ?? [];
  demandRuntimeCache.invalidate();
  // 계획 재계산(토지비 지수)이 저장된 날을 써야 하므로 분석 상태를 먼저 읽는다.
  analysisStateOwner.current = normalizeAnalysisState(state.analysisState);
  const planState = normalizePlanState(state.plans ?? [], state.planGroups ?? [], state.constructionProjects ?? []);
  constructionState.replacePlanGroups(planState.planGroups);
  constructionState.replacePlans(planState.plans);
  const failedRestoredConnections = constructionState.plans.flatMap((plan) => plan.connections ?? []).filter((connection) => connection.status === "failed" && Boolean(connection.failureReason));
  if (failedRestoredConnections.length > 0) {
    console.error("[integrity] connection blueprints were preserved but not replayed because their completed runtime result was missing.", failedRestoredConnections);
  }
  diagramStateOwner.replace(state.diagramState);
  financeState.statistics = normalizeStatisticsState(state.statisticsState);
  constructionState.replaceProjects(normalizeConstructionProjects(state.constructionProjects));
  newsEventState.replace(normalizeNewsEvents(state.newsEvents));
  operationsState.fleets = (state.trainFleets ?? []).map((fleet) => updateFleetSetCount(fleet, fleet.sets));
  operationsState.services = (state.operatingServices ?? []).map((service) =>
    normalizeOperatingService(service, new Set(networkState.routes.map((route) => route.id)))
  );
  migrateLegacyFleetsToOperatingServices();
  operationsState.expressConfigs = state.expressConfigs ?? [];
  demandState.passengerGroups = state.passengerGroups ?? [];
  // 예전 조건(월 720억 고정) 대출은 남은 잔액을 20년 원리금 균등으로 다시 나눈다(월 상환이 줄어드는 경우만).
  loanState.replace((state.loans ?? []).map((loan) => {
    const monthlyRate = loan.interestRate / 12;
    const months = Math.max(1, loanTermMonths);
    const annuity = monthlyRate > 0 ? Math.round((loan.balance * monthlyRate) / (1 - (1 + monthlyRate) ** -months)) : Math.ceil(loan.balance / months);
    return annuity > 0 && loan.monthlyPayment > annuity ? { ...loan, monthlyPayment: annuity } : loan;
  }));
  financeState.economy = { ...defaultEconomy, ...(state.economy ?? {}) };
  transitRouterCache.invalidate();
  congestionRuntimeState.reset();
  synchronizeGraphReferences();
  if (!state.statisticsState && financeState.economy.demand > 0) financeState.statistics = { ...financeState.statistics, totalPassengers: financeState.economy.demand };
  // 지역 경계는 보유 지역+이웃만 불러오고 나머지는 지도 화면에 들어올 때 받는다.
  void ensureOwnedRegionGeometry().then(() => renderRegionLayer(true));
}

function requestStateSave(kind: "normal" | "immediate" = "normal") {
  if (!hasActiveGameSession) return;
  if (kind === "immediate") saveFacade.requestImmediate();
  else saveFacade.request();
}

const stateRecoveryCoordinator = new StateRecoveryCoordinator<SaveState>({
  capture: cloneState,
  restore: (state) => { applyState(state); },
  requestUpdates: (domains) => requestUpdateDomains(domains),
  fullReconcile: () => renderAll(),
  rebuildRouter: () => {
    transitRouterCache.invalidate();
  },
  validate: synchronizeGraphReferences,
});

if (import.meta.env.DEV) {
  installManualVerificationStateHook({
    apply: async (state: ManualVerificationState) => {
      const migrated = migrateGameSave(state);
      await ensureSaveRegionGeometry(migrated);
      resetWorld();
      applyState(migrated);
      hasActiveGameSession = true;
      const restored = { ...createDefaultMeta(), ...(state.meta ?? {}) };
      metaState.replace({ ...restored, ownedRegionIds: normalizeOwnedRegionIds(restored.cityId, restored.ownedRegionIds) });
      setWorkspaceMode("management");
      setTool("pan");
      if (tutorialPanel) tutorialPanel.hidden = true;
    },
    save: async () => {
      metaState.patch({ updatedAt: Date.now() });
      const state = cloneState();
      if (await saveFacade.load(metaState.current.slotId)) await saveFacade.update(state);
      else await saveFacade.create(state);
      slotSummaries = await listSaveSlots();
      if (startScreen) startScreen.hidden = true;
      applyCityMapConstraints(metaState.current.cityId);
      startAutoSave();
      renderAll();
      requestUpdates(["network-structure", "blueprint-preview"]);
    },
    inspect: () => ({ state: cloneState(), updateTrace: updateScheduler.snapshot() }),
    // 하루씩 시계를 넘기고 실제 게임 루프와 같은 경로(하루 바뀜 → 정산 → 공사 진행)로 처리한다.
    skipDays: async (days: number) => {
      const fromDay = analysisStateOwner.current.dayIndex;
      for (let index = 0; index < Math.max(0, Math.floor(days)); index += 1) {
        const result = simulationCoordinator.advance(1440);
        if (result.gameDayChanged) simulationApplication.handleGameDayChanged(result);
        if (metaState.current.bankrupt) break;
      }
      await flushStateSave();
      requestUpdates(["network-structure", "blueprint-preview"]);
      return { fromDay, toDay: analysisStateOwner.current.dayIndex, cash: financeState.economy.cash };
    },
  });
}

async function flushStateSave() {
  if (!hasActiveGameSession) return;
  synchronizeGraphReferences();
  await saveFacade.flush();
}

/**
 * 빠른 복구용 localStorage 상태를 읽는다.
 * 정식 슬롯 저장소는 IndexedDB지만, 읽기 실패나 이전 버전 호환을 위해 이 경로를 남긴다.
 * 보유 지역 경계를 먼저 받은 뒤 동기로 적용하므로, 호출자는 끝날 때까지 기다린다.
 */
async function loadSavedState(): Promise<void> {
  try {
    const savedState = localRecoveryStore.read();
    if (savedState) {
      await ensureSaveRegionGeometry(savedState);
      applyState(savedState);
      return;
    }
    networkState.routes = localRecoveryStore.readLegacyRoutes<RouteLine>().map((route) => rebuildRouteGraph(route));
  } catch (error) {
    console.error("[save] 빠른 복구 세이브를 불러오지 못했습니다.", error);
    networkState.reset();
    demandState.reset();
    demandRuntimeCache.invalidate();
    transitRouterCache.invalidate();
    congestionRuntimeState.reset();
    constructionState.reset();
    diagramStateOwner.reset();
    analysisStateOwner.current = { ...defaultAnalysisState, demandHistory: [], suggestions: [], decisions: {} };
    financeState.reset({ ...defaultEconomy }, { ...defaultStatisticsState, dailyRecords: [] });
    newsEventState.reset();
    operationsState.reset();
    loanState.reset();
  }
}

function updateLod() {
  const zoom = map.getZoom();
  const mode = getLodMode(zoom);
  setText(zoomReadout, String(zoom));
  setText(lodReadout, mode === "overview" ? "축소" : mode === "district" ? "중간" : "건설");
  if (activeTool === "pan") {
    setText(modeLabel, mode === "build" ? "상세 건설 화면" : "지도 탐색");
    setHint(mode === "build" ? ["시설 관리 가능", "핀치 줌"] : ["한 손가락 이동", "핀치 줌"]);
  }
  if (planningMode && activeTool === "pan") {
    setText(modeLabel, "계획 모드");
    setHint(["자금 차감 없는 미래 설계", "목록에서 편집·전환"]);
  }
  setTileOpacity(baseLayer, mode === "overview" ? 0.92 : 1);
  if (mode === "overview" && !map.hasLayer(terrainLayer)) terrainLayer.addTo(map);
  if (mode !== "overview" && map.hasLayer(terrainLayer)) terrainLayer.removeFrom(map);
  document.body.dataset.lod = mode;
}

function updateDynamicLayers() {
  if (!overlayState.population) {
    populationDensityLayer.clearLayers();
    return;
  }

  populationDensityLayer.clearLayers();
  if (demandState.demandZones.length === 0) return;
  renderPopulationDensityCells();
}

function renderPopulationDensityCells() {
  const bounds = map.getBounds();
  const resolution = populationResolutionForZoom(map.getZoom());
  const cells = getRealPopulationCells(metaState.current.cityId, {
    north: bounds.getNorth(),
    south: bounds.getSouth(),
    west: bounds.getWest(),
    east: bounds.getEast(),
  }, resolution);
  const values = cells.map((cell) => cell.population).sort((left, right) => left - right);
  const upperBound = values[Math.floor((values.length - 1) * 0.9)] ?? 1;
  const ramp = populationDensityRamp();
  // 격자 칸 크기의 사각형으로 칠한다. 원을 겹쳐 그리면 겹친 만큼 색이 쌓여 확대할수록 지도가 가려졌다.
  // 확대(작은 격자)할수록 지도 세부가 중요하므로 조금 더 연하게 한다.
  const zoomFade = resolution <= 100 ? 0.7 : resolution <= 250 ? 0.85 : 1;
  for (const cell of cells) {
    const density = Math.min(1, cell.population / Math.max(1, upperBound));
    // 인구 격자는 위경도 같은 각도 간격이라 칸 크기(도)를 그대로 쓴다.
    const half = (cell.sizeDeg ?? resolution / 111_320) / 2;
    L.rectangle([[cell.latitude - half, cell.longitude - half], [cell.latitude + half, cell.longitude + half]], {
      pane: "populationDensityPane",
      stroke: false,
      fillColor: populationDensityColor(density, ramp),
      // 밀도가 높을수록 진하게: 색과 불투명도를 함께 올린다.
      fillOpacity: (0.06 + Math.sqrt(density) * 0.36) * zoomFade,
      interactive: false,
    }).addTo(populationDensityLayer);
  }
}

function populationResolutionForZoom(zoom: number) {
  if (zoom >= 16) return 100;
  if (zoom >= 14) return 250;
  if (zoom >= 12) return 500;
  return 1000;
}

/** 인구 밀도 색 범위 (낮음 → 중간 → 높음). 범례(.game-density-legend)와 같은 분석 레이어 토큰을 쓴다. */
function populationDensityRamp(): DensityRamp {
  const style = getComputedStyle(document.documentElement);
  return [
    parseHexRgb(style.getPropertyValue("--density-low")) ?? [247, 198, 224],
    parseHexRgb(style.getPropertyValue("--density-mid")) ?? [217, 70, 154],
    parseHexRgb(style.getPropertyValue("--density-high")) ?? [106, 27, 110],
  ];
}

type DensityRamp = readonly [RgbTriplet, RgbTriplet, RgbTriplet];

type RgbTriplet = readonly [number, number, number];

function parseHexRgb(value: string): RgbTriplet | null {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const hex = Number.parseInt(match[1], 16);
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function populationDensityColor(density: number, [low, mid, high]: DensityRamp) {
  const progress = Math.min(1, Math.max(0, density));
  const [from, to, local] = progress < 0.5 ? [low, mid, progress * 2] : [mid, high, (progress - 0.5) * 2];
  const channel = (index: number) => Math.round(from[index] + (to[index] - from[index]) * local);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}

// Administrative and land-use overlays are retired from the game UI.
void updateGeoLayer;
void loadViewportOsmData;

function updateGeoLayer(layer: GeoJSON, visible: boolean) {
  if (!visible) {
    layer.clearLayers();
    if (map.hasLayer(layer)) layer.removeFrom(map);
  } else if (!map.hasLayer(layer)) {
    layer.addTo(map);
  }
}

/**
 * 현재 화면 범위에 필요한 OSM 행정/토지이용 데이터만 Overpass에서 불러온다.
 * 이전 요청은 취소하고 여러 endpoint를 순서대로 시도해 지도 이동이 잦거나
 * 특정 서버가 불안정한 상황에서도 최신 viewport 결과만 적용한다.
 */
async function loadViewportOsmData(options: { admin: boolean; landuse: boolean }) {
  const bounds = map.getBounds().pad(0.18);
  renderFallbackOverlays(options);
  if (approximateAreaKm2(bounds) > 900) {
    if (options.admin || options.landuse) showToast("레이어를 보려면 지도를 조금 더 확대해 주세요.");
    return;
  }
  const bbox = [bounds.getSouth().toFixed(5), bounds.getWest().toFixed(5), bounds.getNorth().toFixed(5), bounds.getEast().toFixed(5)].join(",");
  const queryKey = `${bbox}:${options.admin}:${options.landuse}:${Math.floor(map.getZoom())}`;
  if (queryKey === lastOverpassKey) return;
  lastOverpassKey = queryKey;

  const filters = [
    options.admin
      ? `relation["boundary"="administrative"]["admin_level"~"6|7|8"](${bbox});way["boundary"="administrative"]["admin_level"~"6|7|8"](${bbox});`
      : "",
    options.landuse
      ? `way["landuse"~"residential|commercial|industrial|retail|forest|grass|recreation_ground"](${bbox});way["natural"~"wood|water"](${bbox});way["waterway"~"river|stream|canal"](${bbox});`
      : "",
  ].join("");
  if (!filters.trim()) return;

  overpassAbort?.abort();
  overpassAbort = new AbortController();
  const query = `[out:json][timeout:10];(${filters});out tags geom 180;`;
  const cached = overpassCache.read(queryKey);

  try {
    const data = cached ? JSON.parse(cached) : await fetchOverpass(query, overpassAbort.signal);
    if (!cached) overpassCache.write(queryKey, JSON.stringify(data));
    renderOverpass(data.elements ?? [], options);
  } catch (error) {
    if ((error as Error).name !== "AbortError") {
      console.warn(error);
      showToast("기본 지도 레이어를 표시하고 있습니다.");
    }
  }
}

async function fetchOverpass(query: string, signal: AbortSignal, endpointTimeoutMs?: number) {
  let lastError: unknown;
  for (const endpoint of overpassEndpoints) {
    const requestController = endpointTimeoutMs ? new AbortController() : null;
    const abortRequest = () => requestController?.abort();
    if (requestController) signal.addEventListener("abort", abortRequest, { once: true });
    if (signal.aborted) abortRequest();
    const timeout = requestController ? window.setTimeout(abortRequest, endpointTimeoutMs) : null;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        signal: requestController?.signal ?? signal,
      });
      if (!response.ok) throw new Error(`Overpass failed: ${response.status}`);
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Overpass returned malformed JSON.");
      const result = data as { remark?: unknown; elements?: unknown };
      if (result.remark !== undefined && result.remark !== "") throw new Error("Overpass returned an error or incomplete result.");
      if (!Array.isArray(result.elements) || result.elements.some((element) => !element || typeof element !== "object" || Array.isArray(element))) throw new Error("Overpass elements are invalid.");
      return data as { elements: OverpassElement[] };
    } catch (error) {
      if (signal.aborted || ((error as Error).name === "AbortError" && !endpointTimeoutMs)) throw error;
      lastError = error;
    } finally {
      if (timeout !== null) window.clearTimeout(timeout);
      if (requestController) signal.removeEventListener("abort", abortRequest);
    }
  }
  throw lastError ?? new Error("No Overpass endpoint available");
}

function renderOverpass(elements: OverpassElement[], options: { admin: boolean; landuse: boolean }) {
  const adminFeatures: GeoJsonFeature[] = [];
  const landuseFeatures: GeoJsonFeature[] = [];
  const nextObstacles: Obstacle[] = [];

  for (const element of elements) {
    if (!element.tags) continue;
    if (options.admin && element.tags.boundary === "administrative") {
      const feature = administrativeToFeature(element);
      if (feature) adminFeatures.push(feature);
    }
    if (options.landuse && (element.tags.landuse || element.tags.natural || element.tags.waterway) && element.geometry) {
      const isRiver = element.tags.natural === "water" || Boolean(element.tags.waterway);
      const isMountain = element.tags.natural === "wood" || element.tags.landuse === "forest";
      const coordinates = element.geometry.map((point) => [point.lon, point.lat]);
      landuseFeatures.push({
        type: "Feature",
        properties: element.tags,
        geometry: { type: element.tags.waterway ? "LineString" : "Polygon", coordinates: element.tags.waterway ? coordinates : [coordinates] },
      });
      if (isRiver || isMountain) {
        nextObstacles.push({
          kind: isRiver ? "river" : "mountain",
          points: element.geometry.map((point) => map.latLngToContainerPoint(L.latLng(point.lat, point.lon))),
        });
      }
    }
  }

  knownObstacles = nextObstacles;
  adminLayer.clearLayers();
  landuseLayer.clearLayers();
  if (adminFeatures.length > 0) adminLayer.addData(toFeatureCollection(adminFeatures));
  if (landuseFeatures.length > 0) landuseLayer.addData(toFeatureCollection(landuseFeatures));
  if (adminFeatures.length === 0 || landuseFeatures.length === 0) renderFallbackOverlays(options, true);
}

function renderFallbackOverlays(options: { admin: boolean; landuse: boolean }, fillMissingOnly = false) {
  const bounds = map.getBounds();
  const south = bounds.getSouth();
  const north = bounds.getNorth();
  const west = bounds.getWest();
  const east = bounds.getEast();
  const latStep = (north - south) / 3;
  const lngStep = (east - west) / 3;

  if (options.admin && (!fillMissingOnly || adminLayer.getLayers().length === 0)) {
    const boundaries: GeoJsonFeature[] = [];
    for (let index = 1; index < 3; index += 1) {
      boundaries.push({ type: "Feature", properties: { boundary: "administrative" }, geometry: { type: "LineString", coordinates: [[west, south + latStep * index], [east, south + latStep * index]] } });
      boundaries.push({ type: "Feature", properties: { boundary: "administrative" }, geometry: { type: "LineString", coordinates: [[west + lngStep * index, south], [west + lngStep * index, north]] } });
    }
    adminLayer.clearLayers();
    adminLayer.addData(toFeatureCollection(boundaries));
  }

  if (options.landuse && (!fillMissingOnly || landuseLayer.getLayers().length === 0)) {
    const rectangle = (column: number, row: number, properties: Record<string, string>): GeoJsonFeature => {
      const insetLat = latStep * 0.08;
      const insetLng = lngStep * 0.08;
      const left = west + lngStep * column + insetLng;
      const right = west + lngStep * (column + 1) - insetLng;
      const bottom = south + latStep * row + insetLat;
      const top = south + latStep * (row + 1) - insetLat;
      return { type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[[left, bottom], [right, bottom], [right, top], [left, top], [left, bottom]]] } };
    };
    const landuses = [
      rectangle(0, 0, { landuse: "residential" }),
      rectangle(1, 0, { landuse: "commercial" }),
      rectangle(2, 0, { natural: "water" }),
      rectangle(0, 1, { landuse: "forest" }),
      rectangle(1, 1, { landuse: "residential" }),
      rectangle(2, 1, { landuse: "industrial" }),
      rectangle(0, 2, { landuse: "grass" }),
      rectangle(1, 2, { landuse: "retail" }),
      rectangle(2, 2, { landuse: "residential" }),
    ];
    landuseLayer.clearLayers();
    landuseLayer.addData(toFeatureCollection(landuses));
  }
}

function administrativeToFeature(element: OverpassElement): GeoJsonFeature | null {
  const rings = element.members
    ?.filter((member) => member.role === "outer" && member.geometry && member.geometry.length > 2)
    .map((member) => member.geometry!.map((point) => [point.lon, point.lat]));
  if (rings && rings.length > 0) {
    return { type: "Feature", properties: element.tags ?? {}, geometry: { type: "MultiPolygon", coordinates: rings.map((ring) => [ring]) } };
  }
  if (!element.geometry || element.geometry.length < 2) return null;
  const coordinates = element.geometry.map((point) => [point.lon, point.lat]);
  const isClosed = coordinates.length > 3 && coordinates[0][0] === coordinates.at(-1)?.[0] && coordinates[0][1] === coordinates.at(-1)?.[1];
  return {
    type: "Feature",
    properties: element.tags ?? {},
    geometry: isClosed ? { type: "Polygon", coordinates: [coordinates] } : { type: "LineString", coordinates },
  };
}

function applyLayerVisibility(key: OverlayKey) {
  if (key === "population") map.getContainer().classList.toggle("map--analysis", overlayState.population);
  const layer = layers[key];
  if (overlayState[key]) {
    if (!map.hasLayer(layer)) layer.addTo(map);
  } else if (map.hasLayer(layer)) {
    map.removeLayer(layer);
  }
}

function approximateAreaKm2(bounds: L.LatLngBounds) {
  return Math.abs(bounds.getNorth() - bounds.getSouth()) * 111 * Math.abs(bounds.getEast() - bounds.getWest()) * 88.8;
}

function setTileOpacity(layer: TileLayer, opacity: number) {
  if (layer.options.opacity !== opacity) layer.setOpacity(opacity);
}

const tutorialSteps = [
  { title: "지도를 움직이고 확대하세요", text: "한 손가락으로 지도를 이동한 뒤 두 손가락으로 확대하세요.", target: "map" },
  { title: "노선 색상을 고르세요", text: "기획 모드의 노선 건설 도구를 누르면 왼쪽 노선 설정 상자에서 첫 노선 색을 고를 수 있습니다.", target: "color" },
  { title: "짧은 노선을 그리세요", text: "노선 건설 도구로 지도 위를 50m 이상 드래그해 기획안에 넣고, 계획 목록의 건설 검토에서 착공하세요.", target: "route" },
  { title: "역을 두 개 배치하세요", text: "역 도구로 방금 만든 노선 위 서로 다른 두 곳을 누른 뒤, 건설 검토에서 역을 착공하세요.", target: "station" },
  { title: "차량기지 범위를 지정하세요", text: "기지 도구로 차량기지 경계를 그리고 건설 검토에서 착공하세요. 노선 옆에 두면 연결되고, 떨어진 곳에도 단독 건설할 수 있습니다.", target: "depot" },
  { title: "노선 연결 여부를 확인하세요", text: "노선 가까이는 연결된 상태로, 떨어진 곳은 단독 건설로 표시됩니다. 두 경우 모두 건설할 수 있습니다.", target: "depot" },
  { title: "열차를 구매하고 배정하세요", text: "관리 모드의 노선 목록에서 첫 노선을 열고 열차 운행·편성 관리에서 편성을 구매하세요.", target: "train" },
  { title: "첫 노선을 개통하세요", text: "공사 목록에서 네 가지 개통 조건을 확인하고 노선 개통을 누르세요.", target: "opening" },
  { title: "시간을 흐르게 하세요", text: "오른쪽 위 시간 정보판에서 재생을 누르거나 배속(×1·×3·×10·×30)을 눌러 운행을 시작하세요.", target: "speed" },
  { title: "첫 수익을 확인하세요", text: "하루 운행이 끝날 때까지 기다리세요. 첫 운임 수익이 기록되면 완료됩니다.", target: "revenue" },
] as const;

function createTutorialProgress(): TutorialProgress {
  return {
    mapMoved: false,
    mapZoomed: false,
    colorSelected: false,
    timeStarted: false,
    startedDay: analysisStateOwner.current.dayIndex ?? 0,
  };
}

function getTutorialProgress() {
  const progress = metaState.current.tutorialProgress ?? createTutorialProgress();
  if (!metaState.current.tutorialProgress) metaState.patch({ tutorialStep: 0, tutorialProgress: progress });
  return progress;
}

function isTutorialGuidedBuild() {
  return !metaState.current.tutorialCompleted && (metaState.current.tutorialStep ?? 0) <= 7 && startScreen?.hidden !== false;
}

function recordTutorialSignal(signal: "mapMoved" | "mapZoomed" | "colorSelected" | "timeStarted", refresh = true) {
  if (metaState.current.tutorialCompleted || startScreen?.hidden === false) return;
  const progress = getTutorialProgress();
  if (progress[signal]) return;
  metaState.patch({ tutorialProgress: { ...progress, [signal]: true } });
  if (refresh) updateTutorialProgress();
}

function captureTutorialConstruction(kind: ConstructionDraftKind, assetId: string) {
  if (metaState.current.tutorialCompleted) return;
  const progress = getTutorialProgress();
  if (kind === "route" && !progress.targetRouteId) {
    metaState.patch({ tutorialProgress: { ...progress, targetRouteId: assetId } });
  } else if (kind === "depot" && !progress.targetDepotId) {
    metaState.patch({ tutorialProgress: { ...progress, targetDepotId: assetId } });
  }
}

function applyTutorialConstructionBoost(kind: ConstructionDraftKind | "station", assetId: string) {
  if (metaState.current.tutorialCompleted) return;
  const progress = getTutorialProgress();
  constructionState.replaceProjects(constructionState.projects.map((project) => {
    const matches =
      (kind === "route" && project.routeIds.includes(assetId)) ||
      (kind === "depot" && project.depotIds.includes(assetId)) ||
      (kind === "station" && project.stationIds.includes(assetId));
    if (!matches) return project;
    if (kind === "route" && progress.targetRouteId === assetId) {
      return { ...project, status: "opening-ready", elapsedDays: project.durationDays, expectedCompletionDay: analysisStateOwner.current.dayIndex };
    }
    if (kind === "depot" || kind === "station") {
      return { ...project, status: "operating", elapsedDays: project.durationDays, expectedCompletionDay: analysisStateOwner.current.dayIndex, openedAtDay: analysisStateOwner.current.dayIndex };
    }
    return project;
  }));
}

function applyTutorialPlanConversionBoost(routeIds: string[], stationIds: string[], depotIds: string[]) {
  if (!isTutorialGuidedBuild()) return;

  // The regular construction flow captures and fast-forwards tutorial assets as
  // each one is built. Plan conversion creates them in a batch, so it must mirror
  // that flow after the corresponding construction projects have been registered.
  const tutorialRouteId = routeIds[0];
  if (tutorialRouteId) {
    captureTutorialConstruction("route", tutorialRouteId);
    applyTutorialConstructionBoost("route", tutorialRouteId);
  }
  stationIds.forEach((stationId) => applyTutorialConstructionBoost("station", stationId));
  depotIds.forEach((depotId) => {
    captureTutorialConstruction("depot", depotId);
    applyTutorialConstructionBoost("depot", depotId);
  });
}

function openTutorial(restart = false) {
  if (!tutorialPanel) return;
  if (restart) {
    clearTutorialTargets();
    metaState.patch({
      tutorialStep: 0,
      tutorialCompleted: false,
      tutorialProgress: createTutorialProgress(),
    });
    requestStateSave();
  }
  tutorialPanel.hidden = false;
  renderTutorial();
}

function renderTutorial(feedback?: string) {
  const step = Math.max(0, Math.min(tutorialSteps.length - 1, metaState.current.tutorialStep ?? 0));
  const item = tutorialSteps[step];
  setText(tutorialStep, `${String(step + 1).padStart(2, "0")} / ${String(tutorialSteps.length).padStart(2, "0")}`);
  setText(tutorialTitle, item.title);
  setText(tutorialText, item.text);
  setText(tutorialFeedback, feedback ?? getTutorialFeedback(step));
  if (tutorialNextButton) tutorialNextButton.textContent = "확인";
  applyTutorialTarget(item.target);
}

function updateTutorialProgress() {
  if (metaState.current.tutorialCompleted || startScreen?.hidden === false) {
    clearTutorialTargets();
    return;
  }
  if (tutorialPanel?.hidden) tutorialPanel.hidden = false;
  let step = Math.max(0, Math.min(tutorialSteps.length - 1, metaState.current.tutorialStep ?? 0));
  let changed = false;
  while (isTutorialStepComplete(step)) {
    if (step === tutorialSteps.length - 1) {
      completeTutorial(false);
      return;
    }
    step += 1;
    changed = true;
  }
  if (changed) {
    metaState.patch({ tutorialStep: step });
    requestStateSave();
    playFeedback("select");
  }
  renderTutorial();
}

function isTutorialStepComplete(step: number) {
  const progress = getTutorialProgress();
  const routeId = progress.targetRouteId;
  const depot = networkState.depots.find((item) => item.id === progress.targetDepotId);
  if (step === 0) return progress.mapMoved && progress.mapZoomed;
  if (step === 1) return progress.colorSelected;
  if (step === 2) return Boolean(routeId && networkState.routes.some((route) => route.id === routeId));
  if (step === 3) return Boolean(routeId && networkState.stations.filter((station) => station.connectedRouteIds.includes(routeId)).length >= 2);
  if (step === 4) return Boolean(depot);
  if (step === 5) return Boolean(routeId && depot?.connectedRouteIds.includes(routeId));
  if (step === 6) return Boolean(routeId && operationsState.fleets.some((fleet) => fleet.routeId === routeId && fleet.sets > 0));
  if (step === 7) return Boolean(routeId && isRouteOperational(routeId));
  if (step === 8) return progress.timeStarted;
  return financeState.statistics.dailyRecords.some((record) => record.day > progress.startedDay && record.revenue > 0);
}

function getTutorialFeedback(step: number) {
  const progress = getTutorialProgress();
  const routeId = progress.targetRouteId;
  const routeStationCount = routeId ? networkState.stations.filter((station) => station.connectedRouteIds.includes(routeId)).length : 0;
  const depot = networkState.depots.find((item) => item.id === progress.targetDepotId);
  if (step === 0) {
    if (!progress.mapMoved && !progress.mapZoomed) return "지도를 드래그하고 확대하면 자동으로 넘어갑니다.";
    return progress.mapMoved ? "이동했습니다. 이제 지도를 확대해 보세요." : "확대했습니다. 이제 지도를 옆으로 움직여 보세요.";
  }
  if (step === 1) return "색상 원을 직접 누르면 선택됩니다.";
  if (step === 2) return "50m 이상 드래그해 기획안에 넣은 뒤, 계획 목록 → 건설 검토에서 착공하세요.";
  if (step === 3) return `첫 노선 위에 역이 2개 필요합니다. 현재 ${routeStationCount}개가 연결되어 있습니다.`;
  if (step === 4) return "기지 경계는 노선 가까이에 충분한 면적으로 그려 주세요.";
  if (step === 5) return depot ? "차량기지가 첫 노선과 연결되지 않았습니다. 경계를 노선 가까이에 다시 지정해 주세요." : "먼저 차량기지 범위를 지정하세요.";
  if (step === 6) return "연결된 차량기지가 준비되었습니다. 노선 목록에서 첫 노선을 열고 열차 운행·편성 관리에서 열차를 배정하세요.";
  if (step === 7) return "공사 목록을 열고 차량기지·열차·역·운행 경로가 모두 충족됐는지 확인하세요.";
  if (step === 8) return "오른쪽 위 시간 정보판에서 재생 또는 배속을 누르세요.";
  return financeState.economy.demand <= 0
    ? "승객 수요가 없습니다. 노선 개통과 역 연결 상태를 확인하세요."
    : "열차가 운행 중입니다. 게임 하루가 끝나면 운임 수익이 기록됩니다.";
}

function applyTutorialTarget(target: (typeof tutorialSteps)[number]["target"]) {
  clearTutorialTargets();
  const targetElement =
    target === "map"
      ? mapContainer
      : target === "color"
        ? routeTool
        : target === "route"
          ? routeTool
          : target === "station"
            ? stationTool
            : target === "depot"
              ? depotTool
              : target === "train"
                ? buyTrainButton
                : target === "opening"
                  ? constructionManagerButton
                  : target === "speed"
                    ? document.querySelector<HTMLElement>("#timePlate")
                    : statisticsButton;
  targetElement?.classList.add("tutorial-target");
  document.body.dataset.tutorialTarget = target;
  if (targetElement && target !== "map") targetElement.scrollIntoView({ behavior: settings.reducedMotion ? "auto" : "smooth", block: "nearest", inline: "center" });
}

function clearTutorialTargets() {
  document.querySelectorAll(".tutorial-target").forEach((element) => element.classList.remove("tutorial-target"));
  delete document.body.dataset.tutorialTarget;
}

function advanceTutorial() {
  const step = Math.max(0, Math.min(tutorialSteps.length - 1, metaState.current.tutorialStep ?? 0));
  if (isTutorialStepComplete(step)) {
    updateTutorialProgress();
    return;
  }
  const message = getTutorialFeedback(step);
  renderTutorial(message);
  showToast(message);
  playFeedback("select");
}

function completeTutorial(skipped = true) {
  metaState.patch({ tutorialStep: tutorialSteps.length - 1, tutorialCompleted: true });
  if (tutorialPanel) tutorialPanel.hidden = true;
  clearTutorialTargets();
  requestStateSave();
  void saveCurrentSlot(skipped ? "튜토리얼 건너뛰기" : "튜토리얼 완료");
  showToast(skipped ? "튜토리얼을 건너뛰었습니다. 도움말에서 언제든 다시 볼 수 있습니다." : "첫 노선 관제 교육을 완료했습니다.");
  playFeedback("confirm");
}

function loadSettings(): GameSettings {
  try {
    const saved = localStorage.getItem("draw-gyotong-settings");
    const loaded: GameSettings = { ...defaultSettings, ...(saved ? (JSON.parse(saved) as Partial<GameSettings>) : {}) };
    return {
      ...loaded,
      mapTheme: normalizeMapTheme(loaded.mapTheme),
      trainStyle: TRAIN_SYMBOL_STYLES.includes(loaded.trainStyle) ? loaded.trainStyle : "capsule",
      screenOrientation: SCREEN_ORIENTATION_SETTINGS.includes(loaded.screenOrientation) ? loaded.screenOrientation : "auto",
    };
  } catch {
    return { ...defaultSettings };
  }
}

function updateSettings(patch: Partial<GameSettings>) {
  settings = { ...settings, ...patch };
  if (!settings.soundEnabled) soundFeedback.stop();
  localStorage.setItem("draw-gyotong-settings", JSON.stringify(settings));
  applySettingsToUi();
  if ("autoSaveEnabled" in patch || "autoSaveIntervalSeconds" in patch) startAutoSave();
  if ("sandboxConstructionTime" in patch) requestUpdate("construction-progress");
  playFeedback("select");
}

function applyDocumentTheme() {
  applyMapTheme(document.documentElement, settings.mapTheme);
  // 토큰 색을 읽는 지도 벡터 레이어를 새 테마로 다시 칠한다.
  adminLayer.resetStyle();
  landuseLayer.resetStyle();
  renderRegionLayer();
  depotRenderer.restyle();
  syncThemeColorMeta(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]'), () => getComputedStyle(document.documentElement).getPropertyValue("--surface-0"));
}

function applySettingsToUi() {
  settingsDialogController.applySettingsToUi();
}

/**
 * 레일은 항상 좁은 세로형(아이콘 위 + 짧은 이름, 폭 64)이다. 넓은 가로형보다 깔끔하고 지도를 덜 가린다(사용자 결정).
 * 모드 전환은 맨 위 현재 모드 칸을 눌러 펼친다.
 */
function railShouldBeCompact() {
  return true;
}

// 검토 창이 열린 채 지도를 끌어 옮기는 동안에도 상자·검토 창을 숨겨 지도를 가리지 않는다.
let mapPanning = false;
map.on("dragstart", () => { mapPanning = true; syncRailDensity(); });
map.on("dragend", () => { mapPanning = false; syncRailDensity(); });

/** 작도 상태가 바뀌어 레일 밀도가 달라질 때만 레일을 다시 배치한다. */
function syncRailDensity() {
  // 지도에서 도구로 드래그하는 동안(손가락을 누르고 있는 동안)에는 노선 설정 상자·검토 창을 숨긴다(hud.css map-dragging).
  document.body.classList.toggle("map-dragging", mapPanning || (activePointerId !== null && activeTool !== "pan"));
  if (!workspaceModeBar) return;
  if (workspaceModeBar.classList.contains("dg-rail--compact") !== railShouldBeCompact()) syncRail();
}

/** 레일 밀도, 도구 배치, 더보기 상태, 모드 배너를 현재 모드·도구에 맞춘다. */
function syncRail() {
  const compact = railShouldBeCompact();
  workspaceModeBar?.classList.toggle("dg-rail--compact", compact);
  workspaceModeBar?.classList.toggle("dg-rail--planning", workspaceMode === "planning");
  document.body.classList.toggle("game-rail-compact", compact);
  const mark = `dg-mode-mark dg-mode-mark--${workspaceModeMarks[workspaceMode]}`;
  if (railModeMark) railModeMark.className = mark;
  if (modeBannerMark) modeBannerMark.className = mark;
  setText(railModeNowLabel, workspaceModeShortNames[workspaceMode]);
  layoutRailTools();
  const activeButton = toolButtons.find((button) => button.getAttribute("aria-pressed") === "true");
  const toolName = activeTool === "pan" ? "탐색" : activeButton?.querySelector("span")?.textContent ?? "";
  setText(modeBannerText, toolName ? `${workspaceModeShortNames[workspaceMode]} · ${toolName}` : workspaceModeShortNames[workspaceMode]);
  placeModeBanner();
}

/** 더보기 창의 이탈 모션이 끝난 뒤 도구를 더보기 자리로 옮긴다(닫히는 동안 목록이 줄어 보이지 않게). */
let railRelayoutAfterOverflowTimer: number | null = null;
function scheduleRailRelayoutAfterOverflowExit() {
  if (railRelayoutAfterOverflowTimer !== null) return;
  railRelayoutAfterOverflowTimer = window.setTimeout(() => {
    railRelayoutAfterOverflowTimer = null;
    // 그 사이 더보기 창을 다시 열었으면 열린 목록을 건드리지 않는다.
    if (modifyToolsCard && !modifyToolsCard.hidden) return;
    layoutRailTools();
  }, 160);
}

function layoutRailTools() {
  if (!workspaceModeBar || !railTools || !railOverflowTools || !modifyToolsButton) return;
  const modeButtons = railToolIds[workspaceMode]
    .map((id) => document.getElementById(id))
    .filter((button): button is HTMLButtonElement => button instanceof HTMLButtonElement);
  document.querySelectorAll<HTMLButtonElement>("[data-rail-tool]").forEach((button) => {
    button.hidden = !modeButtons.includes(button);
  });
  modeButtons.forEach((button) => railTools.append(button));
  // 더보기도 도구 상자 안 맨 아래에 둔다(모드 상자와 도구 상자를 나눠 그린다).
  railTools.append(modifyToolsButton);
  modifyToolsButton.hidden = true;
  // 가로 화면은 왼쪽 세로 레일의 높이, 세로 화면은 아래 가로 레일의 폭에 들어가는 만큼만 둔다.
  const portrait = isPortraitLayout();
  const overflows = () => (portrait
    ? railTools.scrollWidth > railTools.clientWidth + 1
    : workspaceModeBar.scrollHeight > workspaceModeBar.clientHeight + 1);
  if (overflows()) {
    modifyToolsButton.hidden = false;
    for (let index = modeButtons.length - 1; index > 0 && overflows(); index -= 1) railOverflowTools.prepend(modeButtons[index]);
  }
  // 더보기 안의 도구가 켜져 있으면 그 도구가 더보기 자리를 차지한다(같은 높이라 레일 길이는 그대로).
  // 도구를 끄면(다시 누르거나 취소) 다음 배치에서 더보기 안으로 돌아가고 더보기가 다시 보인다.
  const overflowActive = railOverflowTools.querySelector<HTMLButtonElement>("[aria-pressed=\"true\"]");
  if (overflowActive && !modifyToolsButton.hidden) {
    // 창이 닫히는 중에 도구 줄을 먼저 빼면 목록이 줄어들며 깜빡인다: 창이 다 닫힌 뒤에 옮긴다.
    if (modifyToolsCard?.classList.contains("is-leaving")) {
      scheduleRailRelayoutAfterOverflowExit();
    } else {
      modifyToolsButton.before(overflowActive);
      modifyToolsButton.hidden = true;
    }
  }
  modifyToolsButton.setAttribute("aria-pressed", "false");
  setText(railMoreLabel, "더보기");
  if (modifyToolsButton.hidden && modifyToolsCard) modifyToolsCard.hidden = true;
}

/**
 * 모드 배너는 화면 가운데에 두었을 때 양쪽 정보판과 12px 넘게 떨어지면 위쪽 가운데, 아니면 정보판 아래에 둔다.
 * 왼쪽 정보판(자금·만족도)이 오른쪽보다 넓으므로 두 정보판 사이 틈이 아니라 가운데 자리로 판단한다.
 */
function placeModeBanner() {
  const financePlate = byId("financePlate");
  const timePlate = byId("timePlate");
  if (!modeBanner || !financePlate || !timePlate) return;
  const center = window.innerWidth / 2;
  const half = modeBanner.offsetWidth / 2;
  const fits = center - half >= financePlate.getBoundingClientRect().right + 12
    && center + half <= timePlate.getBoundingClientRect().left - 12;
  modeBanner.dataset.placement = fits ? "top" : "low";
  document.body.dataset.modeBanner = modeBanner.dataset.placement;
}
window.addEventListener("resize", () => syncTopHud());

/** 세로 화면 배치인지(hud.css의 세로 화면 구획과 같은 기준: 화면 비율) */
function isPortraitLayout() {
  return window.matchMedia("(orientation: portrait)").matches;
}

/**
 * 위쪽 정보판 배치를 맞추고, 그 실제 아래쪽(--hud-top)에 맞춰 모드 배너와 레일을 다시 놓는다.
 * 세로 화면에서 두 정보판이 한 줄에 들어가지 않으면 시간 정보판을 둘째 줄 오른쪽으로 내린다(data-plates="stacked").
 */
function syncTopHud() {
  const portrait = isPortraitLayout();
  if (document.body.dataset.layout !== (portrait ? "portrait" : "landscape")) {
    document.body.dataset.layout = portrait ? "portrait" : "landscape";
    updateCityMapBounds(metaState.current.cityId);
  }
  const financePlate = byId("financePlate");
  const timePlate = byId("timePlate");
  if (financePlate && timePlate) {
    // 한 줄·두 줄 배치에서는 정보판이 폭을 채우므로, 늘리지 않은 상태(measure)에서 원래 폭을 잰다(같은 프레임이라 깜빡이지 않음).
    document.body.dataset.plates = "measure";
    const left = financePlate.getBoundingClientRect().left;
    const right = window.innerWidth - timePlate.getBoundingClientRect().right;
    const stacked = isPortraitLayout() && financePlate.offsetWidth + timePlate.offsetWidth + 6 > window.innerWidth - left - right;
    document.documentElement.style.setProperty("--time-plate-width", `${timePlate.offsetWidth}px`);
    document.body.dataset.plates = stacked ? "stacked" : "row";
    const bottom = Math.max(financePlate.getBoundingClientRect().bottom, timePlate.getBoundingClientRect().bottom);
    document.documentElement.style.setProperty("--hud-top", `${Math.ceil(bottom)}px`);
  }
  placeModeBanner();
  layoutRailTools();
}

// ===== 세로 화면 정보창 =====
// 손잡이: 누르거나 위로 밀면 정보판 아래까지 펼치고, 다시 누르거나 아래로 밀면 접는다(hud.css .is-sheet-expanded).
// 열 때마다 접힌 상태에서 시작한다. 가로 화면에서는 손잡이를 숨긴다.
// 방금 지도에서 누르거나 끈 세로 범위(누른 대상, 그린 초안). 정보창·검토가 이것을 가리면 지도를 옮긴다.
// 누르고 있는 동안(그리는 중)에는 지도를 옮기지 않고, 손을 뗄 때 열려 있는 정보창·검토를 기준으로 한 번 맞춘다.
let lastMapPointer: { top: number; bottom: number; at: number; startX: number; startY: number; moved: boolean } | null = null;
let mapPointerPressed = false;
mapContainer?.addEventListener("pointerdown", (event) => {
  lastMapPointer = { top: event.clientY, bottom: event.clientY, at: performance.now(), startX: event.clientX, startY: event.clientY, moved: false };
  mapPointerPressed = true;
}, { passive: true });
window.addEventListener("pointermove", (event) => {
  if (!mapPointerPressed || !lastMapPointer) return;
  lastMapPointer.top = Math.min(lastMapPointer.top, event.clientY);
  lastMapPointer.bottom = Math.max(lastMapPointer.bottom, event.clientY);
  lastMapPointer.at = performance.now();
  if (Math.hypot(event.clientX - lastMapPointer.startX, event.clientY - lastMapPointer.startY) > 8) lastMapPointer.moved = true;
}, { passive: true });
for (const type of ["pointerup", "pointercancel"] as const) {
  window.addEventListener(type, () => {
    if (!mapPointerPressed) return;
    mapPointerPressed = false;
    // 탐색 도구로 지도를 끌어 옮긴 것이면 플레이어가 고른 시야를 그대로 둔다.
    if (lastMapPointer?.moved && activeTool === "pan") lastMapPointer = null;
    if (lastMapPointer) lastMapPointer.at = performance.now();
    const open = [...document.querySelectorAll<HTMLElement>(".game-inspector")].find((panel) => !panel.hidden);
    if (open) keepTappedObjectVisible(open);
  }, { capture: true, passive: true });
}

/** 세로 화면에서 방금 누른 지도 대상·그린 초안이 열린 정보창에 가려지면, 정보창 위에 남은 지도 가운데로 옮긴다. */
function keepTappedObjectVisible(panel: HTMLElement) {
  const pointer = lastMapPointer;
  if (!isPortraitLayout() || !pointer || mapPointerPressed || performance.now() - pointer.at > 1500) return;
  // 내용이 채워져 높이가 정해진 뒤에 잰다(검토 창은 연 다음 내용을 채운다).
  window.setTimeout(() => {
    // 들어오는 모션(translate)과 상관없는 최종 위치: 화면 아래에서 bottom·높이만큼 올라온 곳
    const panelTop = window.innerHeight - parseFloat(getComputedStyle(panel).bottom) - panel.offsetHeight;
    if (pointer.bottom < panelTop - 48) return;
    // 남은 지도의 위쪽 끝: 정보판, 모드 배너, 열린 노선 설정 상자 중 가장 아래
    const hudTop = Math.max(
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hud-top")) || 64,
      ...[modeBanner, routeSettingsCard].filter((item): item is HTMLElement => Boolean(item) && !item!.hidden).map((item) => item.getBoundingClientRect().bottom),
    );
    // 범위가 남은 지도보다 길면 위쪽 끝을 맞추고, 아니면 가운데를 맞춘다.
    const visibleCenter = hudTop + (panelTop - hudTop) / 2;
    const span = pointer.bottom - pointer.top;
    const shift = span > panelTop - hudTop - 96 ? pointer.top - (hudTop + 48) : (pointer.top + pointer.bottom) / 2 - visibleCenter;
    if (lastMapPointer !== pointer) return;
    map.panBy([0, shift], { animate: !settings.reducedMotion });
    lastMapPointer = null;
  }, 120);
}

function installSheetGrips() {
  document.querySelectorAll<HTMLElement>(".game-inspector").forEach((panel) => {
    const isReview = panel.classList.contains("game-review");
    new MutationObserver(() => {
      if (panel.hidden) return;
      keepTappedObjectVisible(panel);
      panel.classList.remove("is-sheet-expanded");
      panel.querySelector(".game-sheet-grip")?.setAttribute("aria-expanded", "false");
    }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    // 검토 창은 머리글의 접기 버튼이 같은 일을 하므로 손잡이를 두지 않는다.
    if (isReview) return;
    const grip = document.createElement("button");
    grip.type = "button";
    grip.className = "game-sheet-grip";
    grip.setAttribute("aria-expanded", "false");
    grip.setAttribute("aria-label", "정보창 펼치기");
    panel.prepend(grip);
    const setExpanded = (expanded: boolean) => {
      panel.classList.toggle("is-sheet-expanded", expanded);
      grip.setAttribute("aria-expanded", String(expanded));
      grip.setAttribute("aria-label", expanded ? "정보창 접기" : "정보창 펼치기");
    };
    let startY: number | null = null;
    let swiped = false;
    grip.addEventListener("pointerdown", (event) => {
      startY = event.clientY;
      swiped = false;
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener("pointermove", (event) => {
      if (startY === null || swiped || Math.abs(event.clientY - startY) < 24) return;
      swiped = true;
      setExpanded(event.clientY < startY);
    });
    grip.addEventListener("pointerup", () => { startY = null; });
    grip.addEventListener("pointercancel", () => { startY = null; });
    grip.addEventListener("click", () => {
      if (swiped) {
        swiped = false;
        return;
      }
      setExpanded(!panel.classList.contains("is-sheet-expanded"));
      playFeedback("select");
    });
  });
}
installSheetGrips();

// ===== 시스템 뒤로가기 (MOBILE_UX §9) =====
// 안드로이드 앱의 뒤로가기는 MainActivity가 window.__drawGyotongBack()을 먼저 부른다. 한 번에 한 단계만 닫고,
// 닫은 것이 있으면 true. 닫을 것이 없으면 "한 번 더 누르면 종료" 안내를 띄우고, 2초 안에 다시 누르면 저장 후 false(앱 종료).
// 닫기 순서·2초 규칙·__drawGyotongBack 등록은 src/ui/backNavigationController.ts가 소유한다.
// 여기서는 어떤 표면이 열렸는지와 그 표면을 닫는 방법만 준다.
const surfaceVisible = (element: Element | null | undefined): element is HTMLElement =>
  element instanceof HTMLElement && !element.hidden && !element.classList.contains("is-leaving");
// 표면의 닫기 버튼을 누른다(닫기·취소와 같은 경로라 저장·정리도 같다). 없으면 Escape로 닫는다.
function closeSurface(surface: HTMLElement) {
  const button = surface.querySelector<HTMLButtonElement>(
    '.dg-panel__header-end button[aria-label*="닫"], .dg-workspace__bar button[aria-label*="닫"], [data-title-close]',
  ) ?? surface.querySelector<HTMLButtonElement>(".dg-workspace__bar button:last-of-type");
  if (button) button.click();
  else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}
/** 맨 위 대화상자(겹쳐 있으면 z-index가 큰 것) */
function topVisibleDialog() {
  return [...document.querySelectorAll<HTMLElement>(".dg-scrim")].filter(surfaceVisible)
    .sort((left, right) => (Number(getComputedStyle(right).zIndex) || 0) - (Number(getComputedStyle(left).zIndex) || 0))[0] ?? null;
}
function topVisibleWorkspace() {
  return [...document.querySelectorAll<HTMLElement>(".dg-workspace")].find(surfaceVisible) ?? null;
}
/** 정보창(노선 목록·노선 설정 상자 포함) */
function visibleInspectorPanel() {
  return [...document.querySelectorAll<HTMLElement>(".game-inspector, .game-side-panel")].find(surfaceVisible) ?? null;
}
function openLayerMenu() {
  return document.querySelector<HTMLDetailsElement>(".game-layer-menu");
}

const backNavigation = new BackNavigationController({
  // 시작 화면: 새 게임·불러오기 안내판부터 닫는다.
  titleScreen: {
    isOpen: () => surfaceVisible(startScreen),
    hasOpenSheet: () => Boolean(startScreen?.querySelector("[data-title-panel]:not([hidden])")),
    closeSheet: () => titleMenu.openSheet(null),
  },
  steps: [
    // 1. 펼친 목록·메뉴
    {
      id: "menu-rail-modes",
      isOpen: () => railModeNowButton?.getAttribute("aria-expanded") === "true",
      close: () => setRailModesOpen(false),
    },
    {
      id: "menu-modify-tools",
      isOpen: () => surfaceVisible(modifyToolsCard),
      close: () => {
        if (modifyToolsCard) modifyToolsCard.hidden = true;
        modifyToolsButton?.setAttribute("aria-expanded", "false");
      },
    },
    {
      id: "menu-layers",
      isOpen: () => Boolean(openLayerMenu()?.open),
      close: () => {
        const layerMenu = openLayerMenu();
        if (layerMenu) layerMenu.open = false;
      },
    },
    // 2. 대화상자(맨 위 것부터), 그다음 전체 화면
    {
      id: "modal",
      isOpen: () => topVisibleDialog() !== null,
      close: () => {
        const dialog = topVisibleDialog();
        if (dialog) closeSurface(dialog);
      },
    },
    {
      id: "workspace",
      isOpen: () => topVisibleWorkspace() !== null,
      close: () => {
        const workspace = topVisibleWorkspace();
        if (workspace) closeSurface(workspace);
      },
    },
    // 3. 정차역 지도 편집, 작도 중인 검토(초안)
    {
      id: "draft-map-edit",
      isOpen: () => operatingServiceMapEditActive,
      close: () => cancelOperatingServiceMapEdit(),
    },
    {
      id: "draft-review",
      isOpen: () => surfaceVisible(constructionPreviewPanel),
      close: () => cancelActiveReview(),
    },
    // 4. 켜진 도구 → 탐색
    {
      id: "tool",
      isOpen: () => activeTool !== "pan",
      close: () => setTool("pan"),
    },
    // 5·6. 펼친 정보창은 접고, 아니면 닫는다.
    {
      id: "expanded-inspector",
      isOpen: () => Boolean(visibleInspectorPanel()?.classList.contains("is-sheet-expanded")),
      close: () => {
        visibleInspectorPanel()?.querySelector<HTMLButtonElement>(".game-sheet-grip")?.click();
      },
    },
    {
      id: "inspector",
      isOpen: () => visibleInspectorPanel() !== null,
      close: () => {
        const panel = visibleInspectorPanel();
        if (panel) closeSurface(panel);
      },
    },
  ],
  hasActiveGameSession: () => hasActiveGameSession,
  saveBeforeExit: () => saveCurrentSlot("종료 전 저장"),
  showToast,
});
backNavigation.install(window as Window & { __drawGyotongBack?: () => boolean });

/** 일시정지 칸과 배속 칸의 표시를 현재 simSpeed에 맞춘다. */
function syncSpeedControls() {
  syncWorkspaceClocks();
  const paused = simSpeed === 0;
  const shownSpeed = paused ? lastRunningSpeed : simSpeed;
  if (pauseToggleButton) {
    pauseToggleButton.dataset.paused = String(paused);
    pauseToggleButton.classList.toggle("dg-plate__cell--on", paused);
    pauseToggleButton.setAttribute("aria-label", paused ? `재생, ${speedLabel(shownSpeed)}로 재개` : "일시정지");
  }
  if (speedCycleButton) {
    speedCycleButton.textContent = speedLabel(shownSpeed);
    speedCycleButton.setAttribute("aria-label", `배속 ${speedLabel(shownSpeed)}${paused ? ", 정지 중" : ""}. 누르면 ${speedLabel(nextSpeedStep(shownSpeed))}`);
  }
}

function openSettings() {
  settingsDialogController.open();
}

function updateRouteSettingsCard(tool: ToolMode) {
  if (tool !== "extend") extendTarget = null;
  clearToolHover();
  const shouldShow = tool === "route" || tool === "extend" || tool === "branch" || tool === "merge";
  if (!routeSettingsCard) return;
  routeSettingsCard.hidden = !shouldShow;
  if (!shouldShow) return;
  routeSettingsCard.dataset.context = tool;
  const hasTargetContext = tool === "extend" || tool === "branch" || tool === "merge";
  if (routeSettingsTarget) routeSettingsTarget.hidden = !hasTargetContext;
  // 연장·분기·연결은 대상 노선의 이름·색·차종을 따르므로 입력을 보이지 않는다.
  if (routeSettingsEditFields) routeSettingsEditFields.hidden = tool !== "route";
  if (hasTargetContext) {
    setText(routeSettingsTargetKicker, tool === "extend" ? "연장 대상" : tool === "branch" ? "분기 대상" : "연결 대상");
    setText(routeSettingsTargetName, "노선을 선택하세요");
    setText(routeSettingsTargetMeta, tool === "merge" ? "첫 번째 노선의 끝점을 선택하세요." : tool === "extend" ? "아래 목록이나 지도에서 연장할 노선을 고르세요." : "지도에서 수정할 노선을 선택하세요.");
    routeSettingsTarget?.style.setProperty("--target-route-color", "#64748b");
    routeSettingsTargetSwatch?.style.setProperty("--target-route-color", "#64748b");
  }
  setEditableValue(draftRouteNameInput, draftRouteName);
  // 차종은 새 노선을 그릴 때만 고른다. 연장·분기·연결은 대상 노선 차종을 따른다.
  if (draftRouteTrainTypeField) draftRouteTrainTypeField.hidden = tool !== "route";
  if (draftRouteTrainTypeSelect) draftRouteTrainTypeSelect.value = draftRouteTrainType;
  colorPicker.setValue(draftRouteColorInput, selectedColor);
  // 연장·분기·연결은 대상 노선을 고르는 상자이므로 제목을 도구에 맞춘다(새 노선 이름은 노선 건설에서만).
  const targetTitles: Partial<Record<ToolMode, string>> = { extend: "연장할 노선", branch: "분기할 노선", merge: "연결할 노선" };
  setText(routeSettingsHeaderName, targetTitles[tool] ?? `새 노선 · ${draftRouteName || "경로 그리기"}`);
  routeSettingsHeaderSwatch?.style.setProperty("background-color", tool === "route" ? selectedColor : "var(--text-3)");
  renderExtendTargetList();
  const target = tool === "extend" ? extendTargetRoute() : null;
  if (target && extendTarget) {
    showRouteSettingsTarget(target, extendTarget.kind);
    setText(routeSettingsHeaderName, `${target.name} 연장`);
    setText(routeSettingsTargetMeta, "노선 끝의 둥근 점에서 드래그해 연장하세요.");
  }
}

function showRouteSettingsTarget(
  route: Pick<RouteLine | PlannedRoute, "id" | "name" | "color">,
  kind: "actual" | "planned",
  secondary?: Pick<RouteLine | PlannedRoute, "name" | "color">,
) {
  if (!routeSettingsCard || !routeSettingsTarget || routeSettingsCard.hidden) return;
  routeSettingsTarget.hidden = false;
  const context = activeTool === "extend" ? "연장 대상" : activeTool === "branch" ? "분기 대상" : "연결 대상";
  setText(routeSettingsTargetKicker, context);
  const targetTitle = secondary ? `${route.name} ↔ ${secondary.name}` : route.name;
  setText(routeSettingsTargetName, targetTitle);
  setText(routeSettingsHeaderName, activeTool === "extend" ? `${targetTitle} 연장` : targetTitle);
  routeSettingsHeaderSwatch?.style.setProperty("background-color", route.color);
  setText(
    routeSettingsTargetMeta,
    secondary
      ? `${kind === "planned" ? "계획 노선" : "운영 노선"} 두 개를 연결합니다.`
      : `${kind === "planned" ? "계획 노선" : "운영 노선"} · ${activeTool === "merge" ? "다른 노선 끝점을 선택하세요." : "현재 수정 대상으로 선택됨"}`,
  );
  routeSettingsTarget.style.setProperty("--target-route-color", route.color);
  routeSettingsTargetSwatch?.style.setProperty("--target-route-color", route.color);
  if (activeTool === "extend" || activeTool === "route") {
    draftRouteName = route.name;
    selectedColor = route.color;
    setEditableValue(draftRouteNameInput, route.name);
    colorPicker.setValue(draftRouteColorInput, route.color);
  }
}

function applyDraftRouteName() {
  draftRouteName = draftRouteNameInput?.value.trim() ?? "";
  setText(routeSettingsHeaderName, `새 노선 · ${draftRouteName || "경로 그리기"}`);
}

function applyDraftRouteColor() {
  const nextColor = draftRouteColorInput?.value;
  if (!nextColor || !/^#[0-9a-f]{6}$/i.test(nextColor)) return;
  selectedColor = nextColor;
  routeSettingsHeaderSwatch?.style.setProperty("background-color", nextColor);
  recordTutorialSignal("colorSelected");
  playFeedback("select");
}

async function updateCacheReadout() {
  if (!("caches" in window) || !cacheReadout) return;
  try {
    const keys = await caches.keys();
    const entries = await Promise.all(keys.filter((key) => key.startsWith("draw-gyotong")).map(async (key) => (await caches.open(key)).keys()));
    const count = entries.reduce((sum, list) => sum + list.length, 0);
    setText(cacheReadout, `오프라인 지도 ${count}개 저장됨`);
  } catch {
    setText(cacheReadout, "지도 캐시를 확인할 수 없습니다");
  }
}

async function clearMapCache() {
  if (!("caches" in window)) return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("draw-gyotong")).map((key) => caches.delete(key)));
    await updateCacheReadout();
    showToast("오프라인 지도 캐시를 정리했습니다");
    playFeedback("confirm");
  } catch (error) {
    console.error(error);
    showError("지도 캐시를 정리하지 못했습니다.");
  }
}

function playFeedback(kind: SoundKind) {
  if (settings.hapticsEnabled) navigator.vibrate?.(kind === "build" || kind === "demolish" ? [12, 24, 18] : kind === "confirm" || kind === "plan" ? [18, 20, 28] : 10);
  soundFeedback.play(kind);
}

function updateLoadingProgress(progress: number, status: string) {
  if (loadingProgress) loadingProgress.style.width = `${progress}%`;
  setText(loadingStatus, status);
}

function finishLoading() {
  if (loadingComplete) return;
  loadingComplete = true;
  updateLoadingProgress(100, "관제 시스템 준비 완료");
  window.setTimeout(() => {
    if (loadingScreen) loadingScreen.hidden = true;
  }, 420);
}

let hintTimer: number | undefined;

function dismissHintAndToast() {
  if (hintTimer) {
    window.clearTimeout(hintTimer);
    hintTimer = undefined;
  }
  if (hintRow && hintRow.innerHTML !== "") {
    hintRow.innerHTML = "";
  }
  if (toast && !toast.hidden) {
    toast.classList.remove("is-visible");
    toast.hidden = true;
  }
}

document.addEventListener("pointerdown", () => {
  if ((hintRow && hintRow.innerHTML !== "") || (toast && !toast.hidden && toast.classList.contains("is-visible"))) {
    dismissHintAndToast();
  }
}, { passive: true });

function showToast(message: string) {
  if (!toast) return;
  setText(toast, message);
  toast.hidden = false;
  toast.classList.remove("is-visible");
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  window.clearTimeout(toastTimer);
  if (hintTimer) window.clearTimeout(hintTimer);

  toastTimer = window.setTimeout(() => {
    toast?.classList.remove("is-visible");
    window.setTimeout(() => {
      if (toast) toast.hidden = true;
    }, 180);
  }, 3000);

  hintTimer = window.setTimeout(dismissHintAndToast, 3000);
}

function showError(message: string, retry?: () => void) {
  playFeedback("error");
  retryAction = retry ?? null;
  setText(errorMessage, message);
  if (errorRetryButton) errorRetryButton.hidden = !retry;
  if (errorBanner) errorBanner.hidden = false;
}

function clearError() {
  retryAction = null;
  if (errorBanner) errorBanner.hidden = true;
}

function routeStyle(color: string, weight: number, opacity: number): L.PolylineOptions {
  return { color, weight, opacity, lineCap: "round", lineJoin: "round", interactive: false };
}

function containerPointFromEvent(event: PointerEvent) {
  const rect = mapContainer.getBoundingClientRect();
  return L.point(event.clientX - rect.left, event.clientY - rect.top);
}

function getRouteColor(routeId?: string) {
  return networkState.routes.find((route) => route.id === routeId)?.color ?? "#4ce0c3";
}

function createId(prefix: string) {
  return crypto.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.round(Math.random() * 1000)}`;
}

function roundCoord(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function setHint(items: string[]) {
  if (hintRow) hintRow.innerHTML = items.map((item) => `<span>${item}</span>`).join("");
  if (hintTimer) window.clearTimeout(hintTimer);
  
  if (items.length > 0) {
    const text = items.join(" · ");
    if (text !== "한 손가락 이동 · 핀치 줌") {
      showToast(text);
    } else {
      hintTimer = window.setTimeout(dismissHintAndToast, 3000);
    }
  }
}

function toFeatureCollection(features: GeoJsonFeature[]) {
  return { type: "FeatureCollection" as const, features } as Parameters<GeoJSON["addData"]>[0];
}

function byId(id: string) {
  return document.querySelector<HTMLElement>(`#${id}`);
}

function setText(element: HTMLElement | null, value: string) {
  if (element) element.textContent = value;
}

