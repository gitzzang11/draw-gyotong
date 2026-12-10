import { describe, expect, it } from "vitest";
import { patchPlanText } from "../src/ui/planTextPatch";

function recorder(initial: string) {
  const writes: string[] = [];
  const target = new Proxy({ textContent: initial } as Record<string, unknown>, {
    set(object, key, value) {
      writes.push(String(key));
      object[key as string] = value;
      return true;
    },
  }) as unknown as { textContent: string | null };
  return { target, writes };
}

describe("committing a plan name from the menu", () => {
  it("only rewrites text, so the row or header button that was tapped is never replaced", () => {
    const rowName = recorder("옛 이름");
    const headName = recorder("옛 이름");
    const rowMark = recorder("옛");
    patchPlanText(
      { rowName: rowName.target, rowMark: rowMark.target, headName: headName.target, headMark: null },
      { name: "신촌선", rowMark: "신촌", headMark: "신촌" },
    );
    expect(rowName.target.textContent).toBe("신촌선");
    expect(headName.target.textContent).toBe("신촌선");
    expect(rowMark.target.textContent).toBe("신촌");
    for (const { writes } of [rowName, headName, rowMark]) expect(writes).toEqual(["textContent"]);
  });

  it("leaves unchanged text alone", () => {
    const rowName = recorder("같은 이름");
    patchPlanText({ rowName: rowName.target, rowMark: null, headName: null, headMark: null }, { name: "같은 이름", rowMark: "", headMark: "" });
    expect(rowName.writes).toEqual([]);
  });
});
