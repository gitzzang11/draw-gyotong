import {
  BUNDLED_CITY_REGIONS,
  type BundledCityRegions,
  type BundledRegion,
} from "../data/regions.ts";

export type RegionCityId = "seoul" | "busan" | "daejeon" | "gwangju";
export type RegionStatus = "core" | "owned" | "purchasable" | "locked";

/**
 * 지역 매입가 = 인구 × 이 값. 1인당 0.004억(40만원)으로,
 * 보통 난이도에서 100만 명 도시가 4,000억(약 6.7km 노선)이 된다.
 * 가격 계산은 이 파일 한 곳에서만 한다.
 */
export const REGION_PRICE_PER_PERSON = 0.004;
/** 10억 단위로 반올림해 화면 금액이 딱 떨어지게 한다. */
export const REGION_PRICE_ROUNDING = 10;

type Bounds = { south: number; north: number; west: number; east: number };
type PreparedRegion = BundledRegion & { bounds: Bounds };
type PreparedCity = {
  coreId: string;
  regions: PreparedRegion[];
  byId: Map<string, PreparedRegion>;
  adjacency: Map<string, string[]>;
};

const preparedCities = new Map<string, PreparedCity>();
const EARTH_RADIUS_M = 6_371_008.8;

function isRegionCityId(cityId: string): cityId is RegionCityId {
  return cityId in BUNDLED_CITY_REGIONS;
}

export function getCityRegionData(cityId: string): BundledCityRegions | null {
  return isRegionCityId(cityId) ? BUNDLED_CITY_REGIONS[cityId] : null;
}

function prepareCity(cityId: string): PreparedCity | null {
  const cached = preparedCities.get(cityId);
  if (cached) return cached;
  const data = getCityRegionData(cityId);
  if (!data) return null;
  const regions = data.regions.map((region) => ({ ...region, bounds: boundsOfRegion(region) }));
  const byId = new Map(regions.map((region) => [region.id, region]));
  const adjacency = new Map(Object.entries(data.adjacency).map(([id, neighbors]) => [id, [...neighbors]]));
  const prepared = { coreId: data.coreId, regions, byId, adjacency };
  preparedCities.set(cityId, prepared);
  return prepared;
}

export function getCoreRegionId(cityId: string): string | null {
  return getCityRegionData(cityId)?.coreId ?? null;
}

export function getBundledRegion(cityId: string, regionId: string): BundledRegion | null {
  return prepareCity(cityId)?.byId.get(regionId) ?? null;
}

export function getBundledRegions(cityId: string): ReadonlyArray<BundledRegion> {
  return prepareCity(cityId)?.regions ?? [];
}

export function initialOwnedRegionIds(cityId: string): string[] {
  const coreId = getCoreRegionId(cityId);
  return coreId ? [coreId] : [];
}

/** 저장값을 도시 데이터에 맞춰 정리한다. 핵심 도시는 항상 포함하고, 알 수 없는 id는 버린다. */
export function normalizeOwnedRegionIds(cityId: string, value: unknown): string[] {
  const city = prepareCity(cityId);
  if (!city) return [];
  const output = [city.coreId];
  for (const item of Array.isArray(value) ? value : []) {
    if (typeof item !== "string" || item === city.coreId || !city.byId.has(item) || output.includes(item)) continue;
    output.push(item);
  }
  return output;
}

export function isRegionOwned(cityId: string, regionId: string, ownedRegionIds: readonly string[]): boolean {
  return normalizeOwnedRegionIds(cityId, ownedRegionIds).includes(regionId);
}

export function areRegionsAdjacent(cityId: string, leftRegionId: string, rightRegionId: string): boolean {
  return prepareCity(cityId)?.adjacency.get(leftRegionId)?.includes(rightRegionId) ?? false;
}

export function regionStatus(cityId: string, regionId: string, ownedRegionIds: readonly string[]): RegionStatus {
  const city = prepareCity(cityId);
  if (!city) return "locked";
  if (regionId === city.coreId) return "core";
  const owned = normalizeOwnedRegionIds(cityId, ownedRegionIds);
  if (owned.includes(regionId)) return "owned";
  const neighbors = city.adjacency.get(regionId) ?? [];
  return neighbors.some((neighbor) => owned.includes(neighbor)) ? "purchasable" : "locked";
}

