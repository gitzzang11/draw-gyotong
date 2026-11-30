/**
 * 노선도 배경의 행정구역 경계.
 *
 * 시·군 경계(src/data/regions)를 수계와 같은 방법으로 투영한다: 역의 실제 위치와
 * 노선도 칸 좌표 사이의 최소자승 유사변환(`fitLayoutTransform`)을 구해 겹쳐 놓는다.
 * 보유 지역은 실선과 옅은 면, 미보유 지역은 파선으로만 그려 노선을 방해하지 않게 한다.
 *
 * 경계는 시·도 조각에서 필요할 때만 불러오므로, 보유 지역과 이웃의 조각이 준비된 뒤에 부른다.
 */
import { getCoreRegionId, getLoadedRegions } from "../domain/regions.ts";
import type { SchematicLayout, SchematicPoint, SchematicStation } from "./schematicLayout.ts";
import { fitLayoutTransform, project } from "./schematicWaterway.ts";

export type DiagramRegionBoundary = {
  id: string;
  name: string;
  owned: boolean;
  /** 화면 좌표 SVG 경로(여러 고리를 합친 path) */
  path: string;
};

export type DiagramRegionLabel = {
  id: string;
  name: string;
  owned: boolean;
  x: number;
  y: number;
};

export type DiagramAdministrativeRegions = {
  boundaries: DiagramRegionBoundary[];
  labels: DiagramRegionLabel[];
};

type Box = { x: number; y: number; width: number; height: number };

export function buildSchematicRegions(options: {
  cityId: string;
  layout: SchematicLayout;
  stations: readonly SchematicStation[];
  /** 1칸(역 간격)의 화면 크기 */
  unit: number;
  /** 이 범위와 겹치는 지역만 그린다. */
  clip?: Box;
  ownedRegionIds?: readonly string[];
  /** 시험용 데이터(기본은 지금 불러온 지역 경계) */
  data?: { regions: ReadonlyArray<{ id: string; name: string; center: [number, number]; rings: number[][] }> };
}): DiagramAdministrativeRegions | null {
  const coreId = getCoreRegionId(options.cityId);
  const regions = options.data?.regions ?? getLoadedRegions();
  if (!coreId || options.stations.length === 0 || regions.length === 0) return null;
  const latitude0 = options.stations.reduce((sum, station) => sum + station.geo[0], 0) / options.stations.length;
  const transform = fitLayoutTransform(options.layout, options.stations, latitude0);
  if (!transform) return null;
  const cosLatitude = Math.cos((latitude0 * Math.PI) / 180);
  const unit = options.unit;
  const owned = new Set(options.ownedRegionIds ?? []);
  owned.add(coreId);
  const boundaries: DiagramRegionBoundary[] = [];
  const labels: DiagramRegionLabel[] = [];
  const labelBoxes: Box[] = [];

  const toScreen = (flat: readonly number[]) => {
    const points: SchematicPoint[] = [];
    for (let index = 0; index + 1 < flat.length; index += 2) {
      const projected = project({ x: flat[index + 1] * 111_320 * cosLatitude, y: -flat[index] * 110_540 }, transform);
      points.push({ x: projected.x * unit, y: projected.y * unit });
    }
    return points;
  };

  // 노선도는 시작 도시 주변만 그리므로 인접 시·도 조각이 준비되지 않은 지역은 건너뛴다.
  const candidates = regions.map((region) => {
    const rings = region.rings
      .map(toScreen)
      .map((ring) => simplify(ring, Math.max(1.2, unit * 0.055), true))
      .filter((ring) => ring.length >= 3)
      .filter((ring) => !options.clip || boxesTouch(boundsOf(ring), options.clip));
    const path = rings.map(closedPath).filter(Boolean).join(" ");
    const box = rings.length > 0 ? unionBounds(rings.map(boundsOf)) : null;
    return { region, path, box, area: box ? box.width * box.height : 0 };
  }).filter((candidate) => candidate.path && candidate.box);

  for (const candidate of candidates) {
    const isOwned = owned.has(candidate.region.id);
    boundaries.push({
      id: candidate.region.id,
      name: candidate.region.name,
      owned: isOwned,
      path: candidate.path,
    });
  }

  const labelCandidates = candidates
    .map((candidate) => {
      const point = project({
        x: candidate.region.center[1] * 111_320 * cosLatitude,
        y: -candidate.region.center[0] * 110_540,
      }, transform);
      const x = point.x * unit;
      const y = point.y * unit;
      return {
        id: candidate.region.id,
        name: candidate.region.name,
        owned: owned.has(candidate.region.id),
        x,
        y,
        area: candidate.area,
      };
    })
    .filter((candidate) => !options.clip || (candidate.x >= options.clip.x && candidate.x <= options.clip.x + options.clip.width && candidate.y >= options.clip.y && candidate.y <= options.clip.y + options.clip.height))
    .sort((left, right) => Number(right.owned) - Number(left.owned) || right.area - left.area);

  for (const candidate of labelCandidates) {
    // 이름이 들어갈 만큼 넓은 지역만 표시한다. 작은 지역은 경계만 남겨 노선도를 조용하게 유지한다.
    const width = Math.max(42, Array.from(candidate.name).length * 12 + 12);
    const height = 16;
    if (candidate.area < width * height * 0.8) continue;
    const box = { x: candidate.x - width / 2, y: candidate.y - height / 2, width, height };
    if (labelBoxes.some((placed) => boxesTouch(placed, box))) continue;
    labelBoxes.push(box);
    labels.push({ id: candidate.id, name: candidate.name, owned: candidate.owned, x: candidate.x, y: candidate.y });
  }

  if (boundaries.length === 0) return null;
  return { boundaries, labels };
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

function closedPath(ring: SchematicPoint[]): string | null {
  if (ring.length < 3) return null;
  const commands = [`M ${round(ring[0].x)} ${round(ring[0].y)}`];
  for (let index = 1; index < ring.length; index += 1) commands.push(`L ${round(ring[index].x)} ${round(ring[index].y)}`);
  commands.push("Z");
  return commands.join(" ");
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

function unionBounds(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

function boxesTouch(a: Box, b: Box) {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}
