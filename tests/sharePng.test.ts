import { describe, expect, it } from "vitest";
import { embedShareInPng, isPng, readShareFromPng } from "../src/sharePng.ts";

// 1×1 PNG(공유 데이터 없음)
const plainPng = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (char) => char.charCodeAt(0));

describe("share data inside the route-map PNG", () => {
  it("round-trips the share JSON and keeps the image a valid PNG ending in IEND", async () => {
    const json = JSON.stringify({ kind: "draw-gyotong-share", title: "광주 철도망", stations: Array.from({ length: 200 }, (_, index) => ({ id: `s${index}` })) });
    const png = await embedShareInPng(plainPng, json);

    expect(isPng(png)).toBe(true);
    expect(new TextDecoder("latin1").decode(png.subarray(png.length - 8, png.length - 4))).toBe("IEND");
    expect(await readShareFromPng(png)).toBe(json);
  });

  it("replaces earlier share data instead of stacking it, and reads nothing from a plain image", async () => {
    const once = await embedShareInPng(plainPng, "{\"v\":1}");
    const twice = await embedShareInPng(once, "{\"v\":2}");

    expect(await readShareFromPng(twice)).toBe("{\"v\":2}");
    expect(twice.length - once.length).toBeLessThan(8);
    expect(await readShareFromPng(plainPng)).toBeNull();
    expect(await readShareFromPng(new TextEncoder().encode("{}"))).toBeNull();
  });
});
