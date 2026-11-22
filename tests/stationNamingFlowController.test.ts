import { describe, expect, it, vi } from "vitest";
import {
  StationNamingFlowController,
  type NearbyStationNames,
  type StationNamingFlowDependencies,
} from "../src/controllers/stationNamingFlowController";
import type { StationNameMatch } from "../src/stationNaming";
import type { Station } from "../src/domain/networkTypes";
import type { ConstructionPlan } from "../src/domain/constructionTypes";

const position: [number, number] = [35, 127];
const distanceMeters = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 100_000;

function station(id: string, name: string, overrides: Partial<Station> = {}): Station {
  return { id, name, position: [...position], demand: 0, connectedRouteIds: ["line-1"], ...overrides };
}

function photonFeature(name: string, tags: Record<string, string>, at: [number, number] = position) {
  const [lat, lon] = at;
  const [key, value] = Object.entries(tags)[0];
  return { geometry: { coordinates: [lon, lat] }, properties: { name, osm_key: key, osm_value: value } };
}

function photonResponse(features: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ features }) };
}

function overpassElement(name: string, tags: Record<string, string>, at: [number, number] = position) {
  const [lat, lon] = at;
  return { lat, lon, tags: { ...tags, name } };
}

type Harness = {
  flow: StationNamingFlowController;
  stations: Station[];
  plans: ConstructionPlan[];
  applyAutomaticName: ReturnType<typeof vi.fn>;
  openInspector: ReturnType<typeof vi.fn>;
  renderInspector: ReturnType<typeof vi.fn>;
  refreshInspectorIfOpen: ReturnType<typeof vi.fn>;
  stationNameLookupCache: Map<string, Promise<NearbyStationNames | null>>;
};

function createFlow(overrides: Partial<StationNamingFlowDependencies> = {}, stations: Station[] = []): Harness {
  const plans: ConstructionPlan[] = [];
  const applyAutomaticName = vi.fn();
  const openInspector = vi.fn();
  const renderInspector = vi.fn();
  const refreshInspectorIfOpen = vi.fn();
  const stationNameLookupCache = new Map<string, Promise<NearbyStationNames | null>>();
  const flow = new StationNamingFlowController({
    fetch: async () => { throw new Error("network disabled in test"); },
    fetchOverpass: async () => { throw new Error("overpass disabled in test"); },
    setTimeout: (callback, ms) => setTimeout(callback, ms) as unknown as number,
    clearTimeout: (handle) => clearTimeout(handle as unknown as ReturnType<typeof setTimeout>),
    distanceMeters,
    getCityId: () => "seoul",
    getSlotId: () => "slot-a",
    isAutoNamingEnabled: () => true,
    getStations: () => stations,
    getPlans: () => plans,
    getRoutes: () => [{ id: "line-1", name: "1호선" }, { id: "line-2", name: "2호선" }],
    stationNameLookupCache,
    placeNameMatchCache: new Map(),
    pendingStationNameTargets: new Map(),
    applyAutomaticName,
    isInspectorOpen: () => false,
    isInspectorShowingStation: () => false,
    isNameFieldFocused: () => false,
    openInspector,
    renderInspector,
    refreshInspectorIfOpen,
    createTransfer: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  });
  return { flow, stations, plans, applyAutomaticName, openInspector, renderInspector, refreshInspectorIfOpen, stationNameLookupCache };
}

