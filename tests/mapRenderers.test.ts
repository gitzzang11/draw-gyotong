import { describe, expect, it, vi } from "vitest";

vi.mock("leaflet", () => {
  class LayerGroup {
    layers: unknown[] = [];
    addLayer(layer: unknown) { if (!this.layers.includes(layer)) this.layers.push(layer); return this; }
    removeLayer(layer: unknown) { this.layers = this.layers.filter((item) => item !== layer); return this; }
    getLayers() { return [...this.layers]; }
    clearLayers() { this.layers = []; return this; }
    addTo(group: LayerGroup) { group.addLayer(this); return this; }
  }
  class Polyline {
    latlngs: unknown;
    style: Record<string, unknown> = {};
    tooltip?: string;
    group?: LayerGroup;
    constructor(latlngs: unknown, style: Record<string, unknown> = {}) { this.latlngs = latlngs; this.style = style; }
    addTo(group: LayerGroup) { this.group = group; group.addLayer(this); return this; }
    setLatLngs(latlngs: unknown) { this.latlngs = latlngs; return this; }
    setStyle(style: Record<string, unknown>) { this.style = { ...this.style, ...style }; return this; }
    bringToBack() {
      if (this.group) this.group.layers = [this, ...this.group.layers.filter((layer) => layer !== this)];
      return this;
    }
    bringToFront() {
      if (this.group) this.group.layers = [...this.group.layers.filter((layer) => layer !== this), this];
      return this;
    }
    bindTooltip(value: string) { this.tooltip = value; return this; }
    unbindTooltip() { this.tooltip = undefined; return this; }
  }
  class Polygon extends Polyline {}
  class CircleMarker extends Polyline {
    latlng: unknown;
    constructor(latlng: unknown, style: Record<string, unknown> = {}) { super([], style); this.latlng = latlng; }
    setLatLng(latlng: unknown) { this.latlng = latlng; return this; }
    setRadius(radius: number) { this.style = { ...this.style, radius }; return this; }
    openTooltip() { return this; }
  }
  class Marker {
    position: { lat: number; lng: number };
    options: Record<string, any>;
    constructor(position: [number, number], options: Record<string, any>) {
      this.position = { lat: position[0], lng: position[1] };
      this.options = options;
    }
    addTo(group: LayerGroup) { group.addLayer(this); return this; }
    setLatLng(position: [number, number]) { this.position = { lat: position[0], lng: position[1] }; return this; }
    getLatLng() { return this.position; }
    setIcon(icon: unknown) { this.options.icon = icon; return this; }
    setZIndexOffset(value: number) { this.options.zIndexOffset = value; return this; }
    getElement() { return null; }
  }
  const leaflet = {
    LayerGroup,
    Polyline,
    Polygon,
    CircleMarker,
    Marker,
    layerGroup: () => new LayerGroup(),
    polyline: (points: unknown, style?: Record<string, unknown>) => new Polyline(points, style),
    polygon: (points: unknown, style?: Record<string, unknown>) => new Polygon(points, style),
    circleMarker: (point: unknown, style?: Record<string, unknown>) => new CircleMarker(point, style),
    marker: (point: [number, number], options: Record<string, any>) => new Marker(point, options),
    divIcon: (options: unknown) => options,
    latLng: (lat: number, lng: number) => ({ lat, lng }),
  };
  return { default: leaflet, ...leaflet };
});

import L from "leaflet";
import { BlueprintRenderer } from "../src/map/blueprintRenderer";
import { ConstructionRenderer } from "../src/map/constructionRenderer";
import { DepotRenderer } from "../src/map/depotRenderer";
import { chooseDepotLod, layoutDepot, metersPerPixel } from "../src/map/depotGeometry";
import { LayerManager } from "../src/map/layerManager";
import { LineRenderer, type LineRenderEntity } from "../src/map/lineRenderer";
import { StationRenderer } from "../src/map/stationRenderer";
import { TrainRenderer } from "../src/map/trainRenderer";
import { PAPER_MAP_PALETTE } from "../src/map/mapPalette";

function line(overrides: Partial<LineRenderEntity> = {}): LineRenderEntity {
  return {
    id: "line-1",
    paths: [[[37.5, 127], [37.51, 127.01]]],
    color: "#ff0000",
    selected: false,
    underConstruction: false,
    planning: false,
    paused: false,
    lod: "district",
    ...overrides,
  };
}

