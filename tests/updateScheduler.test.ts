import { describe, expect, it } from "vitest";
import { DirtyUpdateScheduler, domainsForUpdate } from "../src/updateScheduler";

describe("partial update dependencies", () => {
  it("does not recalculate routes or demand for a station label change", () => {
    const domains = domainsForUpdate("station-label");
    expect(domains).toEqual(["map-stations", "active-panel", "storage"]);
    expect(domains).not.toContain("network");
    expect(domains).not.toContain("demand");
  });

  it("keeps graph and route cache for fleet changes", () => {
    const domains = domainsForUpdate("fleet-service");
    expect(domains).toContain("capacity");
    expect(domains).toContain("congestion");
    expect(domains).not.toContain("network");
    expect(domains).not.toContain("routes");
  });

  it("redraws depots when a route colour changes or a fleet is assigned", () => {
    expect(domainsForUpdate("route-style")).toContain("map-depots");
    expect(domainsForUpdate("fleet-service")).toContain("map-depots");
    expect(domainsForUpdate("construction-progress")).toContain("map-depots");
  });

  it("refreshes station markers when express stops change", () => {
    const domains = domainsForUpdate("express-stops");
    expect(domains).toContain("map-stations");
    expect(domains).toContain("map-trains");
    expect(domains).toContain("capacity");
  });

  it("does not run simulation calculations for viewport changes", () => {
    expect(domainsForUpdate("viewport")).toEqual(["map-stations", "map-trains", "map-lod"]);
  });

  it("limits a route style change to line, station, train, and UI rendering", () => {
    const domains = domainsForUpdate("route-style");
    expect(domains).toEqual(["map-lines", "map-stations", "map-trains", "map-depots", "map-selection", "hud-status", "active-panel", "storage"]);
    expect(domains).not.toContain("demand");
    expect(domains).not.toContain("finance");
  });

  it("invalidates network and dependent calculations for structural changes", () => {
    const scheduler = new DirtyUpdateScheduler();
    scheduler.mark("network-structure");
    expect(scheduler.has("network")).toBe(true);
    expect(scheduler.has("demand")).toBe(true);
    expect(scheduler.consume()).toContain("routes");
    expect(scheduler.consume()).toEqual([]);
  });

  it("updates only finance UI and storage after daily settlement", () => {
    expect(domainsForUpdate("daily-settlement")).toEqual(["finance", "hud-finance", "hud-status", "active-panel", "notifications", "storage"]);
    expect(domainsForUpdate("daily-settlement")).not.toContain("map-lines");
    expect(domainsForUpdate("daily-settlement")).not.toContain("network");
    expect(domainsForUpdate("daily-settlement")).not.toContain("routes");
  });

  it("refreshes the finance HUD when a saved game is loaded", () => {
    expect(domainsForUpdate("finance-only")).toContain("hud-finance");
    expect(domainsForUpdate("finance-only")).toContain("active-panel");
  });

  it("merges duplicate requests and records their reasons", () => {
    const scheduler = new DirtyUpdateScheduler();
    scheduler.mark("clock");
    scheduler.mark("clock");
    expect(scheduler.consume()).toEqual(["map-trains", "hud-clock"]);
    scheduler.finishFlush();
    expect(scheduler.snapshot().merged).toBe(2);
    expect(scheduler.snapshot().reasons).toEqual(["clock", "clock"]);
  });

  it("defers requests made while flushing to the next cycle", () => {
    const scheduler = new DirtyUpdateScheduler();
    scheduler.mark("clock");
    expect(scheduler.consume()).toEqual(["map-trains", "hud-clock"]);
    scheduler.mark("panel");
    expect(scheduler.consume()).toEqual([]);
    scheduler.finishFlush();
    expect(scheduler.consume()).toEqual(["active-panel"]);
    scheduler.finishFlush();
  });

  it("does not enter a flush when consuming an idle scheduler", () => {
    const scheduler = new DirtyUpdateScheduler();

    expect(scheduler.consume()).toEqual([]);
    expect(scheduler.isFlushing).toBe(false);
    expect(scheduler.hasPending).toBe(false);
    expect(scheduler.snapshot().executed).toEqual({});
  });

  it("renders viewport domains after an empty consume without needing finishFlush", () => {
    const scheduler = new DirtyUpdateScheduler();
    expect(scheduler.consume()).toEqual([]);

    scheduler.mark("viewport");

    expect(scheduler.hasPending).toBe(true);
    expect(scheduler.consume()).toEqual(["map-stations", "map-trains", "map-lod"]);
    expect(scheduler.isFlushing).toBe(true);
    scheduler.finishFlush();
    expect(scheduler.isFlushing).toBe(false);
    expect(scheduler.hasPending).toBe(false);
  });

  it("keeps an active flush locked during reentrant consume and executes deferred work after finishFlush", () => {
    const scheduler = new DirtyUpdateScheduler();
    scheduler.mark("clock");
    expect(scheduler.consume()).toEqual(["map-trains", "hud-clock"]);

    expect(scheduler.consume()).toEqual([]);
    expect(scheduler.isFlushing).toBe(true);
    scheduler.mark("viewport");
    expect(scheduler.hasPending).toBe(true);
    expect(scheduler.has("map-stations")).toBe(true);
    expect(scheduler.consume()).toEqual([]);
    expect(scheduler.isFlushing).toBe(true);
    expect(scheduler.snapshot().executed["map-stations"]).toBeUndefined();

    scheduler.finishFlush();
    expect(scheduler.isFlushing).toBe(false);
    expect(scheduler.hasPending).toBe(true);
    expect(scheduler.consume()).toEqual(["map-stations", "map-trains", "map-lod"]);
    expect(scheduler.isFlushing).toBe(true);
    scheduler.finishFlush();
    expect(scheduler.isFlushing).toBe(false);
    expect(scheduler.hasPending).toBe(false);
    expect(scheduler.snapshot().executed).toEqual({ "map-trains": 2, "hud-clock": 1, "map-stations": 1, "map-lod": 1 });
  });

  it("keeps selection, mode, and construction progress isolated", () => {
    expect(domainsForUpdate("selection")).toEqual(["map-selection", "hud-status", "active-panel"]);
    expect(domainsForUpdate("mode")).toEqual(["map-selection", "hud-status", "active-panel", "workflow"]);
    expect(domainsForUpdate("construction-progress")).not.toContain("network");
    expect(domainsForUpdate("construction-progress")).not.toContain("routes");
  });

  it("refreshes real lines and removes completed plan dashes after conversion", () => {
    const domains = domainsForUpdate("plan-conversion");
    expect(domains).toContain("map-lines");
    expect(domains).toContain("map-blueprints");
    expect(domains).toContain("map-construction");
    expect(domains).toContain("hud-finance");
  });

  it.each([10, 50, 100])("merges 1,000 train ticks for %i trains into one execution cycle", () => {
    const scheduler = new DirtyUpdateScheduler();
    for (let tick = 0; tick < 1_000; tick += 1) scheduler.mark("clock");
    expect(scheduler.consume()).toEqual(["map-trains", "hud-clock"]);
    scheduler.finishFlush();
    const trace = scheduler.snapshot();
    expect(trace.executed["map-trains"]).toBe(1);
    expect(trace.executed["hud-clock"]).toBe(1);
    expect(trace.merged).toBe(1_998);
  });

  it("keeps repeated map movement and panel activity free of simulation domains", () => {
    const scheduler = new DirtyUpdateScheduler();
    for (let move = 0; move < 100; move += 1) scheduler.mark("viewport");
    for (let panel = 0; panel < 100; panel += 1) scheduler.mark("panel");
    expect(scheduler.consume()).toEqual(["map-stations", "map-trains", "map-lod", "active-panel"]);
    scheduler.finishFlush();
    expect(scheduler.snapshot().executed.network).toBeUndefined();
    expect(scheduler.snapshot().executed.demand).toBeUndefined();
  });
});
