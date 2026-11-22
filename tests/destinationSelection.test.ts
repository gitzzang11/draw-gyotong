import { describe, expect, it } from "vitest";
import { selectPassengerDestinations } from "../src/destinationSelection.ts";

const stations = Array.from({ length: 30 }, (_, index) => ({
  id: `s${index}`,
  demand: index === 25 ? 9000 : 1000 + index * 120,
  position: [37.5, 126.8 + index * 0.012] as [number, number],
  accessibility: 1,
}));
const distanceKm = (from: (typeof stations)[number], to: (typeof stations)[number]) =>
  Math.abs(Number(from.id.slice(1)) - Number(to.id.slice(1))) * 1.05;

describe("passenger destination selection", () => {
  it("is deterministic for the same seed and never selects the origin", () => {
    const first = selectPassengerDestinations(stations[10], stations, { seed: "fixed", maxDestinations: 8, distanceKm });
    const second = selectPassengerDestinations(stations[10], stations, { seed: "fixed", maxDestinations: 8, distanceKm });
    expect(second).toEqual(first);
    expect(first.every((choice) => choice.destinationId !== "s10")).toBe(true);
    expect(new Set(first.map((choice) => choice.destinationId)).size).toBe(first.length);
  });

  it("produces near, middle and far trips without concentrating on only the farthest stations", () => {
    const bandTotals = { near: 0, middle: 0, far: 0 };
    const destinationIds = new Set<string>();
    for (let day = 0; day < 40; day += 1) {
      for (const origin of stations) {
        for (const choice of selectPassengerDestinations(origin, stations, {
          seed: String(day),
          maxDestinations: 8,
          distanceKm,
        })) {
          bandTotals[choice.band] += choice.share;
          destinationIds.add(choice.destinationId);
        }
      }
    }
    const total = bandTotals.near + bandTotals.middle + bandTotals.far;
    expect(bandTotals.near / total).toBeGreaterThan(0.38);
    expect(bandTotals.middle / total).toBeGreaterThan(0.3);
    expect(bandTotals.far / total).toBeGreaterThan(0.08);
    expect(destinationIds.size).toBeGreaterThan(24);
  });

  it("classifies every candidate with the sorted distance percentiles", () => {
    const line = Array.from({ length: 20 }, (_, index) => ({
      id: `l${index}`,
      demand: 1000,
      position: [37.5, 126.8 + index * 0.01] as [number, number],
      accessibility: 1,
    }));
    const lineDistance = (from: (typeof line)[number], to: (typeof line)[number]) =>
      Math.abs(Number(from.id.slice(1)) - Number(to.id.slice(1)));
    const origin = line[0];
    const distances = line.slice(1).map((station) => lineDistance(origin, station)).sort((left, right) => left - right);
    const at = (ratio: number) => distances[Math.floor((distances.length - 1) * ratio)];
    const nearLimit = Math.max(1, at(0.45));
    const middleLimit = Math.max(nearLimit + 0.5, at(0.82));

    const choices = selectPassengerDestinations(origin, line, { seed: "bands", maxDestinations: 19, distanceKm: lineDistance });
    expect(choices).toHaveLength(19);
    for (const choice of choices) {
      expect(choice.band).toBe(choice.distanceKm <= nearLimit ? "near" : choice.distanceKm <= middleLimit ? "middle" : "far");
    }
    expect(choices.reduce((sum, choice) => sum + choice.share, 0)).toBeCloseTo(1, 12);
    expect(choices.every((choice) => choice.share > 0)).toBe(true);
  });

  it("normalizes each distance band independently of its demand scale", () => {
    const line = Array.from({ length: 13 }, (_, index) => ({
      id: `l${index}`,
      demand: 1000,
      position: [37.5, 126.8 + index * 0.01] as [number, number],
      accessibility: 1,
    }));
    const lineDistance = (from: (typeof line)[number], to: (typeof line)[number]) =>
      Math.abs(Number(from.id.slice(1)) - Number(to.id.slice(1)));
    const origin = line[0];
    const distances = line.slice(1).map((station) => lineDistance(origin, station)).sort((left, right) => left - right);
    const nearLimit = Math.max(1, distances[Math.floor((distances.length - 1) * 0.45)]);
    const nearIds = new Set(line.filter((station) => station.id !== origin.id && lineDistance(origin, station) <= nearLimit).map((station) => station.id));
    expect(nearIds.size).toBeGreaterThan(1);

    const scaled = line.map((station) => (nearIds.has(station.id) ? { ...station, demand: station.demand * 4 } : station));
    const base = selectPassengerDestinations(origin, line, { seed: "scale", maxDestinations: 12, distanceKm: lineDistance });
    const scaledChoices = selectPassengerDestinations(origin, scaled, { seed: "scale", maxDestinations: 12, distanceKm: lineDistance });
    expect(scaledChoices.map((choice) => [choice.destinationId, choice.band]))
      .toEqual(base.map((choice) => [choice.destinationId, choice.band]));
    scaledChoices.forEach((choice, index) => {
      expect(choice.weight).toBeCloseTo(base[index].weight, 9);
      expect(choice.share).toBeCloseTo(base[index].share, 9);
    });
    expect(base.some((choice) => choice.band === "near")).toBe(true);
  });

  it("selects a high-demand centre more often than a comparable neighbour", () => {
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 120; seed += 1) {
      for (const origin of stations) {
        for (const choice of selectPassengerDestinations(origin, stations, {
          seed: String(seed),
          maxDestinations: 8,
          distanceKm,
        })) {
          counts.set(choice.destinationId, (counts.get(choice.destinationId) ?? 0) + choice.share);
        }
      }
    }
    expect(counts.get("s25") ?? 0).toBeGreaterThan(counts.get("s24") ?? 0);
  });
});