describe("incremental map renderers (mocked Leaflet; no DOM)", () => {
  it("escapes untrusted station and blueprint names in Leaflet tooltip HTML", () => {
    const name = '<img src=x onerror="window.pwned=1"> & 역';
    const stations = L.layerGroup();
    new StationRenderer(stations).reconcileEntities([{
      id: "unsafe-station", name, position: [37.5, 127], color: "#ff0000",
      selected: false, express: false, transfer: false, operational: true, showLabel: true,
    }], []);
    const blueprints = L.layerGroup();
    new BlueprintRenderer(blueprints).reconcileEntities([{
      id: "unsafe-blueprint", name, kind: "station", points: [[37.5, 127]],
      color: "#ff0000", selected: false, canDelete: true, valid: true,
    }]);
    for (const group of [stations, blueprints]) {
      const tooltip = (group.getLayers()[0] as L.Layer & { tooltip: string }).tooltip;
      expect(tooltip).not.toContain("<img");
      expect(tooltip).toContain("&lt;img src=x onerror=&quot;window.pwned=1&quot;&gt; &amp; 역");
    }
  });
  it("creates each managed group once and toggles visibility without duplication", () => {
    const attached = new Set<unknown>();
    const map = {
      addLayer(layer: unknown) { attached.add(layer); },
      removeLayer(layer: unknown) { attached.delete(layer); },
      hasLayer(layer: unknown) { return attached.has(layer); },
    };
    const manager = new LayerManager(map as never);
    const first = manager.get("completed-lines");
    expect(manager.get("completed-lines")).toBe(first);
    manager.setVisible("completed-lines", false);
    expect(manager.isVisible("completed-lines")).toBe(false);
    manager.setVisible("completed-lines", true);
    expect(manager.get("completed-lines")).toBe(first);
  });

  it("updates a line color and LOD without recreating its layers", () => {
    const group = L.layerGroup();
    const renderer = new LineRenderer(group);
    renderer.reconcileEntities([line()]);
    const initial = group.getLayers();
    renderer.reconcileEntities([line({ color: "#00ff00", lod: "build" })]);
    expect(group.getLayers()).toEqual(initial);
    expect(renderer.renderedIds).toEqual(new Set(["line-1"]));
  });

  it("keeps the base line unchanged and creates a selection halo with emphasis", () => {
    const group = L.layerGroup();
    const selection = L.layerGroup();
    const renderer = new LineRenderer(group, selection, "routeSelectionPane");
    renderer.reconcileEntities([line()]);
    const baseLayers = group.getLayers();
    const baseStyles = baseLayers.map((layer) => ({ ...(layer as L.Polyline & { style: Record<string, unknown> }).style }));
    renderer.reconcileEntities([line({ selected: true })]);
    expect(group.getLayers()).toEqual(baseLayers);
    expect(selection.getLayers()).toHaveLength(2);
    expect(baseLayers.map((layer) => (layer as L.Polyline & { style: Record<string, unknown> }).style)).toEqual(baseStyles);
    renderer.reconcileEntities([line({ selected: true, lod: "build" })]);
    expect(selection.getLayers()).toHaveLength(2);
    renderer.reconcileEntities([line({ selected: false, lod: "build" })]);
    expect(selection.getLayers()).toHaveLength(0);
  });

  it("keeps branch outlines below all colored strokes for a seamless junction", () => {
    const group = L.layerGroup();
    const renderer = new LineRenderer(group);
    renderer.reconcileEntities([line({
      paths: [
        [[37.5, 127], [37.51, 127.01], [37.52, 127.02]],
        [[37.51, 127.01], [37.515, 127.03]],
      ],
    })]);
    const colors = group.getLayers().map((layer) =>
      (layer as L.Polyline & { style: Record<string, unknown> }).style.color
    );
    // casing은 바탕색 (DOM 없는 테스트에서는 종이 테마 값)
    expect(colors.slice(0, 2)).toEqual([PAPER_MAP_PALETTE.surface, PAPER_MAP_PALETTE.surface]);
    expect(colors.slice(2)).toEqual(["#ff0000", "#ff0000"]);
  });

  it("moves the selection halo and emphasis when another line is selected", () => {
    const group = L.layerGroup();
    const selection = L.layerGroup();
    const renderer = new LineRenderer(group, selection);
    renderer.reconcileEntities([line({ selected: true }), line({ id: "line-2" })]);
    expect(selection.getLayers()).toHaveLength(2);
    const firstHalo = selection.getLayers()[0];
    renderer.reconcileEntities([line(), line({ id: "line-2", selected: true })]);
    expect(selection.getLayers()).toHaveLength(2);
    expect(selection.getLayers()[0]).not.toBe(firstHalo);
  });

  it("updates only the train marker when its position changes", () => {
    const lineGroup = L.layerGroup();
    const trainGroup = L.layerGroup();
    const lines = new LineRenderer(lineGroup);
    const trains = new TrainRenderer(trainGroup);
    lines.reconcileEntities([line()]);
    trains.reconcileEntities([{
      id: "train-1", position: [37.5, 127], color: "#ff0000", label: "열차", title: "열차", state: "running",
    }]);
    const routeLayers = lineGroup.getLayers();
    const marker = trainGroup.getLayers()[0] as L.Marker;
    trains.reconcileEntities([{
      id: "train-1", position: [37.51, 127.01], color: "#ff0000", label: "열차", title: "열차", state: "running",
    }]);
    expect(lineGroup.getLayers()).toEqual(routeLayers);
    expect(trainGroup.getLayers()[0]).toBe(marker);
    expect(marker.getLatLng()).toMatchObject({ lat: 37.51, lng: 127.01 });
  });

  it("keeps train icon orientation fixed across movement and turning states", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group);
    const train = {
      id: "train-1", position: [37.5, 127] as [number, number], color: "#ff0000",
      label: "열차", title: "열차", state: "running" as const,
    };
    renderer.reconcileEntities([train]);
    const marker = group.getLayers()[0] as L.Marker & { options: { icon: { html: string } } };
    const initialHtml = marker.options.icon.html;
    renderer.reconcileEntities([{ ...train, position: [37.51, 127.01], state: "turning" }]);
    expect(marker.options.icon.html).toBe(initialHtml);
    expect(marker.options.icon.html).not.toContain("rotate(");
    expect(marker.options.icon.html).not.toContain("scaleX(");
  });

  it("updates a station name without creating another station marker", () => {
    const group = L.layerGroup();
    const renderer = new StationRenderer(group);
    const station = {
      id: "station-1", name: "이전 이름", position: [37.5, 127] as [number, number],
      color: "#ff0000", selected: false, express: false, transfer: false, operational: true, showLabel: false,
    };
    renderer.reconcileEntities([station], []);
    const marker = group.getLayers()[0];
    renderer.reconcileEntities([{ ...station, name: "새 이름" }], []);
    expect(group.getLayers()).toEqual([marker]);
  });

  it("keeps blueprint ids separate from completed entity ids", () => {
    const lineGroup = L.layerGroup();
    const blueprintGroup = L.layerGroup();
    const lines = new LineRenderer(lineGroup);
    const blueprints = new BlueprintRenderer(blueprintGroup);
    lines.reconcileEntities([line({ id: "shared" })]);
    blueprints.reconcileEntities([{
      id: "blueprint:route:plan-1:shared:segment-1", kind: "route",
      points: [[37.5, 127], [37.51, 127.01]], color: "#00ffff",
      selected: true, canDelete: false, valid: true,
    }]);
    expect(lines.renderedIds).toEqual(new Set(["shared"]));
    expect(blueprints.renderedIds).toEqual(new Set(["blueprint:route:plan-1:shared:segment-1"]));
    expect(lineGroup.getLayers()).toHaveLength(2);
    expect(blueprintGroup.getLayers()).toHaveLength(1);
  });

  it("updates a depot boundary and selection without recreating its polygon", () => {
    const group = L.layerGroup();
    const renderer = new DepotRenderer(group);
    const depot = {
      id: "depot-1",
      name: "Main 차량기지",
      polygon: [[37.5, 127], [37.5, 127.01], [37.51, 127.01]] as Array<[number, number]>,
      selected: false,
      operational: true,
      connected: true,
      capacity: 4,
      assigned: 2,
      routeColor: "#17A88B",
      routePoint: null,
      routePaths: [],
      stationPoints: [],
      geometryKey: "",
      progress: null,
    };
    renderer.reconcileEntities([depot]);
    const polygon = group.getLayers()[0];
    renderer.reconcileEntities([{
      ...depot,
      polygon: [[37.5, 127], [37.5, 127.02], [37.52, 127.02]],
      selected: true,
    }]);
    expect(group.getLayers()[0]).toBe(polygon);
    expect(group.getLayers()).toHaveLength(2);
    renderer.reconcileEntities([]);
    expect(group.getLayers()).toEqual([]);
  });

  it("redraws the depot parts for a new assignment and theme restyle without recreating the polygon", () => {
    const group = L.layerGroup();
    const renderer = new DepotRenderer(group);
    const depot = {
      id: "depot-1",
      name: "Main 차량기지",
      polygon: [[37.5, 127], [37.5, 127.004], [37.5015, 127.004], [37.5015, 127]] as Array<[number, number]>,
      selected: false,
      operational: true,
      connected: true,
      capacity: 4,
      assigned: 1,
      routeColor: "#17A88B",
      routePoint: [37.499, 127.002] as [number, number],
      routePaths: [],
      stationPoints: [],
      geometryKey: "",
      progress: null,
    };
    renderer.reconcileEntities([depot]);
    const [polygon, parts] = group.getLayers() as unknown as Array<{ getLayers(): Array<{ style?: { color?: string; className?: string }; options?: { icon?: { html?: string } } }> }>;
    const html = () => parts.getLayers().map((layer) => layer.options?.icon?.html ?? "").join("");
    const drawn = (kind: string) => parts.getLayers().filter((layer) => layer.style?.className === kind && layer.style?.color === "#17A88B");
    expect(drawn("depot-train")).toHaveLength(1);
    expect(drawn("depot-berth")).toHaveLength(3);
    expect(html()).toContain("Main 차량기지");
    expect(html()).toContain("1/4");
    expect(html()).toContain("--depot-band: #17A88B");
    renderer.reconcileEntities([{ ...depot, assigned: 4 }]);
    expect(group.getLayers()[0]).toBe(polygon);
    expect(drawn("depot-train")).toHaveLength(4);
    expect(drawn("depot-berth")).toHaveLength(0);
    expect(html()).toContain("가득 4/4");
    renderer.restyle();
    expect(drawn("depot-train")).toHaveLength(4);
  });

  it("keeps every parked-train capsule inside its own berth on a large depot at the first detail zoom", () => {
    const polygon = [[37.5, 127], [37.5, 127.0062], [37.5024, 127.0062], [37.5024, 127]] as Array<[number, number]>;
    const routePoint = [37.4995, 126.9995] as [number, number];
    const zoom = 17;
    const layout = layoutDepot({ polygon, capacity: 100, assigned: 100, routePoint })!;
    const metersPerPx = metersPerPixel(zoom, layout.center[0]);
    expect(chooseDepotLod(layout, metersPerPx, zoom)).toBe("detail");
    const group = L.layerGroup();
    new DepotRenderer(group, { getZoom: () => zoom, on: vi.fn() }).reconcileEntities([{
      id: "big", name: "Big", polygon, selected: false, operational: true, connected: true, capacity: 100, assigned: 100,
      routeColor: "#17A88B", routePoint, routePaths: [], stationPoints: [], geometryKey: "", progress: null,
    }]);
    const parts = group.getLayers()[1] as unknown as { getLayers(): Array<{ latlngs?: Array<[number, number]>; style?: { className?: string; weight?: number } }> };
    const meters = (p: [number, number], q: [number, number]) =>
      Math.hypot((q[0] - p[0]) * 110574, (q[1] - p[1]) * 111320 * Math.cos((p[0] * Math.PI) / 180));
    const mid = (p: [number, number], q: [number, number]): [number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const berths = layout.slots.map(({ corners: [c0, c1, c2, c3] }) => ({ front: mid(c0, c3), back: mid(c1, c2) }));
    const trains = parts.getLayers().filter((layer) => layer.style?.className === "depot-train");
    expect(trains).toHaveLength(100);
    for (const train of trains) {
      const [a, b] = train.latlngs!;
      const center = mid(a, b);
      const berth = berths.reduce((best, slot) => (meters(mid(slot.front, slot.back), center) < meters(mid(best.front, best.back), center) ? slot : best));
      // 같은 선분에 겹쳐 그린 선 중 가장 굵은 것(외곽선)의 둥근 끝이 양 끝에서 굵기 반만큼 더 나간다.
      const outline = Math.max(...parts.getLayers().filter((layer) => layer.latlngs?.[0] === a && layer.latlngs?.[1] === b).map((layer) => layer.style!.weight!));
      const drawnPx = meters(a, b) / metersPerPx + outline;
      expect(drawnPx).toBeLessThanOrEqual(meters(berth.front, berth.back) / metersPerPx + 0.01);
    }
  });

  it("shows construction progress in the compact yard plate and keeps the unconnected state beside it", () => {
    const group = L.layerGroup();
    const zoom = { getZoom: () => 15, on: vi.fn() };
    const renderer = new DepotRenderer(group, zoom);
    renderer.reconcileEntities([{
      id: "depot-1",
      name: "Main 차량기지",
      polygon: [[37.5, 127], [37.5, 127.004], [37.5015, 127.004], [37.5015, 127]],
      selected: false,
      operational: false,
      connected: false,
      capacity: 8,
      assigned: 0,
      routeColor: null,
      routePoint: null,
      routePaths: [],
      stationPoints: [],
      geometryKey: "",
      progress: 0.45,
    }]);
    const parts = group.getLayers()[1] as unknown as { getLayers(): Array<{ style?: unknown; options?: { icon?: { html?: string } } }> };
    const html = parts.getLayers().map((layer) => layer.options?.icon?.html ?? "").join("");
    expect(html).toContain("공사 중 · 45%");
    expect(html).toContain("미연결");
    expect(html).not.toContain("Main 차량기지");
  });

  it("shows only a glyph with short state tags at district zoom", () => {
    const group = L.layerGroup();
    const zoom = { getZoom: () => 13, on: vi.fn() };
    const renderer = new DepotRenderer(group, zoom);
    renderer.reconcileEntities([{
      id: "depot-1",
      name: "Main 차량기지",
      polygon: [[37.5, 127], [37.5, 127.004], [37.5015, 127.004], [37.5015, 127]],
      selected: false,
      operational: false,
      connected: false,
      capacity: 8,
      assigned: 0,
      routeColor: null,
      routePoint: null,
      routePaths: [],
      stationPoints: [],
      geometryKey: "",
      progress: 0.45,
    }]);
    const parts = group.getLayers()[1] as unknown as { getLayers(): Array<{ style?: unknown; options?: { icon?: { html?: string } } }> };
    const html = parts.getLayers().map((layer) => layer.options?.icon?.html ?? "").join("");
    expect(html).not.toContain("0/8");
    expect(html).toContain("미연결");
    expect(html).toContain("공사 중 · 45%");
    expect(html).not.toContain("편성");
  });

  it("draws nothing for a depot without a layout at overview zoom, and a glyph at district zoom", () => {
    const entity = {
      id: "depot-x",
      name: "Broken",
      polygon: [[37.5, 127], [37.5, 127.004]] as Array<[number, number]>,
      selected: false,
      operational: true,
      connected: true,
      capacity: 4,
      assigned: 0,
      routeColor: null,
      routePoint: null,
      routePaths: [],
      stationPoints: [],
      geometryKey: "",
      progress: null,
    };
    const overviewGroup = L.layerGroup();
    new DepotRenderer(overviewGroup, { getZoom: () => 9, on: vi.fn() }).reconcileEntities([entity]);
    const overviewParts = overviewGroup.getLayers()[1] as unknown as { getLayers(): unknown[] };
    expect(overviewParts.getLayers()).toHaveLength(0);

    const districtGroup = L.layerGroup();
    new DepotRenderer(districtGroup, { getZoom: () => 12, on: vi.fn() }).reconcileEntities([entity]);
    const districtParts = districtGroup.getLayers()[1] as unknown as { getLayers(): unknown[] };
    expect(districtParts.getLayers()).toHaveLength(1);
  });

  it("exposes the drawn glyph or tag as a tap target only while something is drawn", () => {
    const entity = {
      id: "depot-1",
      name: "D",
      polygon: [[37.5, 127], [37.5, 127.004], [37.5015, 127.004], [37.5015, 127]] as Array<[number, number]>,
      selected: false,
      operational: true,
      connected: true,
      capacity: 8,
      assigned: 1,
      routeColor: null,
      routePoint: null,
      routePaths: [],
      stationPoints: [],
      geometryKey: "",
      progress: null,
    };
    let zoom = 9;
    const listeners: Array<() => void> = [];
    const renderer = new DepotRenderer(L.layerGroup(), { getZoom: () => zoom, on: (_type, listener) => listeners.push(listener) });
    renderer.reconcileEntities([entity]);
    expect(renderer.labelTarget("depot-1")).toBeNull();
    zoom = 13;
    listeners.forEach((listener) => listener());
    expect(renderer.labelTarget("depot-1")?.size).toEqual({ w: 16, h: 16 });
    zoom = 15;
    listeners.forEach((listener) => listener());
    const yard = renderer.labelTarget("depot-1");
    expect(yard?.size.h).toBe(20);
    expect(yard?.size.w).toBeGreaterThan(16);
  });
  describe("depot label cost", () => {
    const base = {
      name: "D",
      polygon: [[37.5, 127], [37.5, 127.004], [37.5015, 127.004], [37.5015, 127]] as Array<[number, number]>,
      selected: false,
      operational: true,
      connected: true,
      capacity: 8,
      assigned: 1,
      routeColor: null,
      routePoint: null,
      stationPoints: [] as Array<[number, number]>,
      progress: null,
    };
    const lengthwise = [[37.50075, 126.99], [37.50075, 127.014]] as Array<[number, number]>;

    it("does not redraw a depot when only the route geometry reference changes", () => {
      const renderer = new DepotRenderer(L.layerGroup(), { getZoom: () => 15, on: vi.fn() });
      renderer.reconcileEntities([{ ...base, id: "a", routePaths: [lengthwise], geometryKey: "k1" }]);
      const first = renderer.labelTarget("a");
      renderer.reconcileEntities([{ ...base, id: "a", routePaths: [[...lengthwise]], geometryKey: "k1" }]);
      expect(renderer.labelTarget("a")).toBe(first);
      renderer.reconcileEntities([{ ...base, id: "a", routePaths: [[...lengthwise]], geometryKey: "k2" }]);
      expect(renderer.labelTarget("a")).not.toBe(first);
    });

    it("only avoids the route for depots near the viewport, then plans a depot once it scrolls into view", () => {
      const alongNorthEdge = [[37.50165, 126.99], [37.50165, 127.014]] as Array<[number, number]>;
      const shift = (points: Array<[number, number]>) => points.map(([lat, lng]) => [lat + 3, lng + 3] as [number, number]);
      let bounds = { getSouth: () => 37.4, getNorth: () => 37.6, getWest: () => 126.9, getEast: () => 127.1 };
      const listeners: Array<() => void> = [];
      const renderer = new DepotRenderer(L.layerGroup(), { getZoom: () => 15, on: (_t, l) => listeners.push(l), getBounds: () => bounds });
      const near = { ...base, id: "near", routePaths: [alongNorthEdge], geometryKey: "n" };
      const far = { ...base, id: "far", polygon: shift(base.polygon), routePaths: [shift(alongNorthEdge)], geometryKey: "f" };
      renderer.reconcileEntities([near, far]);
      const isNorthmostAbove = (id: string, polygon: Array<[number, number]>) => {
        const placement = renderer.labelTarget(id)!.placement;
        return placement.side === "above" && placement.point[0] === Math.max(...polygon.map((p) => p[0]));
      };
      expect(isNorthmostAbove("near", base.polygon)).toBe(false);
      expect(isNorthmostAbove("far", far.polygon)).toBe(true);

      bounds = { getSouth: () => 40.4, getNorth: () => 40.6, getWest: () => 129.9, getEast: () => 130.1 };
      listeners.forEach((listener) => listener());
      expect(isNorthmostAbove("far", far.polygon)).toBe(false);
    });
  });
  it("updates construction progress without rebuilding unrelated layers", () => {
    const projectGroup = L.layerGroup();
    const draftGroup = L.layerGroup();
    const map = {
      distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
        return Math.hypot(a.lat - b.lat, a.lng - b.lng);
      },
    };
    const renderer = new ConstructionRenderer(map as never, projectGroup, draftGroup);
    const project = {
      id: "project-1",
      points: [[37.5, 127], [37.51, 127.01]] as Array<[number, number]>,
      progress: 0.25,
      ready: false,
      affected: false,
    };
    renderer.reconcileEntities([project]);
    const initial = projectGroup.getLayers();
    renderer.reconcileEntities([{ ...project, progress: 0.75 }]);
    expect(projectGroup.getLayers()).toEqual(initial);
    expect(renderer.renderedIds).toEqual(new Set(["project-1"]));
  });

  it("removes deleted ids from both the registry and Leaflet group", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group);
    renderer.reconcileEntities([{
      id: "deleted-train", position: [37.5, 127], color: "#ffffff",
      label: "삭제 열차", title: "삭제 열차", state: "stopped",
    }]);
    renderer.reconcileEntities([]);
    expect(renderer.renderedIds).toEqual(new Set());
    expect(group.getLayers()).toHaveLength(0);
  });
});
