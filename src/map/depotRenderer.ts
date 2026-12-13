import L from "leaflet";
import {
  DEPOT_SHED_LABEL_MIN_PX,
  chooseDepotLabelPlacement,
  chooseDepotLod,
  depotVisualState,
  estimateTagWidthPx,
  layoutDepot,
  metersPerPixel,
  polygonCenter,
  type DepotLabelPlacement,
  type DepotLabelSize,
  type DepotLayout,
  type DepotLod,
  type LatLng,
} from "./depotGeometry";
import { getLodMode } from "./lod";
import { EntityRenderer } from "./entityRenderer";
import { mapPalette } from "./mapPalette";

export interface DepotRenderEntity {
  id: string;
  name: string;
  polygon: Array<[number, number]>;
  selected: boolean;
  operational: boolean;
  connected: boolean;
  capacity: number;
  /** 연결 노선에 배정된 편성 수(수용량 이하로 맞춘 값). */
  assigned: number;
  /** 연결 노선의 선 색(없으면 null). */
  routeColor: string | null;
  /** 연결 노선에서 기지에 가장 가까운 점(목 선로가 이어질 자리). */
  routePoint: LatLng | null;
  /** 연결 노선 전체의 꺾은선(꼬리표가 피할 선). 참조만 들고 있으며 지문에는 넣지 않는다. */
  routePaths: ReadonlyArray<readonly LatLng[]>;
  /** 연결 노선에 선 역의 위치(꼬리표가 피할 점). 지문에는 넣지 않는다. */
  stationPoints: readonly LatLng[];
  /** 위 두 기하가 바뀌면 달라지는 값(지문용). */
  geometryKey: string;
  /** 공사 진행률 0~1. 공사 중이 아니면 null. */
  progress: number | null;
}

interface DepotView {
  polygon: L.Polygon;
  parts: L.LayerGroup;
  entity: DepotRenderEntity;
  layout: DepotLayout | null;
  mode: string;
  label: { placement: DepotLabelPlacement; size: DepotLabelSize } | null;
  bounds: GeoBox;
  /** 이 줌에서 이미 계산한 꼬리표 자리. 기지·노선이 바뀌면 지운다. */
  placed: { zoom: number; placement: DepotLabelPlacement } | null;
  labelSizeKey: string;
}

/** 그 줌 단계 판정에 필요한 지도 기능만. */
export interface DepotZoomSource {
  getZoom(): number;
  on(type: "zoomend" | "moveend", listener: () => void): unknown;
  /** 있으면 화면 근처 기지만 꼬리표 자리를 계산한다. */
  getBounds?(): { getSouth(): number; getNorth(): number; getWest(): number; getEast(): number };
}

const GARAGE_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square"><path d="M3 9 L10 4 L17 9 V17 H3 Z"/><path d="M6.5 17 V11 H13.5 V17"/><path d="M8.5 11 V17 M11.5 11 V17"/></svg>';

const YARD_MAX_TRACKS = 3;

interface GeoBox {
  south: number;
  north: number;
  west: number;
  east: number;
}

function geoBox(polygon: readonly LatLng[]): GeoBox {
  const lats = polygon.map((p) => p[0]);
  const lngs = polygon.map((p) => p[1]);
  return { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) };
}
const TAG_GAP_PX = 3;
const GLYPH_PX = 16;

