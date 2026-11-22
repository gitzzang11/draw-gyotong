import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 키보드가 열렸을 때 아래에 붙은 정보창·검토 창이 쓸 수 있는 높이를 hud.css의 실제 식으로 계산한다.
 * CSS는 100dvh·var()·min()/max()로만 적혀 있어, 같은 식을 여기서 풀어 0으로 눌리거나
 * 확정 줄이 화면 밖으로 밀리지 않는지 확인한다.
 */

const hudCss = readFileSync(new URL("../src/design/hud.css", import.meta.url), "utf8");
const tokenCss = readFileSync(new URL("../src/design/tokens.css", import.meta.url), "utf8");
const componentCss = readFileSync(new URL("../src/design/components.css", import.meta.url), "utf8");
/** 확정 줄 높이: 위아래 여백 8+8 + 버튼 48 + 위쪽 강조선 2 */
const footerHeight = 8 + 8 + 48 + 2;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 선택자에 맞는 규칙 본문 중 mustInclude를 담은 것. */
function ruleBody(selector: string, mustInclude: string): string {
  const pattern = new RegExp(`${escapeRegExp(selector)}\\s*\\{[^}]*\\}`, "g");
  const bodies = [...hudCss.matchAll(pattern)].map((match) => match[0]);
  const body = bodies.find((item) => item.includes(mustInclude));
  expect(body, `${selector} rule with ${mustInclude}`).toBeDefined();
  return body!;
}

function declaration(body: string, name: string): string {
  const match = body.match(new RegExp(`(?:^|[;{\\s])${escapeRegExp(name)}\\s*:\\s*([^;]+);`));
  expect(match, `${name} declaration`).toBeDefined();
  return match![1].trim();
}

/** 키보드로 자리가 아주 좁을 때(.keyboard-tight) 적용되는 규칙. */
function tightRule(selector: string): string {
  const body = hudCss.match(new RegExp(`${escapeRegExp(selector)} \\{[^}]*\\}`))?.[0];
  expect(body, `${selector} rule`).toBeDefined();
  return body!;
}

function tokenExpression(name: string): string {
  const match = tokenCss.match(new RegExp(`${escapeRegExp(name)}\\s*:\\s*([^;]+);`));
  expect(match, `${name} token`).toBeDefined();
  return match![1].trim();
}

function pixelToken(name: string): number {
  return evaluateCss(tokenExpression(name), {}, 0);
}

