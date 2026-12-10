import { constructionSubsidy, payableConstructionCost } from "../domain/constructionSubsidy.ts";

export type PlanStepKey = "review" | "announce" | "build";
export type PlanStepState = "done" | "cur" | "fail" | "locked" | "optional";
export type PlanPrimaryAction = "review" | "announce" | "convert" | "add-station" | "none";

export interface PlanProcedureFacts {
  required: boolean;
  review?: { passed: boolean };
  announced: boolean;
  started: boolean;
  fullyConverted: boolean;
}

export interface PlanProcedureView {
  steps: Array<{ key: PlanStepKey; state: PlanStepState }>;
  primary: PlanPrimaryAction;
  secondary: Array<"review" | "withdraw" | "convert">;
}

/** 예타 → 고시 → 착공 중 지금 할 단계와, 그 단계의 주 행동 하나. 나머지 절차 행동은 보조로 남긴다. */
export function planProcedureView(facts: PlanProcedureFacts): PlanProcedureView {
  const failed = facts.review ? !facts.review.passed : false;
  const reviewDone = Boolean(facts.review?.passed);
  const reviewBlocks = facts.required && !reviewDone;
  const reviewState: PlanStepState = reviewDone ? "done" : failed ? "fail" : reviewBlocks ? "cur" : "optional";
  const announceState: PlanStepState = facts.announced ? "done" : reviewBlocks ? "locked" : "cur";
  const buildState: PlanStepState = facts.fullyConverted ? "done" : facts.started ? "cur" : facts.announced ? "cur" : "locked";
  let primary: PlanPrimaryAction;
  if (facts.fullyConverted) primary = "none";
  else if (reviewBlocks && failed && !facts.announced) primary = "add-station";
  else if (reviewBlocks) primary = "review";
  else if (!facts.announced) primary = "announce";
  else primary = "convert";
  const secondary: PlanProcedureView["secondary"] = [];
  if (!facts.announced && primary !== "review") secondary.push("review");
  if (facts.announced) secondary.push("withdraw");
  if (primary !== "convert" && !facts.fullyConverted) secondary.push("convert");
  return {
    steps: [
      { key: "review", state: reviewState },
      { key: "announce", state: announceState },
      { key: "build", state: buildState },
    ],
    primary,
    secondary,
  };
}

/** 목록 줄의 한 줄 상태: 가장 앞선 절차 결과 하나만 적는다. */
export function planStatusLine(input: PlanProcedureFacts & { routeCount: number; bcRatio?: number; announcedDay?: number }) {
  if (input.routeCount === 0) return "노선 없음";
  if (input.fullyConverted) return "착공 완료";
  if (input.started) return "일부 착공";
  if (input.announced) return `고시 · ${(input.announcedDay ?? 0) + 1}일차 지수 고정`;
  const bc = input.bcRatio === undefined ? "" : ` · B/C ${input.bcRatio.toFixed(2)}`;
  if (input.review) return `${input.review.passed ? "예타 통과" : "예타 미통과"}${bc}`;
  return input.required ? "예타 전 · 필수(500억 이상)" : "예타 전 · 선택";
}

/** 옮기기 선택 줄: 지금 묶음, 다른 큰 기획, 묶음 없음, 새 큰 기획. */
export function planMoveChoices(groups: ReadonlyArray<{ id: string; name: string }>, currentGroupId: string | undefined) {
  return [
    ...groups.map((group) => ({ kind: "group" as const, id: group.id, label: group.name, current: group.id === currentGroupId })),
    { kind: "none" as const, id: null, label: "묶음 없음", current: !currentGroupId },
    { kind: "new" as const, id: null, label: "＋ 새 큰 기획 만들기", current: false },
  ];
}

/** 열린 선택이 사라졌을 때 목록에 남은 것으로 되돌린다. 큰 기획이 선택되어 있으면 그것을 우선한다. */
export function resolvePlanSelection(
  planIds: readonly string[],
  groupIds: readonly string[],
  activePlanId: string | null,
  selectedGroupId: string | null,
) {
  const planId = activePlanId && planIds.includes(activePlanId) ? activePlanId : planIds[0] ?? null;
  const groupId = selectedGroupId && groupIds.includes(selectedGroupId) ? selectedGroupId : null;
  return { planId, groupId };
}

export interface PlanCostBreakdown {
  construction: number;
  land: number;
  difficultySubsidy: number;
  reviewSubsidy: number;
  payable: number;
}

/** 총사업비를 공사비·토지비로 나누고 국비 보조(난이도·예타 가산)를 뺀 실부담을 구한다. */
export function planCostBreakdown(input: { total: number; land: number; difficultyRate: number; reviewBonus: number }): PlanCostBreakdown {
  const rate = input.difficultyRate + input.reviewBonus;
  return {
    construction: input.total - input.land,
    land: input.land,
    difficultySubsidy: constructionSubsidy(input.total, input.difficultyRate),
    reviewSubsidy: input.reviewBonus > 0 ? constructionSubsidy(input.total, input.reviewBonus) : 0,
    payable: payableConstructionCost(input.total, rate),
  };
}
