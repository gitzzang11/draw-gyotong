import { describe, expect, it, vi } from "vitest";

vi.mock("leaflet", () => {
  class LayerGroup {
    layers: unknown[] = [];
    addLayer(layer: unknown) { if (!this.layers.includes(layer)) this.layers.push(layer); return this; }
    removeLayer(layer: unknown) { this.layers = this.layers.filter((item) => item !== layer); return this; }
    getLayers() { return [...this.layers]; }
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
    Marker,
    layerGroup: () => new LayerGroup(),
    marker: (point: [number, number], options: Record<string, any>) => new Marker(point, options),
    divIcon: (options: unknown) => options,
    latLng: (lat: number, lng: number) => ({ lat, lng }),
  };
  return { default: leaflet, ...leaflet };
});

import L from "leaflet";
import {
  expandViewportBounds,
  isPositionInViewport,
  TrainRenderer,
  TRAIN_MARKER_MARGIN_PX,
  TRAIN_VIEWPORT_MARGIN_RATIO,
  type TrainRenderEntity,
  type ViewportBoundsSource,
} from "../src/map/trainRenderer";

function bounds(south: number, west: number, north: number, east: number): ViewportBoundsSource {
  return { getSouth: () => south, getWest: () => west, getNorth: () => north, getEast: () => east };
}

/** 37~37.1도, 127~127.2도 화면 */
const seoulViewport = bounds(37, 127, 37.1, 127.2);

function train(overrides: Partial<TrainRenderEntity> = {}): TrainRenderEntity {
  return {
    id: "train-1", position: [37.05, 127.1], color: "#ff0000", label: "1호선 1편성 열차",
    title: "1호선 · 4량 1편성", state: "running", ...overrides,
  };
}

describe("train viewport bounds", () => {
  it("expands the map bounds by the margin ratio on every side", () => {
    const expanded = expandViewportBounds(seoulViewport);

    expect(expanded).toEqual({
      south: 37 - 0.1 * TRAIN_VIEWPORT_MARGIN_RATIO,
      north: 37.1 + 0.1 * TRAIN_VIEWPORT_MARGIN_RATIO,
      west: 127 - 0.2 * TRAIN_VIEWPORT_MARGIN_RATIO,
      east: 127.2 + 0.2 * TRAIN_VIEWPORT_MARGIN_RATIO,
    });
  });

  it("uses a fixed pixel margin when the map size is known", () => {
    const expanded = expandViewportBounds(seoulViewport, TRAIN_VIEWPORT_MARGIN_RATIO, { x: 160, y: 320 })!;

    expect(expanded.west).toBeCloseTo(127 - 0.2 * (TRAIN_MARKER_MARGIN_PX / 160), 10);
    expect(expanded.north).toBeCloseTo(37.1 + 0.1 * (TRAIN_MARKER_MARGIN_PX / 320), 10);
  });

  it("returns null when the map has no usable bounds yet", () => {
    expect(expandViewportBounds(null)).toBeNull();
    expect(expandViewportBounds(undefined)).toBeNull();
    expect(expandViewportBounds(bounds(Number.NaN, 127, 37.1, 127.2))).toBeNull();
  });

  it("counts a train inside the margin as on screen and one beyond it as off screen", () => {
    const viewport = expandViewportBounds(seoulViewport)!;
    const margin = 0.1 * TRAIN_VIEWPORT_MARGIN_RATIO;

    expect(isPositionInViewport([37.05, 127.1], viewport)).toBe(true);
    expect(isPositionInViewport([37.1 + margin / 2, 127.1], viewport)).toBe(true);
    expect(isPositionInViewport([37.1 + margin * 2, 127.1], viewport)).toBe(false);
    expect(isPositionInViewport([37.05, 126.5], viewport)).toBe(false);
    expect(isPositionInViewport([36.9, 127.1], viewport)).toBe(false);
  });

  it("never culls a train whose position is not a finite coordinate", () => {
    const viewport = expandViewportBounds(seoulViewport)!;
    expect(isPositionInViewport([Number.NaN, 127.1], viewport)).toBe(true);
  });

  it("reads a viewport that crosses the date line without wrapping the train out", () => {
    const viewport = expandViewportBounds(bounds(-10, 179.9, 10, -179.9))!;

    expect(isPositionInViewport([0, 179.95], viewport)).toBe(true);
    expect(isPositionInViewport([0, -179.95], viewport)).toBe(true);
    expect(isPositionInViewport([0, 0], viewport)).toBe(false);
  });
});

