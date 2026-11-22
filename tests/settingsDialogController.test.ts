import { describe, expect, it, vi } from "vitest";
import { SettingsDialogController, type SettingsDialogState } from "../src/ui/settingsDialogController";

class FakeElement extends EventTarget {
  hidden = false;
  disabled = false;
  checked = false;
  value = "";
  classes = new Set<string>();
  dataset: Record<string, string> = {};
  classList = {
    toggle: (token: string, force?: boolean) => {
      const on = force ?? !this.classes.has(token);
      if (on) this.classes.add(token);
      else this.classes.delete(token);
      return on;
    },
    contains: (token: string) => this.classes.has(token),
  };
}

const baseSettings: SettingsDialogState = {
  soundEnabled: true,
  hapticsEnabled: true,
  performanceMode: "balanced",
  reducedMotion: false,
  sandboxConstructionTime: false,
  autoStationNaming: true,
  autoSaveEnabled: true,
  autoSaveIntervalSeconds: 30,
  mapTheme: "paper",
  trainStyle: "capsule",
  screenOrientation: "auto",
};

function mount(overrides: Partial<SettingsDialogState> = {}) {
  const settings: SettingsDialogState = { ...baseSettings, ...overrides };
  const elements = {
    dialog: new FakeElement(),
    closeButton: new FakeElement(),
    soundToggle: new FakeElement(),
    hapticsToggle: new FakeElement(),
    performanceSelect: new FakeElement(),
    mapThemeSelect: new FakeElement(),
    trainStyleSelect: new FakeElement(),
    screenOrientationSelect: new FakeElement(),
    reducedMotionToggle: new FakeElement(),
    sandboxConstructionTimeToggle: new FakeElement(),
    autoStationNamingToggle: new FakeElement(),
    autoSaveToggle: new FakeElement(),
    autoSaveIntervalSelect: new FakeElement(),
    clearCacheButton: new FakeElement(),
  };
  const patches: Array<Partial<SettingsDialogState>> = [];
  const backdropCloses: Array<() => void> = [];
  const deps = {
    getSettings: () => settings,
    updateSettings: vi.fn((patch: Partial<SettingsDialogState>) => { patches.push(patch); }),
    applyDocumentTheme: vi.fn(),
    applyScreenOrientation: vi.fn(),
    onTrainStyleChanged: vi.fn(),
    onMapThemeChanged: vi.fn(),
    refreshCacheReadout: vi.fn(),
    clearMapCache: vi.fn(),
    playFeedback: vi.fn(),
    trainSymbolStyles: ["capsule", "consist", "badge", "house"] as const,
    screenOrientationSettings: ["auto", "landscape", "portrait"] as const,
    root: new FakeElement(),
    bindBackdropDismiss: vi.fn((_dialog: FakeElement, close: () => void) => { backdropCloses.push(close); }),
  };
  const controller = new SettingsDialogController(
    elements as unknown as ConstructorParameters<typeof SettingsDialogController>[0],
    deps as unknown as ConstructorParameters<typeof SettingsDialogController>[1],
  );
  controller.install();
  const change = (name: keyof typeof elements, value?: string, checked?: boolean) => {
    const element = elements[name] as FakeElement;
    if (value !== undefined) element.value = value;
    if (checked !== undefined) element.checked = checked;
    element.dispatchEvent(new Event("change"));
  };
  const click = (name: keyof typeof elements) => (elements[name] as FakeElement).dispatchEvent(new Event("click"));
  return { controller, elements, deps, patches, backdropCloses, settings, change, click };
}

