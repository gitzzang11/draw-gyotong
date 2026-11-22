import { describe, expect, it, vi } from "vitest";
import {
  buildEventSiteArea,
  EVENT_SITE_GROUPS,
  EVENT_SITE_RETRY_DELAY_MS,
  EVENT_SITE_STORAGE_KEY,
  SiteEventController,
  type EventSiteCache,
  type SiteEventDependencies,
} from "../src/events/siteEventController";
import type { SiteFeatureSource } from "../src/events/siteEvents";

const routes = [{ coordinates: [[37.5, 127.0], [37.6, 127.1]] as Array<[number, number]> }];
const area = buildEventSiteArea("seoul", routes);
if (!area) throw new Error("event site area fixture must be usable");

const site = (name: string, lat = 37.55, lng = 127.05): SiteFeatureSource => ({
  tags: { leisure: "stadium", "name:ko": name },
  center: { lat, lon: lng },
});
const nearSite = [
  { tags: { leisure: "stadium", "name:ko": "잠실야구장" }, center: { lat: 37.55, lon: 127.05 } },
];

const flush = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });
/** 역에 붙은(장소에서 나온) 후보만. 노선 지형 후보(신호 장애 등)는 장소 데이터와 무관하게 늘 붙는다. */
const placeTitles = (controller: SiteEventController) =>
  controller.currentCandidates().filter((candidate) => candidate.stationIds.length > 0).map((candidate) => candidate.title);

type PendingRequest = { query: string; resolve: (value: { elements?: readonly SiteFeatureSource[] }) => void; reject: (error: unknown) => void };

function mount(cache: EventSiteCache | string | null = null) {
  const store = new Map<string, string>();
  if (cache !== null) store.set(EVENT_SITE_STORAGE_KEY, typeof cache === "string" ? cache : JSON.stringify(cache));
  const writes: EventSiteCache[] = [];
  const requests: PendingRequest[] = [];
  const timers: Array<{ handle: number; ms: number; run: () => void; cancelled: boolean }> = [];
  const clock = { value: 1_000_000 };
  let handleSeq = 0;

  const deps: SiteEventDependencies = {
    storage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, value);
        writes.push(JSON.parse(value) as EventSiteCache);
      }),
    },
    fetchOverpass: vi.fn((query: string) => new Promise<{ elements?: readonly SiteFeatureSource[] }>((resolve, reject) => {
      requests.push({ query, resolve, reject });
    })),
    setTimeout: (callback: () => void, ms: number) => {
      const handle = (handleSeq += 1);
      timers.push({ handle, ms, run: callback, cancelled: false });
      return handle;
    },
    clearTimeout: (handle: number) => {
      const timer = timers.find((candidate) => candidate.handle === handle);
      if (timer) timer.cancelled = true;
    },
    now: () => clock.value,
    getArea: () => area,
    getCandidatesContext: () => ({
      stations: [{ id: "station-1", name: "잠실", position: [37.55, 127.05], routeIds: ["route-1"] }],
      routes: [{
        id: "route-1",
        name: "2호선",
        coordinates: [[37.5, 127.0], [37.6, 127.1]],
        riverCrossingPositions: [],
        mountainSegments: 0,
      }],
      recentTitles: [],
    }),
  };
  const controller = new SiteEventController(deps);
  /** 간격 타이머(다음 묶음 받기)를 실행한다. */
  const runSpacingTimer = () => {
    const timer = timers.find((candidate) => candidate.ms === 3_000 && !candidate.cancelled);
    if (!timer) throw new Error("no spacing timer");
    timer.cancelled = true;
    timer.run();
    return true;
  };
  return { controller, deps, store, writes, requests, timers, clock, runSpacingTimer };
}

describe("buildEventSiteArea", () => {
  it("keys the area from ~1km cells and caps each route at 30 query points", () => {
    const longRoute = [{ coordinates: Array.from({ length: 61 }, (_, index) => [37.5 + index / 1000, 127] as [number, number]) }];

    const built = buildEventSiteArea("seoul", longRoute);

    expect(built?.key).toBe(`${"seoul"}:${longRoute[0].coordinates
      .map(([lat, lng]) => `${Math.round(lat * 100)}:${Math.round(lng * 100)}`)
      .filter((cell, index, list) => list.indexOf(cell) === index)
      .sort()
      .join("|")}`);
    expect(built?.polylines[0].split(",")).toHaveLength(60);
    expect(buildEventSiteArea("seoul", [{ coordinates: [[37.5, 127]] }])).toBeNull();
    expect(buildEventSiteArea("seoul", [])).toBeNull();
  });
});

