import { describe, expect, it } from "vitest";
import {
  chooseDepotLod,
  clampAssignedSets,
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
  const size = { longM: 400, shortM: 120, trackCount: 4, slotsPerTrack: 2 };

  it("switches from detail to sign as the rendered size shrinks", () => {
    expect(chooseDepotLod(size, 1)).toBe("detail");
    expect(chooseDepotLod(size, 4)).toBe("sign");
    const roomy = { ...size, shortM: 200 };
    expect(chooseDepotLod(roomy, 3.3)).toBe("detail");
    expect(chooseDepotLod(roomy, 3.4)).toBe("sign");
  });

  it("needs room for every track row, not only a long enough polygon", () => {
    const thin = { longM: 600, shortM: 30, trackCount: 3, slotsPerTrack: 2 };
    expect(chooseDepotLod(thin, 1)).toBe("sign");
  });

  it("turns a city-scale zoom into a sign and a street-scale zoom into detail for a typical depot", () => {
    const lat = ORIGIN[0];
    expect(chooseDepotLod(size, metersPerPixel(14, lat))).toBe("sign");
    expect(chooseDepotLod(size, metersPerPixel(17, lat))).toBe("detail");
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
