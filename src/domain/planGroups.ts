import type { ConstructionPlan, ConstructionPlanGroup } from "./constructionTypes.ts";
import { planLineKeys, planRouteLengths, splitPlanByLine, type PlanLineKeyOf } from "./planLines.ts";

export interface PlanGroupSummary {
  planCount: number;
  lineCount: number;
  totalKm: number;
  remainingKm: number;
  stationCount: number;
  expectedTotalCost: number;
}

/** 큰 기획의 합계는 담긴 작은 기획안들의 합이다. */
export function summarizePlanGroup(plans: readonly ConstructionPlan[], lineKeyOf: PlanLineKeyOf): PlanGroupSummary {
  return plans.reduce<PlanGroupSummary>((sum, plan) => {
    const { totalKm, remainingKm } = planRouteLengths(plan);
    return {
      planCount: sum.planCount + 1,
      lineCount: sum.lineCount + planLineKeys(plan, lineKeyOf).length,
      totalKm: sum.totalKm + totalKm,
      remainingKm: sum.remainingKm + remainingKm,
      stationCount: sum.stationCount + plan.stations.length,
      expectedTotalCost: sum.expectedTotalCost + plan.expectedTotalCost,
    };
  }, { planCount: 0, lineCount: 0, totalKm: 0, remainingKm: 0, stationCount: 0, expectedTotalCost: 0 });
}

/**
 * 노선마다 나눈 기획안을 돌려준다. 묶이지 않은 예전 기획안이 여러 노선으로 나뉘면 원래 이름의 큰 기획 하나에 묶는다.
 * 이미 큰 기획에 든 기획안은 나뉜 조각이 같은 묶음을 그대로 물려받는다.
 */
export function splitPlanIntoGroup(
  plan: ConstructionPlan,
  options: { lineKeyOf: PlanLineKeyOf; createId(prefix: string): string; locked?: boolean },
): { plans: ConstructionPlan[]; group: ConstructionPlanGroup | null } {
  const pieces = splitPlanByLine(plan, options);
  if (pieces.length <= 1 || plan.groupId) return { plans: pieces, group: null };
  const group: ConstructionPlanGroup = { id: options.createId("plan-group"), name: plan.name, cityId: plan.cityId };
  return { plans: pieces.map((piece) => ({ ...piece, groupId: group.id })), group };
}

/** 큰 기획을 지우면 안의 기획안은 삭제하지 않고 묶음만 풀린다. */
export function ungroupPlans(plans: readonly ConstructionPlan[], groupId: string): ConstructionPlan[] {
  return plans.map((plan) => plan.groupId === groupId ? { ...plan, groupId: undefined } : plan);
}
