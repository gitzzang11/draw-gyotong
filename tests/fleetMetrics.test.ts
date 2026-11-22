import { describe, expect, it } from "vitest";
import { calculateDepotCapacity, calculateDepotMaintenance } from "../src/domain/depotExpansion.ts";
import { getFleetCapacityPerSet, getFleetMaintenanceCost, updateFleetSetCount } from "../src/domain/fleetMetrics.ts";
import type { TrainFleet } from "../src/domain/operationsState.ts";

function fleet(overrides: Partial<TrainFleet> = {}): TrainFleet {
  return {
    id: "fleet",
    routeId: "r1",
    trainType: "heavy",
    cars: 4,
    sets: 2,
    capacity: 1280,
    purchaseCost: 192,
    maintenanceCost: 0.064,
    ...overrides,
  } as TrainFleet;
}

describe("fleet metrics", () => {
  it("derives set capacity and monthly maintenance from the train catalog", () => {
    // 중전철: 정원 160/량, 유지비 0.008/량·일
    expect(getFleetCapacityPerSet(fleet())).toBe(160 * 4);
    expect(getFleetMaintenanceCost(fleet())).toBe(0.008 * 4 * 2);
  });

  it("recalculates capacity, purchase and maintenance when the set count changes", () => {
    const updated = updateFleetSetCount(fleet(), 3);

    expect(updated).toMatchObject({ sets: 3, capacity: 160 * 4 * 3, purchaseCost: 24 * 4 * 3, maintenanceCost: 0.096 });
  });

  it("rounds the set count and never goes below zero", () => {
    expect(updateFleetSetCount(fleet(), -5).sets).toBe(0);
    expect(updateFleetSetCount(fleet(), 2.6).sets).toBe(3);
    expect(updateFleetSetCount(fleet(), 0).capacity).toBe(0);
  });
});

describe("depot expansion formulas", () => {
  it("grows capacity with area and level", () => {
    expect(calculateDepotCapacity(2, 1)).toBe(10);
    expect(calculateDepotCapacity(2, 2)).toBe(14);
    expect(calculateDepotCapacity(3, 1)).toBe(13);
    expect(calculateDepotCapacity(0.1, 1)).toBe(4);
    expect(calculateDepotCapacity(0, 1)).toBe(4);
  });

  it("prices maintenance in tenths of 억 per month", () => {
    expect(calculateDepotMaintenance(2, 1)).toBe(1.92);
    expect(calculateDepotMaintenance(2, 2)).toBe(3.12);
    expect(calculateDepotMaintenance(18, 1)).toBe(7.68);
  });
});
