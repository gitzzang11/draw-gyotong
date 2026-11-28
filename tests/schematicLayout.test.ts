import { describe, expect, it } from "vitest";
import { buildSchematicLayout, octilinearBends, type SchematicLine, type SchematicStation } from "../src/diagram/schematicLayout";
import { renderSchematic } from "../src/diagram/schematicRender";
import { buildSchematicWaterway } from "../src/diagram/schematicWaterway";

function station(id: string, lat: number, lng: number, transfer = false): SchematicStation {
  return { id, name: id, geo: [lat, lng], transfer, express: false };
}

function line(id: string, paths: string[][], status: SchematicLine["status"] = "operational"): SchematicLine {
  return { id, name: `${id}호선`, color: "#1D4FA0", label: id, status, paths };
}

const theme = { background: "#FBFAF6", surface: "#FBFAF6", ink: "#15171A", muted: "#6B7076", halo: "#FBFAF6" };

describe("schematic layout", () => {
  it("draws a straight east-west line on one row with even spacing", () => {
    const stations = ["a", "b", "c", "d", "e"].map((id, index) => station(id, 37.5 + (index % 2) * 0.0004, 127 + index * 0.012));
    const layout = buildSchematicLayout(stations, [line("1", [["a", "b", "c", "d", "e"]])]);
    const ys = ["a", "b", "c", "d", "e"].map((id) => layout.positions.get(id)!.y);
    expect(new Set(ys).size).toBe(1);
    const xs = ["a", "b", "c", "d", "e"].map((id) => layout.positions.get(id)!.x);
    for (let index = 1; index < xs.length; index += 1) expect(xs[index] - xs[index - 1]).toBeGreaterThanOrEqual(1);
    expect(layout.edges.every((edge) => Math.abs(edge.direction.x) === 1 && edge.direction.y === 0)).toBe(true);
  });

  it("keeps crossing lines octilinear, apart and on the half grid", () => {
    const stations = [
      station("w2", 37.5, 126.96), station("w1", 37.5, 126.98), station("x", 37.5, 127.0, true), station("e1", 37.5, 127.02), station("e2", 37.5, 127.04),
      station("n2", 37.52, 127.0), station("n1", 37.51, 127.0), station("s1", 37.49, 127.0), station("s2", 37.48, 127.0),
    ];
    const layout = buildSchematicLayout(stations, [line("1", [["w2", "w1", "x", "e1", "e2"]]), line("2", [["n2", "n1", "x", "s1", "s2"]])]);
    const points = [...layout.positions.values()];
    for (const point of points) {
      expect(Number.isInteger(point.x * 2)).toBe(true);
      expect(Number.isInteger(point.y * 2)).toBe(true);
    }
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) expect(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)).toBeGreaterThanOrEqual(0.9);
    }
    // 가로선은 한 줄, 세로선은 한 열
    expect(new Set(["w2", "w1", "x", "e1", "e2"].map((id) => layout.positions.get(id)!.y)).size).toBe(1);
    expect(new Set(["n2", "n1", "x", "s1", "s2"].map((id) => layout.positions.get(id)!.x)).size).toBe(1);
  });

  it("is deterministic and keeps hand-placed stations where the player put them", () => {
    const stations = ["a", "b", "c", "d"].map((id, index) => station(id, 37.5 + index * 0.008, 127 + index * 0.01));
    const lines = [line("1", [["a", "b", "c", "d"]])];
    const first = buildSchematicLayout(stations, lines);
    const second = buildSchematicLayout(stations, lines);
    expect([...first.positions]).toEqual([...second.positions]);
    const pinned = buildSchematicLayout(stations, lines, { c: { x: 5, y: -3 } });
    expect(pinned.positions.get("c")).toEqual({ x: 5, y: -3 });
  });

  it("records every line that shares a stretch of track on that edge", () => {
    const stations = [station("a", 37.5, 127), station("b", 37.5, 127.01, true), station("c", 37.5, 127.02, true), station("d", 37.5, 127.03), station("e", 37.51, 127.03)];
    const layout = buildSchematicLayout(stations, [line("1", [["a", "b", "c", "d"]]), line("2", [["b", "c", "e"]])]);
    const shared = layout.edges.find((edge) => edge.id === "b|c")!;
    expect(shared.lineIds).toEqual(["1", "2"]);
  });

  it("follows the real track shape where it turns between two stations", () => {
    // a에서 동쪽으로 가다 남쪽으로 꺾여 b에 닿는 선로(ㄱ자). 역끼리 이으면 대각선이 되지만 실제 선형대로 꺾여야 한다.
    const stations = [station("a", 37.5, 127), station("b", 37.48, 127.025), station("c", 37.46, 127.025)];
    const track: Array<[number, number]> = [[37.5, 127], [37.5, 127.01], [37.5, 127.025], [37.49, 127.025], [37.48, 127.025]];
    const lines: SchematicLine[] = [{ ...line("1", [["a", "b", "c"]]), tracks: { "a>b": track } }];
    const layout = buildSchematicLayout(stations, lines);
    expect(layout.bendIds.size).toBe(1);
    const [bend] = [...layout.bendIds];
    expect(layout.linePaths.get("1")).toEqual([["a", bend, "b", "c"]]);
    const a = layout.positions.get("a")!;
    const corner = layout.positions.get(bend)!;
    const b = layout.positions.get("b")!;
    expect(corner.y).toBe(a.y); // 동쪽으로 곧게
    expect(corner.x).toBeGreaterThan(a.x);
    expect(b.x).toBe(corner.x); // 그다음 남쪽으로
    expect(b.y).toBeGreaterThan(corner.y);
    // 꺾임점에는 역 기호·역명을 그리지 않는다.
    const result = renderSchematic(layout, stations, lines, theme, { unit: 64, showNames: true });
    expect(result.stations.match(/class="diagram-station"/g)).toHaveLength(3);
    expect(result.stationPoints.has(bend)).toBe(false);
    const paths = [...result.routes.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toBe(paths[1]);
    expect(paths[1].match(/ Q /g)).toHaveLength(1);
  });

  it("keeps lines straight or 45° without sharp turns when station spacing is uneven", () => {
    // 동남동으로 비스듬히 가는 노선(역 간격이 들쭉날쭉)과 그 중간에서 북동으로 갈라지는 노선
    const main = Array.from({ length: 18 }, (_, index) => {
      const distance = Array.from({ length: index }, (_, k) => 0.006 + 0.005 * Math.abs(Math.sin(k * 1.7))).reduce((sum, value) => sum + value, 0);
      return station(`m${index}`, 37.5 - distance * Math.sin(0.45) + 0.0015 * Math.sin(index * 0.9), 127 + distance * Math.cos(0.45));
    });
    const branch = Array.from({ length: 12 }, (_, index) => {
      const north = Array.from({ length: index + 1 }, (_, k) => 0.0055 * (1 + 0.4 * Math.sin(k))).reduce((sum, value) => sum + value, 0);
      return station(`b${index}`, main[6].geo[0] + north, main[6].geo[1] + (index + 1) * 0.0065);
    });
    const stations = [...main, ...branch];
    const lines = [line("1", [main.map((item) => item.id)]), line("2", [[main[6].id, ...branch.map((item) => item.id)]])];
    const layout = buildSchematicLayout(stations, lines);
    const edges = new Map(layout.edges.map((edge) => [edge.id, edge]));
    for (const path of [...layout.linePaths.values()].flat()) {
      // 그려지는 중심선(8방향이 아닌 구간의 꺾임 포함)
      const points = [layout.positions.get(path[0])!];
      for (let index = 1; index < path.length; index += 1) {
        const edge = edges.get(path[index - 1] < path[index] ? `${path[index - 1]}|${path[index]}` : `${path[index]}|${path[index - 1]}`)!;
        const bends = octilinearBends(layout.positions.get(edge.a)!, layout.positions.get(edge.b)!, edge.direction);
        points.push(...(edge.a === path[index - 1] ? bends : [...bends].reverse()), layout.positions.get(path[index])!);
      }
      for (let index = 1; index < points.length - 1; index += 1) {
        const before = Math.atan2(points[index].y - points[index - 1].y, points[index].x - points[index - 1].x);
        const after = Math.atan2(points[index + 1].y - points[index].y, points[index + 1].x - points[index].x);
        const turn = Math.abs(((after - before + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        expect(turn).toBeLessThan(Math.PI / 2 - 0.01);
      }
    }
  });

  it("bends a non-octilinear edge once, preferring the edge's own direction first", () => {
    expect(octilinearBends({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 1, y: 0 })).toEqual([]);
    expect(octilinearBends({ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 1, y: 1 })).toEqual([]);
    expect(octilinearBends({ x: 0, y: 0 }, { x: 3, y: 1 }, { x: 1, y: 0 })).toEqual([{ x: 2, y: 0 }]);
    expect(octilinearBends({ x: 0, y: 0 }, { x: 3, y: 1 }, { x: 1, y: 1 })).toEqual([{ x: 1, y: 1 }]);
  });
});

describe("manual station placement", () => {
  // 역을 끌어 놓으면 화면의 모든 자동 위치가 고정 위치로 남는다. 놓은 역이 이웃과 가까워도
  // 놓은 역이 아니라 이웃(자동 위치)이 비켜 가야 한다.
  it.each(["b", "d"])("keeps the dragged station %s where it was dropped and moves the automatic neighbour", (dragged) => {
    const stations = ["a", "b", "c", "d", "e"].map((id, index) => station(id, 37.5, 127 + index * 0.01));
    const lines = [line("1", [["a", "b", "c", "d", "e"]])];
    const automatic = { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, c: { x: 2, y: 0 }, d: { x: 3, y: 0 }, e: { x: 4, y: 0 } };
    const drop = dragged === "b" ? { x: 1.5, y: 0 } : { x: 2.5, y: 0 };
    const layout = buildSchematicLayout(stations, lines, { ...automatic, [dragged]: drop }, new Set([dragged]));

    expect(layout.positions.get(dragged)).toEqual(drop);
    const neighbour = layout.positions.get("c")!;
    expect(Math.hypot(neighbour.x - drop.x, neighbour.y - drop.y)).toBeGreaterThanOrEqual(0.9);
  });
});

describe("schematic render", () => {
  it("keeps short fillets clear of adjacent corners", () => {
    const stations = [station("a", 37.5, 127), station("b", 37.5, 127.01), station("c", 37.49, 127.01)];
    const lines = [line("1", [["a", "b", "c"]])];
    const layout = buildSchematicLayout(stations, lines, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, c: { x: 1, y: 2 } });
    const result = renderSchematic(layout, stations, lines, theme, { unit: 16, showNames: false });
    expect(result.routes).toContain('d="M 0 0 L 9.6 0 Q 16 0 16 6.4 L 16 32"');
  });

  it("preserves a straight route through a middle station", () => {
    const stations = [station("a", 37.5, 127), station("b", 37.5, 127.01), station("c", 37.5, 127.02)];
    const lines = [line("1", [["a", "b", "c"]])];
    const layout = buildSchematicLayout(stations, lines, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, c: { x: 2, y: 0 } });
    expect(renderSchematic(layout, stations, lines, theme, { unit: 64, showNames: false }).routes).not.toMatch(/\bQ /);
  });

  it("draws a capsule across parallel rail centers while retaining the express dot", () => {
    const stations = [station("a", 37.5, 127), { ...station("b", 37.5, 127.01), express: true }, station("c", 37.5, 127.02)];
    const lines = [line("1", [["a", "b", "c"]]), line("2", [["a", "b", "c"]])];
    const layout = buildSchematicLayout(stations, lines, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, c: { x: 2, y: 0 } });
    const result = renderSchematic(layout, stations, lines, theme, { unit: 64, showNames: false });
    const marker = result.stations.match(/data-station-id="b"[^>]*>(.*?)<\/g>/)?.[1];
    expect(marker).toMatch(/<rect [^>]*rx="[^"]+"[^>]*fill="#FBFAF6" stroke="#15171A" stroke-width="3"/);
    expect(marker).toContain('<circle cx="64" cy="0" r="3" fill="#15171A"/>');
  });

  it("keeps the transfer marker and express dot when a mixed shared/solo path is reversed", () => {
    const stations = [station("a", 37.5, 127), { ...station("b", 37.5, 127.01), transfer: true, express: true }, station("c", 37.5, 127.02)];
    const pinned = { a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, c: { x: 8, y: 0 } };
    const forwardLines = [line("1", [["a", "b", "c"]]), line("2", [["a", "b"]])];
    const reverseLines = [line("1", [["c", "b", "a"]]), line("2", [["a", "b"]])];
    const forward = renderSchematic(buildSchematicLayout(stations, forwardLines, pinned), stations, forwardLines, theme, { unit: 64, showNames: false });
    const reversed = renderSchematic(buildSchematicLayout(stations, reverseLines, pinned), stations, reverseLines, theme, { unit: 64, showNames: false });
    const marker = (result: typeof forward) => result.stations.match(/data-station-id="b"[^>]*>(.*?)<\/g>/)?.[1];
    expect(marker(forward)).toMatch(/^<rect /);
    expect(marker(forward)).toContain('width="28"');
    expect(marker(reversed)).toBe(marker(forward));
    expect(marker(forward)).toContain('<circle cx="256" cy="0" r="3" fill="#15171A"/>');
  });

  it("uses a round hub for a crossing instead of widening the two lines into a capsule", () => {
    const stations = [station("a", 37.5, 127), station("b", 37.5, 127.01), station("c", 37.5, 127.02), station("d", 37.51, 127.01)];
    const lines = [line("1", [["a", "b", "c"]]), line("2", [["b", "d"]])];
    const layout = buildSchematicLayout(stations, lines, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, c: { x: 2, y: 0 }, d: { x: 1, y: -1 } });
    const result = renderSchematic(layout, stations, lines, theme, { unit: 64, showNames: false });
    const marker = result.stations.match(/data-station-id="b"[^>]*>(.*?)<\/g>/)?.[1];
    expect(marker).toMatch(/^<circle cx="64" cy="0" r="[^"]+" fill="#FBFAF6" stroke="#15171A" stroke-width="3"\/>$/);
  });

  it("draws stations, terminal line marks, names and dashed lines under construction", () => {
    const stations = [station("a", 37.5, 127), station("b", 37.5, 127.01, true), station("c", 37.5, 127.02), station("d", 37.51, 127.01)];
    const lines = [line("1", [["a", "b", "c"]]), line("2", [["d", "b"]], "building")];
    const layout = buildSchematicLayout(stations, lines);
    const result = renderSchematic(layout, stations, lines, theme, { unit: 64, showNames: true });
    expect(result.stations.match(/class="diagram-station"/g)).toHaveLength(4);
    // 종착역 표지: 1호선 양끝(a, c) + 2호선 끝(d). 2호선의 b는 1호선과 만나는 역이지만 2호선으로는 끝이라 표지가 붙는다.
    expect(result.stations.match(/diagram-terminal-mark/g)?.length).toBe(4);
    expect(result.labels.match(/class="diagram-label"/g)).toHaveLength(4);
    expect(result.routes).toContain('stroke-dasharray="14 8"');
    expect(result.stationPoints.size).toBe(4);
    const hidden = renderSchematic(layout, stations, lines, theme, { unit: 64, showNames: false });
    expect(hidden.labels).toBe("");
  });
});

