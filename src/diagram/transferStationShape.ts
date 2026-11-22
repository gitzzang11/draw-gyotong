/**
 * 자동 노선도 환승역 표식 모양 (DESIGN_SYSTEM §11 역 기호, §12 노선도)
 *
 * 환승역은 노선이 놓인 방식에 따라 두 모양을 쓴다.
 * - 나란히 지나는 노선(선로 중심이 옆으로 벌어짐): 노선 중심들을 가로지르는 캡슐.
 * - 서로 다른 방향으로 만나는 노선: 역 중심을 덮는 허브 원.
 * 둘 다 바탕색 면 + 먹색 3px 테두리만 그린다. 역 id·클릭 대상·급행 점·종착
 * 표지는 이 조각 위에 따로 얹으므로, 이 파일은 역의 정체성이나 다른 표식을
 * 바꾸지 않는다.
 *
 * 캡슐/허브를 가르려면 선로 중심만으로는 부족하다. 서로 교차하는 두 노선도
 * 오프셋 때문에 중심이 떨어져 보이기 때문이다. 그래서 각 노선의 이 역에서의
 * 방향을 입력으로 받는다. 같은 노선이라도 역에서 공유 구간과 단독 구간의
 * 오프셋이 달라지면 입사 중심이 여러 개이므로, 그 중심을 모두 받아 캡슐이
 * 실제 선로 중심을 빠짐없이 덮게 한다.
 */
import type { SchematicPoint } from "./schematicLayout.ts";

/** 환승역 테두리 굵기(px) */
export const TRANSFER_MARKER_STROKE = 3;

export type TransferStationLine = {
  /** 노선 id. 한 역에서 오프셋이 바뀌는 노선은 같은 id가 여러 번 들어올 수 있다. */
  id: string;
  /** 이 역에 닿는 이 노선 선로의 중심(화면 좌표) */
  point: SchematicPoint;
  /** 이 역에서 이 선로 조각이 지나는 방향(화면 좌표, 길이는 상관없다) */
  direction: SchematicPoint;
};

export type TransferStationShapeOptions = {
  /** 배치가 정한 역 중심(화면 좌표). 교차 환승의 허브 원 중심으로 쓴다. */
  center: SchematicPoint;
  /** 이 역에 닿는 선로 조각마다의 중심과 방향. 한 노선이 여러 번 들어올 수 있고 입력 순서는 결과에 영향을 주지 않는다. */
  lines: readonly TransferStationLine[];
  /** 테마 바탕색(역 기호 면) */
  surface: string;
  /** 테마 먹색(역 기호 테두리) */
  ink: string;
  /** 일반역 기호의 반지름(기본 7). 테두리가 이 기호 가장자리에 닿게 한다. */
  stationRadius?: number;
  /** 테두리 굵기(기본 3px) */
  strokeWidth?: number;
  /** 허브 원의 최소 반지름(기본 10) */
  minHubRadius?: number;
  /** 이 각도 안쪽이면 같은 방향으로 본다(기본 0.5도) */
  parallelToleranceDegrees?: number;
};

export type TransferShapeBounds = { x: number; y: number; width: number; height: number };

type TransferStationShapeBase = {
  /** 표식의 중심(화면 좌표). 캡슐은 선로 중심들의 가운데, 원은 입력한 역 중심이다. */
  center: SchematicPoint;
  /** 그린 테두리 바깥까지의 상자(레이블·종착 표지가 비켜 갈 때 쓴다) */
  bounds: TransferShapeBounds;
  /** 테두리 굵기(px) */
  strokeWidth: number;
  /** 바탕색 면 + 먹색 테두리 조각. 역 id·클래스·aria는 넣지 않는다. */
  svg: string;
};

export type TransferCapsuleShape = TransferStationShapeBase & {
  kind: "capsule";
  /** 노선 중심들을 가로지르는 긴 축(단위 벡터) */
  axis: SchematicPoint;
  /** 긴 축 반길이(테두리 중심선) */
  halfLength: number;
  /** 짧은 축 반너비(테두리 중심선) */
  halfWidth: number;
};

export type TransferHubShape = TransferStationShapeBase & {
  kind: "hub";
  /** 원 반지름(테두리 중심선) */
  radius: number;
};

export type TransferStationShape = TransferCapsuleShape | TransferHubShape;

