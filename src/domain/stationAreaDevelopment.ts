/**
 * 역세권 선개발: 고시된 계획의 계획역 주변은 착공 전까지 해마다 개발이 쌓인다.
 * 착공 시 그 값이 실제 역에 고정되어 개통 후 이용률 목표를 높인다.
 * 아래 두 값은 게임 밸런스다. 근거는 연구 흐름뿐이다: 역 개통 전 지가가 발표·착공 단계에서 먼저 오르고 개통 뒤 추가 상승은 작다는 연구(동북선·신분당선·GTX).
 */
/** 선개발이 완성(지수 1)되기까지 걸리는 일수. 게임 밸런스: 2년. */
export const stationAreaRampDays = 730;
/** 선개발 완성 시 개통 후 이용률 목표에 더해지는 값. 게임 밸런스: +10%p. */
export const stationAreaCaptureBonus = 0.1;

import type { ConstructionPlan } from "./constructionTypes.ts";

const clampUnit = (value: number) => Math.min(1, Math.max(0, value));

/** 저장 값을 0~1로 고친다. 숫자가 아니면 0. */
export function normalizeStationAreaIndex(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? clampUnit(value) : 0;
}

export function advanceStationAreaDevelopment(index: number | undefined, days: number) {
  return clampUnit(normalizeStationAreaIndex(index) + Math.max(0, days) / stationAreaRampDays);
}

export function stationAreaCaptureBonusFor(index: number | undefined) {
  return normalizeStationAreaIndex(index) * stationAreaCaptureBonus;
}

/** 고시된 계획의 아직 착공하지 않은 계획역만 하루치 선개발이 쌓인다. */
export function advancePlanStationAreas(plan: ConstructionPlan, days: number): ConstructionPlan {
  if (!plan.announcement) return plan;
  return {
    ...plan,
    stations: plan.stations.map((station) => station.completed
      ? station
      : { ...station, developmentIndex: advanceStationAreaDevelopment(station.developmentIndex, days) }),
  };
}
