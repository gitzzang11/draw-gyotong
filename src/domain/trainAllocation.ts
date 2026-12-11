/**
 * 열차 편성 수 목표 → 구입·합류·감편 계산(순수 함수).
 *
 * 패널은 목표 편성 수만 고르고, 이 모듈이 "지금 편성 → 목표 편성"의 차이를 한 번에 계산한다.
 * 권장 편성 수와 그 기준선은 운영 제안(main.ts의 train-shortage·high-crowding·long-wait)과 같은 값을 쓴다.
 */
import { getFleetMaintenanceCost, updateFleetSetCount } from "./fleetMetrics.ts";
import type { TrainFleet } from "./operationsState.ts";
import { trainCatalog, type TrainType } from "./trainTypes.ts";

/** 이 혼잡도 이상이면 "혼잡" 제안이 뜬다. */
export const highCrowdingLevel = 1.12;
/** 증편 제안이 맞추는 혼잡도 */
export const targetCrowding = 0.82;
/** 평균 대기시간이 이 값(분) 이상이면 "대기 길다" 제안이 뜬다. */
export const longWaitMin = 8;
/** 증편 제안이 맞추는 평균 대기시간(분) */
export const targetWaitMin = 6;
/** 만족도 식(calculatePassengerSatisfaction)이 혼잡 감점을 시작하는 혼잡도 */
export const comfortableCrowding = 0.75;

/** 열차가 없는 노선에 권장하는 편성 수 */
export function initialRecommendedSets(lengthKm: number) {
  return Math.max(2, Math.ceil(Math.max(2, lengthKm / 4)));
}

export function additionalSetsForCrowding(sets: number, crowding: number) {
  return Math.max(1, Math.ceil(sets * (crowding / targetCrowding - 1)));
}

export function additionalSetsForWait(sets: number, waitMin: number) {
  return Math.max(1, Math.ceil(sets * (waitMin / targetWaitMin - 1)));
}

/** 운영 제안과 같은 규칙의 권장 편성 수. 제안이 뜨지 않는 노선은 지금 편성 수를 권장한다. */
export function recommendedSets(input: { sets: number; lengthKm: number; crowding: number; waitMin: number }) {
  if (input.sets <= 0) return initialRecommendedSets(input.lengthKm);
  if (input.crowding >= highCrowdingLevel) return input.sets + additionalSetsForCrowding(input.sets, input.crowding);
  if (input.waitMin >= longWaitMin) return input.sets + additionalSetsForWait(input.sets, input.waitMin);
  return input.sets;
}

export type AllocationInput = {
  fleets: readonly TrainFleet[];
  serviceId: string;
  routeId: string;
  trainType: TrainType;
  /** 새로 들이는 편성의 차량 수 */
  newCars: number;
  target: number;
  createId: () => string;
};

export type AllocationRemoval = { fleetId: string; cars: number; sets: number };

export type AllocationPlan = {
  currentSets: number;
  targetSets: number;
  /** 양수 = 추가, 음수 = 감편 */
  delta: number;
  /** 적용 뒤 전체 편성 목록(다른 계통 편성은 그대로) */
  fleets: TrainFleet[];
  unitCost: number;
  purchaseCost: number;
  mergedFleetId?: string;
  addedFleetId?: string;
  removals: AllocationRemoval[];
};

export function serviceSets(fleets: readonly TrainFleet[], serviceId: string) {
  return fleets.filter((fleet) => fleet.serviceId === serviceId).reduce((sum, fleet) => sum + fleet.sets, 0);
}

export function serviceUpkeep(fleets: readonly TrainFleet[], serviceId: string) {
  return fleets.filter((fleet) => fleet.serviceId === serviceId).reduce((sum, fleet) => sum + getFleetMaintenanceCost(fleet), 0);
}

/**
 * 목표 편성 수까지의 차이를 계산한다.
 * - 추가: 차량 수·차종이 같은 기존 편성이 있으면 거기에 합치고, 아니면 새 편성을 만든다. 기존 편성의 차량 수는 바꾸지 않는다.
 * - 감편: 차량 수가 적은 편성부터, 같으면 나중에 들인 편성부터 편성 단위로 뺀다(환급 없음). 0편성이 된 편성은 사라진다.
 */
