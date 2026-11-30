import { worldPopKorea2020, type PopulationCityId, type PopulationGrid } from "./data/worldPopKorea2020";
import { regionalCentrality, type DemandSourceScope } from "./demandModel.ts";

type PopulationZone = {
  position: [number, number];
  basePotentialDemand: number;
  populationDensityFactor?: number;
  populationDensitySource?: "worldpop-100m-2020" | "worldpop-1km-2020";
};

/** sizeDeg: 칸 한 변의 크기(도). 위도·경도 모두 같은 각도 간격이다. */
export type PopulationCell = { latitude: number; longitude: number; population: number; sizeDeg?: number };
export type GeographicBounds = { north: number; south: number; west: number; east: number };
export type PopulationResolution = 100 | 250 | 500 | 1000;

const cellSize = 1 / 1200;

/**
 * 도시 수요 그리드(createRegionalDemandGrid)의 중심. 그 그리드는 중심에서 위아래 10칸까지 덮는다.
 * 도시 100m 인구 자료보다 좁으므로, 수요 자료를 고르는 기준도 이 그리드에 맞춘다.
 */
const CITY_DEMAND_GRID_CENTERS: Record<PopulationCityId, [number, number]> = {
  seoul: [37.5665, 126.978],
  busan: [35.1796, 129.0756],
  daejeon: [36.3504, 127.3845],
  gwangju: [35.1595, 126.8526],
};
const DEMAND_GRID_SPACING_M = 1_000;
const DEMAND_GRID_RINGS = 10;

/** 도시 수요 그리드 칸의 id. demandModel의 createRegionalDemandGrid와 같은 규칙을 쓴다. */
export function regionalDemandZoneId(cityId: PopulationCityId, row: number, column: number): string {
  return `demand-zone:${cityId}:${row}:${column}`;
}

/** 위치를 도시 수요 그리드 칸 눈금(행·열, 소수)으로 바꾼다. 중심이 (0, 0)이다. */
function demandGridOffset(cityId: PopulationCityId, position: readonly [number, number]) {
  const [centerLatitude, centerLongitude] = CITY_DEMAND_GRID_CENTERS[cityId];
  const latitudeStep = DEMAND_GRID_SPACING_M / 111_320;
  const longitudeStep = DEMAND_GRID_SPACING_M / (111_320 * Math.max(0.25, Math.cos(centerLatitude * Math.PI / 180)));
  return {
    row: (position[0] - centerLatitude) / latitudeStep,
    column: (position[1] - centerLongitude) / longitudeStep,
  };
}

/**
 * 이 위치를 맡는 도시 수요 그리드 칸. 그리드가 덮지 않으면 null이다.
 * 그리드의 행·열 계산을 그대로 써서, "그리드가 덮는 곳"과 "그 칸의 id"를 한 곳에서 정한다.
 */
export function cityDemandCellAt(
  cityId: PopulationCityId,
  position: readonly [number, number],
): { row: number; column: number; id: string } | null {
  const offset = demandGridOffset(cityId, position);
  const row = Math.round(offset.row);
  const column = Math.round(offset.column);
  if (Math.abs(row) > DEMAND_GRID_RINGS || Math.abs(column) > DEMAND_GRID_RINGS) return null;
  return { row, column, id: regionalDemandZoneId(cityId, row, column) };
}

/** 도시 수요 그리드 중심에서 그리드 반경(10칸)으로 잰 거리. 도시 칸의 중심성이 쓰는 거리와 같다. */
function demandGridRadial(cityId: PopulationCityId, position: readonly [number, number]) {
  const { row, column } = demandGridOffset(cityId, position);
  return Math.sqrt(row ** 2 + column ** 2) / Math.max(1, DEMAND_GRID_RINGS);
}

/**
 * 도시 그리드 밖 시·군의 수요를 잡는 전국 1km 인구 격자.
 * 시작 도시 밖에 역을 지을 때만 불러온다. 불러오기 전에는 값이 0이다.
 */
let nationalGrid: PopulationGrid | null = null;
let nationalValues: Float64Array | null = null;
let nationalCellDeg = 0;
let nationalPromise: Promise<void> | null = null;

export function isNationalPopulationReady(): boolean {
  return nationalValues !== null;
}

