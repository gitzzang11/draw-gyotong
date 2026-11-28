/**
 * 자동 노선도의 수계(물) 표현.
 *
 * 도시 지도 범위의 OSM 수역(src/data/diagramWater.ts, scripts/build-diagram-water.mjs로 만든다)을 모두 그린다:
 * 하천·운하는 두께 단계별 둥근 띠, 바다·호수·저수지는 면이다. 배치와 같은 위도 보정 평면으로 옮긴 뒤
 * 지도에 놓인 역들의 실제 위치와 노선도 위치 사이의 최소자승 유사변환(회전·축척·이동)을 구해 겹쳐 놓는다.
 * 그래서 역을 손으로 옮기거나 노선망이 바뀌어 배치가 달라져도 물은 역들과 같은 지리적 관계를 유지한다.
 * 노선도의 문법에 맞게 띠와 면의 가장자리를 단순화한 뒤 8방향으로 잇는다.
 */
import { DIAGRAM_WATER, type DiagramWaterData } from "../data/diagramWater.ts";
import type { MetroDiagramState } from "../ui/metroDiagramStateOwner.ts";
import { octilinearBends, type SchematicLayout, type SchematicPoint, type SchematicStation } from "./schematicLayout.ts";

export type DiagramWaterway = {
  /** 하천 띠: 화면 좌표 SVG 경로(중심선)와 두께(px) */
  bands: Array<{ name: string; path: string; width: number }>;
  /** 바다·호수 면: 화면 좌표 SVG 경로(짝홀 규칙, 섬은 구멍) */
  areas: Array<{ kind: "sea" | "lake"; path: string }>;
  /** 테마 수면 토큰 또는 고정 배경의 수면색 */
  color: string;
};

/** 하천 띠 두께(단계 1 큰 강·2 중간 하천·3 작은 하천). 배경 격자와 노선 사이에서 조용한 지리 문맥으로만 읽히는 크기. */
export const DIAGRAM_WATER_BAND_WIDTHS = { 1: 36, 2: 14, 3: 8 } as const;

/**
 * 배경별 수계 색(§12). 테마 연동은 `--map-water`, 고정 배경은 그 팔레트의 수면색을 쓴다.
 * 띠와 면이 겹치는 곳(합류점·하구)이 진해지지 않게 불투명한 색만 쓴다(청사진은 바탕 위 18% 수면색을 합성한 값).
 */
export const WATER_BAND_COLORS = { light: "#DCE7ED", dark: "#1F2B33", blueprint: "#254A65" } as const;

/** DOM이 없는 환경(테스트)에서 테마 연동 수면색의 기본값. 종이 테마 `--map-water`와 같은 값. */
const THEME_WATER_FALLBACK = { paper: "#C6D3D9", ink: "#1F2B33" } as const;

/** 단순화 허용치(칸 단위). 띠는 반 칸 남짓, 면은 조금 더 촘촘하게 둔다. */
const BAND_TOLERANCE = 0.35;
const AREA_TOLERANCE = 0.25;

/** 배경 선택에 맞는 수계 색. 앱 테마를 따를 때는 지도 수면 토큰(`--map-water`)을 읽는다. */
export function schematicWaterColor(background: MetroDiagramState["background"]): string {
  if (background === "light") return WATER_BAND_COLORS.light;
  if (background === "dark") return WATER_BAND_COLORS.dark;
  if (background === "blueprint") return WATER_BAND_COLORS.blueprint;
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return THEME_WATER_FALLBACK.paper;
  const root = document.documentElement;
  const token = getComputedStyle(root).getPropertyValue("--map-water").trim();
  if (token) return token;
  return root.dataset.theme === "ink" ? THEME_WATER_FALLBACK.ink : THEME_WATER_FALLBACK.paper;
}

type Box = { x: number; y: number; width: number; height: number };

