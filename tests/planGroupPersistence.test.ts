import { describe, expect, it } from "vitest";
import { migrateSaveStateRecord } from "../src/storage/migrations";
import { deserializeState, serializeFiniteState } from "../src/storage/serialization";

function saveWithPlans(extra: Record<string, unknown>) {
  return {
    schemaVersion: 3,
    meta: { slotName: "기획 묶음", createdAt: 10, updatedAt: 20 },
    routes: [],
    stations: [],
    economy: { cash: 1000 },
    ...extra,
  };
}

const groupedPlan = (id: string, name: string, groupId?: string) => ({
  id, name, cityId: "seoul", groupId, routes: [], stations: [], depots: [], transfers: [],
});

describe("큰 기획 저장", () => {
  it("예전 세이브에는 큰 기획이 없고 기획안은 묶이지 않은 채 남는다", () => {
    const migrated = migrateSaveStateRecord<any>(saveWithPlans({ plans: [groupedPlan("plan-a", "계획 1")] }));
    expect(migrated.planGroups).toEqual([]);
    expect(migrated.plans[0].groupId).toBeUndefined();
  });

  it("큰 기획과 소속 기획안이 저장·불러오기 뒤에도 그대로 이어진다", () => {
    const saved = saveWithPlans({
      planGroups: [{ id: "group-subway-2", name: "지하철 2기", cityId: "seoul" }],
      plans: [groupedPlan("plan-line-2", "2호선", "group-subway-2"), groupedPlan("plan-solo", "단독 기획")],
    });
    const restored = migrateSaveStateRecord<any>(deserializeState<any>(serializeFiniteState(saved)));
    expect(restored.planGroups).toEqual([{ id: "group-subway-2", name: "지하철 2기", cityId: "seoul" }]);
    expect(restored.plans.map((plan: any) => plan.groupId)).toEqual(["group-subway-2", undefined]);
  });

  it("id나 도시가 없는 큰 기획 항목은 버린다", () => {
    const migrated = migrateSaveStateRecord<any>(saveWithPlans({
      planGroups: [{ name: "id 없음", cityId: "seoul" }, { id: "group-no-city", name: "도시 없음" }, { id: "group-ok", name: "정상", cityId: "busan" }],
    }));
    expect(migrated.planGroups).toEqual([{ id: "group-ok", name: "정상", cityId: "busan" }]);
  });
});