describe("TrainRenderer viewport culling", () => {
  it("skips position and icon updates for an off-screen train until it re-enters in the same frame", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", { boundsProvider: () => seoulViewport });
    renderer.reconcileEntities([
      train(),
      train({ id: "train-2", position: [36, 128], label: "2호선 1편성 열차" }),
    ]);
    const offscreen = group.getLayers()[1] as L.Marker & { options: { icon: { html: string; className: string }; alt: string } };
    const initialIcon = offscreen.options.icon;
    const initialHtml = initialIcon.html;

    renderer.reconcileEntities([
      train({ position: [37.02, 127.12] }),
      train({ id: "train-2", position: [36.1, 128.1], color: "#00ff00", state: "stopped", label: "2호선 1편성 열차" }),
    ]);

    // 화면 밖: 위치·아이콘·보조 설명 모두 그대로다.
    expect(offscreen.getLatLng()).toEqual({ lat: 36, lng: 128 });
    expect(offscreen.options.icon).toBe(initialIcon);
    expect(offscreen.options.icon.html).toBe(initialHtml);

    // 화면 안으로 들어온 프레임에서 바로 새 위치와 아이콘으로 갱신된다.
    renderer.reconcileEntities([
      train({ position: [37.02, 127.12] }),
      train({ id: "train-2", position: [37.02, 127.11], color: "#00ff00", state: "stopped", label: "2호선 1편성 열차" }),
    ]);

    expect(offscreen.getLatLng()).toEqual({ lat: 37.02, lng: 127.11 });
    expect(offscreen.options.icon).not.toBe(initialIcon);
    expect(offscreen.options.icon.html).toContain("train-color:#00ff00");
    expect(offscreen.options.icon.className).toContain("train-state-stopped");
  });

  it("keeps on-screen trains updating every frame", () => {
    const group = L.layerGroup();
    let viewport = seoulViewport;
    const renderer = new TrainRenderer(group, "trainInteractionPane", { boundsProvider: () => viewport });
    renderer.reconcileEntities([train()]);
    const marker = group.getLayers()[0] as L.Marker;

    renderer.reconcileEntities([train({ position: [37.03, 127.13] })]);
    expect(marker.getLatLng()).toEqual({ lat: 37.03, lng: 127.13 });

    // 지도를 끌어 열차가 화면 밖으로 나가면 그 뒤 위치 갱신은 건너뛴다.
    viewport = bounds(38, 129, 38.1, 129.2);
    renderer.reconcileEntities([train({ position: [37.04, 127.14] })]);
    expect(marker.getLatLng()).toEqual({ lat: 37.03, lng: 127.13 });

    viewport = bounds(37, 127, 37.1, 127.2);
    renderer.reconcileEntities([train({ position: [37.05, 127.15] })]);
    expect(marker.getLatLng()).toEqual({ lat: 37.05, lng: 127.15 });
  });

  it("moves a visible marker with the train even after the train left the viewport", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", { boundsProvider: () => seoulViewport });
    renderer.reconcileEntities([train()]);
    const marker = group.getLayers()[0] as L.Marker;

    // 화면 안에 있던 마커는 열차가 경계 밖으로 달아나도 그 프레임에 함께 옮겨 간다.
    renderer.reconcileEntities([train({ position: [36.2, 128.2] })]);

    expect(marker.getLatLng()).toEqual({ lat: 36.2, lng: 128.2 });

    // 화면 밖으로 나간 뒤에는 위치 갱신을 건너뛴다.
    renderer.reconcileEntities([train({ position: [36.3, 128.3] })]);

    expect(marker.getLatLng()).toEqual({ lat: 36.2, lng: 128.2 });
  });

  it("keeps a marker that is just outside a narrow map inside the pixel margin", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", {
      boundsProvider: () => seoulViewport,
      viewportSizeProvider: () => ({ x: 160, y: 320 }),
    });
    // 화면 밖에서 처음 만든 마커(옛 좌표도 화면 밖).
    renderer.reconcileEntities([train({ position: [37.05, 126.5] })]);
    const marker = group.getLayers()[0] as L.Marker;
    // 160px 폭에서 17px 서쪽: 기호(반폭 20px·화살표 18px)가 걸칠 수 있는 거리.
    const lng = 127 - 0.2 * (17 / 160);

    renderer.reconcileEntities([train({ position: [37.05, lng] })]);

    expect(marker.getLatLng().lng).toBeCloseTo(lng, 10);
  });

  it("keeps an off-center consist glyph inside the pixel margin", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", {
      boundsProvider: () => seoulViewport,
      viewportSizeProvider: () => ({ x: 160, y: 320 }),
    });
    renderer.reconcileEntities([train({ position: [37.05, 126.5] })]);
    const marker = group.getLayers()[0] as L.Marker;
    // 160px 폭에서 52px 서쪽: 5칸 편성(66px)이 앵커에서 치우친 채 회전·hover 확대되어도 닿는 거리.
    const lng = 127 - 0.2 * (52 / 160);

    renderer.reconcileEntities([train({ position: [37.05, lng] })]);

    expect(marker.getLatLng().lng).toBeCloseTo(lng, 10);
  });

  it("updates every train during a zoom even when it is off screen", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", { boundsProvider: () => seoulViewport });
    renderer.reconcileEntities([train({ id: "train-2", position: [36, 128] })]);
    const marker = group.getLayers()[0] as L.Marker;

    renderer.reconcileEntities([train({ id: "train-2", position: [36.1, 128.1] })], { cull: false });

    expect(marker.getLatLng()).toEqual({ lat: 36.1, lng: 128.1 });
  });

  it("still creates and removes off-screen markers so the train count and hit targets do not change", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", { boundsProvider: () => seoulViewport });

    renderer.reconcileEntities([train(), train({ id: "train-2", position: [36, 128] })]);

    expect(renderer.size).toBe(2);
    expect(renderer.renderedIds).toEqual(new Set(["train-1", "train-2"]));
    expect(group.getLayers()).toHaveLength(2);

    renderer.reconcileEntities([train()]);

    expect(renderer.size).toBe(1);
    expect(group.getLayers()).toHaveLength(1);
  });

  it("updates every train when no bounds provider is set", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group);
    renderer.reconcileEntities([train({ id: "train-2", position: [36, 128] })]);
    const marker = group.getLayers()[0] as L.Marker;

    renderer.reconcileEntities([train({ id: "train-2", position: [36.1, 128.1] })]);

    expect(marker.getLatLng()).toEqual({ lat: 36.1, lng: 128.1 });
  });

  it("switches back to updating every train when the provider is removed", () => {
    const group = L.layerGroup();
    const renderer = new TrainRenderer(group, "trainInteractionPane", { boundsProvider: () => seoulViewport });
    renderer.reconcileEntities([train({ position: [36, 128] })]);
    const marker = group.getLayers()[0] as L.Marker;

    renderer.setBoundsProvider(null);
    renderer.reconcileEntities([train({ position: [36.2, 128.2] })]);

    expect(marker.getLatLng()).toEqual({ lat: 36.2, lng: 128.2 });
  });
});
