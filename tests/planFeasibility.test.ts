import { describe, expect, it } from "vitest";
import { payableConstructionCost } from "../src/domain/constructionSubsidy";
import type { ConstructionPlan, PlannedRoute } from "../src/domain/constructionTypes";
import type { DemandZone } from "../src/demandModel";
import {
  annuityFactor,
  buildSubsidyRate,
  evaluateBenefitCost,
  evaluatePlanReview,
  normalizePlanAnnouncement,
  normalizePlanReview,
  planAnnualOperatingCost,
  planAssetKey,
  plannedStationRiders,
  reconcilePlanProcedure,
  requiresPreliminaryReview,
} from "../src/domain/planFeasibility";

function planWithSegments(segmentCount = 1, cost = 6000): ConstructionPlan {
  const segments = Array.from({ length: segmentCount }, (_, index) => ({
    id: `seg-${index + 1}`, fromNodeId: `n${index}`, toNodeId: `n${index + 1}`,
    coordinates: [[35, 127], [35.01, 127]] as Array<[number, number]>, lengthKm: 5, constructionCost: cost / segmentCount,
    constructionMode: "bridge" as const, enabled: true, terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
  }));
  const route: PlannedRoute = {
    id: "route-1", name: "1호선", color: "#123456", coordinates: [[35, 127], [35.01, 127]], segments,
    completedSegmentIds: [], expectedCost: cost, constructionDays: 100, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0,
  };
  return {
    id: "plan-1", name: "계획", cityId: "busan", routes: [route],
    stations: [{ id: "st-1", name: "역", position: [35, 127], plannedRouteIds: [route.id], actualRouteIds: [], expectedDemand: 0, completed: false }],
    depots: [], transfers: [], expectedTotalCost: cost, remainingCost: cost, expectedConstructionDays: 100, expectedDemand: 0,
    expectedRevenue: 0, terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "", status: "draft",
  };
}

describe("예비타당성 B/C", () => {
  it("연 수익의 30년 현가는 할인율 4.5% 정액 현가계수를 쓴다", () => {
    // 1 − 1.045^−30 = 0.7327…, ÷ 0.045 = 16.2889
    expect(annuityFactor(0.045, 30)).toBeCloseTo(16.2889, 3);
  });

  it("편익이 건설비보다 크면 통과하고 B/C 비율을 돌려준다", () => {
    const result = evaluateBenefitCost({ annualRevenue: 500, annualOperatingCost: 0, cost: 6000 });
    expect(result.passed).toBe(true);
    expect(result.bcRatio).toBeCloseTo((500 * 16.2889) / 6000, 3);
  });

  it("편익이 건설비보다 작으면 미통과다", () => {
    const result = evaluateBenefitCost({ annualRevenue: 300, annualOperatingCost: 0, cost: 6000 });
    expect(result.passed).toBe(false);
    expect(result.bcRatio).toBeLessThan(1);
  });

  it("비용이 0 이하이면 B/C는 0이고 미통과다", () => {
    expect(evaluateBenefitCost({ annualRevenue: 500, annualOperatingCost: 0, cost: 0 })).toMatchObject({ bcRatio: 0, passed: false });
  });

  it("편익은 연 수익에서 연 운영비를 뺀 순수익으로 잡는다", () => {
    const result = evaluateBenefitCost({ annualRevenue: 500, annualOperatingCost: 200, cost: 6000 });
    expect(result.bcRatio).toBeCloseTo((300 * 16.2889) / 6000, 3);
  });

  it("수입이 운영비에 못 미치면 건설비가 아무리 작아도 미통과다", () => {
    expect(evaluateBenefitCost({ annualRevenue: 20, annualOperatingCost: 25.55, cost: 1 })).toMatchObject({ benefit: 0, bcRatio: 0, passed: false });
  });

  it("계획 연 운영비는 구간·역 유지비에 노선별 편성(최소 1편성) 유지비를 더해 365일을 곱한다", () => {
    const plan = planWithSegments(1, 6000);
    plan.routes[0].trainType = "heavy";
    // 구간 5km × 0.012 + 역 1곳 × 0.01 + 중전철 7량 1편성 × 0.008 = 0.126억/일, × 365일 = 45.99억
    expect(planAnnualOperatingCost(plan, new Map())).toBeCloseTo(45.99, 6);
  });

  it("승객이 늘어 편성이 더 필요하면 열차 유지비가 편성 수만큼 늘어난다", () => {
    const plan = planWithSegments(1, 6000);
    plan.routes[0].trainType = "heavy";
    // 10만명/일 → 첨두 방향 6,090명/시. 왕복 18.7분, 7량 편성 1개의 시간당 수송력으로 모자라 2편성.
    // 추가 1편성 0.056억/일 × 365일 = 20.44억
    const extra = planAnnualOperatingCost(plan, new Map([["st-1", 100_000]])) - planAnnualOperatingCost(plan, new Map());
    expect(extra).toBeCloseTo(20.44, 6);
  });

  it("총사업비 500억 이상만 예타 대상이다", () => {
    expect(requiresPreliminaryReview(499)).toBe(false);
    expect(requiresPreliminaryReview(500)).toBe(true);
  });
});

