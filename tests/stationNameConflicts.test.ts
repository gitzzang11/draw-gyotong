import { describe, expect, it } from "vitest";
import {
  findSameNameNeighbors,
  pickAvailableStationName,
  type StationNamePeer,
} from "../src/stationNameConflicts";

/** 위도/경도 차이를 미터로 바꾼 단순 거리(테스트용) */
const distance = (a: [number, number], b: [number, number]) =>
  Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 100_000);

function peer(id: string, name: string, position: [number, number], transferGroupId?: string): StationNamePeer {
  return { id, name, position, connectedRouteIds: [], transferGroupId };
}

describe("findSameNameNeighbors", () => {
  const position: [number, number] = [37.5, 127];

  it("lists same-name stations by distance and drops self and the same transfer group", () => {
    const neighbors = findSameNameNeighbors({
      stationId: "self",
      name: "시청",
      position,
      peers: [
        peer("self", "시청", position),
        peer("far", "시청", [37.505, 127]),
        peer("near", "시청", [37.501, 127]),
        peer("mate", "시청", [37.5005, 127], "transfer-1"),
        peer("other", "중앙", [37.5005, 127]),
      ],
      distance,
      transferGroupId: "transfer-1",
    });

    expect(neighbors.map((item) => item.id)).toEqual(["near", "far"]);
    expect(neighbors[0].distanceM).toBe(100);
  });

  it("ignores stations beyond the radius", () => {
    const neighbors = findSameNameNeighbors({
      stationId: "self",
      name: "시청",
      position,
      peers: [peer("far", "시청", [37.52, 127])],
      distance,
      radiusM: 650,
    });

    expect(neighbors).toEqual([]);
  });
});

describe("pickAvailableStationName", () => {
  const position: [number, number] = [37.5, 127];
  const peers = [
    peer("taken-near", "시청", [37.501, 127]),
    peer("taken-far", "강남", [37.52, 127]),
  ];

  it("skips names a nearby station already uses and keeps candidate order", () => {
    expect(pickAvailableStationName({
      candidates: ["시청", "광화문", "강남"],
      position,
      peers,
      distance,
    })).toBe("광화문");
  });

  it("returns null when every candidate is taken nearby", () => {
    expect(pickAvailableStationName({
      candidates: ["시청"],
      position,
      peers,
      distance,
    })).toBeNull();
  });

  it("does not count the station being named", () => {
    expect(pickAvailableStationName({
      candidates: ["시청"],
      stationId: "taken-near",
      position: [37.501, 127],
      peers,
      distance,
    })).toBe("시청");
  });
});
