/**
 * 시·군 지역 데이터 만들기.
 *
 *   node scripts/build-regions.mjs
 *
 * 네 핵심 도시(서울·부산·대전·광주)의 행정 경계와, 영토가 도시 중심 65km 원과
 * 실제로 겹치는 시·군 경계를 OpenStreetMap Overpass(캐시) 또는 Nominatim(OSM)에서
 * 받아 단순화한다. 인구는 행정안전부 주민등록인구통계 2026년 10월 말 기준(시·군 단위)을 쓴다.
 * 인접 지역은 경계를 공유하는지로 계산한다.
 *
 * 경계 데이터 © OpenStreetMap 기여자(ODbL).
 * 인구 데이터 © 행정안전부 주민등록인구통계.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = join(ROOT, "src", "data", "regions.ts");
const CACHE = process.env.REGION_CACHE ? join(ROOT, process.env.REGION_CACHE) : join(ROOT, "tmp", "region-cache");
const CACHE_GEOMETRY = join(CACHE, "geometry");
const CACHE_POPULATION = join(CACHE, "population");
mkdirSync(CACHE_GEOMETRY, { recursive: true });
mkdirSync(CACHE_POPULATION, { recursive: true });

/** src/main.ts cityConfigs.center와 같다. */
const CITIES = {
  seoul: { name: "서울특별시", center: [37.5665, 126.978], coreIds: [2297418] },
  busan: { name: "부산광역시", center: [35.1796, 129.0756], coreIds: [2396450] },
  daejeon: { name: "대전광역시", center: [36.3504, 127.3845], coreIds: [2349984] },
  // 2026년 통합 전 광주광역시의 5개 자치구 경계를 합쳐 도시 하나로 쓴다.
  gwangju: { name: "광주광역시", center: [35.1595, 126.8526], coreIds: [4162635, 7348583, 7348741, 7348758, 7348759] },
};
/** 핵심 도시와 같은 광역시의 구역은 시·군 구매 단위가 아니므로 뺀다. */
const CORE_CODE_PREFIX = { seoul: "11", busan: "26", daejeon: "30", gwangju: "29" };
/**
 * 65km 목록에 없는 특별자치시(세종)와, 구매 단위가 구가 아닌 다른 광역시는
 * 도시 하나를 한 지역으로 포함한다. 예전 65km 규칙 안에 지은 시설을 마이그레이션에서
 * 빠짐없이 보유 처리하려면 이 지역들도 게임 세계에 있어야 한다.
 */
const EXTRA_CANDIDATES = {
  seoul: [{ code: "2800000000", name: "인천광역시", relationId: 2297419, center: [37.4563, 126.7052] }],
  busan: [
    { code: "3100000000", name: "울산광역시", relationId: 2395867, center: [35.5384, 129.3114] },
    // 달성군·군위군은 대구광역시의 일부이므로 구 단위로 팔지 않고 도시 하나로 취급한다.
    { code: "2700000000", name: "대구광역시", relationId: 2395674, center: [35.8714, 128.6014] },
  ],
  daejeon: [{ code: "3611000000", name: "세종특별자치시", relationId: 2349795, center: [36.5699703, 127.2692668] }],
};
const CANDIDATE_RADIUS_KM = 65;
const SIMPLIFY_METERS = 250;
const MAX_SEGMENT_GAP_METERS = 900;

const ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

