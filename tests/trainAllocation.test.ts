import { describe, expect, it } from "vitest";
import type { TrainFleet } from "../src/domain/operationsState";
import {
  checkAllocation,
  initialRecommendedSets,
  maxAffordableTarget,
  maxPickableSets,
  peakForecastHour,
  planAllocation,
  recommendedServiceSets,
  recommendedSets,
  routeWaitMin,
} from "../src/domain/trainAllocation";
import { setsFromChartRatio } from "../src/ui/trainAllocationChart";

function fleet(id: string, cars: number, sets: number, serviceId = "svc"): TrainFleet {
  return { id, routeId: "r1", serviceId, trainType: "heavy", cars, sets, capacity: 160 * cars * sets, purchaseCost: 24 * cars * sets, maintenanceCost: 0.008 * cars * sets };
}

const base = { serviceId: "svc", routeId: "r1", trainType: "heavy" as const, createId: () => "new-fleet" };

describe("planAllocation", () => {
  it("merges added sets into the fleet with the same train type and car count", () => {
    const plan = planAllocation({ ...base, fleets: [fleet("a", 4, 2), fleet("b", 8, 1)], newCars: 8, target: 5 });

    expect(plan).toMatchObject({ currentSets: 3, targetSets: 5, delta: 2, unitCost: 192, purchaseCost: 384, mergedFleetId: "b" });
    expect(plan.fleets.map((item) => [item.id, item.cars, item.sets])).toEqual([["a", 4, 2], ["b", 8, 3]]);
    expect(plan.fleets[1]).toMatchObject({ capacity: 160 * 8 * 3, purchaseCost: 24 * 8 * 3 });
  });

  it("adds a separate fleet for a different car count and leaves the others untouched", () => {
    const existing = [fleet("a", 4, 2)];
    const plan = planAllocation({ ...base, fleets: existing, newCars: 6, target: 3 });

    expect(plan.addedFleetId).toBe("new-fleet");
    expect(plan.purchaseCost).toBe(144);
    expect(plan.fleets).toHaveLength(2);
    expect(plan.fleets[0]).toBe(existing[0]);
    expect(plan.fleets[1]).toMatchObject({ id: "new-fleet", serviceId: "svc", routeId: "r1", cars: 6, sets: 1, purchaseCost: 144 });
  });

  it("starts an empty service from the picked car count", () => {
    const plan = planAllocation({ ...base, fleets: [], newCars: 7, target: 2 });
    expect(plan.fleets).toEqual([expect.objectContaining({ cars: 7, sets: 2, capacity: 160 * 7 * 2 })]);
    expect(plan.purchaseCost).toBe(2 * 168);
  });

  it("reduces the smallest cars first, then the newest fleet, and drops emptied fleets", () => {
    const fleets = [fleet("a", 8, 2), fleet("b", 4, 1), fleet("c", 4, 2), fleet("other", 4, 5, "svc-2")];
    const plan = planAllocation({ ...base, fleets, newCars: 8, target: 2 });

    expect(plan.delta).toBe(-3);
    expect(plan.purchaseCost).toBe(0);
    expect(plan.removals).toEqual([{ fleetId: "c", cars: 4, sets: 2 }, { fleetId: "b", cars: 4, sets: 1 }]);
    expect(plan.fleets.map((item) => [item.id, item.sets])).toEqual([["a", 2], ["other", 5]]);

    const partial = planAllocation({ ...base, fleets, newCars: 8, target: 4 });
    expect(partial.removals).toEqual([{ fleetId: "c", cars: 4, sets: 1 }]);
    expect(partial.fleets.find((item) => item.id === "c")).toMatchObject({ sets: 1, capacity: 160 * 4 });
  });

  it("is a no-op when the target equals the current sets", () => {
    const plan = planAllocation({ ...base, fleets: [fleet("a", 4, 2)], newCars: 4, target: 2 });
    expect(plan).toMatchObject({ delta: 0, purchaseCost: 0, removals: [] });
    expect(checkAllocation(plan, { depotCapacity: 10, cash: 0 })).toEqual({ ok: false, reason: "none" });
  });
});

