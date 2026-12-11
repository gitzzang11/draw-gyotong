import { describe, expect, it } from "vitest";
import { PanelManager } from "../src/ui/panelManager";

function panel(hidden = true) {
  return { hidden } as unknown as HTMLElement;
}

describe("PanelManager onClose", () => {
  it("runs when another panel opens over the panel, so its draft state can be dropped", () => {
    const manager = new PanelManager();
    let closed = 0;
    manager.register({ id: "line", element: panel(), onClose: () => { closed += 1; } });
    manager.register({ id: "train", element: panel() });

    manager.open("line", "r1");
    expect(closed).toBe(0);

    manager.open("train", "svc-1");
    expect(closed).toBe(1);
  });

  it("runs when the panel is closed or switches to another entity, but not for a panel that was never open", () => {
    const manager = new PanelManager();
    let closed = 0;
    manager.register({ id: "line", element: panel(), onClose: () => { closed += 1; } });

    manager.close("line");
    expect(closed).toBe(0);

    manager.open("line", "r1");
    manager.open("line", "r1");
    expect(closed).toBe(0);
    manager.open("line", "r2");
    expect(closed).toBe(1);
    manager.close("line");
    expect(closed).toBe(2);
  });
});
