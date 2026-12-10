import { describe, expect, it } from "vitest";
import type { ConstructionPlan, PlannedRoute } from "../src/domain/constructionTypes";
import { planAssetKey, reconcilePlanProcedure } from "../src/domain/planFeasibility";
import { advancePlanStationAreas, advanceStationAreaDevelopment, stationAreaCaptureBonusFor, stationAreaRampDays } from "../src/domain/stationAreaDevelopment";

function announcedPlan(): ConstructionPlan {
  const route: PlannedRoute = {
    id: "route-1", name: "2호선", color: "#123456", coordinates: [[35, 127], [35.01, 127]],
    segments: [{ id: "seg-1", fromNodeId: "a", toNodeId: "b", coordinates: [[35, 127], [35.01, 127]], lengthKm: 2, constructionCost: 2400, constructionMode: "bridge", enabled: true, terrainImpact: { riverCrossings: 0, mountainSegments: 0 } }],
    completedSegmentIds: [], expectedCost: 2400, constructionDays: 60, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0,
  };
  const plan = {
    id: "plan-1", name: "계획", cityId: "seoul", routes: [route],
    stations: [
      { id: "st-open", name: "먼저 역", position: [35, 127], plannedRouteIds: [route.id], actualRouteIds: [], expectedDemand: 0, completed: true, actualStationId: "station-1", developmentIndex: 0.4 },
      { id: "st-plan", name: "계획역", position: [35.01, 127], plannedRouteIds: [route.id], actualRouteIds: [], expectedDemand: 0, completed: false, developmentIndex: 0 },
    ],
    depots: [], transfers: [], expectedTotalCost: 2400, remainingCost: 2400, expectedConstructionDays: 60, expectedDemand: 0,
    expectedRevenue: 0, terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "", status: "draft",
  } as ConstructionPlan;
  return { ...plan, announcement: { day: 0, landIndex: 1, assetKey: planAssetKey(plan) } };
}

describe("역세권 선개발", () => {
  it("선개발은 게임 밸런스 2년(730일)에 걸쳐 선형으로 쌓이고 1에서 멈춘다", () => {
    expect(stationAreaRampDays).toBe(730);
    expect(advanceStationAreaDevelopment(0, 365)).toBeCloseTo(0.5, 9);
    expect(advanceStationAreaDevelopment(0.9, 5000)).toBe(1);
  });

  it("완성된 선개발은 개통 후 이용률 목표를 10%p 높인다(게임 밸런스)", () => {
    expect(stationAreaCaptureBonusFor(1)).toBeCloseTo(0.1, 9);
    expect(stationAreaCaptureBonusFor(undefined)).toBe(0);
  });

  it("고시된 계획의 아직 짓지 않은 역만 자란다. 이미 착공한 역의 값은 고정된다", () => {
    const plan = announcedPlan();
    const next = advancePlanStationAreas(plan, 1);
    expect(next.stations[1].developmentIndex).toBeCloseTo(1 / 730, 9);
    expect(next.stations[0].developmentIndex).toBe(0.4);
  });

  it("고시하지 않은 계획은 하루가 지나도 변하지 않는다", () => {
    const plan = { ...announcedPlan(), announcement: undefined };
    expect(advancePlanStationAreas(plan, 10)).toBe(plan);
  });

  it("고시를 철회하면 선개발이 0으로 돌아가고 계획에서 지워진다", () => {
    const plan = announcedPlan();
    const withdrawn = reconcilePlanProcedure({ ...plan, announcement: undefined });
    expect(withdrawn.announcement).toBeUndefined();
    expect(withdrawn.stations.map((station) => station.developmentIndex)).toEqual([0, 0]);
    expect(advancePlanStationAreas(withdrawn, 30).stations[1].developmentIndex).toBe(0);
  });

  it("노선을 바꿔 고시가 무효가 되면 선개발도 0으로 정리된다", () => {
    const plan = announcedPlan();
    const changed = { ...plan, stations: [...plan.stations, { id: "st-new", name: "새 역", position: [35.02, 127] as [number, number], plannedRouteIds: [], actualRouteIds: [], expectedDemand: 0, completed: false }] };
    const reconciled = reconcilePlanProcedure(changed);
    expect(reconciled.announcement).toBeUndefined();
    expect(reconciled.stations.every((station) => (station.developmentIndex ?? 0) === 0)).toBe(true);
  });

  it("선개발은 계획 기록 안에만 있어 계획을 지우면 함께 사라진다(숨은 상태 없음)", () => {
    const plan = announcedPlan();
    advancePlanStationAreas(plan, 100);
    expect(plan.stations[1].developmentIndex).toBe(0);
  });
});
