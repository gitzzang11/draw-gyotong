import { describe, expect, it } from "vitest";
import {
  estimateFullViewportHeight,
  installKeyboardInset,
  KeyboardInsetTracker,
  minimumKeyboardInset,
  nativeKeyboardInset,
  virtualKeyboardInset,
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
  devicePixelRatio = 1;
  screen: { width: number; height: number };
  constructor(public innerWidth: number, public innerHeight: number) {
    super();
    this.screen = { width: innerWidth, height: innerHeight };
  }
}

class FakeViewport extends FakeEventTarget {
  constructor(public width: number, public height: number) {
    super();
  }
}

/** navigator.virtualKeyboard(오버레이 키보드). geometrychange 때 boundingRect 높이를 읽는다. */
class FakeVirtualKeyboard extends FakeEventTarget {
  boundingRect = { height: 0 };
}

function nativeEvent(detail: unknown) {
  return Object.assign(new Event("native-keyboard"), { detail });
}

function mountInset(initial: { width: number; height: number } = { width: 400, height: 800 }) {
  const values = new Map<string, string>();
  const classes = new Set<string>();
  const root = {
    style: { setProperty: (name: string, value: string) => values.set(name, value) },
    classList: {
      toggle: (token: string, force?: boolean) => {
        const on = force ?? !classes.has(token);
        if (on) classes.add(token);
        else classes.delete(token);
        return on;
      },
    },
  };
  const window = new FakeWindow(initial.width, initial.height);
  const viewport = new FakeViewport(initial.width, initial.height);
  const virtualKeyboard = new FakeVirtualKeyboard();
  const target: KeyboardInsetTarget = { root, window, viewport, virtualKeyboard };
  return {
    target, values, window, viewport, virtualKeyboard,
    inset: () => values.get("--keyboard-inset"),
    isTight: () => classes.has("keyboard-tight"),
  };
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

describe("virtualKeyboardInset", () => {
  it("reads the overlay keyboard rect and treats a tiny or missing rect as closed", () => {
    expect(virtualKeyboardInset(300)).toBe(300);
    expect(virtualKeyboardInset(280.6)).toBe(281);
    expect(virtualKeyboardInset(0)).toBe(0);
    expect(virtualKeyboardInset(undefined)).toBe(0);
    expect(virtualKeyboardInset(Number.NaN)).toBe(0);
    expect(virtualKeyboardInset(minimumKeyboardInset - 1)).toBe(0);
    expect(virtualKeyboardInset(minimumKeyboardInset)).toBe(minimumKeyboardInset);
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

  it("re-baselines when the screen rotates with the keyboard closed", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(800, 400)).toBe(0);
    expect(tracker.observeViewport(800, 250)).toBe(150);
  });

  it("keeps the inset across a rotation while the keyboard is open and clears it on the hide sample", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(400, 500)).toBe(300);
    // 화면을 돌려도 새 화면의 전체 높이를 알 수 없으므로 인셋을 유지한다(예전에는 0으로 지워졌다).
    expect(tracker.observeViewport(800, 500)).toBe(300);
    // 주소창이 접히는 정도의 변화에도 가려진 높이는 그대로 둔다.
    expect(tracker.observeViewport(800, 520)).toBe(300);
    // 키보드가 닫히는 표본(기준 높이 대비 가려진 높이가 문턱 아래)에서 새 화면 기준으로 다시 잰다.
    expect(tracker.observeViewport(800, 800)).toBe(0);
    expect(tracker.current).toBe(0);
  });

  it("clears the inset when the keyboard closes in small steps after a rotation", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(400, 500)).toBe(300);
    // 화면을 돌린 직후: 인셋 유지.
    expect(tracker.observeViewport(800, 520)).toBe(300);
    // 한 번에 120px씩 늘지 않아도, 기준 높이(800) 대비 남은 가려진 높이로 닫힘을 판정한다.
    expect(tracker.observeViewport(800, 600)).toBe(300);
    expect(tracker.observeViewport(800, 680)).toBe(300);
    expect(tracker.observeViewport(800, 760)).toBe(0);
    expect(tracker.observeViewport(800, 800)).toBe(0);
    expect(tracker.current).toBe(0);
  });

  it("clears the inset when a rotated, shorter viewport closes", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(400, 500, 800)).toBe(300);
    // 회전: 레이아웃 뷰포트(400)가 새 화면의 전체 높이를 알려 준다(interactive-widget=overlays-content).
    expect(tracker.observeViewport(800, 160, 400)).toBe(240);
    // 키보드가 닫히면 새 화면 높이 기준으로 0(예전에는 800 기준을 붙들어 300이 남았다).
    expect(tracker.observeViewport(800, 400, 400)).toBe(0);
    expect(tracker.current).toBe(0);
  });

  it("clears a rotated close even when the layout viewport shrinks with the keyboard", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(400, 500)).toBe(300);
    // 레이아웃 높이를 모르는 브라우저: 회전해도 인셋을 유지한다.
    expect(tracker.observeViewport(800, 160)).toBe(300);
    // 키보드가 닫히며 높이가 크게 늘면 그때 새 기준으로 다시 잰다.
    expect(tracker.observeViewport(800, 400)).toBe(0);
  });

  it("clears a gradual close after rotating when the layout viewport shrinks with the keyboard", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.observeViewport(400, 500)).toBe(300);
    // 레이아웃 뷰포트(160)가 키보드로 줄어 화면 전체 높이를 모른다. 화면 크기로 추정한 400이 새 기준이다.
    expect(tracker.observeViewport(800, 160, 160, 400)).toBe(240);
    // 240→320→400으로 조금씩 닫혀도 기준(400) 대비 남은 높이로 판정해 320에서 이미 풀린다.
    expect(tracker.observeViewport(800, 240, 240, 400)).toBe(160);
    expect(tracker.observeViewport(800, 320, 320, 400)).toBe(0);
    expect(tracker.observeViewport(800, 400, 400, 400)).toBe(0);
    expect(tracker.current).toBe(0);
  });

  it("prefers the native event, then the overlay keyboard rect, then the viewport drop", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });

    expect(tracker.applyVirtualKeyboard(300)).toBe(300);
    expect(tracker.applyNative({ visible: true, height: 260 })).toBe(260);
    // native 이벤트가 있는 동안에는 오버레이 사각형이 값을 덮어쓰지 않는다.
    expect(tracker.applyVirtualKeyboard(320)).toBe(260);
    expect(tracker.applyVirtualKeyboard(0)).toBe(260);
    // native 형식이 깨지면 오버레이 사각형으로 돌아간다.
    expect(tracker.applyNative({ height: 300 })).toBe(0);
    expect(tracker.applyVirtualKeyboard(320)).toBe(320);
    // 오버레이 키보드가 닫히면 visualViewport 기준(현재 0)으로 돌아간다.
    expect(tracker.applyVirtualKeyboard(0)).toBe(0);
  });

  it("falls back to the viewport height when the native detail has an unknown shape", () => {
    const tracker = new KeyboardInsetTracker({ width: 400, height: 800 });
    expect(tracker.observeViewport(400, 600)).toBe(200);
    expect(tracker.applyNative({ height: 320 })).toBe(200);
    expect(tracker.observeViewport(400, 560)).toBe(240);
  });
});

