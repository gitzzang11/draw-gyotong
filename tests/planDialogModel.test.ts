import { describe, expect, it } from "vitest";
import { planCostBreakdown, planMoveChoices, planProcedureView, planStatusLine, resolvePlanSelection, type PlanProcedureFacts } from "../src/ui/planDialogModel";

const base: PlanProcedureFacts = { required: true, announced: false, started: false, fullyConverted: false };

describe("plan procedure action per step", () => {
  it("asks for 예타 first when it is required and not yet submitted", () => {
    const view = planProcedureView(base);
    expect(view.primary).toBe("review");
    expect(view.steps.map((step) => step.state)).toEqual(["cur", "locked", "locked"]);
  });

  it("sends a failed 예타 to the map station tool and keeps resubmission as a secondary action", () => {
    const view = planProcedureView({ ...base, review: { passed: false } });
    expect(view.primary).toBe("add-station");
    expect(view.steps[0].state).toBe("fail");
    expect(view.steps[1].state).toBe("locked");
    expect(view.secondary).toContain("review");
  });

  it("still lets a plan under the threshold announce after an optional 예타 failed", () => {
    const view = planProcedureView({ ...base, required: false, review: { passed: false } });
    expect(view.primary).toBe("announce");
    expect(view.secondary).toContain("review");
  });

  it("announces after 예타 passes", () => {
    const view = planProcedureView({ ...base, review: { passed: true } });
    expect(view.primary).toBe("announce");
    expect(view.steps.map((step) => step.state)).toEqual(["done", "cur", "locked"]);
  });

  it("lets a plan below the 예타 threshold announce right away", () => {
    const view = planProcedureView({ ...base, required: false });
    expect(view.primary).toBe("announce");
    expect(view.steps[0].state).toBe("optional");
  });

  it("opens the 건설 검토 flow once announced and offers 고시 철회", () => {
    const view = planProcedureView({ ...base, review: { passed: true }, announced: true });
    expect(view.primary).toBe("convert");
    expect(view.secondary).toEqual(["withdraw"]);
    expect(view.steps[2].state).toBe("cur");
  });

  it("keeps 건설 검토 reachable as a secondary action before the build step", () => {
    expect(planProcedureView(base).secondary).toContain("convert");
  });

  it("has no primary action once everything is under construction", () => {
    const view = planProcedureView({ ...base, review: { passed: true }, announced: true, started: true, fullyConverted: true });
    expect(view.primary).toBe("none");
    expect(view.steps[2].state).toBe("done");
  });
});

describe("plan list status line", () => {
  it("shows only the furthest procedure result", () => {
    expect(planStatusLine({ ...base, routeCount: 0 })).toBe("노선 없음");
    expect(planStatusLine({ ...base, routeCount: 1 })).toBe("예타 전 · 필수(500억 이상)");
    expect(planStatusLine({ ...base, routeCount: 1, review: { passed: false }, bcRatio: 0 })).toBe("예타 미통과 · B/C 0.00");
    expect(planStatusLine({ ...base, routeCount: 1, review: { passed: true }, announced: true, announcedDay: 119 })).toBe("고시 · 120일차 지수 고정");
    expect(planStatusLine({ ...base, routeCount: 1, started: true })).toBe("일부 착공");
  });
});

describe("plan selection", () => {
  it("falls back to the first plan when the selected plan is gone", () => {
    expect(resolvePlanSelection(["a", "b"], [], "gone", null)).toEqual({ planId: "a", groupId: null });
  });

  it("keeps a selected big plan and drops one that was deleted", () => {
    expect(resolvePlanSelection(["a"], ["g"], "a", "g")).toEqual({ planId: "a", groupId: "g" });
    expect(resolvePlanSelection(["a"], [], "a", "g")).toEqual({ planId: "a", groupId: null });
  });

  it("has no selection when nothing is left", () => {
    expect(resolvePlanSelection([], [], "a", null)).toEqual({ planId: null, groupId: null });
  });
});

describe("move chooser", () => {
  const groups = [{ id: "g1", name: "지하철 2기" }, { id: "g2", name: "지하철 3기" }];

  it("lists existing big plans, 묶음 없음 and 새 큰 기획 with the current one marked", () => {
    const choices = planMoveChoices(groups, "g1");
    expect(choices.map((choice) => choice.label)).toEqual(["지하철 2기", "지하철 3기", "묶음 없음", "＋ 새 큰 기획 만들기"]);
    expect(choices.filter((choice) => choice.current).map((choice) => choice.label)).toEqual(["지하철 2기"]);
  });

  it("marks 묶음 없음 as current for an ungrouped plan", () => {
    expect(planMoveChoices(groups, undefined).filter((choice) => choice.current).map((choice) => choice.kind)).toEqual(["none"]);
  });
});

describe("plan cost breakdown", () => {
  it("splits construction and land cost and subtracts both subsidies from the payable amount", () => {
    const cost = planCostBreakdown({ total: 1000, land: 100, difficultyRate: 0.4, reviewBonus: 0.2 });
    expect(cost).toEqual({ construction: 900, land: 100, difficultySubsidy: 400, reviewSubsidy: 200, payable: 400 });
  });

  it("has no subsidy rows in sandbox", () => {
    const cost = planCostBreakdown({ total: 1000, land: 100, difficultyRate: 0, reviewBonus: 0 });
    expect(cost.difficultySubsidy + cost.reviewSubsidy).toBe(0);
    expect(cost.payable).toBe(1000);
  });
});
