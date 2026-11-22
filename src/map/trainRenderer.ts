import L from "leaflet";
import { EntityRenderer } from "./entityRenderer";
import { prefersDarkText } from "../ui/inspectorMarkup";

export interface TrainRenderEntity {
  id: string;
  position: [number, number];
  color: string;
  label: string;
  title: string;
  state: "running" | "stopped" | "turning";
  serviceKind?: "local" | "express";
  /** 지도 위 열차 모양 (설정): 캡슐 · 편성 · 노선 배지. 시안 docs/design/prototype/trains.html */
  style?: TrainSymbolStyle;
  /** 화면 기준 진행 방향(도, 0 = 오른쪽, 시계 방향) */
  headingDeg?: number;
  cars?: number;
  crowded?: boolean;
  /** 노선 배지에 쓰는 짧은 노선 표기 */
  lineLabel?: string;
}

export const TRAIN_SYMBOL_STYLES = ["capsule", "consist", "badge", "house"] as const;
export type TrainSymbolStyle = (typeof TRAIN_SYMBOL_STYLES)[number];
export const TRAIN_SYMBOL_LABELS: Record<TrainSymbolStyle, string> = { capsule: "캡슐", consist: "편성", badge: "노선 배지", house: "집" };

/** 화면 크기를 모를 때 쓰는 경계 여유 비율(폴백). */
export const TRAIN_VIEWPORT_MARGIN_RATIO = 0.1;
/** 열차 기호가 경계에 걸치지 않도록 화면 픽셀 기준으로 넓히는 여유. 가장 넓은 편성(5칸 66px)이 앵커에서 11.5px 치우친 채 회전·hover 확대되어도(≈52px) 덮는다. */
export const TRAIN_MARKER_MARGIN_PX = 64;

/** `L.LatLngBounds` 중 경계 판단에 쓰는 값만. 테스트에서 가짜 지도를 넣을 수 있게 최소로 둔다. */
export type ViewportBoundsSource = {
  getSouth(): number;
  getWest(): number;
  getNorth(): number;
  getEast(): number;
};

export type ViewportBounds = { south: number; west: number; north: number; east: number };
export type ViewportSize = { x: number; y: number };
export type ViewportSizeProvider = () => ViewportSize | null | undefined;

export type TrainViewportProvider = () => ViewportBoundsSource | null | undefined;

/**
 * 지도 경계를 여유분만큼 넓힌다. 경계를 알 수 없으면(지도가 아직 중심·줌을 받기 전) null을 돌려
 * 호출 쪽이 화면 밖 판단을 하지 않게 한다.
 */
export function expandViewportBounds(
  bounds: ViewportBoundsSource | null | undefined,
  marginRatio = TRAIN_VIEWPORT_MARGIN_RATIO,
  pixelSize?: ViewportSize | null,
): ViewportBounds | null {
  if (!bounds) return null;
  const south = bounds.getSouth();
  const west = bounds.getWest();
  const north = bounds.getNorth();
  const east = bounds.getEast();
  if (![south, west, north, east].every(Number.isFinite)) return null;
  const latSpan = Math.abs(north - south);
  // 경도 경계가 날짜 변경선을 넘으면(west > east) 폭은 한 바퀴 기준으로 잰다.
  const lngSpan = east >= west ? east - west : east - west + 360;
  // 화면 픽셀 크기를 알면 기호가 경계에 걸치지 않을 만큼 고정 px로 넓힌다(좁은 화면에서도 안전).
  const latMargin = pixelSize && pixelSize.y > 0 ? latSpan * (TRAIN_MARKER_MARGIN_PX / pixelSize.y) : latSpan * marginRatio;
  const lngMargin = pixelSize && pixelSize.x > 0 ? lngSpan * (TRAIN_MARKER_MARGIN_PX / pixelSize.x) : lngSpan * marginRatio;
  return {
    south: south - latMargin,
    west: west - lngMargin,
    north: north + latMargin,
    east: east + lngMargin,
  };
}

/**
 * 좌표가 화면 경계(여유분 포함) 안에 있는지. 좌표가 수가 아니면 감출 근거가 없으므로 안쪽으로 본다.
 * 여유분 때문에 조금 넓게 잡히는 쪽으로만 틀리므로, 갱신을 건너뛰어 위치가 굳는 일은 없다.
 */
export function isPositionInViewport(position: readonly [number, number], viewport: ViewportBounds): boolean {
  const [lat, lng] = position;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
  if (lat < viewport.south || lat > viewport.north) return false;
  return viewport.west <= viewport.east
    ? lng >= viewport.west && lng <= viewport.east
    : lng >= viewport.west || lng <= viewport.east;
}

export class TrainRenderer {
  private readonly trains: EntityRenderer<TrainRenderEntity, L.Marker>;
  private boundsProvider: TrainViewportProvider | null;
  private viewportSizeProvider: ViewportSizeProvider | null;