interface TagSpec {
  text: string;
  modifier: string;
  lead: string;
  leadPx: number;
  compact: boolean;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function tagHtml(text: string, modifier = "", lead = "") {
  return `<span class="depot-tag ${modifier}">${lead}<span class="depot-tag__text">${escapeHtml(text)}</span></span>`;
}

const HAZARD_LEAD = '<span class="depot-hazard" aria-hidden="true"></span>';

function tagSpecHtml(tag: TagSpec) {
  return tagHtml(tag.text, tag.modifier, tag.lead);
}

function constructionText(entity: DepotRenderEntity) {
  return `공사 중${entity.progress === null ? "" : ` · ${Math.round(entity.progress * 100)}%`}`;
}

/** 차고 기호 아래 상태 표식: 색만으로 구분하지 않도록 모두 글자를 함께 쓴다. */
function stateTagSpecs(entity: DepotRenderEntity): TagSpec[] {
  const state = depotVisualState(entity);
  const tags: TagSpec[] = [];
  if (state.unconnected) tags.push({ text: "미연결", modifier: "depot-tag--muted depot-tag--compact", lead: "", leadPx: 0, compact: true });
  if (state.underConstruction) tags.push({ text: constructionText(entity), modifier: "depot-tag--hazard depot-tag--compact", lead: HAZARD_LEAD, leadPx: 12, compact: true });
  if (state.full) tags.push({ text: "가득", modifier: "depot-tag--full depot-tag--compact", lead: "", leadPx: 0, compact: true });
  return tags;
}

const PLATE_H = 26;
const PLATE_COMPACT_H = 20;

/**
 * 이름판: 위 띠(연결 노선 색, 미연결은 흐린 먹, 공사 중은 빗금) + 차고 아이콘 + 이름 | 대기/수용.
 * 수 칸은 공사 중이면 진행률, 미연결이면 「미연결」로 바뀐다. 둘 다면 미연결은 판 아래 태그로 남긴다.
 */
function plateSpec(entity: DepotRenderEntity, compact: boolean) {
  const state = depotVisualState(entity);
  const count = state.underConstruction ? constructionText(entity) : state.unconnected ? "미연결" : `${state.full ? "가득 " : ""}${entity.assigned}/${entity.capacity}`;
  const tone = state.underConstruction ? "building" : state.unconnected ? "muted" : state.full ? "full" : "";
  const classes = ["depot-plate"];
  if (compact) classes.push("depot-plate--compact");
  if (state.selected) classes.push("depot-plate--selected");
  if (state.underConstruction) classes.push("depot-plate--building");
  else if (state.unconnected || !entity.routeColor) classes.push("depot-plate--muted");
  const band = !state.underConstruction && !state.unconnected && entity.routeColor ? ` style="--depot-band: ${escapeHtml(entity.routeColor)}"` : "";
  const name = compact ? "" : `<span class="depot-plate__name">${escapeHtml(entity.name)}</span>`;
  const html = `<span class="${classes.join(" ")}"${band}>${GARAGE_ICON}${name}<span class="depot-plate__count${tone ? ` depot-plate__count--${tone}` : ""}">${escapeHtml(count)}</span></span>`;
  // 선택 테두리는 1px 더 굵어 너비만 +2(높이는 CSS에서 고정), yard의 가득 칸은 왼쪽 여백 4px이 더 붙는다(hud.css .depot-plate).
  const selectedPx = state.selected ? 2 : 0;
  const size = compact
    ? { w: estimateTagWidthPx(count, { compact: true, leadPx: 14 }) + (tone === "full" ? 4 : 0) + selectedPx, h: PLATE_COMPACT_H }
    : { w: estimateTagWidthPx(entity.name, { compact: false, leadPx: 20 }) + estimateTagWidthPx(count, { compact: false, leadPx: 0 }) - 4 + selectedPx, h: PLATE_H };
  const states = state.underConstruction && state.unconnected ? stateTagSpecs({ ...entity, operational: true, assigned: 0 }) : [];
  return { html, size, states };
}

/** 두 위경도 점 사이 거리(m). 기지 하나 크기에서는 평면 근사로 충분하다. */
function distanceM(a: LatLng, b: LatLng) {
  const dy = (b[0] - a[0]) * 110574;
  const dx = (b[1] - a[1]) * 111320 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

function lerp(a: LatLng, b: LatLng, t: number): LatLng {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function statesBlockHtml(tags: readonly TagSpec[]) {
  return tags.length > 0 ? `<div class="depot-map-label__states">${tags.map(tagSpecHtml).join("")}</div>` : "";
}

/** 꼬리표 전체의 화면 크기 추정: 주 줄 아래에 상태 태그들이 한 줄로 이어진다. */
function labelSize(main: { w: number; h: number }, states: readonly TagSpec[]): DepotLabelSize {
  if (states.length === 0) return main;
  const widths = states.map((tag) => estimateTagWidthPx(tag.text, { compact: tag.compact, leadPx: tag.leadPx }));
  const statesW = widths.reduce((sum, w) => sum + w, 0) + TAG_GAP_PX * (states.length - 1);
  const statesH = Math.max(...states.map((tag) => (tag.compact ? 16 : 22)));
  return { w: Math.max(main.w, statesW), h: main.h + TAG_GAP_PX + statesH };
}
function labelIcon(modifier: string, html: string, plate = false) {
  return L.divIcon({ className: "depot-map-marker", html: `<div class="depot-map-label depot-map-label--${modifier}${plate ? " depot-map-label--plate" : ""}">${html}</div>`, iconSize: [0, 0] });
}

export class DepotRenderer {
  private readonly depots: EntityRenderer<DepotRenderEntity, DepotView>;
  private readonly views = new Map<string, DepotView>();

  constructor(
    private readonly layer: L.LayerGroup,
    private readonly zoomSource?: DepotZoomSource,
    private readonly pane = "facilityInteractionPane",
  ) {
    this.depots = new EntityRenderer({
      create: (entity) => {
        const polygon = L.polygon(entity.polygon, { interactive: false, pane: this.pane }).addTo(this.layer);
        const parts = L.layerGroup().addTo(this.layer);
        const view: DepotView = { polygon, parts, entity, layout: null, mode: "", label: null, bounds: geoBox(entity.polygon), placed: null, labelSizeKey: "" };
        this.views.set(entity.id, view);
        this.refresh(view, entity, true);
        return view;
      },
      update: (view, entity, previous) => {
        if (JSON.stringify(entity.polygon) !== JSON.stringify(previous.polygon)) {
          view.polygon.setLatLngs(entity.polygon);
          view.bounds = geoBox(entity.polygon);
        }
        this.refresh(view, entity, true);
      },
      remove: (view, entity) => {
        this.views.delete(entity.id);
        this.layer.removeLayer(view.parts);
        this.layer.removeLayer(view.polygon);
      },
      fingerprint: ({ routePaths: _paths, stationPoints: _stations, ...rest }) => JSON.stringify(rest),
    });
    zoomSource?.on("zoomend", () => this.refreshLod());
    zoomSource?.on("moveend", () => this.refreshLod());
  }

  reconcileEntities(entities: readonly DepotRenderEntity[]) {
    this.depots.reconcileEntities(entities);
  }

  /** 테마가 바뀌면 토큰 색을 다시 읽어 모든 기지를 다시 그린다. */
  restyle() {
    for (const view of this.views.values()) this.refresh(view, view.entity, false);
  }

  clear() {
    this.depots.clear();
  }

  get renderedIds() {
    return this.depots.renderedIds;
  }

  get size() {
    return this.depots.size;
  }

  /** 지도에 그려진 꼬리표(기호)의 앵커·방향·크기. 그리지 않는 단계면 null. 탭 대상 판정에 쓴다. */
  labelTarget(id: string) {
    return this.views.get(id)?.label ?? null;
  }

  private refresh(view: DepotView, entity: DepotRenderEntity, relayout: boolean) {
    view.entity = entity;
    view.placed = null;
    if (relayout) {
      view.layout = layoutDepot({ polygon: entity.polygon, capacity: entity.capacity, assigned: entity.assigned, routePoint: entity.routePoint });
    }
    this.draw(view);
  }

  /** 줌이 바뀌면 단계나 꼬리표 자리가 달라진 기지만 다시 그린다. */
  private refreshLod() {
    for (const view of this.views.values()) {
      if (this.plan(view).key !== view.mode) this.draw(view);
    }
  }

  private displayMode(layout: DepotLayout | null, zoom: number) {
    if (!this.zoomSource) {
      return layout?.usable ? { lod: "detail" as DepotLod, shedLabel: true, key: "detail+label" } : { lod: "yard" as DepotLod, shedLabel: false, key: "yard" };
    }
    if (!layout) return getLodMode(zoom) === "overview" ? { lod: "none" as DepotLod, shedLabel: false, key: "none" } : { lod: "glyph" as DepotLod, shedLabel: false, key: "glyph" };
    const mpp = metersPerPixel(zoom, layout.center[0]);
    const lod = chooseDepotLod(layout, mpp, zoom);
    const shedLabel = lod === "detail" && layout.shedLengthM / mpp >= DEPOT_SHED_LABEL_MIN_PX;
    return { lod, shedLabel, key: shedLabel ? "detail+label" : lod };
  }

  /** 단계, 꼬리표 내용(태그)과 자리. 자리는 줌에 따라 달라지므로 열쇠에 넣어 바뀐 기지만 다시 그린다. */
  private plan(view: DepotView) {
    const { entity, layout } = view;
    const zoom = this.zoomSource?.getZoom() ?? 16;
    const mode = this.displayMode(layout, zoom);
    if (mode.lod === "none") return { mode, zoom, key: mode.key, mainHtml: "", states: [] as TagSpec[], placement: null, size: null };
    const state = depotVisualState(entity);
    let mainHtml: string;
    let mainSize: { w: number; h: number };
    let states: TagSpec[];
    if (mode.lod === "glyph") {
      mainHtml = `<span class="depot-glyph${state.selected ? " depot-glyph--selected" : ""}${state.unconnected ? " depot-glyph--muted" : ""}${state.underConstruction ? " depot-glyph--building" : ""}">${GARAGE_ICON}</span>`;
      mainSize = { w: GLYPH_PX, h: GLYPH_PX };
      states = stateTagSpecs(entity);
    } else {
      const plate = plateSpec(entity, mode.lod === "yard");
      mainHtml = plate.html;
      mainSize = plate.size;
      states = plate.states;
    }
    const size = labelSize(mainSize, states);
    const placement = this.placement(view, size, zoom);
    // 확대 단계의 열차 캡슐 굵기는 화면 px로 정해지므로 화면 근처 기지는 줌이 바뀌면 다시 그린다.
    const zoomKey = mode.lod === "detail" && this.isNear(view) ? `|z${zoom}` : "";
    return { mode, zoom, key: `${mode.key}${zoomKey}|${placement.point[0]},${placement.point[1]}|${placement.side}`, mainHtml, states, placement, size };
  }

  /** 화면과 그 반 화면 둘레 안에 든 기지인가. 지도 범위를 모르면 모두 가깝다고 본다. */
  private isNear(view: DepotView) {
    const viewport = this.zoomSource?.getBounds?.();
    if (!viewport) return true;
    const padLat = (viewport.getNorth() - viewport.getSouth()) / 2;
    const padLng = (viewport.getEast() - viewport.getWest()) / 2;
    return view.bounds.north >= viewport.getSouth() - padLat && view.bounds.south <= viewport.getNorth() + padLat
      && view.bounds.east >= viewport.getWest() - padLng && view.bounds.west <= viewport.getEast() + padLng;
  }

  /** 화면(과 그 반 화면 둘레)에 든 기지만 노선을 피한 자리를 계산하고, 줌마다 한 번만 계산한다. 밖의 기지는 가장 북쪽 꼭짓점 위. */
  private placement(view: DepotView, size: DepotLabelSize, zoom: number): DepotLabelPlacement {
    const { entity } = view;
    if (entity.polygon.length < 3) return { point: polygonCenter(entity.polygon), side: "above" };
    if (!this.isNear(view)) return chooseDepotLabelPlacement({ polygon: entity.polygon, routePaths: [], stationPoints: [], size, metersPerPx: 1 });
    if (view.placed?.zoom === zoom && view.labelSizeKey === `${size.w}x${size.h}`) return view.placed.placement;
    const placement = chooseDepotLabelPlacement({
      polygon: entity.polygon,
      routePaths: entity.routePaths,
      stationPoints: entity.stationPoints,
      size,
      metersPerPx: metersPerPixel(zoom, polygonCenter(entity.polygon)[0]),
    });
    view.placed = { zoom, placement };
    view.labelSizeKey = `${size.w}x${size.h}`;
    return placement;
  }

  private draw(view: DepotView) {
    const { entity, layout, parts, polygon } = view;
    const palette = mapPalette();
    const state = depotVisualState(entity);
    const plan = this.plan(view);
    const { mode } = plan;
    view.mode = plan.key;

    // 기지 면: 연결 노선 색을 옅게 깐 부지 + 노선 색 테두리. 선택은 굵은 먹, 미연결은 흐린 점선, 공사 중은 주의색 점선.
    // 기호 단계 이하에서는 면을 그리지 않는다.
    const lineColor = !state.unconnected && !state.underConstruction ? entity.routeColor : null;
    const baseColor = state.underConstruction ? palette.cautionText : state.unconnected ? palette.inkFaint : lineColor ?? palette.ink;
    const showShape = mode.lod === "yard" || mode.lod === "detail";
    polygon.setStyle({
      stroke: showShape,
      fill: showShape,
      color: state.selected ? palette.ink : baseColor,
      fillColor: lineColor ?? palette.ground,
      fillOpacity: lineColor ? 0.16 : 0.6,
      weight: state.selected ? 4 : 2,
      dashArray: state.unconnected || state.underConstruction ? "6 5" : undefined,
      className: "depot-map-shape",
    });

    parts.clearLayers();
    view.label = null;
    if (!plan.placement || !plan.size) return;
    const marker = (position: LatLng, modifier: string, html: string, plate = false) =>
      L.marker(position, { icon: labelIcon(modifier, html, plate), interactive: false, keyboard: false, pane: this.pane }).addTo(parts);

    if (layout && mode.lod === "detail") this.drawDetail(view, layout, mode.shedLabel, palette, metersPerPixel(plan.zoom, layout.center[0]), marker);
    if (layout && mode.lod === "yard") this.drawYardTracks(view, layout, palette);
    marker(plan.placement.point, plan.placement.side, `${plan.mainHtml}${statesBlockHtml(plan.states)}`, mode.lod !== "glyph");
    view.label = { placement: plan.placement, size: plan.size };
  }

  /** 칸 없이 유치선 몇 줄·목 선로·검수고 지붕과, 보이는 줄에 대기 중인 열차 막대만 그린 단순 배선. */
  private drawYardTracks(view: DepotView, layout: DepotLayout, palette: ReturnType<typeof mapPalette>) {
    const { entity, parts } = view;
    const muted = !entity.connected || !entity.operational;
    const common = { interactive: false, pane: this.pane } as const;
    const style = { ...common, color: palette.inkMuted, opacity: muted ? 0.45 : 1 };
    const step = Math.max(1, (layout.tracks.length - 1) / (YARD_MAX_TRACKS - 1));
    const rows = layout.tracks.length <= YARD_MAX_TRACKS
      ? layout.tracks.map((_, i) => i)
      : Array.from({ length: YARD_MAX_TRACKS }, (_, i) => Math.round(i * step));
    for (const row of rows) L.polyline(layout.tracks[row], { ...style, weight: 1.5 }).addTo(parts);
    if (layout.throat.length > 0) L.polyline(layout.throat, { ...style, weight: 2 }).addTo(parts);
    layout.slots.forEach((slot, index) => {
      if (slot.filled && rows.includes(Math.floor(index / layout.slotsPerTrack))) {
        L.polygon(slot.corners, { ...common, stroke: false, fillColor: entity.routeColor ?? palette.inkFaint, fillOpacity: 1, className: "depot-train" }).addTo(parts);
      }
    });
    L.polygon(layout.shed, { ...common, stroke: false, fillColor: palette.inkMuted, fillOpacity: 1 }).addTo(parts);
  }

  private drawDetail(
    view: DepotView,
    layout: DepotLayout,
    shedLabel: boolean,
    palette: ReturnType<typeof mapPalette>,
    metersPerPx: number,
    marker: (position: LatLng, modifier: string, html: string) => unknown,
  ) {
    const { entity, parts } = view;
    const muted = !entity.connected || !entity.operational;
    const common = { interactive: false, pane: this.pane, lineCap: "round", lineJoin: "round" } as const;
    const trackStyle = { ...common, color: palette.inkMuted, opacity: muted ? 0.45 : 1 };
    for (const track of layout.tracks) L.polyline(track, { ...trackStyle, weight: 2 }).addTo(parts);
    if (layout.throat.length > 0) L.polyline(layout.throat, { ...trackStyle, weight: 2 }).addTo(parts);
    for (const slot of layout.slots) {
      const [c0, c1, c2, c3] = slot.corners;
      // 칸의 출구(목 선로) 쪽 끝이 앞머리.
      const front = lerp(c0, c3, 0.5);
      const back = lerp(c1, c2, 0.5);
      const lengthM = distanceM(front, back);
      const slotPx = lengthM / metersPerPx;
      // 둥근 끝까지 친 캡슐 길이(선분 + 외곽선 굵기)가 칸 길이를 넘지 않게, 외곽선 굵기는 칸 길이의 60%까지만.
      const outline = Math.min(Math.min(12, Math.max(5, (distanceM(c0, c3) / metersPerPx) * 1.3)) + 5, slotPx * 0.6);
      const ring = Math.min(5, outline * 0.4);
      const body = outline - ring;
      const inset = ((outline / 2) * metersPerPx) / lengthM;
      const a = lerp(front, back, inset);
      const b = lerp(front, back, 1 - inset);
      const segPx = slotPx - outline;
      if (slot.filled) {
        // 달리는 열차 캡슐과 같은 모양: 먹 외곽선 + 바탕색 테 + 노선 색 몸통 + 먹 앞머리(몸통의 약 1/4).
        L.polyline([a, b], { ...common, color: palette.ink, weight: outline }).addTo(parts);
        L.polyline([a, b], { ...common, color: palette.surface, weight: body + ring * 0.6 }).addTo(parts);
        L.polyline([a, b], { ...common, color: entity.routeColor ?? palette.inkFaint, weight: body, className: "depot-train" }).addTo(parts);
        const nosePx = 0.27 * (segPx + body) - body;
        L.polyline([a, lerp(a, b, Math.max(nosePx, 0.1) / segPx)], { ...common, color: palette.ink, weight: nosePx > 0 ? body : body * 0.8 }).addTo(parts);
      } else if (!muted && entity.routeColor) {
        // 빈자리: 노선 색 윤곽만. 몇 편성을 더 들일 수 있는지 센다.
        L.polyline([a, b], { ...common, color: entity.routeColor, weight: Math.min(outline, body + 3), className: "depot-berth" }).addTo(parts);
        L.polyline([a, b], { ...common, color: palette.ground, weight: body }).addTo(parts);
      }
    }
    // 검수고: 진한 회색 지붕(먹 테마에서 흰 덩어리가 되지 않게 --text-2) + 용마루 줄.
    L.polygon(layout.shed, { ...common, color: palette.ink, weight: 1.5, fillColor: palette.inkMuted, fillOpacity: 1 }).addTo(parts);
    const [s0, s1, s2, s3] = layout.shed;
    for (const t of [0.25, 0.5, 0.75]) {
      L.polyline([lerp(s0, s3, t), lerp(s1, s2, t)], { ...common, color: palette.inkFaint, weight: 1, dashArray: t === 0.5 ? "2 3" : undefined }).addTo(parts);
    }
    if (shedLabel) marker(layout.shedCenter, "shed", '<span class="depot-shed-label">검수고</span>');
  }
}
