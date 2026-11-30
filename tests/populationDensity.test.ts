import { describe, expect, it } from "vitest";
import { worldPopKorea2020 } from "../src/data/worldPopKorea2020";
import { REGION_SUMMARIES } from "../src/data/regions/index.ts";
import {
  allocateCatchmentDemand,
  createLegacyDemandZones,
  createRegionalDemandGrid,
  regionalCentrality,
  resolveDemandSourceScopes,
  zoneDemandSourceScope,
  type DemandStationInput,
} from "../src/demandModel";
import { ensureRegionGeometry, getLoadedRegion, regionContains } from "../src/domain/regions.ts";
import {
  applyRealPopulationDensity,
  cityDemandCellAt,
  createNationalDemandZones,
  createNationalDemandZonesForStations,
  decodeWorldPopValues,
  demandSourceAt,
  getNationalPopulationCells,
  getRealPopulationCells,
  getRealPopulationCount,
  isNationalPopulationReady,
  loadNationalPopulationGrid,
} from "../src/populationDensity";

/** 전국 격자 한 행을 [시작 열, 칸 수, 값...] varint 묶음으로 담는다. 빌드 스크립트와 같은 형식이다. */
function encodeNationalRows(values: number[], columns: number, rows: number): string {
  const writeVarint = (buffer: number[], value: number) => {
    while (value >= 0x80) {
      buffer.push((value & 0x7F) | 0x80);
      value = Math.floor(value / 128);
    }
    buffer.push(value);
  };
  const bytes: number[] = [];
  for (let row = 0; row < rows; row += 1) {
    const line: number[] = [];
    let index = 0;
    while (index < columns) {
      if (!values[row * columns + index]) {
        index += 1;
        continue;
      }
      const start = index;
      while (index < columns && values[row * columns + index]) index += 1;
      writeVarint(line, start);
      writeVarint(line, index - start);
      for (let column = start; column < index; column += 1) writeVarint(line, values[row * columns + column]);
    }
    writeVarint(bytes, line.length);
    bytes.push(...line);
  }
  return btoa(String.fromCharCode(...bytes));
}

const boundsFor = (city: keyof typeof worldPopKorea2020) => {
  const grid = worldPopKorea2020[city];
  return {
    north: grid.north,
    south: grid.north - grid.rows / 1200,
    west: grid.west,
    east: grid.west + grid.columns / 1200,
  };
};

describe("real population-density demand adjustment", () => {
  it("covers each city's full playable map", () => {
    const playableBounds = {
      seoul: { north: 37.76, south: 37.38, west: 126.65, east: 127.3 },
      busan: { north: 35.42, south: 34.98, west: 128.72, east: 129.35 },
      daejeon: { north: 36.55, south: 36.17, west: 127.2, east: 127.62 },
      gwangju: { north: 35.32, south: 35.02, west: 126.62, east: 127.1 },
    } as const;

    for (const city of Object.keys(playableBounds) as Array<keyof typeof playableBounds>) {
      const gridBounds = boundsFor(city);
      const mapBounds = playableBounds[city];
      const cellRoundingTolerance = 1e-9;
      expect(gridBounds.north + cellRoundingTolerance).toBeGreaterThanOrEqual(mapBounds.north);
      expect(gridBounds.south - cellRoundingTolerance).toBeLessThanOrEqual(mapBounds.south);
      expect(gridBounds.west - cellRoundingTolerance).toBeLessThanOrEqual(mapBounds.west);
      expect(gridBounds.east + cellRoundingTolerance).toBeGreaterThanOrEqual(mapBounds.east);
    }
  });

  it("uses bundled WorldPop grid counts for a city location", () => {
    const sample = getRealPopulationCells("seoul", boundsFor("seoul"))[0];
    expect(getRealPopulationCount("seoul", [sample.latitude, sample.longitude])).toBe(sample.population);
  });

  it("raises baseline demand in relatively denser real-population cells", () => {
    const samples = getRealPopulationCells("seoul", boundsFor("seoul")).sort((left, right) => left.population - right.population);
    const sparse = samples[0];
    const dense = samples.at(-1)!;
    const zones = [
      { position: [sparse.latitude, sparse.longitude] as [number, number], basePotentialDemand: 1_000 },
      { position: [dense.latitude, dense.longitude] as [number, number], basePotentialDemand: 1_000 },
    ];

    const adjusted = applyRealPopulationDensity("seoul", zones);
    expect(adjusted[0].populationDensityFactor).toBeDefined();
    expect(adjusted[1].basePotentialDemand).toBeGreaterThan(adjusted[0].basePotentialDemand);
  });

  it("aggregates the same 100 m source into coarser zoom levels", () => {
    const cells = getRealPopulationCells("daejeon", boundsFor("daejeon"));
    const kilometerCells = getRealPopulationCells("daejeon", boundsFor("daejeon"), 1000);
    expect(kilometerCells.length).toBeLessThan(cells.length);
    expect(kilometerCells.reduce((total, cell) => total + cell.population, 0))
      .toBe(cells.reduce((total, cell) => total + cell.population, 0));
  });

  it("does not apply the population adjustment twice to saved demand zones", () => {
    const sample = getRealPopulationCells("busan", boundsFor("busan"))[0];
    const zone = {
      position: [sample.latitude, sample.longitude] as [number, number],
      basePotentialDemand: 1_250,
      populationDensityFactor: 1.25,
      populationDensitySource: "worldpop-100m-2020" as const,
    };
    expect(applyRealPopulationDensity("busan", [zone])[0]).toEqual(zone);
  });
});

