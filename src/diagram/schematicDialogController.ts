/**
 * 자동 노선도 전체 화면(대화상자).
 *
 * 노선망 상태는 게임(main)이 소유하고, 이 컨트롤러는 노선도 화면 하나의 표면을 맡는다:
 * 배치·SVG 렌더링, 역을 손으로 옮겨 고정하기(핀), 확대·이동, 배경·범례·철도망 정보 설정,
 * 공유 데이터가 든 PNG 저장·공유와 그 이미지 불러오기 버튼. 환경 설정과 손으로 옮긴 위치는 주입받은
 * MetroDiagramStateOwner가 그대로 보관한다(세이브 포함). 저장·토스트·공유 데이터 생성처럼
 * 게임 상태가 필요한 일은 콜백으로 넘긴다.
 */
import type { LatLng } from "leaflet";
import { schematicDiagramUnit } from "../diagramCanvasUnit.ts";
import { mapPalette } from "../map/mapPalette.ts";
import type { RouteLine } from "../domain/networkTypes.ts";
import type { SegmentCongestion } from "../congestion.ts";
import type { DiagramShareRoute, MetroDiagramShareData } from "../shareBundle.ts";
import { safeFilename, saveBlobFile, shareBlobFile } from "../ui/fileDownload.ts";
import { escapeHtml, lineMarkHtml, lineMarkLabel, prefersDarkText } from "../ui/inspectorMarkup.ts";
import { formatDate } from "../ui/displayFormatters.ts";
import { MetroDiagramStateOwner, type DiagramLabelSide, type DiagramPoint } from "../ui/metroDiagramStateOwner.ts";
import { buildCongestionModel, formatCrowding, summarizeStationDemand, type CongestionModel, type DiagramStationDemandInput } from "./diagramInsights.ts";
import { diagramExportAspect, diagramExportPixelSize, fitDiagramBoxToAspect, layoutExportLegendRows, type DiagramExportRatio } from "./schematicExport.ts";
import { embedShareInPng } from "../sharePng.ts";
import { buildSchematicLayout, type SchematicLayout, type SchematicLine, type SchematicPoint, type SchematicStation } from "./schematicLayout.ts";
import { renderSchematic, renderSchematicTrains, type SchematicRenderResult, type SchematicServiceTrain } from "./schematicRender.ts";
import { buildSchematicWaterway, type DiagramWaterway } from "./schematicWaterway.ts";
import { buildSchematicRegions, type DiagramAdministrativeRegions } from "./schematicRegions.ts";

export type DiagramNode = {
  id: string;
  station?: { name: string; transferGroupId?: string };
  sourceStationIds: string[];
  geo: LatLng;
  routeIds: string[];
  terminal: boolean;
  branch: boolean;
  express: boolean;
};

export type DiagramPath = {
  id: string;
  route: Pick<RouteLine, "id" | "name" | "color">;
  pathIndex: number;
  nodeIds: string[];
  stationIds: string[];
  /** 실제 선로 좌표와 각 역의 선로 위 위치(0~1, stationIds와 같은 순서) */
  track: LatLng[];
  stationProgress: number[];
  branch: boolean;
  /** 순환선: 선로가 처음 자리로 돌아온다(마지막 역에서 첫 역으로 다시 이어 그린다). */
  loop: boolean;
};

/** 게임 노선망을 노선도 입력으로 투영한 결과(그래프 구성은 게임 쪽이 한다). */
export type DiagramGraph = {
  nodes: Map<string, DiagramNode>;
  paths: DiagramPath[];
  adjacency: Map<string, Set<string>>;
};

export type SchematicNetworkInfo = {
  title: string;
  cityName: string;
  cityId: MetroDiagramShareData["cityId"];
  gameVersion: string;
  cityDataVersion: string;
};

export type SchematicDialogElements = {
  screen: HTMLElement | null;
  /** `diagram-open`·`diagram-dragging` 상태 클래스를 붙이는 본문 */
  body: HTMLElement;
  closeButton: HTMLButtonElement | null;
  routeFilter: HTMLSelectElement | null;
  backgroundSelect: HTMLSelectElement | null;
  labelsToggle: HTMLInputElement | null;
  companyToggle: HTMLInputElement | null;
  resetLayoutButton: HTMLButtonElement | null;
  fitButton: HTMLButtonElement | null;
  importShareButton: HTMLButtonElement | null;
  importShareInput: HTMLInputElement | null;
  companyName: HTMLElement | null;
  svg: SVGSVGElement | null;
  backgroundLayer: SVGGElement | null;
  routeLayer: SVGGElement | null;
  stationLayer: SVGGElement | null;
  trainLayer?: SVGGElement | null;
  labelLayer: SVGGElement | null;
  companyLayer: SVGGElement | null;
  emptyState: HTMLElement | null;
  status: HTMLElement | null;
  routeLegend: HTMLElement | null;
  /** 머리 띠와 세로 시트의 「인쇄 · 혼잡 · 수요 · 운행」 버튼 */
  viewModeButtons?: HTMLButtonElement[];
  title?: HTMLElement | null;
  editButton?: HTMLButtonElement | null;
  sheetEditButton?: HTMLButtonElement | null;
  editDoneButton?: HTMLButtonElement | null;
  undoButton?: HTMLButtonElement | null;
  redoButton?: HTMLButtonElement | null;
  stationCard?: HTMLElement | null;
  editPanel?: HTMLElement | null;
  congestionPanel?: HTMLElement | null;
  congestionRank?: HTMLElement | null;
  servicePanel?: HTMLElement | null;
  modeLegend?: HTMLElement | null;
  scaleNote?: HTMLElement | null;
  settingsDetails?: HTMLDetailsElement | null;
  searchInput?: HTMLInputElement | null;
  zoomInButton?: HTMLButtonElement | null;
  zoomOutButton?: HTMLButtonElement | null;
  zoomFitButton?: HTMLButtonElement | null;
  exportButton?: HTMLButtonElement | null;
  exportElements?: {
    sheet: HTMLElement | null;
    cancelButton: HTMLButtonElement | null;
    titleInput: HTMLInputElement | null;
    ratioButtons: HTMLButtonElement[];
    includeInputs: HTMLInputElement[];
    preview: HTMLElement | null;
    previewLabel: HTMLElement | null;
    sizeNote?: HTMLElement | null;
    saveButton: HTMLButtonElement | null;
    shareButton: HTMLButtonElement | null;
  } | null;
};

export type SchematicDialogCallbacks = {
  /** 환경 설정·손으로 옮긴 위치를 보관하는 소유자(세이브에 그대로 들어간다). */
  state: MetroDiagramStateOwner;
  buildGraph: () => DiagramGraph;
  /** 노선도에 넣을 수 있는 노선 목록(필터·범례) */
  listRoutes: () => ReadonlyArray<RouteLine>;
  /** 운행 중/공사 중 표시(노선도 선 모양) */
  routeStatus: (routeId: string) => "operational" | "building";
  networkInfo: () => SchematicNetworkInfo;
  /** 노선도 배경 행정구역의 보유/미보유 구분. 없으면 모두 미보유로 그린다. */
  ownedRegionIds?: () => readonly string[];
  /** 화면을 연 직후(시계 동기화 등) */
  onOpen: () => void;
  /** 배치를 바꾼 뒤 상태 저장 예약 */
  requestStateSave: () => void;
  /** 배치를 바꾼 뒤 세이브 슬롯 저장(라벨은 저장 알림에 쓴다) */
  saveSlot: (label: string) => void;
  notify: (message: string) => void;
  /** PNG 안에 넣을 공유 데이터(공유 묶음 JSON). 이 이미지만 불러오면 배치·계획을 가져온다. */
  buildShareJson: () => Promise<string>;
  importShare: () => void;
  createShareId: () => string;
  /** 역 카드의 하루 수요(실제 StationDemandState). 없으면 수요 행을 숨긴다. */
  stationDemand?: (stationIds: readonly string[]) => DiagramStationDemandInput[];
  /** 혼잡 보기·역 카드에 쓰는 실제 구간 혼잡도 */
  segmentCongestion?: () => ReadonlyArray<SegmentCongestion>;
  /** 노선별 배차 간격(분). 0이면 운행 없음 */
  routeHeadway?: (routeId: string) => number;
  /** 운행 보기 열차 위치(실제 선로 진행률을 역-역 구간 위치로 바꾼 값) */
  trainPositions?: () => ReadonlyArray<DiagramTrainSnapshot>;
  /** 역 카드의 「지도에서 보기」. 호출 전에 노선도를 닫는다. */
  focusStation?: (stationId: string, openInfo: boolean) => void;
  /** 필터와 무관하게 존재하는 노선도 역 id. 삭제된 역의 수동 편집 흔적을 지울 때 쓴다. */
  knownDiagramNodeIds?: () => ReadonlySet<string>;
};

type DiagramView = { x: number; y: number; width: number; height: number };

type LayoutCache = {
  key: string;
  signature: string;
  stations: SchematicStation[];
  lines: SchematicLine[];
  layout: SchematicLayout;
};

type DiagramViewMode = "print" | "congestion" | "demand" | "service";
type DiagramTrainSnapshot = {
  routeId: string;
  /** 직통 운행처럼 여러 노선을 지나는 계통은 역 쌍이 있는 노선을 모두 넘긴다. */
  routeIds?: readonly string[];
  fromStationId: string;
  toStationId: string;
  fraction: number;
  forward: boolean;
  crowded?: boolean;
};
type DiagramStationTap = { stationId: string; pointerId: number; startX: number; startY: number };
type DiagramEditSnapshot = {
  autoPositions: Record<string, DiagramPoint>;
  manualPositions: Record<string, DiagramPoint>;
  labelSides: Record<string, DiagramLabelSide>;
  networkSignature: string;
};

const emptyContentBox = { x: 0, y: 0, width: 900, height: 506 };

export class SchematicDialogController {
  /** 지금 보이는 범위(확대·이동). null이면 전체 맞춤 */
  private view: DiagramView | null = null;
  private contentBox = { ...emptyContentBox };
  /** 같은 입력·같은 고정 위치면 배치를 다시 계산하지 않는다. */
  private layoutCache: LayoutCache | null = null;
  /** 손으로 옮기는 중인 역의 임시 위치(칸 단위) */
  private dragOverride: { id: string; point: SchematicPoint } | null = null;
  private drag: { stationId: string; pointerId: number; startX: number; startY: number } | null = null;
  private stationTap: DiagramStationTap | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pan: { pointerId: number; startX: number; startY: number; view: DiagramView } | null = null;
  private pinch: { distance: number; view: DiagramView; center: SchematicPoint } | null = null;
  private viewMode: DiagramViewMode = "print";
  private editing = false;
  private selectedStationId: string | null = null;
  private readonly dimmedLineIds = new Set<string>();
  private undoStack: DiagramEditSnapshot[] = [];
  private redoStack: DiagramEditSnapshot[] = [];
  private currentGraph: DiagramGraph | null = null;
  private currentStations: SchematicStation[] = [];
  private currentLines: SchematicLine[] = [];
  private currentLayout: SchematicLayout | null = null;
  private currentResult: SchematicRenderResult | null = null;
  private currentCongestion: CongestionModel | null = null;
  private exportRatio: DiagramExportRatio = "wide";
  private exportOpen = false;
  private lastTrainRefresh = 0;

