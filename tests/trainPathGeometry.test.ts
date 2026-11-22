import { describe, expect, it, vi } from "vitest";
import { distanceMeters, polylineLengthMeters, type GeoCoordinate } from "../src/geometry/constructionGeometry.ts";
import {
  buildTrainPathGeometry,
  cachedPolylineLengthMeters,
  pointAtProgress,
  stationNearProgress,
  TrainPathGeometryCache,
} from "../src/map/trainPathGeometry.ts";

const straight: GeoCoordinate[] = [[37.5, 126.9], [37.5, 127.0]];
const straightMeters = distanceMeters(straight[0], straight[1]);
const earthRadiusMeters = 6_371_000;
/** Latitude offset in degrees of a meridional arc, which is what the spherical rule measures. */
const latitudeOffset = (metres: number) => (metres / earthRadiusMeters) * (180 / Math.PI);

function geometryFor(
  coordinates: GeoCoordinate[],
  stations: Record<string, GeoCoordinate>,
  stopStationIds: string[],
) {
  return buildTrainPathGeometry(coordinates, new Map(Object.entries(stations)), stopStationIds);
}

/** The rule the renderer used before caching: the map's spherical distance to the interpolated train position. */
function sphericalDistance(geometry: ReturnType<typeof geometryFor>, stations: GeoCoordinate[], progress: number) {
  const position = pointAtProgress(geometry, progress);
  return Math.min(...stations.map((station) => distanceMeters(position, station)));
}