const NOMINATIM_LOOKUP = "https://nominatim.openstreetmap.org/lookup";
const MOIS_LOCATIONS_URL = "https://jumin.mois.go.kr/selectHangkikcdListAjax.do";
const MOIS_STAT_URL = "https://jumin.mois.go.kr/statMonth.do";
const POPULATION_YEAR = 2026;
const POPULATION_MONTH = 10;
const MOIS_PROVINCE_BY_PREFIX = {
  11: "1100000000",
  12: "1200000000",
  26: "2600000000",
  27: "2700000000",
  28: "2800000000",
  30: "3000000000",
  31: "3100000000",
  36: "3600000000",
  41: "4100000000",
  43: "4300000000",
  44: "4400000000",
  47: "4700000000",
  48: "4800000000",
  50: "5000000000",
  51: "5100000000",
  52: "5200000000",
};

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function overpass(query, cacheName) {
  const cacheFile = join(CACHE_GEOMETRY, `${cacheName}.json`);
  if (existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8"));
  let lastError;
  for (const endpoint of ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": "draw-gyotong region builder", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(90_000),
      });
      const text = await response.text();
      if (!text.trimStart().startsWith("{")) throw new Error(`${endpoint}: HTTP ${response.status} ${text.slice(0, 120)}`);
      const data = JSON.parse(text);
      if (data.remark) throw new Error(`${endpoint}: ${data.remark}`);
      writeFileSync(cacheFile, text);
      console.log(`  OSM ${cacheName} ← ${new URL(endpoint).host}`);
      return data;
    } catch (error) {
      lastError = error;
      console.warn(`  OSM ${cacheName} 실패: ${String(error).slice(0, 160)}`);
    }
  }
  throw lastError;
}

function geoJsonRings(geometry) {
  if (!geometry || typeof geometry !== "object") return [];
  if (geometry.type === "Polygon" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.map((ring) => ring.map(([lon, lat]) => [lat, lon]));
  }
  if (geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.flatMap((polygon) => polygon.map((ring) => ring.map(([lon, lat]) => [lat, lon])));
  }
  return [];
}

