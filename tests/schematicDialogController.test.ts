import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SchematicDialogController, type DiagramGraph } from "../src/diagram/schematicDialogController.ts";
import { MetroDiagramStateOwner } from "../src/ui/metroDiagramStateOwner.ts";

class FakeClassList {
  private readonly values = new Set<string>();
  add(value: string) {
    this.values.add(value);
  }
  remove(value: string) {
    this.values.delete(value);
  }
  contains(value: string) {
    return this.values.has(value);
  }
}

type Handler = (event: unknown) => void;

class FakeNode {
  hidden = false;
  innerHTML = "";
  textContent = "";
  value = "";
  checked = false;
  files: File[] = [];
  dataset: Record<string, string> = {};
  classList = new FakeClassList();
  private readonly attributes = new Map<string, string>();
  private readonly handlers = new Map<string, Handler[]>();

  addEventListener(type: string, handler: Handler) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }
  emit(type: string, event: unknown = {}) {
    for (const handler of this.handlers.get(type) ?? []) handler(event);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  toggleAttribute(name: string, force?: boolean) {
    const enabled = force ?? !this.attributes.has(name);
    if (enabled) this.attributes.set(name, "");
    else this.attributes.delete(name);
    return enabled;
  }
  setPointerCapture() {}
  getScreenCTM() {
    return identityMatrix;
  }
  getBoundingClientRect() {
    return { width: 100, height: 100 };
  }
  click() {
    this.emit("click");
  }
}

class FakeLatLng {
  constructor(readonly lat: number, readonly lng: number) {}
  distanceTo(other: FakeLatLng) {
    return Math.hypot(this.lat - other.lat, this.lng - other.lng) * 111_320;
  }
}

const identityMatrix = {
  a: 1,
  b: 0,
  c: 0,
  d: 1,
  e: 0,
  f: 0,
  inverse() {
    return identityMatrix;
  },
};

class FakePoint {
  constructor(readonly x: number, readonly y: number) {}
  matrixTransform(matrix: typeof identityMatrix) {
    return { x: matrix.a * this.x + matrix.c * this.y + matrix.e, y: matrix.b * this.x + matrix.d * this.y + matrix.f };
  }
}

const node = (id: string, name: string, options: { lat: number; lng: number; routeIds?: string[]; geo?: FakeLatLng }) => ({
  id,
  station: { name },
  sourceStationIds: [id],
  geo: options.geo ?? new FakeLatLng(options.lat, options.lng),
  routeIds: options.routeIds ?? ["r1"],
  terminal: false,
  branch: false,
  express: false,
});

function twoStationGraph(): DiagramGraph {
  const s1 = node("s1", "가람역", { lat: 37.5, lng: 127 });
  const s2 = node("s2", "나루역", { lat: 37.52, lng: 127.03 });
  const track = [new FakeLatLng(37.5, 127), new FakeLatLng(37.51, 127.015), new FakeLatLng(37.52, 127.03)];
  return {
    nodes: new Map([["s1", s1], ["s2", s2]]),
    paths: [{
      id: "r1:0",
      route: { id: "r1", name: "1호선", color: "#3277ff" },
      pathIndex: 0,
      nodeIds: ["s1", "s2"],
      stationIds: ["s1", "s2"],
      track,
      stationProgress: [0, 1],
      branch: false,
    }],
    adjacency: new Map([["s1", new Set(["s2"])], ["s2", new Set(["s1"])]]),
  } as unknown as DiagramGraph;
}

