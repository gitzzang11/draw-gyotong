import {
  REGION_ADJACENCY,
  REGION_CORE_IDS,
  REGION_SEA_LINKS,
  REGION_SUMMARIES,
  type BundledRegion,
  type BundledRegionSummary,
  type RegionChunk,
  type RegionProvinceId,
} from "../data/regions/index.ts";
import { LEGACY_REGION_GEOMETRY } from "../data/regions/legacy.ts";
import { loadRegionChunk } from "./regionChunkLoader.ts";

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
/** 고리 하나의 경계 상자. 섬이 많은 해안 시·군에서 고리별로 바로 건너뛰려고 미리 계산한다. */
type RingBounds = { south: number; north: number; west: number; east: number };
type PreparedRegion = BundledRegion & { ringBoxes: RingBounds[] };

const EARTH_RADIUS_M = 6_371_008.8;

/**
 * 지역 경계는 두 곳에서 온다.
 *  - legacy.ts: 옛 세이브(65km 시절) 판정용 지역. 항상 실려 있어 어떤 조각을 불러 두었는지와 상관없이 같은 답을 준다.
 *  - 시·도 조각: 나머지 지역. 처음 필요할 때 동적으로 불러와 프로세스 수명 동안 캐시한다.
 * 실제 조각 로더는 regionChunkLoader.ts에 있고, 시험에서 실패를 흉내 내려고 바꿔 끼울 수 있다.
 */

const LEGACY_REGION_IDS = new Set(Object.keys(LEGACY_REGION_GEOMETRY));
const chunkCache = new Map<RegionProvinceId, RegionChunk>();
const chunkPromises = new Map<RegionProvinceId, Promise<RegionChunk>>();
const settledRegions = new Map<string, PreparedRegion | null>();
const seaLinkPartners = new Map<string, string[]>();
for (const link of REGION_SEA_LINKS) {
  seaLinkPartners.set(link.from, [...(seaLinkPartners.get(link.from) ?? []), link.to]);
  seaLinkPartners.set(link.to, [...(seaLinkPartners.get(link.to) ?? []), link.from]);
}

function isRegionCityId(cityId: string): cityId is RegionCityId {
  return cityId in REGION_CORE_IDS;
}

export function getCoreRegionId(cityId: string): string | null {
  return isRegionCityId(cityId) ? REGION_CORE_IDS[cityId] : null;
}

export function getRegionSummary(regionId: string): BundledRegionSummary | null {
  return REGION_SUMMARIES[regionId] ?? null;
}

/** 인접 그래프(경계 공유 + 바다 건너 다리). 경계를 불러오지 않아도 되는 색인 값이다. */
export function regionNeighborIds(regionId: string): readonly string[] {
  return REGION_ADJACENCY[regionId] ?? [];
}

function boundsOfSummary(summary: BundledRegionSummary): Bounds {
  const [south, west, north, east] = summary.bounds;
  return { south, north, west, east };
}

async function loadChunk(province: RegionProvinceId): Promise<RegionChunk> {
  const cached = chunkCache.get(province);
  if (cached) return cached;
  const pending = chunkPromises.get(province);
  if (pending) return pending;
  const promise = loadRegionChunk(province).then((module) => {
    chunkCache.set(province, module.default);
    chunkPromises.delete(province);
    return module.default;
  }).catch((error) => {
    chunkPromises.delete(province);
    throw error;
  });
  chunkPromises.set(province, promise);
  return promise;
}

/**
 * 지역 경계를 준비한다. 아직 경계가 없는 지역의 시·도 조각만 불러온다.
 * 이미 불러온 지역은 다시 요청하지 않으므로, 게임 루프에서 불러도 비용이 늘지 않는다.
 */
export async function ensureRegionGeometry(regionIds: Iterable<string>): Promise<void> {
  const provinces = new Set<RegionProvinceId>();
  for (const regionId of regionIds) {
    if (settledRegions.has(regionId) || LEGACY_REGION_IDS.has(regionId)) continue;
    const summary = REGION_SUMMARIES[regionId];
    if (summary) provinces.add(summary.province);
  }
  if (provinces.size === 0) return;
  await Promise.all([...provinces].map((province) => loadChunk(province)));
}