export function purchasableRegionIds(cityId: string, ownedRegionIds: readonly string[]): string[] {
  const city = prepareCity(cityId);
  if (!city) return [];
  const owned = new Set(normalizeOwnedRegionIds(cityId, ownedRegionIds));
  return city.regions
    .filter((region) => !owned.has(region.id) && (city.adjacency.get(region.id) ?? []).some((neighbor) => owned.has(neighbor)))
    .map((region) => region.id);
}

/** 지역 매입가. 인구에 비례하며 10억 단위로 반올림한다. */
export function regionPrice(region: Pick<BundledRegion, "population">): number {
  const population = Number.isFinite(region.population) && region.population > 0 ? region.population : 0;
  return Math.max(REGION_PRICE_ROUNDING, Math.round((population * REGION_PRICE_PER_PERSON) / REGION_PRICE_ROUNDING) * REGION_PRICE_ROUNDING);
}

export type RegionPurchaseQuote = {
  region: BundledRegion;
  price: number;
  balanceAfter: number;
  allowed: boolean;
  reasonCode?: "unknown" | "owned" | "not-adjacent" | "insufficient-cash";
  reason?: string;
  shortfall?: number;
};

/**
 * 지역 구매 견적. 인접성·보유 여부·자금을 모두 다시 검사하므로
 * 구매 창을 연 뒤 상태가 바뀌어도 확정 직전에 같은 함수로 막을 수 있다.
 */
export function getRegionPurchaseQuote(input: {
  cityId: string;
  regionId: string;
  ownedRegionIds: readonly string[];
  cash: number;
  mode: "career" | "sandbox";
}): RegionPurchaseQuote | null {
  const city = prepareCity(input.cityId);
  const region = city?.byId.get(input.regionId);
  if (!city || !region) return null;
  const owned = normalizeOwnedRegionIds(input.cityId, input.ownedRegionIds);
  const price = regionPrice(region);
  const quote: RegionPurchaseQuote = {
    region,
    price,
    balanceAfter: input.cash - price,
    allowed: true,
  };
  if (owned.includes(region.id)) {
    return { ...quote, allowed: false, reasonCode: "owned", reason: "이미 보유한 지역입니다." };
  }
  const adjacent = (city.adjacency.get(region.id) ?? []).some((neighbor) => owned.includes(neighbor));
  if (!adjacent) {
    return { ...quote, allowed: false, reasonCode: "not-adjacent", reason: "인접한 지역을 먼저 구매해야 합니다." };
  }
  if (input.mode === "career" && input.cash < price) {
    return { ...quote, allowed: false, reasonCode: "insufficient-cash", reason: "지역을 구매할 자금이 부족합니다.", shortfall: price - input.cash };
  }
  return quote;
}

export type RegionCoverage = {
  regionIds: string[];
  /** 후보 지역 데이터 밖(바다·데이터 없는 곳)을 지나면 true */
  outside: boolean;
};

export type RegionGeometry = {
  polylines?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  points?: ReadonlyArray<readonly [number, number]>;
  polygons?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
};

export type RegionAccessViolation = {
  /** 보유하지 않았거나 데이터 밖이라 막히는 지역 id */
  regionIds: string[];
  outside: boolean;
};

/** 여러 선로·시설 형상이 보유 지역 안에 있는지 한 번에 검사한다. 계획 전환·건설 검토가 함께 쓴다. */
export function regionAccessViolation(
  cityId: string,
  ownedRegionIds: readonly string[],
  geometry: RegionGeometry,
): RegionAccessViolation {
  if (!prepareCity(cityId)) return { regionIds: [], outside: true };
  const owned = new Set(normalizeOwnedRegionIds(cityId, ownedRegionIds));
  const blocked = new Set<string>();
  let outside = false;
  for (const polyline of geometry.polylines ?? []) {
    const coverage = regionCoverageForPolyline(cityId, polyline, 250, [...owned]);
    for (const regionId of coverage.regionIds) if (!owned.has(regionId)) blocked.add(regionId);
    outside ||= coverage.outside;
  }
  for (const point of geometry.points ?? []) {
    const region = findRegionAt(cityId, point[0], point[1], 300, [...owned]);
    if (region) {
      if (!owned.has(region.id)) blocked.add(region.id);
    } else {
      outside = true;
    }
  }
  for (const polygon of geometry.polygons ?? []) {
    const ring = closeRing(polygon);
    const coverage = regionCoverageForPolyline(cityId, ring, 250, [...owned]);
    for (const regionId of coverage.regionIds) if (!owned.has(regionId)) blocked.add(regionId);
    outside ||= coverage.outside;
    const center = averagePoint(ring);
    const region = findRegionAt(cityId, center[0], center[1], 300, [...owned]);
    if (region) {
      if (!owned.has(region.id)) blocked.add(region.id);
    } else {
      outside = true;
    }
  }
  return { regionIds: [...blocked], outside };
}

