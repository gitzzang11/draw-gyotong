import { describe, expect, it } from "vitest";
import type { BundledRegion } from "../src/data/regions.ts";
import type { ConstructionPlan } from "../src/domain/constructionTypes.ts";
import { planConversionRegionViolation } from "../src/domain/planRegionAccess.ts";
import {
  REGION_PRICE_PER_PERSON,
  REGION_PRICE_ROUNDING,
  areRegionsAdjacent,
  describeRegionAccessViolation,
  findRegionAt,
  getBundledRegions,
  getCityRegionData,
  getRegionPurchaseQuote,
  grantLegacyOwnedRegions,
  initialOwnedRegionIds,
  normalizeOwnedRegionIds,
  regionAccessViolation,
  regionContains,
  regionPrice,
  regionStatus,
} from "../src/domain/regions.ts";
import { migrateSaveStateRecord } from "../src/storage/migrations.ts";

describe("administrative region purchase rules", () => {
  it.each(["seoul", "busan", "daejeon", "gwangju"] as const)("starts %s with only its core city owned", (cityId) => {
    const data = getCityRegionData(cityId)!;
    const owned = initialOwnedRegionIds(cityId);
    expect(owned).toEqual([data.coreId]);
    expect(regionStatus(cityId, data.coreId, owned)).toBe("core");
    const outside = getBundledRegions(cityId).filter((region) => region.id !== data.coreId);
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.every((region) => !owned.includes(region.id))).toBe(true);
    expect(outside.every((region) => region.population > 0)).toBe(true);
  });

  it("uses real population-based prices with the shared factor", () => {
    const data = getCityRegionData("seoul")!;
    const goyang = data.regions.find((region) => region.name === "고양시");
    const gimhae = getCityRegionData("busan")!.regions.find((region) => region.name === "김해시");
    expect(goyang?.population).toBeGreaterThan(1_000_000);
    expect(gimhae?.population).toBeGreaterThan(300_000);
    for (const region of data.regions.filter((item) => item.id !== data.coreId)) {
      expect(regionPrice(region)).toBe(Math.max(REGION_PRICE_ROUNDING, Math.round((region.population * REGION_PRICE_PER_PERSON) / REGION_PRICE_ROUNDING) * REGION_PRICE_ROUNDING));
    }
    expect(regionPrice(goyang!)).toBeGreaterThan(regionPrice(gimhae!));
  });

  it("offers neighbours of the core city but rejects non-adjacent and unaffordable purchases", () => {
    const cityId = "seoul";
    const data = getCityRegionData(cityId)!;
    const core = initialOwnedRegionIds(cityId);
    const goyang = data.regions.find((region) => region.name === "고양시")!;
    expect(areRegionsAdjacent(cityId, data.coreId, goyang.id)).toBe(true);
    const quote = getRegionPurchaseQuote({ cityId, regionId: goyang.id, ownedRegionIds: core, cash: 1_000_000, mode: "career" })!;
    expect(quote.allowed).toBe(true);
    expect(quote.price).toBe(regionPrice(goyang));

    const poor = getRegionPurchaseQuote({ cityId, regionId: goyang.id, ownedRegionIds: core, cash: 0, mode: "career" })!;
    expect(poor.allowed).toBe(false);
    expect(poor.reasonCode).toBe("insufficient-cash");
    expect(poor.shortfall).toBe(quote.price);

    const locked = data.regions.find((region) =>
      regionStatus(cityId, region.id, core) === "locked"
      && (data.adjacency[region.id] ?? []).some((neighbor) => regionStatus(cityId, neighbor, core) === "purchasable"),
    )!;
    expect(locked).toBeDefined();
    const lockedQuote = getRegionPurchaseQuote({ cityId, regionId: locked.id, ownedRegionIds: core, cash: 1_000_000, mode: "career" })!;
    expect(lockedQuote.allowed).toBe(false);
    expect(lockedQuote.reasonCode).toBe("not-adjacent");

    const bridgeId = data.adjacency[locked.id].find((neighbor) => regionStatus(cityId, neighbor, core) === "purchasable")!;
    const afterBridge = normalizeOwnedRegionIds(cityId, [...core, bridgeId]);
    expect(getRegionPurchaseQuote({ cityId, regionId: locked.id, ownedRegionIds: afterBridge, cash: 1_000_000, mode: "career" })?.allowed).toBe(true);
  });

  it("normalizes ownership, always keeping the core city and dropping unknown ids", () => {
    const cityId = "busan";
    const data = getCityRegionData(cityId)!;
    const owned = normalizeOwnedRegionIds(cityId, ["unknown", data.coreId, data.regions[1].id, data.regions[1].id]);
    expect(owned).toEqual([data.coreId, data.regions[1].id]);
  });

  it("grants regions containing legacy stations and tracks during migration", () => {
    const data = getCityRegionData("seoul")!;
    const goyang = data.regions.find((region) => region.name === "고양시")!;
    const busan = getCityRegionData("busan")!;
    const gimhae = busan.regions.find((region) => region.name === "김해시")!;

    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-region", slotName: "구 세이브", cityId: "seoul", createdAt: 1, updatedAt: 2 },
      stations: [{ id: "station-a", position: goyang.center, connectedRouteIds: [] }],
      routes: [{ id: "route-a", coordinates: [goyang.center, goyang.center] }],
      depots: [],
    });
    expect(migrated.schemaVersion).toBe(7);
    expect(migrated.meta.ownedRegionIds).toContain(data.coreId);
    expect(migrated.meta.ownedRegionIds).toContain(goyang.id);

    const busanMigrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-busan", slotName: "부산 구 세이브", cityId: "busan", createdAt: 1, updatedAt: 2 },
      stations: [],
      routes: [{ id: "route-b", coordinates: [gimhae.center, gimhae.center] }],
      depots: [],
    });
    expect(busanMigrated.meta.ownedRegionIds).toContain(busan.coreId);
    expect(busanMigrated.meta.ownedRegionIds).toContain(gimhae.id);
  });

  it("keeps the legacy usage grant idempotent and always includes the core", () => {
    const data = getCityRegionData("gwangju")!;
    const naju = data.regions.find((region) => region.name === "나주시")!;
    const once = grantLegacyOwnedRegions("gwangju", { stations: [{ position: naju.center }], routes: [], depots: [] });
    const twice = grantLegacyOwnedRegions("gwangju", { stations: [{ position: naju.center }], routes: [], depots: [] });
    expect(once).toEqual(twice);
    expect(once).toContain(data.coreId);
    expect(once).toContain(naju.id);
  });

  it("grants branch geometry from route segments during migration", () => {
    const data = getCityRegionData("seoul")!;
    const bucheon = data.regions.find((region) => region.name === "부천시")!;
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
    const seoul = getCityRegionData("seoul")!;
    const bucheon = seoul.regions.find((region) => region.name === "부천시")!;
    const gwangmyeong = seoul.regions.find((region) => region.name === "광명시")!;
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
    const data = getCityRegionData("seoul")!;
    const bucheon = data.regions.find((region) => region.name === "부천시")!;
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
    expect(migrated.meta.ownedRegionIds).toEqual([data.coreId]);
  });

  it("blocks plan conversion when a selected branch leaves the owned regions", () => {
    const data = getCityRegionData("seoul")!;
    const bucheon = data.regions.find((region) => region.name === "부천시")!;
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
    const violation = planConversionRegionViolation("seoul", plan, [{ kind: "segment", assetId: "branch-segment", routeId: "branch-route" }], [data.coreId]);
    expect(violation.regionIds).toContain(bucheon.id);
    const message = describeRegionAccessViolation("seoul", [data.coreId], violation);
    expect(message).toContain("부천시");

    const insidePlan = {
      ...plan,
      routes: [{
        id: "inside-route",
        coordinates: [[37.5665, 126.978], [37.57, 126.99]],
        segments: [{ id: "inside-segment", coordinates: [[37.5665, 126.978], [37.57, 126.99]] }],
      }],
    } as unknown as ConstructionPlan;
    expect(planConversionRegionViolation("seoul", insidePlan, [{ kind: "segment", assetId: "inside-segment", routeId: "inside-route" }], [data.coreId]).regionIds).toEqual([]);
  });

  it("covers land points across each 65km circle, including edge municipalities", () => {
    const samples: Array<[string, string, number, number]> = [
      ["seoul", "안성시", 37.008, 127.2797],
      ["seoul", "춘천시", 37.816, 127.633],
      ["seoul", "안성시", 37.1, 127.3],
      ["daejeon", "보령시", 36.383, 126.633],
      ["daejeon", "김천시", 36.139, 128.113],
      ["daejeon", "문경시", 36.586, 128.186],
      ["daejeon", "음성군", 36.940, 127.690],
      ["daejeon", "홍성군", 36.601, 126.660],
      ["daejeon", "서천군", 36.080, 126.691],
      ["gwangju", "영광군", 35.277, 126.512],
      ["gwangju", "고흥군", 34.611, 127.285],
      ["gwangju", "부안군", 35.731, 126.733],
      ["busan", "통영시", 34.854, 128.433],
      ["busan", "고성군", 34.973, 128.322],
    ];
    for (const [cityId, expected, latitude, longitude] of samples) {
      expect(findRegionAt(cityId, latitude, longitude, 300)?.name, `${cityId} ${expected}`).toBe(expected);
    }
  });

  it("migrates a Gwangju route in 영광군 and keeps it editable", () => {
    const data = getCityRegionData("gwangju")!;
    const yeonggwang = data.regions.find((region) => region.name === "영광군")!;
    const route = [yeonggwang.center, yeonggwang.center];
    const migrated = migrateSaveStateRecord<any>({
      schemaVersion: 6,
      meta: { slotId: "legacy-yeonggwang", slotName: "영광 세이브", cityId: "gwangju", createdAt: 1, updatedAt: 2 },
      stations: [{ id: "station-yeonggwang", position: yeonggwang.center, connectedRouteIds: ["route-yeonggwang"] }],
      routes: [{ id: "route-yeonggwang", coordinates: route }],
      depots: [],
      plans: [],
    });
    expect(migrated.meta.ownedRegionIds).toContain(data.coreId);
    expect(migrated.meta.ownedRegionIds).toContain(yeonggwang.id);
    expect(regionAccessViolation("gwangju", migrated.meta.ownedRegionIds, { polylines: [route] })).toEqual({ regionIds: [], outside: false });
  });

  it("sells Daegu as one whole city around Busan instead of selling 달성군 separately", () => {
    const busan = getCityRegionData("busan")!;
    const daegu = busan.regions.find((region) => region.name === "대구광역시");
    expect(daegu?.population).toBeGreaterThan(2_000_000);
    expect(busan.regions.some((region) => region.name === "달성군" || region.name === "군위군")).toBe(false);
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
    for (const cityId of ["seoul", "busan", "daejeon", "gwangju"] as const) {
      const data = getCityRegionData(cityId)!;
      const core = data.regions.find((region) => region.id === data.coreId)!;
      const overlap = findOverlapPoint(core, data.regions.filter((region) => region.id !== data.coreId));
      expect(overlap, `${cityId} overlap`).not.toBeNull();
      expect(findRegionAt(cityId, overlap![0], overlap![1], 0, [data.coreId])?.id).toBe(data.coreId);
      expect(findRegionAt(cityId, overlap![0], overlap![1])?.id).toBe(data.coreId);
    }
  });
});

function findOverlapPoint(core: BundledRegion, others: BundledRegion[]): [number, number] | null {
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
