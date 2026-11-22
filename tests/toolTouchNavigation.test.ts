import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import { expect, it } from "vitest";

it("reserves both touches for navigation and accepts the next single station tap", () => {
  const file = ts.createSourceFile("main.ts", readFileSync(new URL("../src/main.ts", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
  const handlers = file.statements.filter(ts.isFunctionDeclaration).filter(node =>
    ["onPointerDown", "onPointerMove", "onPointerUp"].includes(node.name?.text ?? ""));
  const placements: number[] = [];
  const ctx = createContext({
    activeTool: "station", toolTouches: new Set(), navigatingWithTouches: false,
    pendingToolTouch: null, activePointerId: null, operatingServiceMapEditActive: false,
    constructionDraft: null, demolitionReview: null, map: { dragging: { enable() {}, disable() {} } },
    beginToolPointer: (e: PointerEvent) => placements.push(e.pointerId),
  });
  runInContext(ts.transpileModule(handlers.map(node => node.getText(file)).join("\n"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, ctx);
  const touch = (pointerId: number, clientX = 10) => ({ pointerType: "touch", pointerId, clientX, clientY: 20, target: { closest: () => null } });
  ctx.onPointerDown(touch(1));
  ctx.onPointerDown(touch(2, 80));
  ctx.onPointerMove(touch(1, 30));
  ctx.onPointerMove(touch(2, 100));
  ctx.onPointerUp(touch(2, 100));
  ctx.onPointerUp(touch(1, 30));
  expect(placements).toEqual([]);
  ctx.onPointerDown(touch(3));
  ctx.onPointerUp(touch(3));
  expect(placements).toEqual([3]);
});
