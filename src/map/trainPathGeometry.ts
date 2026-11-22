import { distanceMeters, polylineLengthMeters, type GeoCoordinate } from "../geometry/constructionGeometry.ts";

type UnitVector = { x: number; y: number; z: number };

/**
 * Along-path interval that can contain a train inside the proximity radius of a stop
 * station. It is a superset of the true set (latitude lower bound), the exact chord test
 * decides membership.
 */
export type TrainStopWindow = {
  stationId: string;
  startAlongMeters: number;
  endAlongMeters: number;
  position: GeoCoordinate;
  /** Unit vector of the station, so membership needs no trigonometric call per station pair. */
  unit: UnitVector;
};

export type TrainPathGeometry = {
  points: GeoCoordinate[];
  cumulativeMeters: number[];
  totalMeters: number;
  proximityMeters: number;
  /** Squared 3D chord of the proximity radius, monotone in the spherical distance the map measures. */
  proximityChordSquared: number;
  /** At or below this squared chord the train is inside the radius by more than the cutoff band. */
  definiteInsideChordSquared: number;
  /** At or above this squared chord the train is outside the radius by more than the cutoff band. */
  definiteOutsideChordSquared: number;
  stopWindows: TrainStopWindow[];
};

/** The map's own spherical distance, used only to settle the floating-point cutoff band. */
export type TrainStationDistanceMeters = (from: GeoCoordinate, to: GeoCoordinate) => number;

/** Distance under which the map draws a train as stopped at a station. */
export const TRAIN_STATION_PROXIMITY_METERS = 35;

/**
 * Width of the band around the radius where the exact map predicate decides instead of the chord.
 *
 * Both formulations are the same spherical rule, but the chord is built from unit-vector
 * components that are ~1e-6 rad apart, so the ~1e-16 rounding of each sine/cosine becomes
 * ~1e-10 relative, i.e. a few nanometres on 35 m (a reviewer case lands 6.01e-10 m above the
 * radius while its chord compares as inside). One micrometre is >=100x that disagreement and
 * still far below anything the renderer can show, so the band only ever mirrors the map.
 */
const CUTOFF_BAND_METERS = 1e-6;

const earthRadiusMeters = 6_371_000;

function radians(value: number) {
  return (value * Math.PI) / 180;
}

/** Position on the sphere, the basis of the exact chord comparison. */
function unitVector([latitude, longitude]: GeoCoordinate): UnitVector {
  const latitudeRadians = radians(latitude);
  const longitudeRadians = radians(longitude);
  const ring = Math.cos(latitudeRadians);
  return { x: ring * Math.cos(longitudeRadians), y: ring * Math.sin(longitudeRadians), z: Math.sin(latitudeRadians) };
}

/**
 * Segment-local share of the train path whose latitude is within `latitudeDelta` of the
 * station. Latitude is linear in the interpolated path position, so this is exact.
 */
function latitudeInterval(startLatitude: number, endLatitude: number, stationLatitude: number, latitudeDelta: number) {
  const lowest = stationLatitude - latitudeDelta;
  const highest = stationLatitude + latitudeDelta;
  const span = endLatitude - startLatitude;
  if (span === 0) return startLatitude >= lowest && startLatitude <= highest ? { from: 0, to: 1 } : null;
  const first = (lowest - startLatitude) / span;
  const second = (highest - startLatitude) / span;
  const from = Math.max(0, Math.min(first, second));
  const to = Math.min(1, Math.max(first, second));
  return from <= to ? { from, to } : null;
}

function mergeAlongIntervals(intervals: Array<{ start: number; end: number }>) {
  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of [...intervals].sort((left, right) => left.start - right.start)) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end + 1e-6) last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

/**
 * Precomputes cumulative segment lengths and, per stop station, the along-path windows that
 * can be inside the proximity radius plus the station's unit vector. Positions stay O(log n)
 * and proximity becomes an O(1) range check plus an exact squared-chord check, so no
 * spherical distance is measured per train and station on every frame.
 */
