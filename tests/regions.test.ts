import { beforeAll, describe, expect, it } from "vitest";
import type { BundledRegion } from "../src/data/regions/index.ts";
import { REGION_CORE_IDS, REGION_PROVINCES, REGION_SUMMARIES } from "../src/data/regions/index.ts";
import { LEGACY_REGION_GEOMETRY } from "../src/data/regions/legacy.ts";
import type { ConstructionPlan } from "../src/domain/constructionTypes.ts";
import { planConversionRegionViolation } from "../src/domain/planRegionAccess.ts";
import {
  REGION_PRICE_PER_PERSON,
  REGION_PRICE_ROUNDING,
  areRegionsAdjacent,
  describeRegionAccessViolation,
  ensureRegionGeometry,
  ensureProvinceGeometry,
  findRegionAt,
  getCoreRegionId,
  getLoadedRegion,
  getLoadedRegions,
  getRegionPurchaseQuote,
  getRegionSummary,
  grantLegacyOwnedRegions,
  initialOwnedRegionIds,
  normalizeOwnedRegionIds,
  NATIONAL_MIN_ZOOM,
  REGION_DETAIL_MIN_ZOOM,
  purchasableRegionIds,
  regionAccessViolation,
  regionContains,
  regionMinZoom,
  regionNeighborIds,
  regionPrice,
  regionsNeededForViewport,
  regionStatus,
} from "../src/domain/regions.ts";
import { migrateSaveStateRecord } from "../src/storage/migrations.ts";

const CITY_IDS = ["seoul", "busan", "daejeon", "gwangju"] as const;

/** 게임은 필요한 시·도 조각만 불러오지만, 전국 규칙 검사는 조각을 모두 불러온 뒤 한다. */
beforeAll(async () => {
  await ensureRegionGeometry(Object.keys(REGION_SUMMARIES));
});

function regionNamed(name: string): string {
  const region = getLoadedRegions().find((item) => item.name === name);
  if (!region) throw new Error(`${name} 지역이 없습니다.`);
  return region.id;
}

describe("lazy nationwide region data", () => {
  it("keeps a small index for the whole country and loads geometry per province", async () => {
    // 색인만으로는 이름·인구·경계 상자·인접만 알 수 있고, 경계 고리는 시·도 조각에 있다.
    expect(Object.keys(REGION_SUMMARIES).length).toBeGreaterThan(155);
    expect(Object.keys(REGION_PROVINCES).length).toBe(16);
    for (const coreId of Object.values(REGION_CORE_IDS)) expect(REGION_SUMMARIES[coreId]).toBeDefined();
    const jeju = REGION_SUMMARIES[regionNamed("제주시")];
    expect(jeju.province).toBe("jeju");
    await ensureProvinceGeometry("jeju");
    expect(getLoadedRegion(jeju.id)?.rings.length).toBeGreaterThan(0);
    expect(getLoadedRegion(jeju.id)?.bounds).toEqual(jeju.bounds);
  });

  it("answers purchase status from the index without loading any geometry", () => {
    // 색인만으로 답할 수 있어야 전국 데이터를 들이지 않고도 구매 목록이 뜬다.
    const owned = initialOwnedRegionIds("busan");
    const purchasable = purchasableRegionIds("busan", owned);
    expect(purchasable.length).toBeGreaterThan(0);
    expect(purchasable.every((regionId) => regionStatus("busan", regionId, owned) === "purchasable")).toBe(true);
  });
});

