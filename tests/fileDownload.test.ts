import { describe, expect, it } from "vitest";
import { fileSaveDestination, fileShareDestination, isShareCancellation } from "../src/ui/fileDownload.ts";

describe("file save destinations", () => {
  it("uses a user-reachable Documents folder on the native app", () => {
    expect(fileSaveDestination("android", "노선도.png")).toEqual({
      mode: "filesystem",
      path: "DrawGyotong/노선도.png",
      location: "Documents/DrawGyotong/노선도.png",
    });
  });

  it("keeps the download anchor on the web", () => {
    expect(fileSaveDestination("web", "노선도.png")).toEqual({
      mode: "download",
      path: "노선도.png",
      location: "다운로드 폴더",
    });
  });

  it("writes shares to the native cache before opening the share sheet", () => {
    expect(fileShareDestination("android", "노선도.png")).toEqual({
      mode: "cache",
      path: "DrawGyotong/노선도.png",
    });
  });

  it("treats Android's Share canceled rejection as a no-op", () => {
    expect(isShareCancellation(new Error("Share canceled"))).toBe(true);
    expect(isShareCancellation({ name: "AbortError" })).toBe(true);
    expect(isShareCancellation(new Error("activity not found"))).toBe(false);
  });
});
