/**
 * 차량기지 지도 표시의 순수 계산(Leaflet 없음): 다각형 안의 유치선·검수고·칸 배치, 상태, 확대 단계(LOD).
 *
 * 기준: docs/design/DESIGN_SYSTEM.md §11 차량기지, 시안 design/mockups/depot-map/index.html.
 * 계산은 기지 중심 기준 미터 평면에서 하고 결과만 위경도로 되돌린다.
 */
import { getLodMode } from "./lod";

export type LatLng = [number, number];

interface Point {
  x: number;
  y: number;
}

const METERS_PER_DEGREE_LAT = 110574;
const METERS_PER_DEGREE_LNG = 111320;
const EARTH_PIXEL_METERS_AT_ZOOM_0 = 156543.03392;

/** 유치선 한 줄에 칸 2개를 기본으로 하되 6줄을 넘기지 않는다. */
const MAX_TRACKS = 6;
const SLOTS_PER_TRACK_TARGET = 2;

/** 확대 단계로 쓰려면 기지가 화면에서 이만큼은 커야 한다(px). 줄마다 칸이 들어갈 자리가 있어야 읽힌다. */
export const DEPOT_DETAIL_MIN_LONG_PX = 120;
export const DEPOT_DETAIL_MIN_SHORT_PX = 36;
export const DEPOT_DETAIL_TRACK_PITCH_PX = 12;
export const DEPOT_DETAIL_SLOT_PX = 8;
/** 검수고 글씨가 들어갈 최소 너비(px). */
export const DEPOT_SHED_LABEL_MIN_PX = 44;

/** 이 폭(px)보다 작은 기지는 줌이 커도 다각형·유치선을 그리지 않고 차고 기호만 둔다. */
export const DEPOT_YARD_MIN_LONG_PX = 40;

/** none: 그리지 않음(전체 보기) · glyph: 작은 차고 기호(지역) · yard: 면 + 단순 유치선 + 배정/수용 · detail: 칸·검수고·이름표까지. */
export type DepotLod = "none" | "glyph" | "yard" | "detail";

export type DepotLabelSide = "above" | "below" | "left" | "right";

export interface DepotLabelSize {
  w: number;
  h: number;
}

export interface DepotLabelPlacement {
  /** 꼬리표가 붙는 다각형 꼭짓점. */
  point: LatLng;
  side: DepotLabelSide;
}

/** 꼬리표와 앵커 사이 간격(px). */
export const DEPOT_LABEL_GAP_PX = 4;
/** 기호·꼬리표를 탭 대상으로 칠 때 화면 상자의 최소 변(px). */
export const DEPOT_LABEL_MIN_TOUCH_PX = 44;
const STATION_CLEARANCE_PX = 8;

export interface DepotSlotShape {
  corners: LatLng[];
  filled: boolean;
}

export interface DepotLayout {
  /** 다각형 안에 유치선을 깔 만한 사각형이 있으면 true. false면 확대 표시 없이 표지만. */
  usable: boolean;
  trackCount: number;
  slotsPerTrack: number;
  tracks: LatLng[][];
  slots: DepotSlotShape[];
  shed: LatLng[];
  shedCenter: LatLng;
  shedLengthM: number;
  /** 유치선 분기점 → 사각형 끝 → 본선의 가장 가까운 점(마지막 구간만 사각형 밖). 연결 노선이 없으면 빈 배열. */
  throat: LatLng[];
  center: LatLng;
  /** 다각형을 감싸는 긴 축 방향 사각형의 긴 변(m). 확대 표시 가능 여부와 무관하다. */
  extentLongM: number;
  longM: number;
  shortM: number;
}

export interface DepotStateInput {
  selected: boolean;
  operational: boolean;
  connected: boolean;
  capacity: number;
  assigned: number;
}

export interface DepotVisualState {
  selected: boolean;
  unconnected: boolean;
  underConstruction: boolean;
  full: boolean;
}

/** 배정 편성은 수용량을 넘겨 그리지 않는다(게임 값이 더 커도 표시는 수용량까지). */
export function clampAssignedSets(assigned: number, capacity: number) {
  const cap = Math.max(0, Math.floor(capacity));
  return Math.min(cap, Math.max(0, Math.floor(assigned)));
}