/**
 * 보유 지역과 지금 살 수 있는 지역(인접 구매 후보). 건설 검사와 지도가 이 지역들의 경계를 쓰므로,
 * 세이브를 적용하기 전에 ensureRegionGeometry로 받아 두어야 같은 세이브가 같은 결과를 준다.
 */
export function regionsNeedingGeometry(cityId: string, ownedRegionIds: readonly string[]): string[] {
  const owned = normalizeOwnedRegionIds(cityId, ownedRegionIds);
  return [...new Set([...owned, ...purchasableRegionIds(cityId, owned)])];
}

/** 그 지역이 속한 시·도를 불러온다(구매 창·건설 검사에 필요한 만큼만). */
export async function ensureProvinceGeometry(province: RegionProvinceId): Promise<void> {
  await loadChunk(province);
}

/** 지역의 경계를 꺼내 캐시한다. 옛 세이브 지역은 항상, 나머지는 조각을 불러온 뒤에만 준비된다(아니면 null). */
export function prepareRegion(regionId: string): PreparedRegion | null {
  if (settledRegions.has(regionId)) return settledRegions.get(regionId) ?? null;
  const summary = REGION_SUMMARIES[regionId];
  if (!summary) {
    settledRegions.set(regionId, null);
    return null;
  }
  const legacyRings = LEGACY_REGION_GEOMETRY[regionId];
  const chunk = legacyRings ? undefined : chunkCache.get(summary.province);
  if (!legacyRings && !chunk) return null;
  const rings = legacyRings ?? chunk?.[regionId];
  if (!rings || rings.length === 0) {
    settledRegions.set(regionId, null);
    return null;
  }
  const prepared = { ...summary, ringBoxes: boxesOfRings(rings), rings };
  settledRegions.set(regionId, prepared);
  return prepared;
}

/** 고리마다의 경계 상자. 점 판정 전에 고리 단위로 걸러 낸다. */
function boxesOfRings(rings: readonly number[][]): RingBounds[] {
  return rings.map((ring) => {
    let south = Infinity;
    let north = -Infinity;
    let west = Infinity;
    let east = -Infinity;
    for (let index = 0; index + 1 < ring.length; index += 2) {
      if (ring[index] < south) south = ring[index];
      if (ring[index] > north) north = ring[index];
      if (ring[index + 1] < west) west = ring[index + 1];
      if (ring[index + 1] > east) east = ring[index + 1];
    }
    return { south, north, west, east };
  });
}

/** 경계가 준비된 지역. 아직 조각을 불러오지 않았으면 null. */
export function getLoadedRegion(regionId: string): BundledRegion | null {
  return prepareRegion(regionId);
}

export function getLoadedRegions(): ReadonlyArray<BundledRegion> {
  const output: BundledRegion[] = [];
  for (const regionId of Object.keys(REGION_SUMMARIES)) {
    const region = prepareRegion(regionId);
    if (region) output.push(region);
  }
  return output;
}

export function initialOwnedRegionIds(cityId: string): string[] {
  const coreId = getCoreRegionId(cityId);
  return coreId ? [coreId] : [];
}

/** 저장값을 지역 데이터에 맞춰 정리한다. 핵심 도시는 항상 포함하고, 알 수 없는 id는 버린다. */
export function normalizeOwnedRegionIds(cityId: string, value: unknown): string[] {
  const coreId = getCoreRegionId(cityId);
  if (!coreId) return [];
  const output = [coreId];
  for (const item of Array.isArray(value) ? value : []) {
    if (typeof item !== "string" || item === coreId || !REGION_SUMMARIES[item] || output.includes(item)) continue;
    output.push(item);
  }
  return output;
}

export function areRegionsAdjacent(leftRegionId: string, rightRegionId: string): boolean {
  return regionNeighborIds(leftRegionId).includes(rightRegionId);
}

function neighborsOf(regionId: string): readonly string[] {
  const sea = seaLinkPartners.get(regionId) ?? [];
  const land = REGION_ADJACENCY[regionId] ?? [];
  return sea.length === 0 ? land : [...land, ...sea.filter((id) => !land.includes(id))];
}

export function regionStatus(cityId: string, regionId: string, ownedRegionIds: readonly string[]): RegionStatus {
  const coreId = getCoreRegionId(cityId);
  if (!coreId || !REGION_SUMMARIES[regionId]) return "locked";
  if (regionId === coreId) return "core";
  const owned = new Set(normalizeOwnedRegionIds(cityId, ownedRegionIds));
  if (owned.has(regionId)) return "owned";
  return neighborsOf(regionId).some((neighbor) => owned.has(neighbor)) ? "purchasable" : "locked";
}