  constructor(
    private readonly elements: SchematicDialogElements,
    private readonly callbacks: SchematicDialogCallbacks,
  ) {
    this.bind();
  }

  get isOpen() {
    return Boolean(this.elements.screen && !this.elements.screen.hidden);
  }

  open() {
    if (!this.elements.screen) return;
    this.elements.screen.hidden = false;
    this.elements.body.classList.add("diagram-open");
    if (this.elements.settingsDetails) {
      const portrait = typeof window !== "undefined" && Boolean(window.matchMedia?.("(orientation: portrait)").matches);
      this.elements.settingsDetails.open = !portrait;
    }
    this.callbacks.onOpen();
    this.renderControls();
    this.render();
  }

  close() {
    if (this.elements.screen) this.elements.screen.hidden = true;
    this.elements.body.classList.remove("diagram-open");
    this.elements.body.classList.remove("diagram-dragging");
    this.drag = null;
    this.stationTap = null;
    this.dragOverride = null;
    this.editing = false;
    this.selectedStationId = null;
    this.viewMode = "print";
    this.dimmedLineIds.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.exportOpen = false;
    if (this.elements.exportElements?.sheet) this.elements.exportElements.sheet.hidden = true;
    this.elements.screen?.classList.remove("game-diagram--editing");
  }

  /** 노선도가 열려 있을 때만 다시 그린다(노선망 변경 뒤). */
  refreshIfOpen() {
    if (this.isOpen) this.render();
  }