export function depotTrackCount(capacity: number) {
  return Math.min(MAX_TRACKS, Math.max(1, Math.ceil(Math.max(0, capacity) / SLOTS_PER_TRACK_TARGET)));
}

export function depotVisualState(input: DepotStateInput): DepotVisualState {
  return {
    selected: input.selected,
    unconnected: !input.connected,
    underConstruction: !input.operational,
    full: input.capacity > 0 && input.assigned >= input.capacity,
  };
}

export function metersPerPixel(zoom: number, latitude: number) {
  return (EARTH_PIXEL_METERS_AT_ZOOM_0 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;
}

/** 지도 공통 LOD(`getLodMode`)와 화면 크기로 기지 표시 단계를 고른다. */
export function chooseDepotLod(
  size: { longM: number; shortM: number; trackCount: number; slotsPerTrack: number; extentLongM: number },
  metersPerPx: number,
  zoom: number,
): DepotLod {
  const mode = getLodMode(zoom);
  if (mode === "overview") return "none";
  if (mode === "district") return "glyph";
  if (size.extentLongM / metersPerPx < DEPOT_YARD_MIN_LONG_PX) return "glyph";
  const longPx = size.longM / metersPerPx;
  const shortPx = size.shortM / metersPerPx;
  const needLong = Math.max(DEPOT_DETAIL_MIN_LONG_PX, (size.slotsPerTrack * DEPOT_DETAIL_SLOT_PX) / 0.4);
  const needShort = Math.max(DEPOT_DETAIL_MIN_SHORT_PX, size.trackCount * DEPOT_DETAIL_TRACK_PITCH_PX);
  return longPx >= needLong && shortPx >= needShort ? "detail" : "yard";
}

/** 태그 한 줄의 화면 너비 추정(px): 글자는 한글 한 칸 = 글꼴 크기, 영문·숫자 = 0.62배, 여기에 안쪽 여백·테두리·앞 아이콘을 더한다. */
export function estimateTagWidthPx(text: string, options: { compact: boolean; leadPx: number }) {
  const font = options.compact ? 10 : 12;
  let glyphs = 0;
  for (const ch of text) glyphs += ch.charCodeAt(0) < 128 ? 0.62 * font : font;
  return Math.ceil(glyphs + (options.compact ? 11 : 15) + options.leadPx);
}
export interface PixelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 앵커(화면 px, y 아래로) 기준 꼬리표 상자. */
export function depotLabelBox(anchor: Point, side: DepotLabelSide, size: DepotLabelSize, gap = DEPOT_LABEL_GAP_PX): PixelBox {
  switch (side) {
    case "above": return { x0: anchor.x - size.w / 2, x1: anchor.x + size.w / 2, y0: anchor.y - gap - size.h, y1: anchor.y - gap };
    case "below": return { x0: anchor.x - size.w / 2, x1: anchor.x + size.w / 2, y0: anchor.y + gap, y1: anchor.y + gap + size.h };
    case "left": return { x0: anchor.x - gap - size.w, x1: anchor.x - gap, y0: anchor.y - size.h / 2, y1: anchor.y + size.h / 2 };
    case "right": return { x0: anchor.x + gap, x1: anchor.x + gap + size.w, y0: anchor.y - size.h / 2, y1: anchor.y + size.h / 2 };
  }
}

/** 탭 대상으로 쓸 상자: 꼬리표 상자를 가운데 기준으로 `minPx` 이상이 되게 넓힌다. */
export function depotLabelTouchBox(anchor: Point, side: DepotLabelSide, size: DepotLabelSize, minPx = DEPOT_LABEL_MIN_TOUCH_PX): PixelBox {
  const box = depotLabelBox(anchor, side, size);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const halfW = Math.max(size.w, minPx) / 2;
  const halfH = Math.max(size.h, minPx) / 2;
  return { x0: cx - halfW, x1: cx + halfW, y0: cy - halfH, y1: cy + halfH };
}

/**
 * 화면 한 점이 기지 기호·꼬리표의 어디에 닿았나: 그려진 상자 안(`drawn`), 44px까지 덧댄 탭 여백(`padding`), 밖(`null`).
 * 그려진 곳은 기지로 고르고, 여백만 닿았을 때는 그 자리의 노선·역·열차에 양보한다.
 */
export function depotLabelHit(tap: Point, anchor: Point, side: DepotLabelSide, size: DepotLabelSize): "drawn" | "padding" | null {
  const inside = (box: PixelBox) => tap.x >= box.x0 && tap.x <= box.x1 && tap.y >= box.y0 && tap.y <= box.y1;
  if (inside(depotLabelBox(anchor, side, size))) return "drawn";
  return inside(depotLabelTouchBox(anchor, side, size)) ? "padding" : null;
}

function pointBoxDistance(p: Point, b: PixelBox) {
  return Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));
}

