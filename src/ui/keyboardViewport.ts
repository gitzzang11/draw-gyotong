/**
 * 가상키보드가 덮은 높이를 문서 루트의 `--keyboard-inset`(CSS px)으로 알린다.
 *
 * 키보드가 올라와도 화면을 줄이거나 밀어 올리지 않으므로(index.html interactive-widget,
 * capacitor SystemBars insetsHandling: disable), 아래에 붙은 표면(정보창·검토 창·작업 막대)은
 * 그대로 두면 키보드에 가려진다. CSS는 이 값만큼 아래 표면을 위로 올려 저장·확인 버튼이 키보드
 * 위에 남게 한다. 키보드가 없으면 0px이라 지도·레이아웃은 평소와 똑같다.
 *
 * 키보드 감지:
 * - 안드로이드 앱: MainActivity가 보내는 "native-keyboard" 이벤트(표시 여부·높이 CSS px)
 * - 브라우저: visualViewport 높이 변화(가장 높았던 높이 대비 줄어든 만큼)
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

/**
 * 키보드가 덮은 높이 계산 상태.
 * native-keyboard 이벤트가 오면 그 값을 따르고, 없으면 가장 높았던 visualViewport 높이와의 차이를 쓴다.
 * 화면을 돌려 폭이 크게 바뀌면 기준 높이를 다시 잡아 가짜 키보드 판정을 막는다.
 */
export class KeyboardInsetTracker {
  private nativeInset: number | null = null;
  private tallestViewportHeight: number;
  private viewportWidth: number;
  private inset = 0;

  constructor(initial: { width: number; height: number }, private readonly threshold = minimumKeyboardInset) {
    this.viewportWidth = Math.max(1, Math.round(initial.width));
    this.tallestViewportHeight = Math.max(1, Math.round(initial.height));
  }

  get current() {
    return this.inset;
  }

  /** visualViewport 크기. 폭이 크게 바뀌면 새 화면 기준으로 다시 잰다. */
  observeViewport(width: number, height: number): number {
    const roundedWidth = Math.max(1, Math.round(width));
    const roundedHeight = Math.max(1, Math.round(height));
    if (Math.abs(roundedWidth - this.viewportWidth) > viewportWidthChange) {
      this.viewportWidth = roundedWidth;
      this.tallestViewportHeight = roundedHeight;
    }
    this.tallestViewportHeight = Math.max(this.tallestViewportHeight, roundedHeight);
    if (this.nativeInset !== null) return (this.inset = this.nativeInset);
    const covered = this.tallestViewportHeight - roundedHeight;
    return (this.inset = covered >= this.threshold ? covered : 0);
  }

  /** native-keyboard 이벤트. 형식이 다른 상세는 무시하고 visualViewport 기준으로 돌아간다. */
  applyNative(detail: unknown): number {
    const sample = typeof detail === "object" && detail !== null ? detail as Partial<KeyboardInsetSample> : null;
    if (!sample || typeof sample.visible !== "boolean") {
      this.nativeInset = null;
      return this.inset;
    }
    this.nativeInset = sample.visible ? nativeKeyboardInset(sample) : 0;
    return (this.inset = this.nativeInset);
  }
}

type InsetRoot = { style: { setProperty(name: string, value: string): void } };
type InsetEventTarget = {
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
};
export type KeyboardInsetTarget = {
  root: InsetRoot;
  window: InsetEventTarget & { innerWidth: number; innerHeight: number };
  viewport: (InsetEventTarget & { width: number; height: number }) | null;
};

/** 같은 창에 리스너를 두 번 붙이지 않는다. */
const installedTargets = new WeakMap<object, () => void>();

/**
 * 키보드 높이 추적을 시작한다. 리스너를 한 번만 붙이고, 다시 불려도 같은 정리 함수를 돌려준다.
 * 돌려받은 함수는 리스너를 떼고 `--keyboard-inset`을 0px로 되돌린다.
 */
export function installKeyboardInset(target?: KeyboardInsetTarget): () => void {
  const host = target ?? defaultKeyboardInsetTarget();
  const existing = installedTargets.get(host.window);
  if (existing) return existing;

  const tracker = new KeyboardInsetTracker({
    width: host.viewport?.width ?? host.window.innerWidth,
    height: host.viewport?.height ?? host.window.innerHeight,
  });
  const applyInset = (inset: number) => host.root.style.setProperty("--keyboard-inset", `${inset}px`);
  const onViewportChange = () => {
    applyInset(tracker.observeViewport(
      host.viewport?.width ?? host.window.innerWidth,
      host.viewport?.height ?? host.window.innerHeight,
    ));
  };
  const onNativeKeyboard = (event: Event) => {
    applyInset(tracker.applyNative((event as CustomEvent<unknown>).detail));
  };

  host.window.addEventListener("native-keyboard", onNativeKeyboard);
  host.viewport?.addEventListener("resize", onViewportChange);
  host.viewport?.addEventListener("scroll", onViewportChange);
  applyInset(0);

  const dispose = () => {
    host.window.removeEventListener("native-keyboard", onNativeKeyboard);
    host.viewport?.removeEventListener("resize", onViewportChange);
    host.viewport?.removeEventListener("scroll", onViewportChange);
    applyInset(0);
    installedTargets.delete(host.window);
  };
  installedTargets.set(host.window, dispose);
  return dispose;
}

function defaultKeyboardInsetTarget(): KeyboardInsetTarget {
  return {
    root: document.documentElement,
    window,
    viewport: window.visualViewport,
  };
}