describe("administrative region purchase rules", () => {
  it.each(CITY_IDS)("starts %s with only its core city owned", (cityId) => {
    const coreId = getCoreRegionId(cityId)!;
    const owned = initialOwnedRegionIds(cityId);
    expect(owned).toEqual([coreId]);
    expect(regionStatus(cityId, coreId, owned)).toBe("core");
    const outside = getLoadedRegions().filter((region) => region.id !== coreId);
    expect(outside.length).toBeGreaterThan(100);
    expect(outside.every((region) => !owned.includes(region.id))).toBe(true);
    // 다른 시작 도시도 게임 세계의 한 지역이지만 매입 대상이 아니므로 인구 0이다.
    expect(outside.every((region) => getCoreRegionId(region.id) !== null || region.population > 0)).toBe(true);
  });

  it("uses real population-based prices with the shared factor", () => {
    const goyang = getRegionSummary(regionNamed("고양시"))!;
    const gimhae = getRegionSummary(regionNamed("김해시"))!;
    expect(goyang.population).toBeGreaterThan(1_000_000);
    expect(gimhae.population).toBeGreaterThan(300_000);
    for (const region of getLoadedRegions()) {
      if (region.population === 0) continue;
      expect(regionPrice(region)).toBe(Math.max(REGION_PRICE_ROUNDING, Math.round((region.population * REGION_PRICE_PER_PERSON) / REGION_PRICE_ROUNDING) * REGION_PRICE_ROUNDING));
    }
    expect(regionPrice(goyang)).toBeGreaterThan(regionPrice(gimhae));
  });

  it("offers neighbours of the core city but rejects non-adjacent and unaffordable purchases", () => {
    const cityId = "seoul";
    const coreId = getCoreRegionId(cityId)!;
    const core = initialOwnedRegionIds(cityId);
    const goyangId = regionNamed("고양시");
    expect(areRegionsAdjacent(coreId, goyangId)).toBe(true);
    const quote = getRegionPurchaseQuote({ cityId, regionId: goyangId, ownedRegionIds: core, cash: 1_000_000, mode: "career" })!;
    expect(quote.allowed).toBe(true);
    expect(quote.price).toBe(regionPrice(getRegionSummary(goyangId)!));

    const poor = getRegionPurchaseQuote({ cityId, regionId: goyangId, ownedRegionIds: core, cash: 0, mode: "career" })!;
    expect(poor.allowed).toBe(false);
    expect(poor.reasonCode).toBe("insufficient-cash");
    expect(poor.shortfall).toBe(quote.price);

    const lockedId = Object.keys(REGION_SUMMARIES).find((regionId) =>
      regionStatus(cityId, regionId, core) === "locked"
      && regionNeighborIds(regionId).some((neighbor) => regionStatus(cityId, neighbor, core) === "purchasable"),
    )!;
    expect(lockedId).toBeDefined();
    const lockedQuote = getRegionPurchaseQuote({ cityId, regionId: lockedId, ownedRegionIds: core, cash: 1_000_000, mode: "career" })!;
    expect(lockedQuote.allowed).toBe(false);
    expect(lockedQuote.reasonCode).toBe("not-adjacent");

    const bridgeId = regionNeighborIds(lockedId).find((neighbor) => regionStatus(cityId, neighbor, core) === "purchasable")!;
    const afterBridge = normalizeOwnedRegionIds(cityId, [...core, bridgeId]);
    expect(getRegionPurchaseQuote({ cityId, regionId: lockedId, ownedRegionIds: afterBridge, cash: 1_000_000, mode: "career" })?.allowed).toBe(true);
  });

  it("normalizes ownership, always keeping the core city and dropping unknown ids", () => {
    const cityId = "busan";
    const coreId = getCoreRegionId(cityId)!;
    const bucheonId = regionNamed("김해시");
    const owned = normalizeOwnedRegionIds(cityId, ["unknown", coreId, bucheonId, bucheonId]);
    expect(owned).toEqual([coreId, bucheonId]);
  });

  it("grants regions containing legacy stations and tracks during migration", () => {
    const goyangId = regionNamed("고양시");
    const goyang = getRegionSummary(goyangId)!;
    const gimhaeId = regionNamed("김해시");
    const gimhae = getRegionSummary(gimhaeId)!;

    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-region", slotName: "구 세이브", cityId: "seoul", createdAt: 1, updatedAt: 2 },
      stations: [{ id: "station-a", position: goyang.center, connectedRouteIds: [] }],
      routes: [{ id: "route-a", coordinates: [goyang.center, goyang.center] }],
      depots: [],
    });
    expect(migrated.schemaVersion).toBe(7);
    expect(migrated.meta.ownedRegionIds).toContain(getCoreRegionId("seoul"));
    expect(migrated.meta.ownedRegionIds).toContain(goyangId);

    const busanMigrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-busan", slotName: "부산 구 세이브", cityId: "busan", createdAt: 1, updatedAt: 2 },
      stations: [],
      routes: [{ id: "route-b", coordinates: [gimhae.center, gimhae.center] }],
      depots: [],
    });
    expect(busanMigrated.meta.ownedRegionIds).toContain(getCoreRegionId("busan"));
    expect(busanMigrated.meta.ownedRegionIds).toContain(gimhaeId);
  });

  it("keeps the legacy usage grant idempotent and always includes the core", () => {
    const naju = getRegionSummary(regionNamed("나주시"))!;
    const once = grantLegacyOwnedRegions("gwangju", { stations: [{ position: naju.center }], routes: [], depots: [] });
    const twice = grantLegacyOwnedRegions("gwangju", { stations: [{ position: naju.center }], routes: [], depots: [] });
    expect(once).toEqual(twice);
    expect(once).toContain(getCoreRegionId("gwangju"));
    expect(once).toContain(naju.id);
  });

  it("grants branch geometry from route segments during migration", () => {
    const bucheon = getRegionSummary(regionNamed("부천시"))!;
    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-branch", slotName: "지선 세이브", cityId: "seoul", createdAt: 1, updatedAt: 2 },
      stations: [],
      routes: [{
        id: "route-main",
        coordinates: [[37.5665, 126.978], [37.57, 126.99]],
        segments: [{ id: "branch-segment", coordinates: [[37.5665, 126.978], bucheon.center] }],
      }],
      depots: [],
      plans: [],
    });
    expect(migrated.meta.ownedRegionIds).toContain(bucheon.id);
  });

  it("grants pending extension and pending plan-addition track from old construction projects", () => {
    const bucheon = getRegionSummary(regionNamed("부천시"))!;
    const gwangmyeong = getRegionSummary(regionNamed("광명시"))!;
    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-projects", slotName: "공사 세이브", cityId: "seoul", createdAt: 1, updatedAt: 2 },
      stations: [],
      routes: [],
      depots: [],
      constructionProjects: [
        {
          id: "project-extension",
          coordinates: [],
          pendingExtension: { targetLineId: "route-a", atStart: false, coordinates: [[37.5665, 126.978], bucheon.center] },
        },
        {
          id: "project-addition",
          coordinates: [],
          pendingPlanAddition: {
            route: {
              id: "addition-route",
              coordinates: [[37.5665, 126.978], gwangmyeong.center],
              segments: [{ id: "addition-segment", coordinates: [[37.5665, 126.978], gwangmyeong.center] }],
            },
            segmentIds: ["addition-segment"],
          },
        },
      ],
      plans: [],
    });
    expect(migrated.meta.ownedRegionIds).toContain(bucheon.id);
    expect(migrated.meta.ownedRegionIds).toContain(gwangmyeong.id);
  });

  it("does not grant regions for plans that have not been built", () => {
    const bucheon = getRegionSummary(regionNamed("부천시"))!;
    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-plan", slotName: "계획 세이브", cityId: "seoul", createdAt: 1, updatedAt: 2 },
      stations: [],
      routes: [],
      depots: [],
      plans: [{
        id: "plan-a",
        name: "미착공 계획",
        routes: [{
          id: "planned-route",
          coordinates: [[37.5665, 126.978], bucheon.center],
          segments: [{ id: "planned-segment", coordinates: [[37.5665, 126.978], bucheon.center] }],
        }],
        stations: [],
        depots: [],
        transfers: [],
      }],
    });
    expect(migrated.meta.ownedRegionIds).toEqual([getCoreRegionId("seoul")]);
  });

  it("blocks plan conversion when a selected branch leaves the owned regions", () => {
    const coreId = getCoreRegionId("seoul")!;
    const bucheon = getRegionSummary(regionNamed("부천시"))!;
    const plan = {
      id: "plan-branch",
      routes: [{
        id: "branch-route",
        coordinates: [[37.5665, 126.978], bucheon.center],
        segments: [{ id: "branch-segment", coordinates: [[37.5665, 126.978], bucheon.center] }],
      }],
      stations: [],
      depots: [],
      transfers: [],
      connections: [],
    } as unknown as ConstructionPlan;
    const violation = planConversionRegionViolation("seoul", plan, [{ kind: "segment", assetId: "branch-segment", routeId: "branch-route" }], [coreId]);
    expect(violation.regionIds).toContain(bucheon.id);
    const message = describeRegionAccessViolation("seoul", [coreId], violation);
    expect(message).toContain("부천시");

    const insidePlan = {
      ...plan,
      routes: [{
        id: "inside-route",
        coordinates: [[37.5665, 126.978], [37.57, 126.99]],
        segments: [{ id: "inside-segment", coordinates: [[37.5665, 126.978], [37.57, 126.99]] }],
      }],
    } as unknown as ConstructionPlan;
    expect(planConversionRegionViolation("seoul", insidePlan, [{ kind: "segment", assetId: "inside-segment", routeId: "inside-route" }], [coreId]).regionIds).toEqual([]);
  });

  it("resolves every sample point across South Korea, including 제주·울릉·백령도", () => {
    const samples: Array<[string, string, number, number]> = [
      ["seoul", "안성시", 37.008, 127.2797],
      ["seoul", "춘천시", 37.816, 127.633],
      ["daejeon", "보령시", 36.383, 126.633],
      ["daejeon", "김천시", 36.139, 128.113],
      ["daejeon", "문경시", 36.586, 128.186],
      ["gwangju", "영광군", 35.277, 126.512],
      ["gwangju", "고흥군", 34.611, 127.285],
      ["gwangju", "부안군", 35.731, 126.733],
      ["busan", "통영시", 34.854, 128.433],
      ["busan", "고성군", 34.973, 128.322],
      ["busan", "포항시", 36.019, 129.343],
      ["seoul", "속초시", 38.204, 128.591],
      ["daejeon", "목포시", 34.8118, 126.3922],
      ["gwangju", "제주시", 33.4996, 126.5312],
      ["gwangju", "서귀포시", 33.2541, 126.5601],
      ["busan", "울릉군", 37.4844, 130.9057],
      ["seoul", "인천광역시", 37.9674, 124.7399],
      ["daejeon", "울진군", 36.9931, 129.4004],
    ];
    for (const [cityId, expected, latitude, longitude] of samples) {
      expect(findRegionAt(cityId, latitude, longitude, 300)?.name, `${cityId} ${expected}`).toBe(expected);
    }
  });

  it("reaches every South Korean city and county from every start city through adjacency", () => {
    for (const cityId of CITY_IDS) {
      const coreId = getCoreRegionId(cityId)!;
      const seen = new Set([coreId]);
      const queue = [coreId];
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const neighbor of regionNeighborIds(current)) {
          if (seen.has(neighbor)) continue;
          seen.add(neighbor);
          queue.push(neighbor);
        }
      }
      const unreachable = Object.keys(REGION_SUMMARIES).filter((regionId) => !seen.has(regionId));
      expect(unreachable, `${cityId}에서 닿지 않는 지역`).toEqual([]);
    }
  });

  it("can be bought one adjacency step at a time all the way to the far south and the islands", () => {
    // 서울에서 시작해 실제로 한 걸음씩 사들이면 제주·울릉까지 닿는지 확인한다.
    const cityId = "seoul";
    const owned = new Set(initialOwnedRegionIds(cityId));
    for (let guard = 0; guard < 400; guard += 1) {
      const next = purchasableRegionIds(cityId, [...owned])[0];
      if (!next) break;
      expect(getRegionPurchaseQuote({ cityId, regionId: next, ownedRegionIds: [...owned], cash: 1_000_000, mode: "career" })?.allowed).toBe(true);
      owned.add(next);
    }
    expect(owned.size).toBe(Object.keys(REGION_SUMMARIES).length);
    expect(owned.has(regionNamed("제주시"))).toBe(true);
    expect(owned.has(regionNamed("울릉군"))).toBe(true);
  });

  it("connects the islands that share no land border through documented sea links", () => {
    const jeju = regionNamed("제주시");
    const seogwipo = regionNamed("서귀포시");
    const ulleung = regionNamed("울릉군");
    expect(regionNeighborIds(jeju).length).toBeGreaterThan(1);
    expect(regionNeighborIds(seogwipo)).toEqual([jeju]);
    expect(regionNeighborIds(ulleung)).toContain(regionNamed("삼척시"));
    expect(regionStatus("gwangju", jeju, [getCoreRegionId("gwangju")!])).toBe("locked");
    expect(purchasableRegionIds("gwangju", [getCoreRegionId("gwangju")!])).not.toContain(jeju);
  });

  it("keeps existing save region ids valid after the national dataset switch", async () => {
    const legacyIds = [
      "adm-1211000000", "adm-1274000000", "adm-2700000000", "adm-2800000000", "adm-3100000000",
      "adm-3611000000", "adm-4111000000", "adm-4128000000", "adm-4146000000", "adm-4311000000",
      "adm-4413000000", "adm-4713000000", "adm-4812000000", "adm-4825000000", "adm-5111000000",
      "adm-5211000000", "seoul", "busan", "daejeon", "gwangju",
    ];
    for (const regionId of legacyIds) {
      expect(REGION_SUMMARIES[regionId], regionId).toBeDefined();
    }
    await ensureRegionGeometry(legacyIds);
    for (const regionId of legacyIds) {
      expect(getLoadedRegions().some((region) => region.id === regionId), regionId).toBe(true);
    }
    expect(normalizeOwnedRegionIds("seoul", ["adm-4128000000", "adm-9999999999"])).toEqual(["seoul", "adm-4128000000"]);
  });

  it("migrates a Gwangju route in 영광군 and keeps it editable", () => {
    const yeonggwang = getRegionSummary(regionNamed("영광군"))!;
    const route = [yeonggwang.center, yeonggwang.center];
    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-yeonggwang", slotName: "영광 세이브", cityId: "gwangju", createdAt: 1, updatedAt: 2 },
      stations: [{ id: "station-yeonggwang", position: yeonggwang.center, connectedRouteIds: ["route-yeonggwang"] }],
      routes: [{ id: "route-yeonggwang", coordinates: route }],
      depots: [],
      plans: [],
    });
    expect(migrated.meta.ownedRegionIds).toContain(getCoreRegionId("gwangju"));
    expect(migrated.meta.ownedRegionIds).toContain(yeonggwang.id);
    expect(regionAccessViolation("gwangju", migrated.meta.ownedRegionIds, { polylines: [route] })).toEqual({ regionIds: [], outside: false });
  });

  it("sells each metro city whole instead of selling its districts separately", () => {
    const daegu = getRegionSummary(regionNamed("대구광역시"))!;
    const incheon = getRegionSummary(regionNamed("인천광역시"))!;
    expect(daegu.population).toBeGreaterThan(2_000_000);
    expect(incheon.population).toBeGreaterThan(2_500_000);
    const names = new Set(Object.values(REGION_SUMMARIES).map((region) => region.name));
    for (const district of ["달성군", "군위군", "강화군", "중구", "수성구", "해운대구", "유성구"]) {
      expect(names.has(district), district).toBe(false);
    }
  });

  it("resolves simplified core/neighbour overlaps to the core city and keeps real border stations in Seoul", () => {
    const stations: Array<[string, number, number]> = [
      ["온수", 37.4853, 126.8238],
      ["복정", 37.4703, 127.1265],
      ["개화", 37.5784, 126.7986],
      ["도봉산", 37.6893, 127.0462],
    ];
    for (const [, latitude, longitude] of stations) {
      expect(findRegionAt("seoul", latitude, longitude)?.id).toBe("seoul");
    }
    for (const cityId of CITY_IDS) {
      const coreId = getCoreRegionId(cityId)!;
      const core = getLoadedRegions().find((region) => region.id === coreId)!;
      const overlap = findOverlapPoint(core, getLoadedRegions().filter((region) => region.id !== coreId));
      expect(overlap, `${cityId} overlap`).not.toBeNull();
      expect(findRegionAt(cityId, overlap![0], overlap![1], 0, [coreId])?.id).toBe(coreId);
      expect(findRegionAt(cityId, overlap![0], overlap![1])?.id).toBe(coreId);
    }
  });
});