/** 지금 살 수 있는 지역. 인접 그래프만 보므로 경계를 불러오지 않는다. */
export function purchasableRegionIds(cityId: string, ownedRegionIds: readonly string[]): string[] {
  if (!getCoreRegionId(cityId)) return [];
  const owned = new Set(normalizeOwnedRegionIds(cityId, ownedRegionIds));
  return Object.keys(REGION_SUMMARIES).filter((regionId) =>
    !owned.has(regionId) && neighborsOf(regionId).some((neighbor) => owned.has(neighbor)));
}

/** 지역 매입가. 인구에 비례하며 10억 단위로 반올림한다. */
export function regionPrice(region: Pick<BundledRegionSummary, "population">): number {
  const population = Number.isFinite(region.population) && region.population > 0 ? region.population : 0;
  return Math.max(REGION_PRICE_ROUNDING, Math.round((population * REGION_PRICE_PER_PERSON) / REGION_PRICE_ROUNDING) * REGION_PRICE_ROUNDING);
}

export type RegionPurchaseQuote = {
  region: BundledRegionSummary;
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
  const region = REGION_SUMMARIES[input.regionId];
  if (!getCoreRegionId(input.cityId) || !region) return null;
  const owned = new Set(normalizeOwnedRegionIds(input.cityId, input.ownedRegionIds));
  const price = regionPrice(region);
  const quote: RegionPurchaseQuote = {
    region,
    price,
    balanceAfter: input.cash - price,
    allowed: true,
  };
  if (owned.has(region.id)) {
    return { ...quote, allowed: false, reasonCode: "owned", reason: "이미 보유한 지역입니다." };
  }
  const adjacent = neighborsOf(region.id).some((neighbor) => owned.has(neighbor));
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

/**
 * 지도 화면에 그릴 지역 경계 조각을 고른다.
 *
 * 전국 데이터를 한꺼번에 들이지 않도록 두 가지로 제한한다.
 *  - 보유 지역·구매 가능 지역은 언제나 그린다.
 *  - 그 밖의 지역은 충분히 확대했을 때(REGION_DETAIL_MIN_ZOOM 이상) 화면에 들어온 만큼만 그린다.
 * 이렇게 하면 축소해서 한반도를 봐도 16개 시·도 조각을 모두 받지 않는다.
 */
export const REGION_DETAIL_MIN_ZOOM = 8;

export function regionsNeededForViewport(input: {
  ownedRegionIds: readonly string[];
  purchasableRegionIds: readonly string[];
  zoom: number;
  viewport: Bounds;
}): string[] {
  const needed = new Set<string>([...input.ownedRegionIds, ...input.purchasableRegionIds]);
  if (input.zoom >= REGION_DETAIL_MIN_ZOOM) {
    for (const regionId of regionIdsNearBounds(input.viewport)) needed.add(regionId);
  }
  return [...needed];
}

/** 지도 최대 축소 배율. 보유 지역이 넓어질수록 도시 설정값에서 NATIONAL_MIN_ZOOM까지 내려간다. */
export const NATIONAL_MIN_ZOOM = 5;

export function regionMinZoom(cityMinZoom: number, fitZoom: number): number {
  return Math.max(NATIONAL_MIN_ZOOM, Math.min(cityMinZoom, fitZoom));
}

/** 형상이 지나갈 수 있는 지역 id(경계 상자 기준). 경계 조각을 미리 불러올 때 쓴다. */
export function regionIdsNearGeometry(geometry: RegionGeometry, bufferMeters = 400): string[] {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  const extend = (point: readonly [number, number]) => {
    south = Math.min(south, point[0]);
    north = Math.max(north, point[0]);
    west = Math.min(west, point[1]);
    east = Math.max(east, point[1]);
  };
  for (const polyline of geometry.polylines ?? []) for (const point of polyline) extend(point);
  for (const point of geometry.points ?? []) extend(point);
  for (const polygon of geometry.polygons ?? []) for (const point of polygon) extend(point);
  if (!Number.isFinite(south)) return [];
  return regionIdsNearBounds({
    south: south - bufferMeters / 110_540,
    north: north + bufferMeters / 110_540,
    west: west - bufferMeters / (111_320 * Math.cos((south * Math.PI) / 180)),
    east: east + bufferMeters / (111_320 * Math.cos((south * Math.PI) / 180)),
  });
}

/** 경계 상자가 이 범위와 겹치는 지역 id. 지도 화면에 필요한 조각을 고를 때도 쓴다. */
export function regionIdsNearBounds(bounds: Bounds): string[] {
  const output: string[] = [];
  for (const summary of Object.values(REGION_SUMMARIES)) {
    const box = boundsOfSummary(summary);
    if (box.south > bounds.north || box.north < bounds.south || box.west > bounds.east || box.east < bounds.west) continue;
    output.push(summary.id);
  }
  return output;
}

/** 여러 선로·시설 형상이 보유 지역 안에 있는지 한 번에 검사한다. 계획 전환·건설 검토가 함께 쓴다. */
export function regionAccessViolation(
  cityId: string,
  ownedRegionIds: readonly string[],
  geometry: RegionGeometry,
): RegionAccessViolation {
  if (!getCoreRegionId(cityId)) return { regionIds: [], outside: true };
  const owned = new Set(normalizeOwnedRegionIds(cityId, ownedRegionIds));
  const blocked = new Set<string>();
  let outside = false;
  const check = (region: BundledRegion | null) => {
    if (region) {
      if (!owned.has(region.id)) blocked.add(region.id);
    } else {
      outside = true;
    }
  };
  for (const polyline of geometry.polylines ?? []) {
    const coverage = regionCoverageForPolyline(cityId, polyline, 250, [...owned]);
    for (const regionId of coverage.regionIds) if (!owned.has(regionId)) blocked.add(regionId);
    outside ||= coverage.outside;
  }
  for (const point of geometry.points ?? []) {
    check(findRegionAt(cityId, point[0], point[1], 300, [...owned]));
  }
  for (const polygon of geometry.polygons ?? []) {
    const ring = closeRing(polygon);
    const coverage = regionCoverageForPolyline(cityId, ring, 250, [...owned]);
    for (const regionId of coverage.regionIds) if (!owned.has(regionId)) blocked.add(regionId);
    outside ||= coverage.outside;
    const center = averagePoint(ring);
    check(findRegionAt(cityId, center[0], center[1], 300, [...owned]));
  }
  return { regionIds: [...blocked], outside };
}

/** 건설·계획 전환에서 보여 줄 한국어 안내. 막히는 지역이 없으면 null. */
export function describeRegionAccessViolation(
  cityId: string,
  ownedRegionIds: readonly string[],
  violation: RegionAccessViolation,
): string | null {
  if (!getCoreRegionId(cityId) || (violation.regionIds.length === 0 && !violation.outside)) return null;
  if (violation.regionIds.length === 0) {
    return "관리 지역 밖입니다. 인근 시·군을 먼저 구매한 뒤 건설하세요.";
  }
  const owned = normalizeOwnedRegionIds(cityId, ownedRegionIds);
  const regions = violation.regionIds.flatMap((regionId) => {
    const summary = REGION_SUMMARIES[regionId];
    return summary ? [{ region: summary, status: regionStatus(cityId, regionId, owned) }] : [];
  });
  const names = regions.map((item) => item.region.name);
  const visibleNames = names.slice(0, 3).join(", ");
  const more = names.length > 3 ? ` 외 ${names.length - 3}개 지역` : "";
  const locked = regions.filter((item) => item.status === "locked").map((item) => item.region.name);
  const lockedNote = locked.length > 0 ? ` 인접 지역을 먼저 구매해야 하는 곳: ${locked.slice(0, 2).join(", ")}${locked.length > 2 ? " 등" : ""}.` : "";
  return `다음 지역을 아직 보유하지 않았습니다: ${visibleNames}${more}. 지도에서 지역을 구매한 뒤 건설하세요.${lockedNote}`;
}

/** 점 하나가 속한 지역을 고르는 방법. 전국 후보를 쓰거나, 옛 세이브 지역 후보만 쓴다. */
type RegionLocator = (latitude: number, longitude: number, toleranceMeters: number, preferred: ReadonlySet<string>) => BundledRegion | null;

/** 선분을 일정 간격으로 표본화해 지나가는 지역을 모두 찾는다. 좁은 지역을 건너뛰지 않게 250m 간격을 쓴다. */
function coverageAlongPolyline(
  points: ReadonlyArray<readonly [number, number]>,
  stepMeters: number,
  preferred: ReadonlySet<string>,
  locate: RegionLocator,
): RegionCoverage {
  if (points.length === 0) return { regionIds: [], outside: true };
  const found = new Set<string>();
  let outside = false;
  const addPoint = (lat: number, lng: number) => {
    // 단순화한 이웃 경계 사이의 수백 m 틈에 표본이 떨어져도 관리 지역 밖으로 오판하지 않는다.
    const region = locate(lat, lng, 300, preferred);
    if (region) found.add(region.id);
    else outside = true;
  };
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

export function regionCoverageForPolyline(
  cityId: string,
  points: ReadonlyArray<readonly [number, number]>,
  stepMeters = 250,
  preferredRegionIds: readonly string[] = [],
): RegionCoverage {
  if (!getCoreRegionId(cityId)) return { regionIds: [], outside: true };
  return coverageAlongPolyline(points, stepMeters, new Set(preferredRegionIds), (lat, lng, tolerance, preferred) =>
    findRegionAt(cityId, lat, lng, tolerance, preferred));
}

/**
 * 한 점이 속한 지역. 단순화한 이웃 경계가 겹치는 얇은 띠에서는
 * 보유 지역 → 핵심 도시 → 경계 안쪽 깊이가 큰 지역 순으로 고른다.
 * 그래야 서울 안의 부천·고양 겹침이 서울 건설을 막지 않고, 실제 경계역도 서울로 남는다.
 *
 * 경계 상자로 후보를 좁힌 뒤 경계가 준비된 지역만 판정한다. 조각을 아직 불러오지 않은
 * 곳은 "데이터 밖"으로 본다. 호출 전에 ensureRegionGeometry로 필요한 조각을 불러와야 한다.
 */
export function findRegionAt(
  cityId: string,
  latitude: number,
  longitude: number,
  toleranceMeters = 0,
  preferredRegionIds: readonly string[] | ReadonlySet<string> = [],
): BundledRegion | null {
  const coreId = getCoreRegionId(cityId);
  if (!coreId) return null;
  const preferred = preferredRegionIds instanceof Set ? preferredRegionIds : new Set(preferredRegionIds);
  return pickRegionAt(coreId, latitude, longitude, toleranceMeters, preferred, candidatesNear(latitude, longitude, toleranceMeters),
    () => unloadedRegionMayContain(latitude, longitude));
}

/**
 * 경계 조각을 아직 못 받은 지역이 이 점을 품을 수 있는지(경계 상자 기준).
 * 그렇다면 근처 지역으로 넘겨 짓지 않는다: 아직 사지 않은 지역 안쪽 300m 띠를 보유 지역으로 잘못 볼 수 있다.
 */
function unloadedRegionMayContain(latitude: number, longitude: number): boolean {
  const index = regionIndexCells();
  const column = Math.floor((longitude - index.west) / INDEX_CELL_DEG);
  const row = Math.floor((latitude - index.south) / INDEX_CELL_DEG);
  if (column < 0 || row < 0 || column >= index.columns || row >= index.rows) return false;
  return index.cells[row * index.columns + column].some((regionId) => {
    const box = REGION_SUMMARIES[regionId].bounds;
    if (latitude < box[0] || latitude > box[2] || longitude < box[1] || longitude > box[3]) return false;
    return prepareRegion(regionId) === null;
  });
}

function pickRegionAt(
  coreId: string,
  latitude: number,
  longitude: number,
  toleranceMeters: number,
  preferred: ReadonlySet<string>,
  candidates: readonly PreparedRegion[],
  unresolvedNearby: () => boolean = () => false,
): BundledRegion | null {
  const matches: BundledRegion[] = [];
  for (const region of candidates) {
    if (preparedContains(region, latitude, longitude, 0, 0)) matches.push(region);
  }
  if (matches.length > 0) {
    const preferredMatches = matches.filter((region) => preferred.has(region.id));
    const pool = preferredMatches.length > 0 ? preferredMatches : matches;
    const core = pool.find((region) => region.id === coreId);
    if (core) return core;
    // 겹친 띠에서 더 깊이 들어간 지역이 실제 소속일 가능성이 높다.
    let best = pool[0];
    let bestDepth = distanceToRegionMeters(best, latitude, longitude);
    for (const region of pool.slice(1)) {
      const depth = distanceToRegionMeters(region, latitude, longitude);
      if (depth > bestDepth) {
        best = region;
        bestDepth = depth;
      }
    }
    return best;
  }
  if (toleranceMeters <= 0 || unresolvedNearby()) return null;
  const nearby: Array<{ region: BundledRegion; distance: number }> = [];
  for (const region of candidates) {
    const distance = distanceToRegionMeters(region, latitude, longitude);
    if (distance <= toleranceMeters) nearby.push({ region, distance });
  }
  const preferredNearby = nearby.filter((item) => preferred.has(item.region.id));
  const coreNearby = nearby.filter((item) => item.region.id === coreId);
  const pool = preferredNearby.length > 0 ? preferredNearby : coreNearby.length > 0 ? coreNearby : nearby;
  let nearest: { region: BundledRegion; distance: number } | null = null;
  for (const item of pool) {
    if (!nearest || item.distance < nearest.distance) nearest = item;
  }
  return nearest?.region ?? null;
}

/**
 * 경계 상자 색인. 0.1도 칸마다 그 칸과 겹치는 지역 id를 담아 두어,
 * 전국을 보유한 상태에서도 한 점의 후보를 몇 개로 좁힌다(건설 검토가 매 프레임 돈다).
 */
const INDEX_CELL_DEG = 0.1;
let regionIndex: { south: number; west: number; columns: number; rows: number; cells: string[][] } | null = null;

function regionIndexCells() {
  if (regionIndex) return regionIndex;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const summary of Object.values(REGION_SUMMARIES)) {
    south = Math.min(south, summary.bounds[0]);
    west = Math.min(west, summary.bounds[1]);
    north = Math.max(north, summary.bounds[2]);
    east = Math.max(east, summary.bounds[3]);
  }
  const columns = Math.max(1, Math.ceil((east - west) / INDEX_CELL_DEG) + 1);
  const rows = Math.max(1, Math.ceil((north - south) / INDEX_CELL_DEG) + 1);
  const cells: string[][] = Array.from({ length: rows * columns }, () => []);
  for (const summary of Object.values(REGION_SUMMARIES)) {
    const [boxSouth, boxWest, boxNorth, boxEast] = summary.bounds;
    const firstColumn = Math.max(0, Math.floor((boxWest - west) / INDEX_CELL_DEG));
    const lastColumn = Math.min(columns - 1, Math.floor((boxEast - west) / INDEX_CELL_DEG));
    const firstRow = Math.max(0, Math.floor((boxSouth - south) / INDEX_CELL_DEG));
    const lastRow = Math.min(rows - 1, Math.floor((boxNorth - south) / INDEX_CELL_DEG));
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let column = firstColumn; column <= lastColumn; column += 1) cells[row * columns + column].push(summary.id);
    }
  }
  regionIndex = { south, west, columns, rows, cells };
  return regionIndex;
}

