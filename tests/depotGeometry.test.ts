import { describe, expect, it } from "vitest";
import {
  chooseDepotLod,
  clampAssignedSets,
  chooseDepotLabelPlacement,
  depotLabelBox,
  depotLabelHit,
  depotLabelTouchBox,
  depotTrackCount,
  depotVisualState,
  layoutDepot,
  metersPerPixel,
  type LatLng,
} from "../src/map/depotGeometry";

const ORIGIN: LatLng = [37.5, 127];
const M_LAT = 110574;
const M_LNG = 111320 * Math.cos((ORIGIN[0] * Math.PI) / 180);

/** 중심에서 (장축 길이 × 단축 길이) 사각형을 각도만큼 돌린 다각형. */
function rotatedRect(longM: number, shortM: number, degrees: number): LatLng[] {
  const a = (degrees * Math.PI) / 180;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * longM) / 2;
    const y = (sy * shortM) / 2;
    return [ORIGIN[0] + (x * Math.sin(a) + y * Math.cos(a)) / M_LAT, ORIGIN[1] + (x * Math.cos(a) - y * Math.sin(a)) / M_LNG] as LatLng;
  });
}

function inside(polygon: readonly LatLng[], p: LatLng, slack = 1e-9) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [yi, xi] = polygon[i];
    const [yj, xj] = polygon[j];
    if ((yi > p[0]) !== (yj > p[0]) && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi + slack) hit = !hit;
  }
  return hit;
}

describe("depot layout", () => {
  it("makes one slot per unit of capacity and fills only the clamped assigned count", () => {
    const polygon = rotatedRect(400, 120, 30);
    const partial = layoutDepot({ polygon, capacity: 8, assigned: 3 })!;
    expect(partial.slots).toHaveLength(8);
    expect(partial.slots.filter((slot) => slot.filled)).toHaveLength(3);
    expect(partial.trackCount).toBe(4);

    const over = layoutDepot({ polygon, capacity: 5, assigned: 99 })!;
    expect(over.slots).toHaveLength(5);
    expect(over.slots.every((slot) => slot.filled)).toBe(true);
    expect(layoutDepot({ polygon, capacity: 5, assigned: -2 })!.slots.some((slot) => slot.filled)).toBe(false);
  });

  it.each([0, 30, 90, 145])("keeps every track, slot, shed and throat joint inside a polygon turned %i degrees", (degrees) => {
    const polygon = rotatedRect(420, 130, degrees);
    const layout = layoutDepot({ polygon, capacity: 11, assigned: 4 })!;
    const points = [...layout.tracks.flat(), ...layout.slots.flatMap((slot) => slot.corners), ...layout.shed];
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) expect(inside(polygon, point, 1e-7)).toBe(true);
  });

  it("lays tracks along the polygon's long axis", () => {
    const degrees = 30;
    const layout = layoutDepot({ polygon: rotatedRect(420, 100, degrees), capacity: 6, assigned: 0 })!;
    const [, start, end] = layout.tracks[0];
    const bearing = Math.atan2((end[0] - start[0]) * M_LAT, (end[1] - start[1]) * M_LNG);
    const wanted = (degrees * Math.PI) / 180;
    const delta = Math.abs(Math.atan2(Math.sin(bearing - wanted), Math.cos(bearing - wanted)));
    expect(Math.min(delta, Math.PI - delta)).toBeLessThan(0.1);
    expect(layout.longM).toBeGreaterThan(420 * 0.85);
    expect(layout.longM).toBeLessThanOrEqual(420);
    expect(layout.shortM).toBeGreaterThan(100 * 0.85);
    expect(layout.shortM).toBeLessThanOrEqual(100);
  });

  it("puts the fan and throat at the end nearest the route and the shed at the opposite end", () => {
    const polygon = rotatedRect(400, 120, 0);
    const west: LatLng = [ORIGIN[0], ORIGIN[1] - 0.01];
    const layout = layoutDepot({ polygon, capacity: 4, assigned: 1, routePoint: west })!;
    expect(layout.throat[layout.throat.length - 1]).toEqual(west);
    expect(layout.throat[0][1]).toBeLessThan(ORIGIN[1]);
    expect(layout.shedCenter[1]).toBeGreaterThan(ORIGIN[1]);
    const east = layoutDepot({ polygon, capacity: 4, assigned: 1, routePoint: [ORIGIN[0], ORIGIN[1] + 0.01] })!;
    expect(east.throat[0][1]).toBeGreaterThan(ORIGIN[1]);
    expect(east.shedCenter[1]).toBeLessThan(ORIGIN[1]);
    expect(layoutDepot({ polygon, capacity: 4, assigned: 1 })!.throat).toEqual([]);
  });

  it("derives the track count from capacity", () => {
    expect([1, 2, 3, 8, 11, 40].map(depotTrackCount)).toEqual([1, 1, 2, 4, 6, 6]);
  });
});