export function loadNationalPopulationGrid(): Promise<void> {
  if (nationalValues) return Promise.resolve();
  if (nationalPromise) return nationalPromise;
  nationalPromise = import("./data/worldPopNational2020.ts").then((module) => {
    nationalGrid = module.worldPopNational2020;
    nationalCellDeg = module.NATIONAL_CELL_DEG;
    nationalValues = decodeWorldPopValues(
      module.worldPopNational2020.values,
      module.WORLD_POP_COUNT_SCALE,
      module.worldPopNational2020.columns,
      module.worldPopNational2020.rows,
    );
    nationalPromise = null;
  }).catch((error) => {
    nationalPromise = null;
    throw error;
  });
  return nationalPromise;
}

/**
 * 전국 격자는 0이 아닌 칸만 담는다. 행마다 [행 바이트 수]가 앞에 오고, 그 안에 [시작 열, 칸 수, 값...]이
 * 이어진다. WORLD_POP_COUNT_SCALE을 곱해 명으로 되돌린다.
 *
 * 값을 16비트 배열에 담으면 65,535명을 넘는 칸이 넘쳐 다른 수가 된다. 지금 격자의 최대는
 * 25,481명이지만, 칸 크기나 묶는 방식을 바꾸면 바로 넘치므로 처음부터 32비트로 담는다.
 */
export function decodeWorldPopValues(values: string, scale: number, columns: number, rows: number): Float64Array {
  const binary = atob(values);
  const output = new Float64Array(columns * rows);
  let offset = 0;
  // 자릿수를 비트 연산으로 밀면 2^31 이상에서 부호가 뒤집히므로 128의 거듭제곱을 곱해 더한다.
  const readVarint = () => {
    let value = 0;
    let factor = 1;
    for (;;) {
      const byte = binary.charCodeAt(offset++);
      value += (byte & 0x7F) * factor;
      if (byte < 0x80) return value;
      factor *= 128;
    }
  };
  for (let row = 0; row < rows; row += 1) {
    const end = offset + readVarint();
    while (offset < end) {
      const start = readVarint();
      const count = readVarint();
      for (let index = 0; index < count; index += 1) {
        output[row * columns + start + index] = readVarint() * scale;
      }
    }
  }
  return output;
}

const decodedGrids = new Map<PopulationCityId, Uint16Array>();

function gridValues(cityId: PopulationCityId) {
  const cached = decodedGrids.get(cityId);
  if (cached) return cached;
  const encoded = atob(worldPopKorea2020[cityId].values);
  const values = new Uint16Array(encoded.length / 2);
  for (let index = 0; index < values.length; index += 1) {
    values[index] = encoded.charCodeAt(index * 2) | (encoded.charCodeAt(index * 2 + 1) << 8);
  }
  decodedGrids.set(cityId, values);
  return values;
}

function gridIndex(grid: PopulationGrid, latitude: number, longitude: number) {
  const column = Math.floor((longitude - grid.west) / cellSize);
  const row = Math.floor((grid.north - latitude) / cellSize);
  return row < 0 || row >= grid.rows || column < 0 || column >= grid.columns ? -1 : row * grid.columns + column;
}

/** 전국 격자에서 이 위치가 속한 칸의 인구. 격자를 아직 불러오지 않았거나 남한 밖이면 0. */
function nationalCellPopulation(latitude: number, longitude: number): number {
  if (!nationalGrid || !nationalValues) return 0;
  const column = Math.floor((longitude - nationalGrid.west) / nationalCellDeg);
  const row = Math.floor((nationalGrid.north - latitude) / nationalCellDeg);
  if (row < 0 || row >= nationalGrid.rows || column < 0 || column >= nationalGrid.columns) return 0;
  return nationalValues[row * nationalGrid.columns + column];
}

/** 시작 도시 100m 그리드가 이 위치를 덮는지. 100m 칸 인구를 읽을 수 있는 범위다. */
function cityGridContains(cityId: PopulationCityId, latitude: number, longitude: number): boolean {
  return gridIndex(worldPopKorea2020[cityId], latitude, longitude) >= 0;
}

/** Returns the WorldPop estimate for the cell nearest this location. */
export function getRealPopulationCount(cityId: PopulationCityId, position: [number, number]) {
  if (!cityGridContains(cityId, position[0], position[1])) return nationalCellPopulation(position[0], position[1]);
  const grid = worldPopKorea2020[cityId];
  const index = gridIndex(grid, position[0], position[1]);
  return index < 0 ? 0 : gridValues(cityId)[index];
}