function setup(options: { graph?: () => DiagramGraph } = {}) {
  const screen = new FakeNode();
  screen.hidden = true;
  const body = new FakeNode();
  const routeFilter = new FakeNode();
  const backgroundSelect = new FakeNode();
  backgroundSelect.value = "theme";
  const labelsToggle = new FakeNode();
  labelsToggle.checked = true;
  const companyToggle = new FakeNode();
  companyToggle.checked = true;
  const importShareInput = new FakeNode();
  const svg = new FakeNode();
  svg.setAttribute("hidden", "");
  const layers = {
    backgroundLayer: new FakeNode(),
    routeLayer: new FakeNode(),
    stationLayer: new FakeNode(),
    labelLayer: new FakeNode(),
    companyLayer: new FakeNode(),
  };
  const emptyState = new FakeNode();
  const status = new FakeNode();
  const routeLegend = new FakeNode();
  const companyName = new FakeNode();
  const resetLayoutButton = new FakeNode();
  const fitButton = new FakeNode();
  const state = new MetroDiagramStateOwner();
  const log: string[] = [];
  const controller = new SchematicDialogController(
    {
      screen: screen as unknown as HTMLElement,
      body: body as unknown as HTMLElement,
      closeButton: new FakeNode() as unknown as HTMLButtonElement,
      routeFilter: routeFilter as unknown as HTMLSelectElement,
      backgroundSelect: backgroundSelect as unknown as HTMLSelectElement,
      labelsToggle: labelsToggle as unknown as HTMLInputElement,
      companyToggle: companyToggle as unknown as HTMLInputElement,
      resetLayoutButton: resetLayoutButton as unknown as HTMLButtonElement,
      saveSvgButton: new FakeNode() as unknown as HTMLButtonElement,
      fitButton: fitButton as unknown as HTMLButtonElement,
      exportShareButton: new FakeNode() as unknown as HTMLButtonElement,
      importShareButton: new FakeNode() as unknown as HTMLButtonElement,
      importShareInput: importShareInput as unknown as HTMLInputElement,
      companyName: companyName as unknown as HTMLElement,
      svg: svg as unknown as SVGSVGElement,
      ...(Object.fromEntries(Object.entries(layers).map(([key, value]) => [key, value as unknown as SVGGElement])) as {
        backgroundLayer: SVGGElement; routeLayer: SVGGElement; stationLayer: SVGGElement; labelLayer: SVGGElement; companyLayer: SVGGElement;
      }),
      emptyState: emptyState as unknown as HTMLElement,
      status: status as unknown as HTMLElement,
      routeLegend: routeLegend as unknown as HTMLElement,
    },
    {
      state,
      buildGraph: options.graph ?? twoStationGraph,
      listRoutes: () => [{ id: "r1", name: "1호선", color: "#3277ff", coordinates: [[37.5, 127], [37.52, 127.03]] }] as never,
      routeStatus: () => "operational",
      networkInfo: () => ({ title: "테스트 철도망", cityName: "서울", cityId: "seoul", gameVersion: "0.4.0", cityDataVersion: "korea-cities-1" }),
      onOpen: () => log.push("open"),
      requestStateSave: () => log.push("request-state-save"),
      saveSlot: (label) => log.push(`save:${label}`),
      notify: (message) => log.push(`notify:${message}`),
      exportShare: () => log.push("export"),
      importShare: () => log.push("import"),
      createShareId: () => "share-diagram-test",
    },
  );
  return {
    controller, state, log, screen, body, svg, emptyState, status, companyName, routeFilter, backgroundSelect, labelsToggle, importShareInput, resetLayoutButton, layers, routeLegend,
  };
}

const dragEvent = (pointerId: number, target: unknown, clientX: number, clientY: number) => ({
  pointerId,
  target,
  clientX,
  clientY,
  preventDefault() {},
});

const stationTarget = (stationId: string) => ({
  closest: (selector: string) => (selector.includes(".diagram-station") ? { dataset: { stationId } } : null),
});