async function fetchRelationGeometry(id) {
  const overpassCache = join(CACHE_GEOMETRY, `relation-${id}.json`);
  if (existsSync(overpassCache)) {
    const data = JSON.parse(readFileSync(overpassCache, "utf8"));
    const relation = data.elements?.find((element) => element.type === "relation" && element.id === id);
    const rings = relation ? relationRings(relation) : [];
    if (rings.length === 0) throw new Error(`relation ${id}의 경계 고리를 만들지 못했습니다.`);
    return { id, name: relation.tags?.name ?? "", rings };
  }
  const nominatimCache = join(CACHE_GEOMETRY, `nominatim-${id}.json`);
  if (existsSync(nominatimCache)) {
    const cached = JSON.parse(readFileSync(nominatimCache, "utf8"));
    if (!cached?.rings?.length) throw new Error(`relation ${id}의 캐시된 경계 고리가 없습니다.`);
    return cached;
  }
  let lastError;
  for (const attempt of [0, 1]) {
    try {
      const response = await fetch(`${NOMINATIM_LOOKUP}?osm_ids=R${id}&format=jsonv2&polygon_geojson=1`, {
        headers: { "User-Agent": "draw-gyotong region builder (one-time administrative boundary build)", "Accept": "application/json" },
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
      const data = await response.json();
      const item = Array.isArray(data) ? data[0] : null;
      const rings = geoJsonRings(item?.geojson);
      if (rings.length === 0) throw new Error(`Nominatim relation ${id} geometry missing`);
      const result = { id, name: item.name ?? "", rings };
      writeFileSync(nominatimCache, JSON.stringify(result));
      console.log(`  OSM relation-${id} ← Nominatim`);
      await sleep(1_100);
      return result;
    } catch (error) {
      lastError = error;
      console.warn(`  Nominatim ${id} 실패(${attempt + 1}): ${String(error).slice(0, 120)}`);
      await sleep(1_500);
    }
  }
  const data = await overpass(`[out:json][timeout:120];relation(id:${id});out geom;`, `relation-${id}`);
  const relation = data.elements?.find((element) => element.type === "relation" && element.id === id);
  const rings = relation ? relationRings(relation) : [];
  if (rings.length === 0) throw lastError ?? new Error(`relation ${id} not found`);
  return { id, name: relation.tags?.name ?? "", rings };
}

async function fetchAdmin6Bounds() {
  return overpass(
    '[out:json][timeout:120];relation["boundary"="administrative"]["admin_level"="6"](33.0,124.0,39.0,132.0);out tags center bb;',
    "admin6-bounds",
  );
}

async function fetchMoisLocations() {
  const cacheFile = join(CACHE, "mois-locations.json");
  if (existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8"));
  const response = await fetch(MOIS_LOCATIONS_URL, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`MOIS locations HTTP ${response.status}`);
  const data = await response.json();
  writeFileSync(cacheFile, JSON.stringify(data));
  return data;
}

function populationCacheFile(code) {
  return join(CACHE_POPULATION, `${code}.json`);
}

async function getMoisCookie() {
  const response = await fetch(MOIS_STAT_URL, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`MOIS page HTTP ${response.status}`);
  const cookies = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie")].filter(Boolean);
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function fetchProvincePopulation(code, name) {
  const cacheFile = populationCacheFile(code);
  if (existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8"));
  const response = await fetch(MOIS_STAT_URL, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`MOIS page HTTP ${response.status}`);
  const html = await response.text();
  const tableStart = html.indexOf('<table class="tbl_type1"');
  const tableEnd = html.indexOf("</table>", tableStart);
  if (tableStart < 0 || tableEnd < 0) throw new Error("인구 표를 찾지 못했습니다.");
  const table = html.slice(tableStart, tableEnd);
  for (const row of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)]
      .map((cell) => cell[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim());
    const nameIndex = cells.findIndex((cell) => cell === name);
    if (nameIndex < 0) continue;
    const population = Number.parseInt((cells[nameIndex + 1] ?? "").replace(/,/g, ""), 10);
    if (!Number.isFinite(population) || population <= 0) continue;
    const result = { code, name, population, year: POPULATION_YEAR, month: POPULATION_MONTH, source: "행정안전부 주민등록인구통계" };
    writeFileSync(cacheFile, JSON.stringify(result));
    return result;
  }
  throw new Error(`${name} 광역시 인구 행을 찾지 못했습니다.`);
}

async function fetchPopulation(code, name) {
  const cacheFile = populationCacheFile(code);
  if (existsSync(cacheFile)) {
    const cached = JSON.parse(readFileSync(cacheFile, "utf8"));
    if (!(cached.population > 0)) throw new Error(`${name}(${code})의 캐시된 인구가 없습니다.`);
    return cached;
  }
  if (/^\d{2}0{8}$/.test(code)) return fetchProvincePopulation(code, name);
  const province = MOIS_PROVINCE_BY_PREFIX[code.slice(0, 2)];
  if (!province) throw new Error(`${name}(${code})의 시도 코드를 찾지 못했습니다.`);
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const cookie = await getMoisCookie();
      const body = new URLSearchParams({
        sltOrgType: "2",
        nowYear: String(POPULATION_YEAR),
        searchYearMonth: "month",
        gender: "gender",
        genderPer: "genderPer",
        generation: "generation",
        sltOrgLvl1: province,
        sltOrgLvl2: code,
        searchYearStart: String(POPULATION_YEAR),
        searchMonthStart: String(POPULATION_MONTH).padStart(2, "0"),
        searchYearEnd: String(POPULATION_YEAR),
        searchMonthEnd: String(POPULATION_MONTH).padStart(2, "0"),
        sltOrderType: "1",
        sltOrderValue: "ASC",
        category: "month",
        state: "1",
      });
      const response = await fetch(MOIS_STAT_URL, {
        method: "POST",
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Content-Type": "application/x-www-form-urlencoded",
          "Referer": MOIS_STAT_URL,
          "Cookie": cookie,
        },
        body,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const tableStart = html.indexOf('<table class="tbl_type1"');
      const tableEnd = html.indexOf("</table>", tableStart);
      if (tableStart < 0 || tableEnd < 0) throw new Error("인구 표를 찾지 못했습니다.");
      const table = html.slice(tableStart, tableEnd);
      for (const row of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
        const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)]
          .map((cell) => cell[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim());
        const nameIndex = cells.findIndex((cell) => cell === name);
        if (nameIndex < 0) continue;
        const population = Number.parseInt((cells[nameIndex + 1] ?? "").replace(/,/g, ""), 10);
        if (!Number.isFinite(population) || population <= 0) continue;
        const result = { code, name, population, year: POPULATION_YEAR, month: POPULATION_MONTH, source: "행정안전부 주민등록인구통계" };
        writeFileSync(cacheFile, JSON.stringify(result));
        return result;
      }
      throw new Error(`${name} 행을 찾지 못했습니다.`);
    } catch (error) {
      lastError = error;
      await sleep(400 * (attempt + 1));
    }
  }
  throw lastError;
}

/** 위도 보정 평면(m)으로: x 동, y 북 */
function planar(latitude0) {
  const cos = Math.cos((latitude0 * Math.PI) / 180);
  return ([lat, lng]) => ({ x: lng * 111_320 * cos, y: lat * 110_540 });
}

function haversineKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 도시 중심에서 행정구역 경계 상자의 가장 가까운 점까지 거리(km). 후보를 넉넉히 고르는 1차 필터. */
function boundsDistanceKm(center, bounds) {
  if (!bounds) return Infinity;
  const latitude = Math.min(bounds.maxlat, Math.max(bounds.minlat, center[0]));
  const longitude = Math.min(bounds.maxlon, Math.max(bounds.minlon, center[1]));
  return haversineKm(center, [latitude, longitude]);
}

/** 점이 고리 안쪽인지(홀짝 규칙). 행정구역 영토와 65km 원의 실제 교차 판정에 쓴다. */
function pointInRings(rings, [latitude, longitude]) {
  let inside = false;
  for (const ring of rings) {
    let inRing = false;
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
      const [currentLat, currentLng] = ring[index];
      const [previousLat, previousLng] = ring[previous];
      if (currentLng > longitude !== previousLng > longitude &&
          latitude < ((previousLat - currentLat) * (longitude - currentLng)) / (previousLng - currentLng) + currentLat) {
        inRing = !inRing;
      }
    }
    if (inRing) inside = !inside;
  }
  return inside;
}

/** 점에서 경계 고리까지의 최소 거리(m). 중심이 지역 밖일 때 영토 교차를 판정한다. */
function distanceToRingsMeters(rings, [latitude, longitude]) {
  const cos = Math.cos((latitude * Math.PI) / 180);
  const pointX = longitude * 111_320 * cos;
  const pointY = latitude * 110_540;
  let nearest = Infinity;
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const next = (index + 1) % ring.length;
      const [aLat, aLng] = ring[index];
      const [bLat, bLng] = ring[next];
      const ax = aLng * 111_320 * cos;
      const ay = aLat * 110_540;
      const bx = bLng * 111_320 * cos;
      const by = bLat * 110_540;
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared > 0 ? Math.max(0, Math.min(1, ((pointX - ax) * dx + (pointY - ay) * dy) / lengthSquared)) : 0;
      nearest = Math.min(nearest, Math.hypot(pointX - (ax + dx * t), pointY - (ay + dy * t)));
    }
  }
  return nearest;
}