/**
 * 도시 수역 데이터가 없거나 이를 맞출 역이 부족하면 수계를 표시하지 않는다.
 * clip을 주면 그 범위(화면 좌표)와 겹치지 않는 하천·면은 그리지 않는다(작은 노선망에서 도시 전체 물을 다 그리지 않게).
 */
export function buildSchematicWaterway(options: {
  cityId: string;
  layout: SchematicLayout;
  stations: readonly SchematicStation[];
  /** 1칸(역 간격)의 화면 크기 */
  unit: number;
  background: MetroDiagramState["background"];
  clip?: Box;
  /** 시험용 수역 데이터(기본은 도시 데이터) */
  data?: DiagramWaterData;
}): DiagramWaterway | null {
  // 도시 정체성은 제목이 아니라 저장된 도시 id로만 판단한다.
  const data = options.data ?? DIAGRAM_WATER[options.cityId];
  if (!data || options.stations.length === 0) return null;
  const latitude0 = options.stations.reduce((sum, station) => sum + station.geo[0], 0) / options.stations.length;
  const transform = fitLayoutTransform(options.layout, options.stations, latitude0);
  if (!transform) return null;

  const cosLatitude = Math.cos((latitude0 * Math.PI) / 180);
  const unit = options.unit;
  const toScreen = (flat: readonly number[]) => {
    const points: SchematicPoint[] = [];
    for (let index = 0; index + 1 < flat.length; index += 2) {
      const projected = project({ x: flat[index + 1] * 111_320 * cosLatitude, y: -flat[index] * 110_540 }, transform);
      points.push({ x: projected.x * unit, y: projected.y * unit });
    }
    return points;
  };
  const visible = (points: SchematicPoint[]) => !options.clip || boxesTouch(boundsOf(points), options.clip);

  const areas: DiagramWaterway["areas"] = [];
  for (const area of data.areas) {
    // 바다는 범위 경계로 닫은 여러 고리와 섬(구멍)으로 되어 있어 고리마다 보이는지 따로 본다.
    const parts = area.rings
      .map(toScreen)
      .filter(visible)
      .map((ring) => closedOctilinearPath(simplify(ring, AREA_TOLERANCE * unit, true)))
      .filter((part): part is string => part !== null);
    if (parts.length > 0) areas.push({ kind: area.kind, path: parts.join(" ") });
  }
  const bands: DiagramWaterway["bands"] = [];
  for (const river of data.rivers) {
    const points = toScreen(river.points);
    if (!visible(points)) continue;
    const path = octilinearPath(simplify(points, BAND_TOLERANCE * unit, false));
    if (path) bands.push({ name: river.name, path, width: DIAGRAM_WATER_BAND_WIDTHS[river.tier] });
  }
  if (areas.length === 0 && bands.length === 0) return null;
  return { bands, areas, color: schematicWaterColor(options.background) };
}

