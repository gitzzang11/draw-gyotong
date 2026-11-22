/**
 * 가상키보드가 덮은 높이를 문서 루트의 `--keyboard-inset`(CSS px)으로 알린다.
 *
 * 키보드가 올라와도 화면을 줄이거나 밀어 올리지 않으므로(index.html interactive-widget,
 * capacitor SystemBars insetsHandling: disable), 아래에 붙은 표면(정보창·검토 창·작업 막대)은
 * 그대로 두면 키보드에 가려진다. CSS는 이 값만큼 아래 표면을 위로 올려 저장·확인 버튼이 키보드
 * 위에 남게 한다. 키보드가 없으면 0px이라 지도·레이아웃은 평소와 똑같다.
 *
 * 키보드 감지(높은 우선순위부터):
 * 1. 안드로이드 앱: MainActivity가 보내는 "native-keyboard" 이벤트(표시 여부·높이 CSS px)
 * 2. 브라우저 오버레이 키보드: navigator.virtualKeyboard의 boundingRect 높이(geometrychange)
 *    — interactive-widget=overlays-content에서는 visualViewport가 줄지 않아 이것만이 높이를 안다.
 * 3. 브라우저 기본: visualViewport 높이 변화(가장 높았던 높이 대비 줄어든 만큼)
 * 120px보다 작은 차이는 주소창·스크롤 흔들림으로 보고 무시한다.
 *
 * 입력 중인 칸을 크게 보여 주는 IME 미리보기(src/ui/keyboardPreview.ts)는 따로 동작한다.
 */

/** 키보드로 보지 않는 최소 높이 차이(주소창·스크롤 흔들림) */
export const minimumKeyboardInset = 120;
/** 화면을 돌렸을 때로 보는 폭 변화 */
const viewportWidthChange = 40;

export type KeyboardInsetSample = { visible: boolean; height: number };

/** native-keyboard 이벤트 상세에서 키보드가 덮은 높이(CSS px)를 구한다. 형식이 다르면 0. */
export function nativeKeyboardInset(detail: unknown): number {
  const sample = typeof detail === "object" && detail !== null ? detail as Partial<KeyboardInsetSample> : null;
  if (!sample || typeof sample.visible !== "boolean" || !sample.visible) return 0;
  const height = Math.round(Number(sample.height));
  return Number.isFinite(height) && height > 0 ? height : 0;
}

/** VirtualKeyboard API(오버레이 키보드)의 사각형 높이. 닫혀 있거나 흔들림 수준이면 0. */
export function virtualKeyboardInset(height: number | undefined, threshold = minimumKeyboardInset): number {
  const rounded = Math.round(Number(height));
  return Number.isFinite(rounded) && rounded >= threshold ? rounded : 0;
}

/**
 * 키보드가 덮은 높이 계산 상태.
 *
 * native-keyboard 이벤트 > VirtualKeyboard 사각형 > visualViewport 차이 순서로 쓴다.
 * visualViewport 기준일 때 화면을 돌려 폭이 크게 바뀌면, 키보드가 열려 있는 동안에는 기준 높이를
 * 알 수 없으므로 지금 인셋을 유지하고 키보드가 닫히는 표본(높이가 크게 늘어남)에서 기준을 다시 잡는다.
 */
export class KeyboardInsetTracker {
  private nativeInset: number | null = null;
  private virtualInset: number | null = null;
  private viewportInset = 0;
  private tallestViewportHeight: number;
  private lastViewportHeight: number;
  private viewportWidth: number;
  /** 화면을 돌린 뒤 키보드가 닫히는 표본을 기다리는 중(그동안 인셋 유지) */
  private awaitingHideSample = false;
  private inset = 0;

  constructor(initial: { width: number; height: number }, private readonly threshold = minimumKeyboardInset) {
    this.viewportWidth = Math.max(1, Math.round(initial.width));
    this.tallestViewportHeight = Math.max(1, Math.round(initial.height));
    this.lastViewportHeight = this.tallestViewportHeight;
  }

  get current() {
    return this.inset;
  }

  /** native-keyboard 이벤트. 형식이 다른 상세는 무시하고 다음 순위(오버레이·visualViewport)로 돌아간다. */
  applyNative(detail: unknown): number {
    const sample = typeof detail === "object" && detail !== null ? detail as Partial<KeyboardInsetSample> : null;
    this.nativeInset = !sample || typeof sample.visible !== "boolean"
      ? null
      : sample.visible ? nativeKeyboardInset(sample) : 0;
    return this.settle();
  }

  /** VirtualKeyboard API의 사각형 높이(geometrychange). 지원하지 않는 환경에서는 부르지 않는다. */
  applyVirtualKeyboard(height: number | undefined): number {
    this.virtualInset = virtualKeyboardInset(height, this.threshold);
    return this.settle();
  }

