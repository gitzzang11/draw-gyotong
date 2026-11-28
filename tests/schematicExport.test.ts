import { describe, expect, it } from "vitest";
import { diagramExportAspect, diagramExportPixelSize, fitDiagramBoxToAspect, layoutExportLegendRows } from "../src/diagram/schematicExport.ts";

describe("schematicExport", () => {
  it("uses fixed print aspects and the current canvas aspect for 화면 그대로", () => {
    expect(diagramExportAspect("wide", 100, 100)).toBeCloseTo(16 / 9);
    expect(diagramExportAspect("square", 100, 100)).toBe(1);
    expect(diagramExportAspect("a3", 100, 100)).toBeCloseTo(420 / 297);
    expect(diagramExportAspect("screen", 800, 600)).toBeCloseTo(4 / 3);
    expect(diagramExportAspect("screen", 0, 0)).toBeCloseTo(16 / 9);
  });

  it("gives PNG a concrete pixel size for every ratio", () => {
    expect(diagramExportPixelSize("wide", 100, 100)).toEqual({ width: 1920, height: 1080 });
    expect(diagramExportPixelSize("square", 100, 100)).toEqual({ width: 1600, height: 1600 });
    expect(diagramExportPixelSize("a3", 100, 100)).toEqual({ width: 3508, height: 2480 });
    expect(diagramExportPixelSize("screen", 800, 600)).toEqual({ width: 1920, height: 1440 });
  });

  it("measures the construction suffix exactly as drawn", () => {
    const rows = layoutExportLegendRows([
      { name: "A", status: "building" },
      { name: "B", status: "operational" },
    ], 200);
    expect(rows).toEqual([[{ name: "A", status: "building" }], [{ name: "B", status: "operational" }]]);
  });

  it("wraps long legends into multiple rows", () => {
    const rows = layoutExportLegendRows([
      { name: "수도권 광역급행철도 A노선" },
      { name: "수도권 광역급행철도 B노선" },
      { name: "수도권 광역급행철도 C노선" },
      { name: "수도권 광역급행철도 D노선" },
    ], 320);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.flat()).toHaveLength(4);
  });

  it("expands the content box around its centre instead of clipping it", () => {
    const wide = fitDiagramBoxToAspect({ x: 10, y: 20, width: 100, height: 100 }, 2);
    expect(wide).toEqual({ x: -40, y: 20, width: 200, height: 100 });

    const tall = fitDiagramBoxToAspect({ x: 10, y: 20, width: 100, height: 100 }, 0.5);
    expect(tall).toEqual({ x: 10, y: -30, width: 100, height: 200 });
  });
});
