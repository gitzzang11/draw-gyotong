import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { distanceToSegment, getTargetHitRadius, pointInPolygon, resolveMapTarget, type MapHitCandidate } from "../src/mapHitTest";
import { getRoutePathCoordinates } from "../src/map/routePathBuilder";

const sourceText = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const sourceFile = ts.createSourceFile("main.ts", sourceText, ts.ScriptTarget.Latest, true);
const declarations = new Map(sourceFile.statements.filter(ts.isFunctionDeclaration)
  .filter((node) => node.name).map((node) => [node.name!.text, node.getText(sourceFile)]));

/** 지도 컨테이너 (400, 200) = [37.55, 126.99]. P2 사전 필터는 화면 px 반경을 위·경도 상자로 환산한다. */
const tapPoint = { x: 400, y: 200 };
const anchor = { lat: 37.55, lng: 126.99 };
const pixelsPerDegree = 10_000;

type RouteFixture = { id: string; name: string; coordinates: Array<[number | string, number | string]> };

/** Leaflet처럼 lat/lng를 숫자로 강제하는 투영 스텁. */
function projected(lat: number | string, lng: number | string) {
  return { lat: Number(lat), lng: Number(lng) };
}

function collectHitCandidates(routes: RouteFixture[]) {
  const latLng = (lat: number | string, lng: number | string) => projected(lat, lng);
  const point = (x: number, y: number) => ({ x, y });
  const latLngToContainerPoint = ({ lat, lng }: { lat: number; lng: number }) => point(
    tapPoint.x + (lng - anchor.lng) * pixelsPerDegree,
    tapPoint.y - (lat - anchor.lat) * pixelsPerDegree,
  );
  const containerPointToLatLng = ({ x, y }: { x: number; y: number }) => projected(
    anchor.lat - (y - tapPoint.y) / pixelsPerDegree,
    anchor.lng + (x - tapPoint.x) / pixelsPerDegree,
  );
  const latLngBounds = (first: { lat: number; lng: number }, second: { lat: number; lng: number }) => {
    const south = Math.min(first.lat, second.lat);
    const north = Math.max(first.lat, second.lat);
    const west = Math.min(first.lng, second.lng);
    const east = Math.max(first.lng, second.lng);
    return {
      getSouth: () => south, getNorth: () => north, getWest: () => west, getEast: () => east,
      contains: (candidate: { lat: number; lng: number }) =>
        candidate.lat >= south && candidate.lat <= north && candidate.lng >= west && candidate.lng <= east,
    };
  };
  const context = createContext({
    L: { latLng, point, latLngBounds },
    map: { getZoom: () => 14, latLngToContainerPoint, containerPointToLatLng },
    getTargetHitRadius, distanceToSegment, hitPointInPolygon: pointInPolygon, getRoutePathCoordinates,
    workspaceMode: "management", planningMode: false, stationMinZoom: 11,
    networkState: { routes, stations: [], transfers: [], depots: [] },
    constructionState: { projects: [], plans: [] },
    metaState: { current: { cityId: "seoul" } },
    trainHitTargets: new Map(),
    resolveTransferStationName: (names: string[]) => names.join(" · "),
  });
  const functions = ["collectMapHitCandidates", "nearestScreenPathDistance", "mapHitPrefilterRadiusPx", "mapHitPrefilterBounds", "coordinatesMeetTapBounds"]
    .map((name) => {
      const declaration = declarations.get(name);
      if (!declaration) throw new Error(`Missing main.ts function: ${name}`);
      return declaration;
    }).join("\n");
  runInContext(ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return (hitPoint: { x: number; y: number }, pointerType = "mouse") =>
    (context as unknown as { collectMapHitCandidates: (point: { x: number; y: number }, pointerType: string) => MapHitCandidate[] })
      .collectMapHitCandidates(hitPoint, pointerType);
}

describe("map hit prefilter", () => {
  it("keeps a route whose restored coordinates are numeric strings so it stays selectable", () => {
    // 저장 스키마를 통과한 값이 가져오기에서 숫자 문자열로 복원될 수 있고, 투영은 이를 숫자로 읽는다.
    const candidates = collectHitCandidates([{ id: "restored", name: "가져온 노선", coordinates: [[37.55, "126.97"], [37.55, "1.2701e2"]] }])(tapPoint);
    const route = candidates.find((candidate) => candidate.id === "restored");
    expect(route?.hit).toBe(true);
    expect(route?.distancePx).toBe(0);
    expect(resolveMapTarget(candidates, "mouse", 7, "management").selected?.id).toBe("restored");
  });

  it("still culls routes the tap box cannot reach", () => {
    const candidates = collectHitCandidates([
      { id: "near", name: "가까운 노선", coordinates: [[37.55, 126.97], [37.55, 127.01]] },
      { id: "far", name: "먼 노선", coordinates: [[37.4, 126.5], [37.4, 126.6]] },
    ])(tapPoint);
    expect(candidates.map((candidate) => candidate.id)).toEqual(["near"]);
    expect(candidates[0]?.hit).toBe(true);
  });
});
