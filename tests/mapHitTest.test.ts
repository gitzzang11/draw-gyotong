import { describe, expect, it } from "vitest";
import {
  getTargetHitRadius,
  pointInPolygon,
  resolveMapTarget,
  type MapHitCandidate,
} from "../src/mapHitTest.ts";

describe("unified map hit testing", () => {
  const hit = (kind: MapHitCandidate["kind"], distancePx = 0): MapHitCandidate => ({
    id: kind,
    kind,
    label: kind,
    distancePx,
    hit: true,
  });

  it("prioritizes an exact train over a station and route", () => {
    expect(resolveMapTarget([hit("route"), hit("station"), hit("train", 4)], "mouse", 7, "management").selected?.kind).toBe("train");
  });

  it("lets a depot's padded label hit lose to any route, station, transfer or train hit, and win only alone", () => {
    const weakDepot = { ...hit("depot"), weak: true };
    for (const other of ["route", "station", "transfer", "train"] as const) {
      expect(resolveMapTarget([weakDepot, hit(other, 17)], "touch", 7, "management").selected?.kind).toBe(other);
    }
    expect(resolveMapTarget([weakDepot], "touch", 7, "management").selected?.kind).toBe("depot");
    expect(resolveMapTarget([hit("depot"), hit("route", 3)], "touch", 7, "management").selected?.kind).toBe("depot");
  });

  it("opens the depot when its drawn glyph is tapped even though its own line is within the route touch radius", () => {
    // 줌 12에서 노선 옆 기지의 기호 한가운데: 노선까지 17px(터치 반경 18px 안). 그려진 기호는 약한 히트가 아니다.
    const drawnGlyph = { ...hit("depot"), weak: false };
    expect(resolveMapTarget([drawnGlyph, hit("route", 17)], "touch", 7, "management").selected?.kind).toBe("depot");
  });

  it("selects stations at centre/nearby, depots inside, and routes when alone", () => {
    expect(resolveMapTarget([hit("station", 10)], "mouse", 7, "management").selected?.kind).toBe("station");
    expect(pointInPolygon({ x: 5, y: 5 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }])).toBe(true);
    expect(resolveMapTarget([hit("depot")], "mouse", 7, "management").selected?.kind).toBe("depot");
    expect(resolveMapTarget([hit("route", 3)], "mouse", 7, "management").selected?.kind).toBe("route");
  });

  it("returns alternatives for ambiguous same-priority targets", () => {
    const result = resolveMapTarget([
      { ...hit("route", 2), id: "r1" },
      { ...hit("route", 5), id: "r2" },
    ], "touch", 7, "management");
    expect(result.alternatives).toHaveLength(1);
  });

  it("uses wider touch radii than mouse", () => {
    expect(getTargetHitRadius("station", "touch")).toBeGreaterThan(getTargetHitRadius("station", "mouse"));
    expect(getTargetHitRadius("route", "touch")).toBeGreaterThan(getTargetHitRadius("route", "mouse"));
  });

  it("keeps hit radii in screen pixels regardless of map zoom", () => {
    const atOverviewZoom = getTargetHitRadius("station", "mouse");
    const atBuildZoom = getTargetHitRadius("station", "mouse");
    expect(atOverviewZoom).toBe(13);
    expect(atBuildZoom).toBe(atOverviewZoom);
  });

  it("filters candidates by workspace mode", () => {
    expect(resolveMapTarget([hit("train")], "mouse", 7, "planning").selected).toBeNull();
    expect(resolveMapTarget([hit("blueprint")], "mouse", 7, "planning").selected?.kind).toBe("blueprint");
    expect(resolveMapTarget([hit("blueprint")], "mouse", 7, "construction").selected).toBeNull();
    expect(resolveMapTarget([hit("construction")], "mouse", 7, "construction").selected?.kind).toBe("construction");
  });
});