export function planAllocation(input: AllocationInput): AllocationPlan {
  const currentSets = serviceSets(input.fleets, input.serviceId);
  const targetSets = Math.max(0, Math.round(input.target));
  const delta = targetSets - currentSets;
  const spec = trainCatalog[input.trainType];
  const unitCost = Math.round(spec.pricePerCar * input.newCars);
  const plan: AllocationPlan = { currentSets, targetSets, delta, fleets: [...input.fleets], unitCost, purchaseCost: 0, removals: [] };
  if (delta > 0) {
    const merge = input.fleets.find((fleet) => fleet.serviceId === input.serviceId && fleet.trainType === input.trainType && fleet.cars === input.newCars);
    plan.purchaseCost = unitCost * delta;
    if (merge) {
      plan.mergedFleetId = merge.id;
      plan.fleets = input.fleets.map((fleet) => fleet.id === merge.id ? updateFleetSetCount(fleet, fleet.sets + delta) : fleet);
    } else {
      const id = input.createId();
      plan.addedFleetId = id;
      plan.fleets = [...input.fleets, updateFleetSetCount({
        id,
        routeId: input.routeId,
        serviceId: input.serviceId,
        trainType: input.trainType,
        cars: input.newCars,
        sets: 0,
        capacity: 0,
        purchaseCost: 0,
        maintenanceCost: 0,
      }, delta)];
    }
  } else if (delta < 0) {
    const order = input.fleets
      .map((fleet, index) => ({ fleet, index }))
      .filter(({ fleet }) => fleet.serviceId === input.serviceId && fleet.sets > 0)
      .sort((a, b) => a.fleet.cars - b.fleet.cars || b.index - a.index);
    const nextSets = new Map<string, number>();
    let remaining = -delta;
    for (const { fleet } of order) {
      if (remaining <= 0) break;
      const take = Math.min(fleet.sets, remaining);
      remaining -= take;
      nextSets.set(fleet.id, fleet.sets - take);
      plan.removals.push({ fleetId: fleet.id, cars: fleet.cars, sets: take });
    }
    plan.fleets = input.fleets
      .map((fleet) => nextSets.has(fleet.id) ? updateFleetSetCount(fleet, nextSets.get(fleet.id) ?? 0) : fleet)
      .filter((fleet) => fleet.sets > 0);
  }
  return plan;
}

export type AllocationCheck =
  | { ok: true }
  | { ok: false; reason: "none" }
  | { ok: false; reason: "depot"; maxSets: number }
  | { ok: false; reason: "cash"; shortfall: number; maxAffordableSets: number };

/** 차량기지 수용량과 자금(커리어만, 샌드박스는 `cash`에 Infinity)을 확인한다. */
export function checkAllocation(plan: AllocationPlan, limits: { depotCapacity: number; cash: number }): AllocationCheck {
  if (plan.delta === 0) return { ok: false, reason: "none" };
  if (plan.delta > 0 && plan.targetSets > limits.depotCapacity) return { ok: false, reason: "depot", maxSets: Math.max(plan.currentSets, limits.depotCapacity) };
  if (plan.purchaseCost > limits.cash) {
    return { ok: false, reason: "cash", shortfall: plan.purchaseCost - limits.cash, maxAffordableSets: maxAffordableTarget(plan.currentSets, plan.unitCost, limits.cash) };
  }
  return { ok: true };
}

/** 자금으로 만들 수 있는 가장 큰 목표 편성 수(자금이 무한이면 Infinity). */
export function maxAffordableTarget(currentSets: number, unitCost: number, cash: number) {
  if (!Number.isFinite(cash)) return Infinity;
  if (unitCost <= 0) return Infinity;
  return currentSets + Math.max(0, Math.floor(cash / unitCost));
}

/** 고를 수 있는 최대 편성 수: 기지 수용량(이미 넘어 있으면 지금 편성 수). */
export function maxPickableSets(currentSets: number, depotCapacity: number) {
  return Math.max(currentSets, depotCapacity);
}

/** 편성 수·혼잡 예상은 이 시각(오전 첨두대, 시간당 수요 비율 0.105)을 기준으로 하고 게임 시계를 따르지 않는다. */
export const peakForecastHour = 8;

/** 노선 평균 대기시간(분): 배차 간격의 절반에 혼잡 가중. 운영 제안과 패널이 같은 식을 쓴다. */
export function routeWaitMin(headwayMin: number, crowding: number) {
  return headwayMin > 0 ? Math.round((headwayMin / 2) * Math.max(1, crowding * 0.75) * 10) / 10 : 0;
}

/**
 * 한 운행 계통의 권장 편성 수. 운영 제안과 같이 노선 전체(모든 계통) 편성 수·혼잡·대기로 권장을 정하고,
 * 모자란 편성만큼을 이 계통에 더한다.
 */
export function recommendedServiceSets(input: { serviceSets: number; routeSets: number; lengthKm: number; crowding: number; waitMin: number }) {
  const route = recommendedSets({ sets: input.routeSets, lengthKm: input.lengthKm, crowding: input.crowding, waitMin: input.waitMin });
  return input.serviceSets + Math.max(0, route - input.routeSets);
}
