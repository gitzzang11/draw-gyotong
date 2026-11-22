/**
 * 역 이름 자동 지정·주변 이름 후보·같은 이름 역 알림의 비동기 흐름.
 *
 * 이름 후보 출처(Overpass·Photon 경쟁, 실패 시 폴백), 조회 캐시, 후보 고르기(주변 역이 쓰는 이름 피하기),
 * 정보 창의 후보 목록 상태, 같은 이름 알림을 언제 보여 줄지까지 소유한다. 역 이름을 실제로 바꾸거나
 * 환승역을 만드는 저장소 변경은 주입받은 콜백이 맡는다(이 모듈은 게임 상태를 직접 바꾸지 않는다).
 */
import { listAutomaticStationNames, normalizeAutomaticStationName, photonToStationNameFeatures, rankStationNameMatches, selectAutomaticStationName, stationNameSourceLabels, type StationNameFeature, type StationNameMatch } from "../stationNaming.ts";
import { describeStationNameConflict, pickAvailableStationName, stationSameNameRadiusM, type StationDistance, type StationNamePeer } from "../stationNameConflicts.ts";
import type { ConstructionPlan } from "../domain/constructionTypes.ts";
import type { Station } from "../domain/networkTypes.ts";

export type NearbyStationNames = { best: StationNameMatch | null; candidates: StationNameMatch[]; placesFetched: boolean };

export type StationNamingTarget =
  | { kind: "actual"; id: string; initialName: string }
  | { kind: "planned"; id: string; planId: string; initialName: string };

export type ApplyAutomaticStationNameInput = {
  target: StationNamingTarget;
  latestId: string;
  stationPosition: [number, number];
  planned: { id: string; name: string } | undefined;
  updatingActual: boolean;
  nextName: string;
};

export type StationNameCandidatesView = {
  state: "idle" | "loading" | "error" | "ready";
  items: Array<{ name: string; detail: string }>;
  collapsed: boolean;
};

type NameFeaturesResponse = { ok: boolean; status: number; json: () => Promise<unknown> };

export type StationNamingFlowDependencies = {
  fetch: (url: string, init?: { signal?: AbortSignal }) => Promise<NameFeaturesResponse>;
  fetchOverpass: (query: string, signal: AbortSignal, timeoutMs?: number) => Promise<{ elements?: readonly StationNameFeature[] } | null>;
  setTimeout: (callback: () => void, ms: number) => number;
  clearTimeout: (handle: number) => void;
  distanceMeters: StationDistance;
  getCityId: () => string;
  getSlotId: () => string;
  isAutoNamingEnabled: () => boolean;
  getStations: () => readonly Station[];
  getPlans: () => readonly ConstructionPlan[];
  getRoutes: () => readonly { id: string; name: string }[];
  stationNameLookupCache: Map<string, Promise<NearbyStationNames | null>>;
  placeNameMatchCache: Map<string, Promise<StationNameMatch[]>>;
  pendingStationNameTargets: Map<string, { actualStationId?: string }>;
  applyAutomaticName: (input: ApplyAutomaticStationNameInput) => void | Promise<void>;
  isInspectorOpen: () => boolean;
  isInspectorShowingStation: (stationId: string) => boolean;
  isNameFieldFocused: () => boolean;
  openInspector: (stationId: string) => void;
  renderInspector: () => void;
  refreshInspectorIfOpen: () => void;
  createTransfer: (station: Station, target: Station) => void;
  showToast: (message: string) => void;
};

/**
 * 역 이름 찾기용 예비 출처: Photon(komoot) 역지오코딩. Overpass 공개 서버는 자주 느리거나 멈춰서(2026-10 기준
 * 짧은 요청에도 30초 가까이 걸림) 이름 후보·자동 이름이 실패했다. 같은 OSM 자료를 분류별 태그로 걸러 받는다.
 * 반경은 넉넉히 받고, 분류별 반경은 이름 고르기 함수가 다시 거른다.
 */
const photonNameTags = [
  "railway:station", "railway:halt", "railway:tram_stop",
  "place:suburb", "place:quarter", "place:neighbourhood", "place:village",
  "amenity:university", "amenity:hospital", "amenity:townhall", "amenity:marketplace", "amenity:library", "amenity:school",
  "leisure:park", "tourism", "historic",
];

