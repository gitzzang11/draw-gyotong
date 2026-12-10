import { describe, expect, it } from "vitest";
import { PlanDialogState } from "../src/ui/planDialogState";
import { syncHistoryButtons } from "../src/ui/historyButtons";

describe("move to a new big plan", () => {
  it("keeps the popover and the name form open after choosing ＋ 새 큰 기획", () => {
    const state = new PlanDialogState();
    state.setPopover("move");
    // 누름은 팝오버 안에서 시작했고, 처리기가 그 줄을 이름 칸으로 바꿔도 시작 위치는 그대로다.
    state.noteClickOrigin(true);
    state.beginMoveToNewGroup("p1");
    expect(state.closesOnOutsideClick()).toBe(false);
    expect(state.popover).toBe("move");
    expect(state.movePendingPlanId).toBe("p1");
    expect(state.groupEditor).toEqual({ mode: "create" });
  });

  it("closes on a click that began outside, even if its handler redrew the pressed button", () => {
    const state = new PlanDialogState();
    state.setPopover("more");
    state.noteClickOrigin(false);
    expect(state.closesOnOutsideClick()).toBe(true);
  });

  it("does not close when the click began on the popover or its opener", () => {
    const state = new PlanDialogState();
    state.setPopover("more");
    state.noteClickOrigin(true);
    expect(state.closesOnOutsideClick()).toBe(false);
  });

  it("has nothing to close without an open popover", () => {
    const state = new PlanDialogState();
    state.noteClickOrigin(false);
    expect(state.closesOnOutsideClick()).toBe(false);
  });
  it("drops the pending move and its name form whenever the move popover closes", () => {
    const state = new PlanDialogState();
    state.setPopover("move");
    state.beginMoveToNewGroup("p1");
    state.setPopover(null);
    expect(state.movePendingPlanId).toBeNull();
    expect(state.groupEditor).toBeNull();
  });
});

describe("big plan name editor", () => {
  it("replaces an open rename with the create form so one submit cannot do the other", () => {
    const state = new PlanDialogState();
    state.beginGroupEditor({ mode: "rename", groupId: "g1" });
    expect(state.renamingGroup("g1")).toBe(true);
    state.beginGroupEditor({ mode: "create" });
    expect(state.renamingGroup("g1")).toBe(false);
    expect(state.createFormInTree()).toBe(true);
  });

  it("shows the create form in the move popover, not the list, for a pending move", () => {
    const state = new PlanDialogState();
    state.beginMoveToNewGroup("p1");
    expect(state.createFormInTree()).toBe(false);
  });
});

describe("dialog state reset", () => {
  it("forgets the selection, editors and popover of the previous world", () => {
    const state = new PlanDialogState();
    state.selectedGroupId = "g1";
    state.view = "detail";
    state.beginMoveToNewGroup("p1");
    state.reset();
    expect(state).toMatchObject({ selectedGroupId: null, view: "list", popover: null, groupEditor: null, movePendingPlanId: null });
  });
});

describe("undo and redo buttons", () => {
  it("enable right after history is recorded and disable when a stack empties", () => {
    const undo = { disabled: true };
    const redo = { disabled: false };
    syncHistoryButtons({ undo, redo }, { undo: 1, redo: 0 });
    expect(undo.disabled).toBe(false);
    expect(redo.disabled).toBe(true);
    syncHistoryButtons({ undo, redo }, { undo: 0, redo: 1 });
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(false);
  });
});