/** 옛 세이브 지역 가운데 경계 상자가 이 점(허용 오차 포함)에 닿는 지역. 조각 상태와 무관하다. */
function legacyCandidatesNear(latitude: number, longitude: number, toleranceMeters: number): PreparedRegion[] {
  const latitudeGap = toleranceMeters / 110_540;
  const longitudeGap = toleranceMeters / (111_320 * Math.cos((latitude * Math.PI) / 180));
  const output: PreparedRegion[] = [];
  for (const regionId of LEGACY_REGION_IDS) {
    const box = REGION_SUMMARIES[regionId].bounds;
    if (latitude < box[0] - latitudeGap || latitude > box[2] + latitudeGap ||
        longitude < box[1] - longitudeGap || longitude > box[3] + longitudeGap) continue;
    const region = prepareRegion(regionId);
    if (region) output.push(region);
  }
  return output;
}

/** 경계 상자로 후보를 좁힌, 경계가 준비된 지역 목록. */
function candidatesNear(latitude: number, longitude: number, toleranceMeters: number): PreparedRegion[] {
  const index = regionIndexCells();
  const latitudeGap = toleranceMeters / 110_540;
  const longitudeGap = toleranceMeters / (111_320 * Math.cos((latitude * Math.PI) / 180));
  const firstColumn = Math.max(0, Math.floor((longitude - longitudeGap - index.west) / INDEX_CELL_DEG));
  const lastColumn = Math.min(index.columns - 1, Math.floor((longitude + longitudeGap - index.west) / INDEX_CELL_DEG));
  const firstRow = Math.max(0, Math.floor((latitude - latitudeGap - index.south) / INDEX_CELL_DEG));
  const lastRow = Math.min(index.rows - 1, Math.floor((latitude + latitudeGap - index.south) / INDEX_CELL_DEG));
  const output: PreparedRegion[] = [];
  const seen = new Set<string>();
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      for (const regionId of index.cells[row * index.columns + column]) {
        if (seen.has(regionId)) continue;
        seen.add(regionId);
        const box = REGION_SUMMARIES[regionId].bounds;
        if (latitude < box[0] - latitudeGap || latitude > box[2] + latitudeGap ||
            longitude < box[1] - longitudeGap || longitude > box[3] + longitudeGap) continue;
        const region = prepareRegion(regionId);
        if (region) output.push(region);
      }
    }
  }
  return output;
}

