import type { ConstructionPlan, ConstructionPlanGroup, ConstructionProject } from "./constructionTypes.ts";

export interface ConstructionStateValue {
  plans: readonly ConstructionPlan[];
  planGroups: readonly ConstructionPlanGroup[];
  projects: readonly ConstructionProject[];
}

const emptyConstructionState = (): ConstructionStateValue => ({ plans: [], planGroups: [], projects: [] });

export class ConstructionState {
  private planItems: readonly ConstructionPlan[];
  private planGroupItems: readonly ConstructionPlanGroup[];
  private projectItems: readonly ConstructionProject[];

  constructor(initial: ConstructionStateValue = emptyConstructionState()) {
    this.planItems = initial.plans;
    this.planGroupItems = initial.planGroups;
    this.projectItems = initial.projects;
  }

  get plans(): readonly ConstructionPlan[] { return this.planItems; }
  get planGroups(): readonly ConstructionPlanGroup[] { return this.planGroupItems; }
  get projects(): readonly ConstructionProject[] { return this.projectItems; }

  replace(state: ConstructionStateValue): void {
    this.planItems = state.plans;
    this.planGroupItems = state.planGroups;
    this.projectItems = state.projects;
  }

  replacePlans(plans: readonly ConstructionPlan[]): void { this.planItems = plans; }
  replacePlanGroups(planGroups: readonly ConstructionPlanGroup[]): void { this.planGroupItems = planGroups; }
  replaceProjects(projects: readonly ConstructionProject[]): void { this.projectItems = projects; }

  reset(): void { this.replace(emptyConstructionState()); }

  snapshot(): { plans: ConstructionPlan[]; planGroups: ConstructionPlanGroup[]; projects: ConstructionProject[] } {
    return { plans: [...this.planItems], planGroups: [...this.planGroupItems], projects: [...this.projectItems] };
  }
}