/** Returns populated cells aggregated from the 100 m WorldPop source grid. */
export function getRealPopulationCells(
  cityId: PopulationCityId,
  bounds: GeographicBounds,
  resolution: PopulationResolution = 100,
): PopulationCell[] {
  const grid = worldPopKorea2020[cityId];
  const values = gridValues(cityId);
  const grouping = resolution === 100 ? 1 : resolution === 250 ? 3 : resolution === 500 ? 6 : 12;
  const firstColumn = Math.max(0, Math.floor((bounds.west - grid.west) / cellSize / grouping));
  const lastColumn = Math.min(Math.ceil(grid.columns / grouping) - 1, Math.floor((bounds.east - grid.west) / cellSize / grouping));
  const firstRow = Math.max(0, Math.floor((grid.north - bounds.north) / cellSize / grouping));
  const lastRow = Math.min(Math.ceil(grid.rows / grouping) - 1, Math.floor((grid.north - bounds.south) / cellSize / grouping));
  const cells: PopulationCell[] = [];
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      let population = 0;
      const rowStart = row * grouping;
      const columnStart = column * grouping;
      for (let innerRow = rowStart; innerRow < Math.min(grid.rows, rowStart + grouping); innerRow += 1) {
        for (let innerColumn = columnStart; innerColumn < Math.min(grid.columns, columnStart + grouping); innerColumn += 1) {
          population += values[innerRow * grid.columns + innerColumn];
        }
      }
      if (population > 0) cells.push({
        latitude: grid.north - (rowStart + grouping / 2) * cellSize,
        longitude: grid.west + (columnStart + grouping / 2) * cellSize,
        population,
        sizeDeg: grouping * cellSize,
      });
    }
  }
  return cells;
}

/**
 * 예전 세이브의 추정 구역은 도시 100m 격자로만 보정한다(HEAD와 같다). 격자 밖 칸은 0명이다.
 * 전국 격자는 불러온 뒤에만 쓸 수 있어, 여기서 쓰면 보정값이 불러온 시점에 따라 달라지고 한 번 붙은 표시는 바뀌지 않는다.
 */
function populationInDemandArea(cityId: PopulationCityId, position: [number, number]) {
  const latitudeRadius = 0.005;
  const longitudeRadius = latitudeRadius / Math.max(0.25, Math.cos(position[0] * Math.PI / 180));
  return getRealPopulationCells(cityId, {
    north: position[0] + latitudeRadius,
    south: position[0] - latitudeRadius,
    west: position[1] - longitudeRadius,
    east: position[1] + longitudeRadius,
  }, 100).reduce((total, cell) => total + cell.population, 0);
}

/**
 * 이 위치의 수요를 어느 자료로 잡을지 정한다.
 *
 * 도시 수요 그리드(중심에서 10칸 = 약 10 km)가 덮는 곳은 그 그리드가,
 * 그 밖은 전국 1km 격자가 맡는다. 역이 실제로 수요를 받는 칸이 기준이므로
 * 두 자료가 함께 덮는 역이 없다.
 *
 * 기준을 도시 100m 격자의 경계 상자로 잡으면, 상자 안이면서 그리드 밖인 역(의정부·부천·수원 등)이
 * 어느 자료에도 속하지 못해 수요가 0이 된다. 그래서 그리드가 실제로 덮는 범위(cityDemandCellAt)로 판정한다.
 */
export function demandSourceAt(cityId: PopulationCityId, position: readonly [number, number]): DemandSourceScope {
  return cityDemandCellAt(cityId, position) ? "city-grid" : "national-grid";
}

/** 전국 격자에서 이 범위의 인구 칸. 격자를 아직 불러오지 않았으면 빈 배열. */
export function getNationalPopulationCells(bounds: GeographicBounds): PopulationCell[] {
  if (!nationalGrid || !nationalValues) return [];
  const firstColumn = Math.max(0, Math.floor((bounds.west - nationalGrid.west) / nationalCellDeg));
  const lastColumn = Math.min(nationalGrid.columns - 1, Math.floor((bounds.east - nationalGrid.west) / nationalCellDeg));
  const firstRow = Math.max(0, Math.floor((nationalGrid.north - bounds.north) / nationalCellDeg));
  const lastRow = Math.min(nationalGrid.rows - 1, Math.floor((nationalGrid.north - bounds.south) / nationalCellDeg));
  const cells: PopulationCell[] = [];
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const population = nationalValues[row * nationalGrid.columns + column];
      if (population <= 0) continue;
      cells.push({
        latitude: nationalGrid.north - (row + 0.5) * nationalCellDeg,
        longitude: nationalGrid.west + (column + 0.5) * nationalCellDeg,
        population,
        sizeDeg: nationalCellDeg,
      });
    }
  }
  return cells;
}