describe("depot display state", () => {
  it("flags selected, unconnected, under-construction and full independently", () => {
    const base = { selected: false, operational: true, connected: true, capacity: 4, assigned: 2 };
    expect(depotVisualState(base)).toEqual({ selected: false, unconnected: false, underConstruction: false, full: false });
    expect(depotVisualState({ ...base, selected: true, assigned: 4 })).toMatchObject({ selected: true, full: true });
    expect(depotVisualState({ ...base, connected: false })).toMatchObject({ unconnected: true });
    expect(depotVisualState({ ...base, operational: false })).toMatchObject({ underConstruction: true });
    expect(depotVisualState({ ...base, capacity: 0, assigned: 0 }).full).toBe(false);
  });

  it("clamps assigned sets into 0..capacity", () => {
    expect([clampAssignedSets(3, 8), clampAssignedSets(12, 8), clampAssignedSets(-1, 8), clampAssignedSets(2.9, 8)]).toEqual([3, 8, 0, 2]);
  });
});

describe("depot level of detail", () => {
  const size = { longM: 400, shortM: 120, trackCount: 4, slotsPerTrack: 2, extentLongM: 460 };
  const lat = ORIGIN[0];
  const lodAt = (s: typeof size, zoom: number) => chooseDepotLod(s, metersPerPixel(zoom, lat), zoom);

  it("draws nothing in overview and only a glyph at district zoom, whatever the screen size", () => {
    expect(chooseDepotLod(size, 0.1, 10)).toBe("none");
    expect(chooseDepotLod(size, 0.1, 11)).toBe("glyph");
    expect(chooseDepotLod(size, 0.1, 14)).toBe("glyph");
  });

  it("shows a yard at build zoom while the usable rectangle is too small for slots, then detail", () => {
    expect(lodAt(size, 15)).toBe("yard");
    expect(lodAt(size, 16)).toBe("detail");
    expect(lodAt(size, 18)).toBe("detail");
  });

  it("falls back to a glyph at build zoom when the polygon is tiny on screen", () => {
    const tiny = { ...size, extentLongM: 40 };
    expect(lodAt(tiny, 15)).toBe("glyph");
    expect(lodAt({ ...tiny, extentLongM: 400 }, 15)).toBe("yard");
  });

  it("needs room for every track row before detail", () => {
    const thin = { longM: 600, shortM: 30, trackCount: 3, slotsPerTrack: 2, extentLongM: 600 };
    expect(chooseDepotLod(thin, 1, 17)).toBe("yard");
  });

  it("switches detail to yard at the long-edge threshold", () => {
    const roomy = { ...size, shortM: 200 };
    expect(chooseDepotLod(roomy, 3.3, 16)).toBe("detail");
    expect(chooseDepotLod(roomy, 3.4, 16)).toBe("yard");
  });
});

