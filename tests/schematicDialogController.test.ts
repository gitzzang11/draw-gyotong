import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

type SetupOptions = {
  graph?: () => DiagramGraph;
  routes?: ReadonlyArray<{ id: string; name: string; color: string; coordinates: [number, number][] }>;
  stationDemand?: (stationIds: readonly string[]) => Array<{
    stationId: string;
    realizedDemand: number;
    previousRealizedDemand: number;
    potentialDemand: number;
    trend: "rising" | "falling" | "stable";
  }>;
  segmentCongestion?: () => Array<{
    key: string;
    routeId: string;
    serviceId: string;
    serviceKind: "local";
    fromStationId: string;
    toStationId: string;
    direction: string;
    timeBand: string;
    passengerDemand: number;
    hourlyCapacity: number;
    crowding: number;
  }>;
  routeHeadway?: (routeId: string) => number;
  trainPositions?: () => Array<{
    routeId: string;
    fromStationId: string;
    toStationId: string;
    fraction: number;
    forward: boolean;
    crowded?: boolean;
  }>;
  focusStation?: (stationId: string, openInfo: boolean) => void;
};

const multiRouteNames = [
  "수도권 광역급행철도 A노선",
  "수도권 광역급행철도 B노선",
  "수도권 광역급행철도 C노선",
  "수도권 광역급행철도 D노선",
  "수도권 광역급행철도 E노선",
];

function multiRouteGraph(): DiagramGraph {
  const routeIds = multiRouteNames.map((_, index) => `r${index + 1}`);
  const first = node("s1", "가람역", { lat: 37.5, lng: 127, routeIds });
  const second = node("s2", "나루역", { lat: 37.52, lng: 127.03, routeIds });
  const track = [new FakeLatLng(37.5, 127), new FakeLatLng(37.51, 127.015), new FakeLatLng(37.52, 127.03)];
  const paths = multiRouteNames.map((name, index) => ({
    id: `r${index + 1}:0`,
    route: { id: `r${index + 1}`, name, color: "#3277ff" },
    pathIndex: 0,
    nodeIds: ["s1", "s2"],
    stationIds: ["s1", "s2"],
    track,
    stationProgress: [0, 1],
    branch: false,
  }));
  return {
    nodes: new Map([["s1", first], ["s2", second]]),
    paths,
    adjacency: new Map([["s1", new Set(["s2"])], ["s2", new Set(["s1"])]]),
  } as unknown as DiagramGraph;
}