/**
 * 게임 기준값. 도시 수요 그리드(createRegionalDemandGrid)는 1km 간격 칸 하나에
 * 지방 소도시 수요(약 8,200)를 주므로, 그 눈금을 실제 인구 밀도에 맞춘다.
 *
 * 기준 밀도는 이 도시의 수요 그리드가 덮는 땅(중심 ±10 km)의 실제 밀도다. 도시 그리드에
 * 들어가는 구역은 그 땅의 평균을 1로 놓고 보정하므로, 전국 칸도 같은 땅을 기준으로 삼아야
 * 도시 그리드 경계를 넘고 드는 수요가 튀지 않는다. 도시 100m 격자 전체 상자를 쓰면
 * 바다·산이 섞여 기준이 절반으로 낮아진다.
 */
const DEMAND_PER_KM2 = 8_200;

/** 실제 밀도가 기준의 몇 배인지를 게임 수요 배율로 옮긴다. 도시 100m 보정과 같은 곡선을 쓴다. */
function populationDensityFactor(relativeDensity: number): number {
  return 0.4 + 0.6 * Math.min(3, Math.max(0.15, relativeDensity));
}

/** 칸 한 변(도)의 실제 면적(km²). 경도 방향은 위도에 따라 줄어드므로 cos를 곱한다. */
function cellAreaKm2(latitude: number): number {
  const latitudeKm = nationalCellDeg * 110.54;
  const longitudeKm = nationalCellDeg * 111.32 * Math.cos((latitude * Math.PI) / 180);
  return latitudeKm * longitudeKm;
}

/** 이 도시의 수요 그리드(중심 ±10 km)가 덮는 땅의 실제 인구 밀도(명/km²). */
function startCityDemandAreaDensityPerKm2(cityId: PopulationCityId): number {
  const [centerLatitude, centerLongitude] = CITY_DEMAND_GRID_CENTERS[cityId];
  const grid = worldPopKorea2020[cityId];
  const values = gridValues(cityId);
  const halfWidthDeg = DEMAND_GRID_RINGS * DEMAND_GRID_SPACING_M;
  const latitudeRadius = halfWidthDeg / 110_540;
  const longitudeRadius = halfWidthDeg / (111_320 * Math.max(0.25, Math.cos((centerLatitude * Math.PI) / 180)));
  const firstColumn = Math.max(0, Math.floor((centerLongitude - longitudeRadius - grid.west) / cellSize));
  const lastColumn = Math.min(grid.columns - 1, Math.floor((centerLongitude + longitudeRadius - grid.west) / cellSize));
  const firstRow = Math.max(0, Math.floor((grid.north - Math.min(grid.north, centerLatitude + latitudeRadius)) / cellSize));
  const lastRow = Math.min(grid.rows - 1, Math.floor((grid.north - Math.max(grid.north - grid.rows * cellSize, centerLatitude - latitudeRadius)) / cellSize));
  let population = 0;
  let area = 0;
  for (let row = firstRow; row <= lastRow; row += 1) {
    const latitude = grid.north - (row + 0.5) * cellSize;
    const perCell = (cellSize * 110.54) * (cellSize * 111.32 * Math.cos((latitude * Math.PI) / 180));
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      population += values[row * grid.columns + column];
      area += perCell;
    }
  }
  return area > 0 && population > 0 ? population / area : DEMAND_PER_KM2;
}

/**
 * 시작 도시 그리드 밖 시·군의 수요 구역. 전국 1km WorldPop 인구를 게임 수요 눈금으로 환산한다.
 * 도시 그리드가 덮지 않는 곳은 이 함수가 만든다.
 * 격자를 아직 불러오지 않았으면 빈 배열을 돌려준다(호출자가 loadNationalPopulationGrid를 먼저 부른다).
 * populationDensitySource를 미리 채워 도시 그리드 보정이 이 구역을 두 번 건드리지 않게 한다.
 */
