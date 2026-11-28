/**
 * 자동 노선도 그리기 (DESIGN_SYSTEM §11 역 기호, §12 노선도)
 *
 * schematicLayout의 단위 좌표를 받아 SVG 조각을 만든다. 지도와 같은 기호를 쓴다.
 * - 노선: 노선 색 굵은 선 + 바탕색 테두리. 여러 노선이 함께 지나는 구간은 나란히(겹치지 않게) 그린다.
 *   실제로 꺾이는 모서리는 10px 2차 베지어로 둥글게 잇고, casing과 색 경로는 같은 path를 쓴다.
 * - 일반역: 바탕색 원 + 노선 색 테두리. 환승역: 바탕색 캡슐(평행) 또는 원(교차) + 먹 테두리.
 * - 급행 정차역: 역 기호 안에 먹 점. 공사 중 노선: 점선.
 * - 종착역: 역명 굵게 + 노선 끝 바깥쪽에 노선 기호(정사각형, 번호).
 * - 역명: 바탕색 테두리 글자. 선·역·다른 역명과 겹치지 않는 자리를 고른다.
 */
import { octilinearBendOptions, octilinearBends, type SchematicEdge, type SchematicLayout, type SchematicLine, type SchematicPoint, type SchematicStation } from "./schematicLayout.ts";
import { transferStationShape, transferStationShapeReachFrom, type TransferStationLine, type TransferStationShape } from "./transferStationShape.ts";

export type SchematicTheme = {
  background: string;
  surface: string;
  ink: string;
  muted: string;
  halo: string;
  grid?: string;
};

export type SchematicLabelSide = "e" | "w" | "n" | "s" | "ne" | "nw" | "se" | "sw";

export type SchematicServiceTrain = {
  routeId: string;
  /** 직통 운행 계통이 지나는 모든 노선. 역 쌍을 포함한 경로를 여기서 찾는다. */
  routeIds?: readonly string[];
  fromNodeId: string;
  toNodeId: string;
  /** fromNodeId→toNodeId 사이 위치(0~1). 두 역이 같으면 역 위에 선다. */
  fraction: number;
  forward: boolean;
  crowded?: boolean;
};

export type SchematicEditOptions = {
  /** 편집 모드인지(끌기 안내·고정 표식·이름 위치를 적용한다) */
  active?: boolean;
  /** 지금 고른 역(연한 파란 고리) */
  selectedId?: string | null;
  /** 손으로 옮긴 역(편집 모드에서 작은 먹 사각형) */
  pinnedIds?: ReadonlySet<string>;
  labelSides?: Record<string, SchematicLabelSide>;
};

export type SchematicRenderOptions = {
  /** 구간 1칸의 화면 크기 */
  unit: number;
  showNames: boolean;
  /** 손으로 옮기는 중인 역의 임시 위치(단위 좌표) */
  override?: { id: string; point: SchematicPoint } | null;
  /** 편집 모드 표시(선택 고리·고정 표식·역 이름 위치) */
  edit?: SchematicEditOptions;
  /** 구간별 혼잡도(키는 정렬한 `a|b`) */
  congestion?: { edgeCrowding: ReadonlyMap<string, number> };
  /** 누르면 흐리게 한 노선(숨기지 않는다) */
  dimmedLineIds?: ReadonlySet<string>;
  /** 수요 보기의 역 원 크기(값은 하루 이용 수요) */
  demand?: { values: ReadonlyMap<string, number>; trends?: ReadonlyMap<string, "rising" | "falling" | "stable"> };
  /** 운행 보기의 열차 위치(실제 선로 진행률을 역-역 구간 위치로 바꾼 값) */
  service?: { trains: ReadonlyArray<SchematicServiceTrain> };
  /** 수요·운행 보기에서 노선을 낮은 대비로 둔다(숨기지 않는다). */
  lineOpacity?: number;
  /** false면 역 기호를 포커스·클릭 대상이 아닌 그림으로 그린다(내보내기 미리보기·파일). */
  interactive?: boolean;
};

export type SchematicRenderResult = {
  routes: string;
  stations: string;
  labels: string;
  trains: string;
  /** 그린 내용의 범위(화면 좌표) */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** 역 중심(화면 좌표), 손으로 옮기기·공유에 쓴다 */
  stationPoints: Map<string, SchematicPoint>;
  /** 구간마다 실제로 그린 8방향 꺾임 모서리(화면 좌표, edge.a→edge.b 순서). 열차를 같은 선 위에 놓는 데 쓴다. */
  edgeBends: ReadonlyMap<string, SchematicPoint[]>;
};

const LABEL_SIDE_INDEX: Record<SchematicLabelSide, number> = { e: 0, w: 1, n: 2, s: 3, ne: 4, nw: 5, se: 6, sw: 7 };
const CONGESTION_DANGER = "#C8242C";

type Box = { x: number; y: number; width: number; height: number };
/** width: 실제로 그린 선 굵기(테두리 포함). 혼잡 보기에서는 구간마다 굵기가 달라 역 이름이 그만큼 비켜 가야 한다. */
type Segment = { a: SchematicPoint; b: SchematicPoint; width?: number };

const LINE_WIDTH = 9;
const LINE_GAP = 11;
const CASING = 4;
/** 노선이 실제로 꺾이는 모서리의 둥글림(px). 8–12 범위의 기본값 */
const ROUTE_FILLET = 10;
/** 두 방향의 외적(sin)이 이보다 작으면 곧은 선으로 보고 둥글리지 않는다 */
const FILLET_CROSS_THRESHOLD = 1e-4;
/** 모서리가 한 구간에서 먹을 수 있는 비율. 양끝 모서리가 구간을 나눠 가져도 서로 넘치지 않는다 */
const FILLET_SEGMENT_SHARE = 0.4;

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function luminance(hex: string) {
  const match = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!match) return 0.2;
  const value = Number.parseInt(match[1], 16);
  const channel = (raw: number) => {
    const normalized = raw / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((value >> 16) & 255) + 0.7152 * channel((value >> 8) & 255) + 0.0722 * channel(value & 255);
}