/** 건설·계획 전환에서 보여 줄 한국어 안내. 막히는 지역이 없으면 null. */
export function describeRegionAccessViolation(
  cityId: string,
  ownedRegionIds: readonly string[],
  violation: RegionAccessViolation,
): string | null {
  const city = prepareCity(cityId);
  if (!city || (violation.regionIds.length === 0 && !violation.outside)) return null;
  if (violation.regionIds.length === 0) {
    return "관리 지역 밖입니다. 인근 시·군을 먼저 구매한 뒤 건설하세요.";
  }
  const owned = normalizeOwnedRegionIds(cityId, ownedRegionIds);
  const regions = violation.regionIds.flatMap((regionId) => {
    const region = city.byId.get(regionId);
    return region ? [{ region, status: regionStatus(cityId, regionId, owned) }] : [];
  });
  const names = regions.map((item) => item.region.name);
  const visibleNames = names.slice(0, 3).join(", ");
  const more = names.length > 3 ? ` 외 ${names.length - 3}개 지역` : "";
  const locked = regions.filter((item) => item.status === "locked").map((item) => item.region.name);
  const lockedNote = locked.length > 0 ? ` 인접 지역을 먼저 구매해야 하는 곳: ${locked.slice(0, 2).join(", ")}${locked.length > 2 ? " 등" : ""}.` : "";
  return `다음 지역을 아직 보유하지 않았습니다: ${visibleNames}${more}. 지도에서 지역을 구매한 뒤 건설하세요.${lockedNote}`;
}

/** 선분을 일정 간격으로 표본화해 지나가는 지역을 모두 찾는다. 좁은 지역을 건너뛰지 않게 250m 간격을 쓴다. */
export function regionCoverageForPolyline(
  cityId: string,
  points: ReadonlyArray<readonly [number, number]>,
  stepMeters = 250,
  preferredRegionIds: readonly string[] = [],
): RegionCoverage {
  const city = prepareCity(cityId);
  if (!city) return { regionIds: [], outside: true };
  const found = new Set<string>();
  let outside = false;
  const addPoint = (lat: number, lng: number) => {
    // 단순화한 이웃 경계 사이의 수백 m 틈에 표본이 떨어져도 관리 지역 밖으로 오판하지 않는다.
    const region = findRegionAt(cityId, lat, lng, 300, preferredRegionIds);
    if (region) found.add(region.id);
    else outside = true;
  };
  if (points.length === 0) return { regionIds: [], outside: true };
  addPoint(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const distance = distanceMeters(start[0], start[1], end[0], end[1]);
    const steps = Math.max(1, Math.ceil(distance / Math.max(25, stepMeters)));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      addPoint(
        start[0] + (end[0] - start[0]) * t,
        start[1] + (end[1] - start[1]) * t,
      );
    }
  }
  return { regionIds: [...found], outside };
}

/**
 * 한 점이 속한 지역. 단순화한 이웃 경계가 겹치는 얇은 띠에서는
 * 보유 지역 → 핵심 도시 → 경계 안쪽 깊이가 큰 지역 순으로 고른다.
 * 그래야 서울 안의 부천·고양 겹침이 서울 건설을 막지 않고, 실제 경계역도 서울로 남는다.
 */