const candidateFilters = [
  [500, '["railway"~"^(station|halt|tram_stop)$"]'],
  [850, '["place"~"^(suburb|quarter|neighbourhood|village)$"]'],
  [600, '["amenity"~"^(university|hospital|townhall|marketplace|library|school)$"]'],
  [450, '["leisure"="park"]'],
  [600, '["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park)$"]'],
  [600, '["historic"]'],
  [300, '["highway"]'],
] as const;

/** 자동 이름의 동네·시설 이름 조회(철도역 이름을 못 쓰거나 이미 쓰이고 있을 때만). */
export function stationNameFallbackQuery(position: [number, number]) {
  const [lat, lng] = position;
  const categories = [
    [850, '["place"~"^(suburb|quarter|neighbourhood|village)$"]'],
    [600, '["amenity"~"^(university|hospital|townhall|marketplace|library|school)$"]'],
    [450, '["leisure"="park"]'],
    [600, '["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park)$"]'],
    [600, '["historic"]'],
    [300, '["highway"]'],
  ] as const;
  return `[out:json][timeout:8];(${categories.flatMap(([radius, filter]) =>
    ["name", "name:ko"].map((nameTag) => `nwr(around:${radius},${lat},${lng})["${nameTag}"]${filter};`),
  ).join("\n")});out center tags;`;
}

export class StationNamingFlowController {
  private stationNameCandidates: { entityId: string; state: StationNameCandidatesView["state"]; items: Array<{ name: string; detail: string }> } | null = null;
  /** 후보 목록 접기는 역을 바꿔도 유지한다(세션 동안). */
  private stationNameCandidatesCollapsed = false;
  /** 이름을 고쳐 쓰는 동안 미뤄 둔 같은 이름 역 알림(편집을 마치면 보여 준다). */
  private pendingNameConflictStationId: string | null = null;

  constructor(private readonly deps: StationNamingFlowDependencies) {}

