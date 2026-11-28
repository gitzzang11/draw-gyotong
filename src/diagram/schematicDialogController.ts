/**
 * 자동 노선도 전체 화면(대화상자).
 *
 * 노선망 상태는 게임(main)이 소유하고, 이 컨트롤러는 노선도 화면 하나의 표면을 맡는다:
 * 배치·SVG 렌더링, 역을 손으로 옮겨 고정하기(핀), 확대·이동, 배경·범례·철도망 정보 설정,
 * SVG 내려받기와 공유 JSON 내보내기·가져오기 버튼. 환경 설정과 손으로 옮긴 위치는 주입받은
 * MetroDiagramStateOwner가 그대로 보관한다(세이브 포함). 저장·토스트·공유 데이터 생성처럼
 * 게임 상태가 필요한 일은 콜백으로 넘긴다.
 */
import type { LatLng } from "leaflet";
import { schematicDiagramUnit } from "../diagramCanvasUnit.ts";
import { mapPalette } from "../map/mapPalette.ts";
import type { RouteLine } from "../domain/networkTypes.ts";
import type { DiagramShareRoute, MetroDiagramShareData } from "../shareBundle.ts";
import { downloadTextFile, safeFilename } from "../ui/fileDownload.ts";
import { escapeHtml, lineMarkHtml, lineMarkLabel, prefersDarkText } from "../ui/inspectorMarkup.ts";
import { formatDate } from "../ui/displayFormatters.ts";
import { MetroDiagramStateOwner } from "../ui/metroDiagramStateOwner.ts";
import { buildSchematicLayout, type SchematicLayout, type SchematicLine, type SchematicPoint, type SchematicStation } from "./schematicLayout.ts";
import { renderSchematic } from "./schematicRender.ts";
import { buildSchematicWaterway, type DiagramWaterway } from "./schematicWaterway.ts";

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
  saveSvgButton: HTMLButtonElement | null;
  fitButton: HTMLButtonElement | null;
  exportShareButton: HTMLButtonElement | null;
  importShareButton: HTMLButtonElement | null;
  importShareInput: HTMLInputElement | null;
  companyName: HTMLElement | null;
  svg: SVGSVGElement | null;
  backgroundLayer: SVGGElement | null;
  routeLayer: SVGGElement | null;
  stationLayer: SVGGElement | null;
  labelLayer: SVGGElement | null;
  companyLayer: SVGGElement | null;
  emptyState: HTMLElement | null;
  status: HTMLElement | null;
  routeLegend: HTMLElement | null;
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
  /** 화면을 연 직후(시계 동기화 등) */
  onOpen: () => void;
  /** 배치를 바꾼 뒤 상태 저장 예약 */
  requestStateSave: () => void;
  /** 배치를 바꾼 뒤 세이브 슬롯 저장(라벨은 저장 알림에 쓴다) */
  saveSlot: (label: string) => void;
  notify: (message: string) => void;
  exportShare: () => void;
  importShare: () => void;
  createShareId: () => string;
};

type DiagramView = { x: number; y: number; width: number; height: number };

