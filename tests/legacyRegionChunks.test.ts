import { describe, expect, it, vi } from "vitest";

/** 옛 세이브(65km 시절)의 보유 판정은 정적으로 실린 경계로만 하므로, 판정하려고 조각을 받지 않는다. */
function legacySave(cityId: string, stations: Array<[number, number]>, routes: Array<Array<[number, number]>> = []) {
  return {
    schemaVersion: 6,
    meta: { slotId: "legacy", slotName: "legacy", cityId, createdAt: 1, updatedAt: 2 },
    stations: stations.map((position, index) => ({ id: `station-${index}`, position, connectedRouteIds: [] })),
    routes: routes.map((coordinates, index) => ({ id: `route-${index}`, coordinates })),
    depots: [],
    plans: [],
  };
}

async function failingChunkLoader() {
  const loader = await import("../src/domain/regionChunkLoader.ts");
  const fetched: string[] = [];
  loader.setRegionChunkLoaderForTest((province) => {
    fetched.push(province);
    return Promise.reject(new Error("network down"));
  });
  return { loader, fetched };
}

describe("region geometry loads only where it is needed", () => {
  it("a fresh start and a schema 7 save fetch no chunk", async () => {
    vi.resetModules();
    const { loader, fetched } = await failingChunkLoader();
    try {
      const { initializeGameShell } = await import("../src/runtime/gameShellInitializer.ts");
      const { migrateSaveStateRecord } = await import("../src/storage/migrations.ts");
      const order: string[] = [];
      await initializeGameShell({
        applySettingsToUi: () => order.push("settings"),
        renderCityOptions: () => undefined,
        listSaveSlots: async () => [],
        setSlotSummaries: () => undefined,
        loadSavedState: () => { order.push("load-state"); },
        getCityId: () => "seoul",
        applyCityMapConstraints: () => undefined,
        updateEconomyHud: () => undefined,
        renderStartScreen: () => undefined,
        showStartScreen: () => undefined,
        hasNetworkRoutes: () => false,
        activateSession: () => undefined,
        resetMeta: () => undefined,
        saveCurrentSlot: async () => undefined,
        startAutoSave: () => undefined,
        updateCacheReadout: () => undefined,
      });
      expect(order).toEqual(["settings", "load-state"]);
      migrateSaveStateRecord({
        schemaVersion: 7,
        meta: { slotId: "s", slotName: "now", cityId: "seoul", ownedRegionIds: ["seoul"] },
        stations: [{ position: [37.5663, 126.9779] }],
        routes: [],
      });
      expect(fetched).toEqual([]);
    } finally {
      loader.setRegionChunkLoaderForTest(null);
    }
  });
});

describe("legacy grants come from the bundled 65km-era geometry only", () => {
  it("grants the region a legacy station sits in even when every chunk fails to load", async () => {
    vi.resetModules();
    const { loader, fetched } = await failingChunkLoader();
    try {
      const { migrateSaveStateRecord } = await import("../src/storage/migrations.ts");
      // 옛 세이브 판정에서 37.49,126.8205는 광명·시흥 쪽 지역(adm-4119000000)이다.
      const migrated = migrateSaveStateRecord<any>(legacySave("seoul", [[37.49, 126.8205]]));
      expect(migrated.meta.ownedRegionIds).toEqual(["seoul", "adm-4119000000"]);
      expect(fetched).toEqual([]);
    } finally {
      loader.setRegionChunkLoaderForTest(null);
    }
  });

  it("grants the same regions before and after every chunk is loaded", async () => {
    vi.resetModules();
    const regions = await import("../src/domain/regions.ts");
    const { REGION_SUMMARIES } = await import("../src/data/regions/index.ts");
    const { LEGACY_REGION_GEOMETRY } = await import("../src/data/regions/legacy.ts");
    const { migrateSaveStateRecord } = await import("../src/storage/migrations.ts");
    const save = legacySave("seoul", [[37.49, 126.8205]], [[[37.5663, 126.9779], [37.2636, 127.0286]]]);
    const nonLegacyId = Object.keys(REGION_SUMMARIES).find((regionId) => !LEGACY_REGION_GEOMETRY[regionId])!;
    expect(regions.getLoadedRegion(nonLegacyId)).toBeNull();
    const cold = migrateSaveStateRecord<any>(save).meta.ownedRegionIds;

    await regions.ensureRegionGeometry(Object.keys(REGION_SUMMARIES));
    expect(regions.getLoadedRegion(nonLegacyId)).not.toBeNull();
    const warm = migrateSaveStateRecord<any>(save).meta.ownedRegionIds;

    expect(cold).toContain("adm-4119000000");
    expect(warm).toEqual(cold);
  });

  it("opens a legacy save whose asset lies outside every region and grants nothing for it", async () => {
    vi.resetModules();
    const regions = await import("../src/domain/regions.ts");
    const { migrateSaveStateRecord } = await import("../src/storage/migrations.ts");
    // 개성(북한)은 65km 원 안이지만 어느 남한 지역에도 속하지 않는다.
    const kaesong: [number, number] = [37.97, 126.55];
    const kaesongNorth: [number, number] = [37.99, 126.5];
    expect(regions.findRegionAt("seoul", kaesong[0], kaesong[1], 300)).toBeNull();

    const migrated = migrateSaveStateRecord<any>(legacySave("seoul", [kaesong], [[kaesong, kaesongNorth]]));

    expect(migrated.meta.ownedRegionIds).toEqual(["seoul"]);
    expect(migrated.stations.map((station: { id: string }) => station.id)).toEqual(["station-0"]);
    expect(migrated.routes.map((route: { id: string }) => route.id)).toEqual(["route-0"]);
    // 이미 지은 시설은 그대로 두고, 새 건설만 관리 지역 밖으로 막는다.
    expect(regions.regionAccessViolation("seoul", ["seoul"], { polylines: [[kaesong, kaesongNorth]] })).toEqual({ regionIds: [], outside: true });
  });
});

describe("a region whose chunk has not loaded is never treated as its neighbour", () => {
  it("refuses construction just inside an unloaded unowned region next to an owned one", async () => {
    vi.resetModules();
    const { loader } = await failingChunkLoader();
    try {
      const regions = await import("../src/domain/regions.ts");
      // 여수시 안쪽, 광양시(보유·정적 경계) 경계에서 300m 안. 여수 조각이 없다고 광양으로 보면 안 된다.
      const insideYeosu: [number, number] = [34.8951, 127.7501];
      const violation = regions.regionAccessViolation("gwangju", ["gwangju", "adm-1219000000"], { points: [insideYeosu] });
      expect(violation.regionIds.length > 0 || violation.outside).toBe(true);
    } finally {
      loader.setRegionChunkLoaderForTest(null);
    }
  });
});