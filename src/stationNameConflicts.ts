export interface StationNamePeer {
  id: string;
  name: string;
  position: [number, number];
  connectedRouteIds: string[];
  transferGroupId?: string;
}

/** 같은 이름을 '주변'으로 보는 거리. 자동 이름이 같은 구역으로 보던 기준(650m)과 같다. */
export const stationSameNameRadiusM = 650;

export type StationDistance = (a: [number, number], b: [number, number]) => number;

export interface SameNameNeighbor extends StationNamePeer {
  distanceM: number;
}

/**
 * 이름이 같은 주변 역을 가까운 순서로 돌려준다. 자기 자신과 이미 같은 환승역으로 묶인 역은 뺀다.
 */
export function findSameNameNeighbors(input: {
  stationId: string;
  name: string;
  position: [number, number];
  transferGroupId?: string;
  peers: readonly StationNamePeer[];
  distance: StationDistance;
  radiusM?: number;
}): SameNameNeighbor[] {
  const name = input.name.trim();
  if (!name) return [];
  const radiusM = input.radiusM ?? stationSameNameRadiusM;
  return input.peers
    .filter((peer) => peer.id !== input.stationId && peer.name.trim() === name)
    .filter((peer) => !input.transferGroupId || peer.transferGroupId !== input.transferGroupId)
    .map((peer) => ({ ...peer, distanceM: input.distance(input.position, peer.position) }))
    .filter((peer) => peer.distanceM <= radiusM)
    .sort((a, b) => a.distanceM - b.distanceM);
}

/**
 * 자동 이름 후보 중 주변 역이 아직 쓰지 않는 첫 이름. 모두 쓰이고 있으면 null.
 * 후보 순서(가까운·우선순위 높은 순)를 그대로 따른다.
 */
export function pickAvailableStationName(input: {
  candidates: readonly string[];
  stationId?: string;
  position: [number, number];
  peers: readonly StationNamePeer[];
  distance: StationDistance;
  radiusM?: number;
}): string | null {
  const radiusM = input.radiusM ?? stationSameNameRadiusM;
  const taken = new Set(
    input.peers
      .filter((peer) => peer.id !== input.stationId)
      .filter((peer) => input.distance(input.position, peer.position) <= radiusM)
      .map((peer) => peer.name.trim()),
  );
  for (const candidate of input.candidates) {
    const name = candidate.trim();
    if (name && !taken.has(name)) return name;
  }
  return null;
}

export type StationNameConflictModel = {
  /** 같은 이름의 역이 있다는 경고 한 줄(곳 수·가장 가까운 거리) */
  title: string;
  /** 그 역의 노선과 이름 */
  detail: string;
  /** 환승역으로 묶을 상대 역 */
  targetStationId: string;
  canTransfer: boolean;
  /** 묶을 수 없을 때의 이유 */
  reason?: string;
};

/** 같은 이름을 쓰는 주변 역이 있으면 역 정보 창에서 고를 선택지로 알린다. */
export function describeStationNameConflict(input: {
  station: StationNamePeer;
  peers: readonly StationNamePeer[];
  routes: readonly { id: string; name: string }[];
  distance: StationDistance;
  radiusM?: number;
}): StationNameConflictModel | null {
  const neighbors = findSameNameNeighbors({
    stationId: input.station.id,
    name: input.station.name,
    position: input.station.position,
    transferGroupId: input.station.transferGroupId,
    peers: input.peers,
    distance: input.distance,
    radiusM: input.radiusM,
  });
  const nearest = neighbors[0];
  if (!nearest) return null;
  const routeNames = Array.from(new Set(nearest.connectedRouteIds))
    .map((routeId) => input.routes.find((route) => route.id === routeId)?.name)
    .filter((name): name is string => Boolean(name));
  const connectedLineCount = new Set([...input.station.connectedRouteIds, ...nearest.connectedRouteIds]).size;
  const canTransfer = connectedLineCount > 1 && !input.station.transferGroupId && !nearest.transferGroupId;
  return {
    title: `같은 이름의 역이 근처에 ${neighbors.length}곳 있습니다 · 가장 가까운 역 ${Math.max(1, Math.round(nearest.distanceM))}m`,
    detail: [...routeNames, `${nearest.name}역`].join(" · "),
    targetStationId: nearest.id,
    canTransfer,
    reason: canTransfer
      ? undefined
      : connectedLineCount <= 1
        ? "두 역이 같은 노선만 지나가 환승역으로 묶을 수 없습니다."
        : "이미 다른 역과 환승으로 묶여 있습니다.",
  };
}