export function createNationalDemandZones(
  cityId: PopulationCityId,
  bounds: GeographicBounds,
  demandMultiplier = 1,
  referenceDensity = startCityDemandAreaDensityPerKm2(cityId),
): Array<{
  id: string;
  position: [number, number];
  basePotentialDemand: number;
  areaProfile: "mixed";
  populationDensitySource: "worldpop-1km-2020";
  permanentPotentialDelta: number;
  appliedPermanentEventIds: string[];
}> {
  return getNationalPopulationCells(bounds).map((cell) => {
    const areaKm2 = cellAreaKm2(cell.latitude);
    return {
      id: `demand-zone:national:${cell.latitude.toFixed(3)}:${cell.longitude.toFixed(3)}`,
      position: [cell.latitude, cell.longitude] as [number, number],
      // 도시 수요 그리드 칸은 1km²당 DEMAND_PER_KM2에 중심성을 곱한다. 전국 칸도 같은 중심성을 같은 거리에서 곱해
      // 경계에서 이어지게 하고, 면적을 곱해 면적당 수요를 맞춘다.
      basePotentialDemand: Math.round(
        DEMAND_PER_KM2
        * areaKm2
        * regionalCentrality(demandGridRadial(cityId, [cell.latitude, cell.longitude]))
        * populationDensityFactor(cell.population / areaKm2 / referenceDensity)
        * Math.max(0.1, demandMultiplier),
      ),
      areaProfile: "mixed" as const,
      populationDensitySource: "worldpop-1km-2020" as const,
      permanentPotentialDelta: 0,
      appliedPermanentEventIds: [],
    };
  });
}

/**
 * 전국 격자가 맡는 역들의 수요 구역을 만든다. 역마다 반경 1.2km(수요 집수 반경) 안에 걸치는
 * 격자 칸을 모두 넣으므로, 칸이 성겨도 어떤 역이든 수요를 받는다.
 * 이미 만든 구역은 id로 걸러 두 번 넣지 않는다.
 */
export function createNationalDemandZonesForStations(
  cityId: PopulationCityId,
  stations: ReadonlyArray<readonly [number, number]>,
  demandMultiplier = 1,
  radiusKm = 1.2,
): ReturnType<typeof createNationalDemandZones> {
  const zones: ReturnType<typeof createNationalDemandZones> = [];
  const seen = new Set<string>();
  const referenceDensity = startCityDemandAreaDensityPerKm2(cityId);
  for (const station of stations) {
    if (demandSourceAt(cityId, station) === "city-grid") continue;
    const latitudeRadius = radiusKm / 110.54;
    const longitudeRadius = latitudeRadius / Math.max(0.25, Math.cos((station[0] * Math.PI) / 180));
    const created = createNationalDemandZones(cityId, {
      north: station[0] + latitudeRadius,
      south: station[0] - latitudeRadius,
      west: station[1] - longitudeRadius,
      east: station[1] + longitudeRadius,
    }, demandMultiplier, referenceDensity);
    for (const zone of created) {
      // 도시 수요 그리드가 덮는 칸의 인구는 이미 도시 칸이 센다. 경계 가까운 전국 역이 그 인구를 다시 세지 않게 뺀다.
      if (seen.has(zone.id) || cityDemandCellAt(cityId, zone.position) !== null) continue;
      seen.add(zone.id);
      zones.push(zone);
    }
  }
  return zones;
}

/** Mixes real-population distribution into the simulation's baseline demand. */
export function applyRealPopulationDensity<T extends PopulationZone>(cityId: PopulationCityId, zones: readonly T[]): T[] {
  const unadjusted = zones.filter((zone) => !zone.populationDensitySource);
  if (unadjusted.length === 0) return [...zones];

  const counts = unadjusted.map((zone) => populationInDemandArea(cityId, zone.position));
  const average = counts.reduce((total, count) => total + count, 0) / Math.max(1, counts.length);
  if (average <= 0) return [...zones];

  let index = 0;
  return zones.map((zone) => {
    if (zone.populationDensitySource) return zone;
    const relativeDensity = counts[index++] / average;
    const factor = populationDensityFactor(relativeDensity);
    const baselineDemand = zone.populationDensityFactor === undefined
      ? zone.basePotentialDemand
      : zone.basePotentialDemand / zone.populationDensityFactor;
    return {
      ...zone,
      populationDensityFactor: factor,
      populationDensitySource: "worldpop-100m-2020",
      basePotentialDemand: Math.round(baselineDemand * factor),
    };
  });
}
