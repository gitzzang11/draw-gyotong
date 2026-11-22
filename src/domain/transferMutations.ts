import type { Station, TransferGroup } from "./networkTypes";
import { resolveTransferStationName } from "./transferNaming.ts";

type TransferMetrics = Pick<
  TransferGroup,
  "distanceM" | "transferTimeMin" | "congestion" | "resistance"
>;

export interface TransferGroupMutationInput {
  stationIds: readonly string[];
  automatic: boolean;
  stations: readonly Station[];
  transfers: readonly TransferGroup[];
  createId: () => string;
  calculateMetrics: (stations: Station[]) => TransferMetrics;
}

export function buildTransferGroupMutation(
  input: TransferGroupMutationInput,
): { stations: Station[]; transfers: TransferGroup[] } | null {
  const stationIds = Array.from(new Set(input.stationIds));
  if (stationIds.length < 2) return null;
  // 이미 환승으로 묶인 역이 하나라도 섞이면 새 묶음은 참조 정리 단계에서 버려진다.
  // 버려질 묶음이 역 이름만 바꿔 남기지 않도록 여기서 멈춘다.
  if (input.transfers.some((transfer) => transfer.stationIds.some((id) => stationIds.includes(id)))) {
    return null;
  }

  const selectedStations = stationIds
    .map((id) => input.stations.find((station) => station.id === id))
    .filter((station): station is Station => Boolean(station));
  if (selectedStations.length !== stationIds.length) return null;
  const metrics = input.calculateMetrics(selectedStations);
  // 환승역이 되면 묶인 역들은 하나의 환승역 이름을 함께 쓴다.
  const name = resolveTransferStationName(selectedStations.map((station) => station.name));
  const groupId = input.createId();
  const transfer: TransferGroup = {
    id: groupId,
    stationIds,
    ...metrics,
    automatic: input.automatic,
  };

  return {
    transfers: [...input.transfers, transfer],
    stations: input.stations.map((station) => (
      stationIds.includes(station.id)
        ? { ...station, transferGroupId: groupId, ...(name ? { name } : {}) }
        : station
    )),
  };
}
