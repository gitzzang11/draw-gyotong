import L from "leaflet";
import {
  DEPOT_SHED_LABEL_MIN_PX,
  chooseDepotLod,
  depotVisualState,
  layoutDepot,
  metersPerPixel,
  polygonCenter,
  type DepotLayout,
  type DepotLod,
  type LatLng,
} from "./depotGeometry";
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
  /** 공사 진행률 0~1. 공사 중이 아니면 null. */
  progress: number | null;
}

interface DepotView {
  polygon: L.Polygon;
  parts: L.LayerGroup;
  entity: DepotRenderEntity;
  layout: DepotLayout | null;
  mode: string;
}

/** 그 줌 단계 판정에 필요한 지도 기능만. */
export interface DepotZoomSource {
  getZoom(): number;
  on(type: "zoomend", listener: () => void): unknown;
}

const GARAGE_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square"><path d="M3 9 L10 4 L17 9 V17 H3 Z"/><path d="M6.5 17 V11 H13.5 V17"/><path d="M8.5 11 V17 M11.5 11 V17"/></svg>';

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function tagHtml(text: string, modifier = "", lead = "") {
  return `<span class="depot-tag ${modifier}">${lead}<span class="depot-tag__text">${escapeHtml(text)}</span></span>`;
}

/** 상태 표식: 색만으로 구분하지 않도록 모두 글자를 함께 쓴다. */
function stateTagsHtml(entity: DepotRenderEntity, withFull = true) {
  const state = depotVisualState(entity);
  const tags: string[] = [];
  if (state.unconnected) tags.push(tagHtml("노선 미연결", "depot-tag--muted"));
  if (state.underConstruction) {
    const percent = entity.progress === null ? "" : ` · ${Math.round(entity.progress * 100)}%`;
    tags.push(tagHtml(`공사 중${percent}`, "depot-tag--hazard", '<span class="depot-hazard" aria-hidden="true"></span>'));
  }
  if (state.full && withFull) tags.push(tagHtml("가득", "depot-tag--full"));
  return tags.join("");
}

