export type PlanGroupEditor = { mode: "create" } | { mode: "rename"; groupId: string };
export type PlanPopover = "more" | "move";

/** 기획 목록 창의 화면 상태(선택한 큰 기획, 목록/상세, 열린 팝오버, 큰 기획 이름 편집). */
export class PlanDialogState {
  selectedGroupId: string | null = null;
  view: "list" | "detail" = "list";
  popover: PlanPopover | null = null;
  groupEditor: PlanGroupEditor | null = null;
  movePendingPlanId: string | null = null;

  /** 새 게임·불러오기·도시 전환 때 이전 세계의 화면 상태를 버린다. */
  reset() {
    this.selectedGroupId = null;
    this.view = "list";
    this.popover = null;
    this.groupEditor = null;
    this.movePendingPlanId = null;
  }

  /** 옮기기 팝오버가 아닌 상태로 바뀌면 "새 큰 기획으로 옮기기" 대기와 그 이름 칸을 함께 접는다. */
  setPopover(kind: PlanPopover | null) {
    if (kind !== "move" && this.movePendingPlanId) {
      this.movePendingPlanId = null;
      if (this.groupEditor?.mode === "create") this.groupEditor = null;
    }
    this.popover = kind;
  }

  beginMoveToNewGroup(planId: string) {
    this.movePendingPlanId = planId;
    this.groupEditor = { mode: "create" };
    this.popover = "move";
  }

  /** 큰 기획 이름 편집기는 한 번에 하나다. 새로 열면 이전 편집(이름 바꾸기·만들기)을 대신한다. */
  beginGroupEditor(editor: PlanGroupEditor) {
    this.setPopover(null);
    this.movePendingPlanId = null;
    this.groupEditor = editor;
  }

  closeGroupEditor() {
    this.groupEditor = null;
    this.movePendingPlanId = null;
  }

  createFormInTree() {
    return this.groupEditor?.mode === "create" && !this.movePendingPlanId;
  }

  renamingGroup(groupId: string) {
    return this.groupEditor?.mode === "rename" && this.groupEditor.groupId === groupId;
  }

  private clickBeganInPopover = false;

  /** 클릭 캡처 단계에서 호출: 누른 곳이 열린 팝오버(또는 그 여는 버튼) 안이었는지 기록한다. */
  noteClickOrigin(insidePopover: boolean) {
    this.clickBeganInPopover = insidePopover;
  }

  /** 팝오버 안에서 시작한 클릭만 닫지 않는다. 처리기가 줄을 다시 그려도 시작 위치는 바뀌지 않는다. */
  closesOnOutsideClick() {
    return this.popover !== null && !this.clickBeganInPopover;
  }
}