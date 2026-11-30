/**
 * 시·군 지역 데이터 만들기.
 *
 *   node scripts/build-regions.mjs
 *
 * 남한 전체의 시·군 경계를 OpenStreetMap Overpass(캐시) 또는 Nominatim(OSM)에서 받아
 * 단순화하고, 시·도별 조각 파일로 나눠 저장한다. 인구는 행정안전부 주민등록인구통계
 * 2026년 10월 말 기준(시·군 단위)을 쓴다. 인접 지역은 경계를 공유하는지로 계산하고,
 * 경계를 공유하지 않는 섬(제주·울릉 등)은 가장 가까운 지역과 이어 주는 다리를 기록한다.
 *
 * 결과물:
 *   src/data/regions/index.ts        작은 색인(이름·인구·경계 상자·인접 그래프)
 *   src/data/regions/legacy.ts       옛 세이브(65km 시절) 판정용 경계. 항상 실린다.
 *   src/data/regions/chunk-*.ts      나머지 시·도별 경계 고리(필요할 때만 불러오는 조각)
 *
 * 경계 데이터 © OpenStreetMap 기여자(ODbL).
 * 인구 데이터 © 행정안전부 주민등록인구통계.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_DIR = join(ROOT, "src", "data", "regions");
const OUTPUT_INDEX = join(OUTPUT_DIR, "index.ts");
const OUTPUT_LEGACY = join(OUTPUT_DIR, "legacy.ts");
const CACHE = process.env.REGION_CACHE ? join(ROOT, process.env.REGION_CACHE) : join(ROOT, "tmp", "region-cache");
const CACHE_GEOMETRY = join(CACHE, "geometry");
const CACHE_POPULATION = join(CACHE, "population");
mkdirSync(CACHE_GEOMETRY, { recursive: true });
mkdirSync(CACHE_POPULATION, { recursive: true });
mkdirSync(OUTPUT_DIR, { recursive: true });

/**
 * 남한 시·도. 시·도 하나가 경계 조각 파일 하나가 된다.
 * 광주광역시(29)는 2026년 전남광주통합특별시(12)로 합쳐졌으므로 조각은 12 하나로 둔다.
 */
const PROVINCES = {
  11: { id: "seoul", name: "서울특별시", metro: true },
  12: { id: "jeonnam", name: "전남광주통합특별시", metro: false },
  26: { id: "busan", name: "부산광역시", metro: true },
  27: { id: "daegu", name: "대구광역시", metro: true },
  28: { id: "incheon", name: "인천광역시", metro: true },
  30: { id: "daejeon", name: "대전광역시", metro: true },
  31: { id: "ulsan", name: "울산광역시", metro: true },
  36: { id: "sejong", name: "세종특별자치시", metro: true },
  41: { id: "gyeonggi", name: "경기도", metro: false },
  43: { id: "chungbuk", name: "충청북도", metro: false },
  44: { id: "chungnam", name: "충청남도", metro: false },
  47: { id: "gyeongbuk", name: "경상북도", metro: false },
  48: { id: "gyeongnam", name: "경상남도", metro: false },
  50: { id: "jeju", name: "제주특별자치도", metro: false },
  51: { id: "gangwon", name: "강원특별자치도", metro: false },
  52: { id: "jeonbuk", name: "전북특별자치도", metro: false },
};
/**
 * 통합 전 전라남도(46)·광주광역시(29) 코드는 통합 시·도(12)의 조각으로 모은다.
 * 행정안전부 목록은 12를 쓰고 OSM 경계는 아직 46·29를 쓰기 때문에 양쪽을 맞춰야 한다.
 */
const PROVINCE_OF_PREFIX = { 29: "12", 46: "12" };
/**
 * 게임 시작 도시. 도시 하나가 시작 시 보유한 한 지역이고, 경계는 아래 relation(자치구)을 합쳐 만든다.
 * 광주는 2026년 통합 전 5개 자치구(동구·서구·남구·북구·광산구) 경계를 합쳐 도시 하나로 쓴다.
 * 광산구(7348758)를 빼면 서쪽 1/3이 빠져 광주송정역·첨단·하남산단이 게임 세계에서 사라진다.
 */
