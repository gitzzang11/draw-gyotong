import type { IndexedDbRepositoryOptions, SaveSlotRecord } from "./storageTypes";

export class IndexedDbRepository<T extends SaveSlotRecord> {
  constructor(private readonly options: IndexedDbRepositoryOptions<T>) {}

  async put(value: T) {
    const migrated = this.options.migrate(value);
    const fallbackSnapshot = this.safeFallbackSnapshot();
    let fallbackError: unknown;
    let indexedDbError: unknown;
    try {
      this.options.fallback.write(migrated);
    } catch (error) {
      fallbackError = error;
    }
    try {
      await this.withStore("readwrite", (store) => requestResult(store.put(migrated)));
    } catch (error) {
      indexedDbError = error;
    }
    if (fallbackError && indexedDbError) {
      this.restoreFallback(fallbackSnapshot);
      throw new AggregateError([fallbackError, indexedDbError], "Both local backup and IndexedDB save failed");
    }
  }

  /**
   * 이 슬롯의 사본(IndexedDB·로컬 백업)을 마이그레이션해 가장 최근 것을 고른다.
   * 사본 하나가 깨졌으면 로그만 남기고 나머지로 연다. 모든 사본이 깨졌으면 그 오류를 올린다(조용히 없는 척하지 않는다).
   */
  async get(slotId: string): Promise<T | null> {
    let indexedRecord: unknown = null;
    try {
      indexedRecord = await this.withStore("readonly", (store) => requestResult(store.get(slotId)));
    } catch {
      // IndexedDB를 열 수 없으면 아래 로컬 백업만 본다.
    }
    const records = [indexedRecord, ...this.options.fallback.readAll().filter((item) => slotIdOf(item) === slotId)];
    const copies: T[] = [];
    const failures: unknown[] = [];
    for (const record of records) {
      if (record == null) continue;
      try {
        copies.push(this.options.migrate(record));
      } catch (error) {
        console.error("[save] 세이브 사본을 읽지 못했습니다.", error);
        failures.push(error);
      }
    }
    if (copies.length === 0) {
      if (failures.length > 0) throw failures[0];
      return null;
    }
    return copies.reduce((newest, copy) => ((copy.meta?.updatedAt ?? 0) >= (newest.meta?.updatedAt ?? 0) ? copy : newest));
  }

  /** 읽을 수 없는 세이브 하나가 다른 세이브를 목록에서 숨기지 않게, 항목마다 따로 마이그레이션한다. */
  async getAll(): Promise<T[]> {
    let indexedRecords: unknown[] = [];
    try {
      indexedRecords = (await this.withStore("readonly", (store) => requestResult(store.getAll()))) as unknown[];
    } catch {
      indexedRecords = [];
    }
    const valuesById = new Map<string, T>();
    for (const record of [...indexedRecords, ...this.options.fallback.readAll()]) {
      const value = this.migrateOrSkip(record);
      if (!value) continue;
      const slotId = value.meta?.slotId;
      if (!slotId) continue;
      const current = valuesById.get(slotId);
      if (!current || (value.meta?.updatedAt ?? 0) >= (current.meta?.updatedAt ?? 0)) valuesById.set(slotId, value);
    }
    return [...valuesById.values()];
  }

  async delete(slotId: string) {
    const fallbackSnapshot = this.safeFallbackSnapshot();
    try {
      this.options.fallback.remove(slotId);
      await this.withStore("readwrite", (store) => requestResult(store.delete(slotId)));
    } catch (error) {
      this.restoreFallback(fallbackSnapshot);
      throw error;
    }
  }

  private async withStore<R>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => Promise<R>): Promise<R> {
    const db = await this.open();
    try {
      const transaction = db.transaction(this.options.storeName, mode);
      const completion = transactionDone(transaction);
      try {
        const operationResult = await operation(transaction.objectStore(this.options.storeName));
        await completion;
        return operationResult;
      } catch (error) {
        try {
          transaction.abort();
        } catch {
          // The transaction may already have completed or aborted.
        }
        await completion.catch(() => undefined);
        throw error;
      }
    } finally {
      db.close();
    }
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const factory = this.options.indexedDb ?? globalThis.indexedDB;
      if (!factory) {
        reject(new Error("IndexedDB is unavailable"));
        return;
      }
      const request = factory.open(this.options.databaseName, this.options.version);
      let settled = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(this.options.storeName)) {
          request.result.createObjectStore(this.options.storeName, { keyPath: this.options.keyPath });
        }
      };
      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        resolve(request.result);
      };
      request.onerror = () => {
        settled = true;
        reject(request.error ?? new Error("IndexedDB open failed"));
      };
      request.onblocked = () => {
        settled = true;
        reject(new Error("IndexedDB upgrade is blocked by another tab"));
      };
    });
  }

  private migrateOrSkip(record: unknown): T | null {
    try {
      return this.options.migrate(record);
    } catch (error) {
      console.error("[save] 읽을 수 없는 세이브를 목록에서 뺐습니다.", error);
      return null;
    }
  }

  private safeFallbackSnapshot() {
    try {
      return this.options.fallback.readAll();
    } catch {
      return null;
    }
  }

  private restoreFallback(snapshot: unknown[] | null) {
    if (!snapshot) return;
    try {
      this.options.fallback.replaceAll(snapshot);
    } catch {
      // Preserve the original storage error; recovery is best-effort.
    }
  }
}

/** 마이그레이션 전 원본에서 슬롯 id만 꺼낸다(사본 고르기·보조 저장소 정리용). */
export function slotIdOf(value: unknown): string | undefined {
  const meta = (value as SaveSlotRecord | null)?.meta;
  return typeof meta?.slotId === "string" ? meta.slotId : undefined;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
  });
}
