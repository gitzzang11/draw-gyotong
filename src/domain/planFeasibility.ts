import { allocateCatchmentDemand, demandBalance, type DemandPeriod, type DemandStationInput, type DemandZone } from "../demandModel.ts";
import { calculateServiceCapacity } from "../simulation/capacity.ts";
import type { ConstructionPlan, PlannedRoute } from "./constructionTypes.ts";
import { getFleetMaintenanceCost } from "./fleetMetrics.ts";
import { gameDaysPerYear } from "./landCost.ts";
import { lineMaintenancePerKmDay, peakDirectionalDemandShare, stationMaintenancePerDay } from "./operatingCost.ts";
import { normalizeStationAreaIndex, stationAreaCaptureBonusFor } from "./stationAreaDevelopment.ts";
import { defaultCars, normalizeTrainType, trainCatalog } from "./trainTypes.ts";

/** 예비타당성조사 수행 총괄지침 제52조: 사회적 할인율 4.5%(2017~2022 판본 인용 기준, 현행 원문 재확인 필요). */
export const preliminaryReviewDiscountRate = 0.045;
/** 같은 지침의 분석기간 30년(같은 판본 인용 기준). */
export const preliminaryReviewAnalysisYears = 30;
/** 경제성 통과선: B/C 1.0 이상이면 통과(국내 예타 관행 기준). */
export const preliminaryReviewBcThreshold = 1;
/** 예타 대상 총사업비(억): 국가재정법 제38조 총사업비 500억 원 이상. 게임은 국가재정지원 300억 조건을 생략하고 총사업비만 본다. */
export const preliminaryReviewCostThreshold = 500;
/** 예타 통과 보너스(게임 밸런스 값, 실제 국고 보조율이 아니다): 예타를 통과한 계획은 난이도 보조율에 이만큼을 더 받는다. */
export const preliminaryReviewSubsidyBonus = 0.2;

export interface PlanReview {
  day: number;
  /** 검토 당시 노선·시설 구성. 구성이 바뀌면 검토는 무효다. */
  assetKey: string;
  annualRevenue: number;
  annualOperatingCost: number;
  benefit: number;
  cost: number;
  bcRatio: number;
  passed: boolean;
}

export interface PlanAnnouncement {
  day: number;
  /** 고시 시점 땅값 지수. 이후 토지 비용은 이 값으로 고정된다. */
  landIndex: number;
  /** 고시 당시 노선·시설 구성. 구성이 바뀌면 고시는 철회된 것으로 본다. */
  assetKey: string;
}

/** 정액 연금 현가계수: 매년 1의 편익을 분석기간 동안 할인한 합. */
export function annuityFactor(rate: number, years: number) {
  return (1 - (1 + rate) ** -years) / rate;
}

/** 연간 순수익(수입 − 운영비)을 분석기간 현재가치로 바꾸고 예상 건설비(비용)와 비교한다. 순수익이 0 이하면 미통과다. */
export function evaluateBenefitCost(input: { annualRevenue: number; annualOperatingCost: number; cost: number }) {
  const annualNet = input.annualRevenue - input.annualOperatingCost;
  const benefit = Math.max(0, annualNet) * annuityFactor(preliminaryReviewDiscountRate, preliminaryReviewAnalysisYears);
  const bcRatio = input.cost > 0 ? benefit / input.cost : 0;
  return { benefit, bcRatio, passed: annualNet > 0 && bcRatio >= preliminaryReviewBcThreshold };
}

/**
 * 계획역의 하루 승객: 계획역을 넣었을 때 네트워크 전체 수요가 늘어난 만큼만 센다. 운영 역이 이미 받는 구역은 늘지 않는다.
 * 늘어난 수요는 계획역들의 배분 비율로 나누고, 새 역의 초기 이용률(고시 뒤 선개발 보너스 포함)을 곱한다.
 */
