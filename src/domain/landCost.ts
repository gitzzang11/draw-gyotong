import type { ConstructionPlan } from "./constructionTypes.ts";

type CityId = ConstructionPlan["cityId"];

/**
 * 노선 건설비 중 토지보상 비중. 동북선 사례(서울시 예산서): 보상비 112,887백만원 ÷ 총사업비 1,436,060백만원 ≈ 7.9%.
 * 단일 사업 사례를 근사한 값이며 전국 평균이 아니다.
 */
export const landCompensationShare = 0.0786;

/**
 * 도시별 연간 지가 변동률. 서울 2025년 4.02%(한국부동산원, 2026-01-26 발표 보도).
 * 지방은 2025년 1% 미만으로 보도되어 상한 1%로 근사한다(수도권 평균은 쓰지 않는다).
 */
export const landPriceChangeRateByCity: Record<CityId, number> = { seoul: 0.0402, busan: 0.01, daejeon: 0.01, gwangju: 0.01 };

/** 게임은 일차만 표시하므로 1게임일 = 1달력일, 1년 = 365일로 둔다(관례). */
export const gameDaysPerYear = 365;

/** 게임 시작일(0일차)을 1로 둔 땅값 지수. */
export function landPriceIndex(cityId: CityId, day: number) {
  return (1 + landPriceChangeRateByCity[cityId]) ** (Math.max(0, day) / gameDaysPerYear);
}

/** 고시한 계획은 고시 시점 지수에 고정되고, 아니면 해당 일의 지수를 쓴다. */
export function planLandIndexOn(plan: { cityId: CityId; announcement?: { landIndex: number } }, day: number) {
  return plan.announcement?.landIndex ?? landPriceIndex(plan.cityId, day);
}

/** 노선 구간의 건설비에 토지보상비를 더한 값. */
export function segmentCostWithLand(constructionCost: number, landIndex: number) {
  return constructionCost * (1 + landCompensationShare * landIndex);
}

/** 직접 건설 노선의 공사비: 건설하는 날의 땅값 지수로 토지보상 항을 더한다. */
export function directBuildCost(physicalCost: number, cityId: CityId, day: number) {
  return segmentCostWithLand(physicalCost, landPriceIndex(cityId, day));
}