describe("allocation limits", () => {
  const add = (target: number) => planAllocation({ ...base, fleets: [fleet("a", 4, 2)], newCars: 4, target });

  it("limits additions by depot capacity but always allows reducing", () => {
    expect(checkAllocation(add(6), { depotCapacity: 5, cash: Infinity })).toEqual({ ok: false, reason: "depot", maxSets: 5 });
    expect(checkAllocation(add(5), { depotCapacity: 5, cash: Infinity })).toEqual({ ok: true });
    expect(checkAllocation(add(1), { depotCapacity: 0, cash: 0 })).toEqual({ ok: true });
    expect(maxPickableSets(2, 5)).toBe(5);
    expect(maxPickableSets(7, 5)).toBe(7);
    expect(maxPickableSets(2, 100)).toBe(100);
  });

  it("reports the shortfall and the max affordable count in career mode", () => {
    expect(checkAllocation(add(5), { depotCapacity: 10, cash: 200 })).toEqual({ ok: false, reason: "cash", shortfall: 88, maxAffordableSets: 4 });
    expect(checkAllocation(add(4), { depotCapacity: 10, cash: 192 })).toEqual({ ok: true });
    expect(maxAffordableTarget(2, 96, 200)).toBe(4);
    expect(maxAffordableTarget(2, 96, Infinity)).toBe(Infinity);
  });
});

describe("recommended sets", () => {
  it("follows the operating-suggestion rules", () => {
    expect(initialRecommendedSets(2)).toBe(2);
    expect(initialRecommendedSets(30)).toBe(8);
    expect(recommendedSets({ sets: 0, lengthKm: 30, crowding: 0, waitMin: 0 })).toBe(8);
    expect(recommendedSets({ sets: 4, lengthKm: 30, crowding: 1.64 * 1.5, waitMin: 3 })).toBe(4 + Math.ceil(4 * (1.64 * 1.5 / 0.82 - 1)));
    expect(recommendedSets({ sets: 4, lengthKm: 30, crowding: 0.5, waitMin: 9 })).toBe(4 + Math.ceil(4 * (9 / 6 - 1)));
    expect(recommendedSets({ sets: 4, lengthKm: 30, crowding: 1.11, waitMin: 7.9 })).toBe(4);
  });
});

describe("route-wide recommendation", () => {
  it("adds the route's shortfall to the service and never recommends fewer than the service has", () => {
    // 노선 5편성(계통 A 2 + B 3), 혼잡 1.7 → 노선 권장 5 + ⌈5×(1.7/0.82−1)⌉ = 11
    expect(recommendedServiceSets({ serviceSets: 2, routeSets: 5, lengthKm: 10, crowding: 1.7, waitMin: 3 })).toBe(2 + 6);
    expect(recommendedServiceSets({ serviceSets: 3, routeSets: 5, lengthKm: 10, crowding: 0.4, waitMin: 3 })).toBe(3);
    expect(recommendedServiceSets({ serviceSets: 0, routeSets: 0, lengthKm: 30, crowding: 0, waitMin: 0 })).toBe(8);
  });

  it("shares the wait formula with the route operation", () => {
    expect(routeWaitMin(0, 2)).toBe(0);
    expect(routeWaitMin(12, 0.5)).toBe(6);
    expect(routeWaitMin(12, 2)).toBe(Math.round(6 * 1.5 * 10) / 10);
  });

  it("forecasts the morning peak band regardless of the game clock", () => {
    // main.ts의 시간당 수요 비율은 7~9시가 첨두(0.105)
    expect(peakForecastHour).toBeGreaterThanOrEqual(7);
    expect(peakForecastHour).toBeLessThanOrEqual(9);
  });
});

describe("curve slider mapping", () => {
  it("maps a horizontal position to a whole set count inside the pickable range", () => {
    expect(setsFromChartRatio(0, 16, 12)).toBe(1);
    expect(setsFromChartRatio(1, 16, 12)).toBe(12);
    const middle = setsFromChartRatio(0.5, 16, 16);
    expect(middle).toBeGreaterThan(5);
    expect(middle).toBeLessThan(12);
    expect(setsFromChartRatio(0.5, 16, 0)).toBe(0);
  });
});
