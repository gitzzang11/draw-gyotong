import { describe, expect, it, vi } from "vitest";
import { MapSelectionApplicationController } from "../src/map/mapSelectionApplicationController";

describe("MapSelectionApplicationController", () => {
  it("clears selection when the map hit has no selected target", () => {
    const callbacks = {
      clearSelection: vi.fn(),
      openAlternatives: vi.fn(),
      activateSelection: vi.fn(),
    };
    const controller = new MapSelectionApplicationController(callbacks);

    controller.apply({ selected: null, alternatives: [] });

    expect(callbacks.clearSelection).toHaveBeenCalledOnce();
    expect(callbacks.openAlternatives).not.toHaveBeenCalled();
    expect(callbacks.activateSelection).not.toHaveBeenCalled();
  });

  it("keeps the selection while suspended, so a missed tap during map stop editing does not close the editor", () => {
    let suspended = true;
    const callbacks = {
      clearSelection: vi.fn(),
      openAlternatives: vi.fn(),
      activateSelection: vi.fn(),
      isSuspended: () => suspended,
    };
    const controller = new MapSelectionApplicationController(callbacks);

    expect(controller.apply({ selected: null, alternatives: [] })).toBe(false);
    expect(controller.apply({ selected: { id: "train-1" }, alternatives: [] })).toBe(false);
    expect(callbacks.clearSelection).not.toHaveBeenCalled();
    expect(callbacks.activateSelection).not.toHaveBeenCalled();

    suspended = false;
    expect(controller.apply({ selected: null, alternatives: [] })).toBe(true);
    expect(callbacks.clearSelection).toHaveBeenCalledOnce();
  });

  it("opens alternatives before activating an ambiguous target", () => {
    const callbacks = {
      clearSelection: vi.fn(),
      openAlternatives: vi.fn(),
      activateSelection: vi.fn(),
    };
    const controller = new MapSelectionApplicationController(callbacks);
    const selected = { id: "station-1" };
    const alternative = { id: "route-1" };

    controller.apply({ selected, alternatives: [alternative] });

    expect(callbacks.openAlternatives).toHaveBeenCalledWith([selected, alternative]);
    expect(callbacks.activateSelection).not.toHaveBeenCalled();
  });
});
