/**
 * 아래쪽 시트의 손잡이를 끌어 시트 높이를 자유롭게 바꾼다(세로 화면 노선도 설정 시트).
 * 높이는 시트 요소의 CSS 변수(--diagram-sheet-height)로 넘긴다. 세로 화면 규칙만 이 값을 읽으므로
 * 가로로 돌리면 원래 옆 열 배치로 돌아간다. 위 화면(노선도)이 사라지지 않게 최소·최대를 둔다.
 * 키보드로는 손잡이에 초점을 두고 ↑·↓로 조절한다.
 */
export type BottomSheetResizeOptions = {
  /** 시트의 가장 낮은 높이(px): 손잡이와 첫 줄(보기 모드)이 보이는 정도 */
  minHeight: number;
  /** 시트 위에 남겨 둘 화면 높이(px) */
  keepAbove: number;
  /** 키보드 한 번에 바뀌는 높이(px) */
  keyStep?: number;
};

export function clampSheetHeight(height: number, containerHeight: number, options: BottomSheetResizeOptions) {
  const max = Math.max(options.minHeight, containerHeight - options.keepAbove);
  return Math.round(Math.min(max, Math.max(options.minHeight, height)));
}

export function attachBottomSheetResize(sheet: HTMLElement, handle: HTMLElement, options: BottomSheetResizeOptions) {
  let drag: { pointerId: number; startY: number; startHeight: number } | null = null;
  const containerHeight = () => sheet.parentElement?.getBoundingClientRect().height ?? window.innerHeight;
  const setHeight = (height: number) => {
    sheet.style.setProperty("--diagram-sheet-height", `${clampSheetHeight(height, containerHeight(), options)}px`);
  };

  handle.addEventListener("pointerdown", (event) => {
    drag = { pointerId: event.pointerId, startY: event.clientY, startHeight: sheet.getBoundingClientRect().height };
    handle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    // 손잡이를 위로 올리면(clientY 감소) 시트가 높아진다.
    setHeight(drag.startHeight - (event.clientY - drag.startY));
    event.preventDefault();
  });
  const finish = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    handle.releasePointerCapture?.(event.pointerId);
  };
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
  handle.addEventListener("keydown", (event) => {
    const step = options.keyStep ?? 40;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    setHeight(sheet.getBoundingClientRect().height + (event.key === "ArrowUp" ? step : -step));
    event.preventDefault();
  });
}