describe("depot label placement", () => {
  const at = (dx: number, dy: number): LatLng => [ORIGIN[0] + dy / M_LAT, ORIGIN[1] + dx / M_LNG];
  const polygon = rotatedRect(200, 100, 0);
  const size = { w: 40, h: 16 };
  const mpp = 1;

  function boxOf(placement: ReturnType<typeof chooseDepotLabelPlacement>) {
    const p = placement.point;
    return depotLabelBox({ x: (p[1] - ORIGIN[1]) * M_LNG / mpp, y: -((p[0] - ORIGIN[0]) * M_LAT) / mpp }, placement.side, size);
  }

  it("keeps the label box off a route that runs lengthwise through the depot", () => {
    const route = [at(-300, 0), at(300, 0)];
    const placement = chooseDepotLabelPlacement({ polygon, routePaths: [route], stationPoints: [], size, metersPerPx: mpp });
    const box = boxOf(placement);
    const lineY = 0;
    expect(box.y0 > lineY || box.y1 < lineY).toBe(true);
    expect(Math.min(Math.abs(box.y0 - lineY), Math.abs(box.y1 - lineY))).toBeGreaterThan(20);
  });

  it("moves the label away from a station sitting at the polygon edge", () => {
    const station = at(-100, 50);
    const placement = chooseDepotLabelPlacement({ polygon, routePaths: [[at(-300, 50), station]], stationPoints: [station], size, metersPerPx: mpp });
    const box = boxOf(placement);
    const stationPx = { x: -100, y: -50 };
    const dist = Math.hypot(Math.max(box.x0 - stationPx.x, 0, stationPx.x - box.x1), Math.max(box.y0 - stationPx.y, 0, stationPx.y - box.y1));
    expect(dist).toBeGreaterThan(60);
  });

  it("never puts the label box over the depot itself", () => {
    for (const side of ["west", "east"] as const) {
      const route = [at(side === "west" ? -300 : 300, 0), at(side === "west" ? -100 : 100, 0)];
      const placement = chooseDepotLabelPlacement({ polygon, routePaths: [route], stationPoints: [], size, metersPerPx: mpp });
      const box = boxOf(placement);
      expect(box.x1 <= -100 || box.x0 >= 100 || box.y1 <= -50 || box.y0 >= 50).toBe(true);
    }
  });

  it("falls back to the northmost vertex above the depot when no route is known", () => {
    const placement = chooseDepotLabelPlacement({ polygon, routePaths: [], stationPoints: [], size, metersPerPx: mpp });
    expect(placement.side).toBe("above");
    expect(placement.point[0]).toBeGreaterThan(ORIGIN[0]);
  });

  it("works for freehand L shapes", () => {
    const l: LatLng[] = [at(0, 0), at(200, 0), at(200, 60), at(60, 60), at(60, 200), at(0, 200)];
    const route = [at(-100, 100), at(300, 100)];
    const placement = chooseDepotLabelPlacement({ polygon: l, routePaths: [route], stationPoints: [], size, metersPerPx: mpp });
    expect(l).toContainEqual(placement.point);
  });
});

describe("depot label tap target", () => {
  const anchor = { x: 100, y: 100 };

  it("tells the drawn glyph apart from the padding up to a 44px touch target", () => {
    // 위쪽 기호: 간격 4px → 그려진 상자 x 92–108, y 80–96, 탭 상자 x 78–122, y 66–110
    const glyph = { w: 16, h: 16 };
    expect(depotLabelHit({ x: 100, y: 88 }, anchor, "above", glyph)).toBe("drawn");
    expect(depotLabelHit({ x: 100 + 21, y: 88 }, anchor, "above", glyph)).toBe("padding");
    expect(depotLabelHit({ x: 100 + 23, y: 88 }, anchor, "above", glyph)).toBeNull();
    expect(depotLabelHit({ x: 100, y: 88 - 23 }, anchor, "above", glyph)).toBeNull();
  });

  it("covers a wide tag fully and pads only the short side", () => {
    const tag = { w: 80, h: 16 };
    const box = depotLabelTouchBox(anchor, "below", tag);
    expect(box.x1 - box.x0).toBe(80);
    expect(box.y1 - box.y0).toBe(44);
    expect(depotLabelHit({ x: 139, y: 112 }, anchor, "below", tag)).toBe("drawn");
  });

  it("does not hit away from the label", () => {
    expect(depotLabelHit({ x: 300, y: 300 }, anchor, "right", { w: 30, h: 16 })).toBeNull();
  });
});
type Shape = { name: string; points: Array<[number, number]>; usable: boolean };
const shapes: Shape[] = [
  { name: "rectangle", points: [[-100, -40], [100, -40], [100, 40], [-100, 40]], usable: true },
  { name: "trapezoid", points: [[-150, -50], [150, -80], [150, 80], [-150, 50]], usable: true },
  { name: "triangle", points: [[-150, -70], [150, -70], [0, 90]], usable: true },
  { name: "L", points: [[-150, -80], [150, -80], [150, 0], [-50, 0], [-50, 80], [-150, 80]], usable: true },
  { name: "U", points: [[-150, -90], [150, -90], [150, 90], [60, 90], [60, -10], [-60, -10], [-60, 90], [-150, 90]], usable: true },
];
const toLatLng = (points: Array<[number, number]>): LatLng[] => points.map(([x, y]) => [ORIGIN[0] + y / M_LAT, ORIGIN[1] + x / M_LNG] as LatLng);
const routes: Array<[number, number]> = [[-600, 0], [600, 10], [0, 500], [30, -500], [-80, 20]];