/** 행정구역 영토가 도시 중심의 65km 원과 실제로 겹치는지. 중심점 거리만 보던 예전 필터를 대신한다. */
function intersectsRadius(rings, center, radiusKm) {
  if (pointInRings(rings, center)) return true;
  return distanceToRingsMeters(rings, center) <= radiusKm * 1000 + 1;
}

const keyOf = ([lat, lng]) => `${lat.toFixed(7)},${lng.toFixed(7)}`;
const samePoint = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;

/** 끝점이 같은 way들을 이어 닫힌 고리를 만든다. OSM 경계 relation의 outer way 순서는 보장되지 않는다. */
function assembleRings(ways) {
  const cleaned = ways
    .map((way) => way.filter((point, index) => index === 0 || !samePoint(point, way[index - 1])))
    .filter((way) => way.length >= 2);
  const endpoints = new Map();
  cleaned.forEach((way, index) => {
    for (const end of [0, 1]) {
      const key = keyOf(end === 0 ? way[0] : way[way.length - 1]);
      endpoints.set(key, [...(endpoints.get(key) ?? []), index]);
    }
  });
  const used = new Set();
  const rings = [];
  for (let index = 0; index < cleaned.length; index += 1) {
    if (used.has(index)) continue;
    const current = [...cleaned[index]];
    used.add(index);
    let guard = 0;
    while (!samePoint(current[0], current[current.length - 1]) && guard < cleaned.length + 2) {
      guard += 1;
      const nextIndex = (endpoints.get(keyOf(current[current.length - 1])) ?? []).find((candidate) => !used.has(candidate));
      if (nextIndex === undefined) break;
      used.add(nextIndex);
      const next = cleaned[nextIndex];
      if (samePoint(current[current.length - 1], next[0])) current.push(...next.slice(1));
      else current.push(...[...next].reverse().slice(1));
    }
    if (samePoint(current[0], current[current.length - 1])) {
      current.pop();
      rings.push(current);
    }
  }
  return rings;
}