describe("previous national dataset compatibility", () => {
  it("bundles the 113 regions of the 65km-era data with their own polygons (광주 광산구 포함)", () => {
    // 65km 시절 데이터의 지역 113개(core 포함). 옛 세이브의 보유 판정은 이 경계로만 한다.
    const legacyIds = Object.keys(LEGACY_REGION_GEOMETRY);
    expect(legacyIds).toHaveLength(113);
    for (const legacyId of legacyIds) {
      expect(REGION_SUMMARIES[legacyId], legacyId).toBeDefined();
      expect(getLoadedRegion(legacyId)?.rings.length, legacyId).toBeGreaterThan(0);
    }
  });

  it("resolves the four core cities' seats and 광주 서쪽(광주송정역·첨단·하남산단)", () => {
    const samples: Array<[string, [number, number]]> = [
      ["gwangju", [35.1376, 126.7909]],
      ["gwangju", [35.2137, 126.8413]],
      ["gwangju", [35.1883, 126.7963]],
      ["gwangju", [35.1595, 126.8526]],
      ["seoul", [37.5663, 126.9779]],
      ["busan", [35.1796, 129.0756]],
      ["daejeon", [36.3504, 127.3845]],
    ];
    for (const [cityId, position] of samples) {
      expect(findRegionAt(cityId, position[0], position[1], 300, [])?.id, cityId + " " + position.join(",")).toBe(cityId);
    }
  });

  it("regionMinZoom grows only as owned land grows and never goes below the national floor", () => {
    expect(regionMinZoom(10, 10)).toBe(10);
    expect(regionMinZoom(10, 7)).toBe(7);
    expect(regionMinZoom(10, 3)).toBe(NATIONAL_MIN_ZOOM);
    expect(NATIONAL_MIN_ZOOM).toBe(5);
  });

  it("never loads more than the start city's provinces when zoomed out to the whole country", () => {
    const owned = ["seoul"];
    const purchasable = purchasableRegionIds("seoul", owned);
    const country = { south: 33, west: 124.2, north: 38.7, east: 132.2 };
    const atNational = regionsNeededForViewport({ ownedRegionIds: owned, purchasableRegionIds: purchasable, zoom: NATIONAL_MIN_ZOOM, viewport: country });
    const provinces = new Set(atNational.map((regionId) => REGION_SUMMARIES[regionId].province));
    expect([...provinces].sort()).toEqual(["gyeonggi", "incheon", "seoul"]);
  });

  it("loads geometry only for owned and purchasable regions unless zoomed in", () => {
    const owned = ["seoul"];
    const purchasable = ["adm-4128000000"];
    const viewport = { south: 33, west: 124.5, north: 38.6, east: 131.9 };
    const zoomedOut = regionsNeededForViewport({ ownedRegionIds: owned, purchasableRegionIds: purchasable, zoom: NATIONAL_MIN_ZOOM, viewport });
    expect(zoomedOut.sort()).toEqual(["adm-4128000000", "seoul"]);
    const zoomedIn = regionsNeededForViewport({ ownedRegionIds: owned, purchasableRegionIds: purchasable, zoom: REGION_DETAIL_MIN_ZOOM, viewport });
    expect(zoomedIn.length).toBeGreaterThan(zoomedOut.length);
  });
});

