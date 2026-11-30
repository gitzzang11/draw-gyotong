import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IndexedDbRepository, slotIdOf } from "../src/storage/indexedDbRepository.ts";
import { createLocalStorageFallback, SaveSlotService } from "../src/storage/saveSlotService.ts";
import { serializeFiniteState } from "../src/storage/serialization.ts";

type Save = { meta: { slotId: string; slotName: string; updatedAt: number }; value: number };

/** 값이 음수인 세이브는 옛 형식이라 마이그레이션이 실패하는 것으로 본다. */
function migrate(value: unknown): Save {
  const save = value as Save;
  if (save.value < 0) throw new Error(`${save.meta.slotId} 세이브를 읽을 수 없습니다.`);
  return save;
}

function save(slotId: string, updatedAt: number, value = updatedAt): Save {
  return { meta: { slotId, slotName: slotId, updatedAt }, value };
}

function memoryStorage(initial?: { key: string; value: string }) {
  const items = new Map<string, string>();
  if (initial) items.set(initial.key, initial.value);
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

const indexedDbUnavailable = {
  open: () => { throw new Error("IndexedDB is unavailable in this test"); },
} as unknown as IDBFactory;

/** IndexedDB 요청 흐름만 흉내 낸다: 요청은 다음 틱에 끝나고, 끝나면 트랜잭션도 끝난다. */
function indexedDbWith(records: unknown[]): IDBFactory {
  const rows = new Map(records.map((record) => [slotIdOf(record)!, record]));
  const finish = <R>(transaction: { oncomplete?: () => void }, compute: () => R) => {
    const request: { result?: R; onsuccess?: () => void; onerror?: () => void } = {};
    setTimeout(() => {
      request.result = compute();
      request.onsuccess?.();
      transaction.oncomplete?.();
    }, 0);
    return request;
  };
  const database = {
    objectStoreNames: { contains: () => true },
    close: () => undefined,
    transaction: () => {
      const transaction: { oncomplete?: () => void; onabort?: () => void; onerror?: () => void; error: null; abort: () => void; objectStore: () => unknown } = {
        error: null,
        abort: () => undefined,
        objectStore: () => ({
          getAll: () => finish(transaction, () => [...rows.values()]),
          get: (slotId: string) => finish(transaction, () => rows.get(slotId)),
        }),
      };
      return transaction;
    },
  };
  return {
    open: () => {
      const request: { result: unknown; onsuccess?: () => void } = { result: database };
      setTimeout(() => request.onsuccess?.(), 0);
      return request;
    },
  } as unknown as IDBFactory;
}

function serviceWith(options: { indexedDb: IDBFactory; fallback?: unknown[] }) {
  const storage = memoryStorage(options.fallback
    ? { key: "fallback", value: serializeFiniteState(options.fallback) }
    : undefined);
  const fallback = createLocalStorageFallback<Save>({ storage, key: "fallback", maxEntries: 10 });
  const repository = new IndexedDbRepository<Save>({
    databaseName: "draw-gyotong-test",
    version: 1,
    storeName: "slots",
    keyPath: "meta.slotId",
    migrate,
    fallback,
    indexedDb: options.indexedDb,
  });
  return new SaveSlotService(repository);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("one unreadable save never hides the others", () => {
  it("lists every readable backup save when one of them cannot be migrated", async () => {
    const service = serviceWith({ indexedDb: indexedDbUnavailable, fallback: [save("a", 1), save("b", 2, -1), save("c", 3)] });
    const listed = await service.list();
    expect(listed.map((item) => item.meta.slotId).sort()).toEqual(["a", "c"]);
  });

  it("lists every readable IndexedDB save when one of them cannot be migrated", async () => {
    const service = serviceWith({ indexedDb: indexedDbWith([save("a", 1), save("b", 2, -1), save("c", 3)]) });
    const listed = await service.list();
    expect(listed.map((item) => item.meta.slotId).sort()).toEqual(["a", "c"]);
  });
});

describe("a save that cannot be migrated is reported when it is opened", () => {
  it("rejects loading the unreadable save instead of treating it as missing", async () => {
    const service = serviceWith({ indexedDb: indexedDbUnavailable, fallback: [save("a", 1), save("b", 2, -1)] });
    await expect(service.load("b")).rejects.toThrow("b 세이브를 읽을 수 없습니다.");
    expect(await service.load("a")).toEqual(save("a", 1));
  });

  it("rejects loading an IndexedDB save that cannot be migrated and has no readable backup", async () => {
    const service = serviceWith({ indexedDb: indexedDbWith([save("b", 2, -1)]) });
    await expect(service.load("b")).rejects.toThrow("b 세이브를 읽을 수 없습니다.");
  });

  it("opens the readable backup copy when the IndexedDB copy of the same save is unreadable", async () => {
    const backup = save("b", 1, 1);
    const service = serviceWith({ indexedDb: indexedDbWith([save("b", 9, -1)]), fallback: [backup] });
    expect(await service.load("b")).toEqual(backup);
  });
});