export function buildTrainPathGeometry(
  coordinates: readonly GeoCoordinate[],
  stationPositions: ReadonlyMap<string, GeoCoordinate>,
  stopStationIds: readonly string[],
  proximityMeters = TRAIN_STATION_PROXIMITY_METERS,
): TrainPathGeometry {
  const points = coordinates.map(([latitude, longitude]) => [latitude, longitude] as GeoCoordinate);
  const cumulativeMeters: number[] = points.length > 0 ? [0] : [];
  for (let index = 1; index < points.length; index += 1) {
    cumulativeMeters.push(cumulativeMeters[index - 1] + distanceMeters(points[index - 1], points[index]));
  }
  const totalMeters = cumulativeMeters.at(-1) ?? 0;
  const proximityRadians = proximityMeters / earthRadiusMeters;
  const proximityChordSquared = 4 * Math.sin(proximityRadians / 2) ** 2;
  const insideRadians = Math.max(0, proximityMeters - CUTOFF_BAND_METERS) / earthRadiusMeters;
  const outsideRadians = (proximityMeters + CUTOFF_BAND_METERS) / earthRadiusMeters;
  const definiteInsideChordSquared = 4 * Math.sin(insideRadians / 2) ** 2;
  const definiteOutsideChordSquared = 4 * Math.sin(outsideRadians / 2) ** 2;
  // The great-circle distance is never shorter than the meridional arc R·|Δφ|, so a train
  // outside this latitude window is provably outside the radius. The padding only widens
  // the window; the chord test below still decides every candidate exactly.
  const latitudeWindowDegrees = ((proximityRadians * 180) / Math.PI) * (1 + 1e-9) + 1e-9;
  const stopWindows: TrainStopWindow[] = [];
  const visited = new Set<string>();
  for (const stationId of stopStationIds) {
    if (visited.has(stationId)) continue;
    visited.add(stationId);
    const stationPosition = stationPositions.get(stationId);
    if (!stationPosition) continue;
    const unit = unitVector(stationPosition);
    const intervals: Array<{ start: number; end: number }> = [];
    if (points.length === 1) {
      if (Math.abs(points[0][0] - stationPosition[0]) <= latitudeWindowDegrees) intervals.push({ start: 0, end: 0 });
    }
    for (let index = 1; index < points.length; index += 1) {
      const interval = latitudeInterval(points[index - 1][0], points[index][0], stationPosition[0], latitudeWindowDegrees);
      if (!interval) continue;
      const segmentStart = cumulativeMeters[index - 1];
      const segmentMeters = cumulativeMeters[index] - segmentStart;
      intervals.push({
        start: segmentStart + interval.from * segmentMeters,
        end: segmentStart + interval.to * segmentMeters,
      });
    }
    for (const interval of mergeAlongIntervals(intervals)) {
      stopWindows.push({
        stationId,
        startAlongMeters: interval.start,
        endAlongMeters: interval.end,
        position: stationPosition,
        unit,
      });
    }
  }
  return {
    points,
    cumulativeMeters,
    totalMeters,
    proximityMeters,
    proximityChordSquared,
    definiteInsideChordSquared,
    definiteOutsideChordSquared,
    stopWindows,
  };
}

function pointAtAlongMeters(geometry: TrainPathGeometry, targetMeters: number): GeoCoordinate {
  const { points, cumulativeMeters, totalMeters } = geometry;
  if (points.length === 0) return [0, 0];
  if (points.length === 1 || totalMeters <= 0) return points[0];
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cumulativeMeters[middle] < targetMeters) low = middle + 1;
    else high = middle;
  }
  const index = Math.max(1, low);
  const span = cumulativeMeters[index] - cumulativeMeters[index - 1];
  const ratio = span > 0 ? (targetMeters - cumulativeMeters[index - 1]) / span : 0;
  const start = points[index - 1];
  const end = points[index];
  return [start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio];
}

/** Point at `progress` (0~1) of the path, matching the cumulative lengths used for the stop windows. */
export function pointAtProgress(geometry: TrainPathGeometry, progress: number): GeoCoordinate {
  return pointAtAlongMeters(geometry, Math.max(0, Math.min(1, progress)) * geometry.totalMeters);
}

/**
 * Prior renderer arithmetic for the interpolated train position: segment lengths come from
 * the map's distance function and the target is consumed with a running subtraction, which
 * is what the cutoff decides against. Only reached inside the boundary band.
 */
function priorInterpolatedPosition(
  geometry: TrainPathGeometry,
  progress: number,
  distanceMeters: TrainStationDistanceMeters,
): GeoCoordinate {
  const { points } = geometry;
  if (points.length === 0) return [0, 0];
  if (points.length === 1) return points[0];
  const segmentLengths: number[] = [];
  let totalMeters = 0;
  for (let index = 1; index < points.length; index += 1) {
    const length = distanceMeters(points[index - 1], points[index]);
    segmentLengths.push(length);
    totalMeters += length;
  }
  let targetMeters = totalMeters * Math.max(0, Math.min(1, progress));
  for (let index = 0; index < segmentLengths.length; index += 1) {
    if (targetMeters <= segmentLengths[index]) {
      const ratio = segmentLengths[index] === 0 ? 0 : targetMeters / segmentLengths[index];
      const start = points[index];
      const end = points[index + 1];
      return [start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio];
    }
    targetMeters -= segmentLengths[index];
  }
  return points[points.length - 1];
}