function relationRings(relation) {
  const outers = (relation.members ?? [])
    .filter((member) => member.type === "way" && (member.role === "outer" || member.role === "") && Array.isArray(member.geometry) && member.geometry.length >= 2)
    .map((member) => member.geometry.map((point) => [point.lat, point.lon]));
  return assembleRings(outers);
}

/** Douglas–Peucker(평면 m 기준). 닫힌 고리는 첫 점을 끝에 붙여 계산하고 다시 뗀다. */
function simplifyRing(points, tolerance, toPlane) {
  if (points.length <= 3) return points;
  const source = [...points, points[0]];
  const plane = source.map(toPlane);
  const keep = new Uint8Array(source.length);
  keep[0] = 1;
  keep[source.length - 1] = 1;
  const stack = [[0, source.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    const a = plane[start];
    const b = plane[end];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    let best = -1;
    let bestDistance = tolerance;
    for (let index = start + 1; index < end; index += 1) {
      const p = plane[index];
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
  return source.filter((_, index) => keep[index]).slice(0, -1);
}

function flattenRing(ring) {
  return ring.flatMap(([lat, lng]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
}

function ringAreaKm2(ring, toPlane) {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = toPlane(ring[index]);
    const b = toPlane(ring[(index + 1) % ring.length]);
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area / 2 / 1e6);
}

function ringCentroid(ring, toPlane) {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = toPlane(ring[index]);
    const b = toPlane(ring[(index + 1) % ring.length]);
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-6) return null;
  const centroid = { x: x / (3 * area), y: y / (3 * area) };
  const cos = Math.cos((ring[0][0] * Math.PI) / 180);
  return [centroid.y / 110_540, centroid.x / (111_320 * cos)];
}

function pointInRing(ring, [lat, lng]) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [currentLat, currentLng] = ring[index];
    const [previousLat, previousLng] = ring[previous];
    if (currentLng > lng !== previousLng > lng && lat < ((previousLat - currentLat) * (lng - currentLng)) / (previousLng - currentLng) + currentLat) inside = !inside;
  }
  return inside;
}

function labelPoint(rings, fallback) {
  const latitude0 = fallback[0];
  const toPlane = planar(latitude0);
  let best = null;
  let bestArea = 0;
  for (const ring of rings) {
    const area = ringAreaKm2(ring, toPlane);
    if (area > bestArea) {
      bestArea = area;
      best = ring;
    }
  }
  const centroid = best ? ringCentroid(best, toPlane) : null;
  if (centroid && pointInRing(best, centroid)) return centroid.map((value) => Math.round(value * 1e5) / 1e5);
  if (rings.length > 0) {
    const first = rings[0][0];
    if (pointInRing(rings[0], first)) return [Math.round(first[0] * 1e5) / 1e5, Math.round(first[1] * 1e5) / 1e5];
  }
  return fallback;
}

function boundsGapMeters(a, b) {
  const cos = Math.cos(((a.south + a.north) / 2) * Math.PI / 180);
  const dx = Math.max(0, b.west - a.east, a.west - b.east) * 111_320 * cos;
  const dy = Math.max(0, b.south - a.north, a.south - b.north) * 110_540;
  return Math.hypot(dx, dy);
}

function boundsOfRings(rings) {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const ring of rings) {
    for (const [lat, lng] of ring) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  return { south, north, west, east };
}

function sharedVertexCount(left, right) {
  const rightKeys = new Set();
  for (const ring of right) for (const point of ring) rightKeys.add(keyOf(point));
  let count = 0;
  for (const ring of left) {
    for (const point of ring) {
      if (!rightKeys.has(keyOf(point))) continue;
      count += 1;
      if (count >= 2) return count;
    }
  }
  return count;
}

/** 경계가 닿아 있으면 true. OSM 경계는 이웃과 way를 공유하므로 꼭짓점 2개 이상이 같으면 국경을 공유한다. */
function adjacent(left, right) {
  if (boundsGapMeters(boundsOfRings(left), boundsOfRings(right)) > MAX_SEGMENT_GAP_METERS) return false;
  return sharedVertexCount(left, right) >= 2;
}

function candidateMatches(moisLocations) {
  const byName = new Map();
  for (const location of moisLocations.locations ?? []) {
    const name = location.sikunkunm;
    if (!name || name.endsWith("구")) continue;
    const code = location.hangkikcd;
    if (!code || !MOIS_PROVINCE_BY_PREFIX[code.slice(0, 2)]) continue;
    byName.set(name, [...(byName.get(name) ?? []), code]);
  }
  return byName;
}

function chooseCode(element, codesByName, validCodes) {
  const tagged = (element.tags?.["ref:KR:mois:admin"] ?? "").split(";").find((code) => /^\d{10}$/.test(code));
  // 2026년 전남·광주 통합처럼 OSM의 옛 행정기관코드는 현재 주민등록 코드가 아니다. 이름으로 다시 찾는다.
  if (tagged && validCodes.has(tagged)) return tagged;
  const name = element.tags?.name;
  const codes = codesByName.get(name);
  return codes?.length === 1 ? codes[0] : null;
}

async function main() {
  console.log("행정구역 중심과 인구 목록을 준비합니다.");
  const [admin6, moisLocations] = await Promise.all([fetchAdmin6Bounds(), fetchMoisLocations()]);
  const codesByName = candidateMatches(moisLocations);
  const validCodes = new Set((moisLocations.locations ?? []).map((location) => location.hangkikcd));
  const geometryCache = new Map();
  const citySpecs = {};

  for (const [cityId, city] of Object.entries(CITIES)) {
    const candidates = new Map();
    const extraPrefixes = new Set((EXTRA_CANDIDATES[cityId] ?? []).map((extra) => extra.code.slice(0, 2)));
    for (const element of admin6.elements ?? []) {
      const name = element.tags?.name;
      if (!name || name.endsWith("구") || !element.bounds) continue;
      const center = element.center
        ? [element.center.lat, element.center.lon]
        : [(element.bounds.minlat + element.bounds.maxlat) / 2, (element.bounds.minlon + element.bounds.maxlon) / 2];
      // 1차 후보는 넉넉히 잡는다(중심 또는 경계 상자가 65km 안). 실제 포함 여부는 경계를 받은 뒤 영토로 판정한다.
      if (haversineKm(city.center, center) > CANDIDATE_RADIUS_KM &&
          boundsDistanceKm(city.center, element.bounds) > CANDIDATE_RADIUS_KM) continue;
      const code = chooseCode(element, codesByName, validCodes);
      if (!code || code.startsWith(CORE_CODE_PREFIX[cityId]) || extraPrefixes.has(code.slice(0, 2))) continue;
      candidates.set(code, { id: `adm-${code}`, code, name, relationId: element.id, center });
    }
    for (const extra of EXTRA_CANDIDATES[cityId] ?? []) {
      candidates.set(extra.code, { ...extra, id: `adm-${extra.code}`, labelCenter: extra.center, alwaysInclude: true });
    }
    citySpecs[cityId] = { ...city, candidates: [...candidates.values()].sort((a, b) => a.code.localeCompare(b.code)) };
  }

  const allRelationIds = new Set();
  for (const city of Object.values(citySpecs)) {
    for (const id of city.coreIds) allRelationIds.add(id);
    for (const candidate of city.candidates) allRelationIds.add(candidate.relationId);
  }
  console.log(`경계 ${allRelationIds.size}개를 받습니다.`);
  for (const id of allRelationIds) {
    if (geometryCache.has(id)) continue;
    const geometry = await fetchRelationGeometry(id);
    if (!geometry?.rings?.length) throw new Error(`relation ${id}의 경계 고리를 만들지 못했습니다.`);
    geometryCache.set(id, geometry);
  }

  // 후보를 경계 상자로 넉넉히 받은 뒤, 실제 영토가 65km 원과 겹치는 시·군만 남긴다.
  console.log("65km 영토 교차를 판정합니다.");
  for (const [cityId, city] of Object.entries(citySpecs)) {
    const included = [];
    let excluded = 0;
    for (const candidate of city.candidates) {
      const geometry = geometryCache.get(candidate.relationId);
      if (!geometry?.rings?.length) throw new Error(`${candidate.name}(${candidate.code})의 경계 고리가 없습니다.`);
      if (!candidate.alwaysInclude && !intersectsRadius(geometry.rings, city.center, CANDIDATE_RADIUS_KM)) {
        excluded += 1;
        continue;
      }
      included.push(candidate);
    }
    city.candidates = included;
    console.log(`  ${cityId}: ${included.length}개 포함 · ${excluded}개 제외`);
  }

  console.log("인구를 받습니다.");
  const population = new Map();
  const allCodes = new Set(Object.values(citySpecs).flatMap((city) => city.candidates.map((candidate) => candidate.code)));
  let populationIndex = 0;
  for (const code of allCodes) {
    const candidate = Object.values(citySpecs).flatMap((city) => city.candidates).find((item) => item.code === code);
    if (!candidate) throw new Error(`${code} 후보를 찾지 못했습니다.`);
    population.set(code, await fetchPopulation(code, candidate.name));
    populationIndex += 1;
    if (populationIndex % 10 === 0) console.log(`  인구 ${populationIndex}/${allCodes.size}`);
    await sleep(80);
  }

  const source = `경계 © OpenStreetMap 기여자(ODbL), ${new Date().toISOString().slice(0, 10)} 추출 · 인구 © 행정안전부 주민등록인구통계 2026년 10월 말 기준`;
  const output = {
    source,
    populationYear: POPULATION_YEAR,
    populationMonth: POPULATION_MONTH,
    cities: {},
  };
  const sizeReport = [];

  for (const [cityId, city] of Object.entries(citySpecs)) {
    const coreRings = city.coreIds.flatMap((id) => geometryCache.get(id)?.rings ?? []);
    if (coreRings.length === 0) throw new Error(`${city.name} 핵심 경계를 만들지 못했습니다.`);
    const regions = city.candidates.map((candidate) => {
      const rings = geometryCache.get(candidate.relationId)?.rings ?? [];
      if (rings.length === 0) throw new Error(`${candidate.name}(${candidate.code})의 경계 고리가 비어 있습니다.`);
      return { ...candidate, rings };
    });
    const core = {
      id: cityId,
      name: city.name,
      population: 0,
      center: city.center,
      rings: coreRings,
      relationId: city.coreIds[0],
    };
    const all = [core, ...regions];
    const adjacency = new Map(all.map((region) => [region.id, new Set()]));
    for (let leftIndex = 0; leftIndex < all.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < all.length; rightIndex += 1) {
        const left = all[leftIndex];
        const right = all[rightIndex];
        if (!adjacent(left.rings, right.rings)) continue;
        adjacency.get(left.id).add(right.id);
        adjacency.get(right.id).add(left.id);
      }
    }
    // 섬처럼 육로로 이어지지 않는 지역도 65km 안의 영토라면 데이터에 남긴다.
    // 새 게임에서는 인접 구매로 닿지 않아 잠금 상태일 수 있지만, 기존 세이브 마이그레이션은 해당 지역을 보유 처리한다.
    const latitude0 = city.center[0];
    const toPlane = planar(latitude0);
    const simplified = all.map((region) => {
      const rings = region.rings
        .map((ring) => simplifyRing(ring, SIMPLIFY_METERS, toPlane))
        .filter((ring) => ring.length >= 3)
        .map(flattenRing)
        .filter((ring) => ring.length >= 6);
      if (rings.length === 0) throw new Error(`${region.name}(${region.code})의 단순화 경계가 비어 있습니다.`);
      const populationValue = region.id === core.id ? 0 : population.get(region.code)?.population;
      if (region.id !== core.id && !(populationValue > 0)) throw new Error(`${region.name}(${region.code})의 인구를 찾지 못했습니다.`);
      return {
        id: region.id,
        name: region.name,
        population: populationValue,
        center: region.id === core.id ? city.center : region.labelCenter ?? labelPoint(region.rings, region.center),
        rings,
      };
    });
    const simplifiedIds = new Set(simplified.map((region) => region.id));
    const adjacencyOut = {};
    for (const region of simplified) {
      adjacencyOut[region.id] = [...(adjacency.get(region.id) ?? [])]
        .filter((id) => simplifiedIds.has(id))
        .sort((left, right) => left.localeCompare(right));
    }
    output.cities[cityId] = {
      coreId: core.id,
      regions: simplified.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name, "ko")),
      adjacency: adjacencyOut,
    };
    sizeReport.push({
      cityId,
      regions: simplified.length,
      points: simplified.reduce((sum, region) => sum + region.rings.reduce((ringSum, ring) => ringSum + ring.length / 2, 0), 0),
    });
  }

  const header = `// 자동 생성 파일: node scripts/build-regions.mjs. 손으로 고치지 않는다.
// ${output.source}
// 좌표는 [위도, 경도]를 이어 붙인 평평한 배열이고, 마지막 점은 첫 점과 같지 않다.
// 인접 그래프는 경계를 공유하는 시·군끼리 연결한다.

export type BundledRegion = {
  id: string;
  name: string;
  /** 행정안전부 주민등록인구(명). 핵심 도시는 매입 대상이 아니므로 0. */
  population: number;
  /** 이름표를 놓을 경계 안쪽 좌표 [위도, 경도] */
  center: [number, number];
  rings: number[][];
};

export type BundledCityRegions = {
  coreId: string;
  regions: BundledRegion[];
  adjacency: Record<string, string[]>;
};

export const REGION_DATA_SOURCE = ${JSON.stringify(output.source)};
export const REGION_POPULATION_YEAR = ${output.populationYear};
export const REGION_POPULATION_MONTH = ${output.populationMonth};

export const BUNDLED_CITY_REGIONS: Record<"seoul" | "busan" | "daejeon" | "gwangju", BundledCityRegions> = `;
  writeFileSync(OUTPUT, `${header}${JSON.stringify(output.cities)};\n`);
  const bytes = Buffer.byteLength(readFileSync(OUTPUT));
  console.log(`\n${OUTPUT} (${(bytes / 1024).toFixed(1)} KB)`);
  for (const report of sizeReport) {
    console.log(`  ${report.cityId}: ${report.regions}개 지역 · ${report.points}점`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
