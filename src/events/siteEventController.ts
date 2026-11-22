/**
 * 실제 장소·지형 기반 이벤트에 쓰는 OpenStreetMap 장소 데이터의 수집·보관.
 *
 * 운영 중인 노선을 따라가는 띠 안의 장소를 묶음별로 작은 질의로 하나씩 받아 브라우저 저장소에 보관하고,
 * 노선망이 바뀌면 열쇠가 달라져 다시 받는다. 받은 장소로 이벤트 후보를 만들되, 아무것도 없으면
 * 후보 없이 돌려줘 부르는 쪽이 예전 방식(임의의 역)으로 대신하게 한다.
 * 저장소·Overpass 실행기·타이머·노선 기하·역/노선 목록은 주입받는다(이 모듈은 게임 상태를 모른다).
 */
import type { GeoCoordinate } from "../geometry/constructionGeometry.ts";
import {
  buildSiteEventCandidates,
  readSiteFeatures,
  type SiteEventCandidate,
  type SiteEventRoute,
  type SiteEventStation,
  type SiteFeature,
  type SiteFeatureSource,
} from "./siteEvents.ts";

/** 받아 둔 장소 데이터의 저장 열쇠(형식은 바꾸지 않는다). */
export const EVENT_SITE_STORAGE_KEY = "draw-gyotong-event-sites-v2";
/** 실패한 묶음은 2분 뒤 다시 시도한다. */
export const EVENT_SITE_RETRY_DELAY_MS = 2 * 60 * 1000;
/** 다음 묶음은 서버에 무리가 가지 않게 잠깐 쉬었다가 받는다. */
export const EVENT_SITE_GROUP_SPACING_MS = 3000;
/** 요청 자체가 멈춘 경우를 끊는 상한(전체 요청, 끝점 한 곳) */
export const EVENT_SITE_REQUEST_TIMEOUT_MS = 120000;
export const EVENT_SITE_ENDPOINT_TIMEOUT_MS = 40000;

export type EventSiteGroup = { id: string; statements: (points: string) => string[] };

/** 장소 묶음. 공개 서버가 붐벼도 받을 수 있게 작은 질의로 나누고, 받은 묶음부터 쓴다. */
export const EVENT_SITE_GROUPS: readonly EventSiteGroup[] = [
  { id: "venues", statements: (points) => [
    `nwr(around:900,${points})["name"]["leisure"~"^(stadium|park)$"];`,
    `nwr(around:900,${points})["name"]["amenity"~"^(theatre|concert_hall|university|college|marketplace)$"];`,
  ] },
  { id: "sights", statements: (points) => [
    `nwr(around:800,${points})["name"]["tourism"~"^(attraction|museum|theme_park|zoo|aquarium)$"];`,
    `nwr(around:800,${points})["name"]["historic"~"^(palace|castle)$"];`,
  ] },
  { id: "shops", statements: (points) => [`nwr(around:600,${points})["name"]["shop"~"^(mall|department_store)$"];`] },
  { id: "roads", statements: (points) => [`way(around:250,${points})["name"]["highway"~"^(trunk|primary)$"];`] },
  { id: "places", statements: (points) => [`node(around:1200,${points})["name"]["place"~"^(suburb|quarter|neighbourhood)$"];`] },
  { id: "hubs", statements: (points) => [
    `nwr(around:1500,${points})["name"]["aeroway"="aerodrome"];`,
    `nwr(around:600,${points})["name"]["railway"="station"]["station"!="subway"];`,
    `nwr(around:600,${points})["name"]["amenity"="bus_station"];`,
    `nwr(around:800,${points})["name"]["amenity"~"^(conference_centre|exhibition_centre)$"];`,
    `way(around:1500,${points})["name"]["landuse"="industrial"];`,
  ] },
];

export type EventSiteRouteGeometry = { coordinates: ReadonlyArray<GeoCoordinate> };
/** 질의용 영역: 노선망이 바뀌었는지 가리는 열쇠와, 노선마다 최대 30점으로 줄인 경로 */
export type EventSiteArea = { key: string; polylines: string[] };

/** 운영 중인 노선 경로로 질의 영역을 만든다. 쓸 수 있는 노선이 없으면 null(요청하지 않는다). */
export function buildEventSiteArea(cityId: string, routes: readonly EventSiteRouteGeometry[]): EventSiteArea | null {
  const usable = routes.filter((route) => route.coordinates.length >= 2);
  if (usable.length === 0) return null;
  const polylines = usable.map((route) => {
    const coordinates = route.coordinates;
    const count = Math.min(30, coordinates.length);
    const step = (coordinates.length - 1) / Math.max(1, count - 1);
    return Array.from({ length: count }, (_, index) => coordinates[Math.round(index * step)])
      .map(([lat, lng]) => `${lat.toFixed(4)},${lng.toFixed(4)}`).join(",");
  });
  // 노선 경로를 약 1km 격자로 뭉뚱그린 값을 열쇠로 써서, 작은 수정에는 다시 받지 않는다.
  const cells = new Set(usable.flatMap((route) => route.coordinates.map(([lat, lng]) => `${Math.round(lat * 100)}:${Math.round(lng * 100)}`)));
  return { key: `${cityId}:${[...cells].sort().join("|")}`, polylines };
}