describe("SiteEventController", () => {
  it("restores cached features and finished groups without any request", async () => {
    const cached = {
      key: area.key,
      features: [{ kind: "sports" as const, name: "잠실야구장", position: [37.55, 127.05] as [number, number] }],
      done: EVENT_SITE_GROUPS.map((group) => group.id),
    };
    const harness = mount(cached);

    harness.controller.ensureFeatures();
    await flush();

    expect(harness.requests).toHaveLength(0);
    expect(harness.writes).toHaveLength(0);
    expect(harness.controller.hasFeatures()).toBe(true);
    expect(placeTitles(harness.controller)).toEqual(["잠실야구장 경기 개최"]);
  });

  it("loads the groups in order and persists after each one", async () => {
    const harness = mount();

    harness.controller.ensureFeatures();
    const markers = [`["leisure"`, `["tourism"`, `["shop"`, `way(around:250`, `["place"`, `["aeroway"`];
    for (const [index, marker] of markers.entries()) {
      expect(harness.requests).toHaveLength(index + 1);
      expect(harness.requests[index].query).toContain(marker);
      expect(harness.requests[index].query.startsWith("[out:json][timeout:30];(")).toBe(true);
      expect(harness.requests[index].query.endsWith(");out center tags;")).toBe(true);
      harness.requests[index].resolve({ elements: [site(`장소${index}`)] });
      await flush();
      expect(harness.writes).toHaveLength(index + 1);
      expect(harness.writes[index].done).toEqual(EVENT_SITE_GROUPS.slice(0, index + 1).map((group) => group.id));
      if (index < markers.length - 1) harness.runSpacingTimer();
    }

    expect(harness.requests[0].query).toContain("37.5000,127.0000,37.6000,127.1000");
    expect(harness.controller.currentCandidates()).toHaveLength(EVENT_SITE_GROUPS.length + 1);
    expect(placeTitles(harness.controller)).toHaveLength(EVENT_SITE_GROUPS.length);
    expect(harness.timers.filter((timer) => timer.ms === 120_000)).toHaveLength(EVENT_SITE_GROUPS.length);
  });

  it("keeps the previous features and waits two minutes before retrying a failed group", async () => {
    const cached = {
      key: area.key,
      features: [{ kind: "sports" as const, name: "잠실야구장", position: [37.55, 127.05] as [number, number] }],
      done: ["venues"],
    };
    const harness = mount(cached);

    harness.controller.ensureFeatures();
    expect(harness.requests).toHaveLength(1);
    expect(harness.requests[0].query).toContain(`["tourism"`);
    harness.requests[0].reject(new Error("overpass down"));
    await flush();

    expect(harness.controller.hasFeatures()).toBe(true);
    expect(placeTitles(harness.controller)).toEqual(["잠실야구장 경기 개최"]);

    // 2분이 지나기 전에는 다시 받지 않는다.
    harness.controller.ensureFeatures();
    expect(harness.requests).toHaveLength(1);

    harness.clock.value += EVENT_SITE_RETRY_DELAY_MS + 1;
    harness.controller.ensureFeatures();
    expect(harness.requests).toHaveLength(2);
    expect(harness.requests[1].query).toContain(`["tourism"`);
  });

  it("does not add the same place kind and name twice", async () => {
    const cached = {
      key: area.key,
      features: [{ kind: "sports" as const, name: "잠실야구장", position: [37.55, 127.05] as [number, number] }],
      done: [] as string[],
    };
    const harness = mount(cached);

    harness.controller.ensureFeatures();
    harness.requests[0].resolve({
      elements: [
        nearSite[0],
        { tags: { leisure: "stadium", "name:ko": "고척돔" }, center: { lat: 37.51, lon: 127.0 } },
        { tags: { leisure: "stadium", "name:ko": "고척돔" }, center: { lat: 37.51, lon: 127.0 } },
      ],
    });
    await flush();

    expect(harness.writes[0].features.map((feature) => `${feature.kind}:${feature.name}`)).toEqual([
      "sports:잠실야구장",
      "sports:고척돔",
    ]);
  });

  it("falls back to no candidates when Overpass has no named places", async () => {
    const harness = mount();

    harness.controller.ensureFeatures();
    harness.requests[0].resolve({ elements: [] });
    await flush();

    expect(harness.controller.hasFeatures()).toBe(false);
    expect(harness.controller.currentCandidates()).toEqual([]);
  });

  it("ignores a corrupted cache and fetches fresh places", async () => {
    const harness = mount("{not json");

    harness.controller.ensureFeatures();
    expect(harness.requests).toHaveLength(1);

    harness.requests[0].resolve({ elements: [site("올림픽공원")] });
    await flush();

    expect(harness.controller.hasFeatures()).toBe(true);
    expect(harness.writes).toHaveLength(1);
    expect(harness.writes[0].key).toBe(area.key);
  });
});