  constructor(
    private readonly layer: L.LayerGroup,
    private readonly pane = "trainInteractionPane",
    options: { boundsProvider?: TrainViewportProvider; viewportSizeProvider?: ViewportSizeProvider } = {},
  ) {
    this.boundsProvider = options.boundsProvider ?? null;
    this.viewportSizeProvider = options.viewportSizeProvider ?? null;
    this.trains = new EntityRenderer({
      create: (entity) => {
        const marker = L.marker(entity.position, this.options(entity)).addTo(this.layer);
        const element = marker.getElement();
        if (element) element.style.pointerEvents = "none";
        return marker;
      },
      update: (marker, entity, previous) => {
        if (entity.position[0] !== previous.position[0] || entity.position[1] !== previous.position[1]) marker.setLatLng(entity.position);
        marker.setZIndexOffset(1200);
        if (
          entity.color !== previous.color || entity.label !== previous.label || entity.title !== previous.title || entity.state !== previous.state ||
          entity.serviceKind !== previous.serviceKind || entity.style !== previous.style || entity.cars !== previous.cars ||
          entity.crowded !== previous.crowded || entity.lineLabel !== previous.lineLabel
        ) {
          marker.setIcon(this.icon(entity));
          marker.options.alt = entity.label;
          marker.options.title = entity.title;
        } else if (entity.headingDeg !== previous.headingDeg) {
          // 방향만 바뀌면 아이콘을 다시 만들지 않고 회전값만 바꾼다.
          marker.getElement()?.querySelector<HTMLElement>(".train-symbol")?.style.setProperty("--heading", `${Math.round(entity.headingDeg ?? 0)}deg`);
        }
      },
      remove: (marker) => this.layer.removeLayer(marker),
    });
  }

  /** 화면 경계를 알려 주는 함수. 없으면 모든 열차를 매 프레임 갱신한다. */
  setBoundsProvider(provider: TrainViewportProvider | null) {
    this.boundsProvider = provider;
  }

  reconcileEntities(entities: readonly TrainRenderEntity[], options: { cull?: boolean } = {}) {
    // 확대 애니메이션처럼 마커를 저장된 좌표로 다시 그리는 동안에는 전부 갱신한다.
    const viewport = options.cull === false ? null : expandViewportBounds(this.boundsProvider?.() ?? null, TRAIN_VIEWPORT_MARGIN_RATIO, this.viewportSizeProvider?.() ?? null);
    if (!viewport) {
      this.trains.reconcileEntities(entities);
      return;
    }
    const visible = new Set<string>();
    for (const entity of entities) {
      visible.add(entity.id);
      // 처음 보는 열차는 화면 밖이어도 만든다(그룹 구성·개수·히트테스트 계약 유지). 위치·아이콘 갱신만 건너뛴다.
      if (!this.trains.has(entity.id)) this.trains.createEntity(entity);
      else {
        // 지금 위치가 화면 밖이어도 마지막으로 그린 자리가 화면 안이면 갱신한다:
        // 지도를 되돌렸을 때 옛 자리에 굳은 마커가 남지 않게.
        const renderedPosition = this.trains.getRendered(entity.id)?.getLatLng();
        if (
          isPositionInViewport(entity.position, viewport) ||
          (renderedPosition ? isPositionInViewport([renderedPosition.lat, renderedPosition.lng], viewport) : false)
        ) {
          this.trains.updateEntity(entity);
        }
      }
    }
    for (const id of this.trains.renderedIds) {
      if (!visible.has(id)) this.trains.removeEntity(id);
    }
  }

  clear() {
    this.trains.clear();
  }

  get renderedIds() {
    return this.trains.renderedIds;
  }

  get size() {
    return this.trains.size;
  }

  private options(entity: TrainRenderEntity): L.MarkerOptions {
    return {
      icon: this.icon(entity),
      interactive: false,
      bubblingMouseEvents: false,
      keyboard: false,
      alt: entity.label,
      title: entity.title,
      pane: this.pane,
      zIndexOffset: 1200,
    };
  }

  private icon(entity: TrainRenderEntity) {
    const style = entity.style ?? "capsule";
    const express = entity.serviceKind === "express";
    const color = escapeAttribute(entity.color);
    const crowd = entity.crowded ? `<span class="train-crowd" aria-hidden="true">!</span>` : "";
    let body = "";
    if (style === "badge") {
      // 회전하지 않는 노선 배지 + 진행 방향 화살표
      body = `<span class="train-badge${prefersDarkText(entity.color) ? " train-badge--dark-text" : ""}"><b>${escapeAttribute(express ? "급" : entity.lineLabel ?? "")}</b></span><span class="train-badge__dir" aria-hidden="true"></span>`;
    } else if (style === "house") {
      // 집(오각형) 모양: 뾰족한 머리가 진행 방향. 먹 외곽선 위에 바탕색 테두리의 노선 색 몸통 (시안 trains-house.html D1)
      const shape = "M-12 -6 H6 L13 0 L6 6 H-12 Z";
      body = `<svg class="train-house" viewBox="-16 -10 32 20" width="32" height="20" aria-hidden="true"><path class="train-house__outline" d="${shape}"/><path class="train-house__body" d="${shape}"/>${express ? `<path class="train-house__express" d="M-6 -5 V5 M-2 -5 V5"/>` : ""}</svg>`;
    } else if (style === "consist") {
      // 객차 칸 수는 편성 2량당 1칸 (최대 5칸)
      const segments = Math.min(5, Math.max(1, Math.ceil((entity.cars ?? 2) / 2)));
      body = `<span class="train-consist">${"<i></i>".repeat(segments)}</span>`;
    } else {
      body = `<span class="train-capsule"><i></i></span>`;
    }
    return L.divIcon({
      className: `train-icon train-style-${style} train-state-${entity.state} train-service-${entity.serviceKind ?? "local"}${entity.crowded ? " train-crowded" : ""}`,
      html: `<span class="train-symbol" style="--train-color:${color};--heading:${Math.round(entity.headingDeg ?? 0)}deg">${body}</span>${crowd}`,
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });
  }
}

function escapeAttribute(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}
