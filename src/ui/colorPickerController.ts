/**
 * 노선 색 고르기 대화상자.
 *
 * 값(HSL)과 대상 입력칸, 팔레트 미리보기 갱신, 열기/닫기, 적용만 소유한다. 적용하면 대상 입력칸에 색을 쓰고
 * `input` 이벤트를 띄운 뒤 닫는다(노선 색 반영은 그 이벤트를 듣는 게임 쪽 코드가 한다). 색 계산은
 * `colorPickerModel`이 그대로 맡는다.
 */
import { bindBackdropDismiss } from "./backdropDismiss.ts";
import { hexToHsl, hslToHex, type ColorHsl } from "./colorPickerModel.ts";

export type ColorPickerElements = {
  dialog: HTMLElement | null;
  /** `[data-open-color-picker="입력칸 id"]` 버튼들 */
  openButtons: ReadonlyArray<HTMLButtonElement>;
  resolveInput: (inputId: string) => HTMLInputElement | null;
  closeButton: HTMLButtonElement | null;
  cancelButton: HTMLButtonElement | null;
  applyButton: HTMLButtonElement | null;
  preview: HTMLElement | null;
  hexReadout: HTMLElement | null;
  hueRange: HTMLInputElement | null;
  saturationRange: HTMLInputElement | null;
  lightnessRange: HTMLInputElement | null;
  hueValue: HTMLElement | null;
  saturationValue: HTMLElement | null;
  lightnessValue: HTMLElement | null;
  hexInput: HTMLInputElement | null;
};

/** 색 버튼(`[data-color-input]`) 미리보기를 찾는 루트. 보통 document. */
export type ColorPickerPaletteRoot = {
  querySelectorAll(selectors: string): ArrayLike<Element>;
};

export type ColorPickerOptions = {
  root: ColorPickerPaletteRoot;
  /** 입력 중인 칸을 덮어쓰지 않기 위한 포커스 조회(기본 document.activeElement). */
  activeElement?: () => Element | null;
};

const defaultColor: ColorHsl = { hue: 180, saturation: 70, lightness: 55 };

export class ColorPickerController {
  private target: HTMLInputElement | null = null;
  private hsl: ColorHsl = { ...defaultColor };

  constructor(
    private readonly elements: ColorPickerElements,
    private readonly options: ColorPickerOptions,
  ) {
    this.bind();
  }

  get color() {
    return hslToHex(this.hsl);
  }

  open(input: HTMLInputElement) {
    this.target = input;
    this.hsl = hexToHsl(input.value);
    this.render();
    if (this.elements.dialog) this.elements.dialog.hidden = false;
  }

  close() {
    if (this.elements.dialog) this.elements.dialog.hidden = true;
    this.target = null;
  }

  render() {
    const hex = this.color;
    const { preview, hexReadout, hueRange, saturationRange, lightnessRange, hueValue, saturationValue, lightnessValue, hexInput } = this.elements;
    preview?.style.setProperty("--picker-color", hex);
    setText(hexReadout, hex);
    if (hueRange) hueRange.value = String(this.hsl.hue);
    if (saturationRange) saturationRange.value = String(this.hsl.saturation);
    if (lightnessRange) lightnessRange.value = String(this.hsl.lightness);
    this.setEditableValue(hexInput, hex);
    setText(hueValue, `${this.hsl.hue}°`);
    setText(saturationValue, `${this.hsl.saturation}%`);
    setText(lightnessValue, `${this.hsl.lightness}%`);
  }

  /** 대상 입력칸 주변의 색 버튼(스와치·HEX 값)을 지금 값에 맞춘다. */
  syncInput(input: HTMLInputElement | null) {
    if (!input) return;
    const normalizedColor = input.value.toLowerCase();
    const pickers = this.options.root.querySelectorAll(`[data-color-input="${input.id}"]`);
    for (let index = 0; index < pickers.length; index += 1) {
      const picker = pickers[index] as HTMLElement;
      picker.style.setProperty("--selected-route-color", normalizedColor);
      const valueLabel = picker.querySelector<HTMLElement>("[data-color-value]");
      if (valueLabel) valueLabel.textContent = normalizedColor.toUpperCase();
    }
  }

  /** 입력칸 값을 바꾸고 그 색 버튼을 갱신한다(색 적용 이벤트는 띄우지 않는다). */
  setValue(input: HTMLInputElement | null, color: string) {
    if (!input) return;
    input.value = color;
    this.syncInput(input);
  }

  private bind() {
    const { openButtons, resolveInput, dialog, closeButton, cancelButton, applyButton, hueRange, saturationRange, lightnessRange, hexInput } = this.elements;
    for (const button of openButtons) {
      button.addEventListener("click", () => {
        const inputId = button.dataset.openColorPicker;
        const input = inputId ? resolveInput(inputId) : null;
        if (input) this.open(input);
      });
    }

    const updateChannel = () => {
      this.hsl = {
        hue: Number(hueRange?.value ?? this.hsl.hue),
        saturation: Number(saturationRange?.value ?? this.hsl.saturation),
        lightness: Number(lightnessRange?.value ?? this.hsl.lightness),
      };
      this.render();
    };
    hueRange?.addEventListener("input", updateChannel);
    saturationRange?.addEventListener("input", updateChannel);
    lightnessRange?.addEventListener("input", updateChannel);

    hexInput?.addEventListener("change", () => {
      const value = hexInput.value.trim();
      if (/^#[0-9a-f]{6}$/i.test(value)) this.hsl = hexToHsl(value);
      this.render();
    });

    applyButton?.addEventListener("click", () => {
      if (!this.target) return this.close();
      const target = this.target;
      const color = this.color;
      this.setValue(target, color);
      target.dispatchEvent(new Event("input", { bubbles: true }));
      this.close();
    });
    closeButton?.addEventListener("click", () => this.close());
    cancelButton?.addEventListener("click", () => this.close());
    if (dialog) bindBackdropDismiss(dialog, () => this.close());
  }

  /** 갱신 중에 입력칸 값을 다시 쓸 때 쓴다. 사용자가 그 칸에 입력 중(포커스)이면 건드리지 않는다. */
  private setEditableValue(input: HTMLInputElement | null, value: string) {
    if (!input) return;
    const active = this.options.activeElement ? this.options.activeElement() : null;
    if (active === input || input.value === value) return;
    input.value = value;
  }
}

function setText(element: HTMLElement | null, value: string) {
  if (element) element.textContent = value;
}
