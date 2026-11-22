import { describe, expect, it } from "vitest";
import { ColorPickerController } from "../src/ui/colorPickerController.ts";

class FakeStyle {
  readonly values = new Map<string, string>();
  setProperty(key: string, value: string) {
    this.values.set(key, value);
  }
}

class FakeElement extends EventTarget {
  hidden = false;
  textContent = "";
  value = "";
  id = "";
  dataset: Record<string, string> = {};
  style = new FakeStyle();
  paletteLabel: FakeElement | null = null;
  querySelector(selector: string) {
    return selector === "[data-color-value]" ? this.paletteLabel : null;
  }
}

const asInput = (element: FakeElement) => element as unknown as HTMLInputElement;
const asButton = (element: FakeElement) => element as unknown as HTMLButtonElement;
const asHtml = (element: FakeElement) => element as unknown as HTMLElement;

function setup(options: { targetColor?: string; activeElementFrom?: (elements: ReturnType<typeof buildElements>) => Element | null } = {}) {
  const target = new FakeElement();
  target.id = "lineColorInput";
  target.value = options.targetColor ?? "#4ce0c3";
  const dialog = new FakeElement();
  dialog.hidden = true;
  const openButton = new FakeElement();
  openButton.dataset.openColorPicker = "lineColorInput";
  const label = new FakeElement();
  const swatch = new FakeElement();
  swatch.paletteLabel = label;
  const elements = buildElements(dialog, openButton, target);
  const root = {
    querySelectorAll: (selector: string) => (selector === '[data-color-input="lineColorInput"]' ? [swatch as unknown as Element] : []),
  };
  const activeElement = options.activeElementFrom ? () => options.activeElementFrom!(elements) : () => null;
  const controller = new ColorPickerController(elements, { root, activeElement });
  return { controller, elements, dialog, target, openButton, swatch, label };
}

function buildElements(dialog: FakeElement, openButton: FakeElement, target: FakeElement) {
  return {
    dialog: asHtml(dialog),
    openButtons: [asButton(openButton)],
    resolveInput: (inputId: string) => (inputId === "lineColorInput" ? asInput(target) : null),
    closeButton: asButton(new FakeElement()),
    cancelButton: asButton(new FakeElement()),
    applyButton: asButton(new FakeElement()),
    preview: asHtml(new FakeElement()),
    hexReadout: asHtml(new FakeElement()),
    hueRange: asInput(new FakeElement()),
    saturationRange: asInput(new FakeElement()),
    lightnessRange: asInput(new FakeElement()),
    hueValue: asHtml(new FakeElement()),
    saturationValue: asHtml(new FakeElement()),
    lightnessValue: asHtml(new FakeElement()),
    hexInput: asInput(new FakeElement()),
  };
}

describe("ColorPickerController", () => {
  it("opens with the target color in the palette, readout and hex field", () => {
    const { dialog, openButton, elements } = setup();

    openButton.dispatchEvent(new Event("click"));

    expect(dialog.hidden).toBe(false);
    expect(elements.hueRange.value).toBe("168");
    expect(elements.saturationRange.value).toBe("70");
    expect(elements.lightnessRange.value).toBe("59");
    expect(elements.hexReadout.textContent).toBe("#4DE0C2");
    expect(elements.hexInput.value).toBe("#4DE0C2");
    expect(elements.preview.style.values.get("--picker-color")).toBe("#4DE0C2");
    expect(elements.hueValue.textContent).toBe("168°");
    expect(elements.saturationValue.textContent).toBe("70%");
    expect(elements.lightnessValue.textContent).toBe("59%");
  });

  it("applies the picked color, fires input on the target and only then closes", () => {
    const { controller, elements, dialog, target, swatch, label } = setup();
    controller.open(asInput(target));
    elements.hueRange.value = "0";
    elements.saturationRange.value = "100";
    elements.lightnessRange.value = "50";
    elements.hueRange.dispatchEvent(new Event("input"));
    const seen: Array<{ color: string; open: boolean }> = [];
    target.addEventListener("input", () => seen.push({ color: target.value, open: !dialog.hidden }));

    elements.applyButton.dispatchEvent(new Event("click"));

    expect(seen).toEqual([{ color: "#FF0000", open: true }]);
    expect(target.value).toBe("#FF0000");
    expect(dialog.hidden).toBe(true);
    expect(swatch.style.values.get("--selected-route-color")).toBe("#ff0000");
    expect(label.textContent).toBe("#FF0000");
  });

  it("keeps the value of a hex field the player is editing", () => {
    const { controller, elements, target } = setup({ activeElementFrom: (current) => current.hexInput });

    controller.open(asInput(target));

    expect(elements.hexInput.value).toBe("");
    expect(elements.hexReadout.textContent).toBe("#4DE0C2");
  });

  it("keeps the current color when the hex field is not a full color", () => {
    const { controller, elements, target } = setup();
    controller.open(asInput(target));

    elements.hexInput.value = "not-a-color";
    elements.hexInput.dispatchEvent(new Event("change"));

    expect(elements.hexReadout.textContent).toBe("#4DE0C2");
    expect(elements.hexInput.value).toBe("#4DE0C2");
  });

  it("reads a full hex color typed into the hex field", () => {
    const { controller, elements, target } = setup();
    controller.open(asInput(target));

    elements.hexInput.value = "#00ff00";
    elements.hexInput.dispatchEvent(new Event("change"));

    expect(elements.hexInput.value).toBe("#00FF00");
    expect(elements.hueRange.value).toBe("120");
  });

  it("closes without changing the target on cancel", () => {
    const { controller, elements, dialog, target } = setup();
    controller.open(asInput(target));

    elements.cancelButton.dispatchEvent(new Event("click"));

    expect(dialog.hidden).toBe(true);
    expect(target.value).toBe("#4ce0c3");
  });

  it("closes without a target when apply is pressed", () => {
    const { elements, dialog } = setup();

    elements.applyButton.dispatchEvent(new Event("click"));

    expect(dialog.hidden).toBe(true);
  });

  it("writes the swatch variable and hex label for the current input value", () => {
    const { controller, target, swatch, label } = setup();
    target.value = "#ABCDEF";

    controller.syncInput(asInput(target));

    expect(swatch.style.values.get("--selected-route-color")).toBe("#abcdef");
    expect(label.textContent).toBe("#ABCDEF");
  });

  it("updates the input value and its swatch when the game sets a color", () => {
    const { controller, target, swatch, label } = setup();

    controller.setValue(asInput(target), "#3277ff");

    expect(target.value).toBe("#3277ff");
    expect(swatch.style.values.get("--selected-route-color")).toBe("#3277ff");
    expect(label.textContent).toBe("#3277FF");
  });
});