/**
 * True when a train at `progress` is within the proximity radius of a stop station, matching
 * the spherical `map.distance(train, station) <= 35` rule exactly: `|u1 - u2|` is the chord of
 * the same central angle, so comparing its square with the chord of the radius is equivalent.
 * Within `CUTOFF_BAND_METERS` of the radius the chord comparison is only accurate to a few
 * nanometres, so there the injected map predicate settles the cutoff on the prior interpolated
 * position; every other frame keeps the O(1) range/chord path with no per-pair trigonometry.
 */
export function stationNearProgress(
  geometry: TrainPathGeometry,
  progress: number,
  exactDistanceMeters?: TrainStationDistanceMeters,
): boolean {
  if (geometry.stopWindows.length === 0) return false;
  const alongMeters = Math.max(0, Math.min(1, progress)) * geometry.totalMeters;
  let trainUnit: UnitVector | null = null;
  let cutoffPosition: GeoCoordinate | null = null;
  for (const window of geometry.stopWindows) {
    if (alongMeters < window.startAlongMeters || alongMeters > window.endAlongMeters) continue;
    trainUnit ??= unitVector(pointAtAlongMeters(geometry, alongMeters));
    const x = trainUnit.x - window.unit.x;
    const y = trainUnit.y - window.unit.y;
    const z = trainUnit.z - window.unit.z;
    const chordSquared = x * x + y * y + z * z;
    if (chordSquared <= geometry.definiteInsideChordSquared) return true;
    if (chordSquared >= geometry.definiteOutsideChordSquared) continue;
    if (!exactDistanceMeters) {
      if (chordSquared <= geometry.proximityChordSquared) return true;
      continue;
    }
    cutoffPosition ??= priorInterpolatedPosition(geometry, progress, exactDistanceMeters);
    if (exactDistanceMeters(cutoffPosition, window.position) <= geometry.proximityMeters) return true;
  }
  return false;
}

const pathLengthCache = new WeakMap<readonly GeoCoordinate[], number>();

/**
 * Polyline length for the headings and capacities of a service. Service paths are replaced,
 * never mutated, so the array identity is the geometry version and the O(points) spherical
 * scan runs once per route edit instead of once per rendered frame.
 */
export function cachedPolylineLengthMeters(coordinates: readonly GeoCoordinate[]): number {
  const cached = pathLengthCache.get(coordinates);
  if (cached !== undefined) return cached;
  const lengthMeters = polylineLengthMeters(coordinates);
  pathLengthCache.set(coordinates, lengthMeters);
  return lengthMeters;
}

type TrainPathGeometryEntry = {
  coordinates: readonly GeoCoordinate[];
  stopsKey: string;
  stationsToken: unknown;
  geometry: TrainPathGeometry;
};

export type TrainPathGeometryRequest = {
  serviceId: string;
  coordinates: readonly GeoCoordinate[];
  stopStationIds: readonly string[];
  /** Identity of the station geometry the stops were resolved from, e.g. the network station array. */
  stationsToken: unknown;
  resolveStationPosition: (stationId: string) => GeoCoordinate | undefined;
};

/**
 * Per-service cache for the train overlay. An entry is reused while the path array,
 * the stop list and the station geometry token stay identical, so route edits, stop
 * edits and station moves all rebuild it. Call `invalidate` when the network graph is
 * rebuilt to drop entries of removed services.
 */
export class TrainPathGeometryCache {
  private readonly entries = new Map<string, TrainPathGeometryEntry>();

  get size(): number {
    return this.entries.size;
  }

  get(request: TrainPathGeometryRequest): TrainPathGeometry {
    const stopsKey = request.stopStationIds.join("\u0000");
    const cached = this.entries.get(request.serviceId);
    if (
      cached &&
      cached.coordinates === request.coordinates &&
      cached.stationsToken === request.stationsToken &&
      cached.stopsKey === stopsKey
    ) return cached.geometry;

    const stationPositions = new Map<string, GeoCoordinate>();
    for (const stationId of request.stopStationIds) {
      const position = request.resolveStationPosition(stationId);
      if (position) stationPositions.set(stationId, position);
    }
    const geometry = buildTrainPathGeometry(request.coordinates, stationPositions, request.stopStationIds);
    this.entries.set(request.serviceId, {
      coordinates: request.coordinates,
      stopsKey,
      stationsToken: request.stationsToken,
      geometry,
    });
    return geometry;
  }

  invalidate(): void {
    this.entries.clear();
  }
}