type LayoutCache = {
  key: string;
  signature: string;
  stations: SchematicStation[];
  lines: SchematicLine[];
  layout: SchematicLayout;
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
  private drag: { stationId: string; pointerId: number } | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pan: { pointerId: number; startX: number; startY: number; view: DiagramView } | null = null;
  private pinch: { distance: number; view: DiagramView; center: SchematicPoint } | null = null;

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
    this.callbacks.onOpen();
    this.renderControls();
    this.render();
  }

  close() {
    if (this.elements.screen) this.elements.screen.hidden = true;
    this.elements.body.classList.remove("diagram-open");
    this.drag = null;
  }

  /** 노선도가 열려 있을 때만 다시 그린다(노선망 변경 뒤). */
  refreshIfOpen() {
    if (this.isOpen) this.render();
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
  }

  renderRouteLegend() {
    if (!this.elements.routeLegend) return;
    const selectedRouteId = this.callbacks.state.current.selectedRouteId;
    const visibleRoutes = this.callbacks.listRoutes()
      .filter((route) => route.coordinates.length >= 2)
      .filter((route) => selectedRouteId === "all" || route.id === selectedRouteId);
    this.elements.routeLegend.innerHTML = visibleRoutes
      .map((route) => `<div class="dg-row"><span class="dg-row__label game-inspector__route">${lineMarkHtml(route, "sm")}${escapeHtml(route.name)}</span></div>`)
      .join("");
  }

  render() {
    const { svg, backgroundLayer, routeLayer, stationLayer, labelLayer, companyLayer, emptyState } = this.elements;
    if (!svg || !backgroundLayer || !routeLayer || !stationLayer || !labelLayer || !companyLayer) return;
    const graph = this.callbacks.buildGraph();
    const { stations, lines, layout } = this.ensureLayout(graph);
    const hasRoutes = lines.length > 0;
    if (emptyState) emptyState.hidden = hasRoutes;
    svg.toggleAttribute("hidden", !hasRoutes);
    const state = this.callbacks.state.current;
    if (this.elements.screen) this.elements.screen.dataset.background = state.background;
    this.renderRouteLegend();
    if (!hasRoutes) {
      routeLayer.innerHTML = "";
      stationLayer.innerHTML = "";
      labelLayer.innerHTML = "";
      companyLayer.innerHTML = "";
      backgroundLayer.innerHTML = "";
      setText(this.elements.status, "실제 노선 대기");
      return;
    }
    const theme = this.theme();
    const result = renderSchematic(layout, stations, lines, { background: theme.background, surface: theme.surface, ink: theme.text, muted: theme.muted, halo: theme.background }, {
      unit: schematicDiagramUnit,
      showNames: state.showStationNames,
      override: this.dragOverride,
    });
    routeLayer.innerHTML = result.routes;
    stationLayer.innerHTML = result.stations;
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
    this.contentBox = { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
    // 도시 지도의 물(하천·호수·바다)을 배경에 놓는다. 배경 층에만 들어가 내용 범위·맞춤·저장에는 관여하지 않는다.
    // 화면 비율이 노선도와 다르면 내용 범위 바깥도 보이므로, 내용 범위에서 그 크기만큼 넉넉히 보이는 물을 그린다.
    const reach = Math.max(this.contentBox.width, this.contentBox.height);
    const waterway = buildSchematicWaterway({
      cityId: this.callbacks.networkInfo().cityId,
      layout,
      stations,
      unit: schematicDiagramUnit,
      background: state.background,
      clip: { x: this.contentBox.x - reach, y: this.contentBox.y - reach, width: this.contentBox.width + reach * 2, height: this.contentBox.height + reach * 2 },
    });
    this.renderBackground(waterway);
    this.applyViewBox();
    const transferCount = stations.filter((station) => station.transfer).length;
    setText(this.elements.status, `${lines.length}개 노선 · ${stations.length}개 역 · 환승 ${transferCount}개 · 손으로 옮긴 역 ${Object.keys(state.manualPositions).length}개`);
  }

  /** 노선도 전체를 SVG 파일로 내려받는다(확대·이동과 상관없이 전체). */
  saveSvg() {
    const svg = this.elements.svg;
    if (!svg || svg.hasAttribute("hidden")) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const box = this.contentBox;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("viewBox", `${roundSvg(box.x)} ${roundSvg(box.y)} ${roundSvg(box.width)} ${roundSvg(box.height)}`);
    clone.setAttribute("width", String(Math.round(box.width)));
    clone.setAttribute("height", String(Math.round(box.height)));
    clone.setAttribute("font-family", "Pretendard, 'Noto Sans KR', sans-serif");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
    downloadTextFile(`${safeFilename(this.callbacks.networkInfo().title)}-노선도.svg`, xml, "image/svg+xml");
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
    elements.saveSvgButton?.addEventListener("click", () => this.saveSvg());
    elements.exportShareButton?.addEventListener("click", () => this.callbacks.exportShare());
    elements.importShareButton?.addEventListener("click", () => elements.importShareInput?.click());
    elements.importShareInput?.addEventListener("change", () => this.callbacks.importShare());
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

  private resetLayout() {
    this.callbacks.state.resetLayout();
    this.view = null;
    this.callbacks.requestStateSave();
    this.render();
    this.callbacks.saveSlot("노선도 자동 배치");
    this.callbacks.notify("손으로 옮긴 역을 지우고 노선도를 다시 배치했습니다.");
  }

  private applyViewBox() {
    const svg = this.elements.svg;
    if (!svg) return;
    const view = this.view ?? this.contentBox;
    svg.setAttribute("viewBox", `${roundSvg(view.x)} ${roundSvg(view.y)} ${roundSvg(view.width)} ${roundSvg(view.height)}`);
  }

  private renderBackground(waterway: DiagramWaterway | null) {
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
    const gridLines: string[] = [];
    if (this.callbacks.state.current.background === "blueprint") {
      const step = schematicDiagramUnit / 2;
      for (let gx = Math.floor(box.x / step) * step; gx <= box.x + box.width; gx += step) gridLines.push(`<path d="M ${gx} ${box.y} V ${box.y + box.height}" stroke="${theme.grid}" stroke-width="1"/>`);
      for (let gy = Math.floor(box.y / step) * step; gy <= box.y + box.height; gy += step) gridLines.push(`<path d="M ${box.x} ${gy} H ${box.x + box.width}" stroke="${theme.grid}" stroke-width="1"/>`);
    }
    // 수계는 격자 위, 노선(별도 층) 아래에 놓는다. 바다·호수 면 위에 하천 띠를 얹고, 한 가지 낮은 대비 색만 써서
    // 조용한 지리 문맥이 된다. 면 가장자리도 같은 색으로 둥글게 감싸 8방향 모서리를 부드럽게 한다.
    const color = waterway ? escapeHtml(waterway.color) : "";
    const water = waterway
      ? `<g class="diagram-water" pointer-events="none">${waterway.areas
        .map((area) => `<path data-water="${area.kind}" d="${area.path}" fill="${color}" fill-rule="evenodd" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>`)
        .join("")}${waterway.bands
        .map((band) => `<path data-water="river"${band.name ? ` data-name="${escapeHtml(band.name)}"` : ""} d="${band.path}" fill="none" stroke="${color}" stroke-width="${band.width}" stroke-linecap="round" stroke-linejoin="round"/>`)
        .join("")}</g>`
      : "";
    layer.innerHTML = `<rect x="${roundSvg(x)}" y="${roundSvg(y)}" width="${roundSvg(width)}" height="${roundSvg(height)}" fill="${theme.background}"/>${gridLines.join("")}${water}`;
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

  private zoomAt(center: SchematicPoint, factor: number, from = this.view ?? this.contentBox) {
    const minWidth = Math.min(this.contentBox.width, schematicDiagramUnit * 6);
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
      this.pan = null;
      const [a, b] = [...this.pointers.values()];
      this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), view: { ...(this.view ?? this.contentBox) }, center: this.clientPoint((a.x + b.x) / 2, (a.y + b.y) / 2) };
      return;
    }
    const target = (event.target as Element).closest<SVGGElement>(".diagram-station[data-station-id]");
    const stationId = target?.dataset.stationId;
    event.preventDefault();
    if (stationId) {
      this.drag = { stationId, pointerId: event.pointerId };
      this.elements.body.classList.add("diagram-dragging");
      return;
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
    if (this.pan?.pointerId === event.pointerId) this.pan = null;
    if (!this.drag || this.drag.pointerId !== event.pointerId) return;
    const moved = this.dragOverride;
    this.drag = null;
    this.dragOverride = null;
    this.elements.body.classList.remove("diagram-dragging");
    if (!moved) return;
    // 지금 보이는 배치를 그대로 두고 옮긴 역만 놓은 자리로 바꾼다(이어진 구간은 8방향으로 꺾어 그린다).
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
      this.layoutCache = { key, signature, stations, lines, layout: buildSchematicLayout(stations, lines, pinned) };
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

function setText(element: HTMLElement | null, value: string) {
  if (element) element.textContent = value;
}

function roundSvg(value: number) {
  return Math.round(value * 10) / 10;
}