describe("건설 국고 보조", () => {
  it("직접 건설과 미통과 계획은 난이도 보조율만 받는다", () => {
    expect(buildSubsidyRate(0.4, false)).toBe(0.4);
    expect(payableConstructionCost(6000, buildSubsidyRate(0.4, false))).toBe(3600);
  });

  it("예타를 통과한 계획만 난이도 보조율에 20%p 보너스를 더 받는다", () => {
    expect(buildSubsidyRate(0.25, true)).toBeCloseTo(0.45, 9);
    expect(buildSubsidyRate(0.5, true)).toBeCloseTo(0.7, 9);
    expect(payableConstructionCost(6000, buildSubsidyRate(0.4, true))).toBe(2400);
  });

  it("샌드박스(난이도 보조율 0)는 예타를 통과해도 보조가 없다", () => {
    expect(buildSubsidyRate(0, true)).toBe(0);
    expect(payableConstructionCost(6000, buildSubsidyRate(0, true))).toBe(6000);
  });
});

describe("검토·고시 구성 묶임", () => {
  it("노선 구간 구성이 바뀌면 검토와 고시를 버린다", () => {
    const base = planWithSegments(1);
    const reviewed = {
      ...base,
      review: { day: 3, assetKey: planAssetKey(base), annualRevenue: 500, annualOperatingCost: 0, benefit: 8144, cost: 6000, bcRatio: 1.36, passed: true },
      announcement: { day: 5, landIndex: 1.02, assetKey: planAssetKey(base) },
    };
    expect(reconcilePlanProcedure(reviewed)).toMatchObject({ review: reviewed.review, announcement: reviewed.announcement });

    const changed = { ...reviewed, routes: [{ ...base.routes[0], segments: [{ ...base.routes[0].segments[0], id: "seg-new" }] }] };
    const reconciled = reconcilePlanProcedure(changed);
    expect(reconciled.review).toBeUndefined();
    expect(reconciled.announcement).toBeUndefined();
  });

  it("역을 옮기면 검토와 고시가 무효가 된다", () => {
    const base = planWithSegments(1);
    const reviewed = {
      ...base,
      review: { day: 3, assetKey: planAssetKey(base), annualRevenue: 500, annualOperatingCost: 0, benefit: 8144, cost: 6000, bcRatio: 1.36, passed: true },
      announcement: { day: 5, landIndex: 1.02, assetKey: planAssetKey(base) },
    };
    const moved = { ...reviewed, stations: reviewed.stations.map((station) => ({ ...station, position: [35.005, 127] as [number, number] })) };
    const reconciled = reconcilePlanProcedure(moved);
    expect(reconciled.review).toBeUndefined();
    expect(reconciled.announcement).toBeUndefined();
  });

  it("예전 세이브의 잘못된 검토·고시 값은 버린다", () => {
    expect(normalizePlanReview({ day: 1, assetKey: "k", annualRevenue: -1, benefit: 1, cost: 1, bcRatio: 1, passed: true })).toBeUndefined();
    expect(normalizePlanReview({ day: 1, assetKey: "k", annualRevenue: 1, benefit: 1, cost: 1, bcRatio: 1 })).toBeUndefined();
    expect(normalizePlanAnnouncement({ day: 1, landIndex: Number.NaN, assetKey: "k" })).toBeUndefined();
    expect(normalizePlanAnnouncement({ day: 1, landIndex: 1.01, assetKey: "k" })).toEqual({ day: 1, landIndex: 1.01, assetKey: "k" });
  });
});