describe("schematic waterway", () => {
  const pathPoints = (path: string) => path.split(/(?=M)/).map((part) => [...part.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const));

  it("draws the city's major rivers and the sea in octilinear shapes", () => {
    // 부산 도심을 지나는 노선: 서면 → 부산역 → 남포, 서면 → 광안 → 해운대
    const stations = [
      station("seomyeon", 35.1578, 129.06), station("busanStation", 35.1149, 129.0397), station("nampo", 35.0977, 129.035),
      station("gwangan", 35.1574, 129.113), station("haeundae", 35.1631, 129.159),
    ];
    const lines = [line("1", [["seomyeon", "busanStation", "nampo"]]), line("2", [["seomyeon", "gwangan", "haeundae"]])];
    const layout = buildSchematicLayout(stations, lines);
    const options = { layout, stations, unit: 64, background: "blueprint" } as const;
    const water = buildSchematicWaterway({ ...options, cityId: "busan" })!;

    // 주요 하천만 그린다(작은 지류는 빼서 노선도가 어지럽지 않게).
    expect(new Set(water.bands.map((band) => band.name))).toEqual(new Set(["낙동강", "서낙동강", "수영강", "온천천"]));
    expect(water.bands.find((band) => band.name === "낙동강")?.width).toBe(36);
    expect(water.bands.find((band) => band.name === "수영강")?.width).toBe(14);
    expect(water.areas.map((area) => area.kind)).toEqual(["sea"]);
    expect(water.color).toBe("#254A65");
    for (const path of [...water.bands.map((band) => band.path), ...water.areas.map((area) => area.path)]) {
      expect(path).not.toMatch(/NaN|Infinity/);
      for (const points of pathPoints(path)) {
        for (let index = 1; index < points.length; index += 1) {
          const dx = Math.abs(points[index][0] - points[index - 1][0]);
          const dy = Math.abs(points[index][1] - points[index - 1][1]);
          expect(Math.min(dx, dy, Math.abs(dx - dy))).toBeLessThanOrEqual(0.101);
        }
      }
    }
    expect(buildSchematicWaterway({ ...options, cityId: "unknown" })).toBeNull();
  });

  it("places water where it lies relative to the stations and skips water outside the clip", () => {
    // 두 역의 실제 위치를 노선도의 (-2, 0)·(2, 0)에 고정하면, 두 역을 잇는 강은 그 사이를 곧게 지난다.
    const stations = [station("west", 36.37, 127.38), station("east", 36.37, 127.4)];
    const lines = [line("1", [["west", "east"]])];
    const layout = buildSchematicLayout(stations, lines, { west: { x: -2, y: 0 }, east: { x: 2, y: 0 } });
    const data = { rivers: [{ name: "시험강", tier: 2 as const, points: [36.37, 127.38, 36.37, 127.39, 36.37, 127.4] }], areas: [] };
    const water = buildSchematicWaterway({ layout, stations, unit: 64, background: "light", cityId: "daejeon", data });
    expect(water?.bands).toEqual([{ name: "시험강", path: "M -128 0 L 128 0", width: 14 }]);
    const far = buildSchematicWaterway({ layout, stations, unit: 64, background: "light", cityId: "daejeon", data, clip: { x: 1000, y: 1000, width: 100, height: 100 } });
    expect(far).toBeNull();
  });
});