  async fetchPhotonNameFeatures(position: [number, number], signal: AbortSignal) {
    const [lat, lng] = position;
    // lang=default: 기기 언어(영어 등)로 바꾼 이름이 아니라 지도에 적힌 원래 이름(한글)을 받는다.
    const request = async (radiusKm: number, tags: string[]) => {
      const query = tags.map((tag) => `osm_tag=${encodeURIComponent(tag)}`).join("&");
      const response = await this.deps.fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=50&radius=${radiusKm}&lang=default&${query}`, { signal });
      if (!response.ok) throw new Error(`Photon failed: ${response.status}`);
      return photonToStationNameFeatures(await response.json());
    };
    const [named, roads] = await Promise.all([request(0.85, photonNameTags), request(0.3, ["highway"])]);
    return [...named, ...roads];
  }

  /** 이름 찾기: Overpass와 Photon에 함께 물어 먼저 답한 쪽을 쓰고, 나머지 요청은 멈춘다. */
  async fetchStationNameFeatures(position: [number, number], overpassQuery: string, signal: AbortSignal): Promise<StationNameFeature[]> {
    const race = new AbortController();
    const stop = () => race.abort();
    signal.addEventListener("abort", stop, { once: true });
    try {
      return await Promise.any([
        this.deps.fetchOverpass(overpassQuery, race.signal, 25000).then((data) => (data?.elements ?? []) as StationNameFeature[]),
        this.fetchPhotonNameFeatures(position, race.signal),
      ]);
    } finally {
      race.abort();
      signal.removeEventListener("abort", stop);
    }
  }

  /** 동네·시설 이름 후보. 철도역 이름을 쓸 수 없거나 그 이름이 이미 다른 역에 쓰였을 때만 조회한다. */
  async findNearbyPlaceNames(position: [number, number]): Promise<StationNameMatch[]> {
    const cacheKey = `${this.deps.getCityId()}:${position[0]}:${position[1]}`;
    const cached = this.deps.placeNameMatchCache.get(cacheKey);
    if (cached) return cached;
    const lookup = (async () => {
      const controller = new AbortController();
      const timeout = this.deps.setTimeout(() => controller.abort(), 60000);
      try {
        const elements = await this.fetchStationNameFeatures(position, stationNameFallbackQuery(position), controller.signal);
        return rankStationNameMatches(position, elements);
      } finally {
        this.deps.clearTimeout(timeout);
      }
    })();
    this.deps.placeNameMatchCache.set(cacheKey, lookup);
    void lookup.catch(() => this.deps.placeNameMatchCache.delete(cacheKey));
    return lookup;
  }

  /**
   * 자동 이름 후보를 찾는다. 철도역 이름을 먼저 보고, 그 이름을 주변 역이 이미 쓰고 있으면
   * 동네·시설 이름까지 받아 와서 다른 후보를 고를 수 있게 한다.
   */
  async findNearbyStationNames(position: [number, number], takenNames: readonly string[]): Promise<NearbyStationNames | null> {
    const cacheKey = `${this.deps.getCityId()}:${position[0]}:${position[1]}:${[...takenNames].sort().join("|")}`;
    const cached = this.deps.stationNameLookupCache.get(cacheKey);
    if (cached) return cached;
    const lookup = (async () => {
      const [lat, lng] = position;
      const railwayQuery = `[out:json][timeout:8];nwr(around:500,${lat},${lng})["railway"~"^(station|halt|tram_stop)$"];out center tags;`;
      const controller = new AbortController();
      const timeout = this.deps.setTimeout(() => controller.abort(), 60000);
      try {
        const railwayElements = await this.fetchStationNameFeatures(position, railwayQuery, controller.signal);
        const railwayName = selectAutomaticStationName(position, railwayElements);
        // 철도역 이름을 그대로 쓸 수 있으면 동네 이름까지 조회하지 않는다.
        if (railwayName?.source === "railway" && !takenNames.includes(railwayName.name)) {
          return { best: railwayName, candidates: rankStationNameMatches(position, railwayElements), placesFetched: false };
        }
        const fallbackElements = await this.fetchStationNameFeatures(position, stationNameFallbackQuery(position), controller.signal);
        const elements = [...railwayElements, ...fallbackElements];
        return { best: selectAutomaticStationName(position, elements), candidates: rankStationNameMatches(position, elements), placesFetched: true };
      } catch {
        this.deps.stationNameLookupCache.delete(cacheKey);
        return null;
      } finally {
        this.deps.clearTimeout(timeout);
      }
    })();
    this.deps.stationNameLookupCache.set(cacheKey, lookup);
    return lookup;
  }

  /** 자동 이름 후보를 찾아 주변 역이 쓰지 않는 이름을 적용한다. 적용은 주입받은 콜백이 맡는다. */
  async refineAutomaticStationName(target: StationNamingTarget) {
    if (!this.deps.isAutoNamingEnabled()) return;
    const current =
      target.kind === "actual"
        ? this.deps.getStations().find((station) => station.id === target.id)
        : this.deps.getPlans().find((plan) => plan.id === target.planId)?.stations.find((station) => station.id === target.id);
    if (!current || current.name !== target.initialName) return;
    const slotId = this.deps.getSlotId();
    const cityId = this.deps.getCityId();
    const position: [number, number] = [...current.position];
    const pendingKey = target.kind === "planned" ? JSON.stringify([slotId, cityId, target.planId, target.id]) : undefined;
    const pendingTarget: { actualStationId?: string } = {};
    if (pendingKey) this.deps.pendingStationNameTargets.set(pendingKey, pendingTarget);
    let nearby: NearbyStationNames | null;
    try { nearby = await this.findNearbyStationNames(position, this.nearbyTakenStationNames(position, current.id)); }
    catch { return; }
    finally { if (pendingKey && this.deps.pendingStationNameTargets.get(pendingKey) === pendingTarget) this.deps.pendingStationNameTargets.delete(pendingKey); }
    if (!nearby || !this.deps.isAutoNamingEnabled() || this.deps.getSlotId() !== slotId || this.deps.getCityId() !== cityId) return;
    const planned = target.kind === "planned" ? this.deps.getPlans().find((plan) => plan.id === target.planId)?.stations.find((station) => station.id === target.id) : undefined;
    const actualId = target.kind === "actual" ? target.id : planned?.actualStationId ?? pendingTarget.actualStationId;
    const actual = actualId ? this.deps.getStations().find((station) => station.id === actualId) : undefined;
    const latest =
      target.kind === "actual"
        ? actual
        : planned && !planned.completed ? planned : actual;
    const updatingActual = latest === actual;
    const expectedName = updatingActual && target.kind === "planned" ? target.initialName.replace(/^계획 /, "") : target.initialName;
    if (!latest || latest.name !== expectedName || latest.position[0] !== position[0] || latest.position[1] !== position[1]) return;
    const stationPosition: [number, number] = [latest.position[0], latest.position[1]];
    // 주변 역이 아직 쓰지 않는 후보를 먼저 쓴다(후보 순서 = 우선순위·거리 순).
    const pickCandidate = (matches: readonly StationNameMatch[]) => {
      const availableName = this.availableStationName(stationPosition, latest.id, matches.map((candidate) => candidate.name));
      return availableName ? matches.find((candidate) => candidate.name === availableName) : undefined;
    };
    let chosen = pickCandidate(nearby.candidates);
    if (!chosen && !nearby.placesFetched) {
      // 조회를 기다리는 동안 그 철도역 이름이 다른 역에 쓰였을 수 있다: 동네·시설 이름까지 받아 한 번 더 고른다.
      let placeMatches: StationNameMatch[] = [];
      try { placeMatches = await this.findNearbyPlaceNames(stationPosition); }
      catch { placeMatches = []; }
      if (!this.deps.isAutoNamingEnabled() || this.deps.getSlotId() !== slotId || this.deps.getCityId() !== cityId) return;
      const currentAfterFetch = this.deps.getStations().find((station) => station.id === latest.id)
        ?? this.deps.getPlans().flatMap((plan) => plan.stations).find((station) => station.id === latest.id);
      if (!currentAfterFetch || currentAfterFetch.name !== latest.name ||
        currentAfterFetch.position[0] !== stationPosition[0] || currentAfterFetch.position[1] !== stationPosition[1]) return;
      chosen = pickCandidate([...nearby.candidates, ...placeMatches.filter((candidate) => !nearby.candidates.some((item) => item.name === candidate.name))]);
    }
    const match = chosen ?? nearby.best;
    if (!match) return;
    const nextName = match.source === "railway" ? match.name : this.makeUniqueStationName(match.name, stationPosition, latest.id);
    if (nextName === latest.name) return;
    await this.deps.applyAutomaticName({
      target,
      latestId: latest.id,
      stationPosition,
      planned: planned ? { id: planned.id, name: planned.name } : undefined,
      updatingActual,
      nextName,
    });
  }

  /** 자동 이름 후보에 붙일 이름. 같은 구역(650m)에 같은 이름이 없을 때만 번호를 붙인다. */
  makeUniqueStationName(baseName: string, position: [number, number], excludingId?: string) {
    const normalized = normalizeAutomaticStationName(baseName) || "새 역";
    const otherStations = [
      ...this.deps.getStations().map((station) => ({ id: station.id, name: station.name, position: station.position })),
      ...this.deps.getPlans().flatMap((plan) => plan.stations.map((station) => ({ id: station.id, name: station.name, position: station.position }))),
    ].filter((station) => station.id !== excludingId);
    const namedStations = otherStations.filter((station) => station.name === normalized);
    if (namedStations.length === 0) return normalized;
    const sameArea = namedStations.some(
      (station) => this.deps.distanceMeters(position, station.position) <= 650,
    );
    if (sameArea) return normalized;
    const usedNames = new Set(otherStations.map((station) => station.name));
    let suffix = 2;
    while (usedNames.has(`${normalized} ${suffix}`)) suffix += 1;
    return `${normalized} ${suffix}`;
  }

  /** 정보 창의 "주변 이름 후보" 상태. 후보는 창을 연 역 하나만 기억한다. */
  nameCandidatesFor(entityId: string): StationNameCandidatesView {
    if (this.stationNameCandidates?.entityId !== entityId) this.stationNameCandidates = { entityId, state: "idle", items: [] };
    return { state: this.stationNameCandidates.state, items: this.stationNameCandidates.items, collapsed: this.stationNameCandidatesCollapsed };
  }

  setNameCandidatesCollapsed(collapsed: boolean) {
    this.stationNameCandidatesCollapsed = collapsed;
  }

  async loadNameCandidates(entityId: string, position: [number, number]) {
    this.stationNameCandidates = { entityId, state: "loading", items: [] };
    this.deps.refreshInspectorIfOpen();
    const [lat, lng] = position;
    const query = `[out:json][timeout:10];(${candidateFilters.flatMap(([radius, filter]) =>
      ["name", "name:ko"].map((nameTag) => `nwr(around:${radius},${lat},${lng})["${nameTag}"]${filter};`),
    ).join("\n")});out center tags;`;
    const controller = new AbortController();
    const timeout = this.deps.setTimeout(() => controller.abort(), 30000);
    try {
      const elements = await this.fetchStationNameFeatures(position, query, controller.signal);
      const items = listAutomaticStationNames(position, elements).map((match) => ({
        name: match.name,
        detail: `${stationNameSourceLabels[match.source]} · ${Math.round(match.distanceMeters)}m`,
      }));
      if (this.stationNameCandidates?.entityId === entityId) this.stationNameCandidates = { entityId, state: "ready", items };
    } catch {
      if (this.stationNameCandidates?.entityId === entityId) this.stationNameCandidates = { entityId, state: "error", items: [] };
    } finally {
      this.deps.clearTimeout(timeout);
    }
    this.deps.refreshInspectorIfOpen();
  }

  /** 같은 이름을 쓰는 주변 역이 있으면, 역 정보 창에서 고를 선택지로 알린다. */
  describeNameConflict(station: Station) {
    return describeStationNameConflict({
      station,
      peers: this.deps.getStations(),
      routes: this.deps.getRoutes(),
      distance: this.deps.distanceMeters,
    });
  }

  /** 알림이 필요한 역이면 역 정보 창을 열어(또는 다시 그려) 이름 변경·환승역 지정을 고르게 한다. */
  revealNameConflict(station: Station) {
    if (!this.describeNameConflict(station)) {
      this.deps.refreshInspectorIfOpen();
      return;
    }
    // 이름을 고쳐 쓰는 중에 창을 다른 역으로 바꾸면 쓰던 이름이 엉뚱한 역에 저장될 수 있다.
    const editingName = this.deps.isNameFieldFocused();
    if (!this.deps.isInspectorOpen()) this.deps.openInspector(station.id);
    else if (this.deps.isInspectorShowingStation(station.id)) this.deps.renderInspector();
    else if (editingName) this.pendingNameConflictStationId = station.id;
    else this.deps.openInspector(station.id);
  }

  /** 이름 편집을 마친 뒤 미뤄 둔 알림을 보여 준다. */
  flushPendingNameConflict() {
    const stationId = this.pendingNameConflictStationId;
    this.pendingNameConflictStationId = null;
    if (!stationId) return;
    const station = this.deps.getStations().find((item) => item.id === stationId);
    if (station) this.revealNameConflict(station);
  }

  /** 같은 이름 알림의 "환승역으로 지정": 가장 가까운 같은 이름 역과 이 역을 환승역으로 묶는다. */
  makeTransfer(station: Station, targetStationId: string) {
    const target = this.deps.getStations().find((item) => item.id === targetStationId);
    if (target) this.deps.createTransfer(station, target);
  }

  private stationNamePeers(): StationNamePeer[] {
    return [
      ...this.deps.getStations().map((station) => ({
        id: station.id,
        name: station.name,
        position: station.position,
        connectedRouteIds: station.connectedRouteIds,
        transferGroupId: station.transferGroupId,
      })),
      ...this.deps.getPlans().flatMap((plan) => plan.stations.map((station) => ({
        id: station.id,
        name: station.name,
        position: station.position,
        connectedRouteIds: [],
      }))),
    ];
  }

  /** 주변 역이 아직 쓰지 않는 첫 후보 이름. 모두 쓰이고 있으면 null. */
  availableStationName(position: [number, number], excludingId: string | undefined, candidates: readonly string[]) {
    return pickAvailableStationName({
      candidates,
      stationId: excludingId,
      position,
      peers: this.stationNamePeers(),
      distance: this.deps.distanceMeters,
    });
  }

  /** 자동 이름을 지을 자리 주변에서 이미 쓰이고 있는 역 이름. */
  private nearbyTakenStationNames(position: [number, number], excludingId?: string) {
    return this.stationNamePeers()
      .filter((peer) => peer.id !== excludingId && this.deps.distanceMeters(position, peer.position) <= stationSameNameRadiusM)
      .map((peer) => peer.name.trim());
  }
}