  /** 운행 보기는 열차 표식만 시계 갱신에 맞춰 다시 그린다(역 카드·목록·수계는 그대로 둔다). */
  refreshTrainsIfOpen() {
    if (!this.isOpen || this.viewMode !== "service" || !this.currentLayout || !this.currentLines.length) return;
    const now = Date.now();
    if (now - this.lastTrainRefresh < 900) return;
    this.lastTrainRefresh = now;
    const trains = this.buildServiceTrains(this.callbacks.trainPositions?.() ?? []);
    const result = renderSchematicTrains(this.currentLayout, this.currentLines, schematicDiagramUnit, trains, this.schematicTheme(), this.currentResult?.edgeBends);
    if (this.elements.trainLayer) this.elements.trainLayer.innerHTML = result.svg;
    else {
      // trainLayer가 없는 옛 마크업과의 호환: 역 층에서 열차 표식만 다시 그린다.
      const layer = this.elements.stationLayer;
      if (layer) layer.innerHTML = layer.innerHTML.replace(/<g class="diagram-train[\s\S]*?<\/g>/g, "") + result.svg;
    }
  }

  /** 게임 상태에서 파일을 고른 뒤의 정리(다음 가져오기를 위해 입력을 비운다). */
  clearShareImportSelection() {
    if (this.elements.importShareInput) this.elements.importShareInput.value = "";
  }

  shareImportFile(): File | null {
    return this.elements.importShareInput?.files?.[0] ?? null;
  }

  renderControls() {
    const state = this.callbacks.state.current;
    const actualRoutes = this.callbacks.listRoutes().filter((route) => route.coordinates.length >= 2);
    if (state.selectedRouteId !== "all" && !actualRoutes.some((route) => route.id === state.selectedRouteId)) {
      this.callbacks.state.selectRoute("all");
    }
    const { routeFilter, backgroundSelect, labelsToggle, companyToggle, companyName } = this.elements;
    if (routeFilter) {
      routeFilter.innerHTML =
        `<option value="all">전체 노선</option>` +
        actualRoutes.map((route) => `<option value="${route.id}">${escapeHtml(route.name)}</option>`).join("");
      routeFilter.value = this.callbacks.state.current.selectedRouteId;
    }
    if (backgroundSelect) backgroundSelect.value = this.callbacks.state.current.background;
    if (labelsToggle) labelsToggle.checked = this.callbacks.state.current.showStationNames;
    if (companyToggle) companyToggle.checked = this.callbacks.state.current.showCompanyInfo;
    setText(companyName, this.callbacks.networkInfo().title);
    this.renderRouteLegend();
    this.renderViewMode();
  }

  renderRouteLegend() {
    if (!this.elements.routeLegend) return;
    const selectedRouteId = this.callbacks.state.current.selectedRouteId;
    const visibleRoutes = this.callbacks.listRoutes()
      .filter((route) => route.coordinates.length >= 2)
      .filter((route) => selectedRouteId === "all" || route.id === selectedRouteId);
    const congestion = this.currentCongestion;
    this.elements.routeLegend.innerHTML = visibleRoutes
      .map((route) => {
        const building = this.callbacks.routeStatus(route.id) === "building";
        const peak = congestion?.routePeak.get(route.id);
        let state = "";
        if (building) state = "공사 중";
        else if (this.viewMode === "congestion") state = peak === undefined ? "구간 정보 없음" : `최고 ${formatCrowding(peak)}`;
        const dimmed = this.dimmedLineIds.has(route.id);
        return `<button type="button" class="game-diagram__chip" data-route-chip="${escapeHtml(route.id)}" data-route-id="${escapeHtml(route.id)}" aria-pressed="${String(!dimmed)}">${lineMarkHtml(route, "sm")}<span class="game-diagram__chip-name">${escapeHtml(route.name)}</span><span class="game-diagram__chip-state">${escapeHtml(state)}</span></button>`;
      })
      .join("");
  }

  private renderViewMode() {
    for (const button of this.elements.viewModeButtons ?? []) {
      button.setAttribute("aria-pressed", String(button.dataset.diagramMode === this.viewMode));
    }
    const count = Object.keys(this.callbacks.state.current.manualPositions).length;
    setText(this.elements.title ?? null, this.editing ? "배치 편집 중" : "노선도");
    setText(this.elements.companyName ?? null, this.editing ? `손으로 옮긴 역 ${count}개` : this.callbacks.networkInfo().title);
    // 배치 편집은 인쇄 보기에서만 연다(혼잡·수요·운행은 보기 전용이라 역을 옮기는 도구가 어울리지 않는다).
    const editAvailable = this.viewMode === "print";
    if (this.elements.editButton) {
      this.elements.editButton.setAttribute("aria-pressed", String(this.editing));
      this.elements.editButton.hidden = !editAvailable;
    }
    if (this.elements.sheetEditButton) {
      this.elements.sheetEditButton.setAttribute("aria-pressed", String(this.editing));
      setText(this.elements.sheetEditButton, this.editing ? "편집 완료" : "배치 편집");
      this.elements.sheetEditButton.hidden = !editAvailable;
    }
    if (this.elements.screen) {
      if (this.editing) this.elements.screen.classList.add("game-diagram--editing");
      else this.elements.screen.classList.remove("game-diagram--editing");
      this.elements.screen.dataset.viewMode = this.viewMode;
    }
    if (this.elements.undoButton) this.elements.undoButton.disabled = this.undoStack.length === 0;
    if (this.elements.redoButton) this.elements.redoButton.disabled = this.redoStack.length === 0;
    setText(this.elements.scaleNote ?? null, this.editing
      ? "반 칸 단위로 맞춰 놓입니다"
      : this.viewMode === "congestion"
        ? "첨두 시간대 기준 · 선 굵기 = 혼잡도"
        : this.viewMode === "demand"
          ? "원 크기 = 하루 수요 · 테두리 색 = 증감"
          : this.viewMode === "service"
            ? "열차 위치 · 노선별 배차"
            : "");
  }

  render() {
    const { svg, backgroundLayer, routeLayer, stationLayer, labelLayer, companyLayer, emptyState } = this.elements;
    if (!svg || !backgroundLayer || !routeLayer || !stationLayer || !labelLayer || !companyLayer) return;
    const graph = this.callbacks.buildGraph();
    this.pruneMissingEditEntries(graph);
    const { stations, lines, layout } = this.ensureLayout(graph);
    const hasRoutes = lines.length > 0;
    if (emptyState) emptyState.hidden = hasRoutes;
    svg.toggleAttribute("hidden", !hasRoutes);
    const state = this.callbacks.state.current;
    if (this.elements.screen) this.elements.screen.dataset.background = state.background;
    this.currentGraph = graph;
    this.currentStations = stations;
    this.currentLines = lines;
    this.currentLayout = layout;
    this.currentCongestion = this.viewMode === "congestion" ? buildCongestionModel(this.callbacks.segmentCongestion?.() ?? [], graph.nodes.values(), graph.paths) : null;
    this.renderRouteLegend();
    this.renderViewMode();
    if (!hasRoutes) {
      this.currentResult = null;
      this.currentLayout = null;
      routeLayer.innerHTML = "";
      stationLayer.innerHTML = "";
      labelLayer.innerHTML = "";
      companyLayer.innerHTML = "";
      backgroundLayer.innerHTML = "";
      setText(this.elements.status, "실제 노선 대기");
      this.renderSidePanels();
      return;
    }
    const theme = this.theme();
    const demand = this.viewMode === "demand" ? this.buildDemandValues() : null;
    const result = renderSchematic(layout, stations, lines, { background: theme.background, surface: theme.surface, ink: theme.text, muted: theme.muted, halo: theme.background }, {
      unit: schematicDiagramUnit,
      showNames: state.showStationNames,
      override: this.dragOverride,
      edit: {
        active: this.editing,
        selectedId: this.selectedStationId,
        pinnedIds: new Set(Object.keys(state.manualPositions)),
        labelSides: state.labelSides,
      },
      congestion: this.viewMode === "congestion" && this.currentCongestion ? { edgeCrowding: this.currentCongestion.edgeCrowding } : undefined,
      dimmedLineIds: this.dimmedLineIds,
      demand: demand ?? undefined,
      service: this.viewMode === "service" ? { trains: this.buildServiceTrains(this.callbacks.trainPositions?.() ?? []) } : undefined,
      lineOpacity: this.viewMode === "demand" || this.viewMode === "service" ? 0.55 : undefined,
    });
    this.currentResult = result;
    routeLayer.innerHTML = result.routes;
    stationLayer.innerHTML = result.stations;
    if (this.elements.trainLayer) this.elements.trainLayer.innerHTML = result.trains;
    else stationLayer.innerHTML += result.trains;
    labelLayer.innerHTML = result.labels;
    // 제목(위)과 노선 범례(아래)는 철도망 정보를 켰을 때만
    const pad = 56;
    let { minX, minY, maxX, maxY } = result.bounds;
    companyLayer.innerHTML = "";
    if (state.showCompanyInfo) {
      const info = this.callbacks.networkInfo();
      const titleY = minY - 96;
      const legendY = maxY + 48;
      const legendItems: string[] = [];
      let cursorX = minX;
      let cursorY = legendY;
      const legendWidth = Math.max(560, maxX - minX);
      for (const line of lines) {
        const itemWidth = 34 + Array.from(line.name).length * 15 + 28;
        if (cursorX > minX && cursorX + itemWidth > minX + legendWidth) {
          cursorX = minX;
          cursorY += 36;
        }
        const textColor = prefersDarkText(line.color) ? "#15171A" : "#FFFFFF";
        legendItems.push(`<rect x="${roundSvg(cursorX)}" y="${roundSvg(cursorY)}" width="24" height="24" rx="2" fill="${escapeHtml(line.color)}"/><text x="${roundSvg(cursorX + 12)}" y="${roundSvg(cursorY + 17)}" text-anchor="middle" font-size="${line.label.length > 1 ? 12 : 14}" font-weight="800" fill="${textColor}">${escapeHtml(line.label)}</text><text x="${roundSvg(cursorX + 34)}" y="${roundSvg(cursorY + 18)}" font-size="15" font-weight="700" fill="${theme.text}">${escapeHtml(line.name)}${line.status === "building" ? " (공사 중)" : ""}</text>`);
        cursorX += itemWidth;
      }
      companyLayer.innerHTML = `<g pointer-events="none">
      <rect x="${roundSvg(minX)}" y="${roundSvg(titleY)}" width="56" height="4" fill="${theme.text}"/>
      <text x="${roundSvg(minX)}" y="${roundSvg(titleY + 36)}" font-size="28" font-weight="800" fill="${theme.text}">${escapeHtml(info.title)}</text>
      <text x="${roundSvg(minX)}" y="${roundSvg(titleY + 60)}" font-size="14" font-weight="700" fill="${theme.muted}">${escapeHtml(info.cityName)} 노선도 · ${escapeHtml(formatDate(Date.now()))} · ${lines.length}개 노선 · ${stations.length}개 역</text>
      ${legendItems.join("")}
    </g>`;
      minY = titleY;
      maxY = cursorY + 24;
      maxX = Math.max(maxX, minX + 560);
    }
    this.contentBox = this.padForCanvasTools({ x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 });
    // 도시 지도의 물(하천·호수·바다)을 배경에 놓는다. 배경 층에만 들어가 내용 범위·맞춤·저장에는 관여하지 않는다.
    // 화면 비율이 노선도와 다르면 내용 범위 바깥도 보이므로, 내용 범위에서 그 크기만큼 넉넉히 보이는 물을 그린다.
    const reach = Math.max(this.contentBox.width, this.contentBox.height);
    const clip = { x: this.contentBox.x - reach, y: this.contentBox.y - reach, width: this.contentBox.width + reach * 2, height: this.contentBox.height + reach * 2 };
    const waterway = buildSchematicWaterway({
      cityId: this.callbacks.networkInfo().cityId,
      layout,
      stations,
      unit: schematicDiagramUnit,
      background: state.background,
      clip,
    });
    const regions = buildSchematicRegions({
      cityId: this.callbacks.networkInfo().cityId,
      layout,
      stations,
      unit: schematicDiagramUnit,
      clip,
      ownedRegionIds: this.callbacks.ownedRegionIds?.() ?? [],
    });
    this.renderBackground(waterway, regions);
    this.applyViewBox();
    const transferCount = stations.filter((station) => station.transfer).length;
    setText(this.elements.status, `${lines.length}개 노선 · ${stations.length}개 역 · 환승 ${transferCount}개 · 손으로 옮긴 역 ${Object.keys(state.manualPositions).length}개`);
    this.renderSidePanels();
  }

  private buildServiceTrains(snapshots: readonly DiagramTrainSnapshot[]): SchematicServiceTrain[] {
    const graph = this.currentGraph;
    if (!graph) return [];
    const stationToNode = new Map<string, string>();
    for (const node of graph.nodes.values()) {
      for (const stationId of node.sourceStationIds) stationToNode.set(stationId, node.id);
    }
    return snapshots.flatMap((train) => {
      const fromNodeId = stationToNode.get(train.fromStationId);
      const toNodeId = stationToNode.get(train.toStationId);
      if (!fromNodeId || !toNodeId) return [];
      return [{
        routeId: train.routeId,
        routeIds: train.routeIds,
        fromNodeId,
        toNodeId,
        fraction: train.fraction,
        forward: train.forward,
        crowded: train.crowded,
      }];
    });
  }

  private buildDemandValues(): { values: Map<string, number>; trends: Map<string, "rising" | "falling" | "stable"> } | null {
    const graph = this.currentGraph;
    const provider = this.callbacks.stationDemand;
    if (!graph || !provider) return null;
    const values = new Map<string, number>();
    const trends = new Map<string, "rising" | "falling" | "stable">();
    for (const node of graph.nodes.values()) {
      if (!node.station) continue;
      const summary = summarizeStationDemand(provider(node.sourceStationIds), node.sourceStationIds);
      if (!summary) continue;
      values.set(node.id, summary.demand);
      trends.set(node.id, summary.trend);
    }
    return { values, trends };
  }

  private pruneMissingEditEntries(graph: DiagramGraph) {
    const known = this.callbacks.knownDiagramNodeIds?.()
      ?? (this.callbacks.state.current.selectedRouteId === "all" ? new Set(graph.nodes.keys()) : null);
    if (!known || known.size === 0) return;
    const before = this.callbacks.state.current;
    const manualCount = Object.keys(before.manualPositions).length;
    const labelCount = Object.keys(before.labelSides).length;
    this.callbacks.state.pruneEditEntries(known);
    if (
      Object.keys(this.callbacks.state.current.manualPositions).length !== manualCount
      || Object.keys(this.callbacks.state.current.labelSides).length !== labelCount
    ) this.callbacks.requestStateSave();
  }

  private renderSidePanels() {
    this.renderStationCard();
    this.renderEditPanel();
    this.renderCongestionPanel();
    this.renderServicePanel();
    this.renderModeLegend();
    this.renderViewMode();
  }

  private selectedNode() {
    return this.selectedStationId ? this.currentGraph?.nodes.get(this.selectedStationId) ?? null : null;
  }

  private renderStationCard() {
    const panel = this.elements.stationCard;
    if (!panel) return;
    const node = this.selectedNode();
    if (!node || this.editing) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    const routeById = new Map(this.callbacks.listRoutes().map((route) => [route.id, route]));
    const info = this.callbacks.networkInfo();
    const demand = this.callbacks.stationDemand
      ? summarizeStationDemand(this.callbacks.stationDemand(node.sourceStationIds), node.sourceStationIds)
      : null;
    const congestion = buildCongestionModel(this.callbacks.segmentCongestion?.() ?? [], this.currentGraph?.nodes.values() ?? [], this.currentGraph?.paths ?? []);
    const adjacent = congestion.ranked.find((item) => item.routeId && node.routeIds.includes(item.routeId) && (item.fromNodeId === node.id || item.toNodeId === node.id));
    const lineMarks = node.routeIds.map((routeId) => routeById.get(routeId)).filter((route): route is RouteLine => Boolean(route));
    const headwayRows = node.routeIds.map((routeId) => {
      const route = routeById.get(routeId);
      if (!route) return "";
      const status = this.callbacks.routeStatus(routeId);
      const headway = this.callbacks.routeHeadway?.(routeId) ?? 0;
      const value = status === "building" ? "공사 중" : headway > 0 ? formatHeadway(headway) : "열차 없음";
      return `<div class="game-diagram__card-row"><span>${escapeHtml(route.name)} 배차</span><b>${escapeHtml(value)}</b></div>`;
    }).join("");
    const trend = demand?.trend ?? "stable";
    const trendPercent = demand?.trendPercent;
    const trendMark = trend === "rising" ? "▲" : trend === "falling" ? "▼" : "";
    const trendText = trendPercent === null || trendPercent === undefined ? "" : ` ${Math.abs(trendPercent) < 1 ? "<1" : Math.round(Math.abs(trendPercent))}%`;
    const demandRow = demand
      ? `<div class="game-diagram__card-row"><span>하루 이용 수요</span><b>${demand.demand.toLocaleString("ko-KR")}명${trendMark ? ` <span class="game-diagram__trend game-diagram__trend--${trend}">${trendMark}${trendText}</span>` : ""}</b></div>`
        + `<div class="game-diagram__card-row"><span>수요 확보율</span><b>${Math.round(demand.captureRate * 100)}%</b></div>`
      : `<div class="game-diagram__card-row"><span>하루 이용 수요</span><b>집계 전</b></div>`;
    const adjacentRow = adjacent
      ? `<div class="game-diagram__card-row"><span>가장 붐비는 구간</span><b>${escapeHtml(adjacent.fromName)} → ${escapeHtml(adjacent.toName)} ${escapeHtml(formatCrowding(adjacent.crowding))}</b></div>`
      : "";
    const sourceStationId = node.sourceStationIds[0] ?? "";
    panel.hidden = false;
    panel.innerHTML = `<div class="game-diagram__card-band">${lineMarks.map((route) => `<i style="background:${escapeHtml(route.color)}"></i>`).join("")}</div>`
      + `<div class="game-diagram__card-head"><span class="game-diagram__card-name">${escapeHtml(node.station?.name ?? info.title)}</span><span class="game-diagram__card-lines">${lineMarks.map((route) => lineMarkHtml(route, "sm")).join("")}${node.routeIds.length > 1 ? "환승역" : ""}</span></div>`
      + demandRow
      + headwayRows
      + adjacentRow
      + `<div class="game-diagram__card-actions"><button type="button" class="dg-btn dg-btn--primary dg-btn--compact" data-station-action="focus" data-station-id="${escapeHtml(sourceStationId)}">지도에서 보기</button><button type="button" class="dg-btn dg-btn--secondary dg-btn--compact" data-station-action="info" data-station-id="${escapeHtml(sourceStationId)}">역 정보</button></div>`;
  }

  private renderEditPanel() {
    const panel = this.elements.editPanel;
    if (!panel) return;
    if (!this.editing) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    const node = this.selectedNode();
    const state = this.callbacks.state.current;
    const labelSide = node ? state.labelSides[node.id] : undefined;
    const sides: Array<{ side: DiagramLabelSide | null; glyph: string; label: string }> = [
      { side: "nw", glyph: "↖", label: "왼쪽 위" },
      { side: "n", glyph: "↑", label: "위" },
      { side: "ne", glyph: "↗", label: "오른쪽 위" },
      { side: "w", glyph: "←", label: "왼쪽" },
      { side: null, glyph: "자동", label: "자동" },
      { side: "e", glyph: "→", label: "오른쪽" },
      { side: "sw", glyph: "↙", label: "왼쪽 아래" },
      { side: "s", glyph: "↓", label: "아래" },
      { side: "se", glyph: "↘", label: "오른쪽 아래" },
    ];
    const moved = Object.keys(state.manualPositions)
      .filter((stationId) => this.currentGraph?.nodes.has(stationId))
      .map((stationId) => ({ stationId, name: this.currentGraph!.nodes.get(stationId)?.station?.name ?? stationId }))
      .sort((left, right) => left.name.localeCompare(right.name));
    const canReset = Boolean(node && node.id in state.manualPositions);
    panel.innerHTML = `<p class="dg-panel__section-label">${node ? `선택한 역 · ${escapeHtml(node.station?.name ?? node.id)}` : "선택한 역 · 없음"}</p>`
      + `<div class="game-diagram__edit-actions"><button type="button" class="dg-btn dg-btn--secondary dg-btn--compact" data-station-action="reset-selected"${canReset ? "" : " disabled"}>자동 위치로</button><button type="button" class="dg-btn dg-btn--secondary dg-btn--compact" data-station-action="unpin-selected"${canReset ? "" : " disabled"}>고정 해제</button></div>`
      + `<p class="dg-panel__section-label">역 이름 위치</p>`
      + `<div class="game-diagram__dirpick" role="group" aria-label="역 이름 위치">${sides.map((item) => `<button type="button" aria-label="${item.label}" aria-pressed="${String(item.side === (labelSide ?? null))}" data-label-side="${item.side ?? "auto"}"${node ? "" : " disabled"}>${item.glyph}</button>`).join("")}</div>`
      + `<p class="dg-panel__section-label">손으로 옮긴 역</p>`
      + (moved.length === 0
        ? `<p class="game-inspector__note">아직 손으로 옮긴 역이 없습니다.</p>`
        : `<ul class="game-diagram__pinlist">${moved.map((item) => `<li><span>${escapeHtml(item.name)}</span><button type="button" data-station-action="reset" data-station-id="${escapeHtml(item.stationId)}">되돌리기</button></li>`).join("")}</ul>`);
  }

  private renderCongestionPanel() {
    const panel = this.elements.congestionPanel;
    const list = this.elements.congestionRank;
    if (!panel || !list) return;
    if (this.viewMode !== "congestion") {
      panel.hidden = true;
      list.innerHTML = "";
      return;
    }
    panel.hidden = false;
    const routeById = new Map(this.callbacks.listRoutes().map((route) => [route.id, route]));
    const items = this.currentCongestion?.ranked.slice(0, 7) ?? [];
    list.innerHTML = items.length === 0
      ? `<li class="game-diagram__rank-empty">집계된 혼잡 구간이 없습니다.</li>`
      : items.map((item) => {
        const route = routeById.get(item.routeId);
        const over = item.crowding >= 1;
        return `<li><button type="button" class="game-diagram__rank-row" data-congestion-segment data-route-id="${escapeHtml(item.routeId)}" data-from="${escapeHtml(item.fromNodeId)}" data-to="${escapeHtml(item.toNodeId)}">${route ? lineMarkHtml(route, "sm") : ""}<span>${escapeHtml(item.fromName)} → ${escapeHtml(item.toName)}</span><b class="${over ? "game-diagram__over" : ""}">${escapeHtml(formatCrowding(item.crowding))}</b></button></li>`;
      }).join("");
  }

  private renderServicePanel() {
    const panel = this.elements.servicePanel;
    if (!panel) return;
    if (this.viewMode !== "service") {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    const selectedRouteId = this.callbacks.state.current.selectedRouteId;
    const routes = this.callbacks.listRoutes()
      .filter((route) => route.coordinates.length >= 2)
      .filter((route) => selectedRouteId === "all" || route.id === selectedRouteId);
    panel.innerHTML = `<div class="game-diagram__service-chips">${routes.map((route) => {
      const status = this.callbacks.routeStatus(route.id);
      const headway = this.callbacks.routeHeadway?.(route.id) ?? 0;
      const value = status === "building" ? "공사" : headway > 0 ? formatHeadway(headway) : "운행 없음";
      return `<span class="game-diagram__chip game-diagram__chip--static">${lineMarkHtml(route, "sm")}<span class="game-diagram__chip-name">${escapeHtml(route.name)}</span><span class="game-diagram__chip-state">${escapeHtml(value)}</span></span>`;
    }).join("")}</div>`;
  }

  private renderModeLegend() {
    const legend = this.elements.modeLegend;
    if (!legend) return;
    if (this.viewMode === "congestion") {
      legend.hidden = false;
      legend.innerHTML = `<ul class="game-diagram__mode-legend">`
        // 범례는 설정 열(어두운 바탕일 수 있음) 위에 그려지므로 선 색은 글자색을 따른다.
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><path d="M2 11 H26" stroke="currentColor" stroke-width="5"/></svg>여유 (60% 미만)</li>`
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><path d="M2 11 H26" stroke="currentColor" stroke-width="11"/></svg>혼잡 (100% 근접)</li>`
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><path d="M2 11 H26" stroke="#E5484D" stroke-width="16" stroke-dasharray="3 2"/><path d="M2 11 H26" stroke="currentColor" stroke-width="10"/></svg>정원 초과</li>`
        + `</ul>`;
      return;
    }
    if (this.viewMode === "demand") {
      legend.hidden = false;
      legend.innerHTML = `<ul class="game-diagram__mode-legend">`
        // 원 반지름 비율은 노선도와 같다(4 + √수요 / 18: 1만 명 9.6, 5만 명 16.4).
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><circle cx="14" cy="11" r="5.8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>1만 명</li>`
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><circle cx="14" cy="11" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>5만 명</li>`
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><circle cx="14" cy="11" r="8" fill="none" stroke="#2FA866" stroke-width="3"/></svg>늘어나는 역</li>`
        + `<li><svg viewBox="0 0 28 22" aria-hidden="true"><circle cx="14" cy="11" r="8" fill="none" stroke="#E5484D" stroke-width="3"/></svg>줄어드는 역</li>`
        + `</ul>`;
      return;
    }
    legend.hidden = true;
    legend.innerHTML = "";
  }

  private openExportSheet() {
    const elements = this.elements.exportElements;
    if (!elements?.sheet) return;
    this.exportOpen = true;
    elements.sheet.hidden = false;
    const info = this.callbacks.networkInfo();
    if (elements.titleInput) {
      elements.titleInput.value = info.title;
    }
    // 제목 칸에 초점을 주면 휴대폰 키보드가 바로 올라와 시트를 가린다. 고른 비율 버튼으로 초점만 옮긴다.
    const pressed = elements.ratioButtons.find((button) => button.dataset?.exportRatio === this.exportRatio) ?? elements.ratioButtons[0];
    if (typeof pressed?.focus === "function") pressed.focus();
    // 처음 연 시트의 포함 항목은 지금 화면의 철도망 정보 표시를 따른다.
    const showInfo = this.callbacks.state.current.showCompanyInfo;
    for (const input of elements.includeInputs) {
      if (input.dataset.exportInclude === "title" || input.dataset.exportInclude === "legend" || input.dataset.exportInclude === "date") {
        input.checked = showInfo;
      }
    }
    this.renderExportPreview();
  }

  private closeExportSheet() {
    this.exportOpen = false;
    if (this.elements.exportElements?.sheet) this.elements.exportElements.sheet.hidden = true;
  }

  private exportInclude() {
    const inputs = this.elements.exportElements?.includeInputs ?? [];
    const value = (name: string) => {
      const input = inputs.find((item) => item.dataset.exportInclude === name);
      return input ? input.checked : true;
    };
    return {
      title: value("title"),
      legend: value("legend"),
      date: value("date"),
      water: value("water"),
    };
  }

  private exportTitle() {
    return this.elements.exportElements?.titleInput?.value.trim() || this.callbacks.networkInfo().title;
  }

  private renderExportPreview() {
    const elements = this.elements.exportElements;
    if (!elements || !this.exportOpen) return;
    for (const button of elements.ratioButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.exportRatio === this.exportRatio));
    }
    const artifact = this.buildExportArtifact();
    setText(elements.previewLabel, `미리보기 · ${ratioLabel(this.exportRatio)} · PNG`);
    if (elements.preview) {
      elements.preview.innerHTML = artifact?.markup ?? "";
      const rect = this.elements.svg?.getBoundingClientRect() ?? { width: 16, height: 9 };
      const previewStyle = elements.preview.style;
      if (previewStyle) previewStyle.aspectRatio = String(diagramExportAspect(this.exportRatio, rect.width, rect.height));
    }
    setText(elements.sizeNote ?? null, artifact ? `${artifact.width} × ${artifact.height} px` : "");
  }