export function regionContains(region: BundledRegion, latitude: number, longitude: number): boolean {
  const prepared = settlePrepared(region);
  if (prepared) return preparedContains(prepared, latitude, longitude, 0, 0);
  let inside = false;
  for (const ring of region.rings) {
    if (pointInFlatRing(ring, latitude, longitude)) inside = !inside;
  }
  return inside;
}

/** 이미 경계가 준비된 지역이면 그 내부 캐시를 돌려준다(고리 상자가 없으면 만든다). */
function settlePrepared(region: BundledRegion): PreparedRegion | null {
  const prepared = settledRegions.get(region.id);
  if (prepared && prepared.rings === region.rings && prepared.ringBoxes) return prepared;
  const next = { ...region, ringBoxes: boxesOfRings(region.rings) } as PreparedRegion;
  settledRegions.set(region.id, next);
  return next;
}

/** 고리 상자로 거른 뒤 홀짝 규칙으로 내부를 판정한다. */
function preparedContains(region: PreparedRegion, latitude: number, longitude: number, latitudeGap: number, longitudeGap: number): boolean {
  let inside = false;
  for (let index = 0; index < region.rings.length; index += 1) {
    const box = region.ringBoxes[index];
    if (latitude < box.south - latitudeGap || latitude > box.north + latitudeGap ||
        longitude < box.west - longitudeGap || longitude > box.east + longitudeGap) continue;
    if (pointInFlatRing(region.rings[index], latitude, longitude)) inside = !inside;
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
 * v6 이전 세이브 마이그레이션: 이미 역·선로·차량기지가 있는 지역은 무료로 보유 처리한다.
 * 예전 65km 규칙 안에서 지은 시설이 잠기지 않게 한다. 계획(plans)은 아직 지어지지 않았으므로 보유 처리하지 않는다.
 *
 * 판정은 옛 세이브 지역(legacy.ts: 시작 도시 65km 원에 닿는 지역)의 실제 경계로만 한다.
 * 조각을 어디까지 불러 두었는지와 상관없이 같은 세이브는 항상 같은 목록을 받는다.
 * 옛 지역 어디에도 닿지 않는 자리(예: 65km 밖, 북한)는 보유 처리하지 않고 세이브는 그대로 연다.
 * 그 자리는 "관리 지역 밖"으로 남아 새 건설만 막고, 이미 지은 시설은 막지 않는다.
 * 상자만 겹치는 이웃은 보유 처리하지 않는다.
 */
export function grantLegacyOwnedRegions(cityId: string, usage: LegacyRegionUsage): string[] {
  const coreId = getCoreRegionId(cityId);
  if (!coreId) return [];
  const owned = new Set([coreId]);
  const locate: RegionLocator = (latitude, longitude, toleranceMeters, preferred) =>
    pickRegionAt(coreId, latitude, longitude, toleranceMeters, preferred, legacyCandidatesNear(latitude, longitude, toleranceMeters));
  const addCoverage = (points: CoordinateList | undefined) => {
    if (!points || points.length === 0) return;
    for (const regionId of coverageAlongPolyline(points, 250, owned, locate).regionIds) owned.add(regionId);
  };
  const addPoint = (latitude: number, longitude: number) => {
    const region = locate(latitude, longitude, 300, owned);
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