const CITIES = {
  seoul: { name: "서울특별시", province: "11", center: [37.5665, 126.978], relationIds: [2297418] },
  busan: { name: "부산광역시", province: "26", center: [35.1796, 129.0756], relationIds: [2396450] },
  daejeon: { name: "대전광역시", province: "30", center: [36.3504, 127.3845], relationIds: [2349984] },
  gwangju: {
    name: "광주광역시",
    // 광주광역시(29)는 2026년 전남광주통합특별시(12)로 합쳐졌다. 경계도 통합 시·도 조각에 넣는다.
    province: "12",
    center: [35.1595, 126.8526],
    relationIds: [4162635, 7348583, 7348741, 7348758, 7348759],
  },
};
/**
 * 구매 단위가 구가 아닌 광역시·특별자치시는 도시 하나를 한 지역으로 쓴다.
 * code는 행정안전부 행정기관코드(시·도 단위)이고, 경계는 시·도 relation 하나를 그대로 쓴다.
 * 서울·부산·대전·광주는 게임 시작 도시라 위 CITIES에서 만든다.
 */
const METRO_UNITS = {
  2800000000: { name: "인천광역시", province: "28", relationId: 2297419 },
  2700000000: { name: "대구광역시", province: "27", relationId: 2395674 },
  3100000000: { name: "울산광역시", province: "31", relationId: 2395867 },
  3611000000: { name: "세종특별자치시", province: "36", relationId: 2349795 },
};
/** 단순화 허용 오차: 핵심 도시에서 먼 지역은 조금 더 거칠게 줄여 조각 파일을 가볍게 유지한다. */
const SIMPLIFY_NEAR_METERS = 250;
const SIMPLIFY_FAR_METERS = 400;
const SIMPLIFY_FAR_KM = 120;
/** 이보다 작은 섬 고리는 지도 어느 배율에서도 보이지 않으므로 버린다(해안 시·군의 점 수를 크게 줄인다). */
const MIN_ISLAND_AREA_KM2 = 0.075;
/** 육로로 이어지지 않는 섬(울릉도 등)을 가장 가까운 지역과 잇는 다리의 최대 길이(km). 이보다 멀면 받은 경계가 잘못된 것으로 본다. */
const MAX_BRIDGE_KM = 200;
/** 이 거리(km) 안의 지역끼리만 경계 공유를 따진다. */
const ADJACENCY_WINDOW_KM = 80;
/**
 * 옛 세이브(65km 규칙 시절)가 지을 수 있었던 지역. 시작 도시 중심 65km 원에 닿는 시·군 경계를
 * legacy.ts에 정적으로 싣는다. 판정 허용 오차 300m를 더해, 원 안 표본의 판정이 이 목록 밖으로 새지 않게 한다.
 */
const LEGACY_CIRCLE_KM = 65;
const LEGACY_TOLERANCE_KM = 0.3;
/** 65km 시절 데이터가 원 판정 없이 항상 넣던 광역시(대구). 옛 지역 목록과 같게 맞추려고 함께 싣는다. */
const LEGACY_ALWAYS_IDS = ["adm-2700000000"];
/** 남한 시·도 앞자리. 이 밖의 코드(북한·일본)는 게임 세계에서 뺀다. */
const SK_PROVINCE_PREFIXES = Object.keys(PROVINCES);
/** 구매 단위가 구인 광역시·특별시는 시·도 하나를 한 지역으로 팔므로 시·군 후보에서 뺀다. */
const METRO_PREFIXES = new Set(["11", "26", "27", "28", "30", "31", "36"]);

const ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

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

/** 남한 시·군 경계 relation 목록(중심·경계 상자 포함). 이름과 행정기관코드로 시·군 목록과 짝짓는다. */
async function fetchAdmin6Bounds() {
  return overpass(
    '[out:json][timeout:120];relation["boundary"="administrative"]["admin_level"="6"](33.0,124.0,39.0,132.0);out tags center bb;',
    "admin6-bounds",
  );
}

