import type { ConstructionPlan } from "./constructionTypes.ts";
import { regionAccessViolation, type RegionAccessViolation } from "./regions.ts";

export type PlanConversionSelection = Array<{ kind: string; assetId: string; routeId: string }>;

/**
 * 계획 전환에서 실제로 지어질 선로·역·기지·연결 공사의 형상을 모아
 * 현재 보유 지역 밖을 지나는지 검사한다. 계획 자체를 가져오는 것은 막지 않는다.
 */
export function planConversionRegionViolation(
  cityId: string,
  plan: ConstructionPlan,
  selection: PlanConversionSelection,
  ownedRegionIds: readonly string[],
): RegionAccessViolation {
  const polylines: Array<Array<[number, number]>> = [];
  const points: Array<[number, number]> = [];
  const polygons: Array<Array<[number, number]>> = [];
  const routeById = new Map(plan.routes.map((route) => [route.id, route]));
  const stationById = new Map(plan.stations.map((station) => [station.id, station]));
  const selectedSegmentsByRoute = new Map<string, Set<string>>();
  for (const entry of selection) {
    if (entry.kind !== "segment") continue;
    const selected = selectedSegmentsByRoute.get(entry.routeId) ?? new Set<string>();
    selected.add(entry.assetId);
    selectedSegmentsByRoute.set(entry.routeId, selected);
  }
  for (const entry of selection) {
    if (entry.kind === "segment") {
      const segment = routeById.get(entry.routeId)?.segments.find((item) => item.id === entry.assetId);
      if (segment && segment.coordinates.length >= 2) {
        polylines.push(segment.coordinates.map(([lat, lng]) => [lat, lng]));
      }
    } else if (entry.kind === "station") {
      const station = stationById.get(entry.assetId);
      if (station) points.push([...station.position]);
    } else if (entry.kind === "depot") {
      const depot = plan.depots.find((item) => item.id === entry.assetId);
      if (depot && depot.polygon.length >= 3) polygons.push(depot.polygon.map(([lat, lng]) => [lat, lng]));
    } else if (entry.kind === "connection") {
      const connection = plan.connections?.find((item) => item.id === entry.assetId);
      if (connection?.coordinates && connection.coordinates.length >= 2) {
        polylines.push(connection.coordinates.map((point) => [point.lat, point.lng]));
      }
    } else if (entry.kind === "transfer") {
      const transfer = (plan.transfers ?? []).find((item) => item.id === entry.assetId);
      for (const stationId of transfer?.stationIds ?? []) {
        const station = stationById.get(stationId);
        if (station) points.push([...station.position]);
      }
    }
  }
  // 분기·연장은 선택한 구간 전체가 실제 경로가 된다. 구간 좌표 사이의 틈까지 놓치지 않게 전체 경로도 본다.
  for (const [routeId, selected] of selectedSegmentsByRoute) {
    const route = routeById.get(routeId);
    if (!route || route.coordinates.length < 2) continue;
    if (route.segments.every((segment) => selected.has(segment.id))) {
      polylines.push(route.coordinates.map(([lat, lng]) => [lat, lng]));
    }
  }
  return regionAccessViolation(cityId, ownedRegionIds, { polylines, points, polygons });
}