function pointSegmentDistance(p: Point, a: Point, b: Point) {
  const n = nearestOnSegment(a, b, p);
  return Math.hypot(n.x - p.x, n.y - p.y);
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function segmentBoxDistance(a: Point, b: Point, box: PixelBox) {
  if (pointBoxDistance(a, box) === 0 || pointBoxDistance(b, box) === 0) return 0;
  const corners: Point[] = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }];
  for (let i = 0; i < 4; i += 1) if (segmentsCross(a, b, corners[i], corners[(i + 1) % 4])) return 0;
  return Math.min(pointBoxDistance(a, box), pointBoxDistance(b, box), ...corners.map((corner) => pointSegmentDistance(corner, a, b)));
}

/** 꼬리표 상자와 노선·역의 거리가 이만큼 넘으면 더 멀어도 같은 점수로 본다(px). 먼 노선은 계산에서 뺄 수 있게 한다. */
const LABEL_CLEARANCE_CAP_PX = 80;

/**
 * 꼬리표(기호) 자리: 다각형 꼭짓점 × 위·아래·왼·오른쪽 가운데, 꼬리표 상자가 연결 노선 전체와 그 역에서
 * 화면에서 가장 멀리 떨어지는 곳(80px 넘게 떨어지면 모두 같은 점수). 상자가 기지 안쪽에 놓이는 후보는 뺀다.
 * 동점이면 더 북쪽 꼭짓점의 위쪽을 먼저 쓴다. 후보 근처(다각형 상자 + 꼬리표 크기 + 80px)에 노선·역이 없으면 그 자리.
 */
export function chooseDepotLabelPlacement(input: {
  polygon: readonly LatLng[];
  routePaths: ReadonlyArray<readonly LatLng[]>;
  stationPoints: readonly LatLng[];
  size: DepotLabelSize;
  metersPerPx: number;
}): DepotLabelPlacement {
  const { polygon, size, metersPerPx } = input;
  const order = polygon.map((_, index) => index).sort((i, j) => polygon[j][0] - polygon[i][0]);
  const fallback: DepotLabelPlacement = { point: polygon[order[0]], side: "above" };

  const center = polygonCenter(polygon);
  const reachM = (Math.max(size.w, size.h) + DEPOT_LABEL_GAP_PX + LABEL_CLEARANCE_CAP_PX) * metersPerPx;
  const padLat = reachM / METERS_PER_DEGREE_LAT;
  const padLng = reachM / (METERS_PER_DEGREE_LNG * Math.cos((center[0] * Math.PI) / 180));
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const [lat, lng] of polygon) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lng);
    east = Math.max(east, lng);
  }
  south -= padLat;
  north += padLat;
  west -= padLng;
  east += padLng;
  const near = (p: LatLng, q: LatLng = p) =>
    Math.max(p[0], q[0]) >= south && Math.min(p[0], q[0]) <= north && Math.max(p[1], q[1]) >= west && Math.min(p[1], q[1]) <= east;

  const projector = makeProjector(center);
  const toPx = (p: LatLng): Point => {
    const m = projector.toPoint(p);
    return { x: m.x / metersPerPx, y: -m.y / metersPerPx };
  };
  const segments: Array<[Point, Point]> = [];
  for (const path of input.routePaths) {
    if (path.length === 1 && near(path[0])) segments.push([toPx(path[0]), toPx(path[0])]);
    for (let i = 0; i + 1 < path.length; i += 1) if (near(path[i], path[i + 1])) segments.push([toPx(path[i]), toPx(path[i + 1])]);
  }
  const stations = input.stationPoints.filter((p) => near(p)).map(toPx);
  if (segments.length === 0 && stations.length === 0) return fallback;

  const poly = polygon.map(toPx);
  const sides: DepotLabelSide[] = ["above", "below", "right", "left"];
  let best = fallback;
  let bestScore = -Infinity;
  for (const index of order) {
    for (const side of sides) {
      const box = depotLabelBox(poly[index], side, size);
      if (pointInPolygon(poly, { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 })) continue;
      let score = LABEL_CLEARANCE_CAP_PX;
      for (const [a, b] of segments) score = Math.min(score, segmentBoxDistance(a, b, box));
      for (const station of stations) score = Math.min(score, pointBoxDistance(station, box) - STATION_CLEARANCE_PX);
      if (score > bestScore) {
        bestScore = score;
        best = { point: polygon[index], side };
      }
    }
  }
  return best;
}
function makeProjector(origin: LatLng) {
  const k = Math.cos((origin[0] * Math.PI) / 180);
  return {
    toPoint: (p: LatLng): Point => ({ x: (p[1] - origin[1]) * METERS_PER_DEGREE_LNG * k, y: (p[0] - origin[0]) * METERS_PER_DEGREE_LAT }),
    toLatLng: (p: Point): LatLng => [origin[0] + p.y / METERS_PER_DEGREE_LAT, origin[1] + p.x / (METERS_PER_DEGREE_LNG * k)],
  };
}

