/**
 * 노선도 수계 데이터 만들기: 도시 지도 범위의 OSM 수역(하천·운하 중심선, 호수·저수지 면, 바다 면)을
 * Overpass에서 받아 단순화한 뒤 src/data/diagramWater.ts로 쓴다.
 *
 *   node scripts/build-diagram-water.mjs
 *
 * 바다는 OSM 해안선(육지가 진행 방향 왼쪽)을 지도 범위로 자르고, 범위 경계를 시계 방향으로 돌아 닫아 면으로 만든다.
 * 데이터 © OpenStreetMap 기여자(ODbL).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// src/main.ts cityConfigs.mapBounds와 같은 범위(남서, 북동)
const CITIES = {
  seoul: [[37.38, 126.65], [37.76, 127.3]],
  busan: [[34.98, 128.72], [35.42, 129.35]],
  daejeon: [[36.17, 127.2], [36.55, 127.62]],
  gwangju: [[35.02, 126.62], [35.32, 127.1]],
};
/** 지도 범위보다 조금 넓게 받아 가장자리에서 수역이 잘려 보이지 않게 한다. */
const MARGIN = 0.03;
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
/** 노선도에 그리는 주요 하천(도시를 읽는 데 필요한 강만, 작은 지류는 노선도를 어지럽힌다) */
const MAJOR_RIVERS = {
  seoul: ["한강", "중랑천", "안양천", "탄천"],
  busan: ["낙동강", "서낙동강", "수영강", "온천천"],
  daejeon: ["금강", "갑천", "유등천", "대전천"],
  gwangju: ["영산강", "황룡강", "광주천"],
};
/** 노선도에 그리는 주요 호수(도시 지도에서 랜드마크로 읽히는 것만) */
const MAJOR_LAKES = {
  seoul: [],
  busan: [],
  daejeon: ["대청호"],
  gwangju: [],
};
const MIN_RIVER_KM = 2;
const MIN_LAKE_KM2 = 0.15;
const LARGE_RIVER_AREA_KM2 = 2;
const RIVER_TOLERANCE_M = 60;
const AREA_TOLERANCE_M = 50;

async function overpass(query, cacheName) {
  // OVERPASS_CACHE 폴더를 주면 받은 원본을 저장해 두고 다시 쓴다(데이터 단계를 고칠 때 서버 부담을 줄인다).
  const cacheFile = process.env.OVERPASS_CACHE ? join(process.env.OVERPASS_CACHE, `${cacheName}.json`) : null;
  if (cacheFile && existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8"));
  let lastError;
  for (const endpoint of ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": "draw-gyotong diagram water builder", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!response.ok) throw new Error(`${endpoint}: HTTP ${response.status}`);
      const data = await response.json();
      if (data.remark) throw new Error(`${endpoint}: ${data.remark}`);
      if (cacheFile) writeFileSync(cacheFile, JSON.stringify(data.elements));
      return data.elements;
    } catch (error) {
      lastError = error;
      console.warn(String(error));
    }
  }
  throw lastError;
}

/** 위도 보정 평면(m)으로: x 동, y 북 */
function planar(latitude0) {
  const cos = Math.cos((latitude0 * Math.PI) / 180);
  return ([lat, lng]) => ({ x: lng * 111_320 * cos, y: lat * 110_540 });
}

function lengthKm(points, toPlane) {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const a = toPlane(points[index - 1]);
    const b = toPlane(points[index]);
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total / 1000;
}

function areaKm2(ring, toPlane) {
  let sum = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = toPlane(ring[index]);
    const b = toPlane(ring[(index + 1) % ring.length]);
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2 / 1e6;
}

/** Douglas–Peucker(평면 m 기준). 닫힌 고리는 처음 점을 끝에 두고 넘긴다. */
function simplify(points, tolerance, toPlane) {
  if (points.length <= 2) return points;
  const plane = points.map(toPlane);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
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
  return points.filter((_, index) => keep[index]);
}

const key = ([lat, lng]) => `${lat.toFixed(7)},${lng.toFixed(7)}`;