const DEFAULT_STATION_RADIUS = 7;
const DEFAULT_MIN_HUB_RADIUS = 10;
const DEFAULT_PARALLEL_TOLERANCE_DEGREES = 0.5;

function normalize(vector: SchematicPoint): SchematicPoint | null {
  const length = Math.hypot(vector.x, vector.y);
  return Number.isFinite(length) && length > 1e-6 ? { x: vector.x / length, y: vector.y / length } : null;
}

function squaredDistance(first: SchematicPoint, second: SchematicPoint) {
  return (first.x - second.x) ** 2 + (first.y - second.y) ** 2;
}

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

function isParallel(directions: SchematicPoint[], sinTolerance: number) {
  if (directions.length < 2) return false;
  const reference = directions[0];
  return directions.every((direction) => Math.abs(reference.x * direction.y - reference.y * direction.x) <= sinTolerance);
}

/** 가장 멀리 떨어진 두 중심(캡슐의 긴 축). 같은 거리면 id 순으로 먼저 온 쌍을 쓴다. */
function farthestPair(points: SchematicPoint[]) {
  let best: [SchematicPoint, SchematicPoint] = [points[0], points[1]];
  let bestDistance = -1;
  for (let first = 0; first < points.length; first += 1) {
    for (let second = first + 1; second < points.length; second += 1) {
      const distance = squaredDistance(points[first], points[second]);
      if (distance > bestDistance) {
        bestDistance = distance;
        best = [points[first], points[second]];
      }
    }
  }
  return best;
}

/** 중심선 캡슐(반길이·반너비) 안에 점이 있는지. 캡슐의 곧은 부분과 반원 끝을 나눠 본다. */
function capsuleContains(along: number, across: number, halfLength: number, halfWidth: number) {
  const straight = halfLength - halfWidth;
  if (straight < 0) return false;
  const beyond = Math.max(0, Math.abs(along) - straight);
  return across * across + beyond * beyond <= halfWidth * halfWidth + 1e-9;
}

/**
 * 환승역 표식의 기하와 SVG 조각을 만든다.
 *
 * 노선 방향이 모두 평행하고 선로 중심이 옆으로 벌어져 있으면, 그 중심들을
 * 가로지르는 캡슐을 만든다. 아니면(교차·한 노선) 역 중심의 허브 원을 만든다.
 * 테두리 중심선은 일반역 기호 가장자리에서 `strokeWidth / 2`만큼 떨어져,
 * 기호를 감싸고 기호 가장자리를 덮지 않는다. SVG에 적는 좌표는 반올림하지
 * 않고, `bounds`와 지지선 거리도 같은 기하에서 계산한다.
 */