function labelIcon(modifier: string, html: string) {
  return L.divIcon({ className: "depot-map-marker", html: `<div class="depot-map-label depot-map-label--${modifier}">${html}</div>`, iconSize: [0, 0] });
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
        const view: DepotView = { polygon, parts, entity, layout: null, mode: "" };
        this.views.set(entity.id, view);
        this.refresh(view, entity, true);
        return view;
      },
      update: (view, entity, previous) => {
        if (JSON.stringify(entity.polygon) !== JSON.stringify(previous.polygon)) view.polygon.setLatLngs(entity.polygon);
        this.refresh(view, entity, true);
      },
      remove: (view, entity) => {
        this.views.delete(entity.id);
        this.layer.removeLayer(view.parts);
        this.layer.removeLayer(view.polygon);
      },
    });
    zoomSource?.on("zoomend", () => this.refreshLod());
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

  private refresh(view: DepotView, entity: DepotRenderEntity, relayout: boolean) {
    view.entity = entity;
    if (relayout) {
      view.layout = layoutDepot({ polygon: entity.polygon, capacity: entity.capacity, assigned: entity.assigned, routePoint: entity.routePoint });
    }
    this.draw(view);
  }

  /** 줌이 바뀌면 단계(확대/표지)가 달라진 기지만 다시 그린다. */
  private refreshLod() {
    for (const view of this.views.values()) {
      if (this.displayMode(view.layout).key !== view.mode) this.draw(view);
    }
  }

  private displayMode(layout: DepotLayout | null) {
    if (!layout?.usable) return { lod: "sign" as DepotLod, shedLabel: false, key: "sign" };
    if (!this.zoomSource) return { lod: "detail" as DepotLod, shedLabel: true, key: "detail+label" };
    const mpp = metersPerPixel(this.zoomSource.getZoom(), layout.center[0]);
    const lod = chooseDepotLod(layout, mpp);
    const shedLabel = lod === "detail" && layout.shedLengthM / mpp >= DEPOT_SHED_LABEL_MIN_PX;
    return { lod, shedLabel, key: shedLabel ? "detail+label" : lod };
  }

  private draw(view: DepotView) {
    const { entity, layout, parts, polygon } = view;
    const palette = mapPalette();
    const state = depotVisualState(entity);
    const mode = this.displayMode(layout);
    view.mode = mode.key;

    // 기지 면: 바탕색 사각 + 먹 테두리. 선택은 굵게, 미연결은 흐린 점선, 공사 중은 주의색 점선.
    const baseColor = state.underConstruction ? palette.cautionText : state.unconnected ? palette.inkFaint : palette.ink;
    polygon.setStyle({
      color: state.selected ? palette.ink : baseColor,
      fillColor: palette.surface,
      fillOpacity: state.unconnected ? 0.4 : state.underConstruction ? 0.6 : 0.85,
      weight: state.selected ? 4 : 2,
      dashArray: state.unconnected || state.underConstruction ? "6 5" : undefined,
      className: "depot-map-shape",
    });

    parts.clearLayers();
    const marker = (position: LatLng, modifier: string, html: string) =>
      L.marker(position, { icon: labelIcon(modifier, html), interactive: false, keyboard: false, pane: this.pane }).addTo(parts);

    if (layout && mode.lod === "detail") {
      this.drawDetail(view, layout, mode.shedLabel, palette, marker);
      const nameText = `${entity.name} · ${entity.assigned}/${entity.capacity}편성`;
      marker(layout.tagAnchor, "above", tagHtml(nameText, state.selected ? "depot-tag--selected" : "", GARAGE_ICON));
      const states = stateTagsHtml(entity);
      if (states) marker(layout.bottomAnchor, "below", `<div class="depot-map-label__states">${states}</div>`);
      return;
    }

    const count = `${state.full ? "가득 " : ""}${entity.assigned}/${entity.capacity}`;
    const countTag = tagHtml(count, state.full ? "depot-tag--full" : "");
    const sign = `<span class="depot-sign${state.selected ? " depot-sign--selected" : ""}${state.unconnected ? " depot-sign--muted" : ""}">${GARAGE_ICON}</span>`;
    const states = stateTagsHtml(entity, false);
    marker(layout?.center ?? polygonCenter(entity.polygon), "sign", `<div class="depot-map-label__row">${sign}${countTag}</div>${states ? `<div class="depot-map-label__states">${states}</div>` : ""}`);
  }

  private drawDetail(
    view: DepotView,
    layout: DepotLayout,
    shedLabel: boolean,
    palette: ReturnType<typeof mapPalette>,
    marker: (position: LatLng, modifier: string, html: string) => unknown,
  ) {
    const { entity, parts } = view;
    const muted = !entity.connected;
    const common = { interactive: false, pane: this.pane } as const;
    L.polygon(layout.shed, { ...common, color: palette.ink, weight: 1.5, fillColor: palette.ground, fillOpacity: 1 }).addTo(parts);
    const trackStyle = { ...common, color: muted ? palette.inkFaint : palette.inkMuted, opacity: muted ? 0.7 : 1 };
    for (const track of layout.tracks) L.polyline(track, { ...trackStyle, weight: 2 }).addTo(parts);
    if (layout.throat.length > 0) L.polyline(layout.throat, { ...trackStyle, weight: 2.5 }).addTo(parts);
    for (const slot of layout.slots) {
      if (slot.filled) {
        L.polygon(slot.corners, { ...common, color: palette.ink, weight: 1.25, fillColor: entity.routeColor ?? palette.inkFaint, fillOpacity: 1 }).addTo(parts);
      } else {
        L.polygon(slot.corners, { ...common, color: palette.inkFaint, weight: 1, dashArray: "3 2", fill: false }).addTo(parts);
      }
    }
    if (shedLabel) marker(layout.shedCenter, "shed", '<span class="depot-shed-label">검수고</span>');
  }
}
