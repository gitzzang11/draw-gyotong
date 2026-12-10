import { describe, expect, it } from "vitest";
import type { ConstructionPlan, ConstructionPlanGroup, ConstructionProject } from "../src/domain/constructionTypes";
import { ConstructionState } from "../src/domain/constructionState";

const plan = { id: "plan-1" } as ConstructionPlan;
const group = { id: "group-1", name: "지하철 2기", cityId: "seoul" } as ConstructionPlanGroup;
const project = { id: "project-1" } as ConstructionProject;

describe("ConstructionState", () => {
  it("replaces plans and projects as one coherent state boundary", () => {
    const state = new ConstructionState();

    state.replace({ plans: [plan], planGroups: [group], projects: [project] });

    expect(state.plans).toEqual([plan]);
    expect(state.planGroups).toEqual([group]);
    expect(state.projects).toEqual([project]);
    expect(state.snapshot()).toEqual({ plans: [plan], planGroups: [group], projects: [project] });
  });

  it("resets both construction collections together", () => {
    const state = new ConstructionState({ plans: [plan], planGroups: [group], projects: [project] });

    state.reset();

    expect(state.snapshot()).toEqual({ plans: [], planGroups: [], projects: [] });
  });
});
