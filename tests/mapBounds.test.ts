import { describe, expect, it } from "vitest";
import { setMaxBoundsIfChanged, type BoundsBox } from "../src/map/mapBounds.ts";

const box = (south: number, west: number, north: number, east: number): BoundsBox => ({
  getSouth: () => south,
  getWest: () => west,
  getNorth: () => north,
  getEast: () => east,
});

/** Leaflet처럼 범위를 넣을 때마다 지도를 범위 안으로 끌어오고 moveend를 내는 지도. */
function fakeMap() {
  const map = {
    options: {} as { maxBounds?: unknown },
    moveends: 0,
    setMaxBounds(bounds: BoundsBox) {
      map.options.maxBounds = bounds;
      map.moveends += 1;
    },
  };
  return map;
}

describe("setMaxBoundsIfChanged", () => {
  it("does not pan the map again when region redraws re-apply the same bounds after a zoom-out", () => {
    const map = fakeMap();
    setMaxBoundsIfChanged(map, box(34.9, 126.6, 35.4, 127.1));
    for (let redraw = 0; redraw < 5; redraw += 1) setMaxBoundsIfChanged(map, box(34.9, 126.6, 35.4, 127.1));
    expect(map.moveends).toBe(1);
  });

  it("applies widened bounds after buying a region", () => {
    const map = fakeMap();
    setMaxBoundsIfChanged(map, box(34.9, 126.6, 35.4, 127.1));
    expect(setMaxBoundsIfChanged(map, box(34.6, 126.3, 35.4, 127.1))).toBe(true);
    expect(map.moveends).toBe(2);
  });
});
