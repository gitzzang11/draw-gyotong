import type { ConnectionBlueprint } from "../routeBlueprints.ts";
import type { ConstructionPlan, PlannedRoute } from "./constructionTypes.ts";

/**
 * 기획안은 노선 하나당 하나(운영 노선의 연장·지선은 그 운영 노선의 기획안).
 * lineKeyOf는 노선이 속한 묶음 열쇠(예: "actual:route-1", "planned:planned-route-3")를 돌려준다.
 */
export type PlanLineKeyOf = (route: PlannedRoute, plan: ConstructionPlan) => string;

/** 기본 이름("계획 3", "계획")이면 노선명으로 자동 이름을 붙여도 되는 기획안이다. */
export function isDefaultPlanName(name: string) {
  return /^계획(?: \d+)?$/.test(name.trim());
}

/** 기획안의 노선 묶음 열쇠를 처음 나온 순서대로 */
export function planLineKeys(plan: ConstructionPlan, lineKeyOf: PlanLineKeyOf) {
  return [...new Set(plan.routes.map((route) => lineKeyOf(route, plan)))];
}

/**
 * 여러 노선이 섞인 기획안을 노선마다 하나로 나눈다.
 * 이미 착공했거나(완공 구간·공사가 가리키는 기획안) 진행 중인 연결 설계가 있으면 공사 기록이 어긋나지 않게 그대로 둔다.
 * 첫 노선은 원래 기획안 id를 이어받고, 역·기지·환승·연결은 붙은 노선의 기획안으로 따라간다.
 * 두 노선을 잇는 연결·환승이 있으면 한 기획안에서 떼어 낼 수 없으므로 나누지 않는다.
 */
export function splitPlanByLine(
  plan: ConstructionPlan,
  options: { lineKeyOf: PlanLineKeyOf; createId(prefix: string): string; locked?: boolean },
): ConstructionPlan[] {
  const keys = planLineKeys(plan, options.lineKeyOf);
  if (keys.length <= 1 || options.locked) return [plan];
  if (plan.routes.some((route) => route.completedSegmentIds.length > 0 || route.actualRouteId)) return [plan];
  if ((plan.connections ?? []).some((connection) => connection.status !== "draft" && connection.status !== "approved")) return [plan];
  const keyOfRoute = new Map(plan.routes.map((route) => [route.id, options.lineKeyOf(route, plan)]));
  const firstKey = keys[0];
  const keyOfPlannedIds = (ids: readonly string[] | undefined) => ids?.map((id) => keyOfRoute.get(id)).find(Boolean);
  const keyOfLine = (lineId: string | undefined) => lineId
    ? keyOfRoute.get(lineId) ?? keys.find((key) => key.slice(key.indexOf(":") + 1) === lineId)
    : undefined;
  const stationOwnKey = new Map(plan.stations.map((station) => [station.id, keyOfPlannedIds(station.plannedRouteIds)]));
  const connectionKeys = (connection: ConnectionBlueprint) => [
    keyOfRoute.get(connection.sourceEntityId) ?? stationOwnKey.get(connection.sourceEntityId) ?? keyOfLine(connection.sourceLineId),
    keyOfRoute.get(connection.targetEntityId) ?? stationOwnKey.get(connection.targetEntityId) ?? keyOfLine(connection.targetLineId),
  ];
  const spansLines = (ends: Array<string | undefined>) => new Set(ends.filter(Boolean)).size > 1;
  if ((plan.connections ?? []).some((connection) => spansLines(connectionKeys(connection)))) return [plan];
  if (plan.transfers.some((transfer) => spansLines(transfer.stationIds.map((id) => stationOwnKey.get(id))))) return [plan];
  const stationKey = new Map(plan.stations.map((station) => [station.id, keyOfPlannedIds(station.plannedRouteIds) ?? firstKey]));
  const autoName = plan.autoName ?? isDefaultPlanName(plan.name);
  return keys.map((key, index) => ({
    ...plan,
    id: index === 0 ? plan.id : options.createId("plan"),
    name: plan.name,
    autoName: index === 0 ? autoName : true,
    notes: index === 0 ? plan.notes : "",
    routes: plan.routes.filter((route) => keyOfRoute.get(route.id) === key),
    stations: plan.stations.filter((station) => stationKey.get(station.id) === key),
    depots: plan.depots.filter((depot) => (keyOfPlannedIds(depot.connectedPlannedRouteIds) ?? firstKey) === key),
    transfers: plan.transfers.filter((transfer) => (transfer.stationIds.map((id) => stationKey.get(id)).find(Boolean) ?? firstKey) === key),
    connections: (plan.connections ?? []).filter((connection) => (connectionKeys(connection).find(Boolean) ?? firstKey) === key),
    junctions: index === 0 ? plan.junctions : [],
    routePlanningDrafts: index === 0 ? plan.routePlanningDrafts : [],
  }));
}

export interface PlanLineSummary {
  /** 차종 이름들(예: ["중전철"]) */
  trainTypes: string[];
  /** 신설·연장·지선 */
  kinds: string[];
  totalKm: number;
  remainingKm: number;
  stationCount: number;
  segmentCount: number;
}

const kindLabels: Record<NonNullable<PlannedRoute["operationKind"]>, string> = { "new-line": "신설", extension: "연장", branch: "지선" };

/** 기획안 노선의 전체 길이와 아직 짓지 않은 길이(km) */
export function planRouteLengths(plan: ConstructionPlan) {
  let totalKm = 0;
  let remainingKm = 0;
  for (const route of plan.routes) {
    for (const segment of route.segments) {
      totalKm += segment.lengthKm;
      if (!route.completedSegmentIds.includes(segment.id)) remainingKm += segment.lengthKm;
    }
  }
  return { totalKm, remainingKm };
}

/** 기획안 노선 정보(차종·종류·길이·역 수) */
export function summarizePlanLine(plan: ConstructionPlan, trainLabel: (route: PlannedRoute) => string): PlanLineSummary {
  const { totalKm, remainingKm } = planRouteLengths(plan);
  return {
    trainTypes: [...new Set(plan.routes.map(trainLabel))],
    kinds: [...new Set(plan.routes.map((route) => kindLabels[route.operationKind ?? "new-line"]))],
    totalKm,
    remainingKm,
    stationCount: plan.stations.length,
    segmentCount: plan.routes.reduce((sum, route) => sum + route.segments.length, 0),
  };
}
