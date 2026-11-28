/**
 * 노선도 운영 정보(혼잡·수요)를 화면 데이터로 바꾸는 순수 계산.
 *
 * 게임 상태의 실제 값만 쓴다. 혼잡 구간은 실제 역 id를 노선도의 논리 역(환승 묶음)으로
 * 옮겨 선 굵기·순위 목록이 같은 구간을 가리키게 한다. 수요는 환승 묶음에 속한 역들의
 * StationDemandState를 합산한다.
 */
import type { SegmentCongestion } from "../congestion.ts";
import type { StationDemandState } from "../demandModel.ts";
import type { DiagramNode } from "./schematicDialogController.ts";

export type CongestionRankItem = {
  key: string;
  routeId: string;
  fromNodeId: string;
  toNodeId: string;
  fromName: string;
  toName: string;
  crowding: number;
};

export type CongestionModel = {
  /** 선로 한 구간(논리 역 쌍)의 최고 혼잡도. 키는 정렬한 `a|b`. */
  edgeCrowding: Map<string, number>;
  /** 노선별 최고 혼잡도(칩 상태 문구). */
  routePeak: Map<string, number>;
  /** 혼잡한 구간 순위(방향별, 같은 구간은 최고값 하나). */
  ranked: CongestionRankItem[];
};

export type DiagramStationDemandInput = Pick<
  StationDemandState,
  "stationId" | "realizedDemand" | "previousRealizedDemand" | "potentialDemand" | "trend"
>;

export type DiagramStationDemandSummary = {
  demand: number;
  previousDemand: number;
  potentialDemand: number;
  trend: StationDemandState["trend"];
  /** 지난 집계 대비 증감률(%). 비교할 이전 값이 없으면 null */
  trendPercent: number | null;
  /** 수요 확보율 0~1 */
  captureRate: number;
};

export function diagramEdgeKey(left: string, right: string) {
  return left < right ? `${left}|${right}` : `${right}|${left}`;
}

type CongestionNode = Pick<DiagramNode, "id" | "sourceStationIds" | "station">;
type CongestionPath = { route: { id: string }; stationIds: readonly string[] };

/**
 * 혼잡 구간을 노선도에 그려지는 역-역 구간으로 옮긴다.
 *
 * 급행처럼 정차역을 건너뛴 구간(A→C)은 같은 노선 경로의 연속 구간(A→B, B→C)에 나눠 얹는다.
 * 한 구간에 여러 계통이 겹치면 최댓값을 쓴다. 각 계통의 혼잡도는 그 계통의 정원 대비 비율이라
 * 합하면 같은 승객과 용량을 두 번 세게 되고, 최댓값은 어느 한 계통도 넘지 않은 상태를 그대로 보여 준다.
 */
export function buildCongestionModel(
  segments: readonly SegmentCongestion[],
  nodes: Iterable<CongestionNode>,
  paths: readonly CongestionPath[] = [],
): CongestionModel {
  const nodeByStationId = new Map<string, CongestionNode>();
  const nodeById = new Map<string, CongestionNode>();
  for (const node of nodes) {
    nodeById.set(node.id, node);
    for (const stationId of node.sourceStationIds) nodeByStationId.set(stationId, node);
  }
  const edgeCrowding = new Map<string, number>();
  const routePeak = new Map<string, number>();
  const ranked = new Map<string, CongestionRankItem>();
  const addEdge = (left: string, right: string, crowding: number) => {
    if (left === right) return;
    const edge = diagramEdgeKey(left, right);
    edgeCrowding.set(edge, Math.max(edgeCrowding.get(edge) ?? 0, crowding));
  };
  for (const segment of segments) {
    const from = nodeByStationId.get(segment.fromStationId) ?? nodeById.get(segment.fromStationId);
    const to = nodeByStationId.get(segment.toStationId) ?? nodeById.get(segment.toStationId);
    if (!from || !to || from.id === to.id) continue;
    // 같은 노선의 경로에서 두 역 사이를 찾아, 그 사이의 연속 역 구간마다 혼잡도를 얹는다.
    let distributed = false;
    for (const path of paths) {
      if (path.route.id !== segment.routeId) continue;
      const fromIndex = path.stationIds.indexOf(from.id);
      const toIndex = path.stationIds.indexOf(to.id);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) continue;
      const start = Math.min(fromIndex, toIndex);
      const end = Math.max(fromIndex, toIndex);
      for (let index = start; index < end; index += 1) {
        addEdge(path.stationIds[index], path.stationIds[index + 1], segment.crowding);
      }
      distributed = true;
      break;
    }
    if (!distributed) addEdge(from.id, to.id, segment.crowding);
    routePeak.set(segment.routeId, Math.max(routePeak.get(segment.routeId) ?? 0, segment.crowding));
    const key = `${segment.routeId}|${from.id}|${to.id}`;
    const previous = ranked.get(key);
    if (!previous || segment.crowding > previous.crowding) {
      ranked.set(key, {
        key,
        routeId: segment.routeId,
        fromNodeId: from.id,
        toNodeId: to.id,
        fromName: from.station?.name ?? from.id,
        toName: to.station?.name ?? to.id,
        crowding: segment.crowding,
      });
    }
  }
  return {
    edgeCrowding,
    routePeak,
    ranked: [...ranked.values()].sort((left, right) => right.crowding - left.crowding || left.key.localeCompare(right.key)),
  };
}

export function summarizeStationDemand(
  states: readonly DiagramStationDemandInput[],
  stationIds: readonly string[],
): DiagramStationDemandSummary | null {
  const wanted = new Set(stationIds);
  const matched = states.filter((state) => wanted.has(state.stationId));
  if (matched.length === 0) return null;
  const demand = matched.reduce((sum, state) => sum + state.realizedDemand, 0);
  const previousDemand = matched.reduce((sum, state) => sum + state.previousRealizedDemand, 0);
  const potentialDemand = matched.reduce((sum, state) => sum + state.potentialDemand, 0);
  const difference = demand - previousDemand;
  const threshold = Math.max(10, previousDemand * 0.003);
  const trend: StationDemandState["trend"] =
    difference > threshold ? "rising" : difference < -threshold ? "falling" : "stable";
  const trendPercent = previousDemand > 0 ? (difference / previousDemand) * 100 : null;
  return {
    demand,
    previousDemand,
    potentialDemand,
    trend,
    trendPercent,
    captureRate: potentialDemand > 0 ? demand / potentialDemand : 0,
  };
}

/** 혼잡도는 100%를 넘으면 정원 초과다. 무한대(용량 없음)도 같은 표기로 다룬다. */
export function formatCrowding(crowding: number) {
  if (!Number.isFinite(crowding)) return "한계 초과";
  return `${Math.round(crowding * 100)}%`;
}