describe("예타 수익과 통과선", () => {
  it("계획역이 없으면 승객이 0이라 수익도 없고 예타에 떨어진다", () => {
    // 노선 길이 기준 예상 수익이 커도 계획역 승객이 없으면 수익은 0이다.
    const plan = { ...planWithSegments(1, 6000), stations: [], expectedRevenue: 6470 };
    expect(evaluatePlanReview(plan, new Map(), (riders) => riders * 0.5)).toMatchObject({ annualRevenue: 0, passed: false });
  });

  it("예타 수익은 계획역 승객으로 구하고 노선 길이 기준 예상 수익은 쓰지 않는다", () => {
    const plan = { ...planWithSegments(1, 6000), expectedRevenue: 6470 };
    expect(evaluatePlanReview(plan, new Map([["st-1", 1000]]), (riders) => riders * 0.5).annualRevenue).toBe(500);
  });

  it("연장·분기 노선은 추가로 필요한 편성만 세고, 승객이 없으면 편성 유지비를 붙이지 않는다", () => {
    const plan = planWithSegments(1, 6000);
    plan.routes[0].trainType = "heavy";
    plan.routes[0].operationKind = "extension";
    // 구간 5km × 0.012 + 역 1곳 × 0.01 = 0.07억/일, 추가 편성 0 → × 365일 = 25.55억
    expect(planAnnualOperatingCost(plan, new Map())).toBeCloseTo(25.55, 6);
  });

  it("B/C가 정확히 1.0이면 통과한다", () => {
    const result = evaluateBenefitCost({ annualRevenue: 100, annualOperatingCost: 0, cost: 100 * annuityFactor(0.045, 30) });
    expect(result.bcRatio).toBeCloseTo(1, 12);
    expect(result.passed).toBe(true);
  });
});

describe("계획역 승객", () => {
  const zone = (position: [number, number], potential: number): DemandZone => ({
    id: "zone", position, basePotentialDemand: potential, areaProfile: "residential", permanentPotentialDelta: 0, appliedPermanentEventIds: [],
  });
  const riders = (plan: ConstructionPlan, existingInputs: Array<{ id: string; position: [number, number]; operational: boolean }> = [], plannedPosition: [number, number] = [35, 127]) =>
    plannedStationRiders({
      plan,
      plannedInputs: [{ id: "st-1", position: plannedPosition, operational: true }],
      existingInputs,
      zones: [zone([35, 127], 10_000)],
      day: 0,
      period: "daytime",
    });

  it("가까운 수요 구역의 승객을 받고, 집수 반경 밖의 역은 받지 못한다", () => {
    const plan = planWithSegments(1);
    expect(riders(plan).get("st-1")).toBeGreaterThan(0);
    expect(riders(plan, [], [35.5, 127]).get("st-1")).toBe(0);
  });

  it("운영 역이 이미 받는 구역에 붙인 계획역은 승객이 늘지 않는다", () => {
    const plan = planWithSegments(1);
    expect(riders(plan, [{ id: "old", position: [35, 127], operational: true }]).get("st-1")).toBeLessThanOrEqual(1);
  });

  it("운영 역이 닿지 않는 구역의 계획역은 그 집수 승객을 모두 받는다", () => {
    const plan = planWithSegments(1);
    const alone = riders(plan).get("st-1")!;
    expect(alone).toBeGreaterThan(0);
    expect(riders(plan, [{ id: "far", position: [35.5, 127], operational: true }]).get("st-1")).toBe(alone);
  });

  it("계획역이 없으면 승객 집계도 비어 있다", () => {
    const plan = { ...planWithSegments(1), stations: [] };
    expect(plannedStationRiders({ plan, plannedInputs: [], existingInputs: [], zones: [zone([35, 127], 10_000)], day: 0, period: "daytime" }).size).toBe(0);
  });
});
