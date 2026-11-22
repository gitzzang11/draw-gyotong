import { describe, expect, it } from "vitest";
import { OsmQueryCache } from "../src/data/osmQueryCache.ts";

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const calls = { get: [] as string[], set: [] as string[], removed: [] as string[] };
  return {
    values,
    calls,
    storage: {
      getItem(key: string) {
        calls.get.push(key);
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        calls.set.push(key);
        values.set(key, value);
      },
      removeItem(key: string) {
        calls.removed.push(key);
        values.delete(key);
      },
    },
  };
}

const quotaError = () => Object.assign(new Error("The quota has been exceeded."), { name: "QuotaExceededError" });

describe("OsmQueryCache", () => {
  it("serves every response from memory when session storage writes are rejected", () => {
    const cache = new OsmQueryCache({
      storage: {
        getItem: () => {
          throw new Error("storage blocked");
        },
        setItem: () => {
          throw quotaError();
        },
      },
      keyPrefix: "osm:",
    });

    expect(() => cache.write("bbox", '{"elements":[]}')).not.toThrow();
    expect(cache.read("bbox")).toBe('{"elements":[]}');
    expect(cache.read("bbox")).toBe('{"elements":[]}');
  });

  it("stops writing to a full session store after the first quota failure", () => {
    const rejected: string[] = [];
    const cache = new OsmQueryCache({
      storage: {
        getItem: () => null,
        setItem: (key: string) => {
          rejected.push(key);
          throw quotaError();
        },
      },
    });

    cache.write("first", '{"a":1}');
    cache.write("second", '{"b":2}');

    expect(rejected).toEqual(["osm:first"]);
    expect(cache.read("first")).toBe('{"a":1}');
    expect(cache.read("second")).toBe('{"b":2}');
  });

  it("reuses an existing session entry once and keeps it in memory", () => {
    const { storage, calls } = fakeStorage({ "osm:bbox": '{"elements":[{"id":1}]}' });
    const cache = new OsmQueryCache({ storage });

    expect(cache.read("bbox")).toBe('{"elements":[{"id":1}]}');
    expect(cache.read("bbox")).toBe('{"elements":[{"id":1}]}');
    expect(calls.get).toEqual(["osm:bbox"]);
  });

  it("treats an empty or unreadable session entry as a miss and still caches the fetch", () => {
    const blocked = new OsmQueryCache({
      storage: {
        getItem: () => {
          throw new Error("storage blocked");
        },
        setItem: () => undefined,
      },
    });
    expect(blocked.read("bbox")).toBeNull();

    const { storage } = fakeStorage({ "osm:empty": "" });
    const cache = new OsmQueryCache({ storage });
    expect(cache.read("empty")).toBeNull();

    blocked.write("bbox", '{"elements":[]}');
    expect(blocked.read("bbox")).toBe('{"elements":[]}');
  });

  it("evicts the least recently read entry when the count limit is reached", () => {
    const cache = new OsmQueryCache({ storage: null, maxEntries: 2 });

    cache.write("a", "1");
    cache.write("b", "2");
    expect(cache.read("a")).toBe("1");
    cache.write("c", "3");

    expect(cache.size).toBe(2);
    expect(cache.read("b")).toBeNull();
    expect(cache.read("a")).toBe("1");
    expect(cache.read("c")).toBe("3");
  });

  it("keeps the memory cache within the byte limit", () => {
    const cache = new OsmQueryCache({ storage: null, maxBytes: 100 });

    cache.write("a", "x".repeat(60));
    cache.write("b", "y".repeat(60));

    expect(cache.byteSize).toBeLessThanOrEqual(100);
    expect(cache.read("a")).toBeNull();
    expect(cache.read("b")).toBe("y".repeat(60));
  });

  it("counts UTF-8 bytes rather than characters", () => {
    const cache = new OsmQueryCache({ storage: null });

    cache.write("korean", "한");

    expect(cache.byteSize).toBe(3);
  });

  it("does not cache or persist a response larger than one entry may hold", () => {
    const { storage, calls } = fakeStorage();
    const cache = new OsmQueryCache({ storage, maxEntryBytes: 8 });

    cache.write("huge", "z".repeat(9));

    expect(cache.read("huge")).toBeNull();
    expect(calls.set).toEqual([]);
  });

  it("writes only its own prefixed keys and never removes save or unrelated keys", () => {
    const { storage, values, calls } = fakeStorage({
      "draw-gyotong-save-slots-v1": "save-data",
      unrelated: "keep-me",
    });
    const cache = new OsmQueryCache({ storage, maxEntries: 1 });

    cache.write("first", "1");
    cache.write("second", "2");

    expect(calls.set).toEqual(["osm:first", "osm:second"]);
    expect(calls.removed).toEqual([]);
    expect(values.get("draw-gyotong-save-slots-v1")).toBe("save-data");
    expect(values.get("unrelated")).toBe("keep-me");
  });

  it("runs on memory alone when no session storage is available", () => {
    const cache = new OsmQueryCache({ storage: null });

    expect(cache.read("bbox")).toBeNull();
    cache.write("bbox", '{"elements":[]}');

    expect(cache.read("bbox")).toBe('{"elements":[]}');
    expect(cache.size).toBe(1);
  });

  it("accepts a response exactly at the entry byte limit and rejects one byte more", () => {
    const { storage, calls } = fakeStorage();
    const cache = new OsmQueryCache({ storage, maxEntryBytes: 8 });

    cache.write("kept", "x".repeat(8));
    cache.write("oversized", "y".repeat(9));

    expect(cache.read("kept")).toBe("x".repeat(8));
    expect(cache.byteSize).toBe(8);
    expect(cache.read("oversized")).toBeNull();
    expect(cache.size).toBe(1);
    expect(calls.set).toEqual(["osm:kept"]);
  });

  it("counts multi-byte characters and surrogate pairs at the same boundary", () => {
    const cache = new OsmQueryCache({ storage: null, maxEntryBytes: 8 });

    cache.write("two-euro", "€€");
    cache.write("three-euro", "€€€");
    cache.write("pair", "😀😀");
    cache.write("three-pairs", "😀😀😀");

    expect(cache.read("two-euro")).toBe("€€");
    expect(cache.read("three-euro")).toBeNull();
    expect(cache.read("pair")).toBe("😀😀");
    expect(cache.read("three-pairs")).toBeNull();
    expect(cache.byteSize).toBe(6 + 8);
  });

  it("counts UTF-8 bytes like TextEncoder for surrogate pairs and unpaired surrogates", () => {
    const encoder = new TextEncoder();

    for (const sample of ["😀", "\uD800", "\uDC00", "a\uD800b", "😀\uD800", "\uDC00😀"]) {
      const cache = new OsmQueryCache({ storage: null });
      cache.write("sample", sample);

      expect(cache.byteSize).toBe(encoder.encode(sample).length);
      expect(cache.read("sample")).toBe(sample);
    }
  });

  it("stops rejecting a large response without touching cached entries or storage", () => {
    const { storage, calls } = fakeStorage();
    const cache = new OsmQueryCache({ storage, maxEntryBytes: 16 });
    cache.write("kept", "x".repeat(16));

    cache.write("huge", "😀".repeat(512 * 1024));

    expect(cache.read("huge")).toBeNull();
    expect(cache.read("kept")).toBe("x".repeat(16));
    expect(cache.byteSize).toBe(16);
    expect(calls.set).toEqual(["osm:kept"]);
  });

  it("still returns a stored response that exceeds the entry bound without retaining it", () => {
    const { storage } = fakeStorage({ "osm:big": "y".repeat(20) });
    const cache = new OsmQueryCache({ storage, maxEntryBytes: 8 });

    expect(cache.read("big")).toBe("y".repeat(20));
    expect(cache.size).toBe(0);
    expect(cache.byteSize).toBe(0);
  });
});