  /**
   * visualViewport 크기 변화.
   * layoutHeight는 키보드와 무관한 레이아웃 뷰포트 높이(window.innerHeight),
   * fallbackHeight는 레이아웃 뷰포트가 키보드로 줄어드는 브라우저에서 화면 크기로 추정한 전체 높이다.
   */
  observeViewport(width: number, height: number, layoutHeight = height, fallbackHeight = 0): number {
    const roundedWidth = Math.max(1, Math.round(width));
    const roundedHeight = Math.max(1, Math.round(height));
    const layout = Number.isFinite(layoutHeight) ? Math.max(1, Math.round(layoutHeight)) : roundedHeight;
    const fallback = Number.isFinite(fallbackHeight) ? Math.max(0, Math.round(fallbackHeight)) : 0;
    if (Math.abs(roundedWidth - this.viewportWidth) > viewportWidthChange) {
      // 화면을 돌렸다. 레이아웃 뷰포트가 키보드와 무관하게 전체 높이를 알려 주면(interactive-widget=overlays-content)
      // 그 값이 새 화면의 기준이다. 키보드가 레이아웃을 줄이는 브라우저에서는 화면 크기로 추정한 전체 높이를 쓰고,
      // 그마저 없으면 인셋을 유지한 채 닫힘 표본을 기다린다.
      this.viewportWidth = roundedWidth;
      if (this.viewportInset > 0 && layout <= roundedHeight) {
        if (fallback > roundedHeight) {
          this.tallestViewportHeight = fallback;
          this.awaitingHideSample = false;
        } else {
          this.awaitingHideSample = true;
          this.lastViewportHeight = roundedHeight;
          return this.settle();
        }
      } else {
        this.tallestViewportHeight = Math.max(roundedHeight, layout);
        this.awaitingHideSample = false;
      }
    }
    if (this.awaitingHideSample) {
      // 기준 높이(회전 전 화면의 전체 높이)는 그대로 두고, 지금 높이와의 차이로 가려진 높이를 다시 센다.
      // 키보드가 닫히면 여러 번의 작은 변화로 높이가 조금씩 늘어나므로, 기준 대비 남은 가려진 높이가
      // 문턱보다 작아지는 순간이나 한 번에 크게 늘어난 순간을 닫힘으로 본다.
      const covered = this.tallestViewportHeight - roundedHeight;
      const growth = roundedHeight - this.lastViewportHeight;
      if (covered < this.threshold || growth >= this.threshold) {
        this.awaitingHideSample = false;
        this.tallestViewportHeight = roundedHeight;
        this.viewportInset = 0;
      }
    } else {
      this.tallestViewportHeight = Math.max(this.tallestViewportHeight, roundedHeight);
      const covered = this.tallestViewportHeight - roundedHeight;
      this.viewportInset = covered >= this.threshold ? covered : 0;
    }
    this.lastViewportHeight = roundedHeight;
    return this.settle();
  }

  private settle() {
    this.inset = this.nativeInset ?? this.virtualInset ?? this.viewportInset;
    return this.inset;
  }
}

/**
 * 확정 줄 높이(위아래 여백 8+8 + 버튼 48 + 구분선 2). 남은 화면 높이가 이보다 작거나 같으면
 * 검토 창 머리글을 완전히 빼고 확정 줄 여백을 줄여야 버튼이 키보드 위에 남는다(CSS .keyboard-tight).
 */
export const minimumPanelVisibleHeight = 66;

/**
 * 화면(모니터) 크기에서 지금 방향의 전체 높이를 추정한다.
 * 키보드가 레이아웃 뷰포트까지 줄이는 브라우저에서 회전 뒤 기준 높이로 쓴다(현재 보이는 높이보다 작지 않게).
 */
export function estimateFullViewportHeight(input: {
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  viewportWidth: number;
  viewportHeight: number;
}): number {
  const ratio = Number.isFinite(input.devicePixelRatio) && input.devicePixelRatio > 0 ? input.devicePixelRatio : 1;
  const screenWidth = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 0;
  const screenHeight = Number.isFinite(input.screenHeight) && input.screenHeight > 0 ? input.screenHeight : 0;
  const shortSide = Math.min(screenWidth, screenHeight) / ratio;
  const longSide = Math.max(screenWidth, screenHeight) / ratio;
  const estimate = input.viewportWidth > input.viewportHeight ? shortSide : longSide;
  const roundedEstimate = Number.isFinite(estimate) ? Math.round(estimate) : 0;
  const viewportHeight = Number.isFinite(input.viewportHeight) ? Math.round(input.viewportHeight) : 0;
  return Math.max(Math.max(0, viewportHeight), roundedEstimate);
}