  private buildExportArtifact(): { markup: string; width: number; height: number } | null {
    const layout = this.currentLayout;
    const result = this.currentResult;
    if (!layout || !result) return null;
    const state = this.callbacks.state.current;
    const theme = this.theme();
    const include = this.exportInclude();
    const exportResult = renderSchematic(layout, this.currentStations, this.currentLines, { background: theme.background, surface: theme.surface, ink: theme.text, muted: theme.muted, halo: theme.background }, {
      unit: schematicDiagramUnit,
      showNames: state.showStationNames,
      edit: { active: false, labelSides: state.labelSides },
      interactive: false,
    });
    const pad = 52;
    let minX = exportResult.bounds.minX - pad;
    let minY = exportResult.bounds.minY - pad;
    let maxX = exportResult.bounds.maxX + pad;
    const contentBottom = exportResult.bounds.maxY + pad;
    let maxY = contentBottom;
    const titleBaseY = minY - 54;
    if (include.title || include.date) minY -= 96;
    const legendRows = include.legend ? layoutExportLegendRows(this.currentLines, Math.max(320, maxX - minX)) : [];
    const legendTop = contentBottom + 26;
    if (legendRows.length > 0) maxY = contentBottom + 18 + legendRows.length * 34 + 8;
    const rect = this.elements.svg?.getBoundingClientRect() ?? { width: 16, height: 9 };
    const aspect = diagramExportAspect(this.exportRatio, rect.width, rect.height);
    const box = fitDiagramBoxToAspect({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, aspect);
    const pixels = diagramExportPixelSize(this.exportRatio, rect.width, rect.height);
    const info = this.callbacks.networkInfo();
    const backgrounds: string[] = [`<rect x="${roundSvg(box.x)}" y="${roundSvg(box.y)}" width="${roundSvg(box.width)}" height="${roundSvg(box.height)}" fill="${escapeXmlText(theme.background)}"/>`];
    if (state.background === "blueprint") backgrounds.push(this.gridSvg(theme, box));
    if (include.water) {
      const reach = Math.max(box.width, box.height);
      const waterway = buildSchematicWaterway({
        cityId: info.cityId,
        layout,
        stations: this.currentStations,
        unit: schematicDiagramUnit,
        background: state.background,
        clip: { x: box.x - reach, y: box.y - reach, width: box.width + reach * 2, height: box.height + reach * 2 },
      });
      backgrounds.push(this.waterSvg(waterway));
    }
    const regions = buildSchematicRegions({
      cityId: info.cityId,
      layout,
      stations: this.currentStations,
      unit: schematicDiagramUnit,
      clip: box,
      ownedRegionIds: this.callbacks.ownedRegionIds?.() ?? [],
    });
    backgrounds.push(this.regionsSvg(regions));
    const titleBlock: string[] = [];
    if (include.title || include.date) {
      const title = this.exportTitle();
      const date = include.date ? formatDate(Date.now()) : "";
      const subtitle = [include.title ? `${info.cityName} 노선도` : "", date, `${this.currentLines.length}개 노선 · ${this.currentStations.length}개 역`].filter(Boolean).join(" · ");
      // 굵은 30px 한글은 기준선 위로 약 27까지 올라오므로 장식 막대는 그 위에 둔다.
      if (include.title) titleBlock.push(`<rect x="${roundSvg(minX)}" y="${roundSvg(titleBaseY - 40)}" width="56" height="4" fill="${escapeXmlText(theme.text)}"/>`);
      if (include.title) titleBlock.push(`<text x="${roundSvg(minX)}" y="${roundSvg(titleBaseY)}" font-size="30" font-weight="800" fill="${escapeXmlText(theme.text)}">${escapeXmlText(title)}</text>`);
      titleBlock.push(`<text x="${roundSvg(minX)}" y="${roundSvg(titleBaseY + 26)}" font-size="14" font-weight="700" fill="${escapeXmlText(theme.muted)}">${escapeXmlText(subtitle)}</text>`);
    }
    const legendBlock: string[] = [];
    legendRows.forEach((row, rowIndex) => {
      let cursorX = minX;
      const cursorY = legendTop + rowIndex * 34;
      for (const line of row) {
        const itemWidth = 34 + Array.from(line.name).length * 15 + 28;
        const textColor = prefersDarkText(line.color) ? "#15171A" : "#FFFFFF";
        legendBlock.push(`<g class="diagram-export-legend"><rect x="${roundSvg(cursorX)}" y="${roundSvg(cursorY - 18)}" width="24" height="24" rx="2" fill="${escapeXmlText(line.color)}"/><text x="${roundSvg(cursorX + 12)}" y="${roundSvg(cursorY - 1)}" text-anchor="middle" font-size="${line.label.length > 1 ? 12 : 14}" font-weight="800" fill="${textColor}">${escapeXmlText(line.label)}</text><text x="${roundSvg(cursorX + 34)}" y="${roundSvg(cursorY)}" font-size="15" font-weight="700" fill="${escapeXmlText(theme.text)}">${escapeXmlText(line.name)}${line.status === "building" ? " (공사 중)" : ""}</text></g>`);
        cursorX += itemWidth;
      }
    });
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${roundSvg(box.x)} ${roundSvg(box.y)} ${roundSvg(box.width)} ${roundSvg(box.height)}" width="${pixels.width}" height="${pixels.height}" font-family="Pretendard, 'Noto Sans KR', sans-serif">`
      + backgrounds.join("")
      + exportResult.routes
      + exportResult.stations
      + exportResult.labels
      + titleBlock.join("")
      + legendBlock.join("")
      + `</svg>`;
    return { markup, width: pixels.width, height: pixels.height };
  }

  private setExportBusy(busy: boolean) {
    const elements = this.elements.exportElements;
    if (elements?.saveButton) elements.saveButton.disabled = busy;
    if (elements?.shareButton) elements.shareButton.disabled = busy;
  }

  private async saveExport(share: boolean) {
    const artifact = this.buildExportArtifact();
    if (!artifact) return;
    const title = this.exportTitle();
    this.setExportBusy(true);
    try {
      const filename = `${safeFilename(title)}-노선도.png`;
      const mime = "image/png";
      const image = await this.rasterizePng(artifact.markup, artifact.width, artifact.height);
      if (!image) {
        this.callbacks.notify("이미지를 만들지 못했습니다.");
        return;
      }
      // 공유 데이터를 PNG 안에 넣어, 이 이미지만 불러오면 배치·계획을 가져올 수 있게 한다.
      const withShare = await embedShareInPng(new Uint8Array(await image.arrayBuffer()), await this.callbacks.buildShareJson());
      const blob = new Blob([withShare], { type: mime });
      if (share) {
        const result = await shareBlobFile(filename, blob, mime);
        if (!result.shared) {
          const saved = await saveBlobFile(filename, blob);
          this.callbacks.notify(`공유를 지원하지 않아 ${saved.location}에 저장했습니다.`);
        } else if (!result.canceled) {
          this.callbacks.notify("노선도 파일을 공유합니다.");
        }
      } else {
        const saved = await saveBlobFile(filename, blob);
        this.closeExportSheet();
        this.callbacks.notify(`노선도 이미지를 ${saved.location}에 저장했습니다. 이 이미지를 「공유 이미지 불러오기」로 열면 배치를 가져옵니다.`);
      }
    } catch (error) {
      this.callbacks.notify(error instanceof Error ? error.message : "노선도를 저장하지 못했습니다.");
    } finally {
      this.setExportBusy(false);
    }
  }

  private async rasterizePng(markup: string, width: number, height: number): Promise<Blob | null> {
    const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("노선도 이미지를 읽지 못했습니다."));
        image.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(image, 0, 0, width, height);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** 공유 JSON에 넣을 노선도(역 위치는 화면 좌표). */
  buildShareData(): MetroDiagramShareData {
    const info = this.callbacks.networkInfo();
    const graph = this.callbacks.buildGraph();
    const { layout } = this.ensureLayout(graph);
    const positions = new Map(Array.from(layout.positions, ([id, point]) => [id, { x: point.x * schematicDiagramUnit, y: point.y * schematicDiagramUnit }]));
    const logicalStationCount = Array.from(graph.nodes.values()).filter((node) => node.station).length;
    const routeMap = new Map<string, DiagramShareRoute>();
    for (const path of graph.paths) {
      const current = routeMap.get(path.route.id);
      const stationIds = Array.from(new Set([...(current?.stationIds ?? []), ...path.stationIds]));
      routeMap.set(path.route.id, { id: path.route.id, name: path.route.name, color: path.route.color, stationIds });
    }
    return {
      kind: "metro-diagram",
      shareId: this.callbacks.createShareId(),
      gameVersion: info.gameVersion,
      cityDataVersion: info.cityDataVersion,
      requiredExtensions: [],
      cityId: info.cityId,
      generatedAt: Date.now(),
      network: {
        title: info.title,
        cityName: info.cityName,
        generatedAt: Date.now(),
        routeCount: routeMap.size,
        stationCount: logicalStationCount,
      },
      routes: Array.from(routeMap.values()),
      stations: Array.from(graph.nodes.values())
        .filter((node) => node.station)
        .map((node) => ({
          id: node.id,
          name: node.station!.name,
          routeIds: node.routeIds,
          position: positions.get(node.id) ?? { x: 0, y: 0 },
          transfer: node.routeIds.length > 1 || Boolean(node.station!.transferGroupId),
          express: node.express,
        })),
    };
  }

  private bind() {
    const elements = this.elements;
    elements.closeButton?.addEventListener("click", () => this.close());
    elements.routeFilter?.addEventListener("change", () => {
      this.callbacks.state.selectRoute(elements.routeFilter?.value || "all");
      this.render();
    });
    elements.backgroundSelect?.addEventListener("change", () => {
      const value = elements.backgroundSelect?.value;
      const background = value === "light" || value === "blueprint" || value === "dark" ? value : "theme";
      this.callbacks.state.setBackground(background);
      this.render();
    });
    elements.labelsToggle?.addEventListener("change", () => {
      this.callbacks.state.setStationNamesVisible(Boolean(elements.labelsToggle?.checked));
      this.render();
    });
    elements.companyToggle?.addEventListener("change", () => {
      this.callbacks.state.setCompanyInfoVisible(Boolean(elements.companyToggle?.checked));
      this.render();
    });
    elements.resetLayoutButton?.addEventListener("click", () => this.resetLayout());
    elements.importShareButton?.addEventListener("click", () => elements.importShareInput?.click());
    elements.importShareInput?.addEventListener("change", () => this.callbacks.importShare());
    for (const button of elements.viewModeButtons ?? []) {
      button.addEventListener("click", () => {
        const mode = button.dataset.diagramMode;
        if (mode === "print" || mode === "congestion" || mode === "demand" || mode === "service") this.setViewMode(mode);
      });
    }
    elements.editButton?.addEventListener("click", () => this.setEditing(!this.editing));
    elements.sheetEditButton?.addEventListener("click", () => this.setEditing(!this.editing));
    elements.editDoneButton?.addEventListener("click", () => this.setEditing(false));
    elements.undoButton?.addEventListener("click", () => this.undoEdit());
    elements.redoButton?.addEventListener("click", () => this.redoEdit());
    elements.exportButton?.addEventListener("click", () => this.openExportSheet());
    elements.zoomInButton?.addEventListener("click", () => this.zoomFromCenter(0.72));
    elements.zoomOutButton?.addEventListener("click", () => this.zoomFromCenter(1.38));
    elements.zoomFitButton?.addEventListener("click", () => this.fitView());
    elements.exportElements?.cancelButton?.addEventListener("click", () => this.closeExportSheet());
    elements.exportElements?.sheet?.addEventListener("click", (event) => {
      if (event.target === elements.exportElements?.sheet) this.closeExportSheet();
    });
    elements.exportElements?.sheet?.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape") this.closeExportSheet();
    });
    elements.exportElements?.titleInput?.addEventListener("input", () => this.renderExportPreview());
    for (const button of elements.exportElements?.ratioButtons ?? []) {
      button.addEventListener("click", () => {
        const ratio = button.dataset.exportRatio;
        if (ratio === "screen" || ratio === "wide" || ratio === "square" || ratio === "a3") {
          this.exportRatio = ratio;
          this.renderExportPreview();
        }
      });
    }
    for (const input of elements.exportElements?.includeInputs ?? []) {
      input.addEventListener("change", () => this.renderExportPreview());
    }
    elements.exportElements?.saveButton?.addEventListener("click", () => void this.saveExport(false));
    elements.exportElements?.shareButton?.addEventListener("click", () => void this.saveExport(true));
    elements.screen?.addEventListener("click", (event) => this.handleScreenClick(event));
    elements.searchInput?.addEventListener("change", () => this.searchStation());
    elements.searchInput?.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Enter") this.searchStation();
    });
    const svg = elements.svg;
    svg?.addEventListener("pointerdown", (event) => this.startPointer(event));
    svg?.addEventListener("pointermove", (event) => this.movePointer(event));
    svg?.addEventListener("pointerup", (event) => this.finishPointer(event));
    svg?.addEventListener("pointercancel", (event) => this.finishPointer(event));
    // 마우스 휠: 가리킨 곳을 중심으로 확대·축소. 빈 곳 두 번 누르기: 전체 보기
    svg?.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.zoomAt(this.clientPoint(event.clientX, event.clientY), Math.exp(event.deltaY * 0.0015));
    }, { passive: false });
    svg?.addEventListener("dblclick", (event) => {
      if ((event.target as Element).closest(".diagram-station")) return;
      this.fitView();
    });
    elements.fitButton?.addEventListener("click", () => this.fitView());
  }

  private handleScreenClick(event: Event) {
    const target = event.target as Element | null;
    const chip = target?.closest?.<HTMLElement>("[data-route-chip]") ?? null;
    if (chip?.dataset.routeId) {
      const routeId = chip.dataset.routeId;
      if (this.dimmedLineIds.has(routeId)) this.dimmedLineIds.delete(routeId);
      else this.dimmedLineIds.add(routeId);
      this.render();
      return;
    }
    const segment = target?.closest?.<HTMLElement>("[data-congestion-segment]") ?? null;
    if (segment) {
      this.focusCongestionSegment(segment.dataset.routeId ?? "", segment.dataset.from ?? "", segment.dataset.to ?? "");
      return;
    }
    const label = target?.closest?.<HTMLElement>("[data-label-side]") ?? null;
    if (label) {
      const side = label.dataset.labelSide;
      this.setSelectedLabelSide(side === "auto" ? null : (side as DiagramLabelSide));
      return;
    }
    const action = target?.closest?.<HTMLElement>("[data-station-action]") ?? null;
    if (!action) return;
    switch (action.dataset.stationAction) {
      case "focus":
      case "info":
        if (action.dataset.stationId) this.showStationOnMap(action.dataset.stationId, action.dataset.stationAction === "info");
        break;
      case "reset":
        if (action.dataset.stationId) this.resetStation(action.dataset.stationId);
        break;
      case "reset-selected":
        if (this.selectedStationId) this.resetStation(this.selectedStationId);
        break;
      case "unpin-selected":
        if (this.selectedStationId) this.unpinStation(this.selectedStationId);
        break;
    }
  }

  private setViewMode(mode: DiagramViewMode) {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    if (mode === "service") this.lastTrainRefresh = Date.now();
    this.render();
    this.scrollSideToTop();
  }

  /** 모드·편집이 바뀌면 설정 열(세로 화면에서는 하단 시트)의 내용이 바뀌므로 처음부터 보이게 한다. */
  private scrollSideToTop() {
    const side = this.elements.modeLegend?.closest?.(".game-diagram__side");
    if (side) side.scrollTop = 0;
  }

  private setEditing(editing: boolean) {
    if (this.editing === editing) return;
    this.editing = editing;
    this.drag = null;
    this.stationTap = null;
    this.dragOverride = null;
    if (editing) {
      this.viewMode = "print";
      this.exportOpen = false;
      if (this.elements.exportElements?.sheet) this.elements.exportElements.sheet.hidden = true;
    } else {
      // 편집을 끝내면 그 편집 세션의 되돌리기 기록도 끝낸다(보기 화면에서 과거 편집을 되살리지 않는다).
      this.undoStack = [];
      this.redoStack = [];
    }
    this.elements.body.classList.remove("diagram-dragging");
    this.render();
    this.scrollSideToTop();
  }

  private captureEditSnapshot(): DiagramEditSnapshot {
    const state = this.callbacks.state.current;
    return {
      autoPositions: { ...state.autoPositions },
      manualPositions: { ...state.manualPositions },
      labelSides: { ...state.labelSides },
      networkSignature: state.networkSignature,
    };
  }

  private pushEditHistory() {
    this.undoStack.push(this.captureEditSnapshot());
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  private restoreEditSnapshot(snapshot: DiagramEditSnapshot) {
    this.callbacks.state.updateLayout(snapshot.autoPositions, snapshot.manualPositions, snapshot.networkSignature);
    this.callbacks.state.replaceLabelSides(snapshot.labelSides);
    this.render();
    this.callbacks.requestStateSave();
  }

  private undoEdit() {
    if (!this.editing) return;
    const snapshot = this.undoStack.pop();
    if (!snapshot) return;
    this.redoStack.push(this.captureEditSnapshot());
    this.restoreEditSnapshot(snapshot);
    this.callbacks.saveSlot("노선도 배치 되돌리기");
  }

  private redoEdit() {
    if (!this.editing) return;
    const snapshot = this.redoStack.pop();
    if (!snapshot) return;
    this.undoStack.push(this.captureEditSnapshot());
    this.restoreEditSnapshot(snapshot);
    this.callbacks.saveSlot("노선도 배치 다시 실행");
  }

  private setSelectedLabelSide(side: DiagramLabelSide | null) {
    if (!this.editing || !this.selectedStationId) return;
    const state = this.callbacks.state.current;
    if ((state.labelSides[this.selectedStationId] ?? null) === side) return;
    this.pushEditHistory();
    this.callbacks.state.setLabelSide(this.selectedStationId, side);
    this.render();
    this.callbacks.requestStateSave();
    this.callbacks.saveSlot("노선도 역 이름 위치 저장");
  }

  private resetStation(stationId: string) {
    const state = this.callbacks.state.current;
    if (!(stationId in state.manualPositions)) return;
    const cache = this.layoutCache;
    if (!cache) return;
    const manualPositions = { ...state.manualPositions };
    delete manualPositions[stationId];
    // 이 역만 남은 고정 위치를 기준으로 다시 놓고, 나머지 역은 지금 보이는 자리를 그대로 기준에 남긴다.
    const automatic = buildSchematicLayout(cache.stations, cache.lines, manualPositions, new Set(Object.keys(manualPositions))).positions.get(stationId);
    if (!automatic) {
      this.unpinStation(stationId);
      return;
    }
    const autoPositions = Object.fromEntries(
      Array.from(cache.layout.positions, ([id, point]) => [id, { x: point.x, y: point.y }]),
    );
    autoPositions[stationId] = { x: automatic.x, y: automatic.y };
    this.pushEditHistory();
    this.callbacks.state.updateLayout(autoPositions, manualPositions, cache.signature);
    this.render();
    this.callbacks.requestStateSave();
    this.callbacks.saveSlot("노선도 역 위치 초기화");
    this.callbacks.notify("선택한 역을 자동 위치로 되돌렸습니다.");
  }

  /** 고정만 풀고 마지막 자동 배치 기준은 남긴다(다른 역의 배치를 흔들지 않는다). */
  private unpinStation(stationId: string) {
    const state = this.callbacks.state.current;
    if (!(stationId in state.manualPositions)) return;
    this.pushEditHistory();
    const manualPositions = { ...state.manualPositions };
    delete manualPositions[stationId];
    this.callbacks.state.updateLayout(state.autoPositions, manualPositions, state.networkSignature);
    this.render();
    this.callbacks.requestStateSave();
    this.callbacks.saveSlot("노선도 역 고정 해제");
    this.callbacks.notify("선택한 역의 고정을 해제했습니다.");
  }

  private showStationOnMap(stationId: string, openInfo: boolean) {
    if (!stationId) return;
    this.close();
    this.callbacks.focusStation?.(stationId, openInfo);
  }

  private searchStation() {
    const query = this.elements.searchInput?.value.trim() ?? "";
    if (!query) return;
    const node = [...(this.currentGraph?.nodes.values() ?? [])].find((item) => item.station?.name.includes(query));
    if (!node) return;
    this.selectedStationId = node.id;
    this.focusStationPoint(node.id, 0.42);
    this.render();
  }

  /** 초점 보기가 전체 보기보다 넓어지면 전체 보기로 돌린다(작은 노선도에서 확대가 아니라 축소가 되지 않게). */
  private applyFocusedView(view: DiagramView) {
    if (view.width >= this.contentBox.width - 1e-6 || view.height >= this.contentBox.height - 1e-6) {
      this.fitView();
      return;
    }
    this.view = this.clampToContent(view);
    this.applyViewBox();
  }

  private focusStationPoint(stationId: string, zoomRatio: number) {
    const point = this.currentLayout?.positions.get(stationId);
    if (!point) return;
    const size = Math.max(this.minimumZoomWidth(), Math.min(this.contentBox.width, this.contentBox.height) * zoomRatio);
    this.applyFocusedView({
      x: point.x * schematicDiagramUnit - size / 2,
      y: point.y * schematicDiagramUnit - size / 2,
      width: size,
      height: size,
    });
  }

  private focusCongestionSegment(routeId: string, fromNodeId: string, toNodeId: string) {
    if (!routeId || !this.currentLayout) return;
    const from = this.currentLayout.positions.get(fromNodeId);
    const to = this.currentLayout.positions.get(toNodeId);
    if (!from || !to) return;
    const unit = schematicDiagramUnit;
    let width = Math.max(unit * 5, Math.abs(from.x - to.x) * unit + unit * 4);
    let height = Math.max(unit * 5, Math.abs(from.y - to.y) * unit + unit * 4);
    // 일반 확대와 같은 최소 폭을 지킨다(너무 가까이 들어가면 주변이 보이지 않는다).
    const scale = Math.max(1, this.minimumZoomWidth() / width);
    width *= scale;
    height *= scale;
    this.applyFocusedView({
      x: ((from.x + to.x) / 2) * unit - width / 2,
      y: ((from.y + to.y) / 2) * unit - height / 2,
      width,
      height,
    });
  }

  private zoomFromCenter(factor: number) {
    const view = this.view ?? this.contentBox;
    this.zoomAt({ x: view.x + view.width / 2, y: view.y + view.height / 2 }, factor);
  }

  private resetLayout() {
    if (this.editing) this.pushEditHistory();
    this.callbacks.state.resetLayout();
    this.view = null;
    this.callbacks.requestStateSave();
    this.render();
    this.callbacks.saveSlot("노선도 자동 배치");
    this.callbacks.notify("손으로 옮긴 역을 지우고 노선도를 다시 배치했습니다.");
  }

  /**
   * 캔버스 위 도구(오른쪽 아래 확대 버튼)가 전체 보기에서 역을 가리지 않게 내용 범위에 그만큼 여백을 더한다.
   * 비켜 갈 방향이 두 가지(오른쪽·아래)라 노선도가 가장 크게 보이는 쪽을 고른다. 검색칸은 머리 띠에 있어 캔버스를 가리지 않는다.
   * 축소 한계·이동 제한이 모두 내용 범위를 기준으로 하므로, 확대했을 때도 끝까지 옮기면 도구 밖으로 역을 꺼낼 수 있다.
   */
  private padForCanvasTools(box: DiagramView): DiagramView {
    const rect = this.elements.svg?.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) return box;
    // 확대 막대: 오른쪽 8 + 폭 약 40, 아래 8 + 높이 약 92(버튼 30 × 3)에 여유를 더한다.
    const zoomRight = { top: 0, right: 56, bottom: 0, left: 0 };
    const zoomBottom = { top: 0, right: 0, bottom: 110, left: 0 };
    let best: { scale: number; inset: typeof zoomRight } | null = null;
    for (const inset of [zoomRight, zoomBottom]) {
      const usableWidth = rect.width - inset.left - inset.right;
      const usableHeight = rect.height - inset.top - inset.bottom;
      if (usableWidth <= 0 || usableHeight <= 0) continue;
      const scale = Math.min(usableWidth / box.width, usableHeight / box.height);
      if (!best || scale > best.scale) best = { scale, inset };
    }
    if (!best) return box;
    const { scale, inset } = best;
    return {
      x: box.x - inset.left / scale,
      y: box.y - inset.top / scale,
      width: box.width + (inset.left + inset.right) / scale,
      height: box.height + (inset.top + inset.bottom) / scale,
    };
  }

  private applyViewBox() {
    const svg = this.elements.svg;
    if (!svg) return;
    const view = this.view ?? this.contentBox;
    svg.setAttribute("viewBox", `${roundSvg(view.x)} ${roundSvg(view.y)} ${roundSvg(view.width)} ${roundSvg(view.height)}`);
  }

  private renderBackground(waterway: DiagramWaterway | null, regions: DiagramAdministrativeRegions | null) {
    const layer = this.elements.backgroundLayer;
    if (!layer) return;
    const theme = this.theme();
    // 확대·이동해도 바탕이 끊기지 않게 내용 범위보다 넉넉하게 칠한다.
    const box = this.contentBox;
    const margin = Math.max(box.width, box.height) * 3;
    const x = box.x - margin;
    const y = box.y - margin;
    const width = box.width + margin * 2;
    const height = box.height + margin * 2;
    const grid = this.callbacks.state.current.background === "blueprint" ? this.gridSvg(theme, box) : "";
    layer.innerHTML = `<rect x="${roundSvg(x)}" y="${roundSvg(y)}" width="${roundSvg(width)}" height="${roundSvg(height)}" fill="${theme.background}"/>${grid}${this.waterSvg(waterway)}${this.regionsSvg(regions)}`;
  }

  /** 청사진 격자. 화면 배경과 내보내기가 같은 격자를 쓴다. */
  private gridSvg(theme: { grid?: string }, box: { x: number; y: number; width: number; height: number }) {
    const lines: string[] = [];
    const step = schematicDiagramUnit / 2;
    for (let gx = Math.floor(box.x / step) * step; gx <= box.x + box.width; gx += step) lines.push(`<path d="M ${gx} ${box.y} V ${box.y + box.height}" stroke="${theme.grid}" stroke-width="1"/>`);
    for (let gy = Math.floor(box.y / step) * step; gy <= box.y + box.height; gy += step) lines.push(`<path d="M ${box.x} ${gy} H ${box.x + box.width}" stroke="${theme.grid}" stroke-width="1"/>`);
    return lines.join("");
  }

  /** 수계는 격자 위, 노선 아래에 놓는다. 화면 배경과 내보내기가 같은 그림을 쓴다. */
  private waterSvg(waterway: DiagramWaterway | null) {
    if (!waterway) return "";
    const color = escapeHtml(waterway.color);
    return `<g class="diagram-water" pointer-events="none">${waterway.areas
      .map((area) => `<path data-water="${area.kind}" d="${area.path}" fill="${color}" fill-rule="evenodd" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>`)
      .join("")}${waterway.bands
      .map((band) => `<path data-water="river"${band.name ? ` data-name="${escapeHtml(band.name)}"` : ""} d="${band.path}" fill="none" stroke="${color}" stroke-width="${band.width}" stroke-linecap="round" stroke-linejoin="round"/>`)
      .join("")}</g>`;
  }

  /** 행정구역은 수계 위, 노선 아래에 둔다. 보유 지역만 옅게 채우고 나머지는 파선 경계로 남긴다. */
  private regionsSvg(regions: DiagramAdministrativeRegions | null) {
    if (!regions) return "";
    const theme = this.theme();
    const ink = escapeHtml(theme.text);
    const muted = escapeHtml(theme.muted);
    return `<g class="diagram-regions" pointer-events="none">${regions.boundaries
      .map((boundary) => `<path data-region="${escapeHtml(boundary.id)}" data-region-owned="${boundary.owned}" d="${boundary.path}" fill="${boundary.owned ? ink : "none"}" fill-opacity="${boundary.owned ? "0.045" : "0"}" stroke="${boundary.owned ? ink : muted}" stroke-opacity="${boundary.owned ? "0.3" : "0.22"}" stroke-width="${boundary.owned ? "2" : "1.4"}"${boundary.owned ? "" : ' stroke-dasharray="7 5"'} stroke-linejoin="round"/>`)
      .join("")}${regions.labels
      .map((label) => `<text x="${roundSvg(label.x)}" y="${roundSvg(label.y + 4)}" text-anchor="middle" font-size="12" font-weight="700" fill="${label.owned ? ink : muted}" opacity="${label.owned ? "0.58" : "0.42"}">${escapeHtml(label.name)}</text>`)
      .join("")}</g>`;
  }

  private schematicTheme() {
    const theme = this.theme();
    return { background: theme.background, surface: theme.surface, ink: theme.text, muted: theme.muted, halo: theme.background };
  }

  private theme() {
    if (this.callbacks.state.current.background === "theme") {
      // 앱 테마를 따르는 인쇄 노선도: 바탕·글자·역 기호를 지도 팔레트에서 가져온다 (DESIGN_SYSTEM §3).
      const palette = mapPalette();
      return { background: palette.surface, surface: palette.surface, text: palette.ink, muted: palette.inkFaint, grid: palette.inkFaint };
    }
    if (this.callbacks.state.current.background === "light") return { background: "#FFFFFF", surface: "#FFFFFF", text: "#15171A", muted: "#6B7076", grid: "rgba(21,23,26,.08)" };
    if (this.callbacks.state.current.background === "blueprint") return { background: "#0B2D48", surface: "#E6F4FF", text: "#EEF8FF", muted: "#9FC6DD", grid: "rgba(158,208,235,.12)" };
    return { background: "#121416", surface: "#121416", text: "#ECEAE3", muted: "#8C8981", grid: "rgba(255,255,255,.06)" };
  }

  /** 화면 좌표 → 노선도 좌표(확대·이동·화면 비율 맞춤을 모두 반영) */
  private clientPoint(clientX: number, clientY: number) {
    const svg = this.elements.svg;
    if (!svg) return { x: 0, y: 0 };
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  }

  /** 화면 1px이 노선도 좌표로 몇인지 */
  private pixelScale() {
    const svg = this.elements.svg;
    if (!svg) return 1;
    const rect = svg.getBoundingClientRect();
    const view = this.view ?? this.contentBox;
    return Math.max(view.width / Math.max(1, rect.width), view.height / Math.max(1, rect.height));
  }

  private minimumZoomWidth() {
    return Math.min(this.contentBox.width, schematicDiagramUnit * 6);
  }

  private zoomAt(center: SchematicPoint, factor: number, from = this.view ?? this.contentBox) {
    const minWidth = this.minimumZoomWidth();
    // 축소는 전체 보기까지만. 끝까지 줄이면 전체 보기로 돌아가 노선도가 화면 가운데에 꽉 찬다.
    const width = Math.min(this.contentBox.width, Math.max(minWidth, from.width * factor));
    if (width >= this.contentBox.width - 1e-6) {
      this.fitView();
      return;
    }
    const ratio = width / from.width;
    this.view = this.clampToContent({
      x: center.x - (center.x - from.x) * ratio,
      y: center.y - (center.y - from.y) * ratio,
      width,
      height: from.height * ratio,
    });
    this.applyViewBox();
  }

  /** 보이는 범위가 노선도 전체(내용 범위) 밖으로 나가지 않게 한다. 내용보다 넓은 쪽은 가운데에 둔다. */
  private clampToContent(view: DiagramView): DiagramView {
    const box = this.contentBox;
    const clampAxis = (start: number, size: number, min: number, extent: number) =>
      size >= extent ? min + (extent - size) / 2 : Math.min(min + extent - size, Math.max(min, start));
    return {
      ...view,
      x: clampAxis(view.x, view.width, box.x, box.width),
      y: clampAxis(view.y, view.height, box.y, box.height),
    };
  }

  private fitView() {
    this.view = null;
    this.applyViewBox();
  }

  private startPointer(event: PointerEvent) {
    const svg = this.elements.svg;
    if (!svg) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    svg.setPointerCapture(event.pointerId);
    if (this.pointers.size === 2) {
      // 두 손가락: 확대·축소(역 옮기기·이동은 멈춘다)
      this.drag = null;
      this.dragOverride = null;
      this.stationTap = null;
      this.pan = null;
      const [a, b] = [...this.pointers.values()];
      this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), view: { ...(this.view ?? this.contentBox) }, center: this.clientPoint((a.x + b.x) / 2, (a.y + b.y) / 2) };
      return;
    }
    const target = (event.target as Element).closest<SVGGElement>(".diagram-station[data-station-id]");
    const stationId = target?.dataset.stationId;
    event.preventDefault();
    if (stationId) {
      if (this.editing) {
        this.selectedStationId = stationId;
        this.drag = { stationId, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
        this.elements.body.classList.add("diagram-dragging");
        this.render();
      } else {
        // 보기 상태에서는 누르는 즉시 끌지 않는다. 손을 떼면 역 카드가 열리고, 끌면 지도처럼 이동한다.
        this.stationTap = { stationId, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
        this.pan = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, view: { ...(this.view ?? this.contentBox) } };
      }
      return;
    }
    if (this.selectedStationId) {
      this.selectedStationId = null;
      this.render();
    }
    this.pan = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, view: { ...(this.view ?? this.contentBox) } };
  }

  private movePointer(event: PointerEvent) {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pinch && this.pointers.size >= 2) {
      event.preventDefault();
      const [a, b] = [...this.pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      this.zoomAt(this.pinch.center, this.pinch.distance / Math.max(1, distance), this.pinch.view);
      return;
    }
    if (this.drag && this.drag.pointerId === event.pointerId) {
      // 손가락이 살짝 흔들린 것은 누르기(선택)로 본다. 8px를 넘게 움직인 뒤에만 끌기를 시작한다.
      if (!this.dragOverride && Math.hypot(event.clientX - this.drag.startX, event.clientY - this.drag.startY) <= 8) return;
      event.preventDefault();
      const point = this.clientPoint(event.clientX, event.clientY);
      // 칸 단위, 0.5칸에 맞춤
      this.dragOverride = { id: this.drag.stationId, point: { x: Math.round((point.x / schematicDiagramUnit) * 2) / 2, y: Math.round((point.y / schematicDiagramUnit) * 2) / 2 } };
      this.render();
      return;
    }
    // 확대했을 때만 끌어서 옮기고, 노선도 전체 범위 안에서만 움직인다(전체 보기에서는 움직이지 않는다).
    if (this.pan && this.pan.pointerId === event.pointerId && this.view) {
      event.preventDefault();
      const scale = this.pixelScale();
      this.view = this.clampToContent({
        ...this.pan.view,
        x: this.pan.view.x - (event.clientX - this.pan.startX) * scale,
        y: this.pan.view.y - (event.clientY - this.pan.startY) * scale,
      });
      this.applyViewBox();
    }
  }

  private finishPointer(event: PointerEvent) {
    this.pointers.delete(event.pointerId);
    if (this.pinch && this.pointers.size < 2) this.pinch = null;
    const wasPanning = this.pan?.pointerId === event.pointerId;
    if (wasPanning) this.pan = null;
    const tap = this.stationTap;
    this.stationTap = null;
    if ((!this.drag || this.drag.pointerId !== event.pointerId) && tap?.pointerId === event.pointerId) {
      const moved = Math.hypot(event.clientX - tap.startX, event.clientY - tap.startY) > 8;
      if (!moved) {
        this.selectedStationId = tap.stationId;
        this.render();
      }
      return;
    }
    if (!this.drag || this.drag.pointerId !== event.pointerId) return;
    const moved = this.dragOverride;
    this.drag = null;
    this.dragOverride = null;
    this.elements.body.classList.remove("diagram-dragging");
    if (!moved) return;
    // 지금 보이는 배치를 그대로 두고 옮긴 역만 놓은 자리로 바꾼다(이어진 구간은 8방향으로 꺾어 그린다).
    this.pushEditHistory();
    const cache = this.layoutCache;
    if (cache) {
      const snapshot = Object.fromEntries(Array.from(cache.layout.positions, ([id, point]) => [id, { x: point.x, y: point.y }]));
      this.callbacks.state.updateLayout(snapshot, { ...this.callbacks.state.current.manualPositions, [moved.id]: moved.point }, cache.signature);
    } else this.callbacks.state.setManualPosition(moved.id, moved.point);
    this.render();
    this.callbacks.requestStateSave();
    this.callbacks.saveSlot("노선도 배치 저장");
  }

  /**
   * 지금 노선망의 배치(같은 입력·같은 고정 위치면 다시 계산하지 않는다).
   * 역을 손으로 옮기면 그때 보이던 배치 전체를 autoPositions에 남겨 두고(노선망 서명과 함께), 노선망이 그대로인
   * 동안은 그 배치에 옮긴 역만 바꿔 그린다. 역 하나만 고정하고 처음부터 다시 배치하면 이웃 역이 따라와 노선
   * 전체가 밀려서, 옮긴 역이 제자리로 돌아간 것처럼 보이기 때문이다. 노선망이 바뀌면 남겨 둔 배치는 쓰지 않고
   * 손으로 옮긴 역만 고정해 새로 배치한다.
   */
  private ensureLayout(graph: DiagramGraph) {
    const { stations, lines } = buildSchematicInput(graph, this.callbacks.routeStatus);
    const signature = diagramNetworkSignature(stations, lines);
    const state = this.callbacks.state.current;
    const base = state.networkSignature === signature ? state.autoPositions : {};
    const pinned = { ...base, ...state.manualPositions };
    const key = JSON.stringify([signature, pinned]);
    if (this.layoutCache?.key !== key) {
      // 손으로 옮긴 역은 놓은 자리 그대로 둔다. 이전 배치에서 이어 온 자동 위치는 겹치면 비켜 간다.
      this.layoutCache = { key, signature, stations, lines, layout: buildSchematicLayout(stations, lines, pinned, new Set(Object.keys(state.manualPositions))) };
    }
    return this.layoutCache;
  }
}