describe("nationwide population coverage outside the start-city grids", () => {
  const SEAT_OF = {
    // [위도, 경도] 시청·군청 소재지. 도시 그리드 밖 시·군의 실제 인구가 잡히는지 본다.
    제주시: [33.4996, 126.5312],
    목포시: [34.8118, 126.3922],
    강릉시: [37.7519, 128.8761],
    울릉군: [37.4844, 130.9057],
    평창군: [37.3705, 128.3903],
  } as const;

  it("leaves far regions at zero demand until the national grid is loaded", () => {
    // 도시 그리드는 중심 10km만 덮으므로, 불러오기 전에는 이 위치들이 비어 있다.
    expect(getRealPopulationCount("seoul", SEAT_OF.제주시)).toBe(0);
    expect(isNationalPopulationReady()).toBe(false);
  });

  it("gives every far city and county real population-based demand from the bundled raster", async () => {
    await loadNationalPopulationGrid();
    expect(isNationalPopulationReady()).toBe(true);
    for (const [name, position] of Object.entries(SEAT_OF)) {
      const population = getRealPopulationCount("seoul", position as [number, number]);
      expect(population, name).toBeGreaterThan(0);
    }
    const jeju = createNationalDemandZones("seoul", { north: 33.52, south: 33.48, west: 126.51, east: 126.55 });
    expect(jeju.length).toBeGreaterThan(0);
    expect(jeju.every((zone) => zone.basePotentialDemand > 0)).toBe(true);
    // 전국 구역은 도시 그리드(100m) 보정이 두 번 건드리지 않는다.
    expect(applyRealPopulationDensity("seoul", jeju)).toEqual(jeju);
  });
});