function setup(options: SetupOptions = {}) {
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
    trainLayer: new FakeNode(),
    labelLayer: new FakeNode(),
    companyLayer: new FakeNode(),
  };
  const emptyState = new FakeNode();
  const status = new FakeNode();
  const routeLegend = new FakeNode();
  const companyName = new FakeNode();
  const title = new FakeNode();
  const resetLayoutButton = new FakeNode();
  const fitButton = new FakeNode();
  const viewModeButtons = ["print", "congestion", "demand", "service"].map((mode) => {
    const button = new FakeNode();
    button.dataset.diagramMode = mode;
    return button;
  });
  const editButton = new FakeNode();
  const sheetEditButton = new FakeNode();
  const editDoneButton = new FakeNode();
  const undoButton = new FakeNode();
  const redoButton = new FakeNode();
  const stationCard = new FakeNode();
  stationCard.hidden = true;
  const editPanel = new FakeNode();
  editPanel.hidden = true;
  const congestionPanel = new FakeNode();
  congestionPanel.hidden = true;
  const congestionRank = new FakeNode();
  const servicePanel = new FakeNode();
  servicePanel.hidden = true;
  const modeLegend = new FakeNode();
  const scaleNote = new FakeNode();
  const settingsDetails = new FakeNode();
  settingsDetails.open = false;
  const searchInput = new FakeNode();
  const exportButton = new FakeNode();
  const exportTitleInput = new FakeNode();
  const exportPreview = new FakeNode();
  const exportPreviewLabel = new FakeNode();
  const exportSizeNote = new FakeNode();
  const exportSheet = new FakeNode();
  exportSheet.hidden = true;
  const exportSaveButton = new FakeNode();
  const exportFormatButtons = ["png", "svg", "json"].map((format) => {
    const button = new FakeNode();
    button.dataset.exportFormat = format;
    return button;
  });
  const exportRatioButtons = ["screen", "wide", "square", "a3"].map((ratio) => {
    const button = new FakeNode();
    button.dataset.exportRatio = ratio;
    return button;
  });
  const exportIncludeInputs = ["title", "legend", "date", "water"].map((name) => {
    const input = new FakeNode();
    input.dataset.exportInclude = name;
    input.checked = true;
    return input;
  });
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
      title: title as unknown as HTMLElement,
      svg: svg as unknown as SVGSVGElement,
      ...(Object.fromEntries(Object.entries(layers).map(([key, value]) => [key, value as unknown as SVGGElement])) as {
        backgroundLayer: SVGGElement; routeLayer: SVGGElement; stationLayer: SVGGElement; trainLayer: SVGGElement; labelLayer: SVGGElement; companyLayer: SVGGElement;
      }),
      emptyState: emptyState as unknown as HTMLElement,
      status: status as unknown as HTMLElement,
      routeLegend: routeLegend as unknown as HTMLElement,
      viewModeButtons: viewModeButtons as unknown as HTMLButtonElement[],
      editButton: editButton as unknown as HTMLButtonElement,
      sheetEditButton: sheetEditButton as unknown as HTMLButtonElement,
      editDoneButton: editDoneButton as unknown as HTMLButtonElement,
      undoButton: undoButton as unknown as HTMLButtonElement,
      redoButton: redoButton as unknown as HTMLButtonElement,
      stationCard: stationCard as unknown as HTMLElement,
      editPanel: editPanel as unknown as HTMLElement,
      congestionPanel: congestionPanel as unknown as HTMLElement,
      congestionRank: congestionRank as unknown as HTMLElement,
      servicePanel: servicePanel as unknown as HTMLElement,
      modeLegend: modeLegend as unknown as HTMLElement,
      scaleNote: scaleNote as unknown as HTMLElement,
      settingsDetails: settingsDetails as unknown as HTMLDetailsElement,
      searchInput: searchInput as unknown as HTMLInputElement,
      exportButton: exportButton as unknown as HTMLButtonElement,
      exportElements: {
        sheet: exportSheet as unknown as HTMLElement,
        cancelButton: new FakeNode() as unknown as HTMLButtonElement,
        titleInput: exportTitleInput as unknown as HTMLInputElement,
        formatButtons: exportFormatButtons as unknown as HTMLButtonElement[],
        ratioButtons: exportRatioButtons as unknown as HTMLButtonElement[],
        includeInputs: exportIncludeInputs as unknown as HTMLInputElement[],
        preview: exportPreview as unknown as HTMLElement,
        previewLabel: exportPreviewLabel as unknown as HTMLElement,
        sizeNote: exportSizeNote as unknown as HTMLElement,
        saveButton: exportSaveButton as unknown as HTMLButtonElement,
        shareButton: new FakeNode() as unknown as HTMLButtonElement,
      },
    },
    {
      state,
      buildGraph: options.graph ?? twoStationGraph,
      listRoutes: () => (options.routes ?? [{ id: "r1", name: "1호선", color: "#3277ff", coordinates: [[37.5, 127], [37.52, 127.03]] }]) as never,
      routeStatus: () => "operational",
      networkInfo: () => ({ title: "테스트 철도망", cityName: "서울", cityId: "seoul", gameVersion: "0.4.0", cityDataVersion: "korea-cities-1" }),
      onOpen: () => log.push("open"),
      requestStateSave: () => log.push("request-state-save"),
      saveSlot: (label) => log.push(`save:${label}`),
      notify: (message) => log.push(`notify:${message}`),
      exportShare: () => log.push("export"),
      importShare: () => log.push("import"),
      createShareId: () => "share-diagram-test",
      stationDemand: options.stationDemand,
      segmentCongestion: options.segmentCongestion,
      routeHeadway: options.routeHeadway,
      trainPositions: options.trainPositions,
      focusStation: options.focusStation,
    },
  );
  return {
    controller, state, log, screen, body, svg, emptyState, status, companyName, title, routeFilter, backgroundSelect, labelsToggle, companyToggle, importShareInput, resetLayoutButton, layers, routeLegend,
    viewModeButtons, editButton, sheetEditButton, editDoneButton, undoButton, redoButton, stationCard, editPanel, congestionPanel, congestionRank, servicePanel, modeLegend, scaleNote, settingsDetails, searchInput,
    exportButton, exportSheet, exportTitleInput, exportPreview, exportPreviewLabel, exportSizeNote, exportFormatButtons, exportRatioButtons, exportIncludeInputs, exportSaveButton,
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

const clickTarget = (selectorFragment: string, dataset: Record<string, string>) => ({
  closest: (selector: string) => (selector.includes(selectorFragment) ? { dataset } : null),
});

describe("SchematicDialogController", () => {
  let originalDOMPoint: unknown;
  beforeEach(() => {
    originalDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = FakePoint;
  });
  afterEach(() => {
    vi.useRealTimers();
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
    const { controller, state, log, svg, body, layers, editButton } = setup();
    controller.open();
    editButton.emit("click");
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
    const { controller, state, log, resetLayoutButton, editButton, undoButton } = setup();
    controller.open();
    state.setManualPosition("s1", { x: 4, y: 4 });
    log.length = 0;

    resetLayoutButton.emit("click");

    expect(state.current.manualPositions).toEqual({});
    expect(log).toEqual(["request-state-save", "save:노선도 자동 배치", "notify:손으로 옮긴 역을 지우고 노선도를 다시 배치했습니다."]);

    // 보기 화면의 자동 재배치는 편집 기록을 만들지 않는다.
    editButton.emit("click");
    expect(undoButton.disabled).toBe(true);
  });

  it("records 자동 재배치 as one undo step when it runs in edit mode", () => {
    const { controller, state, editButton, resetLayoutButton, undoButton } = setup();
    controller.open();
    editButton.emit("click");
    state.setManualPosition("s1", { x: 4, y: 4 });
    controller.render();

    resetLayoutButton.emit("click");
    expect(state.current.manualPositions).toEqual({});
    expect(undoButton.disabled).toBe(false);

    undoButton.click();
    expect(state.current.manualPositions.s1).toEqual({ x: 4, y: 4 });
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

  it("only drags stations in edit mode and opens the station card from a tap", () => {
    const focused: string[] = [];
    const { controller, screen, svg, state, stationCard, editButton, title, companyName } = setup({
      stationDemand: () => [{
        stationId: "s1",
        realizedDemand: 48_200,
        previousRealizedDemand: 46_800,
        potentialDemand: 68_000,
        trend: "rising",
      }],
      segmentCongestion: () => [{
        key: "r1|s1|s2",
        routeId: "r1",
        serviceId: "service-1",
        serviceKind: "local",
        fromStationId: "s1",
        toStationId: "s2",
        direction: "forward",
        timeBand: "peak",
        passengerDemand: 1000,
        hourlyCapacity: 800,
        crowding: 1.32,
      }],
      routeHeadway: () => 4,
      focusStation: (stationId) => focused.push(stationId),
    });
    controller.open();

    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 0, 0));

    expect(state.current.manualPositions).toEqual({});
    expect(stationCard.hidden).toBe(false);
    expect(stationCard.innerHTML).toContain("가람역");
    expect(stationCard.innerHTML).toContain("48,200명");
    expect(stationCard.innerHTML).toContain("4분");
    expect(stationCard.innerHTML).toContain("132%");
    screen.emit("click", { target: clickTarget("data-station-action", { stationAction: "focus", stationId: "s1" }) });
    expect(focused).toEqual(["s1"]);
    expect(screen.hidden).toBe(true);

    // 편집을 켜면 같은 누르기가 카드가 아니라 끌기가 된다.
    controller.open();
    editButton.emit("click");
    expect(title.textContent).toBe("배치 편집 중");
    expect(companyName.textContent).toBe("손으로 옮긴 역 0개");
  });

  it("shows drag guides, undo/redo, label side and single-station reset in edit mode", () => {
    const { controller, screen, svg, state, editButton, undoButton, redoButton, editPanel, layers, log } = setup();
    controller.open();
    editButton.emit("click");

    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointermove", dragEvent(1, stationTarget("s1"), 100, 40));
    expect(layers.stationLayer.innerHTML).toContain("diagram-drag-guides");
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 100, 40));
    expect(state.current.manualPositions.s1).toEqual({ x: 1.5, y: 0.5 });
    expect(editPanel.innerHTML).toContain("가람역");
    expect(editPanel.innerHTML).toContain("되돌리기");

    undoButton.click();
    expect(state.current.manualPositions).toEqual({});
    redoButton.click();
    expect(state.current.manualPositions.s1).toEqual({ x: 1.5, y: 0.5 });

    // 다른 역을 골라 이름 위치를 아래로 고정한다.
    svg.emit("pointerdown", dragEvent(2, stationTarget("s2"), 0, 0));
    svg.emit("pointerup", dragEvent(2, stationTarget("s2"), 0, 0));
    screen.emit("click", { target: clickTarget("data-label-side", { labelSide: "s" }) });
    expect(state.current.labelSides.s2).toBe("s");
    expect(editPanel.innerHTML).toContain('data-label-side="s"');
    expect(editPanel.innerHTML).toContain('aria-label="아래" aria-pressed="true"');

    log.length = 0;
    screen.emit("click", { target: clickTarget("data-station-action", { stationAction: "reset", stationId: "s1" }) });
    expect(state.current.manualPositions).toEqual({});
    expect(log).toContain("save:노선도 역 위치 초기화");
    expect(layers.stationLayer.innerHTML).not.toContain("diagram-pinned");
  });

  it("keeps stations clear of the search box and zoom buttons in the full view", () => {
    const { controller, svg } = setup();
    const parse = () => svg.getAttribute("viewBox")!.split(" ").map(Number);
    // 캔버스 크기를 알 수 없으면 여백 없이 내용 범위 그대로가 전체 보기다.
    (svg as unknown as { getBoundingClientRect: () => { width: number; height: number } }).getBoundingClientRect = () => ({ width: 0, height: 0 });
    controller.open();
    const [cx, cy, cw, ch] = parse();
    controller.close();

    // 휴대폰 세로 화면 크기: 검색칸은 위 64px, 확대 버튼은 오른쪽 72px나 아래 150px를 비워야 한다.
    const width = 400;
    const height = 760;
    (svg as unknown as { getBoundingClientRect: () => { width: number; height: number } }).getBoundingClientRect = () => ({ width, height });
    controller.open();
    const [vx, vy, vw, vh] = parse();
    const scale = Math.min(width / vw, height / vh);
    const visibleLeft = vx + vw / 2 - width / scale / 2;
    const visibleTop = vy + vh / 2 - height / scale / 2;
    const toScreenX = (x: number) => (x - visibleLeft) * scale;
    const toScreenY = (y: number) => (y - visibleTop) * scale;
    expect(toScreenY(cy)).toBeGreaterThanOrEqual(64 - 0.5);
    const clearOfZoom = width - toScreenX(cx + cw) >= 72 - 0.5 || height - toScreenY(cy + ch) >= 150 - 0.5;
    expect(clearOfZoom).toBe(true);
  });

  it("renders congestion weight, ranked segments and dims a tapped line", () => {
    const { controller, screen, svg, viewModeButtons, congestionRank, routeLegend, layers, state } = setup({
      segmentCongestion: () => [{
        key: "r1|s1|s2",
        routeId: "r1",
        serviceId: "service-1",
        serviceKind: "local",
        fromStationId: "s1",
        toStationId: "s2",
        direction: "forward",
        timeBand: "peak",
        passengerDemand: 1320,
        hourlyCapacity: 1000,
        crowding: 1.32,
      }],
    });
    // 이름·철도망 정보를 끄면 내용 폭이 6칸 미만이라 구간 초점이 전체 보기보다 넓어진다.
    state.setStationNamesVisible(false);
    state.setCompanyInfoVisible(false);
    controller.open();
    const fitted = svg.getAttribute("viewBox");
    viewModeButtons[1].click();

    expect(layers.routeLayer.innerHTML).toContain('data-crowding="132"');
    expect(layers.routeLayer.innerHTML).toContain("#C8242C");
    expect(congestionRank.innerHTML).toContain("가람역 → 나루역");
    expect(congestionRank.innerHTML).toContain("132%");
    expect(routeLegend.innerHTML).toContain("최고 132%");

    screen.emit("click", { target: clickTarget("data-congestion-segment", { routeId: "r1", from: "s1", to: "s2" }) });
    // 두 역짜리 작은 노선도에서도 구간 초점이 전체 보기보다 넓어지지(더 축소되지) 않는다.
    const [, , fittedWidth, fittedHeight] = fitted!.split(" ").map(Number);
    const [, , focusedWidth, focusedHeight] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(focusedWidth).toBeLessThanOrEqual(fittedWidth);
    expect(focusedHeight).toBeLessThanOrEqual(fittedHeight);

    screen.emit("click", { target: clickTarget("data-route-chip", { routeId: "r1" }) });
    expect(layers.routeLayer.innerHTML).toContain('opacity="0.18"');
  });

  it("sizes stations by real demand and lists per-line headway in service mode", () => {
    const { controller, viewModeButtons, layers, modeLegend, servicePanel, routeLegend } = setup({
      stationDemand: () => [{
        stationId: "s1",
        realizedDemand: 48_200,
        previousRealizedDemand: 48_200,
        potentialDemand: 68_000,
        trend: "stable",
      }],
      routeHeadway: () => 4,
      trainPositions: () => [{ routeId: "r1", fromStationId: "s1", toStationId: "s2", fraction: 1, forward: true, crowded: true }],
    });
    controller.open();

    viewModeButtons[2].click();
    expect(layers.stationLayer.innerHTML).toContain('class="diagram-demand"');
    expect(modeLegend.innerHTML).toContain("1만 명");

    viewModeButtons[3].click();
    expect(layers.trainLayer.innerHTML).toContain('class="diagram-train"');
    expect(servicePanel.innerHTML).toContain("4분");
    expect(routeLegend.innerHTML).not.toContain("4분 배차");
  });

  it("does not undo after leaving edit mode and clears the edit history", () => {
    const { controller, svg, state, editButton, editDoneButton, undoButton } = setup();
    controller.open();
    editButton.emit("click");
    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointermove", dragEvent(1, stationTarget("s1"), 100, 40));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 100, 40));
    expect(state.current.manualPositions.s1).toEqual({ x: 1.5, y: 0.5 });

    editDoneButton.click();
    undoButton.click();

    expect(state.current.manualPositions.s1).toEqual({ x: 1.5, y: 0.5 });
  });

  it("moves only the reset station to its automatic position", () => {
    const { controller, screen, svg, state, editButton } = setup();
    controller.open();
    editButton.emit("click");
    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointermove", dragEvent(1, stationTarget("s1"), 100, 40));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 100, 40));
    const otherBefore = { ...state.current.autoPositions.s2 };

    screen.emit("click", { target: clickTarget("data-station-action", { stationAction: "reset-selected" }) });

    expect(state.current.manualPositions).toEqual({});
    expect(state.current.autoPositions.s2).toEqual(otherBefore);
    expect(state.current.autoPositions.s1).toBeDefined();
  });

  it("treats small edit-mode pointer jitter as a selection tap, not a pin", () => {
    const { controller, svg, state, editButton, editPanel, layers, undoButton } = setup();
    controller.open();
    editButton.emit("click");

    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointermove", dragEvent(1, stationTarget("s1"), 2, 1));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 2, 1));

    expect(state.current.manualPositions).toEqual({});
    expect(editPanel.innerHTML).toContain("가람역");
    expect(layers.stationLayer.innerHTML).not.toContain("diagram-drag-guides");
    expect(undoButton.disabled).toBe(true);
  });

  it("prunes ghost edit entries and only lists stations in the current diagram", () => {
    const { controller, state, editPanel, editButton } = setup();
    state.setManualPosition("s1", { x: 1.5, y: 0.5 });
    state.setManualPosition("ghost", { x: 1, y: 1 });
    state.setLabelSide("ghost", "n");

    controller.open();
    editButton.emit("click");

    expect(state.current.manualPositions.ghost).toBeUndefined();
    expect(state.current.labelSides.ghost).toBeUndefined();
    expect(editPanel.innerHTML).toContain("가람역");
    expect(editPanel.innerHTML).not.toContain("ghost");
  });

  it("does not save or grow history when the label side is unchanged", () => {
    const { controller, screen, svg, state, editButton, log } = setup();
    controller.open();
    editButton.emit("click");
    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 0, 0));
    screen.emit("click", { target: clickTarget("data-label-side", { labelSide: "s" }) });
    log.length = 0;

    screen.emit("click", { target: clickTarget("data-label-side", { labelSide: "s" }) });

    expect(log).toEqual([]);
    expect(state.current.labelSides.s1).toBe("s");
  });

  it("starts the settings details closed in a portrait screen", () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { matchMedia: () => ({ matches: true }) };
    try {
      const { controller, settingsDetails } = setup();
      settingsDetails.open = true;
      controller.open();
      expect(settingsDetails.open).toBe(false);
    } finally {
      if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it("refreshes only the train layer while service mode keeps the station card stable", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(1_000));
    let fromStationId = "s1";
    const { controller, svg, layers, stationCard, viewModeButtons } = setup({
      stationDemand: () => [{
        stationId: "s1",
        realizedDemand: 48_200,
        previousRealizedDemand: 46_800,
        potentialDemand: 68_000,
        trend: "rising",
      }],
      routeHeadway: () => 4,
      trainPositions: () => [{ routeId: "r1", fromStationId, toStationId: "s2", fraction: 0, forward: true }],
    });
    controller.open();
    viewModeButtons[3].click();
    svg.emit("pointerdown", dragEvent(1, stationTarget("s1"), 0, 0));
    svg.emit("pointerup", dragEvent(1, stationTarget("s1"), 0, 0));
    const card = stationCard.innerHTML;
    const trains = layers.trainLayer.innerHTML;

    fromStationId = "s2";
    vi.setSystemTime(new Date(2_000));
    controller.refreshTrainsIfOpen();

    expect(stationCard.innerHTML).toBe(card);
    expect(layers.trainLayer.innerHTML).not.toBe(trains);
  });

  it("previews and switches export format, ratio and title", () => {
    const { controller, exportButton, exportSheet, exportPreview, exportPreviewLabel, exportSizeNote, exportTitleInput, exportFormatButtons, exportRatioButtons, exportIncludeInputs, exportSaveButton, log } = setup();
    controller.open();
    exportButton.emit("click");

    expect(exportSheet.hidden).toBe(false);
    expect(exportPreviewLabel.textContent).toContain("가로 16:9 · PNG");
    expect(exportPreview.innerHTML).toContain("<svg");
    expect(exportPreview.innerHTML).toContain("테스트 철도망");
    expect(exportPreview.innerHTML).not.toContain('tabindex="0"');
    expect(exportSizeNote.textContent).toBe("1920 × 1080 px");

    exportTitleInput.value = "새 노선도";
    exportTitleInput.emit("input");
    expect(exportPreview.innerHTML).toContain("새 노선도");

    exportIncludeInputs[0].checked = false;
    exportIncludeInputs[0].emit("change");
    expect(exportPreview.innerHTML).not.toContain("새 노선도");
    exportIncludeInputs[0].checked = true;
    exportIncludeInputs[0].emit("change");

    exportRatioButtons[2].click();
    expect(exportPreviewLabel.textContent).toContain("정사각");

    exportFormatButtons[1].click();
    expect(exportSaveButton.textContent).toBe("SVG 저장");
    exportFormatButtons[2].click();
    expect(exportSaveButton.textContent).toBe("공유 JSON");
    exportSaveButton.emit("click");
    expect(log).toContain("export");
  });

  it("sizes the export frame from every legend row", () => {
    const { controller, exportButton, exportPreview } = setup({
      graph: multiRouteGraph,
      routes: multiRouteNames.map((name, index) => ({
        id: `r${index + 1}`,
        name,
        color: "#3277ff",
        coordinates: [[37.5, 127], [37.52, 127.03]] as [number, number][],
      })),
    });
    controller.open();
    exportButton.emit("click");

    const markup = exportPreview.innerHTML;
    const viewBox = markup.match(/viewBox="([^"]+)"/)?.[1].split(" ").map(Number) ?? [];
    const groups = [...markup.matchAll(/<g class="diagram-export-legend">([\s\S]*?)<\/g>/g)];
    const baselines = groups.map((group) => Number(group[1].match(/y="(-?[\d.]+)" font-size="15"/)?.[1]));

    expect(groups).toHaveLength(5);
    expect(new Set(baselines.map(Math.round)).size).toBeGreaterThan(1);
    for (const y of baselines) {
      expect(y).toBeGreaterThanOrEqual(viewBox[1]);
      expect(y).toBeLessThanOrEqual(viewBox[1] + viewBox[3]);
    }
  });

  it("refreshes the export title, include defaults, grid and closes with Escape", () => {
    const { controller, exportButton, exportSheet, exportTitleInput, exportIncludeInputs, exportPreview, companyToggle } = setup();
    controller.open();
    exportButton.emit("click");
    exportTitleInput.value = "바뀐 제목";
    exportTitleInput.emit("input");
    exportSheet.hidden = true;

    exportButton.emit("click");
    expect(exportTitleInput.value).toBe("테스트 철도망");

    companyToggle.checked = false;
    companyToggle.emit("change");
    exportButton.emit("click");
    expect(exportIncludeInputs.find((input) => input.dataset.exportInclude === "title")?.checked).toBe(false);

    exportSheet.emit("keydown", { key: "Escape" });
    expect(exportSheet.hidden).toBe(true);

    const blueprint = setup();
    blueprint.backgroundSelect.value = "blueprint";
    blueprint.backgroundSelect.emit("change");
    blueprint.controller.open();
    blueprint.exportButton.emit("click");
    expect(blueprint.exportPreview.innerHTML).toContain("rgba(158,208,235,.12)");
  });

  it("exports JSON without needing a rendered image", () => {
    const { controller, exportButton, exportFormatButtons, exportSaveButton, log } = setup({
      graph: () => ({ nodes: new Map(), paths: [], adjacency: new Map() }) as unknown as DiagramGraph,
    });
    controller.open();
    exportButton.emit("click");
    exportFormatButtons[2].click();
    exportSaveButton.emit("click");

    expect(log).toContain("export");
  });
});