/** 저장소에 보관하는 모양 */
export type EventSiteCache = { key: string; features: SiteFeature[]; done: string[] };
export type EventSiteStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

/** 후보를 만들 때 쓰는 목록(게임 상태에서 부르는 쪽이 꺼내 준다). */
export type SiteEventContext = {
  stations: readonly SiteEventStation[];
  routes: readonly SiteEventRoute[];
  /** 진행 중이거나 최근 6개 이벤트의 제목 */
  recentTitles: readonly string[];
};

export type SiteEventDependencies = {
  storage: EventSiteStorage;
  fetchOverpass: (query: string, signal: AbortSignal, timeoutMs?: number) => Promise<{ elements?: readonly SiteFeatureSource[] } | null>;
  setTimeout: (callback: () => void, ms: number) => number;
  clearTimeout: (handle: number) => void;
  now: () => number;
  /** 운영 중인 노선의 질의 영역 */
  getArea: () => EventSiteArea | null;
  /** 장소 데이터가 있을 때만 부른다. */
  getCandidatesContext: () => SiteEventContext;
};

export class SiteEventController {
  private features: SiteFeature[] = [];
  private key = "";
  private done: string[] = [];
  private fetching = false;
  private retryAt = 0;

  constructor(private readonly deps: SiteEventDependencies) {}

  /** 장소 데이터가 하나라도 있으면 장소 기반 후보를 쓸 수 있다. 없으면 부르는 쪽이 예전 방식으로 대신한다. */
  hasFeatures(): boolean {
    return this.features.length > 0;
  }

  /** 장소 데이터가 지금 노선망과 맞는지 확인하고, 아니면 저장소에서 꺼내거나 빠진 묶음을 하나씩 받는다(비동기, 한 번에 하나). */
  ensureFeatures(): void {
    const area = this.deps.getArea();
    if (!area) return;
    if (area.key !== this.key) {
      this.key = area.key;
      this.features = [];
      this.done = [];
      this.retryAt = 0;
      try {
        const cached = JSON.parse(this.deps.storage.getItem(EVENT_SITE_STORAGE_KEY) ?? "null") as EventSiteCache | null;
        if (cached?.key === area.key && Array.isArray(cached.features)) {
          this.features = cached.features;
          this.done = Array.isArray(cached.done) ? cached.done : [];
        }
      } catch {
        // 저장소를 읽지 못하면 새로 받는다.
      }
    }
    const group = EVENT_SITE_GROUPS.find((item) => !this.done.includes(item.id));
    if (!group || this.fetching || this.deps.now() < this.retryAt) return;
    this.fetching = true;
    const key = area.key;
    const query = `[out:json][timeout:30];(${area.polylines.flatMap((points) => group.statements(points)).join("")});out center tags;`;
    const controller = new AbortController();
    const timeout = this.deps.setTimeout(() => controller.abort(), EVENT_SITE_REQUEST_TIMEOUT_MS);
    void this.deps.fetchOverpass(query, controller.signal, EVENT_SITE_ENDPOINT_TIMEOUT_MS)
      .then((data) => {
        if (key !== this.key) return;
        const known = new Set(this.features.map((feature) => `${feature.kind}:${feature.name}`));
        this.features = [...this.features, ...readSiteFeatures(data?.elements ?? []).filter((feature) => !known.has(`${feature.kind}:${feature.name}`))];
        this.done = [...this.done, group.id];
        try {
          this.deps.storage.setItem(EVENT_SITE_STORAGE_KEY, JSON.stringify({ key, features: this.features, done: this.done }));
        } catch {
          // 저장소가 가득 차면 이번 세션 동안만 쓴다.
        }
        // 다음 묶음은 서버에 무리가 가지 않게 잠깐 쉬었다가 받는다.
        this.deps.setTimeout(() => this.ensureFeatures(), EVENT_SITE_GROUP_SPACING_MS);
      })
      .catch(() => {
        this.retryAt = this.deps.now() + EVENT_SITE_RETRY_DELAY_MS;
      })
      .finally(() => {
        this.fetching = false;
        this.deps.clearTimeout(timeout);
      });
  }

  /** 실제 장소·노선 후보 중 최근에 나온 제목은 뺀 목록. 장소 데이터가 없으면 빈 배열. */
  currentCandidates(): SiteEventCandidate[] {
    if (this.features.length === 0) return [];
    const { stations, routes, recentTitles } = this.deps.getCandidatesContext();
    const recent = new Set(recentTitles);
    return buildSiteEventCandidates(this.features, stations, routes).filter((candidate) => !recent.has(candidate.title));
  }
}