/** 여러 relation 경계를 한 번에 받아 id → 경계 고리로 돌려준다. 개별 캐시가 있으면 그대로 쓴다. */
async function fetchRelationRings(ids) {
  const ringsById = new Map();
  const pending = [];
  for (const id of ids) {
    const relationCache = join(CACHE_GEOMETRY, `relation-${id}.json`);
    const nominatimCache = join(CACHE_GEOMETRY, `nominatim-${id}.json`);
    if (existsSync(relationCache)) {
      const data = JSON.parse(readFileSync(relationCache, "utf8"));
      const relation = data.elements?.find((element) => element.type === "relation" && element.id === id);
      const rings = relation ? relationRings(relation) : [];
      if (rings.length > 0) ringsById.set(id, rings);
      else pending.push(id);
    } else if (existsSync(nominatimCache)) {
      const cached = JSON.parse(readFileSync(nominatimCache, "utf8"));
      if (cached?.rings?.length) ringsById.set(id, cached.rings);
      else pending.push(id);
    } else {
      pending.push(id);
    }
  }
  if (pending.length === 0) return ringsById;
  const key = `batch-${createHash("sha1").update(pending.join(",")).digest("hex").slice(0, 12)}`;
  const data = await overpass(`[out:json][timeout:300];rel(id:${pending.join(",")});out geom;`, key);
  for (const element of data.elements ?? []) {
    const rings = relationRings(element);
    if (rings.length > 0) ringsById.set(element.id, rings);
  }
  const missing = pending.filter((id) => !ringsById.has(id));
  if (missing.length > 0) throw new Error(`relation ${missing.join(", ")}의 경계 고리를 만들지 못했습니다.`);
  return ringsById;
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
  if (boundsGapMeters(boundsOfRings(left), boundsOfRings(right)) > ADJACENCY_WINDOW_KM * 1_000) return false;
  return sharedVertexCount(left, right) >= 2;
}

/**
 * 행정기관코드(10자리) → 게임 지역 id. 기존 세이브의 id(`adm-<code>`, 핵심 도시는 도시 id)를
 * 그대로 유지해야 하므로 형식을 바꾸지 않는다.
 */
const regionIdOf = (code) => `adm-${code}`;

/** 시·도 앞자리. 광주광역시(29)는 통합 시·도를 따른다. */
const provinceOfCode = (code) => PROVINCE_OF_PREFIX[code.slice(0, 2)] ?? code.slice(0, 2);

/**
 * 구매 단위 목록. 행정안전부 주민등록 시·군 목록에서
 *   - 남한 시·도만 남기고(북한·일본 제외),
 *   - 광역시·특별시의 자치구는 시·도 하나로 팔므로 빼고,
 *   - 광역시·특별자치시는 시·도 단위 METRO_UNITS로 더한다.
 */
function purchaseUnits(moisLocations) {
  const units = new Map();
  for (const location of moisLocations.locations ?? []) {
    const code = location.hangkikcd;
    const name = location.sikunkunm;
    if (location.levels !== "2" || !code || !name) continue;
    const prefix = code.slice(0, 2);
    if (!SK_PROVINCE_PREFIXES.includes(prefix) || METRO_PREFIXES.has(prefix)) continue;
    if (name.endsWith("구")) continue;
    units.set(code, { id: regionIdOf(code), code, name, province: provinceOfCode(code) });
  }
  for (const [code, unit] of Object.entries(METRO_UNITS)) {
    units.set(code, { id: regionIdOf(code), code, name: unit.name, province: unit.province, relationId: unit.relationId });
  }
  return [...units.values()].sort((left, right) => left.code.localeCompare(right.code));
}

/**
 * OSM relation을 행정기관코드와 짝지을 때 쓰는 이름표.
 * 통합 전 광주광역시 구(29xx)는 통합 시·도 이름표에 섞여 있으므로 앞자리를 12로 맞춰 둔다.
 */
function relationNameKey(refPrefix, name) {
  return `${PROVINCE_OF_PREFIX[refPrefix] ?? refPrefix}|${name}`;
}