type InsetRoot = {
  style: { setProperty(name: string, value: string): void };
  classList: { toggle(token: string, force?: boolean): boolean };
};
type InsetEventTarget = {
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
};
/** navigator.virtualKeyboard(오버레이 키보드). 지원하지 않는 브라우저에는 없다. */
export type VirtualKeyboardTarget = InsetEventTarget & { boundingRect?: { height: number } };
export type KeyboardInsetTarget = {
  root: InsetRoot;
  window: InsetEventTarget & {
    innerWidth: number;
    innerHeight: number;
    devicePixelRatio: number;
    screen: { width: number; height: number };
  };
  viewport: (InsetEventTarget & { width: number; height: number }) | null;
  virtualKeyboard?: VirtualKeyboardTarget | null;
};

/** 같은 창에 리스너를 두 번 붙이지 않는다. */
const installedTargets = new WeakMap<object, () => void>();

/**
 * 키보드 높이 추적을 시작한다. 리스너를 한 번만 붙이고, 다시 불려도 같은 정리 함수를 돌려준다.
 * 돌려받은 함수는 리스너를 떼고 `--keyboard-inset`을 0px로 되돌린다.
 * 이미 새 설치가 이 창을 맡았다면 예전 정리 함수는 아무것도 하지 않는다.
 */
export function installKeyboardInset(target?: KeyboardInsetTarget): () => void {
  const host = target ?? defaultKeyboardInsetTarget();
  const existing = installedTargets.get(host.window);
  if (existing) return existing;

  const tracker = new KeyboardInsetTracker({
    width: host.viewport?.width ?? host.window.innerWidth,
    height: host.viewport?.height ?? host.window.innerHeight,
  });
  const applyInset = (inset: number) => {
    host.root.style.setProperty("--keyboard-inset", `${inset}px`);
    // 남은 화면 높이가 확정 줄(66px) 이하이면 검토 창 머리글을 완전히 접는다(CSS .keyboard-tight).
    host.root.classList.toggle("keyboard-tight", inset > 0 && host.window.innerHeight - inset <= minimumPanelVisibleHeight);
  };
  const onViewportChange = () => {
    const viewportWidth = host.viewport?.width ?? host.window.innerWidth;
    const viewportHeight = host.viewport?.height ?? host.window.innerHeight;
    applyInset(tracker.observeViewport(
      viewportWidth,
      viewportHeight,
      host.window.innerHeight,
      // 레이아웃 뷰포트가 키보드로 줄어드는 브라우저에서 회전 뒤 기준으로 쓸 전체 높이 추정.
      estimateFullViewportHeight({
        screenWidth: host.window.screen?.width ?? 0,
        screenHeight: host.window.screen?.height ?? 0,
        devicePixelRatio: host.window.devicePixelRatio,
        viewportWidth,
        viewportHeight,
      }),
    ));
  };
  const onNativeKeyboard = (event: Event) => {
    applyInset(tracker.applyNative((event as CustomEvent<unknown>).detail));
  };
  const onVirtualKeyboardGeometry = () => {
    applyInset(tracker.applyVirtualKeyboard(host.virtualKeyboard?.boundingRect?.height));
  };

  host.window.addEventListener("native-keyboard", onNativeKeyboard);
  host.viewport?.addEventListener("resize", onViewportChange);
  host.viewport?.addEventListener("scroll", onViewportChange);
  host.virtualKeyboard?.addEventListener("geometrychange", onVirtualKeyboardGeometry);
  applyInset(0);

  const dispose = () => {
    // 이미 다른 설치가 이 창을 맡았으면 예전 정리 함수는 아무것도 하지 않는다.
    if (installedTargets.get(host.window) !== dispose) return;
    host.window.removeEventListener("native-keyboard", onNativeKeyboard);
    host.viewport?.removeEventListener("resize", onViewportChange);
    host.viewport?.removeEventListener("scroll", onViewportChange);
    host.virtualKeyboard?.removeEventListener("geometrychange", onVirtualKeyboardGeometry);
    applyInset(0);
    installedTargets.delete(host.window);
  };
  installedTargets.set(host.window, dispose);
  return dispose;
}

function defaultKeyboardInsetTarget(): KeyboardInsetTarget {
  // VirtualKeyboard API는 최신 lib.dom 타입에 없을 수 있어 필요한 부분만 직접 꺼낸다.
  const virtualKeyboard = (navigator as Navigator & { virtualKeyboard?: VirtualKeyboardTarget }).virtualKeyboard ?? null;
  return {
    root: document.documentElement,
    window,
    viewport: window.visualViewport,
    virtualKeyboard,
  };
}