/** Leaflet `L.CRS.Earth.distance`, the predicate the renderer passed as `map.distance`. */
function leafletEarthDistanceMeters(from: GeoCoordinate, to: GeoCoordinate) {
  const radians = Math.PI / 180;
  const sinLatitude = Math.sin(((to[0] - from[0]) * radians) / 2);
  const sinLongitude = Math.sin(((to[1] - from[1]) * radians) / 2);
  const value = sinLatitude * sinLatitude
    + Math.cos(from[0] * radians) * Math.cos(to[0] * radians) * sinLongitude * sinLongitude;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

describe("train path geometry", () => {
  it("interpolates positions by cumulative distance, including clamped ends", () => {
    const geometry = geometryFor(straight, {}, []);
    const middle = pointAtProgress(geometry, 0.5);
    expect(middle[0]).toBeCloseTo(37.5, 9);
    expect(middle[1]).toBeCloseTo(126.95, 6);
    expect(pointAtProgress(geometry, 0)).toEqual(straight[0]);
    expect(pointAtProgress(geometry, 1)).toEqual(straight[1]);
    expect(pointAtProgress(geometry, -3)).toEqual(straight[0]);
    expect(pointAtProgress(geometry, 4)).toEqual(straight[1]);
    expect(geometry.totalMeters).toBeCloseTo(straightMeters, 6);
  });

  it("places a train at the same distance along the path as a segment walk", () => {
    const geometry = geometryFor([[37.5, 126.9], [37.51, 126.93], [37.52, 126.99]], {}, []);
    const walked = geometry.points.reduce(
      (total, point, index) => (index === 0 ? total : total + distanceMeters(geometry.points[index - 1], point)),
      0,
    );
    expect(walked).toBeCloseTo(geometry.totalMeters, 6);
    for (const progress of [0.13, 0.37, 0.62, 0.91]) {
      const point = pointAtProgress(geometry, progress);
      expect(point[0]).toBeGreaterThanOrEqual(37.5);
      expect(point[0]).toBeLessThanOrEqual(37.52);
    }
  });

  it("matches the prior spherical station rule across path shapes", () => {
    const scenarios: Array<{ path: GeoCoordinate[]; stations: GeoCoordinate[] }> = [
      { path: [[37.5, 127.0], [37.51, 127.0]], stations: [[37.51018, 127.0], [37.505, 127.0001], [37.5099, 127.0]] },
      { path: [[37.5, 126.9], [37.5, 127.0]], stations: [[37.5002, 126.95], [37.5004, 126.95]] },
      { path: [[37.5, 126.9], [37.51, 126.99]], stations: [[37.5051, 126.9402], [37.5049, 126.9398]] },
      { path: [[37.5, 126.9], [37.5, 126.94], [37.505, 126.98]], stations: [[37.5001, 126.94], [37.5004, 126.94], [37.505, 126.9801]] },
      { path: [[37.5, 126.9], [37.5, 126.95], [37.505, 126.95], [37.5, 126.9]], stations: [[37.5002, 126.95]] },
      { path: [[37.5, 126.9], [37.5, 126.92], [37.5, 126.94], [37.5, 126.92], [37.5, 126.9]], stations: [[37.5002, 126.92]] },
      { path: [[60, 30], [60.01, 30]], stations: [[60.01018, 30], [60.0102384, 30]] },
      { path: [[60, 30], [60, 30.02]], stations: [[60.0002, 30.01], [60.0005, 30.01]] },
      { path: [[-33.9, 151.2], [-33.89, 151.21], [-33.88, 151.2]], stations: [[-33.89, 151.21], [-33.8899, 151.2098]] },
    ];
    for (const { path, stations } of scenarios) {
      const ids = stations.map((_, index) => `s${index}`);
      const geometry = geometryFor(path, Object.fromEntries(stations.map((station, index) => [`s${index}`, station])), ids);
      for (let step = 0; step <= 500; step += 1) {
        const progress = step / 500;
        const metres = sphericalDistance(geometry, stations, progress);
        const near = stationNearProgress(geometry, progress);
        if (metres <= 35 - 1e-6) expect(near, `${metres} m at ${progress}`).toBe(true);
        if (metres >= 35 + 1e-6) expect(near, `${metres} m at ${progress}`).toBe(false);
      }
    }
  });

  it("does not stop a train 40.03 m past a station that sits beyond the path end", () => {
    // Reproduced prior false stop: the clamped planar projection folded the 20.02 m of
    // remaining path into the lateral 20.03 m offset, so 40.03 m looked like 28.3 m.
    const extent: GeoCoordinate[] = [[37.5, 127.0], [37.51, 127.0]];
    const station: GeoCoordinate = [37.51018, 127.0];
    const geometry = geometryFor(extent, { end: station }, ["end"]);
    expect(distanceMeters(pointAtProgress(geometry, 0.982), station)).toBeCloseTo(40.03, 2);
    expect(stationNearProgress(geometry, 0.982)).toBe(false);
    expect(distanceMeters(pointAtProgress(geometry, 1), station)).toBeCloseTo(20.02, 1);
    expect(stationNearProgress(geometry, 1)).toBe(true);
  });

  it("stops a train 34.98 m from a station at Seoul latitude", () => {
    // The prior planar projection overestimated latitude by 0.11 %, turning 34.98 m into 35.02 m.
    const station: GeoCoordinate = [37.5, 127.0];
    const path: GeoCoordinate[] = [[37.49, 127.0], [37.51, 127.0]];
    const trainLatitude = 37.5 - latitudeOffset(34.98);
    const progress = (trainLatitude - path[0][0]) / (path[1][0] - path[0][0]);
    const geometry = geometryFor(path, { station }, ["station"]);
    expect(distanceMeters(pointAtProgress(geometry, progress), station)).toBeCloseTo(34.98, 2);
    expect(stationNearProgress(geometry, progress)).toBe(true);
  });

  it("keeps a train 35.91 m from a station running at high latitude", () => {
    // The prior planar projection reported 25.56 m for this 35.91 m separation.
    const path: GeoCoordinate[] = [[60, 30], [60.01, 30]];
    const station: GeoCoordinate = [60.01 + latitudeOffset(20.03), 30];
    const progress = 1 - 15.88 / distanceMeters(path[0], path[1]);
    const geometry = geometryFor(path, { station }, ["station"]);
    expect(distanceMeters(pointAtProgress(geometry, progress), station)).toBeCloseTo(35.91, 2);
    expect(stationNearProgress(geometry, progress)).toBe(false);
  });

  it("matches the prior Leaflet cutoff at 35.00000000060143 m", () => {
    // Reviewer case: the chord comparison round-off put this train inside the radius while the
    // prior Leaflet predicate measures 6.01e-10 m above it. The cutoff band must follow the map.
    const coordinates: GeoCoordinate[] = [[35.17, 126.9], [35.17, 127.0]];
    const station: GeoCoordinate = [35.17031476256208, 126.95];
    const geometry = geometryFor(coordinates, { stop: station }, ["stop"]);
    const position = pointAtProgress(geometry, 0.5);
    expect(leafletEarthDistanceMeters(position, station)).toBeCloseTo(35.00000000060143, 9);
    expect(leafletEarthDistanceMeters(position, station)).toBeGreaterThan(35);
    // The warm chord path alone is off by a fraction of a nanometre at the cutoff ...
    expect(stationNearProgress(geometry, 0.5)).toBe(true);
    // ... so the exact predicate on the prior interpolation settles it.
    const exact = vi.fn(leafletEarthDistanceMeters);
    expect(stationNearProgress(geometry, 0.5, exact)).toBe(false);
    expect(exact).toHaveBeenCalled();
  });

  it("only consults the exact predicate inside the cutoff band", () => {
    const station: GeoCoordinate = [37.5002, 126.95];
    const geometry = geometryFor(straight, { stop: station }, ["stop"]);
    const distance = vi.fn(leafletEarthDistanceMeters);
    expect(stationNearProgress(geometry, 0.5, distance)).toBe(true);
    expect(distance).not.toHaveBeenCalled();
    expect(stationNearProgress(geometry, 0.1, distance)).toBe(false);
    expect(distance).not.toHaveBeenCalled();
  });

  it("still stops at a repeated station on an out-and-back run", () => {
    const coordinates: GeoCoordinate[] = [[37.5, 126.9], [37.5, 126.92], [37.5, 126.94], [37.5, 126.92], [37.5, 126.9]];
    const station: GeoCoordinate = [37.5002, 126.92];
    const geometry = geometryFor(coordinates, { middle: station }, ["middle"]);
    const leg = distanceMeters(coordinates[0], coordinates[1]);
    for (const visitAlong of [leg, leg * 3]) {
      const progress = visitAlong / geometry.totalMeters;
      expect(distanceMeters(pointAtProgress(geometry, progress), station)).toBeLessThan(30);
      expect(stationNearProgress(geometry, progress)).toBe(true);
    }
    expect(stationNearProgress(geometry, 0.5)).toBe(false);
  });

  it("collapses a station on a shared vertex into one along-path window", () => {
    const coordinates: GeoCoordinate[] = [[37.5, 126.9], [37.52, 126.95], [37.54, 127.0]];
    const geometry = geometryFor(coordinates, { vertex: [37.52, 126.95] }, ["vertex"]);
    expect(geometry.stopWindows).toHaveLength(1);
    const vertexAlong = distanceMeters(coordinates[0], coordinates[1]);
    const window = geometry.stopWindows[0];
    expect(window.startAlongMeters).toBeLessThanOrEqual(vertexAlong);
    expect(window.endAlongMeters).toBeGreaterThanOrEqual(vertexAlong);
    expect(stationNearProgress(geometry, vertexAlong / geometry.totalMeters)).toBe(true);
    expect(stationNearProgress(geometry, 0.2)).toBe(false);
  });

  it("treats a closed loop as one continuous path", () => {
    const coordinates: GeoCoordinate[] = [[37.5, 126.9], [37.5, 126.95], [37.505, 126.95], [37.5, 126.9]];
    const station: GeoCoordinate = [37.5002, 126.95];
    const geometry = geometryFor(coordinates, { corner: station }, ["corner"]);
    const cornerAlong = distanceMeters(coordinates[0], coordinates[1]);
    const cornerProgress = cornerAlong / geometry.totalMeters;
    expect(distanceMeters(pointAtProgress(geometry, cornerProgress), station)).toBeLessThan(30);
    expect(stationNearProgress(geometry, cornerProgress)).toBe(true);
    expect(stationNearProgress(geometry, 0)).toBe(false);
    expect(pointAtProgress(geometry, 0)).toEqual(pointAtProgress(geometry, 1));
  });

  it("skips stations that are off the path entirely", () => {
    const geometry = geometryFor(straight, { elsewhere: [37.6, 127.4] }, ["elsewhere", "missing"]);
    expect(geometry.stopWindows).toEqual([]);
    expect(stationNearProgress(geometry, 0.5)).toBe(false);
  });

  it("keeps the warm proximity check free of per-station trigonometry", () => {
    const stations = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [
      `s${index}`,
      [37.5 + (index % 2 === 0 ? 0.0002 : 0.4), 126.9 + index * 0.003] as GeoCoordinate,
    ]));
    const geometry = geometryFor(straight, stations, Object.keys(stations));
    const cosine = vi.spyOn(Math, "cos");
    const sine = vi.spyOn(Math, "sin");
    try {
      for (const progress of [0.1, 0.5, 0.9]) stationNearProgress(geometry, progress);
      // One train unit vector per call (two cosines, two sines), independent of the station count.
      expect(cosine.mock.calls.length + sine.mock.calls.length).toBe(12);
    } finally {
      cosine.mockRestore();
      sine.mockRestore();
    }
  });
});

