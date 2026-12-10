import { describe, expect, it } from "vitest";
import type { ConstructionPlan, PlannedRoute } from "../src/domain/constructionTypes";
import type { RouteSegment } from "../src/domain/networkTypes";
import { isDefaultPlanName, splitPlanByLine, summarizePlanLine } from "../src/domain/planLines";
import type { ConnectionBlueprint } from "../src/routeBlueprints";

function connectionBlueprint(overrides: Partial<ConnectionBlueprint>): ConnectionBlueprint {
  return {
    status: "draft", sourceEndpoint: "end", targetEndpoint: "start", estimatedCost: 10, estimatedDuration: 1, createdAt: 0, ...overrides,
  } as ConnectionBlueprint;
}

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
    terrainDifficulty: 0, transferEffect: 0, createdAt: 0, priority: "normal", notes: "메모", status: "draft", ...overrides,
  };
}

// 연장 조각은 rootLineId의 묶음, 나머지는 자기 자신의 묶음
const lineKeyOf = (item: PlannedRoute) => item.operationKind === "extension" && item.rootLineId ? `planned:${item.rootLineId}` : `planned:${item.id}`;
let counter = 0;
const createId = (prefix: string) => `${prefix}-new-${++counter}`;

describe("기획안 노선별 나누기", () => {
  it("노선 둘이 섞인 기획안을 노선마다 하나로 나누고 역·기지·환승을 붙은 노선으로 보낸다", () => {
    const source = plan({
      routes: [route("a"), route("a-ext", { operationKind: "extension", rootLineId: "a" }), route("b")],
      stations: [
        { id: "s1", name: "가", position: [0, 0], plannedRouteIds: ["a"], actualRouteIds: [], expectedDemand: 1, completed: false },
        { id: "s2", name: "나", position: [0, 0], plannedRouteIds: ["b"], actualRouteIds: [], expectedDemand: 1, completed: false },
      ],
      depots: [{ id: "d1", name: "기지", polygon: [], connectedPlannedRouteIds: ["b"], connectedActualRouteIds: [], expectedCost: 1, constructionDays: 1, capacity: 1, completed: false }],
      transfers: [{ id: "t1", stationIds: ["s2"], expectedEffect: 1, completed: false }],
    });
    const result = splitPlanByLine(source, { lineKeyOf, createId });
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe("plan-1");
    expect(result[0].routes.map((item) => item.id)).toEqual(["a", "a-ext"]);
    expect(result[0].stations.map((item) => item.id)).toEqual(["s1"]);
    expect(result[0].notes).toBe("메모");
    expect(result[1].id).not.toBe("plan-1");
    expect(result[1].autoName).toBe(true);
    expect(result[1].routes.map((item) => item.id)).toEqual(["b"]);
    expect(result[1].stations.map((item) => item.id)).toEqual(["s2"]);
    expect(result[1].depots.map((item) => item.id)).toEqual(["d1"]);
    expect(result[1].transfers.map((item) => item.id)).toEqual(["t1"]);
    expect(result[1].notes).toBe("");
  });

  it("착공한 기획안이나 공사가 가리키는 기획안은 나누지 않는다", () => {
    const built = plan({ routes: [route("a", { segments: [segment("x", 1)], completedSegmentIds: ["x"] }), route("b")] });
    expect(splitPlanByLine(built, { lineKeyOf, createId })).toEqual([built]);
    const locked = plan({ routes: [route("a"), route("b")] });
    expect(splitPlanByLine(locked, { lineKeyOf, createId, locked: true })).toEqual([locked]);
  });

  it("노선이 하나면 그대로 둔다", () => {
    const single = plan({ routes: [route("a"), route("a-ext", { operationKind: "extension", rootLineId: "a" })] });
    expect(splitPlanByLine(single, { lineKeyOf, createId })).toEqual([single]);
  });

  it("두 노선을 잇는 연결 설계가 있는 기획안은 나누지 않는다", () => {
    const source = plan({
      routes: [route("a"), route("b")],
      connections: [connectionBlueprint({ id: "merge", connectionType: "line-merge", sourceEntityType: "blueprint-endpoint", targetEntityType: "blueprint-endpoint", sourceEntityId: "a", targetEntityId: "b", sourceLineId: "a", targetLineId: "b" })],
    });
    expect(splitPlanByLine(source, { lineKeyOf, createId })).toEqual([source]);
  });

  it("두 노선의 계획역을 잇는 환승이 있는 기획안은 나누지 않는다", () => {
    const source = plan({
      routes: [route("a"), route("b")],
      stations: [
        { id: "s1", name: "가", position: [0, 0], plannedRouteIds: ["a"], actualRouteIds: [], expectedDemand: 1, completed: false },
        { id: "s2", name: "나", position: [0, 0], plannedRouteIds: ["b"], actualRouteIds: [], expectedDemand: 1, completed: false },
      ],
      transfers: [{ id: "t1", stationIds: ["s1", "s2"], expectedEffect: 1, completed: false }],
    });
    expect(splitPlanByLine(source, { lineKeyOf, createId })).toEqual([source]);
  });

  it("실제 역끼리 잇는 환승 연결은 연결 노선이 있는 기획안 조각에 남는다", () => {
    const transfer = connectionBlueprint({ id: "transfer", connectionType: "transfer", sourceEntityType: "station", targetEntityType: "station", sourceEntityId: "actual-station-1", targetEntityId: "actual-station-2", sourceLineId: "b", targetLineId: "b" });
    const source = plan({ routes: [route("a"), route("b")], connections: [transfer] });
    const [first, second] = splitPlanByLine(source, { lineKeyOf, createId });
    expect(first.connections).toEqual([]);
    expect(second.connections?.map((connection) => connection.id)).toEqual(["transfer"]);
  });

  it("실제 역끼리 잇는 환승 연결이라도 두 노선을 잇으면 나누지 않는다", () => {
    const transfer = connectionBlueprint({ id: "transfer", connectionType: "transfer", sourceEntityType: "station", targetEntityType: "station", sourceEntityId: "actual-station-1", targetEntityId: "actual-station-2", sourceLineId: "a", targetLineId: "b" });
    const source = plan({ routes: [route("a"), route("b")], connections: [transfer] });
    expect(splitPlanByLine(source, { lineKeyOf, createId })).toEqual([source]);
  });

  it("기본 이름만 노선명으로 자동으로 바꾼다", () => {
    expect(isDefaultPlanName("계획 3")).toBe(true);
    expect(isDefaultPlanName("계획")).toBe(true);
    expect(isDefaultPlanName("도심 순환 구상")).toBe(false);
  });

  it("노선 정보는 차종·종류·길이·남은 길이·역 수를 모은다", () => {
    const summary = summarizePlanLine(plan({
      routes: [
        route("a", { segments: [segment("x", 2.5), segment("y", 1.5)], completedSegmentIds: ["x"] }),
        route("a-ext", { operationKind: "extension", rootLineId: "a", segments: [segment("z", 3)] }),
      ],
      stations: [{ id: "s1", name: "가", position: [0, 0], plannedRouteIds: ["a"], actualRouteIds: [], expectedDemand: 1, completed: false }],
    }), () => "중전철");
    expect(summary.trainTypes).toEqual(["중전철"]);
    expect(summary.kinds).toEqual(["신설", "연장"]);
    expect(summary.totalKm).toBeCloseTo(7);
    expect(summary.remainingKm).toBeCloseTo(4.5);
    expect(summary.stationCount).toBe(1);
    expect(summary.segmentCount).toBe(3);
  });
});