export function findRegionAt(
  cityId: string,
  latitude: number,
  longitude: number,
  toleranceMeters = 0,
  preferredRegionIds: readonly string[] = [],
): BundledRegion | null {
  const city = prepareCity(cityId);
  if (!city) return null;
  const preferred = new Set(preferredRegionIds);
  const matches: BundledRegion[] = [];
  for (const region of city.regions) {
    if (latitude < region.bounds.south || latitude > region.bounds.north || longitude < region.bounds.west || longitude > region.bounds.east) continue;
    if (regionContains(region, latitude, longitude)) matches.push(region);
  }
  if (matches.length > 0) {
    const preferredMatches = matches.filter((region) => preferred.has(region.id));
    const candidates = preferredMatches.length > 0 ? preferredMatches : matches;
    const core = candidates.find((region) => region.id === city.coreId);
    if (core) return core;
    // 겹친 띠에서 더 깊이 들어간 지역이 실제 소속일 가능성이 높다.
    let best = candidates[0];
    let bestDepth = distanceToRegionMeters(best, latitude, longitude);
    for (const region of candidates.slice(1)) {
      const depth = distanceToRegionMeters(region, latitude, longitude);
      if (depth > bestDepth) {
        best = region;
        bestDepth = depth;
      }
    }
    return best;
  }
  if (toleranceMeters <= 0) return null;
  const latitudeGap = toleranceMeters / 110_540;
  const longitudeGap = toleranceMeters / (111_320 * Math.cos((latitude * Math.PI) / 180));
  const nearby: Array<{ region: BundledRegion; distance: number }> = [];
  for (const region of city.regions) {
    if (latitude < region.bounds.south - latitudeGap || latitude > region.bounds.north + latitudeGap ||
        longitude < region.bounds.west - longitudeGap || longitude > region.bounds.east + longitudeGap) continue;
    const distance = distanceToRegionMeters(region, latitude, longitude);
    if (distance <= toleranceMeters) nearby.push({ region, distance });
  }
  const preferredNearby = nearby.filter((item) => preferred.has(item.region.id));
  const coreNearby = nearby.filter((item) => item.region.id === city.coreId);
  const candidates = preferredNearby.length > 0 ? preferredNearby : coreNearby.length > 0 ? coreNearby : nearby;
  let nearest: { region: BundledRegion; distance: number } | null = null;
  for (const item of candidates) {
    if (!nearest || item.distance < nearest.distance) nearest = item;
  }
  return nearest?.region ?? null;
}

export function regionContains(region: BundledRegion, latitude: number, longitude: number): boolean {
  let inside = false;
  for (const ring of region.rings) {
    if (pointInFlatRing(ring, latitude, longitude)) inside = !inside;
  }
  return inside;
}

type CoordinateList = ReadonlyArray<readonly [number, number]>;

type LegacyRegionUsage = {
  stations?: ReadonlyArray<{ position?: readonly [number, number] }>;
  routes?: ReadonlyArray<{
    coordinates?: CoordinateList;
    /** 지선·연장은 본선 좌표가 아니라 구간별 좌표에 남는다. */
    segments?: ReadonlyArray<{ coordinates?: CoordinateList }>;
  }>;
  depots?: ReadonlyArray<{ polygon?: CoordinateList }>;
  /** 공사 중 연장·계획 추가분처럼 아직 실제 노선에 합쳐지지 않은 선로. */
  projects?: ReadonlyArray<{
    coordinates?: CoordinateList;
    pendingExtension?: { coordinates?: CoordinateList };
    pendingPlanAddition?: {
      route?: {
        coordinates?: CoordinateList;
        segments?: ReadonlyArray<{ id?: string; coordinates?: CoordinateList }>;
      };
      segmentIds?: ReadonlyArray<string>;
    };
    junctionBlueprint?: { position?: { lat?: number; lng?: number } };
  }>;
};

/**
 * v6 이전 세이브 마이그레이션: 이미 역·선로·차량기지가 있는 지역은
 * 무료로 보유 처리한다. 예전 65km 규칙 안에서 지은 시설이 잠기지 않게 한다.
 * 계획(plans)은 아직 지어지지 않았으므로 보유 처리하지 않는다.
 */