/** CSS calc/min/max 식을 숫자(px)로 푼다. */
function evaluateCss(expression: string, variables: Record<string, number>, viewportHeight: number): number {
  const substituted = expression
    .replace(/var\(\s*(--[a-z0-9-]+)\s*\)/gi, (_match, name: string) => {
      const value = variables[name];
      if (value === undefined) throw new Error(`unknown CSS variable ${name}`);
      return ` ${value}px `;
    })
    .replace(/(\d+(?:\.\d+)?)dvh/g, (_match, value: string) => ` ${(Number(value) / 100) * viewportHeight}px `)
    .replace(/calc\(/g, "(")
    .replace(/(-?\d+(?:\.\d+)?)px/g, "$1");
  const tokens = substituted.match(/min|max|-?\d+(?:\.\d+)?|[+\-*/()]|,/g) ?? [];
  let index = 0;
  const peek = () => tokens[index];

  const parseSum = (): number => {
    let value = parseProduct();
    while (peek() === "+" || peek() === "-") {
      const operator = tokens[index++];
      const right = parseProduct();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  };
  const parseProduct = (): number => {
    let value = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const operator = tokens[index++];
      const right = parseFactor();
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  };
  const parseFactor = (): number => {
    const token = tokens[index++];
    if (token === "(") {
      const value = parseSum();
      expect(peek(), "closing paren").toBe(")");
      index += 1;
      return value;
    }
    if (token === "min" || token === "max") {
      expect(tokens[index++], "(").toBe("(");
      const values = [parseSum()];
      while (peek() === ",") {
        index += 1;
        values.push(parseSum());
      }
      expect(tokens[index++], ")").toBe(")");
      return token === "min" ? Math.min(...values) : Math.max(...values);
    }
    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error(`unexpected token ${token}`);
    return value;
  };

  const result = parseSum();
  expect(index, "all tokens consumed").toBe(tokens.length);
  return result;
}

/**
 * 레이아웃 값: tokens.css/hud.css의 실제 값.
 * 800×360 가로 화면에서 안전 영역은 0, 위 정보판(--hud-top)은 max(8px) + 48px + 2px = 58px.
 */
function layout(keyboardInset: number): Record<string, number> {
  const variables: Record<string, number> = {
    "--panel-min-height": pixelToken("--panel-min-height"),
    "--keyboard-inset": keyboardInset,
    "--edge-inset-bottom": 12,
    "--hud-gap": 8,
    "--plate-height": 48,
    "--hud-top": 58,
    // 세로: --portrait-rail-clear = edge 12 + rail 60 + gap 8, --hud-bottom-clear = rail-clear + plate 48 + 2 + gap 8
    "--portrait-rail-clear": 80,
    "--hud-bottom-clear": 138,
  };
  // 최소 높이는 토큰 식 그대로: min(--panel-min-height, --keyboard-inset)
  variables["--keyboard-panel-floor"] = evaluateCss(tokenExpression("--keyboard-panel-floor"), variables, 0);
  return variables;
}

function panelMetrics(body: string, keyboardInset: number, viewportHeight: number) {
  const variables = layout(keyboardInset);
  const space = evaluateCss(declaration(body, "--keyboard-panel-space"), variables, viewportHeight);
  const metrics = {
    space,
    bottom: evaluateCss(declaration(body, "bottom"), { ...variables, "--keyboard-panel-space": space }, viewportHeight),
    maxHeight: evaluateCss(declaration(body, "max-height"), { ...variables, "--keyboard-panel-space": space }, viewportHeight),
  };
  return metrics;
}

describe("keyboard-safe panel height (hud.css)", () => {
  const landscapeInspector = ruleBody(".game-inspector", "--keyboard-panel-space");
  const portraitInspector = ruleBody(".game-inspector--tall", "--portrait-rail-clear");
  const portraitReview = ruleBody("body.construction-reviewing .game-review", "--keyboard-panel-space");

  it("keeps the landscape inspector's confirm footer above a 240px keyboard at 800×360", () => {
    const metrics = panelMetrics(landscapeInspector, 240, 360);

    // 화면 아래 여백과 키보드 인셋 중 큰 값에 붙는다: 키보드가 열리면 키보드 위에 바로 붙는다.
    expect(metrics.bottom).toBe(240);
    // 남은 120px(360 - 240) 안에서만 커진다: 예전 식은 100dvh에서 정보판·여백을 빼 -18px이 되어 0으로 눌렸다.
    expect(metrics.space).toBe(120);
    expect(metrics.maxHeight).toBe(120);
    // 머리글(44) + 확정 줄(44)은 남는다.
    expect(metrics.maxHeight).toBeGreaterThanOrEqual(88);
    expect(360 - metrics.bottom - metrics.maxHeight).toBeGreaterThanOrEqual(0);
  });

  it("does not change the landscape inspector when the keyboard is closed", () => {
    const closed = panelMetrics(landscapeInspector, 0, 360);

    expect(closed.bottom).toBe(12);
    expect(closed.maxHeight).toBe(224);
    expect(closed.maxHeight).toBe(360 - 58 - 16 - 48 - 2 - 12);
  });

  it("keeps the confirm footer above a 280px keyboard and leaves the closed cap alone", () => {
    const open = panelMetrics(landscapeInspector, 280, 360);
    // 남은 80px(360 - 280)만 쓸 수 있다: 예전 최소 높이 168px은 확정 줄을 키보드(80) 뒤로 밀었다.
    expect(open.space).toBe(80);
    expect(open.maxHeight).toBe(80);
    expect(open.maxHeight).toBeGreaterThanOrEqual(footerHeight);
    expect(360 - open.bottom - open.maxHeight).toBeGreaterThanOrEqual(0);

    const closed = panelMetrics(landscapeInspector, 0, 280);
    expect(closed.space).toBe(268);
    // 키보드가 없으면 최소 높이가 끼어들지 않는다: 280 - 58 - 16 - 48 - 2 - 12 = 144.
    expect(closed.maxHeight).toBe(144);
  });

  it.each([
    // 키보드 위에 남는 높이: 300 → 60px, 294 → 66px, 293 → 67px(모두 확정 줄 48px 이상).
    { inset: 300, space: 60 },
    { inset: 294, space: 66 },
    { inset: 293, space: 67 },
  ])("fits the confirm button above a $inset px keyboard at 800×360", ({ inset, space }) => {
    const metrics = panelMetrics(landscapeInspector, inset, 360);
    expect(metrics.space).toBe(space);
    expect(metrics.maxHeight).toBe(space);

    // 좁을 때는 머리글을 완전히 빼고 확정 줄 여백·구분선을 없애 버튼(48px)이 남은 높이에 들어간다.
    expect(tightRule(":root.keyboard-tight .game-review > .dg-panel__header")).toContain("display: none");
    const footerRule = tightRule(":root.keyboard-tight .game-review > .game-inspector__content > .dg-panel__actions");
    const padding = evaluateCss(declaration(footerRule, "padding-block"), {}, 0);
    const border = evaluateCss(declaration(footerRule, "border-top-width"), {}, 0);
    const button = pixelToken("--control-height");
    const panelTop = 360 - metrics.bottom - metrics.maxHeight;
    const footerBottom = panelTop + button + padding * 2 + border;
    const keyboardTop = 360 - inset;
    expect(footerBottom).toBeLessThanOrEqual(keyboardTop);
    expect(footerBottom).toBe(48);
  });

  it("never lets the panel space or the cap go negative", () => {
    const metrics = panelMetrics(landscapeInspector, 500, 360);

    expect(metrics.space).toBe(0);
    expect(metrics.maxHeight).toBe(0);
  });

  it("collapses the review header before the confirm footer when the space is tight", () => {
    const rule = hudCss.match(/\.game-review > \.dg-panel__header \{[^}]*\}/)?.[0];
    expect(rule, "review header rule").toBeDefined();
    expect(rule).toContain("min-height: 0");
    expect(rule).toMatch(/flex:\s*0\s+1000\s+auto/);
    expect(rule).toContain("overflow: hidden");
    // 확정 줄은 줄어들지 않아야 머리글만 접힌다.
    expect(componentCss).toMatch(/\.dg-panel__actions \{[^}]*flex: none/);
  });

  it("never collapses the landscape inspector below zero on a very large keyboard", () => {
    const metrics = panelMetrics(landscapeInspector, 320, 360);

    expect(metrics.maxHeight).toBeGreaterThanOrEqual(0);
    expect(metrics.maxHeight).toBeLessThanOrEqual(metrics.space);
  });

  it("keeps the portrait inspector and review sheet inside the visible area", () => {
    const inspector = panelMetrics(portraitInspector, 300, 800);
    expect(inspector.bottom).toBe(300);
    expect(inspector.maxHeight).toBe(368);
    expect(inspector.maxHeight).toBeLessThanOrEqual(inspector.space);

    const review = panelMetrics(portraitReview, 300, 800);
    expect(review.bottom).toBe(300);
    expect(review.maxHeight).toBe(288);
    expect(review.maxHeight).toBeLessThanOrEqual(review.space);
    expect(review.maxHeight).toBeGreaterThanOrEqual(88);
  });
});