describe("SettingsDialogController", () => {
  it("applies the current settings to every control when opened", () => {
    const harness = mount({
      soundEnabled: false,
      hapticsEnabled: false,
      performanceMode: "battery",
      reducedMotion: true,
      sandboxConstructionTime: true,
      autoStationNaming: false,
      autoSaveEnabled: false,
      autoSaveIntervalSeconds: 180,
      mapTheme: "ink",
      trainStyle: "badge",
      screenOrientation: "landscape",
    });

    harness.controller.open();

    expect(harness.elements.dialog.hidden).toBe(false);
    expect(harness.elements.soundToggle.checked).toBe(false);
    expect(harness.elements.hapticsToggle.checked).toBe(false);
    expect(harness.elements.performanceSelect.value).toBe("battery");
    expect(harness.elements.mapThemeSelect.value).toBe("ink");
    expect(harness.elements.trainStyleSelect.value).toBe("badge");
    expect(harness.elements.screenOrientationSelect.value).toBe("landscape");
    expect(harness.elements.reducedMotionToggle.checked).toBe(true);
    expect(harness.elements.sandboxConstructionTimeToggle.checked).toBe(true);
    expect(harness.elements.autoStationNamingToggle.checked).toBe(false);
    expect(harness.elements.autoSaveToggle.checked).toBe(false);
    expect(harness.elements.autoSaveIntervalSelect.value).toBe("180");
    // 자동 저장을 끄면 간격 선택을 잠근다(기존과 같은 비활성 규칙).
    expect(harness.elements.autoSaveIntervalSelect.disabled).toBe(true);
    expect(harness.deps.root.dataset.performance).toBe("battery");
    expect(harness.deps.root.classList.contains("reduced-motion")).toBe(true);
    expect(harness.deps.applyDocumentTheme).toHaveBeenCalledTimes(1);
    expect(harness.deps.playFeedback).toHaveBeenCalledWith("select");
  });

  it("refreshes the cache readout once per open", () => {
    const harness = mount();

    harness.controller.open();
    expect(harness.deps.refreshCacheReadout).toHaveBeenCalledTimes(1);

    harness.controller.close();
    expect(harness.deps.refreshCacheReadout).toHaveBeenCalledTimes(1);

    harness.controller.open();
    expect(harness.deps.refreshCacheReadout).toHaveBeenCalledTimes(2);
  });

  it("patches exactly the setting that changed", () => {
    const harness = mount();

    harness.change("soundToggle", undefined, false);
    harness.change("hapticsToggle", undefined, false);
    harness.change("performanceSelect", "battery");
    harness.change("reducedMotionToggle", undefined, true);
    harness.change("sandboxConstructionTimeToggle", undefined, true);
    harness.change("autoStationNamingToggle", undefined, false);
    harness.change("autoSaveToggle", undefined, false);

    expect(harness.patches).toEqual([
      { soundEnabled: false },
      { hapticsEnabled: false },
      { performanceMode: "battery" },
      { reducedMotion: true },
      { sandboxConstructionTime: true },
      { autoStationNaming: false },
      { autoSaveEnabled: false },
    ]);
  });

  it("keeps the unknown-value fallbacks for select controls", () => {
    const harness = mount();

    harness.change("performanceSelect", "turbo");
    harness.change("trainStyleSelect", "unknown-style");
    harness.change("screenOrientationSelect", "sideways");
    harness.change("mapThemeSelect", "neon");
    harness.change("autoSaveIntervalSelect", "45");

    expect(harness.patches).toEqual([
      { performanceMode: "balanced" },
      { trainStyle: "capsule" },
      { screenOrientation: "auto" },
      { mapTheme: "paper" },
      { autoSaveIntervalSeconds: 30 },
    ]);
  });

  it("applies the change-side effects for train style, map theme and orientation", () => {
    const harness = mount();

    harness.change("trainStyleSelect", "consist");
    harness.change("mapThemeSelect", "ink");
    harness.change("screenOrientationSelect", "portrait");

    expect(harness.patches).toEqual([
      { trainStyle: "consist" },
      { mapTheme: "ink" },
      { screenOrientation: "portrait" },
    ]);
    expect(harness.deps.onTrainStyleChanged).toHaveBeenCalledTimes(1);
    expect(harness.deps.onMapThemeChanged).toHaveBeenCalledTimes(1);
    expect(harness.deps.applyScreenOrientation).toHaveBeenCalledTimes(1);
  });

  it("closes from the close button and from the backdrop", () => {
    const harness = mount();

    harness.controller.open();
    harness.click("closeButton");
    expect(harness.elements.dialog.hidden).toBe(true);

    harness.controller.open();
    expect(harness.backdropCloses).toHaveLength(1);
    harness.backdropCloses[0]();
    expect(harness.elements.dialog.hidden).toBe(true);
  });

  it("clears the map cache from the settings button", () => {
    const harness = mount();

    harness.click("clearCacheButton");

    expect(harness.deps.clearMapCache).toHaveBeenCalledTimes(1);
  });

  it("does not duplicate listeners when installed twice", () => {
    const harness = mount();

    harness.controller.install();
    harness.change("soundToggle", undefined, false);

    expect(harness.deps.updateSettings).toHaveBeenCalledTimes(1);
    expect(harness.deps.bindBackdropDismiss).toHaveBeenCalledTimes(1);
  });
});
