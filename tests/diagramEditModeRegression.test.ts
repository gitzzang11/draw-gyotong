import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../src/ui/gameShellHtml.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/design/hud.css", import.meta.url), "utf8");
const controller = readFileSync(new URL("../src/diagram/schematicDialogController.ts", import.meta.url), "utf8");

describe("diagram edit mode controls", () => {
  it("keeps header edit controls and the panel action row on separate classes", () => {
    expect(html).toContain('class="game-diagram__header-edit-actions"');
    expect(controller).toContain('class="game-diagram__edit-actions"');
    expect(css).toMatch(/\.game-diagram__header-edit-actions\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/\.game-diagram--editing \.game-diagram__header-edit-actions\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/\.game-diagram__edit-actions\s*\{[^}]*display:\s*grid/);
  });
});