describe("legacy migration grants exactly what was built", () => {
  function migrate(cityId: string, stations: Array<[number, number]>, routes: Array<Array<[number, number]>> = []) {
    return migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "probe", slotName: "probe", cityId, createdAt: 1, updatedAt: 2 },
      stations: stations.map((position, index) => ({ id: "station-" + index, position, connectedRouteIds: [] })),
      routes: routes.map((coordinates, index) => ({ id: "route-" + index, coordinates })),
      depots: [],
      plans: [],
    });
  }

  it("grants for a station exactly the region the full dataset resolves, at every point inside a 65km circle", () => {
    const starts: Array<[string, [number, number]]> = [
      ["seoul", [37.5665, 126.978]],
      ["busan", [35.1796, 129.0756]],
      ["daejeon", [36.3504, 127.3845]],
      ["gwangju", [35.1595, 126.8526]],
    ];
    let checked = 0;
    for (const [cityId, center] of starts) {
      const coreId = getCoreRegionId(cityId)!;
      for (let latitude = center[0] - 0.7; latitude <= center[0] + 0.7; latitude += 0.02) {
        for (let longitude = center[1] - 0.9; longitude <= center[1] + 0.9; longitude += 0.02) {
          if (distanceKmBetween(center, [latitude, longitude]) > 65) continue;
          const fullRegion = findRegionAt(cityId, latitude, longitude, 300, [coreId]);
          const granted = grantLegacyOwnedRegions(cityId, { stations: [{ position: [latitude, longitude] }] });
          expect(granted.filter((regionId) => regionId !== coreId), `${cityId} ${latitude.toFixed(3)},${longitude.toFixed(3)}`)
            .toEqual(fullRegion && fullRegion.id !== coreId ? [fullRegion.id] : []);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("never grants bbox-only neighbours along a legacy line", () => {
    const cityHall: [number, number] = [37.5663, 126.9779];
    const suwon = regionNamed("수원시");
    const incheon = regionNamed("인천광역시");
    const toSuwon = migrate("seoul", [cityHall], [[cityHall, [37.2636, 127.0286]]]).meta.ownedRegionIds as string[];
    const toIncheon = migrate("seoul", [cityHall], [[cityHall, [37.4563, 126.7052]]]).meta.ownedRegionIds as string[];
    // 시청→수원은 수원시를 지나고, 성남·용인·화성·부천은 지나지 않는다.
    expect(toSuwon).toContain(suwon);
    expect(toSuwon).not.toContain(regionNamed("성남시"));
    expect(toSuwon).not.toContain(regionNamed("용인시"));
    expect(toSuwon).not.toContain(regionNamed("화성시"));
    expect(toIncheon).toContain(incheon);
    expect(toIncheon).not.toContain(regionNamed("광명시"));
    expect(toIncheon).not.toContain(regionNamed("과천시"));
    expect(toIncheon).not.toContain(regionNamed("시흥시"));
  });

  it("does not grant neighbouring cities for a loop inside Seoul or a Busan→Gimhae line", () => {
    const cityHall: [number, number] = [37.5663, 126.9779];
    const loop = migrate("seoul", [cityHall, [37.5704, 126.9922], [37.5615, 127.0377], [37.5299, 126.9648], cityHall]);
    expect(loop.meta.ownedRegionIds).toEqual(["seoul"]);
    const gimhae = migrate("busan", [[35.1796, 129.0756]], [[[35.1796, 129.0756], [35.2286, 128.8894]]]);
    expect(gimhae.meta.ownedRegionIds).toContain(regionNamed("김해시"));
    expect(gimhae.meta.ownedRegionIds).not.toContain(regionNamed("울산광역시"));
  });
});

function distanceKmBetween(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function findOverlapPoint(core: BundledRegion, others: readonly BundledRegion[]): [number, number] | null {
  const step = 0.004;
  const latitudes = core.rings.flatMap((ring) => ring.filter((_, index) => index % 2 === 0));
  const longitudes = core.rings.flatMap((ring) => ring.filter((_, index) => index % 2 === 1));
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  for (let latitude = south; latitude <= north; latitude += step) {
    for (let longitude = west; longitude <= east; longitude += step) {
      if (!regionContains(core, latitude, longitude)) continue;
      if (others.some((region) => regionContains(region, latitude, longitude))) return [latitude, longitude];
    }
  }
  return null;
}
