import type { ConstructionRenderEntity } from "./constructionRenderer.ts";
import { assignedDepotSets } from "../domain/depotStatus.ts";
import { clampAssignedSets, nearestPointOnPath, polygonCenter } from "./depotGeometry.ts";
import type { DepotRenderEntity } from "./depotRenderer.ts";

type DepotSource = {
  id: string;
  name: string;
  polygon: Array<[number, number]>;
  capacity: number;
  connectedRouteIds: string[];
};

type DepotRouteSource = {
  id: string;
  color: string;
  coordinates: ReadonlyArray<[number, number]>;
};

type DepotProjectSource = {
  depotIds: readonly string[];
  status: string;
  elapsedDays: number;
  durationDays: number;
  delayDays: number;
};

type ConstructionProjectSource = {
  id: string;
  status: string;
  coordinates: Array<[number, number]>;
  elapsedDays: number;
  durationDays: number;
  delayDays: number;
  kind: string;
};

export function buildDepotRenderEntities(
  depots: readonly DepotSource[],
  options: {
    selectedId?: string;
    selectedDepotId?: string | null;
    isOperational(id: string): boolean;
    routes: readonly DepotRouteSource[];
    stations?: ReadonlyArray<{ position: [number, number]; connectedRouteIds: readonly string[] }>;
    fleets: ReadonlyArray<{ routeId: string; sets: number }>;
    projects: readonly DepotProjectSource[];
  },
): DepotRenderEntity[] {
  const pathKeys = new Map<string, number>();
  const pathKey = (route: DepotRouteSource) => {
    let key = pathKeys.get(route.id);
    if (key === undefined) {
      key = route.coordinates.length;
      for (const c of route.coordinates) key = (key * 31 + c[0] * 1e5 + c[1] * 1e5) % 1e12;
      pathKeys.set(route.id, key);
    }
    return key;
  };
  return depots.map((depot) => {
    const operational = options.isOperational(depot.id);
    const link = nearestConnectedRoute(depot, options.routes);
    const routePaths = options.routes.filter((route) => depot.connectedRouteIds.includes(route.id));
    const stationPoints = (options.stations ?? []).filter((station) => station.connectedRouteIds.some((id) => depot.connectedRouteIds.includes(id))).map((station) => station.position);
    const project = operational ? undefined : options.projects.find((item) => item.depotIds.includes(depot.id) && item.status !== "operating");
    return {
      id: depot.id,
      name: depot.name,
      polygon: depot.polygon,
      selected: depot.id === options.selectedId || depot.id === options.selectedDepotId,
      operational,
      connected: depot.connectedRouteIds.length > 0,
      capacity: depot.capacity,
      assigned: clampAssignedSets(assignedDepotSets(depot, options.fleets), depot.capacity),
      routeColor: link?.color ?? null,
      routePoint: link?.point ?? null,
      routePaths: routePaths.map((route) => route.coordinates),
      stationPoints,
      geometryKey: `${routePaths.map(pathKey).join(",")}|${stationPoints.length}:${stationPoints.reduce((sum, p) => (sum * 31 + p[0] * 1e5 + p[1] * 1e5) % 1e12, 0)}`,
      progress: project ? constructionProgress(project) : null,
    };
  });
}

function nearestConnectedRoute(depot: DepotSource, routes: readonly DepotRouteSource[]) {
  if (depot.polygon.length === 0) return null;
  const center = polygonCenter(depot.polygon);
  let best: { color: string; point: [number, number]; distanceM: number } | null = null;
  for (const route of routes) {
    if (!depot.connectedRouteIds.includes(route.id)) continue;
    const nearest = nearestPointOnPath(route.coordinates, center);
    if (nearest && (!best || nearest.distanceM < best.distanceM)) best = { color: route.color, point: nearest.point, distanceM: nearest.distanceM };
  }
  return best;
}

function constructionProgress(project: Omit<DepotProjectSource, "depotIds">) {
  return project.status === "opening-ready"
    ? 1
    : clamp(project.elapsedDays / Math.max(1, project.durationDays + project.delayDays), 0, 1);
}

export function buildConstructionRenderEntities(
  projects: readonly ConstructionProjectSource[],
): ConstructionRenderEntity[] {
  return projects
    .filter((project) => project.status !== "operating" && project.coordinates.length >= 2)
    .map((project) => ({
      id: project.id,
      points: project.coordinates,
      progress: constructionProgress(project),
      ready: project.status === "opening-ready",
      affected: project.kind === "repair" || project.kind === "edit",
    }));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
