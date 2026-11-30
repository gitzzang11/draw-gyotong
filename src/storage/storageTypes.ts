export interface SaveSlotRecord {
  meta?: {
    slotId?: string;
    slotName?: string;
    updatedAt?: number;
    createdAt?: number;
  };
}

export interface SaveFallbackStore<T extends SaveSlotRecord> {
  /** 저장된 원본 값을 그대로 돌려준다. 마이그레이션은 repository가 항목마다 맡는다. */
  readAll: () => unknown[];
  write: (value: T) => void;
  remove: (slotId: string) => void;
  replaceAll: (values: unknown[]) => void;
}

export interface SaveSlotRepository<T extends SaveSlotRecord> {
  put(value: T): Promise<void>;
  get(slotId: string): Promise<T | null>;
  getAll(): Promise<T[]>;
  delete(slotId: string): Promise<void>;
}

export interface IndexedDbRepositoryOptions<T extends SaveSlotRecord> {
  databaseName: string;
  version: number;
  storeName: string;
  keyPath: string;
  migrate: (value: unknown) => T;
  fallback: SaveFallbackStore<T>;
  indexedDb?: IDBFactory;
}

export interface LocalStorageFallbackOptions {
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  key: string;
  maxEntries?: number;
}
