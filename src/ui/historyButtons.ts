/** 실행 취소·다시 실행 버튼을 기록 개수에 맞춘다. 기록을 바꾼 화면은 이 함수로 버튼을 바로 갱신한다. */
export function syncHistoryButtons(
  buttons: { undo?: { disabled: boolean } | null; redo?: { disabled: boolean } | null },
  counts: { undo: number; redo: number },
) {
  if (buttons.undo) buttons.undo.disabled = counts.undo === 0;
  if (buttons.redo) buttons.redo.disabled = counts.redo === 0;
}
