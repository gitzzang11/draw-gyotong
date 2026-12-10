/**
 * 편성(차량 묶음) 한 벌의 정원·유지비 계산과 편성 수 변경.
 * 열차 구입·감축과 세이브 불러오기가 같은 규칙을 쓰도록 한곳에 둔다.
 */
import type { TrainFleet } from "./operationsState.ts";
import { roundCost, trainCatalog } from "./trainTypes.ts";

/** 편성 1개(차량 N량)의 정원 */
export function getFleetCapacityPerSet(fleet: TrainFleet) {
  return trainCatalog[fleet.trainType].capacityPerCar * fleet.cars;
}

/** 편성 전체(차량 N량 × M편성)의 월 유지비 */
export function getFleetMaintenanceCost(fleet: Pick<TrainFleet, "trainType" | "cars" | "sets">) {
  return roundCost(trainCatalog[fleet.trainType].maintenancePerCar * fleet.cars * fleet.sets);
}

/** 편성 수를 바꾼 새 편성(정원·구입비·유지비를 같은 규칙으로 다시 계산한다). */
export function updateFleetSetCount(fleet: TrainFleet, sets: number): TrainFleet {
  const normalizedSets = Math.max(0, Math.round(sets));
  const spec = trainCatalog[fleet.trainType];
  return {
    ...fleet,
    sets: normalizedSets,
    capacity: spec.capacityPerCar * fleet.cars * normalizedSets,
    purchaseCost: spec.pricePerCar * fleet.cars * normalizedSets,
    maintenanceCost: roundCost(spec.maintenancePerCar * fleet.cars * normalizedSets),
  };
}
