export type TextTarget = { textContent: string | null } | null | undefined;

/**
 * 기획안 이름처럼 글만 바뀐 때 목록 줄과 상세 머리를 다시 그리지 않고 글만 고친다.
 * 눌린 버튼이 사라지면 그 누름이 동작하지 않으므로, 여기서는 textContent 말고는 건드리지 않는다.
 */
export function patchPlanText(
  targets: { rowName: TextTarget; rowMark: TextTarget; headName: TextTarget; headMark: TextTarget },
  text: { name: string; rowMark: string; headMark: string },
) {
  const set = (target: TextTarget, value: string) => {
    if (target && target.textContent !== value) target.textContent = value;
  };
  set(targets.rowName, text.name);
  set(targets.rowMark, text.rowMark);
  set(targets.headName, text.name);
  set(targets.headMark, text.headMark);
}