function nearestOnSegment(a: Point, b: Point, p: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

function nearestOnChain(chain: readonly Point[], p: Point, closed: boolean) {
  let best: { point: Point; distance: number } | null = null;
  const last = closed ? chain.length : chain.length - 1;
  for (let i = 0; i < last; i += 1) {
    const point = nearestOnSegment(chain[i], chain[(i + 1) % chain.length], p);
    const distance = Math.hypot(point.x - p.x, point.y - p.y);
    if (!best || distance < best.distance) best = { point, distance };
  }
  return best;
}

/** 경로(꺾은선)에서 대상에 가장 가까운 점. */
export function nearestPointOnPath(path: readonly LatLng[], target: LatLng): { point: LatLng; distanceM: number } | null {
  if (path.length === 0) return null;
  const projector = makeProjector(target);
  const chain = path.map(projector.toPoint);
  const best = chain.length === 1
    ? { point: chain[0], distance: Math.hypot(chain[0].x, chain[0].y) }
    : nearestOnChain(chain, { x: 0, y: 0 }, false);
  return best ? { point: projector.toLatLng(best.point), distanceM: best.distance } : null;
}

export function polygonCenter(polygon: readonly LatLng[]): LatLng {
  const sum = polygon.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / polygon.length, sum[1] / polygon.length];
}

function pointInPolygon(poly: readonly Point[], p: Point) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** 선분이 사각형의 열린 안쪽을 지나는가(Liang–Barsky). 경계를 따라가는 선분은 지나는 것으로 보지 않는다. */
function segmentEntersRect(a: Point, b: Point, r: Rect) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number) => {
    if (p === 0) return q > 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return clip(-dx, a.x - r.u0) && clip(dx, r.u1 - a.x) && clip(-dy, a.y - r.v0) && clip(dy, r.v1 - a.y) && t1 - t0 > 1e-9;
}

function rectInsidePolygon(poly: readonly Point[], r: Rect) {
  const eps = 1e-6 * Math.max(r.u1 - r.u0, r.v1 - r.v0);
  const open = { u0: r.u0 + eps, u1: r.u1 - eps, v0: r.v0 + eps, v1: r.v1 - eps };
  if (open.u1 <= open.u0 || open.v1 <= open.v0) return false;
  if (!pointInPolygon(poly, { x: (r.u0 + r.u1) / 2, y: (r.v0 + r.v1) / 2 })) return false;
  for (let i = 0; i < poly.length; i += 1) {
    if (segmentEntersRect(poly[i], poly[(i + 1) % poly.length], open)) return false;
  }
  return true;
}

const GRID = 48;
/** 쓸 만한 사각형의 최소 면적 비율(다각형 면적 대비). 이보다 작으면 확대 표시를 하지 않는다. */
const MIN_RECT_AREA_RATIO = 0.15;