export function plannedStationRiders(input: {
  plan: ConstructionPlan;
  plannedInputs: DemandStationInput[];
  existingInputs: DemandStationInput[];
  zones: DemandZone[];
  day: number;
  period: DemandPeriod;
}): Map<string, number> {
  const withPlanned = allocateCatchmentDemand(input.zones, [...input.existingInputs, ...input.plannedInputs], input.day, input.period);
  const withoutPlanned = allocateCatchmentDemand(input.zones, input.existingInputs, input.day, input.period);
  const networkTotal = (allocation: { stationPotential: Map<string, number> }) => [...allocation.stationPotential.values()].reduce((sum, value) => sum + value, 0);
  const gained = Math.max(0, networkTotal(withPlanned) - networkTotal(withoutPlanned));
  const plannedPotential = input.plannedInputs.reduce((sum, station) => sum + (withPlanned.stationPotential.get(station.id) ?? 0), 0);
  return new Map(input.plan.stations.map((station) => {
    const share = plannedPotential > 0 ? (withPlanned.stationPotential.get(station.id) ?? 0) / plannedPotential : 0;
    return [station.id, Math.round(gained * share * (demandBalance.initialCaptureRate + stationAreaCaptureBonusFor(station.developmentIndex)))];
  }));
}

/**
 * 노선이 첨두 방향 승객을 실을 편성 수의 일일 유지비. 왕복 시간과 편성 용량은 게임 운영 계산을 그대로 쓴다.
 * 새 노선은 최소 1편성을 쓴다. 연장·분기는 운영 중인 노선의 열차를 같이 쓰므로 추가로 필요한 편성만 센다.
 */
function routeTrainMaintenancePerDay(plan: ConstructionPlan, route: PlannedRoute, stationRiders: ReadonlyMap<string, number>) {
  const trainType = normalizeTrainType(route.trainType);
  const spec = trainCatalog[trainType];
  const cars = defaultCars(trainType);
  const stops = plan.stations.filter((station) => station.plannedRouteIds.includes(route.id));
  const riders = stops.reduce((sum, station) => sum + (stationRiders.get(station.id) ?? 0), 0);
  const lengthKm = route.segments.reduce((sum, segment) => sum + segment.lengthKm, 0);
  const { roundTripMin } = calculateServiceCapacity({
    trainSets: 1,
    averageTrainCapacity: spec.capacityPerCar * cars,
    routeLengthKm: lengthKm,
    averageSpeedKph: spec.speedKmh,
    stopCount: stops.length,
  });
  const hourlyDemand = riders * peakDirectionalDemandShare;
  const minimumSets = route.operationKind === "extension" || route.operationKind === "branch" ? 0 : 1;
  const sets = Math.max(minimumSets, Math.ceil((hourlyDemand * roundTripMin) / (60 * spec.capacityPerCar * cars)));
  return getFleetMaintenanceCost({ trainType, cars, sets });
}

/** 계획 노선·역·열차를 운영할 때의 연간 유지비(억): 노선 km·역 수의 일일 유지비와 노선별 편성 유지비를 합해 365일 곱한다. */
export function planAnnualOperatingCost(plan: ConstructionPlan, stationRiders: ReadonlyMap<string, number>) {
  const lengthKm = plan.routes.reduce((sum, route) => sum + route.segments.reduce((segmentSum, segment) => segmentSum + segment.lengthKm, 0), 0);
  const trackAndStations = lengthKm * lineMaintenancePerKmDay + plan.stations.length * stationMaintenancePerDay;
  const trains = plan.routes.reduce((sum, route) => sum + routeTrainMaintenancePerDay(plan, route, stationRiders), 0);
  return (trackAndStations + trains) * gameDaysPerYear;
}

/** 예타 수익은 계획역 승객 기준이다(계획 화면의 노선 길이 기준 예상 수익과 다르다). */
export function evaluatePlanReview(
  plan: ConstructionPlan,
  stationRiders: ReadonlyMap<string, number>,
  annualRevenueOf: (dailyRiders: number) => number,
) {
  const dailyRiders = [...stationRiders.values()].reduce((sum, riders) => sum + riders, 0);
  const annualRevenue = annualRevenueOf(dailyRiders);
  const annualOperatingCost = planAnnualOperatingCost(plan, stationRiders);
  const cost = plan.expectedTotalCost;
  return { annualRevenue, annualOperatingCost, cost, ...evaluateBenefitCost({ annualRevenue, annualOperatingCost, cost }) };
}

