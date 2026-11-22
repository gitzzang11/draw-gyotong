import { describe, expect, it } from "vitest";
import { fieldNeedsPreview, nearestCaretIndex, previewTextParts } from "../src/ui/keyboardPreview";

describe("fieldNeedsPreview", () => {
  it("hides the preview when the field is fully visible above the keyboard", () => {
    expect(fieldNeedsPreview({ top: 400, bottom: 448 }, 532)).toBe(false);
  });

  it("shows the preview when the keyboard covers part of the field", () => {
    expect(fieldNeedsPreview({ top: 500, bottom: 560 }, 532)).toBe(true);
  });

  it("shows the preview when the field scrolled above the screen", () => {
    expect(fieldNeedsPreview({ top: -40, bottom: 8 }, 532)).toBe(true);
  });
});

describe("previewTextParts", () => {
  it("splits the text around the caret", () => {
    expect(previewTextParts("상무자유로", 2, 2)).toEqual({ before: "상무", selected: "", after: "자유로" });
  });

  it("keeps the selected range separate", () => {
    expect(previewTextParts("상무자유로", 2, 4)).toEqual({ before: "상무", selected: "자유", after: "로" });
  });

  it("orders and clamps selections that point outside the text", () => {
    expect(previewTextParts("상무", 2, 1)).toEqual({ before: "상", selected: "무", after: "" });
    expect(previewTextParts("상무", 9, -3)).toEqual({ before: "", selected: "상무", after: "" });
  });

  it("handles an empty value", () => {
    expect(previewTextParts("", 0, 0)).toEqual({ before: "", selected: "", after: "" });
  });
});

describe("nearestCaretIndex", () => {
  it("picks the closest character boundary", () => {
    expect(nearestCaretIndex([0, 10, 30], 4)).toBe(0);
    expect(nearestCaretIndex([0, 10, 30], 6)).toBe(1);
    expect(nearestCaretIndex([0, 10, 30], 29)).toBe(2);
  });

  it("keeps the earlier boundary when two are equally near", () => {
    expect(nearestCaretIndex([0, 10], 5)).toBe(0);
  });

  it("returns the start without any measurement", () => {
    expect(nearestCaretIndex([], 50)).toBe(0);
  });
});