/** 노선도 그래프를 배치 입력(역·노선 경로)으로 바꾼다. 분기는 갈라지는 곳에서 가장 가까운 같은 노선 역에 잇는다. */
function buildSchematicInput(graph: DiagramGraph, routeStatus: (routeId: string) => "operational" | "building") {
  const stations: SchematicStation[] = Array.from(graph.nodes.values())
    .filter((node) => !node.terminal && node.station)
    .map((node) => ({
      id: node.id,
      name: node.station!.name,
      geo: [node.geo.lat, node.geo.lng] as [number, number],
      transfer: node.sourceStationIds.length > 1 || node.routeIds.length > 1,
      express: node.express,
    }));
  const byRoute = new Map<string, DiagramPath[]>();
  for (const path of graph.paths) byRoute.set(path.route.id, [...(byRoute.get(path.route.id) ?? []), path]);
  const lines: SchematicLine[] = [];
  for (const [routeId, paths] of byRoute) {
    const route = paths[0].route;
    // 역과 역 사이 실제 선로 모양(노선도가 실제 선형을 따라 꺾이게 한다)
    const tracks: Record<string, Array<[number, number]>> = {};
    for (const path of paths) {
      for (let index = 1; index < path.stationIds.length; index += 1) {
        const piece = sliceDiagramTrack(path.track, path.stationProgress[index - 1], path.stationProgress[index]);
        if (piece.length >= 3) tracks[`${path.stationIds[index - 1]}>${path.stationIds[index]}`] = piece;
      }
      // 순환선은 마지막 역에서 선로 끝(= 처음 자리)을 지나 첫 역까지가 한 구간이다.
      if (path.loop && path.stationIds.length >= 3) {
        const last = path.stationIds.length - 1;
        const closing = [
          ...sliceDiagramTrack(path.track, path.stationProgress[last], 1),
          ...sliceDiagramTrack(path.track, 0, path.stationProgress[0]).slice(1),
        ];
        if (closing.length >= 3) tracks[`${path.stationIds[last]}>${path.stationIds[0]}`] = closing;
      }
    }
    const mainStationIds = paths.filter((path) => path.pathIndex === 0).flatMap((path) => path.stationIds);
    const sequences = paths.map((path) => {
      const ids = [...path.stationIds];
      if (path.pathIndex > 0 && mainStationIds.length > 0) {
        const junction = graph.nodes.get(path.nodeIds[0])?.geo;
        if (junction) {
          const nearest = mainStationIds
            .map((id) => ({ id, distance: graph.nodes.get(id)!.geo.distanceTo(junction) }))
            .sort((left, right) => left.distance - right.distance)[0];
          if (nearest && ids[0] !== nearest.id && !ids.includes(nearest.id)) ids.unshift(nearest.id);
        }
      }
      // 닫힌 경로(첫 역이 끝에 다시 온다)로 넘기면 배치·그리기가 순환선으로 다룬다(종착 표지 없음).
      if (path.loop && ids.length >= 3) ids.push(ids[0]);
      return ids;
    }).filter((ids) => ids.length >= 2);
    if (sequences.length === 0) continue;
    lines.push({
      id: routeId,
      name: route.name,
      color: route.color,
      label: lineMarkLabel(route.name),
      status: routeStatus(routeId),
      paths: sequences,
      tracks,
    });
  }
  return { stations, lines };
}