/** 공유 파일에는 사업 절차 기록(예타·고시·역세권 선개발)을 싣지 않는다. 공유 스키마에 없고, 받는 쪽은 절차를 새로 시작한다. */
export function stripPlanProcedure(plan: ConstructionPlan): ConstructionPlan {
  const { review: _review, announcement: _announcement, ...rest } = plan;
  return { ...rest, stations: rest.stations.map(({ developmentIndex: _developmentIndex, ...station }) => station) };
}

/** 노선·시설 구성 열쇠: 노선 구간의 비용과 역 위치까지 넣어 구성이 바뀌면 달라진다. 공사 진행 상태는 넣지 않는다. */
export function planAssetKey(plan: ConstructionPlan) {
  return JSON.stringify([
    plan.routes.map((route) => [route.id, route.segments.map((segment) => [segment.id, Math.round(segment.constructionCost)])]),
    plan.stations.map((station) => [station.id, station.position]),
    plan.depots.map((depot) => [depot.id, Math.round(depot.expectedCost)]),
    plan.transfers.map((transfer) => transfer.id),
    (plan.connections ?? []).map((connection) => connection.id),
  ]);
}

export function requiresPreliminaryReview(totalCost: number) {
  return totalCost >= preliminaryReviewCostThreshold;
}

/** 건설 국고 보조율: 직접 건설과 기획 건설이 함께 쓴다. 예타 통과 계획만 보너스를 더한다. 샌드박스(난이도 보조율 0)는 0 그대로. */
export function buildSubsidyRate(difficultyRate: number, passed: boolean) {
  return passed && difficultyRate > 0 ? difficultyRate + preliminaryReviewSubsidyBonus : difficultyRate;
}

/** 저장 값이 잘못됐으면 버린다. 숫자는 유한하고 음수가 아니어야 한다. */
export function normalizePlanReview(value: unknown): PlanReview | undefined {
  if (!value || typeof value !== "object") return undefined;
  const review = value as Record<string, unknown>;
  const numbers = [review.day, review.annualRevenue, review.annualOperatingCost, review.benefit, review.cost, review.bcRatio];
  if (typeof review.assetKey !== "string" || typeof review.passed !== "boolean" || !numbers.every((item) => typeof item === "number" && Number.isFinite(item) && item >= 0)) return undefined;
  return {
    day: review.day as number,
    assetKey: review.assetKey,
    annualRevenue: review.annualRevenue as number,
    annualOperatingCost: review.annualOperatingCost as number,
    benefit: review.benefit as number,
    cost: review.cost as number,
    bcRatio: review.bcRatio as number,
    passed: review.passed,
  };
}

export function normalizePlanAnnouncement(value: unknown): PlanAnnouncement | undefined {
  if (!value || typeof value !== "object") return undefined;
  const announcement = value as Record<string, unknown>;
  if (typeof announcement.assetKey !== "string") return undefined;
  if (![announcement.day, announcement.landIndex].every((item) => typeof item === "number" && Number.isFinite(item) && item >= 0)) return undefined;
  return { day: announcement.day as number, landIndex: announcement.landIndex as number, assetKey: announcement.assetKey };
}

/**
 * 검토·고시는 제출 당시 노선·시설 구성에 묶인다. 구성이 바뀌었으면 검토와 고시를 버리고,
 * 고시가 없으면 역 선개발도 0으로 되돌린다(철회·구성 변경 시 정리).
 */
export function reconcilePlanProcedure(plan: ConstructionPlan): ConstructionPlan {
  const key = planAssetKey(plan);
  const review = normalizePlanReview(plan.review);
  const announcement = normalizePlanAnnouncement(plan.announcement);
  const currentReview = review?.assetKey === key ? review : undefined;
  const currentAnnouncement = announcement?.assetKey === key ? announcement : undefined;
  return {
    ...plan,
    review: currentReview,
    announcement: currentAnnouncement,
    stations: plan.stations.map((station) => ({
      ...station,
      developmentIndex: currentAnnouncement ? normalizeStationAreaIndex(station.developmentIndex) : 0,
    })),
  };
}
