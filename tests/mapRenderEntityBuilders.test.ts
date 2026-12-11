import { describe, expect, it, vi } from "vitest";
import {
  buildConstructionRenderEntities,
  buildDepotRenderEntities,
} from "../src/map/renderEntityBuilders.ts";

describe("map render entity builders", () => {
  it("derives depot view entities without retaining map objects or mutating game data", () => {
    const depots = [{
      id: "depot-1",
      name: "Main 차량기지",
      polygon: [[37.5, 127], [37.51, 127.01]] as Array<[number, number]>,
      capacity: 8,
      connectedRouteIds: ["line-1"],
    }];
    const isOperational = vi.fn((id: string) => id === "depot-1");

    expect(buildDepotRenderEntities(depots, {
      selectedId: "other",
      selectedDepotId: "depot-1",
      isOperational,
      routes: [{ id: "line-1", color: "#17A88B", coordinates: [[37.49, 127], [37.49, 127.02]] }],
      stations: [{ position: [37.49, 127.02], connectedRouteIds: ["line-1"] }, { position: [37.6, 127.5], connectedRouteIds: ["other-line"] }],
      fleets: [{ routeId: "line-1", sets: 3 }, { routeId: "other-line", sets: 9 }],
      projects: [],
    })).toEqual([{
      id: "depot-1",
      name: "Main 차량기지",
      polygon: [[37.5, 127], [37.51, 127.01]],
      selected: true,
      operational: true,
      connected: true,
      capacity: 8,
      assigned: 3,
      routeColor: "#17A88B",
      routePoint: [37.49, 127.005],
      routePaths: [[[37.49, 127], [37.49, 127.02]]],
      stationPoints: [[37.49, 127.02]],
      geometryKey: expect.any(String),
      progress: null,
    }]);
    expect(depots[0].connectedRouteIds).toEqual(["line-1"]);
  });

  it("never reports more assigned sets than the depot capacity and ignores unconnected routes", () => {
    const base = { name: "D", polygon: [[37.5, 127], [37.5, 127.01], [37.51, 127.01]] as Array<[number, number]>, capacity: 4 };
    const [full, orphan] = buildDepotRenderEntities([
      { ...base, id: "a", connectedRouteIds: ["r1", "r2"] },
      { ...base, id: "b", connectedRouteIds: [] },
    ], {
      isOperational: () => true,
      routes: [],
      fleets: [{ routeId: "r1", sets: 3 }, { routeId: "r2", sets: 5 }, { routeId: "r3", sets: 7 }],
      projects: [],
    });
    expect(full.assigned).toBe(4);
    expect(full.routeColor).toBeNull();
    expect(orphan).toMatchObject({ assigned: 0, connected: false, routePoint: null });
  });

  it("marks only the depot named by the map selection and clears it when the selection is null", () => {
    const depots = ["a", "b"].map((id) => ({ id, name: id, polygon: [[37.5, 127], [37.5, 127.01], [37.51, 127.01]] as Array<[number, number]>, capacity: 2, connectedRouteIds: [] }));
    const options = { isOperational: () => true, routes: [], fleets: [], projects: [] };
    expect(buildDepotRenderEntities(depots, { ...options, selectedDepotId: "b" }).map((depot) => depot.selected)).toEqual([false, true]);
    expect(buildDepotRenderEntities(depots, { ...options, selectedDepotId: null }).map((depot) => depot.selected)).toEqual([false, false]);
  });

  it("reports construction progress for a depot that is not operating yet", () => {
    const [depot] = buildDepotRenderEntities([
      { id: "d", name: "D", polygon: [[37.5, 127], [37.5, 127.01], [37.51, 127.01]], capacity: 2, connectedRouteIds: [] },
    ], {
      isOperational: () => false,
      routes: [],
      fleets: [],
      projects: [{ depotIds: ["d"], status: "building", elapsedDays: 9, durationDays: 16, delayDays: 4 }],
    });
    expect(depot.operational).toBe(false);
    expect(depot.progress).toBeCloseTo(0.45);
  });

  it("filters operating construction projects and preserves the existing progress rules", () => {
    const projects: Array<{
      id: string;
      status: string;
      coordinates: Array<[number, number]>;
      elapsedDays: number;
      durationDays: number;
      delayDays: number;
      kind: string;
    }> = [
      { id: "operating", status: "operating", coordinates: [[37.5, 127], [37.51, 127.01]], elapsedDays: 0, durationDays: 2, delayDays: 0, kind: "route" },
      { id: "short", status: "under-construction", coordinates: [[37.5, 127]], elapsedDays: 0, durationDays: 2, delayDays: 0, kind: "route" },
      { id: "ready", status: "opening-ready", coordinates: [[37.5, 127], [37.51, 127.01]], elapsedDays: 0, durationDays: 2, delayDays: 0, kind: "repair" },
      { id: "delayed", status: "under-construction", coordinates: [[37.5, 127], [37.51, 127.01]], elapsedDays: 9, durationDays: 4, delayDays: 2, kind: "edit" },
    ];

    expect(buildConstructionRenderEntities(projects)).toEqual([
      { id: "ready", points: [[37.5, 127], [37.51, 127.01]], progress: 1, ready: true, affected: true },
      { id: "delayed", points: [[37.5, 127], [37.51, 127.01]], progress: 1, ready: false, affected: true },
    ]);
  });
});