export function transferStationShape(options: TransferStationShapeOptions): TransferStationShape {
  const strokeWidth = options.strokeWidth ?? TRANSFER_MARKER_STROKE;
  const clearance = (options.stationRadius ?? DEFAULT_STATION_RADIUS) + strokeWidth / 2;
  const minHubRadius = options.minHubRadius ?? DEFAULT_MIN_HUB_RADIUS;

  // 같은 역에 선로 조각이 여러 번 닿으면(한 노선이 역에서 오프셋을 바꾸면) 모두 남긴다.
  // 입력 순서가 달라도 같은 SVG가 나오도록 노선 id → 중심 좌표 순으로 정렬한다.
  const compare = (left: number, right: number) => (left < right ? -1 : left > right ? 1 : 0);
  const anchors = [...options.lines].sort(
    (left, right) => left.id.localeCompare(right.id) || compare(left.point.x, right.point.x) || compare(left.point.y, right.point.y),
  );
  const directions: SchematicPoint[] = [];
  let directionsValid = true;
  for (const anchor of anchors) {
    const direction = normalize(anchor.direction);
    if (direction) directions.push(direction);
    else directionsValid = false;
  }
  const tolerance = Math.sin(((options.parallelToleranceDegrees ?? DEFAULT_PARALLEL_TOLERANCE_DEGREES) * Math.PI) / 180);
  const parallel = directionsValid && isParallel(directions, tolerance);
  const points = anchors.map((line) => line.point);

  if (parallel && points.length >= 2) {
    const [first, second] = farthestPair(points);
    const axis = normalize({ x: second.x - first.x, y: second.y - first.y });
    if (axis) {
      const normal = { x: -axis.y, y: axis.x };
      const halfSpan = Math.hypot(second.x - first.x, second.y - first.y) / 2;
      const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      let spread = 0;
      for (const point of points) {
        spread = Math.max(spread, Math.abs((point.x - center.x) * normal.x + (point.y - center.y) * normal.y));
      }
      // 가장 먼 두 중심으로 만든 캡슐이 나머지 중심도 감싸야 한다. 아니면 허브 원이 맞다.
      const fits = points.every((point) =>
        capsuleContains(
          (point.x - center.x) * axis.x + (point.y - center.y) * axis.y,
          Math.abs((point.x - center.x) * normal.x + (point.y - center.y) * normal.y),
          halfSpan,
          spread,
        ),
      );
      const halfLength = halfSpan + clearance;
      const halfWidth = spread + clearance;
      if (fits) {
        // 긴 축이 x축인 캡슐을 역 중심에서 회전한다. rx·ry가 반너비라 양 끝이 반원이 된다.
        // SVG에 적는 값과 bounds·reach가 같은 기하를 쓰도록 중간 반올림을 하지 않는다.
        const cx = center.x;
        const cy = center.y;
        const angle = (Math.atan2(axis.y, axis.x) * 180) / Math.PI;
        // 테두리 바깥까지의 상자(AABB). 캡슐은 곧은 부분(반길이-반너비)과 반지름 반너비 원의 합이다.
        const straight = halfLength - halfWidth;
        const halfX = straight * Math.abs(axis.x) + halfWidth + strokeWidth / 2;
        const halfY = straight * Math.abs(axis.y) + halfWidth + strokeWidth / 2;
        return {
          kind: "capsule",
          center,
          axis,
          halfLength,
          halfWidth,
          strokeWidth,
          bounds: { x: center.x - halfX, y: center.y - halfY, width: halfX * 2, height: halfY * 2 },
          svg: `<rect x="${cx - halfLength}" y="${cy - halfWidth}" width="${halfLength * 2}" height="${halfWidth * 2}" rx="${halfWidth}" ry="${halfWidth}" transform="rotate(${angle} ${cx} ${cy})" fill="${escapeXml(options.surface)}" stroke="${escapeXml(options.ink)}" stroke-width="${strokeWidth}"/>`,
        };
      }
    }
  }

  const spread = points.reduce(
    (max, point) => Math.max(max, Math.hypot(point.x - options.center.x, point.y - options.center.y)),
    0,
  );
  const radius = Math.max(minHubRadius, spread + clearance);
  const half = radius + strokeWidth / 2;
  return {
    kind: "hub",
    center: options.center,
    radius,
    strokeWidth,
    bounds: { x: options.center.x - half, y: options.center.y - half, width: half * 2, height: half * 2 },
    svg: `<circle cx="${options.center.x}" cy="${options.center.y}" r="${radius}" fill="${escapeXml(options.surface)}" stroke="${escapeXml(options.ink)}" stroke-width="${strokeWidth}"/>`,
  };
}

/**
 * 도형 중심에서 `direction` 방향의 지지선까지의 투영 거리(테두리 바깥).
 * 레이블·종착 표지는 광선이 표식과 만나는 지점이 아니라 외곽 전체를 넘겨야
 * 하므로, 도형의 모든 점을 해당 방향에 투영한 최댓값을 쓴다.
 */
export function transferStationShapeReach(shape: TransferStationShape, direction: SchematicPoint) {
  const unit = normalize(direction);
  if (shape.kind === "hub") return shape.radius + shape.strokeWidth / 2;
  const along = unit ? Math.abs(unit.x * shape.axis.x + unit.y * shape.axis.y) : 0;
  return (shape.halfLength - shape.halfWidth) * along + shape.halfWidth + shape.strokeWidth / 2;
}

/**
 * `origin`에서 `direction` 방향의 지지선까지의 투영 거리(테두리 바깥). 0보다 작으면 0.
 * 중심 기준 support 값에서 원점이 direction 쪽으로 나가 있는 만큼을 뺀다.
 */
export function transferStationShapeReachFrom(shape: TransferStationShape, origin: SchematicPoint, direction: SchematicPoint) {
  const unit = normalize(direction);
  if (!unit) return transferStationShapeReach(shape, direction);
  const offset = (origin.x - shape.center.x) * unit.x + (origin.y - shape.center.y) * unit.y;
  return Math.max(0, transferStationShapeReach(shape, unit) - offset);
}