/** 끝점이 같은 선들을 이어 붙인다. directed면 앞 선의 끝 → 뒤 선의 처음으로만 잇는다(해안선). */
function mergeLines(lines, directed) {
  const pool = lines.map((line) => [...line]);
  const merged = [];
  while (pool.length > 0) {
    let current = pool.pop();
    let grew = true;
    while (grew) {
      grew = false;
      for (let index = 0; index < pool.length; index += 1) {
        const other = pool[index];
        const head = key(current[0]);
        const tail = key(current[current.length - 1]);
        if (key(other[0]) === tail) current = [...current, ...other.slice(1)];
        else if (key(other[other.length - 1]) === head) current = [...other, ...current.slice(1)];
        else if (!directed && key(other[other.length - 1]) === tail) current = [...current, ...[...other].reverse().slice(1)];
        else if (!directed && key(other[0]) === head) current = [...[...other].reverse(), ...current.slice(1)];
        else continue;
        pool.splice(index, 1);
        grew = true;
        break;
      }
    }
    merged.push(current);
  }
  return merged;
}

const isClosed = (line) => line.length > 3 && key(line[0]) === key(line[line.length - 1]);

/** 범위 안의 조각들로 자른다(범위 밖 점은 버리고, 경계와 만나는 점을 넣는다). */
function clipLine(line, [[south, west], [north, east]]) {
  const inside = ([lat, lng]) => lat >= south && lat <= north && lng >= west && lng <= east;
  const crossing = (a, b) => {
    // a→b 선분이 경계와 만나는 점 중 a에서 가장 가까운 것(범위 안팎이 바뀌는 자리)
    let best = null;
    const tryT = (t) => {
      if (t < 0 || t > 1) return;
      const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (point[0] < south - 1e-9 || point[0] > north + 1e-9 || point[1] < west - 1e-9 || point[1] > east + 1e-9) return;
      if (!best || t < best.t) best = { t, point: [Math.min(north, Math.max(south, point[0])), Math.min(east, Math.max(west, point[1]))] };
    };
    if (b[0] !== a[0]) {
      tryT((south - a[0]) / (b[0] - a[0]));
      tryT((north - a[0]) / (b[0] - a[0]));
    }
    if (b[1] !== a[1]) {
      tryT((west - a[1]) / (b[1] - a[1]));
      tryT((east - a[1]) / (b[1] - a[1]));
    }
    return best;
  };
  const pieces = [];
  let current = inside(line[0]) ? [line[0]] : null;
  for (let index = 1; index < line.length; index += 1) {
    const a = line[index - 1];
    const b = line[index];
    if (current) {
      if (inside(b)) current.push(b);
      else {
        const exit = crossing(b, a);
        if (exit) current.push(exit.point);
        pieces.push(current);
        current = null;
      }
    } else if (inside(b)) {
      const entry = crossing(a, b);
      current = [entry ? entry.point : b, b];
    } else {
      // 두 점 모두 밖이어도 범위를 가로지를 수 있다.
      const entry = crossing(a, b);
      const exit = crossing(b, a);
      if (entry && exit && key(entry.point) !== key(exit.point)) pieces.push([entry.point, exit.point]);
    }
  }
  if (current) pieces.push(current);
  return pieces.filter((piece) => piece.length >= 2);
}

/**
 * 해안선 → 바다 면. 해안선은 육지가 왼쪽이므로 물은 오른쪽이다. 범위를 가로지르는 조각의 끝에서 범위 경계를
 * 시계 방향(지도에서 북쪽 위)으로 돌아 다음 조각의 처음으로 이어 가면 물이 오른쪽인 고리가 된다.
 * 범위 안에 통째로 있는 닫힌 해안선은 섬(구멍)이다.
 */