describe("nationwide demand is real and unclipped", () => {
  it("decodes cell counts above 65,535 without wrapping", () => {
    // 전국 격자는 [시작 열, 칸 수, 값...]을 varint로 담는다. 값을 16비트 배열에 넣으면
    // 65,535명을 넘는 칸이 넘쳐 다른 수가 된다(97,968 → 32,432, 180,136 → 65,480).
    const encoded = encodeNationalRows([0, 97_968, 180_136, 3, 72_518, 0], 6, 1);
    expect([...decodeWorldPopValues(encoded, 1, 6, 1)]).toEqual([0, 97_968, 180_136, 3, 72_518, 0]);
    // 2^31을 넘겨도 부호가 뒤집히지 않는다.
    const large = encodeNationalRows([3_000_000_000, 1, 2], 3, 1);
    expect([...decodeWorldPopValues(large, 1, 3, 1)]).toEqual([3_000_000_000, 1, 2]);
  });

  it("does not clip dense cells in the bundled raster", async () => {
    await loadNationalPopulationGrid();
    // 수원시청 1km 칸은 12,136명, 수지 일대 최대 칸은 25,481명이다.
    expect(getRealPopulationCount("seoul", [37.2635, 127.0286])).toBe(12_136);
    expect(Math.max(...getNationalPopulationCells({ north: 37.35, south: 37.29, west: 127.07, east: 127.13 }).map((cell) => cell.population)))
      .toBeGreaterThan(25_000);
  });

  it("gives a national cell the city grid's demand per square kilometre at its distance from the centre", async () => {
    await loadNationalPopulationGrid();
    const cell = getNationalPopulationCells({ north: 37.7, south: 37.3, west: 127.0, east: 127.2 })
      .find((candidate) => candidate.population > 1_000)!;
    const half = 0.0005;
    // 격자 칸 한 변은 1/120°다. 면적은 그 길이에서 직접 구한다.
    const side = 1 / 120;
    const areaKm2 = side * 110.54 * side * 111.32 * Math.cos((cell.latitude * Math.PI) / 180);
    // 기준 밀도를 이 칸의 밀도와 같게 두면 배율은 1이다. 면적당 수요는 1km²당 8,200에 도시 그리드 중심성을 곱한 값과 같아야 한다.
    const zones = createNationalDemandZones("seoul", {
      north: cell.latitude + half,
      south: cell.latitude - half,
      west: cell.longitude - half,
      east: cell.longitude + half,
    }, 1, cell.population / areaKm2);
    // 도시 그리드 칸 눈금(1km 간격)으로 중심(서울 시청 부근)에서 잰 거리.
    const centerLatitude = 37.5665;
    const centerLongitude = 126.978;
    const latitudeStep = 1_000 / 111_320;
    const longitudeStep = 1_000 / (111_320 * Math.cos((centerLatitude * Math.PI) / 180));
    const radial = Math.hypot((cell.latitude - centerLatitude) / latitudeStep, (cell.longitude - centerLongitude) / longitudeStep) / 10;
    expect(zones).toHaveLength(1);
    expect(zones[0].basePotentialDemand / areaKm2).toBeCloseTo(8_200 * regionalCentrality(radial), -1);
  });

  it("keeps the city grid and the national grid from making one station's demand", () => {
    // 중심에서 10km가 넘는 서울 역(도봉산 14.9km, 강동 17.1km, 마곡 13.5km)은 전국 격자가 맡는다.
    // 도시 100m 격자 상자로 판정하면 이 역들이 도시 그리드로 분류돼 수요가 0이 된다.
    expect(demandSourceAt("seoul", [37.5665, 126.978])).toBe("city-grid");
    expect(demandSourceAt("seoul", [37.6893, 127.0462])).toBe("national-grid");
    expect(demandSourceAt("seoul", [37.5547, 127.1714])).toBe("national-grid");
    expect(demandSourceAt("seoul", [37.5602, 126.8255])).toBe("national-grid");
    // 수요 그리드가 맡는 역은 전국 구역을 만들지 않는다.
    expect(createNationalDemandZonesForStations("seoul", [[37.5665, 126.978]], 1)).toEqual([]);
  });

  it("does not give a station past the grid edge population the city grid already counts", async () => {
    await loadNationalPopulationGrid();
    // 경계(경도 127.045 부근) 바로 밖 역. 집수 반경 1.2km가 도시 그리드 안쪽 칸까지 닿는다.
    const justOutside: [number, number] = [37.6626, 127.045];
    expect(demandSourceAt("seoul", justOutside)).toBe("national-grid");
    const zones = createNationalDemandZonesForStations("seoul", [justOutside], 1.45);
    expect(zones.length).toBeGreaterThan(0);
    expect(zones.filter((zone) => cityDemandCellAt("seoul", zone.position) !== null)).toEqual([]);
  });

  it("asks for no national zone while every station sits in the city demand grid", async () => {
    // 새 게임은 역 없이 시작하고, 처음 지은 역은 도시 수요 그리드 안에 있다.
    // 그때는 전국 격자를 요청하지 않으므로 내려받지도 않는다.
    const downtown: Array<[number, number]> = [
      [37.5663, 126.9779], [37.5716, 126.9769], [37.5704, 126.9922], [37.5714, 127.0097], [37.5299, 126.9648],
    ];
    expect(downtown.every((position) => demandSourceAt("seoul", position) === "city-grid")).toBe(true);
    expect(createNationalDemandZonesForStations("seoul", downtown, 1)).toEqual([]);
    // 도시 밖 시·군에 역을 지으면 그때 필요해진다.
    expect(demandSourceAt("seoul", [37.008, 127.2797])).toBe("national-grid");
  });

  it("gives stations between the demand-grid edge and the city-grid edge demand from exactly one source", async () => {
    await loadNationalPopulationGrid();
    // 도시 수요 그리드는 중심 ±10km만 덮고, 도시 100m 격자는 서울 37.38~37.76까지 덮는다.
    // 그 사이 역을 "도시 그리드"로 분류하면 두 자료 모두에서 빠져 수요가 0이 된다.
    const stations: Record<string, [number, number]> = {
      의정부: [37.7361, 127.0337],
      부천: [37.5035, 126.7660],
      모란: [37.4324, 127.1290],
      정발산: [37.6583, 126.7745],
      인천시청: [37.4565, 126.7028],
      도봉산: [37.6893, 127.0462],
      강동: [37.5547, 127.1714],
      수원: [37.2635, 127.0286],
      시청: [37.5663, 126.9779],
    };
    const cityId = "seoul";
    const inputs = Object.entries(stations).map(([id, position]) => ({
      id,
      position,
      operational: true,
      legacyDemand: 0,
      demandSourceScope: demandSourceAt(cityId, position),
    }));
    const zones = [
      ...applyRealPopulationDensity(cityId, createRegionalDemandGrid([37.5665, 126.978], cityId, 1.45)),
      ...createNationalDemandZonesForStations(
        cityId,
        inputs.filter((input) => input.demandSourceScope === "national-grid").map((input) => input.position),
        1.45,
      ),
    ];
    const allocation = allocateCatchmentDemand(zones, inputs, 10, "daytime");
    const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
    for (const input of inputs) {
      expect(allocation.stationPotential.get(input.id), input.id).toBeGreaterThan(0);
      // 한 역의 수요는 한 자료에서만 온다. 도시 그리드 칸과 전국 칸이 함께 걸리면 같은 사람을 두 번 센다.
      const sources = new Set<string>();
      for (const [zoneId, shares] of allocation.zoneShares) {
        if (!shares.has(input.id)) continue;
        sources.add(zoneDemandSourceScope(zoneById.get(zoneId)!));
      }
      expect([...sources], input.id).toEqual([input.demandSourceScope]);
    }
  });

  it("keeps a pre-grid save's stations on their inferred zones, one source each", async () => {
    await loadNationalPopulationGrid();
    // 예전 세이브는 도시 그리드 없이 역마다 추정 구역(`demand-zone:<역 id>`)을 만들어 수요를 잡았다.
    // 그 구역에 닿는 역은 구역을 나눠 받을 뿐, 같은 자리의 전국 구역을 더해 두 자료에서 받지 않는다.
    const cityId = "seoul";
    const stations: DemandStationInput[] = [
      { id: "의정부", position: [37.7361, 127.0337], operational: true, legacyDemand: 30_000 },
      { id: "의정부-북", position: [37.7381, 127.0337], operational: true, legacyDemand: 0 },
    ];
    const legacyZones = createLegacyDemandZones(stations);
    expect(legacyZones.map((zone) => zone.id)).toEqual(["demand-zone:의정부"]);
    const zones = applyRealPopulationDensity(cityId, [
      ...createRegionalDemandGrid([37.5665, 126.978], cityId, 1.45),
      ...legacyZones,
    ]);
    const inputs = stations.map((station) => ({ ...station, demandSourceScope: demandSourceAt(cityId, station.position) }));
    expect(inputs.map((input) => input.demandSourceScope)).toEqual(["national-grid", "national-grid"]);
    expect(resolveDemandSourceScopes(zones, inputs).map((input) => input.demandSourceScope))
      .toEqual(["legacy-estimate", "legacy-estimate"]);
    // 집수 분할은 자료 표시가 없던 HEAD와 같아야 한다(이미 항행 중인 세이브의 수요가 바뀌지 않는다).
    const unscoped = allocateCatchmentDemand(zones, stations, 10, "daytime");
    const scoped = allocateCatchmentDemand(zones, inputs, 10, "daytime");
    expect(scoped.stationPotential).toEqual(unscoped.stationPotential);
    expect(scoped.stationPotential.get("의정부-북")).toBeGreaterThan(0);
    // 같은 자리의 전국 구역이 있어도 예전 구역을 받는 역은 그 구역을 나눠 받을 뿐 전국 구역은 받지 않는다.
    const national = createNationalDemandZonesForStations(cityId, [stations[1].position], 1.45);
    expect(national.length).toBeGreaterThan(0);
    const withNational = allocateCatchmentDemand([...zones, ...national], inputs, 10, "daytime");
    expect(withNational.stationPotential).toEqual(scoped.stationPotential);
    for (const zone of national) expect(withNational.zoneShares.has(zone.id)).toBe(false);
  });

  it("gives a station no pre-grid zone reaches the national raster alone", async () => {
    await loadNationalPopulationGrid();
    const cityId = "seoul";
    const station: DemandStationInput = { id: "강릉", position: [37.7519, 128.8761], operational: true };
    const legacyZones = createLegacyDemandZones([
      { id: "의정부", position: [37.7361, 127.0337], operational: true, legacyDemand: 30_000 },
    ]);
    const inputs = [{ ...station, demandSourceScope: demandSourceAt(cityId, station.position) }];
    const zones = [...legacyZones, ...createNationalDemandZonesForStations(cityId, [station.position], 1.45)];
    expect(resolveDemandSourceScopes(zones, inputs)[0].demandSourceScope).toBe("national-grid");
    const allocation = allocateCatchmentDemand(zones, inputs, 10, "daytime");
    expect(allocation.stationPotential.get("강릉")).toBeGreaterThan(0);
    expect(allocation.zoneShares.has("demand-zone:의정부")).toBe(false);
  });
});

