export interface TransferNameMember {
  id: string;
  name: string;
}

/**
 * 환승역은 이름 하나를 쓴다. 이미 같은 이름을 쓰는 역이 여럿이면 그 이름을 남기고,
 * 이름이 모두 다르면 목록에서 앞선 역의 이름으로 정한다.
 */
export function resolveTransferStationName(names: readonly string[]): string {
  const candidates = names.map((name) => name.trim()).filter(Boolean);
  if (candidates.length === 0) return "";
  const counts = new Map<string, number>();
  for (const name of candidates) counts.set(name, (counts.get(name) ?? 0) + 1);
  let resolved = candidates[0];
  for (const name of candidates) {
    if ((counts.get(name) ?? 0) > (counts.get(resolved) ?? 0)) resolved = name;
  }
  return resolved;
}

/**
 * 이름을 저장된 환승 구성 순서(stationIds)대로 세운다. 화면마다 같은 역에서 이름을 세우게 하는 기준이다.
 * 저장된 목록에 없는 역은 뒤에 붙인다.
 */
export function transferStationNamesInOrder(
  members: readonly TransferNameMember[],
  stationIds: readonly string[],
): string[] {
  const nameById = new Map(members.map((member) => [member.id, member.name]));
  const ordered = stationIds
    .map((stationId) => nameById.get(stationId))
    .filter((name): name is string => name !== undefined);
  const listed = new Set(stationIds);
  return [...ordered, ...members.filter((member) => !listed.has(member.id)).map((member) => member.name)];
}
