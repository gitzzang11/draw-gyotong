import { describe, expect, it } from "vitest";
import { stationPairAtProgress } from "../src/diagram/trainProgress.ts";

const entries = [
  { stationId: "s1", progress: 0 },
  { stationId: "s2", progress: 0.4 },
  { stationId: "s3", progress: 1 },
];

describe("stationPairAtProgress", () => {
  it("returns the station itself at a station's exact track progress", () => {
    expect(stationPairAtProgress(entries, 0.4)).toEqual({ fromStationId: "s2", toStationId: "s2", fraction: 0 });
  });

  it("returns the containing station pair and fraction between stations", () => {
    expect(stationPairAtProgress(entries, 0.2)).toEqual({ fromStationId: "s1", toStationId: "s2", fraction: 0.5 });
  });
});
