import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 키보드가 열렸을 때 아래에 붙은 정보창·검토 창이 쓸 수 있는 높이를 hud.css의 실제 식으로 계산한다.
 * CSS는 100dvh·var()·min()/max()로만 적혀 있어, 같은 식을 여기서 풀어 0으로 눌리거나
 * 확정 줄이 화면 밖으로 밀리지 않는지 확인한다.
 */

const hudCss = readFileSync(new URL("../src/design/hud.css", import.meta.url), "utf8");
const tokenCss = readFileSync(new URL("../src/design/tokens.css", import.meta.url), "utf8");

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

function pixelToken(name: string): number {
  const match = tokenCss.match(new RegExp(`${escapeRegExp(name)}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)px`));
  expect(match, `${name} token`).toBeDefined();
  return Number(match![1]);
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
  return {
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

    // 화면 아래 12px 여백 + 키보드 240px 위에 붙는다.
    expect(metrics.bottom).toBe(252);
    // 남은 108px(360 - 12 - 240) 안에서만 커진다: 예전 식은 100dvh에서 정보판·여백을 빼 -18px이 되어 0으로 눌렸다.
    expect(metrics.space).toBe(108);
    expect(metrics.maxHeight).toBe(108);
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

  it("never collapses the landscape inspector below zero on a very large keyboard", () => {
    const metrics = panelMetrics(landscapeInspector, 320, 360);

    expect(metrics.maxHeight).toBeGreaterThanOrEqual(0);
    expect(metrics.maxHeight).toBeLessThanOrEqual(metrics.space);
  });

  it("keeps the portrait inspector and review sheet inside the visible area", () => {
    const inspector = panelMetrics(portraitInspector, 300, 800);
    expect(inspector.bottom).toBe(380);
    expect(inspector.maxHeight).toBe(354);
    expect(inspector.maxHeight).toBeLessThanOrEqual(inspector.space);

    const review = panelMetrics(portraitReview, 300, 800);
    expect(review.bottom).toBe(438);
    expect(review.maxHeight).toBe(288);
    expect(review.maxHeight).toBeLessThanOrEqual(review.space);
    expect(review.maxHeight).toBeGreaterThanOrEqual(88);
  });
});
