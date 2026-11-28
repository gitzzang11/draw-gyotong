import { describe, expect, it } from "vitest";
import { attachBottomSheetResize, clampSheetHeight } from "../src/ui/bottomSheetResize.ts";

type Listener = (event: Record<string, unknown>) => void;
class FakeElement {
  listeners = new Map<string, Listener[]>();
  properties = new Map<string, string>();
  style = { setProperty: (name: string, value: string) => this.properties.set(name, value) };
  constructor(public height = 0, public parentElement: FakeElement | null = null) {}
  getBoundingClientRect() { return { height: this.height }; }
  addEventListener(type: string, listener: Listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  emit(type: string, event: Record<string, unknown>) { for (const listener of this.listeners.get(type) ?? []) listener({ preventDefault() {}, ...event }); }
}

describe("bottom sheet resize", () => {
  const options = { minHeight: 96, keepAbove: 160 };

  it("grows when the handle is dragged up and stays between the minimum and the room left above", () => {
    const container = new FakeElement(800);
    const sheet = new FakeElement(250, container);
    const handle = new FakeElement();
    attachBottomSheetResize(sheet as unknown as HTMLElement, handle as unknown as HTMLElement, options);

    handle.emit("pointerdown", { pointerId: 1, clientY: 600 });
    handle.emit("pointermove", { pointerId: 1, clientY: 450 });
    expect(sheet.properties.get("--diagram-sheet-height")).toBe("400px");

    handle.emit("pointermove", { pointerId: 1, clientY: 0 });
    expect(sheet.properties.get("--diagram-sheet-height")).toBe("640px");
    handle.emit("pointermove", { pointerId: 1, clientY: 2000 });
    expect(sheet.properties.get("--diagram-sheet-height")).toBe("96px");
    handle.emit("pointerup", { pointerId: 1, clientY: 2000 });

    // 끌기를 마친 뒤의 움직임은 무시한다.
    handle.emit("pointermove", { pointerId: 1, clientY: 100 });
    expect(sheet.properties.get("--diagram-sheet-height")).toBe("96px");
  });

  it("adjusts with arrow keys and clamps a tiny container to the minimum", () => {
    const container = new FakeElement(800);
    const sheet = new FakeElement(250, container);
    const handle = new FakeElement();
    attachBottomSheetResize(sheet as unknown as HTMLElement, handle as unknown as HTMLElement, { ...options, keyStep: 50 });
    handle.emit("keydown", { key: "ArrowUp" });
    expect(sheet.properties.get("--diagram-sheet-height")).toBe("300px");
    expect(clampSheetHeight(500, 200, options)).toBe(96);
  });
});
