import { describe, expect, it, vi } from "vitest";
import { StateRecoveryCoordinator } from "../src/runtime/stateRecoveryCoordinator.ts";

describe("state recovery restores before anything else runs", () => {
  it("validates and redraws only after the snapshot is in place", () => {
    const calls: string[] = [];
    let current = "after-edit";
    const coordinator = new StateRecoveryCoordinator<string>({
      capture: () => current,
      restore: (snapshot) => { current = snapshot; calls.push(`restore:${current}`); },
      requestUpdates: () => { calls.push(`render:${current}`); },
      fullReconcile: () => { calls.push(`render:${current}`); },
      rebuildRouter: () => undefined,
      validate: () => { calls.push(`validate:${current}`); },
    });

    coordinator.recover("before-edit", { scope: "partial", domains: ["network"], rebuildRouter: false });

    expect(calls).toEqual(["restore:before-edit", "validate:before-edit", "render:before-edit"]);
  });

  it("refuses a restore that finishes later, so nothing validates or redraws the old state", async () => {
    const downstream = vi.fn();
    const coordinator = new StateRecoveryCoordinator<string>({
      capture: () => "current",
      restore: async () => { await Promise.resolve(); },
      requestUpdates: downstream,
      fullReconcile: downstream,
      rebuildRouter: downstream,
      validate: downstream,
    });

    expect(() => coordinator.recover("before-edit", { scope: "full", domains: [], rebuildRouter: true })).toThrow("동기로");
    expect(downstream).not.toHaveBeenCalled();
  });
});