function boundsOf(points: SchematicPoint[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function boxesTouch(a: Box, b: Box) {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

/** Douglas–Peucker(화면 px). 닫힌 고리는 처음 점을 끝에 붙여 계산하고 다시 뗀다. */
function simplify(points: SchematicPoint[], tolerance: number, closed: boolean): SchematicPoint[] {
  const source = closed && points.length > 0 ? [...points, points[0]] : points;
  if (source.length <= 2) return points;
  const keep = new Uint8Array(source.length);
  keep[0] = 1;
  keep[source.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, source.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    const a = source[start];
    const b = source[end];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    let best = -1;
    let bestDistance = tolerance;
    for (let index = start + 1; index < end; index += 1) {
      const p = source[index];
      const distance = length < 1e-6 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length;
      if (distance > bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([start, best], [best, end]);
    }
  }
  const kept = source.filter((_, index) => keep[index]);
  return closed ? kept.slice(0, -1) : kept;
}

/** 면의 고리를 8방향으로 잇고 닫는다. 너무 작아 점처럼 보이는 고리는 뺀다. */
function closedOctilinearPath(ring: SchematicPoint[]): string | null {
  if (ring.length < 3) return null;
  const box = boundsOf(ring);
  if (box.width < 2 || box.height < 2) return null;
  const commands = [`M ${round(ring[0].x)} ${round(ring[0].y)}`];
  for (let index = 0; index < ring.length; index += 1) {
    const start = ring[index];
    const end = ring[(index + 1) % ring.length];
    for (const point of [...octilinearBends(start, end, { x: 1, y: 0 }), end]) commands.push(`L ${round(point.x)} ${round(point.y)}`);
  }
  commands.push("Z");
  return commands.join(" ");
}

export type Similarity = { a: number; b: number; tx: number; ty: number };

/**
 * 역의 실제 위치(위도 보정 평면)와 노선도 칸 좌표 사이의 유사변환.
 * q = (a·px - b·py + tx, b·px + a·py + ty). 회전·축척·이동을 함께 맞춘다.
 */
export function fitLayoutTransform(layout: SchematicLayout, stations: readonly SchematicStation[], latitude0: number): Similarity | null {
  const samples: Array<{ geo: [number, number]; layout: SchematicPoint }> = [];
  for (const station of stations) {
    const layoutPoint = layout.positions.get(station.id);
    if (layoutPoint) samples.push({ geo: station.geo, layout: layoutPoint });
  }
  if (samples.length < 2) return null;

  const cosLatitude = Math.cos((latitude0 * Math.PI) / 180);
  const pairs = samples.map((sample) => ({
    p: { x: sample.geo[1] * 111_320 * cosLatitude, y: -sample.geo[0] * 110_540 },
    q: sample.layout,
  }));
  const pMean = pairs.reduce((sum, pair) => ({ x: sum.x + pair.p.x, y: sum.y + pair.p.y }), { x: 0, y: 0 });
  pMean.x /= pairs.length;
  pMean.y /= pairs.length;
  const qMean = pairs.reduce((sum, pair) => ({ x: sum.x + pair.q.x, y: sum.y + pair.q.y }), { x: 0, y: 0 });
  qMean.x /= pairs.length;
  qMean.y /= pairs.length;

  let cross = 0;
  let turn = 0;
  let spread = 0;
  for (const { p, q } of pairs) {
    const px = p.x - pMean.x;
    const py = p.y - pMean.y;
    const qx = q.x - qMean.x;
    const qy = q.y - qMean.y;
    cross += px * qx + py * qy;
    turn += px * qy - py * qx;
    spread += px * px + py * py;
  }
  if (!(spread > 1e-9)) return null;
  const a = cross / spread;
  const b = turn / spread;
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.hypot(a, b) <= 0) return null;
  return {
    a,
    b,
    tx: qMean.x - (a * pMean.x - b * pMean.y),
    ty: qMean.y - (b * pMean.x + a * pMean.y),
  };
}

export function project(point: SchematicPoint, transform: Similarity): SchematicPoint {
  return {
    x: transform.a * point.x - transform.b * point.y + transform.tx,
    y: transform.b * point.x + transform.a * point.y + transform.ty,
  };
}

/** 기준점은 유지하면서 구간을 8방향으로 잇는다. 모서리의 둥글림은 밴드의 stroke-linejoin이 맡는다. */
function octilinearPath(points: SchematicPoint[]): string | null {
  const cleaned = points.filter((point, index) => index === 0 || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 0.5);
  if (cleaned.length < 2) return null;
  const commands = [`M ${round(cleaned[0].x)} ${round(cleaned[0].y)}`];
  for (let index = 0; index < cleaned.length - 1; index += 1) {
    const start = cleaned[index];
    const end = cleaned[index + 1];
    for (const point of [...octilinearBends(start, end, { x: 1, y: 0 }), end]) {
      commands.push(`L ${round(point.x)} ${round(point.y)}`);
    }
  }
  return commands.join(" ");
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}
