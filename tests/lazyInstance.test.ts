import { describe, expect, it, vi } from "vitest";
import { LazyInstance } from "../src/ui/lazyInstance.ts";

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

describe("LazyInstance", () => {
  it("creates the instance once even when ensured several times at the same moment", async () => {
    const deferred = new Deferred<{ id: string }>();
    const create = vi.fn(() => deferred.promise);
    const loader = new LazyInstance(create, vi.fn());

    const first = loader.ensure();
    const second = loader.ensure();
    expect(create).toHaveBeenCalledTimes(1);
    expect(loader.current).toBeNull();

    const created = { id: "diagram" };
    deferred.resolve(created);

    await expect(first).resolves.toBe(created);
    await expect(second).resolves.toBe(created);
    expect(loader.current).toBe(created);
    expect(loader.loaded).toBe(true);

    // 만든 뒤에는 다시 불러도 새로 만들지 않는다.
    await expect(loader.ensure()).resolves.toBe(created);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("reports a load failure once, keeps no instance, and retries on the next ensure", async () => {
    const failure = new Error("chunk load failed");
    const create = vi.fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce({ id: "diagram" });
    const onError = vi.fn();
    const loader = new LazyInstance(create, onError);

    await expect(loader.ensure()).resolves.toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(loader.current).toBeNull();
    expect(loader.loaded).toBe(false);

    // 실패 뒤에도 다시 시도할 수 있다(화면을 열 때마다 한 번씩).
    await expect(loader.ensure()).resolves.toEqual({ id: "diagram" });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(loader.loaded).toBe(true);
  });
});