/** 정규화한 법선(a→b 기준 왼쪽) */
function normalOf(direction: SchematicPoint) {
  const length = Math.hypot(direction.x, direction.y) || 1;
  return { x: -direction.y / length, y: direction.x / length };
}

/** 직선 p1p2와 q1q2의 교점(평행하면 null) */
function intersectLines(p1: SchematicPoint, p2: SchematicPoint, q1: SchematicPoint, q2: SchematicPoint): SchematicPoint | null {
  const rx = p2.x - p1.x;
  const ry = p2.y - p1.y;
  const sx = q2.x - q1.x;
  const sy = q2.y - q1.y;
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-6) return null;
  const t = ((q1.x - p1.x) * sy - (q1.y - p1.y) * sx) / denominator;
  return { x: p1.x + rx * t, y: p1.y + ry * t };
}

/**
 * 노선 중심선 점들로 path d를 만든다. 실제로 꺾이는 모서리만 2차 베지어로 둥글게 잇는다.
 * - 양 방향 단위 벡터의 외적(sin)이 1e-4보다 작으면 곧은 선이라 그대로 잇는다(곧은 구간은 곧게 남는다).
 * - 둥글림은 인접 구간 중 짧은 쪽의 40%까지만 쓴다(구간이 짧아도 두 모서리가 겹치지 않는다).
 * - 길이 0인 구간(같은 자리에 겹친 점)은 방향이 없으므로 꺾임 계산에서 뺀다. 겹친 점이 꺾임을 가리지 않는다.
 * - 곡선이 하나도 없으면 예전과 똑같은 1자리 문자열을 쓴다(곧은 경로의 출력이 바뀌지 않는다).
 * - 곡선이 있으면 모든 점을 값 그대로 적는다. 자리수를 섞으면 짧게 적은 끝점과 길게 적은 둥글림 점이 어긋나 선이 되돌아간다.
 * - 경로 양 끝은 그대로 두어 종착 표지·끊긴 구간의 방향이 바뀌지 않는다.
 */
function routePathData(points: SchematicPoint[]) {
  // 겹친 점은 꺾임을 찾을 때만 빼고 본다. 꺾임은 이 점들로만 계산하므로 겹친 점 뒤에서도 모서리를 놓치지 않는다.
  const vertices = points.filter((point, index) => {
    const previous = points[index - 1];
    return !previous || point.x !== previous.x || point.y !== previous.y;
  });
  /** 꺾이는 자리마다 둥글림이 시작·끝나는 점. 곧게 이어지는 자리는 null */
  const corners: Array<{ entry: SchematicPoint; exit: SchematicPoint } | null> = [];
  for (let index = 1; index < vertices.length - 1; index += 1) {
    const previous = vertices[index - 1];
    const corner = vertices[index];
    const next = vertices[index + 1];
    const inLength = Math.hypot(corner.x - previous.x, corner.y - previous.y);
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y);
    const inUnit = { x: (corner.x - previous.x) / inLength, y: (corner.y - previous.y) / inLength };
    const outUnit = { x: (next.x - corner.x) / outLength, y: (next.y - corner.y) / outLength };
    const cross = inUnit.x * outUnit.y - inUnit.y * outUnit.x;
    const tangent = Math.min(ROUTE_FILLET, Math.min(inLength, outLength) * FILLET_SEGMENT_SHARE);
    corners.push(Math.abs(cross) < FILLET_CROSS_THRESHOLD
      ? null
      : {
          entry: { x: corner.x - inUnit.x * tangent, y: corner.y - inUnit.y * tangent },
          exit: { x: corner.x + outUnit.x * tangent, y: corner.y + outUnit.y * tangent },
        });
  }
  // 곡선이 없는 경로는 겹친 점까지 그대로 적어 예전 문자열과 같게 둔다.
  if (!corners.some(Boolean)) return `M ${points.map((point) => `${round(point.x)} ${round(point.y)}`).join(" L ")}`;
  // 곡선이 있으면 겹친 점을 뺀 점들을 모두 같은 정밀도(값 그대로)로 적는다.
  const at = (point: SchematicPoint) => `${point.x} ${point.y}`;
  const parts = [`M ${at(vertices[0])}`];
  for (let index = 1; index < vertices.length - 1; index += 1) {
    const corner = corners[index - 1];
    if (corner) {
      parts.push(`L ${at(corner.entry)}`);
      parts.push(`Q ${at(vertices[index])} ${at(corner.exit)}`);
    } else parts.push(`L ${at(vertices[index])}`);
  }
  parts.push(`L ${at(vertices[vertices.length - 1])}`);
  return parts.join(" ");
}

function boxesOverlap(a: Box, b: Box) {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}