function polygonArea(poly: readonly Point[]) {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** 다각형 안에 완전히 들어가는, 축에 나란한 가장 큰 사각형(격자로 찾고 정확히 검증한다). */
function largestInscribedRect(poly: readonly Point[], bounds: Rect): Rect | null {
  const du = (bounds.u1 - bounds.u0) / GRID;
  const dv = (bounds.v1 - bounds.v0) / GRID;
  const inside: boolean[][] = [];
  for (let j = 0; j <= GRID; j += 1) {
    inside.push([]);
    for (let i = 0; i <= GRID; i += 1) inside[j].push(pointInPolygon(poly, { x: bounds.u0 + i * du, y: bounds.v0 + j * dv }));
  }
  const heights = new Array<number>(GRID).fill(0);
  let best: { area: number; i0: number; i1: number; j0: number; j1: number } | null = null;
  for (let j = 0; j < GRID; j += 1) {
    for (let i = 0; i < GRID; i += 1) {
      const cell = inside[j][i] && inside[j][i + 1] && inside[j + 1][i] && inside[j + 1][i + 1];
      heights[i] = cell ? heights[i] + 1 : 0;
    }
    for (let i = 0; i < GRID; i += 1) {
      let minHeight = Infinity;
      for (let k = i; k < GRID && heights[k] > 0; k += 1) {
        minHeight = Math.min(minHeight, heights[k]);
        const area = (k - i + 1) * minHeight;
        if (!best || area > best.area) best = { area, i0: i, i1: k + 1, j0: j + 1 - minHeight, j1: j + 1 };
      }
    }
  }
  if (!best) return null;
  let rect: Rect = { u0: bounds.u0 + best.i0 * du, u1: bounds.u0 + best.i1 * du, v0: bounds.v0 + best.j0 * dv, v1: bounds.v0 + best.j1 * dv };
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (rectInsidePolygon(poly, rect)) break;
    const cu = (rect.u0 + rect.u1) / 2;
    const cv = (rect.v0 + rect.v1) / 2;
    rect = { u0: cu + (rect.u0 - cu) * 0.94, u1: cu + (rect.u1 - cu) * 0.94, v0: cv + (rect.v0 - cv) * 0.94, v1: cv + (rect.v1 - cv) * 0.94 };
    if (attempt === 11) return null;
  }
  const marginU = 0.02 * (rect.u1 - rect.u0);
  const marginV = 0.02 * (rect.v1 - rect.v0);
  rect = { u0: rect.u0 + marginU, u1: rect.u1 - marginU, v0: rect.v0 + marginV, v1: rect.v1 - marginV };
  const area = (rect.u1 - rect.u0) * (rect.v1 - rect.v0);
  return area >= MIN_RECT_AREA_RATIO * polygonArea(poly) ? rect : null;
}

/**
 * 다각형의 긴 축(주성분) 방향으로 다각형 안에 들어가는 가장 큰 사각형을 찾고, 유치선·칸·검수고·분기점을
 * 그 사각형 안에만 놓는다. 연결 노선에 가까운 쪽 끝에 목 선로(분기), 반대쪽 끝에 검수고를 둔다.
 * 맞는 사각형이 없으면 `usable`이 false(확대 표시 없이 표지만).
 */
