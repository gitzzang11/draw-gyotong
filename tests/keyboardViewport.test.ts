import { describe, expect, it } from "vitest";
import {
  installKeyboardInset,
  KeyboardInsetTracker,
  minimumKeyboardInset,
  nativeKeyboardInset,
  type KeyboardInsetTarget,
} from "../src/ui/keyboardViewport.ts";

class FakeEventTarget extends EventTarget {
  readonly added = new Map<string, number>();
  readonly removed = new Map<string, number>();

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: AddEventListenerOptions | boolean) {
    this.added.set(type, (this.added.get(type) ?? 0) + 1);
    super.addEventListener(type, listener, options);
  }

  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: EventListenerOptions | boolean) {
    this.removed.set(type, (this.removed.get(type) ?? 0) + 1);
    super.removeEventListener(type, listener, options);
  }

  active(type: string) {
    return (this.added.get(type) ?? 0) - (this.removed.get(type) ?? 0);
  }
}

class FakeWindow extends FakeEventTarget {
  constructor(public innerWidth: number, public innerHeight: number) {
    super();
  }
}

class FakeViewport extends FakeEventTarget {
  constructor(public width: number, public height: number) {
    super();
  }
}

function nativeEvent(detail: unknown) {
  return Object.assign(new Event("native-keyboard"), { detail });
}

function mountInset(initial: { width: number; height: number } = { width: 400, height: 800 }) {
  const values = new Map<string, string>();
  const root = { style: { setProperty: (name: string, value: string) => values.set(name, value) } };
  const window = new FakeWindow(initial.width, initial.height);
  const viewport = new FakeViewport(initial.width, initial.height);
  const target: KeyboardInsetTarget = { root, window, viewport };
  return { target, values, window, viewport, inset: () => values.get("--keyboard-inset") };
}

describe("nativeKeyboardInset", () => {
  it("reads the height only while the native keyboard is visible", () => {
    expect(minimumKeyboardInset).toBe(120);
    expect(nativeKeyboardInset({ visible: true, height: 320 })).toBe(320);
    expect(nativeKeyboardInset({ visible: true, height: 300.4 })).toBe(300);
    expect(nativeKeyboardInset({ visible: false, height: 320 })).toBe(0);
    expect(nativeKeyboardInset({ visible: true, height: -20 })).toBe(0);
    expect(nativeKeyboardInset({ visible: true, height: Number.NaN })).toBe(0);
    expect(nativeKeyboardInset({ height: 320 })).toBe(0);
    expect(nativeKeyboardInset(null)).toBe(0);
    expect(nativeKeyboardInset("visible")).toBe(0);
  });
});

describe("KeyboardInsetTracker", () => {
  it("uses the native keyboard height while the app reports it", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.applyNative({ visible: true, height: 300 })).toBe(300);
    expect(tracker.current).toBe(300);
    // native 이벤트가 있는 동안에는 visualViewport 변화가 값을 덮어쓰지 않는다.
    expect(tracker.observeViewport(400, 800)).toBe(300);
    expect(tracker.applyNative({ visible: false, height: 300 })).toBe(0);
    expect(tracker.current).toBe(0);
  });

  it("measures the visualViewport drop, ignoring jitter under the threshold", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(400, 800)).toBe(0);
    expect(tracker.observeViewport(400, 700)).toBe(0);
    expect(tracker.observeViewport(400, 800 - minimumKeyboardInset)).toBe(minimumKeyboardInset);
    expect(tracker.observeViewport(400, 620)).toBe(180);
    // 키보드가 닫히면 다시 0.
    expect(tracker.observeViewport(400, 800)).toBe(0);
    expect(tracker.current).toBe(0);
  });

  it("re-baselines when the screen rotates so a shorter viewport is not read as a keyboard", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(800, 400)).toBe(0);
    expect(tracker.observeViewport(800, 250)).toBe(150);
  });

  it("falls back to the viewport height when the native detail has an unknown shape", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });
    expect(tracker.observeViewport(400, 600)).toBe(200);
    expect(tracker.applyNative({ height: 320 })).toBe(200);
    expect(tracker.observeViewport(400, 560)).toBe(240);
  });
});

describe("installKeyboardInset", () => {
  it("sets --keyboard-inset from native keyboard events and clears it when hidden", () => {
    const harness = mountInset();
    installKeyboardInset(harness.target);
    expect(harness.inset()).toBe("0px");

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 312 }));
    expect(harness.inset()).toBe("312px");

    harness.window.dispatchEvent(nativeEvent({ visible: false, height: 312 }));
    expect(harness.inset()).toBe("0px");
  });

  it("tracks visualViewport resize and scroll without shifting the layout when closed", () => {
    const harness = mountInset();
    installKeyboardInset(harness.target);

    harness.viewport.height = 640;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("160px");

    harness.viewport.dispatchEvent(new Event("scroll"));
    expect(harness.inset()).toBe("160px");

    harness.viewport.height = 780;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("0px");
  });

  it("ignores small viewport jitter", () => {
    const harness = mountInset();
    installKeyboardInset(harness.target);

    harness.viewport.height = 800 - minimumKeyboardInset + 1;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("0px");

    harness.viewport.height = 800 - minimumKeyboardInset;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("120px");
  });

  it("adds its listeners once and removes them on dispose", () => {
    const harness = mountInset();
    const dispose = installKeyboardInset(harness.target);
    const again = installKeyboardInset(harness.target);

    expect(again).toBe(dispose);
    expect(harness.window.active("native-keyboard")).toBe(1);
    expect(harness.viewport.active("resize")).toBe(1);
    expect(harness.viewport.active("scroll")).toBe(1);

    harness.viewport.height = 600;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("200px");

    dispose();
    expect(harness.inset()).toBe("0px");
    expect(harness.window.active("native-keyboard")).toBe(0);
    expect(harness.viewport.active("resize")).toBe(0);
    expect(harness.viewport.active("scroll")).toBe(0);

    // 정리한 뒤에는 다시 설치할 수 있다(리스너도 한 번만).
    installKeyboardInset(harness.target);
    expect(harness.window.active("native-keyboard")).toBe(1);
  });
});