function seaRings(coastlines, bounds) {
  const [[south, west], [north, east]] = bounds;
  const width = east - west;
  const height = north - south;
  // 경계 위 점의 시계 방향 위치: 북서 모서리에서 출발해 북 → 동 → 남 → 서
  const perimeter = ([lat, lng]) => {
    const eps = 1e-9;
    if (Math.abs(lat - north) < eps) return lng - west;
    if (Math.abs(lng - east) < eps) return width + (north - lat);
    if (Math.abs(lat - south) < eps) return width + height + (east - lng);
    return 2 * width + height + (lat - south);
  };
  const corners = [
    { t: width, point: [north, east] },
    { t: width + height, point: [south, east] },
    { t: 2 * width + height, point: [south, west] },
    { t: 2 * width + 2 * height, point: [north, west] },
  ];
  const total = 2 * width + 2 * height;
  const onBoundary = ([lat, lng]) => Math.abs(lat - north) < 1e-9 || Math.abs(lat - south) < 1e-9 || Math.abs(lng - east) < 1e-9 || Math.abs(lng - west) < 1e-9;
  const inside = ([lat, lng]) => lat > south && lat < north && lng > west && lng < east;

  const pieces = [];
  const islands = [];
  for (const line of coastlines) {
    if (isClosed(line) && line.every(inside)) {
      islands.push(line.slice(0, -1));
      continue;
    }
    for (const piece of clipLine(line, bounds)) {
      if (onBoundary(piece[0]) && onBoundary(piece[piece.length - 1])) pieces.push(piece);
      else console.warn(`  해안선 조각이 범위 경계에서 끝나지 않아 뺐습니다(${piece.length}점)`);
    }
  }
  const rings = [];
  const used = new Set();
  for (let start = 0; start < pieces.length; start += 1) {
    if (used.has(start)) continue;
    const ring = [];
    let current = start;
    for (let guard = 0; guard <= pieces.length; guard += 1) {
      used.add(current);
      ring.push(...pieces[current]);
      const exitT = perimeter(pieces[current][pieces[current].length - 1]);
      // 시계 방향으로 가장 먼저 만나는 조각의 처음
      let next = -1;
      let nextDistance = Infinity;
      pieces.forEach((piece, index) => {
        const distance = (perimeter(piece[0]) - exitT + total) % total;
        if (distance < nextDistance) {
          nextDistance = distance;
          next = index;
        }
      });
      for (const corner of corners) {
        for (const t of [corner.t, corner.t - total]) {
          const distance = (t - exitT + total) % total;
          if (t === corner.t && distance > 1e-12 && distance < nextDistance) ring.push({ distance, point: corner.point });
        }
      }
      // 방금 넣은 모서리들을 거리 순서로 정리
      const tail = [];
      while (ring.length > 0 && !Array.isArray(ring[ring.length - 1])) tail.unshift(ring.pop());
      ring.push(...tail.sort((a, b) => a.distance - b.distance).map((item) => item.point));
      if (next === start || used.has(next)) break;
      current = next;
    }
    rings.push(ring);
  }
  return { rings, islands };
}

/** 관계(멀티폴리곤)의 outer·inner 조각을 고리로 묶는다. */
function relationRings(element) {
  const outer = [];
  const inner = [];
  for (const member of element.members ?? []) {
    if (member.type !== "way" || !member.geometry) continue;
    const line = member.geometry.map((point) => [point.lat, point.lon]);
    (member.role === "inner" ? inner : outer).push(line);
  }
  return { outer: mergeLines(outer, false).filter(isClosed), inner: mergeLines(inner, false).filter(isClosed) };
}

const round5 = (value) => Math.round(value * 1e5) / 1e5;
const flat = (points) => points.flatMap(([lat, lng]) => [round5(lat), round5(lng)]);

