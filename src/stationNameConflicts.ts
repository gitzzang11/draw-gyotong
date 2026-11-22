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
