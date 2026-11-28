import { describe, expect, it } from "vitest";
import { MetroDiagramStateOwner } from "../src/ui/metroDiagramStateOwner";

describe("MetroDiagramStateOwner", () => {
  it("owns UI preference and manual-position mutations", () => {
    const owner = new MetroDiagramStateOwner();

    owner.selectRoute("route-1");
    owner.setBackground("blueprint");
    owner.setStationNamesVisible(false);
    owner.setCompanyInfoVisible(false);
    owner.setManualPosition("station-1", { x: 120, y: 240 });

    expect(owner.current).toMatchObject({
      selectedRouteId: "route-1",
      background: "blueprint",
      showStationNames: false,
      showCompanyInfo: false,
      manualPositions: { "station-1": { x: 120, y: 240 } },
    });
  });

  it("normalizes legacy layout state with the existing version semantics", () => {
    const owner = new MetroDiagramStateOwner({
      autoPositions: { old: { x: 1, y: 2 } },
      manualPositions: { old: { x: 3, y: 4 } },
      background: "dark",
      showStationNames: false,
      showCompanyInfo: false,
      selectedRouteId: "route-2",
      layoutVersion: 2,
      networkSignature: "old-network",
    });

    expect(owner.current).toEqual({
      autoPositions: {},
      manualPositions: {},
      labelSides: {},
      background: "theme",
      showStationNames: false,
      showCompanyInfo: false,
      selectedRouteId: "route-2",
      layoutVersion: 4,
      networkSignature: "old-network",
    });
  });

  it("drops version-3 diagram positions but keeps the chosen background", () => {
    const owner = new MetroDiagramStateOwner({
      autoPositions: { a: { x: 720, y: 360 } },
      manualPositions: { a: { x: 800, y: 400 } },
      background: "blueprint",
      showStationNames: true,
      showCompanyInfo: true,
      selectedRouteId: "all",
      layoutVersion: 3,
      networkSignature: "n",
    });
    expect(owner.current).toMatchObject({ autoPositions: {}, manualPositions: {}, background: "blueprint", layoutVersion: 4 });
  });

  it("persists per-station label sides and clears them back to automatic", () => {
    const owner = new MetroDiagramStateOwner();
    owner.setLabelSide("station-1", "ne");
    owner.setLabelSide("station-2", "s");

    expect(owner.current.labelSides).toEqual({ "station-1": "ne", "station-2": "s" });

    owner.setLabelSide("station-1", null);
    expect(owner.current.labelSides).toEqual({ "station-2": "s" });

    owner.replaceLabelSides({ "station-3": "w" });
    expect(owner.current.labelSides).toEqual({ "station-3": "w" });
  });

  it("prunes only edit entries for stations that no longer exist", () => {
    const owner = new MetroDiagramStateOwner();
    owner.updateLayout({}, { keep: { x: 1, y: 2 }, ghost: { x: 3, y: 4 } }, "network");
    owner.setLabelSide("keep", "n");
    owner.setLabelSide("ghost", "s");

    owner.pruneEditEntries(new Set(["keep"]));

    expect(owner.current.manualPositions).toEqual({ keep: { x: 1, y: 2 } });
    expect(owner.current.labelSides).toEqual({ keep: "n" });
    expect(owner.current.networkSignature).toBe("network");
  });

  it("removes invalid diagram nodes without changing other saved settings", () => {
    const owner = new MetroDiagramStateOwner();
    owner.updateLayout(
      { keep: { x: 10, y: 20 }, remove: { x: 30, y: 40 } },
      { keep: { x: 50, y: 60 }, remove: { x: 70, y: 80 } },
      "network",
    );

    owner.removeNodes(new Set(["remove"]));

    expect(owner.current).toMatchObject({
      autoPositions: { keep: { x: 10, y: 20 } },
      manualPositions: { keep: { x: 50, y: 60 } },
      networkSignature: "",
    });
  });
});
