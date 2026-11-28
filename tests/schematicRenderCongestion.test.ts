import { describe, expect, it } from "vitest";
import { renderSchematic, renderSchematicTrains } from "../src/diagram/schematicRender.ts";
import type { SchematicLayout, SchematicLine, SchematicStation } from "../src/diagram/schematicLayout.ts";

const theme = { background: "#FBFAF6", surface: "#FBFAF6", ink: "#15171A", muted: "#6B7076", halo: "#FBFAF6" };

const stations: SchematicStation[] = [
  { id: "s1", name: "가람", geo: [0, 0], transfer: false, express: false },
  { id: "s2", name: "나루", geo: [0, 0], transfer: false, express: false },
  { id: "s4", name: "다리", geo: [0, 0], transfer: false, express: false },
];

const line: SchematicLine = {
  id: "r1",
  name: "1호선",
  color: "#3277ff",
  label: "1",
  status: "operational",
  paths: [["s1", "bend:0", "s2"], ["s2", "s4"]],
};

function layout(paths: string[][], positions: Array<[string, number, number]>): SchematicLayout {
  const point = (id: string) => {
    const found = positions.find(([nodeId]) => nodeId === id);
    return found ? { x: found[1], y: found[2] } : null;
  };
  const edges = paths.flatMap((path) => path.slice(1).map((id, index) => {
    const a = path[index];
    const b = id;
    const [left, right] = a < b ? [a, b] : [b, a];
    return { id: `${left}|${right}`, a: left, b: right, lineIds: ["r1"], direction: { x: 1, y: 0 } };
  }));
  return {
    positions: new Map(positions.map(([id, x, y]) => [id, { x, y }])),
    edges,
    linePaths: new Map([["r1", paths]]),
    lineOrder: new Map([["r1", 0]]),
    bendIds: new Set(positions.filter(([id]) => id.startsWith("bend:")).map(([id]) => id)),
  };
}

describe("schematic congestion and train placement", () => {
  it("keeps congestion width and the red casing across a bend-split station pair", () => {
    const schematic = layout([["s1", "bend:0", "s2"]], [["s1", 0, 0], ["bend:0", 1, 0], ["s2", 1, 1]]);
    const result = renderSchematic(schematic, stations, [line], theme, {
      unit: 64,
      showNames: false,
      congestion: { edgeCrowding: new Map([["s1|s2", 1.32]]) },
    });

    expect(result.routes).toContain('data-crowding="132"');
    expect(result.routes).toContain("#C8242C");
    expect(result.routes).toMatch(/stroke-width="15\.[89]"/);
    // 케이싱을 모두 깐 뒤 색을 그린다(뒤 노선 케이싱이 앞 노선 색을 덮지 않는다).
    expect(result.routes.indexOf('stroke="#FBFAF6"')).toBeLessThan(result.routes.indexOf('stroke="#3277ff"'));
  });

  it("keeps station names outside a thick congested line and leaves print labels where they were", () => {
    const vertical = layout([["s1", "s2", "s4"]], [["s1", 0, 0], ["s2", 0, 1], ["s4", 0, 2]]);
    const labelStarts = (congestion?: { edgeCrowding: Map<string, number> }) => {
      const result = renderSchematic(vertical, stations, [line], theme, { unit: 64, showNames: true, congestion });
      return [...result.labels.matchAll(/class="diagram-label" x="(-?[\d.]+)"[^>]*text-anchor="start"/g)].map((match) => Number(match[1]));
    };
    expect(labelStarts()).toEqual([12, 12, 12]);
    // 혼잡 180%: 선 굵기 4 + 1.8 × 9 = 20.2, 테두리 포함 반폭 14.1 → 이름은 그 바깥에서 시작한다.
    for (const x of labelStarts({ edgeCrowding: new Map([["s1|s2", 1.8], ["s2|s4", 1.8]]) })) expect(x).toBeGreaterThan(14.1);
  });

  it("places a train at a station's real progress, including on a branch", () => {
    const schematic = layout(
      [["s1", "bend:0", "s2"], ["s2", "s4"]],
      [["s1", 0, 0], ["bend:0", 0.5, 0], ["s2", 1, 0], ["s4", 2, 1]],
    );
    const result = renderSchematicTrains(schematic, [line], 64, [
      { routeId: "r1", fromNodeId: "s1", toNodeId: "s2", fraction: 1, forward: true },
      { routeId: "r1", fromNodeId: "s2", toNodeId: "s4", fraction: 1, forward: true },
    ], theme);

    expect(result.svg).toContain("translate(64 0)");
    expect(result.svg).toContain("translate(128 64)");
  });

  it("uses another route's path for a through-running train", () => {
    const owner: SchematicLine = { ...line, id: "r1", paths: [["s1", "s2"]] };
    const other: SchematicLine = { ...line, id: "r2", name: "2호선", color: "#00A84D", label: "2", paths: [["s2", "bend:2", "s4"]] };
    const through: SchematicLayout = {
      positions: new Map([
        ["s1", { x: 0, y: -1 }],
        ["s2", { x: 0, y: 0 }],
        ["bend:2", { x: 0, y: 1 }],
        ["s4", { x: 1, y: 1 }],
      ]),
      edges: [],
      linePaths: new Map([["r1", [["s1", "s2"]]], ["r2", [["s2", "bend:2", "s4"]]]]),
      lineOrder: new Map([["r1", 0], ["r2", 1]]),
      bendIds: new Set(["bend:2"]),
    };
    const result = renderSchematicTrains(through, [owner, other], 64, [
      { routeId: "r1", routeIds: ["r1", "r2"], fromNodeId: "s2", toNodeId: "s4", fraction: 0.5, forward: true },
    ], theme);

    // r2의 s2→꺾임→s4 경로 중간(0, 1)이지, 역 사이 직선(0.5, 0.5)이 아니다.
    expect(result.svg).toContain("translate(0 64)");
    expect(result.svg).not.toContain("translate(32 32)");
  });

  it("keeps a running train on the drawn elbow between stations that are not octilinear", () => {
    // 두 역이 8방향으로 맞지 않으면 노선은 모서리에서 꺾여 그려진다. 열차도 그 꺾은선 위에 있어야 한다.
    const elbow = layout([["s1", "s2"]], [["s1", 0, 0], ["s2", 1, 2]]);
    const result = renderSchematicTrains(elbow, [line], 64, [
      { routeId: "r1", fromNodeId: "s1", toNodeId: "s2", fraction: 0.5, forward: true },
    ], theme);
    const [, x, y] = result.svg.match(/translate\((-?[\d.]+) (-?[\d.]+)\)/)!.map(Number);
    const octilinear = (dx: number, dy: number) => Math.min(Math.abs(dx), Math.abs(dy), Math.abs(Math.abs(dx) - Math.abs(dy))) < 0.5;
    expect(octilinear(x, y) || octilinear(x - 64, y - 128)).toBe(true);
  });

  it("turns a stopped train along the track tangent", () => {
    const vertical = layout([["s1", "s2"]], [["s1", 0, 0], ["s2", 0, 1]]);
    const result = renderSchematicTrains(vertical, [line], 64, [
      { routeId: "r1", fromNodeId: "s2", toNodeId: "s2", fraction: 0, forward: true },
    ], theme);

    expect(result.svg).toContain("translate(0 64) rotate(90)");
  });
});
