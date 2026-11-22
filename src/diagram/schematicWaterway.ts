/**
 * 자동 노선도의 수계(물) 표현.
 *
 * 서울 노선도에만 한강을 놓는다. 기준선은 실제 한강 중심선을 단순화한 [위도, 경도] 목록이고,
 * 배치와 같은 위도 보정 평면으로 옮긴 뒤 지도에 놓인 역들의 실제 위치와 노선도 위치 사이의
 * 최소자승 유사변환(회전·축척·이동)을 구해 겹쳐 놓는다. 그래서 역을 손으로 옮기거나 노선망이
 * 바뀌어 배치가 달라져도 강은 역들과 같은 지리적 관계를 유지한다.
 *
 * 다른 도시에는 이 기준선을 쓰지 않는다. 부산·대전·광주 등은 강 이름과 기준선이 없으므로
 * 강을 그리지 않는다(도시별 수계 기준선을 추가할 때까지의 한계).
 */
import type { MetroDiagramState } from "../ui/metroDiagramStateOwner.ts";
import { octilinearBends, type SchematicLayout, type SchematicPoint, type SchematicStation } from "./schematicLayout.ts";

export type DiagramWaterway = {
  /** 화면 좌표 SVG 경로(둥근 띠의 중심선) */
  path: string;
  /** 띠 두께(px, 32–40) */
  width: number;
  /** 테마 수면 토큰 또는 고정 배경의 수면색 */
  color: string;
};

/** 노선도 수계 띠 두께. 배경 격자와 노선 사이에서 조용한 지리 문맥으로만 읽히는 크기. */
export const DIAGRAM_WATER_BAND_WIDTH = 36;

/** 배경별 수계 색(§12). 테마 연동은 `--map-water`, 고정 배경은 그 팔레트의 수면색을 쓴다. */
export const WATER_BAND_COLORS = { light: "#DCE7ED", dark: "#1F2B33", blueprint: "rgba(158, 208, 235, 0.18)" } as const;

/** DOM이 없는 환경(테스트)에서 테마 연동 수면색의 기본값. 종이 테마 `--map-water`와 같은 값. */
const THEME_WATER_FALLBACK = { paper: "#C6D3D9", ink: "#1F2B33" } as const;

/**
 * 서울 한강 중심선(서→동, 팔당댐까지 단순화). 실제 지형을 그대로 측량한 값이 아니라,
 * 역 배치 위에 조용한 지리 문맥을 놓기 위한 참조선이다.
 * 앵커(독립 지도): 양화대교·반포대교·한남대교·청담대교·잠실대교·올림픽대교·천호/광진대교·
 * 구리암사대교·고덕토평대교·강동대교·미사대교·팔당대교·팔당댐.
 * 좌표는 OSM/Nominatim과 Mapcarta(강동대교 37.57753,127.16174 · 고덕토평대교 37.57228,127.14757)에서 확인했다.
 */
export const HAN_RIVER_REFERENCE: ReadonlyArray<readonly [number, number]> = [
  [37.665, 126.53],
  [37.625, 126.6],
  [37.598, 126.67],
  [37.585, 126.745],
  [37.575, 126.8],
  [37.558, 126.85],
  [37.543, 126.9],
  [37.538, 126.927],
  [37.535, 126.945],
  [37.527, 126.955],
  [37.518, 126.964],
  [37.513, 126.98],
  [37.515, 126.995],
  [37.527, 127.003],
  [37.528, 127.03],
  [37.5238, 127.0921],
  [37.5343, 127.1036],
  [37.5425, 127.1135],
  [37.5691, 127.1319],
  [37.5723, 127.1476],
  [37.5775, 127.1617],
  [37.5859, 127.1976],
  [37.5453, 127.2368],
  [37.5266, 127.2793],
];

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

/**
 * 서울 노선도에 놓을 한강 띠. 다른 도시이거나 역이 2개 미만이라 유사변환을 구할 수 없으면 null.
 */
export function buildSchematicWaterway(options: {
  cityId: string;
  layout: SchematicLayout;
  stations: readonly SchematicStation[];
  /** 1칸(역 간격)의 화면 크기 */
  unit: number;
  background: MetroDiagramState["background"];
}): DiagramWaterway | null {
  // 도시 정체성은 제목이 아니라 저장된 도시 id로만 판단한다.
  if (options.cityId !== "seoul") return null;
  const latitude0 = options.stations.reduce((sum, station) => sum + station.geo[0], 0) / options.stations.length;
  const transform = fitLayoutTransform(options.layout, options.stations, latitude0);
  if (!transform) return null;

  const cosLatitude = Math.cos((latitude0 * Math.PI) / 180);
  const points = HAN_RIVER_REFERENCE.map(([lat, lng]) => {
    const projected = project({ x: lng * 111_320 * cosLatitude, y: -lat * 110_540 }, transform);
    return { x: projected.x * options.unit, y: projected.y * options.unit };
  });
  const path = octilinearPath(points);
  if (!path) return null;
  return { path, width: DIAGRAM_WATER_BAND_WIDTH, color: schematicWaterColor(options.background) };
}

type Similarity = { a: number; b: number; tx: number; ty: number };

/**
 * 역의 실제 위치(위도 보정 평면)와 노선도 칸 좌표 사이의 유사변환.
 * q = (a·px - b·py + tx, b·px + a·py + ty). 회전·축척·이동을 함께 맞춘다.
 */
function fitLayoutTransform(layout: SchematicLayout, stations: readonly SchematicStation[], latitude0: number): Similarity | null {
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

function project(point: SchematicPoint, transform: Similarity): SchematicPoint {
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