async function main() {
  console.log("행정구역 목록과 경계 상자를 준비합니다.");
  const [admin6, moisLocations] = await Promise.all([fetchAdmin6Bounds(), fetchMoisLocations()]);
  const units = purchaseUnits(moisLocations);

  // 이름표(시·도 앞자리 + 이름)로 OSM relation을 찾는다. 이름이 겹치는 시·군이 있으므로 시·도까지 본다.
  const relationByName = new Map();
  for (const element of admin6.elements ?? []) {
    const name = element.tags?.name;
    const refs = (element.tags?.["ref:KR:mois:admin"] ?? "").split(";").filter((code) => /^\d{10}$/.test(code));
    if (!name) continue;
    for (const ref of refs) relationByName.set(relationNameKey(ref.slice(0, 2), name), element);
  }
  const missing = units.filter((unit) => !unit.relationId && !relationByName.has(relationNameKey(unit.province, unit.name)));
  if (missing.length > 0) throw new Error(`경계를 찾지 못한 시·군: ${missing.map((unit) => `${unit.name}(${unit.code})`).join(", ")}`);
  for (const unit of units) {
    if (!unit.relationId) unit.relationId = relationByName.get(relationNameKey(unit.province, unit.name)).id;
  }
  const coreRelationIds = Object.values(CITIES).flatMap((city) => city.relationIds);
  const unitRelationIds = units.map((unit) => unit.relationId);
  const allRelationIds = [...new Set([...unitRelationIds, ...coreRelationIds])];
  console.log(`경계 ${allRelationIds.length}개를 시·도별로 받습니다.`);

  /** 시·도별로 relation을 묶어 한 번에 받는다. 이미 받은 relation은 캐시 재사용. */
  const rawRings = new Map();
  const byProvince = new Map();
  for (const unit of units) {
    byProvince.set(unit.province, [...(byProvince.get(unit.province) ?? []), unit.relationId]);
  }
  byProvince.set("11", [...(byProvince.get("11") ?? []), ...CITIES.seoul.relationIds]);
  byProvince.set("26", [...(byProvince.get("26") ?? []), ...CITIES.busan.relationIds]);
  byProvince.set("30", [...(byProvince.get("30") ?? []), ...CITIES.daejeon.relationIds]);
  byProvince.set("12", [...(byProvince.get("12") ?? []), ...CITIES.gwangju.relationIds]);
  for (const [province, ids] of byProvince) {
    const pending = [...new Set(ids)].filter((id) => !rawRings.has(id));
    if (pending.length === 0) continue;
    const fetched = await fetchRelationRings(pending);
    for (const [id, rings] of fetched) rawRings.set(id, rings);
    console.log(`  ${province} ${PROVINCES[province].name}: ${pending.length}개`);
    await sleep(1_000);
  }
  const missingRings = allRelationIds.filter((id) => !rawRings.has(id));
  if (missingRings.length > 0) throw new Error(`경계를 받지 못한 relation: ${missingRings.join(", ")}`);

  console.log("인구를 받습니다.");
  const population = new Map();
  for (const [index, unit] of units.entries()) {
    population.set(unit.code, await fetchPopulation(unit.code, unit.name));
    if ((index + 1) % 10 === 0) console.log(`  인구 ${index + 1}/${units.length}`);
    await sleep(80);
  }

  // 지역 목록: 핵심 도시(시작 시 보유) + 매입 단위 시·군.
  const regions = [];
  for (const [cityId, city] of Object.entries(CITIES)) {
    regions.push({
      id: cityId,
      code: cityId,
      name: city.name,
      province: city.province,
      center: city.center,
      population: 0,
      core: true,
      rings: city.relationIds.flatMap((id) => rawRings.get(id)),
    });
  }
  for (const unit of units) {
    regions.push({
      id: unit.id,
      code: unit.code,
      name: unit.name,
      province: unit.province,
      population: population.get(unit.code)?.population,
      core: false,
      rings: rawRings.get(unit.relationId),
    });
  }
  for (const region of regions) {
    if (region.core) continue;
    if (!(region.population > 0)) throw new Error(`${region.name}(${region.code})의 인구를 찾지 못했습니다.`);
  }

  // 인접 그래프는 단순화 전 경계로 만든다. 단순화하면 이웃과 공유하던 꼭짓점이 사라질 수 있다.
  console.log("경계 공유 인접을 계산합니다.");
  const bounds = new Map(regions.map((region) => [region.id, boundsOfRings(region.rings)]));
  const adjacency = new Map(regions.map((region) => [region.id, new Set()]));
  for (let left = 0; left < regions.length; left += 1) {
    for (let right = left + 1; right < regions.length; right += 1) {
      const a = regions[left];
      const b = regions[right];
      if (boundsGapMeters(bounds.get(a.id), bounds.get(b.id)) > ADJACENCY_WINDOW_KM * 1_000) continue;
      if (!adjacent(a.rings, b.rings)) continue;
      adjacency.get(a.id).add(b.id);
      adjacency.get(b.id).add(a.id);
    }
  }

  // 배로만 닿는 섬(제주·울릉 등)은 가장 가까운 지역과 잇는 다리를 만든다. 바다 건너 이웃이라
  // 경계를 공유하지 않아 인접 구매로 닿을 수 없기 때문이다. 게임 규칙은 육로·해로 인접을 모두 인정한다.
  console.log("육로로 닿지 않는 섬에 다리를 놓습니다.");
  const bridges = [];
  for (let guard = 0; guard < 20; guard += 1) {
    const components = connectedComponents(regions, adjacency);
    if (components.length === 1) break;
    const detached = components.reduce((smallest, component) => (component.length < smallest.length ? component : smallest));
    const detachedIds = new Set(detached);
    let best = null;
    for (const id of detached) {
      for (const region of regions) {
        if (detachedIds.has(region.id)) continue;
        const distance = ringsDistanceKm(rawRingsOf(regions, id), rawRingsOf(regions, region.id));
        if (!best || distance < best.distance) best = { from: id, to: region.id, distance };
      }
    }
    if (!best) break;
    if (best.distance > MAX_BRIDGE_KM) throw new Error(`${best.from}에서 가장 가까운 지역까지 ${best.distance.toFixed(1)}km라 다리를 놓을 수 없습니다.`);
    adjacency.get(best.from).add(best.to);
    adjacency.get(best.to).add(best.from);
    bridges.push({ from: best.from, to: best.to, distanceKm: Math.round(best.distance * 10) / 10 });
    console.log(`  ${best.from} ↔ ${best.to} (${best.distance.toFixed(1)}km)`);
  }
  const unresolved = connectedComponents(regions, adjacency);
  if (unresolved.length > 1) {
    throw new Error(`모든 지역이 이어지지 않았습니다: ${unresolved.map((component) => component.length + "개").join(" · ")}`);
  }

  // 단순화: 모든 지역을 같은 위도 기준 평면에서 줄인다. 판정·표시 모두 지역 단위이므로 충분하다.
  console.log("경계를 단순화합니다.");
  const plane = planar(36);
  const simplified = new Map();
  for (const region of regions) {
    const tolerance = distanceToCityKm(region.center) > SIMPLIFY_FAR_KM ? SIMPLIFY_FAR_METERS : SIMPLIFY_NEAR_METERS;
    const rings = region.rings
      .map((ring) => simplifyRing(ring, tolerance, plane))
      .filter((ring) => ring.length >= 3)
      .filter((ring) => ringAreaKm2(ring, plane) >= MIN_ISLAND_AREA_KM2)
      .map(flattenRing)
      .filter((ring) => ring.length >= 6);
    if (rings.length === 0) throw new Error(`${region.name}(${region.code})의 단순화 경계가 비어 있습니다.`);
    simplified.set(region.id, rings);
  }

  // 옛 세이브 판정용 지역: 단순화한 경계(게임이 실제로 쓰는 정밀도)가 시작 도시 65km 원에 닿는 지역.
  const legacyLimitKm = LEGACY_CIRCLE_KM + LEGACY_TOLERANCE_KM;
  const legacyIds = new Set([
    ...regions.filter((region) => Object.values(CITIES).some((city) =>
      simplified.get(region.id).some((ring) => distanceFromPointToRingKm(city.center, flattenedToPoints(ring)) <= legacyLimitKm))).map((region) => region.id),
    ...LEGACY_ALWAYS_IDS,
  ]);
  console.log(`옛 세이브 판정 지역 ${legacyIds.size}개(시작 도시 65km 원 + 허용 오차)`);

  const source = `경계 © OpenStreetMap 기여자(ODbL), ${new Date().toISOString().slice(0, 10)} 추출 · 인구 © 행정안전부 주민등록통계 ${POPULATION_YEAR}년 ${POPULATION_MONTH}월 말 기준`;
  const summary = regions.map((region) => {
    const box = bounds.get(region.id);
    const provinceInfo = PROVINCES[region.province];
    return {
      id: region.id,
      name: region.name,
      province: provinceInfo.id,
      population: region.population,
      center: region.core ? region.center : labelPoint(region.rings, [(box.south + box.north) / 2, (box.west + box.east) / 2]),
      bounds: roundBounds(box),
    };
  });
  const adjacencyOut = {};
  for (const region of regions) {
    adjacencyOut[region.id] = [...adjacency.get(region.id)].sort((left, right) => left.localeCompare(right));
  }

  // 옛 세이브 판정용 경계. 조각 파일에서 빼서 한 번만 싣는다(중복을 두지 않는다).
  const legacyMembers = summary.filter((region) => legacyIds.has(region.id));
  const legacyGeometry = {};
  for (const region of legacyMembers) legacyGeometry[region.id] = simplified.get(region.id);
  const legacyBody = `// 자동 생성 파일: node scripts/build-regions.mjs. 손으로 고치지 않는다.
// ${source}
// 옛 세이브(65km 규칙 시절)가 지을 수 있었던 시·군 경계. 시작 도시 65km 원(허용 오차 300m 포함)에 닿는 지역이다.
// 조각 파일에서 따로 받지 않으므로, 이 지역의 보유 판정은 어떤 조각을 불러 두었는지와 상관없이 같다.
// 경계는 조각 파일과 같은 정밀도(같은 단순화)다.

export const LEGACY_REGION_GEOMETRY: Record<string, number[][]> = ${JSON.stringify(legacyGeometry)};
`;
  writeFileSync(OUTPUT_LEGACY, legacyBody);

  // 시·도 조각 파일. 게임은 보유·구매 가능 지역이 속한 시·도만 동적으로 불러온다.
  const files = [];
  for (const [province, info] of Object.entries(PROVINCES)) {
    const members = summary.filter((region) => region.province === info.id && !legacyIds.has(region.id));
    const geometry = {};
    for (const region of members) geometry[region.id] = simplified.get(region.id);
    const body = `// 자동 생성 파일: node scripts/build-regions.mjs. 손으로 고치지 않는다.
// ${source}
// ${info.name} 시·군 경계. 좌표는 [위도, 경도]를 이어 붙인 평평한 배열이고, 마지막 점은 첫 점과 같지 않다.

export default ${JSON.stringify(geometry)};
`;
    const file = join(OUTPUT_DIR, `chunk-${info.id}.ts`);
    writeFileSync(file, body);
    files.push({ file, province: info.id, regions: members.length, bytes: Buffer.byteLength(body), points: members.reduce((sum, region) => sum + (simplified.get(region.id)?.reduce((n, ring) => n + ring.length / 2, 0) ?? 0), 0) });
  }

  const indexBody = `// 자동 생성 파일: node scripts/build-regions.mjs. 손으로 고치지 않는다.
// ${source}
//
// 색인은 작게 유지하고(이름·인구·중심·경계 상자·인접), 경계 고리는 옛 세이브 판정용 legacy.ts에서
// 항상 받고, 나머지는 시·도 조각 파일에서 필요할 때만 동적으로 불러온다(src/domain/regions.ts의 ensureRegionGeometry).

export type RegionProvinceId = ${Object.values(PROVINCES).map((info) => JSON.stringify(info.id)).join(" | ")};

export type BundledRegionSummary = {
  id: string;
  name: string;
  province: RegionProvinceId;
  /** 행정안전부 주민등록인구(명). 시작 도시는 매입 대상이 아니므로 0. */
  population: number;
  /** 이름표를 놓을 경계 안쪽 좌표 [위도, 경도] */
  center: [number, number];
  /** 경계 상자 [남, 서, 북, 동] */
  bounds: [number, number, number, number];
};

export type BundledRegion = BundledRegionSummary & { rings: number[][] };

/** 시·도 조각 파일이 내보내는 모양: 지역 id → 경계 고리([위도, 경도, ...]) */
export type RegionChunk = Record<string, number[][]>;

export const REGION_DATA_SOURCE = ${JSON.stringify(source)};
export const REGION_POPULATION_YEAR = ${POPULATION_YEAR};
export const REGION_POPULATION_MONTH = ${POPULATION_MONTH};

/** 시·도 조각 파일 이름. 경계를 처음 필요로 할 때만 불러온다. */
export const REGION_PROVINCES: Record<RegionProvinceId, { name: string }> = ${JSON.stringify(Object.fromEntries(Object.entries(PROVINCES).map(([, info]) => [info.id, { name: info.name }])), null, 0)};

/** 시작 도시 지역 id(${Object.keys(CITIES).join(", ")}). */
export const REGION_CORE_IDS: Record<"seoul" | "busan" | "daejeon" | "gwangju", string> = ${JSON.stringify(Object.fromEntries(Object.keys(CITIES).map((cityId) => [cityId, cityId])))};

/** 바다 건너 섬을 가장 가까운 지역과 이은 다리. 인접 구매 규칙은 이 연결도 인접으로 본다. */
export const REGION_SEA_LINKS: Array<{ from: string; to: string; distanceKm: number }> = ${JSON.stringify(bridges)};

export const REGION_SUMMARIES: Record<string, BundledRegionSummary> = ${JSON.stringify(Object.fromEntries(summary.map((region) => [region.id, region])))};

export const REGION_ADJACENCY: Record<string, string[]> = ${JSON.stringify(adjacencyOut)};
`;
  writeFileSync(OUTPUT_INDEX, indexBody);

  console.log(`\n${OUTPUT_INDEX} (${(Buffer.byteLength(indexBody) / 1024).toFixed(1)} KB)`);
  for (const file of files) {
    console.log(`  ${file.province}: ${file.regions}개 지역 · ${file.points}점 · ${(file.bytes / 1024).toFixed(1)} KB`);
  }
  console.log(`  지역 ${summary.length}개 · 다리 ${bridges.length}개 · 옛 세이브 판정 지역 ${legacyIds.size}개`);
}

