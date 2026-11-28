/**
 * 실제 선로 위 열차 진행률을 노선도의 역-역 구간으로 바꾼다.
 *
 * `progress`는 서비스 경로(실제 선로 길이)의 0~1 진행률이고, entries는 그 경로 위 정차역·통과역의
 * 진행률이다. 역 위에 정확히 있으면 같은 역 쌍을 돌려주어, 그리는 쪽이 역 좌표에 정확히 놓는다.
 */
export type StationProgressEntry = {
  stationId: string;
  progress: number;
};

export type StationPairPosition = {
  fromStationId: string;
  toStationId: string;
  /** from→to 사이에서의 위치(0~1). 두 역이 같으면 0 */
  fraction: number;
};

export function stationPairAtProgress(
  entries: readonly StationProgressEntry[],
  progress: number,
): StationPairPosition | null {
  const sorted = [...entries]
    .filter((entry) => Number.isFinite(entry.progress))
    .sort((left, right) => left.progress - right.progress || left.stationId.localeCompare(right.stationId));
  if (sorted.length === 0) return null;
  if (sorted.length === 1 || progress <= sorted[0].progress) {
    return { fromStationId: sorted[0].stationId, toStationId: sorted[0].stationId, fraction: 0 };
  }
  const last = sorted[sorted.length - 1];
  if (progress >= last.progress) return { fromStationId: last.stationId, toStationId: last.stationId, fraction: 0 };
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const from = sorted[index];
    const to = sorted[index + 1];
    if (progress > to.progress) continue;
    const span = to.progress - from.progress;
    const fraction = span > 0 ? (progress - from.progress) / span : 0;
    if (fraction <= 1e-6) return { fromStationId: from.stationId, toStationId: from.stationId, fraction: 0 };
    if (fraction >= 1 - 1e-6) return { fromStationId: to.stationId, toStationId: to.stationId, fraction: 0 };
    return { fromStationId: from.stationId, toStationId: to.stationId, fraction };
  }
  return { fromStationId: last.stationId, toStationId: last.stationId, fraction: 0 };
}
