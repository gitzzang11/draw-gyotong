import { describe, expect, it } from "vitest";
import { migrateSaveStateRecord, CURRENT_SAVE_SCHEMA_VERSION } from "../src/storage/migrations";
import { deserializeState, serializeFiniteState } from "../src/storage/serialization";

const review = { day: 12, assetKey: "[]", annualRevenue: 500, annualOperatingCost: 120, benefit: 8144.4, cost: 6000, bcRatio: 1.357, passed: true };
const announcement = { day: 20, landIndex: 1.0402, assetKey: "[]" };

const savedPlan = {
  id: "plan-line-2", name: "2호선", cityId: "seoul", routes: [], depots: [], transfers: [],
  stations: [
    { id: "planned-open", name: "개통 역", position: [37.5, 127], plannedRouteIds: [], actualRouteIds: [], expectedDemand: 0, completed: true, actualStationId: "station-1", developmentIndex: 0.25 },
    { id: "planned-wait", name: "예정 역", position: [37.51, 127], plannedRouteIds: [], actualRouteIds: [], expectedDemand: 0, completed: false, developmentIndex: 0.5 },
  ],
  review,
  announcement,
};

describe("사업 절차 저장", () => {
  it("예타 결과·고시·역세권 선개발과 실제 역의 선개발 값이 저장·불러오기 뒤에도 남는다", () => {
    const saved = {
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      meta: { slotName: "사업 절차", createdAt: 10, updatedAt: 20 },
      routes: [], economy: { cash: 1000 },
      stations: [{ id: "station-1", name: "개통 역", position: [37.5, 127], demand: 0, connectedRouteIds: [], areaDevelopment: 0.25 }],
      plans: [savedPlan],
    };
    const restored = migrateSaveStateRecord<any>(deserializeState<any>(serializeFiniteState(saved)));
    expect(restored.schemaVersion).toBe(7);
    expect(restored.plans[0].review).toEqual(review);
    expect(restored.plans[0].announcement).toEqual(announcement);
    expect(restored.plans[0].stations.map((station: any) => station.developmentIndex)).toEqual([0.25, 0.5]);
    expect(restored.stations[0].areaDevelopment).toBe(0.25);
  });

  it("예전 세이브(사업 절차 필드 없음)는 검토·고시 없이 불러온다", () => {
    const { review: _review, announcement: _announcement, ...legacy } = savedPlan;
    const restored = migrateSaveStateRecord<any>({ schemaVersion: 7, meta: { slotName: "옛", createdAt: 1, updatedAt: 2 }, routes: [], stations: [], economy: { cash: 1 }, plans: [legacy] });
    expect(restored.plans[0].review).toBeUndefined();
    expect(restored.plans[0].announcement).toBeUndefined();
  });
});