describe("train path geometry cache", () => {
  it("reuses the cached geometry while the path, stops and stations are unchanged", () => {
    const stops = ["s"];
    const stationPositions = new Map<string, GeoCoordinate>([["s", [37.5002, 126.95]]]);
    const stations: GeoCoordinate[] = [[37.5002, 126.95]];
    const cache = new TrainPathGeometryCache();
    const request = {
      serviceId: "service",
      coordinates: straight,
      stopStationIds: stops,
      stationsToken: stations,
      resolveStationPosition: (stationId: string) => stationPositions.get(stationId),
    };
    const first = cache.get(request);
    const second = cache.get({ ...request, stopStationIds: [...stops] });
    expect(second).toBe(first);
    expect(cache.size).toBe(1);
    expect(stationNearProgress(second, 0.5)).toBe(true);
  });

  it("rebuilds after a route edit and after a stop edit", () => {
    const stationPositions = new Map<string, GeoCoordinate>([["s", [37.5002, 126.95]]]);
    const stations: GeoCoordinate[] = [[37.5002, 126.95]];
    const cache = new TrainPathGeometryCache();
    const first = cache.get({
      serviceId: "service",
      coordinates: straight,
      stopStationIds: ["s"],
      stationsToken: stations,
      resolveStationPosition: (stationId: string) => stationPositions.get(stationId),
    });
    const movedPath: GeoCoordinate[] = [[37.5, 126.9], [37.5, 127.0]];
    const edited = cache.get({
      serviceId: "service",
      coordinates: movedPath,
      stopStationIds: ["s"],
      stationsToken: stations,
      resolveStationPosition: (stationId: string) => stationPositions.get(stationId),
    });
    expect(edited).not.toBe(first);

    const withoutStops = cache.get({
      serviceId: "service",
      coordinates: movedPath,
      stopStationIds: [],
      stationsToken: stations,
      resolveStationPosition: (stationId: string) => stationPositions.get(stationId),
    });
    expect(withoutStops.stopWindows).toEqual([]);
    expect(stationNearProgress(withoutStops, 0.5)).toBe(false);
  });

  it("rebuilds after a station move and can be invalidated explicitly", () => {
    const stationPositions = new Map<string, GeoCoordinate>([["s", [37.5002, 126.95]]]);
    const cache = new TrainPathGeometryCache();
    const build = (stations: GeoCoordinate[]) => cache.get({
      serviceId: "service",
      coordinates: straight,
      stopStationIds: ["s"],
      stationsToken: stations,
      resolveStationPosition: (stationId: string) => stationPositions.get(stationId),
    });

    expect(stationNearProgress(build([[37.5002, 126.95]]), 0.5)).toBe(true);
    stationPositions.set("s", [37.501, 126.95]);
    const movedStations = build([[37.501, 126.95]]);
    expect(stationNearProgress(movedStations, 0.5)).toBe(false);

    cache.invalidate();
    expect(cache.size).toBe(0);
    expect(stationNearProgress(build([[37.501, 126.95]]), 0.5)).toBe(false);
  });
});

describe("cached service path length", () => {
  it("reports the same spherical length as the uncached polyline walk", () => {
    const path: GeoCoordinate[] = [[37.5, 126.9], [37.51, 126.95], [37.5, 127.0]];
    expect(cachedPolylineLengthMeters(path)).toBe(polylineLengthMeters(path));
  });

  it("computes once per path array and recomputes for a replaced path", () => {
    const path: GeoCoordinate[] = [[37.5, 126.9], [37.5, 127.0]];
    const original = cachedPolylineLengthMeters(path);
    expect(cachedPolylineLengthMeters(path)).toBe(original);

    // Service paths are replaced, never mutated: the array identity is the geometry version,
    // so an edited path shipped as a new array must produce the new length.
    const extended: GeoCoordinate[] = [[37.5, 126.9], [37.5, 127.0], [37.5, 127.1]];
    expect(cachedPolylineLengthMeters(extended)).toBeGreaterThan(original);
    expect(cachedPolylineLengthMeters(extended)).toBe(polylineLengthMeters(extended));
    expect(cachedPolylineLengthMeters(path)).toBe(original);
  });
});