/** 노선망(배치 입력)이 같은지 알아보는 짧은 서명 */
function diagramNetworkSignature(stations: SchematicStation[], lines: SchematicLine[]) {
  const text = JSON.stringify([stations, lines]);
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${text.length}:${(first >>> 0).toString(36)}:${(second >>> 0).toString(36)}`;
}

/** 선로 좌표에서 위치 from~to(0~1) 사이의 조각을 [위도, 경도]로 잘라 낸다. */
function sliceDiagramTrack(track: LatLng[], from: number, to: number): Array<[number, number]> {
  const lengths: number[] = [0];
  for (let index = 1; index < track.length; index += 1) lengths.push(lengths[index - 1] + track[index - 1].distanceTo(track[index]));
  const total = lengths[lengths.length - 1];
  if (total <= 0) return [];
  const pointAt = (distance: number): [number, number] => {
    for (let index = 1; index < track.length; index += 1) {
      if (lengths[index] >= distance || index === track.length - 1) {
        const span = lengths[index] - lengths[index - 1];
        const t = span > 0 ? Math.min(1, Math.max(0, (distance - lengths[index - 1]) / span)) : 0;
        return [track[index - 1].lat + (track[index].lat - track[index - 1].lat) * t, track[index - 1].lng + (track[index].lng - track[index - 1].lng) * t];
      }
    }
    return [track[0].lat, track[0].lng];
  };
  const start = from * total;
  const end = to * total;
  const points: Array<[number, number]> = [pointAt(start)];
  for (let index = 1; index < track.length - 1; index += 1) {
    if (lengths[index] > start && lengths[index] < end) points.push([track[index].lat, track[index].lng]);
  }
  points.push(pointAt(end));
  return points.map(([lat, lng]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
}

function formatHeadway(minutes: number) {
  const rounded = Math.round(minutes * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}분`;
}

function ratioLabel(ratio: DiagramExportRatio) {
  if (ratio === "wide") return "가로 16:9";
  if (ratio === "square") return "정사각";
  if (ratio === "a3") return "A3 인쇄";
  return "화면 그대로";
}

function escapeXmlText(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
}

function setText(element: HTMLElement | null, value: string) {
  if (element) element.textContent = value;
}

function roundSvg(value: number) {
  return Math.round(value * 10) / 10;
}