function rawRingsOf(regions, id) {
  return regions.find((region) => region.id === id)?.rings;
}

function flattenedToPoints(flat) {
  const points = [];
  for (let index = 0; index + 1 < flat.length; index += 2) points.push([flat[index], flat[index + 1]]);
  return points;
}

/** 중심에서 고리까지 거리(km). 고리 안이면 0. 변을 50m 간격으로 표본화해 가장 가까운 점을 쓴다. */
function distanceFromPointToRingKm(center, points) {
  if (pointInRing(points, center)) return 0;
  let nearest = Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    const steps = Math.max(1, Math.ceil(haversineKm(start, end) / 0.05));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      nearest = Math.min(nearest, haversineKm(center, [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]));
    }
  }
  return nearest;
}

/** 중심에서 가장 가까운 시작 도시까지 거리(km). 단순화 정도를 정할 때 쓴다. */
function distanceToCityKm(center) {
  if (!center) return Infinity;
  return Math.min(...Object.values(CITIES).map((city) => haversineKm(city.center, center)));
}

function roundBounds(bounds) {
  const round = (value) => Math.round(value * 1e4) / 1e4;
  return [round(bounds.south), round(bounds.west), round(bounds.north), round(bounds.east)];
}

/** 인접 그래프의 연결 요소. 다리를 놓기 전후로 모든 지역이 하나로 이어졌는지 확인한다. */
function connectedComponents(regions, adjacency) {
  const seen = new Set();
  const components = [];
  for (const region of regions) {
    if (seen.has(region.id)) continue;
    const stack = [region.id];
    const component = [];
    seen.add(region.id);
    while (stack.length > 0) {
      const current = stack.pop();
      component.push(current);
      for (const neighbor of adjacency.get(current) ?? []) {
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        stack.push(neighbor);
      }
    }
    components.push(component);
  }
  return components;
}

/** 두 지역 경계의 가장 가까운 꼭짓점 사이 거리(km). 섬에 다리를 놓을 상대를 고를 때 쓴다. */
function ringsDistanceKm(left, right) {
  const candidates = new Map();
  for (const ring of left) {
    for (const point of ring) {
      if (point[0] < 33 || point[0] > 39 || point[1] < 124 || point[1] > 132) continue;
      candidates.set(`${point[0].toFixed(2)},${point[1].toFixed(2)}`, point);
    }
  }
  const targets = [];
  for (const ring of right) {
    for (const point of ring) {
      if (point[0] < 33 || point[0] > 39 || point[1] < 124 || point[1] > 132) continue;
      targets.push(point);
    }
  }
  let nearest = Infinity;
  for (const a of candidates.values()) {
    for (const b of targets) {
      const distance = haversineKm(a, b);
      if (distance < nearest) nearest = distance;
    }
  }
  return nearest;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