function segmentHitsBox(segment: Segment, box: Box) {
  // 선분 양끝 또는 선분과 상자 네 변의 교차로 판정(선 굵기만큼 상자를 넓힌다)
  const pad = (segment.width ?? LINE_WIDTH) / 2 + 2;
  const expanded = { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
  const inside = (point: SchematicPoint) => point.x >= expanded.x && point.x <= expanded.x + expanded.width && point.y >= expanded.y && point.y <= expanded.y + expanded.height;
  if (inside(segment.a) || inside(segment.b)) return true;
  const corners = [
    { x: expanded.x, y: expanded.y },
    { x: expanded.x + expanded.width, y: expanded.y },
    { x: expanded.x + expanded.width, y: expanded.y + expanded.height },
    { x: expanded.x, y: expanded.y + expanded.height },
  ];
  const cross = (o: SchematicPoint, p: SchematicPoint, q: SchematicPoint) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  for (let index = 0; index < 4; index += 1) {
    const c = corners[index];
    const d = corners[(index + 1) % 4];
    const d1 = cross(c, d, segment.a);
    const d2 = cross(c, d, segment.b);
    const d3 = cross(segment.a, segment.b, c);
    const d4 = cross(segment.a, segment.b, d);
    if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  }
  return false;
}

/** 글자 폭 추정(한글은 글자 크기와 거의 같고, 숫자·영문은 좁다) */
function textWidth(text: string, size: number) {
  return Array.from(text).reduce((sum, char) => sum + (/[ㄱ-힝]/.test(char) ? size * 0.98 : /[A-Z0-9]/.test(char) ? size * 0.62 : size * 0.52), 0);
}

export function renderSchematic(
  layout: SchematicLayout,
  stations: SchematicStation[],
  lines: SchematicLine[],
  theme: SchematicTheme,
  options: SchematicRenderOptions,
): SchematicRenderResult {
  const stationById = new Map(stations.map((station) => [station.id, station]));
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const unit = options.unit;
  const center = new Map<string, SchematicPoint>();
  for (const [id, point] of layout.positions) {
    const source = options.override?.id === id ? options.override.point : point;
    center.set(id, { x: source.x * unit, y: source.y * unit });
  }
  const edgeById = new Map(layout.edges.map((edge) => [edge.id, edge]));
  const edgeOf = (from: string, to: string) => edgeById.get(from < to ? `${from}|${to}` : `${to}|${from}`);
  const stationPairKey = (left: string, right: string) => (left < right ? `${left}|${right}` : `${right}|${left}`);

  // 꺾임점(bend:)으로 나뉜 그리기 구간을 실제 역-역 구간에 되돌린다.
  // 혼잡도는 역-역 구간 단위로 오므로, 역 A→꺾임→역 B 조각도 A|B 혼잡도를 찾아야 한다.
  const edgeStationPair = new Map<string, string>();
  for (const paths of layout.linePaths.values()) {
    for (const path of paths) {
      let fromStation: string | null = null;
      for (let index = 1; index < path.length; index += 1) {
        const from = path[index - 1];
        const to = path[index];
        if (!layout.bendIds.has(from)) fromStation = from;
        let toStation: string | null = layout.bendIds.has(to) ? null : to;
        if (!toStation) {
          for (let ahead = index + 1; ahead < path.length; ahead += 1) {
            if (layout.bendIds.has(path[ahead])) continue;
            toStation = path[ahead];
            break;
          }
        }
        const edge = edgeOf(from, to);
        if (edge && fromStation && toStation && fromStation !== toStation) {
          edgeStationPair.set(edge.id, stationPairKey(fromStation, toStation));
        }
      }
    }
  }

  const congestionWidth = (line: SchematicLine, edge: SchematicEdge) => {
    if (!options.congestion || line.status === "building") return LINE_WIDTH;
    const key = edgeStationPair.get(edge.id) ?? edge.id;
    const crowding = options.congestion.edgeCrowding.get(key);
    return crowding === undefined ? LINE_WIDTH : 4 + Math.min(1.8, Math.max(0, crowding)) * 9;
  };

  /** 이 구간에서 노선이 차지하는 나란한 자리(법선 방향 거리, a→b 기준) */
  const offsetFor = (edge: SchematicEdge, lineId: string) => {
    const index = edge.lineIds.indexOf(lineId);
    if (!options.congestion) return (index - (edge.lineIds.length - 1) / 2) * LINE_GAP;
    // 혼잡 보기는 선 굵기가 달라지므로, 케이싱까지 포함한 폭으로 간격을 벌려 같은 회랑의 노선이 겹치지 않게 한다.
    const extents = edge.lineIds.map((id) => {
      const line = lineById.get(id);
      const width = line ? congestionWidth(line, edge) : LINE_WIDTH;
      return (width + CASING * 2) / 2 + 1;
    });
    const total = extents.reduce((sum, value) => sum + value, 0) * 2;
    let cursor = -total / 2;
    for (let position = 0; position < index; position += 1) cursor += extents[position] * 2;
    return cursor + extents[index];
  };

  // 8방향이 아닌 구간은 한 번 꺾어 그린다. 꺾는 방법 두 가지 중, 양끝 역에서 다른 구간이 이미 쓰는
  // 방향으로 나가지 않는 쪽을 고른다(같은 방향으로 나가면 다른 노선과 겹쳐 하나처럼 보인다).
  const directionKey = (from: SchematicPoint, to: SchematicPoint) => `${Math.sign(Math.round(to.x - from.x))},${Math.sign(Math.round(to.y - from.y))}`;
  const usedDirections = new Map<string, Set<string>>();
  const useDirection = (node: string, key: string) => {
    const set = usedDirections.get(node) ?? new Set<string>();
    set.add(key);
    usedDirections.set(node, set);
  };
  const edgeBends = new Map<string, SchematicPoint[]>();
  const kinked: SchematicEdge[] = [];
  for (const edge of layout.edges) {
    const pa = center.get(edge.a)!;
    const pb = center.get(edge.b)!;
    const options = octilinearBendOptions(pa, pb);
    if (options.length === 1) {
      edgeBends.set(edge.id, []);
      useDirection(edge.a, directionKey(pa, pb));
      useDirection(edge.b, directionKey(pb, pa));
    } else kinked.push(edge);
  }
  for (const edge of kinked) {
    const pa = center.get(edge.a)!;
    const pb = center.get(edge.b)!;
    const preferred = octilinearBends(pa, pb, edge.direction);
    const options = octilinearBendOptions(pa, pb).sort((left, right) => {
      const conflicts = (bends: SchematicPoint[]) =>
        Number(usedDirections.get(edge.a)?.has(directionKey(pa, bends[0])) ?? false)
        + Number(usedDirections.get(edge.b)?.has(directionKey(pb, bends[bends.length - 1])) ?? false);
      const same = (bends: SchematicPoint[]) => (bends[0].x === preferred[0].x && bends[0].y === preferred[0].y ? 0 : 1);
      return conflicts(left) - conflicts(right) || same(left) - same(right);
    });
    const bends = options[0];
    edgeBends.set(edge.id, bends);
    useDirection(edge.a, directionKey(pa, bends[0]));
    useDirection(edge.b, directionKey(pb, bends[bends.length - 1]));
  }

  /** 구간을 그리는 중심선 점들(꺾임 포함, 순서 from→to) */
  const centerPolyline = (from: string, edge: SchematicEdge) => {
    const pa = center.get(edge.a)!;
    const pb = center.get(edge.b)!;
    const points = [pa, ...(edgeBends.get(edge.id) ?? octilinearBends(pa, pb, edge.direction)), pb];
    return from === edge.a ? points : [...points].reverse();
  };

  // ----- 노선 -----
  const segmentsForLabels: Segment[] = [];
  const stationAnchors = new Map<string, TransferStationLine[]>();
  const rememberStationPoint = (stationId: string, lineId: string, point: SchematicPoint, adjacent: SchematicPoint) => {
    // 역에 닿는 선로 조각마다 하나씩 남긴다. 같은 노선이라도 공유 구간과 단독 구간의
    // 오프셋이 다르면 역에서 중심이 바뀌므로, 먼저 온 하나만 남기면 경로 방향에 따라
    // 표식이 달라진다. 방향도 이 조각의 실제 접선 방향을 그대로 쓴다.
    const anchors = stationAnchors.get(stationId) ?? [];
    anchors.push({ id: lineId, point, direction: { x: adjacent.x - point.x, y: adjacent.y - point.y } });
    stationAnchors.set(stationId, anchors);
  };
  const terminalEnds: Array<{ lineId: string; stationId: string; outward: SchematicPoint; point: SchematicPoint }> = [];
  const casingPaths: string[] = [];
  const colorPaths: string[] = [];
  const orderedLines = [...lines].filter((line) => layout.linePaths.has(line.id)).sort((left, right) => (layout.lineOrder.get(left.id) ?? 0) - (layout.lineOrder.get(right.id) ?? 0));
  for (const line of orderedLines) {
    const lineDimmed = options.dimmedLineIds?.has(line.id) ?? false;
    const lineOpacity = lineDimmed ? 0.18 : options.lineOpacity ?? 1;
    for (const path of layout.linePaths.get(line.id) ?? []) {
      const points: SchematicPoint[] = [];
      const pieces: Array<{ key: string; crowding?: number; width: number; points: SchematicPoint[] }> = [];
      for (let index = 1; index < path.length; index += 1) {
        const from = path[index - 1];
        const to = path[index];
        const edge = edgeOf(from, to);
        if (!edge) continue;
        const offset = offsetFor(edge, line.id);
        const polyline = centerPolyline(from, edge);
        const shifted: SchematicPoint[] = [];
        for (let k = 0; k < polyline.length; k += 1) {
          // 꺾인 구간은 조각마다 자기 법선으로, 조각 사이 점은 두 법선의 평균(miter)으로 민다. 법선은 a→b 기준이라 방향을 맞춘다.
          const forward = from === edge.a;
          const segmentNormal = (start: SchematicPoint, end: SchematicPoint) => {
            const n = normalOf({ x: end.x - start.x, y: end.y - start.y });
            return forward ? n : { x: -n.x, y: -n.y };
          };
          const previousNormal = k > 0 ? segmentNormal(polyline[k - 1], polyline[k]) : null;
          const nextNormal = k < polyline.length - 1 ? segmentNormal(polyline[k], polyline[k + 1]) : null;
          let n = previousNormal ?? nextNormal!;
          if (previousNormal && nextNormal) {
            const sum = { x: previousNormal.x + nextNormal.x, y: previousNormal.y + nextNormal.y };
            const dot = previousNormal.x * nextNormal.x + previousNormal.y * nextNormal.y;
            const factor = 1 / Math.max(0.5, 1 + dot);
            n = { x: sum.x * factor, y: sum.y * factor };
          }
          shifted.push({ x: polyline[k].x + n.x * offset, y: polyline[k].y + n.y * offset });
        }
        rememberStationPoint(from, line.id, shifted[0], shifted[1]);
        rememberStationPoint(to, line.id, shifted[shifted.length - 1], shifted[shifted.length - 2]);
        const drawnWidth = options.congestion ? congestionWidth(line, edge) + CASING * 2 : LINE_WIDTH;
        for (let k = 1; k < shifted.length; k += 1) segmentsForLabels.push({ a: shifted[k - 1], b: shifted[k], width: drawnWidth });
        if (options.congestion) {
          // 같은 역-역 구간의 꺾임 조각은 하나의 path로 이어 그린다(꺾임마다 butt 캡이 생겨 선이 끊겨 보이지 않게).
          const key = edgeStationPair.get(edge.id) ?? edge.id;
          const crowding = line.status === "building" ? undefined : options.congestion.edgeCrowding.get(key);
          const lastPiece = pieces.at(-1);
          if (lastPiece && lastPiece.key === key) {
            const lastPoint = lastPiece.points[lastPiece.points.length - 1];
            if (lastPoint.x === shifted[0].x && lastPoint.y === shifted[0].y) lastPiece.points.push(...shifted.slice(1));
            else {
              const corner = layout.bendIds.has(from) && lastPiece.points.length >= 2 && shifted.length >= 2
                ? intersectLines(lastPiece.points[lastPiece.points.length - 2], lastPoint, shifted[0], shifted[1])
                : null;
              if (corner) {
                lastPiece.points[lastPiece.points.length - 1] = corner;
                lastPiece.points.push(...shifted.slice(1));
              } else lastPiece.points.push(...shifted);
            }
          } else {
            pieces.push({ key, crowding, width: congestionWidth(line, edge), points: [...shifted] });
          }
        }
        const last = points[points.length - 1];
        if (points.length === 0) points.push(...shifted);
        else if (last.x === shifted[0].x && last.y === shifted[0].y) points.push(...shifted.slice(1));
        else {
          // 실제 선형의 꺾임점에서는 나란히 민 두 조각을 모서리에서 이어 붙인다(역 기호가 없어 끊김이 보인다).
          const corner = layout.bendIds.has(from) && points.length >= 2 && shifted.length >= 2
            ? intersectLines(points[points.length - 2], last, shifted[0], shifted[1])
            : null;
          if (corner) {
            points[points.length - 1] = corner;
            points.push(...shifted.slice(1));
          } else points.push(...shifted);
        }
      }
      if (points.length < 2) continue;
      const dash = line.status === "building" ? ` stroke-dasharray="14 8"` : "";
      if (options.congestion) {
        // 케이싱을 모두 먼저 깔고 색은 나중에 그린다. 한 구간씩 케이싱+색을 묶으면 뒤 노선의 케이싱이
        // 앞 노선의 색을 덮어 같은 회랑에서 색이 사라진다. 정원 초과는 같은 굵기의 빨간 점선 케이싱을
        // 표면 케이싱 위에 겹쳐, 색만으로 구분하지 않게 한다.
        for (const piece of pieces) {
          if (piece.points.length < 2) continue;
          const segment = routePathData(piece.points);
          const over = piece.crowding !== undefined && piece.crowding >= 1;
          const data = piece.crowding === undefined ? "" : ` data-crowding="${Math.round(piece.crowding * 100)}"`;
          casingPaths.push(`<path d="${segment}" fill="none" stroke="${theme.background}" stroke-width="${round(piece.width + CASING * 2)}" stroke-linecap="butt" stroke-linejoin="round" opacity="${lineOpacity}"/>`);
          if (over) casingPaths.push(`<path d="${segment}" fill="none" stroke="${CONGESTION_DANGER}" stroke-width="${round(piece.width + CASING * 2)}" stroke-dasharray="5 3" stroke-linecap="butt" stroke-linejoin="round" opacity="${lineOpacity}"/>`);
          colorPaths.push(`<path class="diagram-route" data-route-id="${escapeXml(line.id)}"${data} d="${segment}" fill="none" stroke="${escapeXml(line.color)}" stroke-width="${round(piece.width)}" stroke-linecap="butt" stroke-linejoin="round"${dash} opacity="${lineOpacity}"/>`);
        }
      } else {
        const d = routePathData(points);
        // casing과 색 경로는 같은 d를 쓴다(둥글림·끊김 자리가 어긋나면 테두리가 삐져나온다).
        casingPaths.push(`<path d="${d}" fill="none" stroke="${theme.background}" stroke-width="${LINE_WIDTH + CASING * 2}" stroke-linecap="round" stroke-linejoin="round" opacity="${lineOpacity}"/>`);
        colorPaths.push(`<path class="diagram-route" data-route-id="${escapeXml(line.id)}" d="${d}" fill="none" stroke="${escapeXml(line.color)}" stroke-width="${LINE_WIDTH}" stroke-linecap="butt" stroke-linejoin="round"${dash} opacity="${lineOpacity}"/>`);
      }
      // 종착역(경로 양끝): 바깥쪽 방향으로 노선 기호를 둔다.
      const ends: Array<[number, number]> = [[0, 1], [points.length - 1, points.length - 2]];
      for (const [endIndex, innerIndex] of ends) {
        const stationId = endIndex === 0 ? path[0] : path[path.length - 1];
        const end = points[endIndex];
        const inner = points[innerIndex];
        const length = Math.hypot(end.x - inner.x, end.y - inner.y) || 1;
        terminalEnds.push({ lineId: line.id, stationId, outward: { x: (end.x - inner.x) / length, y: (end.y - inner.y) / length }, point: end });
      }
    }
  }
  // 분기 끝이 다른 노선·같은 노선 경로가 이어지는 역이면 종착이 아니다.
  const lineStationDegree = new Map<string, number>();
  for (const line of orderedLines) {
    for (const path of layout.linePaths.get(line.id) ?? []) {
      path.forEach((stationId, index) => {
        const key = `${line.id}|${stationId}`;
        const degree = (index > 0 ? 1 : 0) + (index < path.length - 1 ? 1 : 0);
        lineStationDegree.set(key, (lineStationDegree.get(key) ?? 0) + degree);
      });
    }
  }
  const terminals = terminalEnds.filter((end) => (lineStationDegree.get(`${end.lineId}|${end.stationId}`) ?? 0) <= 1);
  const terminalStationIds = new Set(terminals.map((end) => end.stationId));

  // ----- 역 -----
  const stationSymbols: string[] = [];
  const obstacles: Box[] = [];
  const stationPoints = new Map<string, SchematicPoint>();
  const stationRadius = new Map<string, number>();
  const transferShapes = new Map<string, TransferStationShape>();
  // 끄는 동안 원래 자리(점선 원)와 8방향 안내선을 함께 보여, 손을 떼면 어디로 돌아가는지 알 수 있게 한다.
  if (options.edit?.active && options.override) {
    const stationId = options.override.id;
    const original = layout.positions.get(stationId);
    const current = center.get(stationId);
    if (original && current) {
      const origin = { x: original.x * unit, y: original.y * unit };
      stationSymbols.push(`<g class="diagram-drag-guides" pointer-events="none">`);
      for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]) {
        stationSymbols.push(`<path d="M ${round(current.x)} ${round(current.y)} l ${dx * unit * 1.5} ${dy * unit * 1.5}" fill="none" stroke="#1D5FC2" stroke-width="1.5" stroke-dasharray="4 4"/>`);
      }
      stationSymbols.push(`<circle cx="${round(origin.x)}" cy="${round(origin.y)}" r="8" fill="none" stroke="${theme.muted}" stroke-width="2" stroke-dasharray="3 3"/>`);
      stationSymbols.push(`</g>`);
    }
  }
  for (const [stationId] of layout.positions) {
    const station = stationById.get(stationId);
    if (!station) continue;
    const anchors = stationAnchors.get(stationId) ?? [];
    const lineIds = new Set(anchors.map((anchor) => anchor.id));
    const transfer = station.transfer || lineIds.size > 1;
    let point = center.get(stationId)!;
    let radius = 7;
    let symbol: string;
    if (transfer) {
      const shape = transferStationShape({ center: point, lines: anchors, surface: theme.surface, ink: theme.ink });
      transferShapes.set(stationId, shape);
      // 역 중심·급행 점·레이블은 배치가 정한 논리 역 중심에 두고, 캡슐/원 기하는 표식만 쓴다.
      // 선로 중심이 비대칭이어도 경로 방향에 따라 역의 정체성이 움직이지 않는다.
      radius = shape.kind === "capsule" ? shape.halfLength : shape.radius;
      symbol = shape.svg;
    } else {
      const anchor = anchors[0];
      point = anchor?.point ?? point;
      const color = (anchor && lineById.get(anchor.id)?.color) ?? theme.ink;
      symbol = `<circle cx="${round(point.x)}" cy="${round(point.y)}" r="${radius}" fill="${theme.surface}" stroke="${escapeXml(color)}" stroke-width="3"/>`;
    }
    const demand = options.demand?.values.get(stationId);
    if (demand !== undefined && demand > 0) {
      // 실제 하루 이용 수요의 제곱근으로 원을 키운다(면적이 수요에 비례하고, 작은 역도 보인다).
      const demandRadius = Math.min(30, 4 + Math.sqrt(demand) / 18);
      const trend = options.demand?.trends?.get(stationId);
      // 증감은 원 테두리 색으로 보인다(원 옆에 ▲▼를 띄우면 역 이름과 겹친다).
      const ring = trend === "rising" ? "#1D7F47" : trend === "falling" ? "#C8242C" : theme.ink;
      const ringWidth = trend === "rising" || trend === "falling" ? 3 : 1.5;
      stationSymbols.push(`<circle class="diagram-demand${trend && trend !== "stable" ? ` diagram-demand--${trend}` : ""}" cx="${round(point.x)}" cy="${round(point.y)}" r="${round(demandRadius)}" fill="rgba(21,23,26,.12)" stroke="${ring}" stroke-width="${ringWidth}" pointer-events="none"/>`);
      obstacles.push({ x: point.x - demandRadius, y: point.y - demandRadius, width: demandRadius * 2, height: demandRadius * 2 });
    }
    const express = station.express ? `<circle cx="${round(point.x)}" cy="${round(point.y)}" r="3" fill="${theme.ink}"/>` : "";
    const interactive = options.interactive !== false;
    stationSymbols.push(`<g class="diagram-station" data-station-id="${escapeXml(stationId)}"${interactive ? ` role="button" tabindex="0" aria-label="${escapeXml(station.name)} ${options.edit?.active ? "위치 조정" : "역 정보"}"` : ""}>${symbol}${express}</g>`);
    stationPoints.set(stationId, point);
    stationRadius.set(stationId, radius);
    if (options.edit?.active && options.edit.pinnedIds?.has(stationId)) {
      stationSymbols.push(`<rect class="diagram-pinned" x="${round(point.x + 6)}" y="${round(point.y - 14)}" width="8" height="8" fill="${theme.ink}" pointer-events="none"/>`);
    }
    if (options.edit?.selectedId === stationId) {
      stationSymbols.push(`<circle class="diagram-selected" cx="${round(point.x)}" cy="${round(point.y)}" r="17" fill="none" stroke="#1D5FC2" stroke-width="3" pointer-events="none"/>`);
    }
    obstacles.push(transferShapes.get(stationId)?.bounds ?? { x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2 });
  }

  // ----- 종착 노선 기호 -----
  const markSize = 24;
  const terminalMarks: string[] = [];
  const terminalMarkDirection = new Map<string, SchematicPoint>();
  for (const end of terminals) {
    const line = lineById.get(end.lineId);
    if (!line) continue;
    const radius = stationRadius.get(end.stationId) ?? 7;
    const shape = transferShapes.get(end.stationId);
    const reach = shape ? transferStationShapeReachFrom(shape, end.point, end.outward) : radius;
    const distance = reach + 6 + markSize / 2;
    const cx = end.point.x + end.outward.x * distance;
    const cy = end.point.y + end.outward.y * distance;
    const box = { x: cx - markSize / 2, y: cy - markSize / 2, width: markSize, height: markSize };
    obstacles.push(box);
    terminalMarkDirection.set(end.stationId, end.outward);
    const textColor = luminance(line.color) > 0.45 ? "#15171A" : "#FFFFFF";
    const fontSize = line.label.length > 2 ? 10 : line.label.length > 1 ? 12 : 14;
    const dimmed = options.dimmedLineIds?.has(line.id) ? ` opacity="0.18"` : "";
    terminalMarks.push(`<g class="diagram-terminal-mark" pointer-events="none"${dimmed}><rect x="${round(box.x)}" y="${round(box.y)}" width="${markSize}" height="${markSize}" rx="2" fill="${escapeXml(line.color)}" stroke="${theme.background}" stroke-width="2"/><text x="${round(cx)}" y="${round(cy + fontSize * 0.36)}" text-anchor="middle" font-size="${fontSize}" font-weight="800" fill="${textColor}">${escapeXml(line.label)}</text></g>`);
  }

  // ----- 역명 -----
  const labels: string[] = [];
  if (options.showNames) {
    const placed: Box[] = [];
    const order = [...stationPoints.keys()].sort((left, right) => {
      const rank = (id: string) => (stationRadius.get(id)! > 7 ? 0 : terminalStationIds.has(id) ? 1 : 2);
      return rank(left) - rank(right) || left.localeCompare(right);
    });
    for (const stationId of order) {
      const station = stationById.get(stationId)!;
      const point = stationPoints.get(stationId)!;
      const radius = stationRadius.get(stationId)!;
      const terminal = terminalStationIds.has(stationId);
      const size = terminal || radius > 7 ? 15 : 13;
      const weight = terminal || radius > 7 ? 800 : 700;
      const width = textWidth(station.name, size) + 2;
      const height = size + 2;
      const shape = transferShapes.get(stationId);
      // 역에 닿는 선 중 가장 굵은 선의 반폭. 혼잡 보기처럼 선이 역 기호보다 굵으면 이름을 그만큼 바깥에 둔다.
      let lineReach = 0;
      for (const segment of segmentsForLabels) {
        const touches = Math.hypot(segment.a.x - point.x, segment.a.y - point.y) < LINE_GAP || Math.hypot(segment.b.x - point.x, segment.b.y - point.y) < LINE_GAP;
        if (touches) lineReach = Math.max(lineReach, (segment.width ?? LINE_WIDTH) / 2);
      }
      // 8방향 후보: 오른쪽·왼쪽·위·아래·대각선. 앵커에 맞춰 상자 위치를 계산한다.
      // 앞의 8개는 역 옆(이름 방향 지정이 이 순서를 쓴다), 뒤의 8개는 한 단계 먼 자리다.
      // 노선이 교차하는 역처럼 가까운 자리가 모두 선에 걸리면 먼 자리로 비켜 간다.
      const directions = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: -1 },
        { dx: 0, dy: 1 },
        { dx: 1, dy: -1 },
        { dx: -1, dy: -1 },
        { dx: 1, dy: 1 },
        { dx: -1, dy: 1 },
      ];
      const candidates = [...directions.map((direction) => ({ direction, far: false })), ...directions.map((direction) => ({ direction, far: true }))].map(({ direction, far }, index) => {
        const near = Math.max((shape ? transferStationShapeReachFrom(shape, point, { x: direction.dx, y: direction.dy }) : radius) + 5, lineReach + 4);
        const gap = far ? near + Math.max(14, lineReach) : near;
        const diagonal = direction.dx !== 0 && direction.dy !== 0;
        const labelDistance = diagonal ? gap * 0.75 : gap;
        const ax = point.x + direction.dx * labelDistance;
        const ay = point.y + direction.dy * labelDistance;
        const x = direction.dx > 0 ? ax : direction.dx < 0 ? ax - width : ax - width / 2;
        const y = direction.dy > 0 ? ay : direction.dy < 0 ? ay - height : ay - height / 2;
        return { index, direction, far, box: { x, y, width, height } };
      });
      const markDirection = terminalMarkDirection.get(stationId);
      const chosenSide = options.edit?.labelSides?.[stationId];
      const chosen = chosenSide ? candidates[LABEL_SIDE_INDEX[chosenSide]] : undefined;
      let best = chosen ?? candidates[0];
      if (!chosen) {
        let bestScore = Number.POSITIVE_INFINITY;
        for (const candidate of candidates) {
          // 먼 자리는 역과 이름이 떨어져 보이므로, 가까운 자리가 선·다른 이름에 걸릴 때만 고르게 벌점을 둔다.
          let score = candidate.index * 2 + (candidate.far ? 600 : 0);
          // 다른 역명과 바짝 붙으면 한 이름처럼 읽히므로 여백을 두고 잰다.
          const padded = { x: candidate.box.x - 6, y: candidate.box.y - 4, width: candidate.box.width + 12, height: candidate.box.height + 8 };
          for (const other of placed) score += boxesOverlap(padded, other) * 8;
          for (const other of obstacles) score += boxesOverlap(candidate.box, other) * 4;
          // 굵은 선(혼잡 보기)은 이름을 더 많이 가리므로 굵기 비율의 제곱만큼 무겁게 피한다.
          for (const segment of segmentsForLabels) {
            if (segmentHitsBox(segment, candidate.box)) score += 900 * Math.max(1, ((segment.width ?? LINE_WIDTH) / LINE_WIDTH) ** 2);
          }
          // 종착 노선 기호 쪽은 피한다.
          if (markDirection && candidate.direction.dx * markDirection.x + candidate.direction.dy * markDirection.y > 0.5) score += 1500;
          if (score < bestScore) {
            bestScore = score;
            best = candidate;
          }
        }
      }
      placed.push(best.box);
      const anchor = best.direction.dx > 0 ? "start" : best.direction.dx < 0 ? "end" : "middle";
      const tx = best.direction.dx > 0 ? best.box.x : best.direction.dx < 0 ? best.box.x + best.box.width : best.box.x + best.box.width / 2;
      const ty = best.box.y + size * 0.86;
      labels.push(`<text class="diagram-label" x="${round(tx)}" y="${round(ty)}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${theme.ink}" stroke="${theme.halo}" stroke-width="4" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${escapeXml(station.name)}</text>`);
    }
    obstacles.push(...placed);
  }

  // ----- 열차(운행 보기) -----
  const trainRender = options.service
    ? renderSchematicTrains(layout, lines, unit, options.service.trains, theme, edgeBends)
    : { svg: "", boxes: [] as Box[] };
  obstacles.push(...trainRender.boxes);
  const trains = trainRender.svg;

  // ----- 범위 -----
  const allBoxes = [...obstacles];
  for (const segment of segmentsForLabels) {
    allBoxes.push({ x: Math.min(segment.a.x, segment.b.x), y: Math.min(segment.a.y, segment.b.y), width: Math.abs(segment.a.x - segment.b.x), height: Math.abs(segment.a.y - segment.b.y) });
  }
  const bounds = allBoxes.reduce(
    (acc, box) => ({ minX: Math.min(acc.minX, box.x), minY: Math.min(acc.minY, box.y), maxX: Math.max(acc.maxX, box.x + box.width), maxY: Math.max(acc.maxY, box.y + box.height) }),
    { minX: Number.POSITIVE_INFINITY, minY: Number.POSITIVE_INFINITY, maxX: Number.NEGATIVE_INFINITY, maxY: Number.NEGATIVE_INFINITY },
  );

  return {
    routes: casingPaths.join("") + colorPaths.join(""),
    stations: stationSymbols.join("") + terminalMarks.join(""),
    labels: labels.join(""),
    trains,
    bounds: Number.isFinite(bounds.minX) ? bounds : { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    stationPoints,
    edgeBends,
  };
}