describe("station name source race", () => {
  it("keeps the faster Photon answer and aborts the slower Overpass request", async () => {
    let overpassSignal: AbortSignal | undefined;
    const { flow } = createFlow({
      fetch: async (url) => photonResponse(url.includes("osm_tag=highway") ? [] : [photonFeature("가까운", { railway: "station" })]),
      fetchOverpass: (_query, signal) => new Promise((_, reject) => {
        overpassSignal = signal;
        signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
      }),
    });

    const features = await flow.fetchStationNameFeatures(position, "railway query", new AbortController().signal);

    expect(features).toHaveLength(1);
    expect(features[0].tags?.name).toBe("가까운");
    expect(overpassSignal?.aborted).toBe(true);
  });

  it("keeps the faster Overpass answer and aborts the slower Photon request", async () => {
    let photonAborted = false;
    const { flow } = createFlow({
      fetch: (_url, init) => new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          photonAborted = true;
          reject(new DOMException("aborted", "AbortError"));
        }, { once: true });
      }),
      fetchOverpass: async () => ({ elements: [overpassElement("빠른역", { railway: "station" })] }),
    });

    const features = await flow.fetchStationNameFeatures(position, "railway query", new AbortController().signal);

    expect(features).toHaveLength(1);
    expect(features[0].tags?.name).toBe("빠른역");
    expect(photonAborted).toBe(true);
  });

  it("stops both sources when the caller cancels the lookup", async () => {
    let photonSignal: AbortSignal | undefined;
    const { flow } = createFlow({
      fetch: (_url, init) => {
        photonSignal = init?.signal;
        return new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
        });
      },
      fetchOverpass: (_query, signal) => new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
      }),
    });
    const caller = new AbortController();

    const pending = flow.fetchStationNameFeatures(position, "railway query", caller.signal);
    caller.abort();

    await expect(pending).rejects.toBeInstanceOf(AggregateError);
    expect(photonSignal?.aborted).toBe(true);
  });
});

describe("nearby station naming", () => {
  it("uses the Photon railway name when every Overpass endpoint fails", async () => {
    const { flow } = createFlow({
      fetch: async (url) => photonResponse(url.includes("osm_tag=highway") ? [] : [photonFeature("가까운", { railway: "station" })]),
      fetchOverpass: async () => { throw new Error("overpass offline"); },
    });

    const nearby = await flow.findNearbyStationNames(position, []);

    expect(nearby?.best?.name).toBe("가까운");
    expect(nearby?.best?.source).toBe("railway");
    expect(nearby?.placesFetched).toBe(false);
  });

  it("returns null and drops the cache entry when both sources fail", async () => {
    const { flow, stationNameLookupCache } = createFlow();

    await expect(flow.findNearbyStationNames(position, [])).resolves.toBeNull();

    expect(stationNameLookupCache.size).toBe(0);
  });

  it("retries with area names when the railway name gets taken while the lookup is pending", async () => {
    let releaseRailway!: () => void;
    const railwayGate = new Promise<void>((resolve) => { releaseRailway = resolve; });
    const stations = [station("target", "임시 이름")];
    const { flow, applyAutomaticName } = createFlow({
      fetch: async () => { throw new Error("photon offline"); },
      fetchOverpass: async (query) => {
        if (query.includes('["railway"')) {
          await railwayGate;
          return { elements: [overpassElement("시청", { railway: "station" })] };
        }
        return { elements: [overpassElement("광화문", { place: "quarter" }, [35.0002, 127])] };
      },
    }, stations);

    const refinement = flow.refineAutomaticStationName({ kind: "actual", id: "target", initialName: "임시 이름" });
    // 조회가 끝나기 전에 그 이름이 다른 역에 쓰인다.
    stations.push(station("existing", "시청"));
    releaseRailway();
    await refinement;

    expect(applyAutomaticName).toHaveBeenCalledOnce();
    expect(applyAutomaticName.mock.calls[0][0]).toMatchObject({ latestId: "target", nextName: "광화문", updatingActual: true });
  });
});

describe("automatic name application", () => {
  it("rejects the refinement when applying the chosen name fails", async () => {
    const failure = new Error("reconcile failed");
    const stations = [station("target", "임시 이름")];
    const nearby: NearbyStationNames = {
      best: { name: "시청", source: "railway", distanceMeters: 120 },
      candidates: [{ name: "시청", source: "railway", distanceMeters: 120 }],
      placesFetched: true,
    };
    const { flow } = createFlow({ applyAutomaticName: async () => { throw failure; } }, stations);
    flow.findNearbyStationNames = async () => nearby;

    await expect(flow.refineAutomaticStationName({ kind: "actual", id: "target", initialName: "임시 이름" })).rejects.toBe(failure);
  });
});

