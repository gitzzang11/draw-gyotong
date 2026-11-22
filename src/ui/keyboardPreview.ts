/**
 * 가상키보드 입력 미리보기.
 *
 * 모바일 가로 화면에서는 가상키보드가 화면 아래쪽 절반 이상을 덮어, 입력 중인 칸이 가려지는 경우가 있다.
 * 글자 입력칸에 포커스가 있고 키보드가 열려 있되 입력칸이 가려지거나 화면 위로 벗어났을 때만,
 * 입력 중인 내용을 키보드에 가리지 않는 영역의 가운데에 크게 보여 준다. 입력칸이 키보드 위로 올라와
 * 보이면(패널이 --keyboard-inset만큼 들리는 경우) 미리보기를 숨겨 실제 입력칸과 겹치지 않게 한다.
 * 미리보기의 커서는 실제 입력칸의 선택 위치를 보여 주고, 미리보기를 누르거나 끌면 그 자리로 커서를 옮긴다.
 *
 * 키보드 감지:
 * - 안드로이드 앱: MainActivity가 보내는 "native-keyboard" 이벤트(표시 여부·높이 CSS px)
 * - 브라우저: navigator.virtualKeyboard(키보드가 화면을 덮는 interactive-widget=overlays-content 설정), 없으면 visualViewport 높이 변화
 * 키보드가 올라와도 화면을 줄이거나 밀어 올리지 않는다(index.html interactive-widget, capacitor SystemBars insetsHandling: disable).
 * 실제 입력은 원래 입력칸에서 일어나고, 미리보기는 보여 주기만 한다(aria-hidden).
 */

type KeyboardState = { visible: boolean; height: number };
type PreviewField = HTMLInputElement | HTMLTextAreaElement;

const textInputTypes = new Set(["", "text", "search", "number", "tel", "url", "email"]);

export function isTextEntry(element: Element | null): element is PreviewField {
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  if (!(element instanceof HTMLInputElement) || element.readOnly || element.disabled) return false;
  return textInputTypes.has(element.getAttribute("type") ?? "");
}

/** 입력칸의 이름: 감싼 label의 필드 이름, aria-label, placeholder 순 */
export function fieldLabel(field: PreviewField): string {
  const label = field.closest("label") ?? (field.id ? document.querySelector(`label[for="${CSS.escape(field.id)}"]`) : null);
  const named = label?.querySelector(".dg-field__label, strong")?.textContent ?? label?.textContent;
  return (named ?? field.getAttribute("aria-label") ?? field.placeholder ?? "입력").trim().replace(/\s+/g, " ");
}

/** 값과 선택 범위를 미리보기 글자 조각으로 나눈다. 커서는 선택 끝에 놓는다. */
export function previewTextParts(value: string, selectionStart: number, selectionEnd: number) {
  const first = Math.max(0, Math.min(value.length, Math.min(selectionStart, selectionEnd)));
  const last = Math.max(first, Math.min(value.length, Math.max(selectionStart, selectionEnd)));
  return { before: value.slice(0, first), selected: value.slice(first, last), after: value.slice(last) };
}

