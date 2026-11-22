import { describe, expect, it, vi } from "vitest";
import {
  BACK_EXIT_PROMPT_MESSAGE,
  BACK_NAVIGATION_ORDER,
  BackNavigationController,
  type BackNavigationStep,
  type BackNavigationStepId,
} from "../src/ui/backNavigationController";

type Harness = {
  controller: BackNavigationController;
  closed: BackNavigationStepId[];
  toasts: string[];
  save: ReturnType<typeof vi.fn>;
  open: Set<BackNavigationStepId>;
  titleScreen: { open: boolean; sheet: boolean; closed: number };
  clock: { value: number };
};

function mount(initiallyOpen: readonly BackNavigationStepId[] = [], options: { hasSession?: boolean } = {}): Harness {
  const closed: BackNavigationStepId[] = [];
  const toasts: string[] = [];
  const save = vi.fn();
  const open = new Set<BackNavigationStepId>(initiallyOpen);
  const clock = { value: 0 };
  const titleScreen = { open: false, sheet: false, closed: 0 };
  const steps: BackNavigationStep[] = BACK_NAVIGATION_ORDER.map((id) => ({
    id,
    isOpen: () => open.has(id),
    close: () => {
      closed.push(id);
      open.delete(id);
    },
  }));
  const controller = new BackNavigationController({
    steps,
    titleScreen: {
      isOpen: () => titleScreen.open,
      hasOpenSheet: () => titleScreen.sheet,
      closeSheet: () => {
        titleScreen.closed += 1;
        titleScreen.sheet = false;
      },
    },
    hasActiveGameSession: () => options.hasSession ?? true,
    saveBeforeExit: save,
    showToast: (message) => toasts.push(message),
    now: () => clock.value,
  });
  return { controller, closed, toasts, save, open, titleScreen, clock };
}

describe("BackNavigationController priority stack", () => {
  it("keeps the TOC order of MOBILE_UX §9 no matter how the steps are injected", () => {
    const { controller } = mount();

    expect(controller.stepIds()).toEqual([...BACK_NAVIGATION_ORDER]);
  });

  it.each(BACK_NAVIGATION_ORDER)("closes only the %s surface and reports that something closed", (id) => {
    const harness = mount([id]);

    expect(harness.controller.handleSystemBack()).toBe(true);
    expect(harness.closed).toEqual([id]);
    expect(harness.toasts).toEqual([]);
    expect(harness.save).not.toHaveBeenCalled();
  });

  it("does not touch a lower-priority surface while a higher one is open", () => {
    const harness = mount(["tool", "inspector", "menu-layers"]);

    harness.controller.handleSystemBack();
    expect(harness.closed).toEqual(["menu-layers"]);
    expect(harness.open.has("tool")).toBe(true);
    expect(harness.open.has("inspector")).toBe(true);

    harness.controller.handleSystemBack();
    expect(harness.closed).toEqual(["menu-layers", "tool"]);
    expect(harness.open.has("inspector")).toBe(true);
  });

  it("never closes two surfaces with one press", () => {
    const harness = mount([...BACK_NAVIGATION_ORDER]);

    for (const id of BACK_NAVIGATION_ORDER) {
      harness.controller.handleSystemBack();
      expect(harness.closed).toEqual(BACK_NAVIGATION_ORDER.slice(0, BACK_NAVIGATION_ORDER.indexOf(id) + 1));
    }
  });

  it("closes the title screen sheet before anything else and then asks about exiting", () => {
    const harness = mount(["modal", "tool"]);
    harness.clock.value = 5_000;
    harness.titleScreen.open = true;
    harness.titleScreen.sheet = true;

    expect(harness.controller.handleSystemBack()).toBe(true);
    expect(harness.titleScreen.closed).toBe(1);
    expect(harness.closed).toEqual([]);
    expect(harness.toasts).toEqual([]);

    // 안내판이 없으면 열린 표면을 건드리지 않고 바로 종료 의도를 묻는다.
    expect(harness.controller.handleSystemBack()).toBe(true);
    expect(harness.closed).toEqual([]);
    expect(harness.toasts).toEqual([BACK_EXIT_PROMPT_MESSAGE]);
  });

  it("shows the exit toast once, then saves and returns false when pressed again within two seconds", () => {
    const harness = mount();
    harness.clock.value = 5_000;

    expect(harness.controller.handleSystemBack()).toBe(true);
    expect(harness.toasts).toEqual([BACK_EXIT_PROMPT_MESSAGE]);
    expect(harness.save).not.toHaveBeenCalled();

    harness.clock.value = 6_999;
    expect(harness.controller.handleSystemBack()).toBe(false);
    expect(harness.save).toHaveBeenCalledTimes(1);
    expect(harness.toasts).toEqual([BACK_EXIT_PROMPT_MESSAGE]);
  });

  it("does not save on the second press when no game session is active", () => {
    const harness = mount([], { hasSession: false });
    harness.clock.value = 5_000;

    harness.controller.handleSystemBack();
    expect(harness.controller.handleSystemBack()).toBe(false);
    expect(harness.save).not.toHaveBeenCalled();
  });

  it("waits for a fresh two-second window before prompting again", () => {
    const harness = mount();
    harness.clock.value = 5_000;

    expect(harness.controller.handleSystemBack()).toBe(true);
    harness.clock.value = 7_500;
    expect(harness.controller.handleSystemBack()).toBe(true);
    expect(harness.toasts).toHaveLength(2);
    expect(harness.save).not.toHaveBeenCalled();
  });

  it("wires window.__drawGyotongBack to the controller", () => {
    const harness = mount(["modal"]);
    harness.clock.value = 5_000;
    const target: { __drawGyotongBack?: () => boolean } = {};

    harness.controller.install(target);

    expect(typeof target.__drawGyotongBack).toBe("function");
    expect(target.__drawGyotongBack?.()).toBe(true);
    expect(harness.closed).toEqual(["modal"]);
    expect(target.__drawGyotongBack?.()).toBe(true);
    expect(harness.toasts).toEqual([BACK_EXIT_PROMPT_MESSAGE]);
  });
});