describe("bundled national raster against 행안부 populations", () => {
  /** 지역별 격자 인구 합 / 행안부 인구. WorldPop 2020과 행안부 2026년 10월 값의 차이를 포함한 비율이다. */
  const TOLERANCE = 0.25;

  it("keeps region totals within a stated tolerance and never invents population", async () => {
    await loadNationalPopulationGrid();
    await ensureRegionGeometry(Object.keys(REGION_SUMMARIES));

    const ratios: Array<{ name: string; ratio: number }> = [];
    for (const summary of Object.values(REGION_SUMMARIES)) {
      if (summary.population <= 0) continue;
      const region = getLoadedRegion(summary.id);
      if (!region) continue;
      const [south, west, north, east] = summary.bounds;
      const total = getNationalPopulationCells({ north, south, west, east })
        .filter((cell) => regionContains(region, cell.latitude, cell.longitude))
        .reduce((sum, cell) => sum + cell.population, 0);
      ratios.push({ name: summary.name, ratio: total / summary.population });
    }

    expect(ratios.length).toBeGreaterThan(150);
    const ordered = ratios.map((item) => item.ratio).sort((left, right) => left - right);
    const median = ordered[Math.floor(ordered.length / 2)];
    const within = ordered.filter((ratio) => Math.abs(ratio - 1) <= TOLERANCE).length;
    expect(median).toBeGreaterThan(0.85);
    expect(median).toBeLessThan(1.05);
    // WorldPop은 2020년, 행안부는 2026년 값이라 25% 안쪽이면 충분하다. 예전 보간은 12.8배까지 벌어졌다.
    expect(within / ordered.length).toBeGreaterThan(0.7);
    expect(ordered[0]).toBeGreaterThan(0.15);
    expect(ordered.at(-1)!).toBeLessThan(2);
  });

  it("leaves cells without data at zero instead of filling them from neighbours", async () => {
    await loadNationalPopulationGrid();
    // 울릉군은 8,694명인데 예전 보간은 110,920명(12.8배)을 만들었다. 서귀포 2.86배, 양양 2.29배도 같은 원인이다.
    const totals = new Map<string, number>();
    for (const name of ["울릉군", "서귀포시", "양양군"]) {
      const summary = Object.values(REGION_SUMMARIES).find((region) => region.name === name)!;
      await ensureRegionGeometry([summary.id]);
      const region = getLoadedRegion(summary.id)!;
      const [south, west, north, east] = summary.bounds;
      totals.set(name, getNationalPopulationCells({ north, south, west, east })
        .filter((cell) => regionContains(region, cell.latitude, cell.longitude))
        .reduce((sum, cell) => sum + cell.population, 0));
      expect(totals.get(name)! / summary.population, name).toBeLessThan(2);
    }
    expect(totals.get("울릉군")! / 8_694).toBeLessThan(1.2);
    // 바다에는 자료가 없다. 보간은 바다 칸에 28~40명을 넣었다.
    expect(getNationalPopulationCells({ north: 36.2, south: 36.0, west: 125.4, east: 125.6 })).toEqual([]);
  });
});