/** 글자 경계까지의 누적 폭 중 포인터 x에 가장 가까운 커서 위치(글자 인덱스). */
export function nearestCaretIndex(boundaries: readonly number[], x: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < boundaries.length; index += 1) {
    const distance = Math.abs(boundaries[index] - x);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

/** 입력칸이 키보드에 가리거나 화면 위로 벗어났을 때만 미리보기가 필요하다. 보이는 입력칸과 겹치지 않게. */
export function fieldNeedsPreview(field: { top: number; bottom: number }, keyboardTop: number): boolean {
  return field.bottom > keyboardTop || field.top < 0;
}

export function installKeyboardPreview(root: HTMLElement = document.body) {
  const preview = document.createElement("div");
  preview.className = "game-ime-preview";
  preview.hidden = true;
  preview.setAttribute("aria-hidden", "true");
  preview.innerHTML = `<span class="game-ime-preview__label"></span><span class="game-ime-preview__text"><span class="game-ime-preview__before"></span><span class="game-ime-preview__selected"></span><i class="game-ime-preview__caret"></i><span class="game-ime-preview__after"></span></span>`;
  root.appendChild(preview);
  const labelElement = preview.querySelector<HTMLElement>(".game-ime-preview__label")!;
  const textElement = preview.querySelector<HTMLElement>(".game-ime-preview__text")!;
  const beforeElement = preview.querySelector<HTMLElement>(".game-ime-preview__before")!;
  const selectedElement = preview.querySelector<HTMLElement>(".game-ime-preview__selected")!;
  const afterElement = preview.querySelector<HTMLElement>(".game-ime-preview__after")!;

  let nativeKeyboard: KeyboardState | null = null;
  let tallestViewport = window.visualViewport?.height ?? window.innerHeight;
  let composing = false;
  let draggingCaret = false;
  let measureCanvas: HTMLCanvasElement | null = null;

  const keyboard = (): KeyboardState => {
    if (nativeKeyboard) return nativeKeyboard;
    const virtual = (navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRect } }).virtualKeyboard;
    if (virtual && virtual.boundingRect.height > 0) return { visible: true, height: Math.round(virtual.boundingRect.height) };
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    tallestViewport = Math.max(tallestViewport, height);
    const covered = Math.round(tallestViewport - height);
    return { visible: covered > 120, height: covered };
  };

  const activeField = (): PreviewField | null => {
    const active = document.activeElement;
    return isTextEntry(active) ? active : null;
  };

  const render = () => {
    // 포커스 이벤트가 오지 않는 경우(창 비활성 등)도 있어, 그릴 때마다 현재 포커스된 칸을 직접 본다.
    const field = activeField();
    const state = keyboard();
    if (!field || !state.visible || !document.contains(field)) {
      preview.hidden = true;
      draggingCaret = false;
      return;
    }
    // 키보드 위로 올라온 입력칸(패널이 --keyboard-inset만큼 들린 경우)과 미리보기가 겹치지 않게,
    // 입력칸이 실제로 보이면 미리보기를 숨긴다.
    const keyboardTop = (() => {
      if (nativeKeyboard) return window.innerHeight - nativeKeyboard.height;
      const virtual = (navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRect } }).virtualKeyboard;
      if (virtual && virtual.boundingRect.height > 0) return window.innerHeight - virtual.boundingRect.height;
      const viewport = window.visualViewport;
      return viewport ? (viewport.offsetTop ?? 0) + viewport.height : window.innerHeight;
    })();
    if (!fieldNeedsPreview(field.getBoundingClientRect(), keyboardTop)) {
      preview.hidden = true;
      draggingCaret = false;
      return;
    }
    labelElement.textContent = fieldLabel(field);
    const value = field.value;
    const placeholder = !value;
    if (placeholder) {
      beforeElement.textContent = field.placeholder ?? "";
      beforeElement.dataset.placeholder = "true";
      selectedElement.textContent = "";
      afterElement.textContent = "";
    } else {
      const parts = previewTextParts(value, field.selectionStart ?? value.length, field.selectionEnd ?? value.length);
      beforeElement.textContent = parts.before;
      beforeElement.dataset.placeholder = "false";
      selectedElement.textContent = parts.selected;
      afterElement.textContent = parts.after;
    }
    // 키보드에 가리지 않는 영역(위쪽)의 가운데
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const visibleHeight = nativeKeyboard ? window.innerHeight - nativeKeyboard.height : viewport?.height ?? window.innerHeight;
    preview.style.top = `${Math.round(top + Math.max(40, visibleHeight / 2))}px`;
    preview.hidden = false;
    // 커서가 칸 밖으로 밀리지 않게 한다(긴 이름).
    const caretOffset = beforeElement.offsetWidth + selectedElement.offsetWidth;
    textElement.scrollLeft = Math.max(0, caretOffset - textElement.clientWidth + 24);
  };

  const caretBoundaries = (field: PreviewField) => {
    const style = getComputedStyle(textElement);
    const canvas = measureCanvas ?? (measureCanvas = document.createElement("canvas"));
    const context = canvas.getContext("2d");
    const value = field.value;
    if (!context) return [0];
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const boundaries = [0];
    for (let index = 1; index <= value.length; index += 1) boundaries.push(context.measureText(value.slice(0, index)).width);
    return boundaries;
  };

  const moveCaretTo = (field: PreviewField, index: number) => {
    field.setSelectionRange(index, index);
    field.focus({ preventScroll: true });
    render();
  };

  // 미리보기 글자 위를 누르거나 끌면 그 자리로 커서를 옮긴다. 입력칸은 계속 포커스를 유지한다.
  const pointerCaret = (event: PointerEvent) => {
    const field = activeField();
    if (!field || composing) return;
    const rect = textElement.getBoundingClientRect();
    const x = event.clientX - rect.left + textElement.scrollLeft;
    moveCaretTo(field, nearestCaretIndex(caretBoundaries(field), x));
  };

  preview.addEventListener("pointerdown", (event) => {
    const field = activeField();
    if (!field || composing) return;
    event.preventDefault();
    event.stopPropagation();
    draggingCaret = true;
    try { preview.setPointerCapture(event.pointerId); } catch { /* 포인터 캡처를 지원하지 않아도 동작한다. */ }
    pointerCaret(event);
  });
  preview.addEventListener("mousedown", (event) => event.preventDefault());
  preview.addEventListener("pointermove", (event) => {
    if (!draggingCaret) return;
    event.preventDefault();
    pointerCaret(event);
  });
  for (const type of ["pointerup", "pointercancel"] as const) {
    preview.addEventListener(type, () => { draggingCaret = false; });
  }

  document.addEventListener("focusin", () => { composing = false; render(); });
  // 다른 입력칸으로 옮겨 가는 경우를 기다린 뒤 다시 본다.
  document.addEventListener("focusout", () => window.setTimeout(render, 0));
  // change 저장으로 입력칸이 교체되면 focusout이 document까지 오지 않을 수 있다.
  // 저장 뒤에도 포커스를 다시 보고, 한글 조합 중에는 글자가 바뀔 때마다 보인다.
  for (const type of ["input", "change", "compositionupdate", "compositionend", "keyup", "select"] as const) {
    document.addEventListener(type, (event) => {
      if (isTextEntry(event.target as Element)) window.requestAnimationFrame(render);
    });
  }
  // 커서를 옮기거나 선택이 바뀌면 미리보기 커서도 따라간다.
  document.addEventListener("selectionchange", () => {
    if (activeField()) window.requestAnimationFrame(render);
  });
  document.addEventListener("compositionstart", (event) => {
    if (isTextEntry(event.target as Element)) composing = true;
  }, true);
  document.addEventListener("compositionend", (event) => {
    if (isTextEntry(event.target as Element)) composing = false;
  }, true);
  window.addEventListener("native-keyboard", (event) => {
    const detail = (event as CustomEvent<KeyboardState>).detail;
    nativeKeyboard = detail && typeof detail.visible === "boolean" ? { visible: detail.visible, height: Math.max(0, Number(detail.height) || 0) } : null;
    // 패널이 --keyboard-inset만큼 들린 뒤의 입력칸 위치를 재도록 한 프레임 기다린다.
    window.requestAnimationFrame(render);
  });
  const virtualKeyboard = (navigator as Navigator & { virtualKeyboard?: EventTarget & { overlaysContent: boolean } }).virtualKeyboard;
  if (virtualKeyboard) {
    virtualKeyboard.overlaysContent = true;
    virtualKeyboard.addEventListener("geometrychange", () => window.requestAnimationFrame(render));
  }
  window.visualViewport?.addEventListener("resize", () => window.requestAnimationFrame(render));
  window.visualViewport?.addEventListener("scroll", () => window.requestAnimationFrame(render));
  return preview;
}
