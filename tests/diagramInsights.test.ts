import { describe, expect, it } from "vitest";
import { buildCongestionModel, formatCrowding, summarizeStationDemand } from "../src/diagram/diagramInsights.ts";

const node = (id: string, name: string, sourceStationIds: string[]) => ({
  id,
  station: { name },
  sourceStationIds,
}) as never;

const segment = (fromStationId: string, toStationId: string, crowding: number) => ({
  key: `${fromStationId}|${toStationId}`,
  routeId: "r1",
  serviceId: "service-1",
  serviceKind: "local" as const,
  fromStationId,
  toStationId,
  direction: "forward",
  timeBand: "peak",
  passengerDemand: 1000,
  hourlyCapacity: 1000,
  crowding,
});

describe("diagramInsights", () => {
  it("moves real station congestion onto logical diagram edges and ranks the worst direction", () => {
    const model = buildCongestionModel(
      [segment("s1a", "s2", 0.8), segment("s1b", "s2", 1.2)],
      [node("n1", "가람", ["s1a", "s1b"]), node("n2", "나루", ["s2"])],
    );

    expect(model.edgeCrowding.get("n1|n2")).toBe(1.2);
    expect(model.routePeak.get("r1")).toBe(1.2);
    expect(model.ranked).toEqual([{
      key: "r1|n1|n2",
      routeId: "r1",
      fromNodeId: "n1",
      toNodeId: "n2",
      fromName: "가람",
      toName: "나루",
      crowding: 1.2,
    }]);
  });

  it("sums transfer-group demand and reports the trend against the previous total", () => {
    const summary = summarizeStationDemand([
      { stationId: "s1a", realizedDemand: 30_000, previousRealizedDemand: 28_000, potentialDemand: 40_000, trend: "stable" },
      { stationId: "s1b", realizedDemand: 18_200, previousRealizedDemand: 18_000, potentialDemand: 28_000, trend: "rising" },
    ], ["s1a", "s1b"]);

    expect(summary).toMatchObject({
      demand: 48_200,
      previousDemand: 46_000,
      potentialDemand: 68_000,
      trend: "rising",
      captureRate: 48_200 / 68_000,
    });
    expect(summary?.trendPercent).toBeCloseTo((2_200 / 46_000) * 100);
  });

  it("distributes an express segment across every consecutive edge it spans", () => {
    const model = buildCongestionModel(
      [segment("s1", "s3", 1.4), segment("s1", "s2", 0.7)],
      [node("n1", "가람", ["s1"]), node("n2", "나루", ["s2"]), node("n3", "다리", ["s3"])],
      [{ route: { id: "r1" }, stationIds: ["n1", "n2", "n3"] }],
    );

    // 급행 A→C는 A→B, B→C에 같은 혼잡도를 얹고, 겹치는 구간은 최댓값을 쓴다.
    expect(model.edgeCrowding.get("n1|n2")).toBe(1.4);
    expect(model.edgeCrowding.get("n2|n3")).toBe(1.4);
    expect(model.ranked.map((item) => item.key)).toEqual(["r1|n1|n3", "r1|n1|n2"]);
  });

  it("writes an over-capacity segment without inventing a finite percentage", () => {
    expect(formatCrowding(1.32)).toBe("132%");
    expect(formatCrowding(Number.POSITIVE_INFINITY)).toBe("한계 초과");
  });
});