async function buildCity(cityId, [[south, west], [north, east]]) {
  const bounds = [[south - MARGIN, west - MARGIN], [north + MARGIN, east + MARGIN]];
  const bbox = `${bounds[0][0]},${bounds[0][1]},${bounds[1][0]},${bounds[1][1]}`;
  const toPlane = planar((south + north) / 2);
  const elements = await overpass(`[out:json][timeout:200];(
    way["waterway"~"^(river|canal)$"](${bbox});
    way["natural"="water"](${bbox});
    relation["natural"="water"](${bbox});
    way["natural"="coastline"](${bbox});
  );out geom;`, cityId);

  // 같은 이름의 하천 면(water=river)이 넓은 강은 큰 강이다(한강·낙동강처럼 지도에서 면으로 보이는 강).
  const riverAreaByName = new Map();
  for (const element of elements) {
    const tags = element.tags ?? {};
    if (tags.natural !== "water" || tags.water !== "river" || !tags.name) continue;
    const rings = element.type === "way" && element.geometry
      ? [element.geometry.map((point) => [point.lat, point.lon])].filter(isClosed)
      : element.type === "relation" ? relationRings(element).outer : [];
    const area = rings.reduce((sum, ring) => sum + Math.abs(areaKm2(ring, toPlane)), 0);
    riverAreaByName.set(tags.name, (riverAreaByName.get(tags.name) ?? 0) + area);
  }

  // ----- 하천·운하 -----
  const groups = new Map();
  for (const element of elements) {
    const tags = element.tags ?? {};
    if (element.type !== "way" || !/^(river|canal)$/.test(tags.waterway ?? "") || !element.geometry) continue;
    if (tags.tunnel || tags.covered === "yes" || /복개/.test(tags.name ?? "")) continue;
    const name = tags.name ?? "";
    const groupKey = name || `way:${element.id}`;
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), element.geometry.map((point) => [point.lat, point.lon])]);
  }
  const rivers = [];
  for (const [groupKey, lines] of groups) {
    const name = groupKey.startsWith("way:") ? "" : groupKey;
    if (!MAJOR_RIVERS[cityId].includes(name)) continue;
    const parts = mergeLines(lines, false).flatMap((line) => clipLine(line, bounds));
    const total = parts.reduce((sum, part) => sum + lengthKm(part, toPlane), 0);
    if (total < MIN_RIVER_KM) continue;
    // 띠 두께 단계: 1 큰 강(하천 면 2km² 이상), 2 중간 하천(8km 이상), 3 작은 하천
    const tier = (riverAreaByName.get(name) ?? 0) >= LARGE_RIVER_AREA_KM2 ? 1 : total >= 8 ? 2 : 3;
    for (const part of parts) {
      if (lengthKm(part, toPlane) < 0.5) continue;
      rivers.push({ name, tier, points: flat(simplify(part, RIVER_TOLERANCE_M, toPlane)) });
    }
  }
  rivers.sort((left, right) => left.tier - right.tier || left.name.localeCompare(right.name));

  // ----- 호수·저수지(하천 면은 띠로 그리므로 뺀다) -----
  const areas = [];
  for (const element of elements) {
    const tags = element.tags ?? {};
    if (tags.natural !== "water" || !MAJOR_LAKES[cityId].includes(tags.name ?? "")) continue;
    let outer = [];
    let inner = [];
    if (element.type === "way" && element.geometry) {
      const ring = element.geometry.map((point) => [point.lat, point.lon]);
      if (isClosed(ring)) outer = [ring];
    } else if (element.type === "relation") {
      ({ outer, inner } = relationRings(element));
    }
    for (const ring of outer) {
      if (Math.abs(areaKm2(ring, toPlane)) < MIN_LAKE_KM2) continue;
      const holes = inner.filter((hole) => Math.abs(areaKm2(hole, toPlane)) >= MIN_LAKE_KM2 / 2);
      areas.push({
        kind: "lake",
        rings: [ring, ...holes].map((item) => flat(simplify(item, AREA_TOLERANCE_M, toPlane))).filter((item) => item.length >= 8),
      });
    }
  }

  // ----- 바다 -----
  const coast = elements
    .filter((element) => element.type === "way" && element.tags?.natural === "coastline" && element.geometry)
    .map((element) => element.geometry.map((point) => [point.lat, point.lon]));
  if (coast.length > 0) {
    const { rings, islands } = seaRings(mergeLines(coast, true), bounds);
    if (rings.length > 0) {
      const keptIslands = islands.filter((island) => Math.abs(areaKm2(island, toPlane)) >= 0.05);
      areas.unshift({
        kind: "sea",
        rings: [...rings, ...keptIslands].map((ring) => flat(simplify([...ring, ring[0]], AREA_TOLERANCE_M, toPlane).slice(0, -1))).filter((item) => item.length >= 6),
      });
    }
  }
  const points = rivers.reduce((sum, river) => sum + river.points.length / 2, 0) + areas.reduce((sum, area) => sum + area.rings.reduce((s, ring) => s + ring.length / 2, 0), 0);
  console.log(`${cityId}: 하천 ${rivers.length}개(${new Set(rivers.map((river) => river.name).filter(Boolean)).size}개 이름), 면 ${areas.length}개(바다 ${areas.filter((area) => area.kind === "sea").length}), 점 ${points}`);
  return { rivers, areas };
}

const result = {};
for (const [cityId, bounds] of Object.entries(CITIES)) result[cityId] = await buildCity(cityId, bounds);

const body = Object.entries(result).map(([cityId, data]) => `  ${cityId}: ${JSON.stringify(data)},`).join("\n");
writeFileSync(new URL("../src/data/diagramWater.ts", import.meta.url), `// 자동 생성 파일: node scripts/build-diagram-water.mjs. 손으로 고치지 않는다.
// 노선도 수계 데이터. 데이터 © OpenStreetMap 기여자(ODbL).
// 좌표는 [위도, 경도]를 이어 붙인 평평한 배열이다.

export type DiagramWaterRiver = {
  name: string;
  /** 띠 두께 단계: 1 큰 강, 2 중간 하천, 3 작은 하천 */
  tier: 1 | 2 | 3;
  points: number[];
};

export type DiagramWaterArea = {
  kind: "sea" | "lake";
  /** 짝홀 규칙으로 칠하는 고리들(바다는 여러 고리와 섬, 호수는 바깥 고리와 구멍). 닫는 점은 따로 넣지 않는다. */
  rings: number[][];
};

export type DiagramWaterData = { rivers: DiagramWaterRiver[]; areas: DiagramWaterArea[] };

export const DIAGRAM_WATER: Record<string, DiagramWaterData> = {
${body}
};
`);
