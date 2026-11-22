import { describe, expect, it } from "vitest";
import { nearestCaretIndex, previewTextParts } from "../src/ui/keyboardPreview";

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