describe("SchematicDialogController", () => {
  let originalDOMPoint: unknown;
  beforeEach(() => {
    originalDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = FakePoint;
  });
  afterEach(() => {
    if (originalDOMPoint === undefined) delete (globalThis as { DOMPoint?: unknown }).DOMPoint;
    else (globalThis as { DOMPoint?: unknown }).DOMPoint = originalDOMPoint;
  });

  it("opens the workspace and draws the current network", () => {
    const { controller, screen, body, status, layers, svg } = setup();

    controller.open();

    expect(screen.hidden).toBe(false);
    expect(body.classList.contains("diagram-open")).toBe(true);
    expect(status.textContent).toBe("1개 노선 · 2개 역 · 환승 0개 · 손으로 옮긴 역 0개");
    expect(layers.stationLayer.innerHTML).toContain('data-station-id="s1"');
    expect(layers.labelLayer.innerHTML).toContain("가람역");
    expect(layers.routeLayer.innerHTML).toContain('stroke="#3277ff"');
    expect(svg.getAttribute("viewBox")).not.toBeNull();
  });

  it("closes a circular route into a ring without terminal marks", () => {
    // 여섯 역을 도는 순환선. 선로는 시작 자리로 돌아오고, 역은 선로 위 위치 순서로 한 번씩만 온다.
    const angles = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5].map((step) => (step / 6) * Math.PI * 2);
    const stationNodes = angles.map((angle, index) => node(`s${index}`, `역${index}`, { lat: 37.5 + Math.sin(angle) * 0.03, lng: 127 + Math.cos(angle) * 0.04 }));
    const track = Array.from({ length: 49 }, (_, index) => {
      const angle = (index / 48) * Math.PI * 2;
      return new FakeLatLng(37.5 + Math.sin(angle) * 0.03, 127 + Math.cos(angle) * 0.04);
    });
    const ids = stationNodes.map((item) => item.id);
    const graph = () => ({
      nodes: new Map(stationNodes.map((item) => [item.id, item])),
      paths: [{
        id: "r1:0",
        route: { id: "r1", name: "2호선", color: "#2E9E4F" },
        pathIndex: 0,
        nodeIds: ids,
        stationIds: ids,
        track,
        stationProgress: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5].map((step) => step / 6),
        branch: false,
        loop: true,
      }],
      adjacency: new Map(),
    }) as unknown as DiagramGraph;
    const { controller, layers } = setup({ graph });

    controller.open();

    expect(layers.stationLayer.innerHTML).not.toContain("diagram-terminal-mark");
    const route = layers.routeLayer.innerHTML.match(/class="diagram-route"[^>]*\bd="([^"]+)"/)?.[1] ?? "";
    const points = [...route.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
    // 마지막 역에서 첫 역으로 돌아와 고리가 닫힌다.
    expect(points.length).toBeGreaterThan(6);
    expect(points[points.length - 1]).toEqual(points[0]);
  });

  it("does not zoom out past the full view", () => {
    const { controller, svg } = setup();
    controller.open();
    const fitted = svg.getAttribute("viewBox");
    const wheel = (deltaY: number) => svg.emit("wheel", { deltaY, clientX: 0, clientY: 0, preventDefault() {} });

    wheel(2000);
    expect(svg.getAttribute("viewBox")).toBe(fitted);

    wheel(-300);
    expect(svg.getAttribute("viewBox")).not.toBe(fitted);
    wheel(2000);
    expect(svg.getAttribute("viewBox")).toBe(fitted);
  });

  it("pans only when zoomed in and keeps the view inside the diagram", () => {
    const { controller, svg } = setup();
    controller.open();
    const fitted = svg.getAttribute("viewBox")!;
    const [fx, fy, fw, fh] = fitted.split(" ").map(Number);
    const empty = { closest: () => null };
    const drag = (dx: number, dy: number) => {
      svg.emit("pointerdown", dragEvent(7, empty, 0, 0));
      svg.emit("pointermove", dragEvent(7, empty, dx, dy));
      svg.emit("pointerup", dragEvent(7, empty, dx, dy));
    };

    // 전체 보기에서는 끌어도 움직이지 않는다.
    drag(5000, 5000);
    expect(svg.getAttribute("viewBox")).toBe(fitted);

    // 확대하면 움직이지만 노선도 범위를 넘지 않는다.
    svg.emit("wheel", { deltaY: -400, clientX: fx + fw / 2, clientY: fy + fh / 2, preventDefault() {} });
    const zoomed = svg.getAttribute("viewBox")!;
    drag(-30, 0);
    expect(svg.getAttribute("viewBox")).not.toBe(zoomed);
    for (const [dx, dy] of [[100_000, 100_000], [-100_000, -100_000]]) {
      drag(dx, dy);
      const [x, y, w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
      expect(x).toBeGreaterThanOrEqual(fx - 0.1);
      expect(y).toBeGreaterThanOrEqual(fy - 0.1);
      expect(x + w).toBeLessThanOrEqual(fx + fw + 0.1);
      expect(y + h).toBeLessThanOrEqual(fy + fh + 0.1);
    }
  });

  it("shows the empty state instead of an empty diagram when no route is drawn", () => {
    const { controller, svg, emptyState, status, layers } = setup({
      graph: () => ({ nodes: new Map(), paths: [], adjacency: new Map() }) as unknown as DiagramGraph,
    });

    controller.open();

    expect(emptyState.hidden).toBe(false);
    expect(svg.hasAttribute("hidden")).toBe(true);
    expect(status.textContent).toBe("실제 노선 대기");
    expect(layers.routeLayer.innerHTML).toBe("");
  });

  it("pins a station dropped on the diagram at a half-unit position and saves it", () => {
    const { controller, state, log, svg, body, layers } = setup();
    controller.open();
    log.length = 0;

    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    expect(body.classList.contains("diagram-dragging")).toBe(true);
    svg.emit("pointermove", dragEvent(1, stationTarget("s1"), 100, 40));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 100, 40));

    expect(state.current.manualPositions.s1).toEqual({ x: 1.5, y: 0.5 });
    expect(Object.keys(state.current.autoPositions).length).toBeGreaterThan(0);
    expect(state.current.networkSignature).not.toBe("");
    expect(body.classList.contains("diagram-dragging")).toBe(false);
    expect(log).toEqual(["request-state-save", "save:노선도 배치 저장"]);
    expect(layers.stationLayer.innerHTML).toContain('data-station-id="s1"');
  });

  it("resets manual positions, saves the automatic layout and reports it", () => {
    const { controller, state, log, resetLayoutButton } = setup();
    controller.open();
    state.setManualPosition("s1", { x: 4, y: 4 });
    log.length = 0;

    resetLayoutButton.emit("click");

    expect(state.current.manualPositions).toEqual({});
    expect(log).toEqual(["request-state-save", "save:노선도 자동 배치", "notify:손으로 옮긴 역을 지우고 노선도를 다시 배치했습니다."]);
  });

  it("changes background and station names through the state owner", () => {
    const { controller, state, backgroundSelect, labelsToggle, layers, screen } = setup();
    controller.open();

    backgroundSelect.value = "blueprint";
    backgroundSelect.emit("change");
    expect(state.current.background).toBe("blueprint");
    expect(screen.dataset.background).toBe("blueprint");
    expect(layers.backgroundLayer.innerHTML).toContain("#0B2D48");

    labelsToggle.checked = false;
    labelsToggle.emit("change");
    expect(state.current.showStationNames).toBe(false);
    expect(layers.labelLayer.innerHTML).toBe("");
  });

  it("exports station positions in screen units for sharing", () => {
    const { controller } = setup();

    const share = controller.buildShareData();

    expect(share.kind).toBe("metro-diagram");
    expect(share.shareId).toBe("share-diagram-test");
    expect(share.cityId).toBe("seoul");
    expect(share.network).toMatchObject({ title: "테스트 철도망", cityName: "서울", routeCount: 1, stationCount: 2 });
    expect(share.routes).toEqual([{ id: "r1", name: "1호선", color: "#3277ff", stationIds: ["s1", "s2"] }]);
    expect(share.stations.map((station) => station.id)).toEqual(["s1", "s2"]);
    for (const station of share.stations) {
      expect(Number.isInteger(station.position.x / 32)).toBe(true);
      expect(Number.isInteger(station.position.y / 32)).toBe(true);
    }
  });

  it("only redraws on refresh while the workspace is open", () => {
    const { controller, status } = setup();
    status.textContent = "";

    controller.refreshIfOpen();
    expect(status.textContent).toBe("");

    controller.open();
    status.textContent = "stale";
    controller.refreshIfOpen();
    expect(status.textContent).toContain("1개 노선");
  });

  it("reads and clears the share import file through the owned input", () => {
    const { controller, importShareInput } = setup();
    const file = { name: "share.json" } as unknown as File;
    importShareInput.files = [file];
    importShareInput.value = "C:\\fakepath\\share.json";

    expect(controller.shareImportFile()).toBe(file);
    controller.clearShareImportSelection();
    expect(importShareInput.value).toBe("");
  });
});
