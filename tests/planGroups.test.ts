import { describe, expect, it } from "vitest";
import type { ConstructionPlan, PlannedRoute } from "../src/domain/constructionTypes";
import type { RouteSegment } from "../src/domain/networkTypes";
import { splitPlanIntoGroup, summarizePlanGroup, ungroupPlans } from "../src/domain/planGroups";

function segment(id: string, lengthKm: number): RouteSegment {
  return { id, fromNodeId: `${id}-a`, toNodeId: `${id}-b`, lengthKm, constructionCost: 10, coordinates: [[0, 0], [0, 1]] } as unknown as RouteSegment;
}

function route(id: string, overrides: Partial<PlannedRoute> = {}): PlannedRoute {
  return {
    id, name: id, color: "#123456", coordinates: [[37.5, 127], [37.51, 127.01]], segments: [], completedSegmentIds: [],
    expectedCost: 0, constructionDays: 1, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0, ...overrides,
  };
}

function plan(overrides: Partial<ConstructionPlan> = {}): ConstructionPlan {
  return {
    id: "plan-1", name: "계획 1", cityId: "gwangju", routes: [], stations: [], depots: [], transfers: [],
    expectedTotalCost: 0, remainingCost: 0, expectedConstructionDays: 0, expectedDemand: 0, expectedRevenue: 0,
    terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "", status: "draft", ...overrides,
  };
}

const lineKeyOf = (item: PlannedRoute) => item.operationKind === "extension" && item.rootLineId ? `planned:${item.rootLineId}` : `planned:${item.id}`;
let counter = 0;
const createId = (prefix: string) => `${prefix}-new-${++counter}`;

describe("큰 기획 합계", () => {
  it("작은 기획안들의 노선 수·길이(남은 길이 포함)·역 수·예상 비용을 더한다", () => {
    const line2 = plan({
      id: "plan-2",
      routes: [
        route("a", { segments: [segment("x", 2.5), segment("y", 1.5)], completedSegmentIds: ["x"] }),
        route("a-ext", { operationKind: "extension", rootLineId: "a", segments: [segment("z", 3)] }),
      ],
      stations: [{ id: "s1", name: "가", position: [0, 0], plannedRouteIds: ["a"], actualRouteIds: [], expectedDemand: 1, completed: false }],
      expectedTotalCost: 100,
    });
    const line3 = plan({
      id: "plan-3",
      routes: [route("b", { segments: [segment("w", 4)] })],
      stations: [
        { id: "s2", name: "나", position: [0, 0], plannedRouteIds: ["b"], actualRouteIds: [], expectedDemand: 1, completed: false },
        { id: "s3", name: "다", position: [0, 0], plannedRouteIds: ["b"], actualRouteIds: [], expectedDemand: 1, completed: false },
      ],
      expectedTotalCost: 250,
    });
    expect(summarizePlanGroup([line2, line3], lineKeyOf)).toEqual({
      planCount: 2,
      lineCount: 2,
      totalKm: 11,
      remainingKm: 8.5,
      stationCount: 3,
      expectedTotalCost: 350,
    });
  });

  it("담긴 기획안이 없으면 모두 0이다", () => {
    expect(summarizePlanGroup([], lineKeyOf)).toEqual({ planCount: 0, lineCount: 0, totalKm: 0, remainingKm: 0, stationCount: 0, expectedTotalCost: 0 });
  });
});

describe("예전 기획안 나누기와 큰 기획 묶기", () => {
  it("노선이 섞인 묶이지 않은 기획안은 노선별로 나누고 원래 이름의 큰 기획 하나에 묶는다", () => {
    const source = plan({ name: "지하철 기획", routes: [route("a"), route("b")] });
    const result = splitPlanIntoGroup(source, { lineKeyOf, createId });
    expect(result.group).toEqual({ id: expect.any(String), name: "지하철 기획", cityId: "gwangju" });
    expect(result.plans.map((item) => item.routes.map((r) => r.id))).toEqual([["a"], ["b"]]);
    expect(result.plans.map((item) => item.groupId)).toEqual([result.group!.id, result.group!.id]);
    expect(result.plans[1].autoName).toBe(true);
  });

  it("노선이 하나이거나 착공해 나누지 않은 기획안은 묶음을 만들지 않는다", () => {
    const single = plan({ routes: [route("a")] });
    expect(splitPlanIntoGroup(single, { lineKeyOf, createId })).toEqual({ plans: [single], group: null });
    const locked = plan({ routes: [route("a"), route("b")] });
    expect(splitPlanIntoGroup(locked, { lineKeyOf, createId, locked: true })).toEqual({ plans: [locked], group: null });
  });

  it("이미 큰 기획에 든 기획안의 조각은 새 묶음 없이 같은 묶음에 남는다", () => {
    const grouped = plan({ groupId: "group-x", routes: [route("a"), route("b")] });
    const result = splitPlanIntoGroup(grouped, { lineKeyOf, createId });
    expect(result.group).toBeNull();
    expect(result.plans.map((item) => item.groupId)).toEqual(["group-x", "group-x"]);
  });
});

describe("큰 기획 지우기", () => {
  it("큰 기획을 지워도 안의 기획안은 그대로 남고 묶음만 풀린다", () => {
    const members = [
      plan({ id: "plan-2", groupId: "group-1", routes: [route("a")] }),
      plan({ id: "plan-3", groupId: "group-1", routes: [route("b")] }),
      plan({ id: "plan-4", routes: [route("c")] }),
    ];
    const result = ungroupPlans(members, "group-1");
    expect(result.map((item) => item.id)).toEqual(["plan-2", "plan-3", "plan-4"]);
    expect(result.map((item) => item.groupId)).toEqual([undefined, undefined, undefined]);
    expect(result[0].routes.map((item) => item.id)).toEqual(["a"]);
  });
});