describe("same-name conflict notice", () => {
  it("describes the nearest same-name station on another line as a transfer option", () => {
    const stations = [
      station("a", "시청", { position: [35, 127] }),
      station("b", "시청", { position: [35.0006, 127], connectedRouteIds: ["line-2"] }),
    ];
    const { flow } = createFlow({}, stations);

    const conflict = flow.describeNameConflict(stations[0]);

    expect(conflict).toMatchObject({ canTransfer: true, targetStationId: "b", detail: "2호선 · 시청역" });
    expect(conflict?.title).toContain("1곳");
    expect(conflict?.reason).toBeUndefined();
  });

  it("opens the inspector for the conflicted station when no inspector is open", () => {
    const stations = [
      station("a", "시청"),
      station("b", "시청", { position: [35.0006, 127], connectedRouteIds: ["line-2"] }),
    ];
    const { flow, openInspector } = createFlow({}, stations);

    flow.revealNameConflict(stations[0]);

    expect(openInspector).toHaveBeenCalledWith("a");
  });

  it("waits while the name field is being edited and shows the notice after the edit", () => {
    const stations = [
      station("a", "시청"),
      station("b", "시청", { position: [35.0006, 127], connectedRouteIds: ["line-2"] }),
    ];
    let focused = true;
    const { flow, openInspector, renderInspector } = createFlow({
      isInspectorOpen: () => true,
      isInspectorShowingStation: (stationId) => stationId === "b",
      isNameFieldFocused: () => focused,
    }, stations);

    flow.revealNameConflict(stations[0]);
    expect(openInspector).not.toHaveBeenCalled();
    expect(renderInspector).not.toHaveBeenCalled();

    focused = false;
    flow.flushPendingNameConflict();
    expect(openInspector).toHaveBeenCalledWith("a");
  });

  it("refreshes the open inspector instead of reopening it when there is no conflict", () => {
    const stations = [station("a", "시청")];
    const { flow, refreshInspectorIfOpen } = createFlow({}, stations);

    flow.revealNameConflict(stations[0]);

    expect(refreshInspectorIfOpen).toHaveBeenCalledOnce();
  });

  it("wires the transfer action to the nearest same-name station", () => {
    const stations = [
      station("a", "시청"),
      station("b", "시청", { position: [35.0006, 127], connectedRouteIds: ["line-2"] }),
    ];
    const createTransfer = vi.fn();
    const { flow } = createFlow({ createTransfer }, stations);

    flow.makeTransfer(stations[0], "b");

    expect(createTransfer).toHaveBeenCalledWith(stations[0], stations[1]);
  });
});

describe("candidate list state", () => {
  it("loads ranked candidates and remembers a collapsed list", async () => {
    const { flow } = createFlow({
      fetch: async (url) => photonResponse(url.includes("osm_tag=highway") ? [] : [photonFeature("가까운", { railway: "station" })]),
    });

    const loading = flow.loadNameCandidates("station-1", position);
    expect(flow.nameCandidatesFor("station-1").state).toBe("loading");

    await loading;

    const view = flow.nameCandidatesFor("station-1");
    expect(view.state).toBe("ready");
    expect(view.items[0]).toEqual({ name: "가까운", detail: "철도역 · 0m" });
    flow.setNameCandidatesCollapsed(true);
    expect(flow.nameCandidatesFor("station-1").collapsed).toBe(true);
  });

  it("marks the list as failed when every source rejects", async () => {
    const { flow, refreshInspectorIfOpen } = createFlow();

    await flow.loadNameCandidates("station-1", position);

    expect(flow.nameCandidatesFor("station-1").state).toBe("error");
    expect(refreshInspectorIfOpen).toHaveBeenCalledTimes(2);
  });
});