/**
 * 열차 표식만 다시 그린다(운행 보기 1초 갱신용). 역·노선·라벨·수계를 건드리지 않는다.
 * 열차는 실제 선로 진행률을 옮긴 역-역 구간 위치를 쓰므로, 역 위에서는 역 좌표에 정확히 선다.
 */
export function renderSchematicTrains(
  layout: SchematicLayout,
  lines: SchematicLine[],
  unit: number,
  trains: readonly SchematicServiceTrain[],
  theme: SchematicTheme,
  edgeBends?: ReadonlyMap<string, SchematicPoint[]>,
) {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const edgeById = new Map(layout.edges.map((edge) => [edge.id, edge]));
  const svg: string[] = [];
  const boxes: Box[] = [];
  const pointOf = (id: string) => {
    const point = layout.positions.get(id);
    return point ? { x: point.x * unit, y: point.y * unit } : null;
  };
  /**
   * 이웃한 두 노드 사이에 노선이 실제로 지나는 점들(from→to). 두 노드가 8방향으로 맞지 않으면 선은 모서리에서 꺾이므로,
   * 그 모서리를 넣어야 열차가 두 노드를 곧게 잇는 대각선(선로 밖)에 놓이지 않는다.
   */
  const edgePoints = (from: string, to: string): SchematicPoint[] | null => {
    const start = pointOf(from);
    const end = pointOf(to);
    if (!start || !end) return null;
    const edge = edgeById.get(from < to ? `${from}|${to}` : `${to}|${from}`);
    if (!edge) return [start, end];
    const a = edge.a === from ? start : end;
    const b = edge.a === from ? end : start;
    const bends = edgeBends?.get(edge.id) ?? octilinearBends(a, b, edge.direction);
    const points = [a, ...bends, b];
    return edge.a === from ? points : points.reverse();
  };
  const pathPoints = (path: readonly string[]) => {
    const points: SchematicPoint[] = [];
    for (let index = 1; index < path.length; index += 1) {
      const piece = edgePoints(path[index - 1], path[index]);
      if (!piece) continue;
      points.push(...(points.length > 0 ? piece.slice(1) : piece));
    }
    return points;
  };
  const pathSection = (path: readonly string[], from: string, to: string) => {
    const fromIndexes = path.flatMap((id, index) => (id === from ? [index] : []));
    const toIndexes = path.flatMap((id, index) => (id === to ? [index] : []));
    let best: { start: number; end: number } | null = null;
    for (const fromIndex of fromIndexes) {
      for (const toIndex of toIndexes) {
        if (fromIndex === toIndex) continue;
        const start = Math.min(fromIndex, toIndex);
        const end = Math.max(fromIndex, toIndex);
        if (!best || end - start < best.end - best.start) best = { start, end };
      }
    }
    return best;
  };
  const stationTangent = (routeIds: readonly string[], stationId: string, forward: boolean) => {
    for (const routeId of routeIds) {
      for (const path of layout.linePaths.get(routeId) ?? []) {
        const indexes = path.flatMap((id, index) => (id === stationId ? [index] : []));
        for (const index of indexes) {
          const neighborIndex = index < path.length - 1 ? index + 1 : index - 1;
          if (neighborIndex < 0) continue;
          // 역에서 나가는 첫 조각(모서리가 있으면 모서리까지)의 방향이 선로 방향이다.
          const piece = edgePoints(path[index], path[neighborIndex]);
          if (!piece || piece.length < 2) continue;
          const [stationPoint, neighbor] = piece;
          const dx = index < path.length - 1 ? neighbor.x - stationPoint.x : stationPoint.x - neighbor.x;
          const dy = index < path.length - 1 ? neighbor.y - stationPoint.y : stationPoint.y - neighbor.y;
          if (Math.hypot(dx, dy) < 1e-6) continue;
          return {
            routeId,
            angle: (Math.atan2(dy, dx) * 180) / Math.PI + (forward ? 0 : 180),
          };
        }
      }
    }
    return null;
  };
  for (const train of trains) {
    const routeIds = train.routeIds?.length ? train.routeIds : [train.routeId];
    let line = lineById.get(train.routeId);
    const fromPoint = pointOf(train.fromNodeId);
    const toPoint = pointOf(train.toNodeId);
    if (!fromPoint || !toPoint) continue;
    let x = fromPoint.x;
    let y = fromPoint.y;
    let angle = 0;
    if (train.fromNodeId === train.toNodeId) {
      // 역에 정차한 열차는 마지막/다음 역 쌍의 접선 방향으로 세운다.
      const tangent = stationTangent(routeIds, train.fromNodeId, train.forward);
      if (tangent) {
        line = lineById.get(tangent.routeId) ?? line;
        angle = tangent.angle;
      }
    } else {
      let section: SchematicPoint[] | null = null;
      for (const routeId of routeIds) {
        if (!lineById.has(routeId)) continue;
        for (const path of layout.linePaths.get(routeId) ?? []) {
          const found = pathSection(path, train.fromNodeId, train.toNodeId);
          if (!found) continue;
          const points = pathPoints(path.slice(found.start, found.end + 1));
          if (points.length < 2) continue;
          section = path[found.start] === train.fromNodeId ? points : [...points].reverse();
          line = lineById.get(routeId) ?? line;
          break;
        }
        if (section) break;
      }
      if (!section) section = edgePoints(train.fromNodeId, train.toNodeId) ?? [fromPoint, toPoint];
      const lengths = [0];
      for (let index = 1; index < section.length; index += 1) {
        lengths.push(lengths[index - 1] + Math.hypot(section[index].x - section[index - 1].x, section[index].y - section[index - 1].y));
      }
      const total = lengths[lengths.length - 1];
      const distance = Math.max(0, Math.min(1, train.fraction)) * total;
      let segment = 1;
      while (segment < lengths.length - 1 && lengths[segment] < distance) segment += 1;
      const start = section[segment - 1];
      const end = section[segment];
      const span = lengths[segment] - lengths[segment - 1];
      const t = span > 0 ? (distance - lengths[segment - 1]) / span : 0;
      x = start.x + (end.x - start.x) * t;
      y = start.y + (end.y - start.y) * t;
      angle = (Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI + (train.forward ? 0 : 180);
    }
    if (!line) continue;
    // 붐비는 열차는 열차 둘레를 노란 띠로 감싼다(위에 따로 경고 표지를 띄우면 역 이름과 겹치고 화면이 어지럽다).
    const crowdedHalo = train.crowded ? `<rect class="diagram-train-crowded" x="-14" y="-10" width="28" height="20" rx="4" fill="#F2BE00"/>` : "";
    svg.push(`<g class="diagram-train" pointer-events="none" transform="translate(${round(x)} ${round(y)}) rotate(${round(angle)})">${crowdedHalo}<rect x="-10" y="-6" width="20" height="12" rx="2" fill="${escapeXml(line.color)}" stroke="${theme.ink}" stroke-width="2"/></g>`);
    boxes.push({ x: x - 10, y: y - 10, width: 20, height: 20 });
  }
  return { svg: svg.join(""), boxes };
}