export function layoutDepot(input: { polygon: readonly LatLng[]; capacity: number; assigned: number; routePoint?: LatLng | null }): DepotLayout | null {
  if (input.polygon.length < 3) return null;
  const origin = polygonCenter(input.polygon);
  const projector = makeProjector(origin);
  const pts = input.polygon.map(projector.toPoint);

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    sxx += p.x * p.x;
    syy += p.y * p.y;
    sxy += p.x * p.y;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  let sign = 1;
  const toUv = (p: Point): Point => ({ x: sign * (p.x * cos + p.y * sin), y: sign * (-p.x * sin + p.y * cos) });
  const fromUv = (p: Point): LatLng => projector.toLatLng({ x: sign * (p.x * cos - p.y * sin), y: sign * (p.x * sin + p.y * cos) });

  const poly = pts.map(toUv);
  const bounds: Rect = {
    u0: Math.min(...poly.map((p) => p.x)),
    u1: Math.max(...poly.map((p) => p.x)),
    v0: Math.min(...poly.map((p) => p.y)),
    v1: Math.max(...poly.map((p) => p.y)),
  };
  const extentLongM = bounds.u1 - bounds.u0;
  const base = { trackCount: 0, slotsPerTrack: 0, tracks: [], slots: [], shed: [], shedCenter: origin, shedLengthM: 0, throat: [], center: origin, extentLongM };
  let rect = largestInscribedRect(poly, bounds);
  if (!rect) return { ...base, usable: false, longM: 0, shortM: 0 };

  const capacity = Math.max(0, Math.floor(input.capacity));
  const filledCount = clampAssignedSets(input.assigned, capacity);
  const trackCount = depotTrackCount(capacity);
  const slotsPerTrack = Math.max(1, Math.ceil(capacity / trackCount));

  let route: Point | null = input.routePoint ? toUv(projector.toPoint(input.routePoint)) : null;
  if (route) {
    const vMidRaw = (rect.v0 + rect.v1) / 2;
    const toWest = Math.hypot(route.x - rect.u0, route.y - vMidRaw);
    const toEast = Math.hypot(route.x - rect.u1, route.y - vMidRaw);
    if (toEast < toWest) {
      sign = -1;
      rect = { u0: -rect.u1, u1: -rect.u0, v0: -rect.v1, v1: -rect.v0 };
      route = { x: -route.x, y: -route.y };
    }
  }

  const length = rect.u1 - rect.u0;
  const height = rect.v1 - rect.v0;
  const vMid = (rect.v0 + rect.v1) / 2;
  const lo = trackCount === 1 ? vMid : rect.v0 + 0.14 * height;
  const hi = trackCount === 1 ? vMid : rect.v1 - 0.14 * height;
  const pitch = trackCount === 1 ? height * 0.5 : (hi - lo) / (trackCount - 1);
  const slotHalf = Math.min(pitch * 0.2, height * 0.08);
  const shedStart = rect.u1 - 0.26 * length;
  const fanEnd = rect.u0 + 0.12 * length;
  const slotStart = rect.u0 + 0.14 * length;
  const slotEnd = shedStart - 0.02 * length;
  const trackEnd = rect.u1 - 0.02 * length;
  const joint: Point = { x: rect.u0, y: vMid };

  const tracks: LatLng[][] = [];
  const slots: DepotSlotShape[] = [];
  for (let row = 0; row < trackCount; row += 1) {
    const v = trackCount === 1 ? vMid : lo + row * pitch;
    tracks.push([joint, { x: fanEnd, y: v }, { x: trackEnd, y: v }].map(fromUv));
    const width = (slotEnd - slotStart) / slotsPerTrack;
    for (let k = 0; k < slotsPerTrack; k += 1) {
      const index = row * slotsPerTrack + k;
      if (index >= capacity) break;
      const u0 = slotStart + k * width + 0.1 * width;
      const u1 = slotStart + (k + 1) * width - 0.1 * width;
      slots.push({
        corners: [{ x: u0, y: v - slotHalf }, { x: u1, y: v - slotHalf }, { x: u1, y: v + slotHalf }, { x: u0, y: v + slotHalf }].map(fromUv),
        filled: index < filledCount,
      });
    }
  }

  const shedBand = { v0: rect.v0 + 0.04 * height, v1: rect.v1 - 0.04 * height };
  const shed = [
    { x: shedStart, y: shedBand.v0 },
    { x: rect.u1, y: shedBand.v0 },
    { x: rect.u1, y: shedBand.v1 },
    { x: shedStart, y: shedBand.v1 },
  ].map(fromUv);

  // 목 선로: 분기점 → 사각형 끝 → (바깥) 본선. 바깥 구간은 사각형 밖에서만 돌아가 유치선·칸을 가로지르지 않는다.
  let throat: LatLng[] = [];
  if (route) {
    const stub = 0.04 * length;
    const outer: Point[] = [joint];
    if (route.x < rect.u0) {
      outer.push(route);
    } else {
      const around = { x: rect.u0 - stub, y: vMid };
      outer.push(around);
      if (route.y <= rect.v0 || route.y >= rect.v1) outer.push({ x: around.x, y: route.y }, route);
    }
    throat = outer.map(fromUv);
  }

  return {
    usable: true,
    trackCount,
    slotsPerTrack,
    tracks,
    slots,
    shed,
    shedCenter: fromUv({ x: (shedStart + rect.u1) / 2, y: vMid }),
    shedLengthM: rect.u1 - shedStart,
    throat,
    center: fromUv({ x: (rect.u0 + rect.u1) / 2, y: vMid }),
    extentLongM,
    longM: length,
    shortM: height,
  };
}