describe("estimateFullViewportHeight", () => {
  it("uses the current orientation's screen side and never goes below the visible height", () => {
    // 세로: 긴 변, 가로: 짧은 변. devicePixelRatio로 CSS px로 바꾼다.
    expect(estimateFullViewportHeight({ screenWidth: 1080, screenHeight: 2400, devicePixelRatio: 3, viewportWidth: 360, viewportHeight: 500 })).toBe(800);
    expect(estimateFullViewportHeight({ screenWidth: 1080, screenHeight: 2400, devicePixelRatio: 3, viewportWidth: 800, viewportHeight: 160 })).toBe(360);
    // 추정이 지금 보이는 높이보다 작으면 보이는 높이를 쓴다.
    expect(estimateFullViewportHeight({ screenWidth: 300, screenHeight: 300, devicePixelRatio: 1, viewportWidth: 800, viewportHeight: 400 })).toBe(400);
    // 값이 없거나 이상하면 보이는 높이 그대로.
    expect(estimateFullViewportHeight({ screenWidth: 0, screenHeight: 0, devicePixelRatio: 0, viewportWidth: 800, viewportHeight: 400 })).toBe(400);
    expect(estimateFullViewportHeight({ screenWidth: Number.NaN, screenHeight: Number.NaN, devicePixelRatio: Number.NaN, viewportWidth: 800, viewportHeight: 400 })).toBe(400);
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

  it("uses the overlay keyboard rect when the viewport never shrinks (interactive-widget=overlays-content)", () => {
    const harness = mountInset();
    const dispose = installKeyboardInset(harness.target);
    expect(harness.virtualKeyboard.active("geometrychange")).toBe(1);

    harness.virtualKeyboard.boundingRect = { height: 296 };
    harness.virtualKeyboard.dispatchEvent(new Event("geometrychange"));
    expect(harness.inset()).toBe("296px");

    // native 이벤트(안드로이드 앱)가 있으면 그 값이 우선한다.
    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 250 }));
    expect(harness.inset()).toBe("250px");
    harness.virtualKeyboard.boundingRect = { height: 320 };
    harness.virtualKeyboard.dispatchEvent(new Event("geometrychange"));
    expect(harness.inset()).toBe("250px");

    // 오버레이 키보드가 닫히면 0으로 돌아간다.
    harness.virtualKeyboard.boundingRect = { height: 0 };
    harness.virtualKeyboard.dispatchEvent(new Event("geometrychange"));
    expect(harness.inset()).toBe("250px");
    harness.window.dispatchEvent(nativeEvent({ visible: false, height: 250 }));
    expect(harness.inset()).toBe("0px");
    expect(dispose).toBeTypeOf("function");
  });

  it("marks the root tight when the remaining height cannot hold the review footer", () => {
    const harness = mountInset({ width: 800, height: 360 });
    const dispose = installKeyboardInset(harness.target);
    expect(harness.isTight()).toBe(false);

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 300 }));
    // 360 - 300 = 60px < 확정 줄 66px: 검토 창 머리글을 접어야 버튼이 남는다.
    expect(harness.isTight()).toBe(true);

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 294 }));
    // 360 - 294 = 66px: 확정 줄과 정확히 같아도 머리글을 접어야 한다(경계 포함).
    expect(harness.isTight()).toBe(true);

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 293 }));
    expect(harness.isTight()).toBe(false);

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 280 }));
    expect(harness.isTight()).toBe(false);

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 300 }));
    expect(harness.isTight()).toBe(true);
    harness.window.dispatchEvent(nativeEvent({ visible: false, height: 0 }));
    expect(harness.isTight()).toBe(false);

    harness.window.dispatchEvent(nativeEvent({ visible: true, height: 300 }));
    dispose();
    expect(harness.isTight()).toBe(false);
  });

  it("clears a gradual close after rotating when the layout viewport shrinks with the keyboard", () => {
    const harness = mountInset({ width: 400, height: 800 });
    installKeyboardInset(harness.target);

    harness.viewport.height = 500;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("300px");

    // 회전 + 키보드가 레이아웃 뷰포트까지 줄인 브라우저: 화면 크기(800×400)로 전체 높이 400을 추정한다.
    harness.viewport.width = 800;
    harness.viewport.height = 160;
    harness.window.innerHeight = 160;
    harness.window.screen = { width: 800, height: 400 };
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("240px");

    harness.viewport.height = 240;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("160px");

    harness.viewport.height = 320;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("0px");

    harness.viewport.height = 400;
    harness.window.innerHeight = 400;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("0px");
  });

  it("ignores a stale disposer from an older installation", () => {
    const harness = mountInset();
    const first = installKeyboardInset(harness.target);
    first();
    const second = installKeyboardInset(harness.target);
    harness.virtualKeyboard.boundingRect = { height: 300 };
    harness.virtualKeyboard.dispatchEvent(new Event("geometrychange"));
    expect(harness.inset()).toBe("300px");

    // 예전 정리 함수를 다시 불러도 지금 설치를 지우거나 변수를 0으로 만들지 않는다.
    first();
    expect(harness.inset()).toBe("300px");
    expect(harness.window.active("native-keyboard")).toBe(1);
    expect(harness.viewport.active("resize")).toBe(1);
    expect(harness.virtualKeyboard.active("geometrychange")).toBe(1);
    // 그래서 다시 설치해도 같은 설치를 돌려준다(리스너가 겹치지 않는다).
    expect(installKeyboardInset(harness.target)).toBe(second);
    expect(harness.window.added.get("native-keyboard")).toBe(2);
  });

  it("adds its listeners once and removes them on dispose", () => {
    const harness = mountInset();
    const dispose = installKeyboardInset(harness.target);
    const again = installKeyboardInset(harness.target);

    expect(again).toBe(dispose);
    expect(harness.window.active("native-keyboard")).toBe(1);
    expect(harness.viewport.active("resize")).toBe(1);
    expect(harness.viewport.active("scroll")).toBe(1);
    expect(harness.virtualKeyboard.active("geometrychange")).toBe(1);

    harness.viewport.height = 600;
    harness.viewport.dispatchEvent(new Event("resize"));
    expect(harness.inset()).toBe("200px");

    dispose();
    expect(harness.inset()).toBe("0px");
    expect(harness.window.active("native-keyboard")).toBe(0);
    expect(harness.viewport.active("resize")).toBe(0);
    expect(harness.viewport.active("scroll")).toBe(0);
    expect(harness.virtualKeyboard.active("geometrychange")).toBe(0);

    // 정리한 뒤에는 다시 설치할 수 있다(리스너도 한 번만).
    installKeyboardInset(harness.target);
    expect(harness.window.active("native-keyboard")).toBe(1);
  });
});