export function grantLegacyOwnedRegions(cityId: string, usage: LegacyRegionUsage): string[] {
  const city = prepareCity(cityId);
  if (!city) return [];
  const owned = new Set([city.coreId]);
  const addCoverage = (points: CoordinateList | undefined) => {
    if (!points || points.length === 0) return;
    for (const regionId of regionCoverageForPolyline(cityId, points, 250, [...owned]).regionIds) owned.add(regionId);
  };
  const addPoint = (latitude: number, longitude: number) => {
    const region = findRegionAt(cityId, latitude, longitude, 300, [...owned]);
    if (region) owned.add(region.id);
  };
  for (const station of usage.stations ?? []) {
    if (station.position) addPoint(station.position[0], station.position[1]);
  }
  for (const route of usage.routes ?? []) {
    addCoverage(route.coordinates);
    for (const segment of route.segments ?? []) addCoverage(segment.coordinates);
  }
  for (const depot of usage.depots ?? []) {
    if (!depot.polygon || depot.polygon.length === 0) continue;
    const ring = closeRing(depot.polygon);
    addCoverage(ring);
    const center = averagePoint(ring);
    addPoint(center[0], center[1]);
  }
  for (const project of usage.projects ?? []) {
    addCoverage(project.coordinates);
    addCoverage(project.pendingExtension?.coordinates);
    const addition = project.pendingPlanAddition;
    if (addition) {
      const selected = new Set(addition.segmentIds ?? []);
      if (selected.size === 0) addCoverage(addition.route?.coordinates);
      for (const segment of addition.route?.segments ?? []) {
        if (selected.size > 0 && segment.id && !selected.has(segment.id)) continue;
        addCoverage(segment.coordinates);
      }
    }
    const junction = project.junctionBlueprint?.position;
    if (typeof junction?.lat === "number" && typeof junction?.lng === "number") addPoint(junction.lat, junction.lng);
  }
  return normalizeOwnedRegionIds(cityId, [...owned]);
}

function closeRing(points: ReadonlyArray<readonly [number, number]>): Array<readonly [number, number]> {
  if (points.length === 0) return [];
  const first = points[0];
  const last = points[points.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? [...points] : [...points, first];
}

function averagePoint(points: ReadonlyArray<readonly [number, number]>): [number, number] {
  if (points.length === 0) return [0, 0];
  let latitude = 0;
  let longitude = 0;
  for (const point of points) {
    latitude += point[0];
    longitude += point[1];
  }
  return [latitude / points.length, longitude / points.length];
}

function boundsOfRegion(region: BundledRegion): Bounds {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const ring of region.rings) {
    for (let index = 0; index + 1 < ring.length; index += 2) {
      south = Math.min(south, ring[index]);
      north = Math.max(north, ring[index]);
      west = Math.min(west, ring[index + 1]);
      east = Math.max(east, ring[index + 1]);
    }
  }
  if (!Number.isFinite(south)) return { south: 0, north: 0, west: 0, east: 0 };
  return { south, north, west, east };
}

/** 평평한 [위도, 경도, ...] 고리의 내부 판정(홀수-짝수 규칙). */
function pointInFlatRing(ring: readonly number[], latitude: number, longitude: number): boolean {
  let inside = false;
  const count = Math.floor(ring.length / 2);
  for (let index = 0, previous = count - 1; index < count; previous = index, index += 1) {
    const currentLat = ring[index * 2];
    const currentLng = ring[index * 2 + 1];
    const previousLat = ring[previous * 2];
    const previousLng = ring[previous * 2 + 1];
    const crosses = currentLng > longitude !== previousLng > longitude;
    if (!crosses) continue;
    const intersectLat = ((previousLat - currentLat) * (longitude - currentLng)) / (previousLng - currentLng) + currentLat;
    if (latitude < intersectLat) inside = !inside;
  }
  return inside;
}

function distanceToRegionMeters(region: BundledRegion, latitude: number, longitude: number): number {
  let nearest = Infinity;
  const cos = Math.cos((latitude * Math.PI) / 180);
  const pointX = longitude * 111_320 * cos;
  const pointY = latitude * 110_540;
  for (const ring of region.rings) {
    const count = Math.floor(ring.length / 2);
    for (let index = 0; index < count; index += 1) {
      const next = (index + 1) % count;
      const ax = ring[index * 2 + 1] * 111_320 * cos;
      const ay = ring[index * 2] * 110_540;
      const bx = ring[next * 2 + 1] * 111_320 * cos;
      const by = ring[next * 2] * 110_540;
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared > 0 ? Math.max(0, Math.min(1, ((pointX - ax) * dx + (pointY - ay) * dy) / lengthSquared)) : 0;
      nearest = Math.min(nearest, Math.hypot(pointX - (ax + dx * t), pointY - (ay + dy * t)));
    }
  }
  return nearest;
}

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}