function properlyCross(a: LatLng, b: LatLng, c: LatLng, d: LatLng) {
  const cross = (p: LatLng, q: LatLng, r: LatLng) => (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

describe("depot layout in drawn shapes", () => {
  for (const shape of shapes) {
    for (const capacity of [4, 8, 12]) {
      it(`keeps everything inside a ${shape.name} depot at capacity ${capacity} and never crosses the throat over tracks`, () => {
        const polygon = toLatLng(shape.points);
        for (const route of [null, ...toLatLng(routes)]) {
          const layout = layoutDepot({ polygon, capacity, assigned: 2, routePoint: route })!;
          expect(layout.usable).toBe(shape.usable);
          expect(layout.slots).toHaveLength(layout.usable ? capacity : 0);
          const inner: LatLng[][] = [...layout.tracks, layout.shed, ...layout.slots.map((slot) => slot.corners)];
          for (const path of inner) {
            const closed = path === layout.shed || path.length === 4 && layout.slots.some((slot) => slot.corners === path);
            const segments = path.slice(1).map((p, i) => [path[i], p] as [LatLng, LatLng]);
            if (closed) segments.push([path[path.length - 1], path[0]]);
            for (const [from, to] of segments) {
              for (let s = 0; s <= 10; s += 1) {
                const t = s / 10;
                expect(inside(polygon, [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], 1e-7)).toBe(true);
              }
            }
          }
          if (layout.throat.length > 0) {
            expect(inside(polygon, layout.throat[0], 1e-7)).toBe(true);
            const throatSegments = layout.throat.slice(1).map((p, i) => [layout.throat[i], p] as [LatLng, LatLng]);
            const yard = [...layout.tracks.flatMap((track) => track.slice(1).map((p, i) => [track[i], p] as [LatLng, LatLng])),
              ...layout.slots.flatMap((slot) => slot.corners.map((p, i) => [p, slot.corners[(i + 1) % 4]] as [LatLng, LatLng]))];
            for (const [a, b] of throatSegments) for (const [c, d] of yard) expect(properlyCross(a, b, c, d)).toBe(false);
          }
        }
      });
    }
  }

  it("falls back to the sign when no rectangle fits", () => {
    const zigzag = toLatLng([[0, 5], [100, 105], [200, 5], [300, 105], [400, 5], [400, -5], [300, 95], [200, -5], [100, 95], [0, -5]]);
    expect(layoutDepot({ polygon: zigzag, capacity: 8, assigned: 0 })!.usable).toBe(false);
  });

  it("puts a capacity-4 depot's shed inside a short rectangle", () => {
    const polygon = toLatLng([[-100, -30], [100, -30], [100, 30], [-100, 30]]);
    const layout = layoutDepot({ polygon, capacity: 4, assigned: 0, routePoint: toLatLng([[-300, 0]])[0] })!;
    for (const corner of layout.shed) expect(inside(polygon, corner, 1e-7)).toBe(true);
  });
});
