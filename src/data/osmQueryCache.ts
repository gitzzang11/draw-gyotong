/**
 * OSM Overpass 응답 캐시.
 *
 * sessionStorage는 브라우저·설정에 따라 접근 자체가 막히거나(SecurityError) 가득 차서 쓰기가 실패한다
 * (QuotaExceededError). 예전에는 캐시 읽기·쓰기가 try 밖에 있어서 그런 환경에서는 Overpass 조회 전체가
 * 실패했다. 지금은 개수·바이트 상한이 있는 메모리 LRU가 1차 캐시이고, sessionStorage는 있으면 쓰는
 * 2차 캐시다. 저장소에는 이 캐시의 `osm:` 키만 setItem하고, removeItem·clear로 다른 키나 세이브를
 * 건드리지 않는다.
 */
export type OsmQueryCacheStorage = Pick<Storage, "getItem" | "setItem">;

export type OsmQueryCacheOptions = {
  /** 생략하면 접근 가능한 sessionStorage를 쓴다. null이면 저장소 없이 메모리만 쓴다. */
  storage?: OsmQueryCacheStorage | null;
  /** 저장소 키 앞에 붙는 접두사. 예전 버전이 저장한 키(`osm:...`)를 그대로 읽는다. */
  keyPrefix?: string;
  maxEntries?: number;
  maxBytes?: number;
  /** 이보다 큰 응답은 캐시하지 않는다(메모리 한 칸이 상한을 넘지 않게). */
  maxEntryBytes?: number;
};

const defaultKeyPrefix = "osm:";
const defaultMaxEntries = 16;
const defaultMaxBytes = 8 * 1024 * 1024;
const defaultMaxEntryBytes = 4 * 1024 * 1024;

type CacheEntry = {
  value: string;
  bytes: number;
};

export class OsmQueryCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly storage: OsmQueryCacheStorage | null;
  private readonly keyPrefix: string;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly entryLimitBytes: number;
  private totalBytes = 0;
  /** 저장소 쓰기가 한 번 실패하면 그 세션 동안은 다시 시도하지 않는다(매 조회마다 예외를 만들지 않게). */
  private storageWritesBlocked = false;

  constructor(options: OsmQueryCacheOptions = {}) {
    this.storage = options.storage === undefined ? resolveSessionStorage() : options.storage;
    this.keyPrefix = options.keyPrefix ?? defaultKeyPrefix;
    this.maxEntries = Math.max(1, options.maxEntries ?? defaultMaxEntries);
    this.maxBytes = Math.max(1, options.maxBytes ?? defaultMaxBytes);
    this.entryLimitBytes = Math.min(Math.max(1, options.maxEntryBytes ?? defaultMaxEntryBytes), this.maxBytes);
  }

  /** 캐시한 JSON 문자열. 없으면 null(빈 값도 없는 것으로 본다). */
  read(queryKey: string): string | null {
    const remembered = this.entries.get(queryKey);
    if (remembered) {
      // LRU: 읽은 항목을 가장 최근 자리로 옮긴다.
      this.entries.delete(queryKey);
      this.entries.set(queryKey, remembered);
      return remembered.value;
    }
    const stored = this.readStorage(queryKey);
    if (stored === null) return null;
    this.remember(queryKey, stored);
    return stored;
  }

  /** 응답 JSON 문자열을 기억한다. 저장소 쓰기는 실패해도 조용히 넘어간다. */
  write(queryKey: string, value: string): void {
    if (!value) return;
    if (!this.remember(queryKey, value)) return;
    if (!this.storage || this.storageWritesBlocked) return;
    try {
      this.storage.setItem(this.keyPrefix + queryKey, value);
    } catch {
      // 가득 찼거나(QuotaExceededError) 쓰기가 막힌 저장소: 이번 세션은 메모리 캐시만 쓴다.
      this.storageWritesBlocked = true;
    }
  }

  get size() {
    return this.entries.size;
  }

  get byteSize() {
    return this.totalBytes;
  }

  private remember(queryKey: string, value: string) {
    const bytes = utf8ByteLength(value, this.entryLimitBytes);
    if (bytes > this.entryLimitBytes) {
      this.forget(queryKey);
      return false;
    }
    this.forget(queryKey);
    this.entries.set(queryKey, { value, bytes });
    this.totalBytes += bytes;
    while (this.entries.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.forget(oldest.value);
    }
    return true;
  }

  private forget(queryKey: string) {
    const entry = this.entries.get(queryKey);
    if (!entry) return;
    this.entries.delete(queryKey);
    this.totalBytes -= entry.bytes;
  }

  private readStorage(queryKey: string): string | null {
    if (!this.storage) return null;
    try {
      const stored = this.storage.getItem(this.keyPrefix + queryKey);
      return stored ? stored : null;
    } catch {
      // 읽기가 막힌 저장소: 캐시 없이 새로 받는다.
      return null;
    }
  }
}

function resolveSessionStorage(): OsmQueryCacheStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    // 저장소 접근 자체가 막힌 브라우저(서드파티 차단·보안 설정)에서는 접근만으로 예외가 난다.
    return null;
  }
}

/**
 * 문자열의 UTF-8 바이트 수. TextEncoder와 같은 규칙(짝이 없는 서로게이트는 U+FFFD 3바이트)을 쓰되
 * 인코딩 배열을 만들지 않고 세다가 limit을 넘으면 바로 멈춘다. 큰 응답을 거부할 때 인코딩 결과를
 * 통째로 할당하지 않기 위해서다. limit을 넘은 경우의 반환값은 limit + 1(정확한 총 길이가 아니다).
 */
function utf8ByteLength(value: string, limit: number) {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (isHighSurrogate(code) && index + 1 < value.length && isLowSurrogate(value.charCodeAt(index + 1))) {
      // 서로게이트 쌍 = BMP 밖 문자 1개(4바이트)
      bytes += 4;
      index += 1;
    } else bytes += 3;
    if (bytes > limit) return limit + 1;
  }
  return bytes;
}

function isHighSurrogate(code: number) {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number) {
  return code >= 0xdc00 && code <= 0xdfff;
}
