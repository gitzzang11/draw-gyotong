import { describe, expect, it, vi } from "vitest";
import { SingleFlight } from "../src/ui/singleFlight.ts";

class Deferred<T> {
  readonly promise: Promise<T>;
  private resolveValue!: (value: T) => void;
  private rejectValue!: (error: unknown) => void;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolveValue = resolve;
      this.rejectValue = reject;
    });
  }

  resolve(value: T) {
    this.resolveValue(value);
  }

  reject(error: unknown) {
    this.rejectValue(error);
  }
}

describe("SingleFlight", () => {
  it("runs one task for requests that arrive while it is pending", async () => {
    const deferred = new Deferred<string>();
    const task = vi.fn(() => deferred.promise);
    const flight = new SingleFlight<string>();

    const first = flight.run(task);
    const second = flight.run(task);

    expect(task).toHaveBeenCalledTimes(1);
    expect(flight.running).toBe(true);

    deferred.resolve("opened");
    await expect(first).resolves.toBe("opened");
    await expect(second).resolves.toBe("opened");
    expect(flight.running).toBe(false);
  });

  it("runs again after the task finishes", async () => {
    const flight = new SingleFlight<number>();
    let calls = 0;

    await flight.run(async () => ++calls);
    await flight.run(async () => ++calls);

    expect(calls).toBe(2);
  });

  it("rejects every waiter and allows a retry after a failure", async () => {
    const flight = new SingleFlight<string>();
    const failing = vi.fn(async () => { throw new Error("chunk load failed"); });

    const first = flight.run(failing);
    const second = flight.run(failing);

    await expect(first).rejects.toThrow("chunk load failed");
    await expect(second).rejects.toThrow("chunk load failed");
    expect(failing).toHaveBeenCalledTimes(1);
    expect(flight.running).toBe(false);
    await expect(flight.run(async () => "ok")).resolves.toBe("ok");
  });

  it("opens the diagram once when two clicks land during the lazy load", async () => {
    // main.ts openDiagramScreen과 같은 모양: 불러오기를 기다린 뒤 아직 닫혀 있을 때만 연다.
    const load = new Deferred<{ isOpen: boolean; open: () => void }>();
    const dialog = { isOpen: false, open: vi.fn(() => { dialog.isOpen = true; }) };
    const request = new SingleFlight<void>();
    const openDiagramScreen = () => request.run(async () => {
      if (!dialogScreenExists) return;
      const loaded = await load.promise;
      if (!loaded.isOpen) loaded.open();
    });
    const dialogScreenExists = true;

    const first = openDiagramScreen();
    const second = openDiagramScreen();
    expect(dialog.open).not.toHaveBeenCalled();

    load.resolve(dialog);
    await Promise.all([first, second]);

    expect(dialog.open).toHaveBeenCalledTimes(1);
    // 이미 열려 있으면 다시 눌러도 다시 열지 않는다.
    await openDiagramScreen();
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });
});
