import { describe, expect, it } from "vitest";
import type { ConnectionBlueprint } from "../src/routeBlueprints";
import type { PlannedRoute } from "../src/domain/constructionTypes";
import type { RouteSegment } from "../src/domain/networkTypes";
import type { GeoCoordinate } from "../src/geometry/constructionGeometry";
import { previewPlanRouteCounts, type PlanRouteCountPreviewInput } from "../src/domain/planRouteCountPreview";

const positions: GeoCoordinate[] = [[35, 127], [35.01, 127], [35.02, 127], [35.03, 127]];

function plannedRoute(id: string, coordinates: GeoCoordinate[], overrides: Partial<PlannedRoute> = {}): PlannedRoute {
  const segments: RouteSegment[] = coordinates.slice(1).map((to, index) => ({
    id: `${id}-segment-${index + 1}`, fromNodeId: `${id}-node-${index}`, toNodeId: `${id}-node-${index + 1}`,
    coordinates: [coordinates[index], to], lengthKm: 1, constructionCost: 100, constructionMode: "bridge", enabled: true,
    terrainImpact: { riverCrossings: 0, mountainSegments: 0 },
  }));
  return {
    id, name: id, color: "#123456", coordinates, segments, completedSegmentIds: [], expectedCost: 100,
    constructionDays: 10, expectedDemand: 0, expectedRevenue: 0, transferEffect: 0, ...overrides,
  };
}

function segmentEntries(routes: readonly PlannedRoute[]) {
  return routes.flatMap((route) => route.segments.map((segment) => ({ kind: "segment", assetId: segment.id, routeId: route.id })));
}

function lineMerge(
  id: string,
  source: { entityId: string; lineId: string; endpoint: "start" | "end" },
  target: { entityId: string; lineId: string; endpoint: "start" | "end" },
): ConnectionBlueprint {
  return {
    id, operationType: "connection",
    sourceEntityId: source.entityId, sourceEntityType: "blueprint-endpoint", sourceLineId: source.lineId, sourceEndpoint: source.endpoint,
    targetEntityId: target.entityId, targetEntityType: "blueprint-endpoint", targetLineId: target.lineId, targetEndpoint: target.endpoint,
    connectionType: "line-merge", coordinates: [], estimatedCost: 10, estimatedDuration: 5, status: "draft", createdAt: 0,
  };
}

const connectionEntry = (id: string) => ({ kind: "connection", assetId: id, routeId: "" });

function preview(input: Partial<PlanRouteCountPreviewInput> & { routes: readonly PlannedRoute[] }) {
  return previewPlanRouteCounts({ selection: [], actualRoutes: [], connections: [], ...input });
}

describe("plan conversion route count preview", () => {
  it("counts one line for a partial selection and none for the next stage of the same line", () => {
    const root = plannedRoute("line-1", positions.slice(0, 4), { name: "1호선" });
    const first = preview({ routes: [root], selection: [{ kind: "segment", assetId: "line-1-segment-2", routeId: root.id }] });
    expect([first.current, first.created, first.merged, first.after]).toEqual([0, 1, 0, 1]);
    expect(first.createdLines).toEqual([{ routeId: "line-1", name: "1호선" }]);

    const built = preview({
      routes: [{ ...root, actualRouteId: "route-1" }],
      actualRoutes: [{ id: "route-1", name: "1호선" }],
      selection: [{ kind: "segment", assetId: "line-1-segment-1", routeId: root.id }],
    });
    expect([built.current, built.created, built.merged, built.after]).toEqual([1, 0, 0, 1]);
    const continuation = preview({
      routes: [{ ...root, actualRouteId: "route-1" }],
      actualRoutes: [{ id: "route-1", name: "1호선" }],
      selection: segmentEntries([root]).filter((entry) => entry.assetId === "line-1-segment-3"),
    });
    expect([continuation.current, continuation.created, continuation.merged, continuation.after]).toEqual([1, 0, 0, 1]);
    expect(continuation.absorbedRoutes).toEqual([{ routeId: root.id, name: "1호선", intoLineId: "route-1", intoName: "1호선" }]);
  });

  it("keeps a chained extension on its parent line when it attaches to the built end", () => {
    const parent = plannedRoute("root", positions.slice(0, 2), { name: "1호선" });
    const child = plannedRoute("child", [positions[1], positions[2]], {
      name: "1호선",
      parentBlueprintId: parent.id, operationKind: "extension", rootLineId: parent.id, targetLineId: parent.id,
      extensionAtStart: false, extensionGeometry: "addition",
    });
    const result = preview({ routes: [parent, child], selection: segmentEntries([parent, child]) });
    expect([result.created, result.merged, result.after]).toEqual([1, 0, 1]);
    expect(result.absorbedRoutes.map((entry) => entry.routeId)).toEqual([child.id]);
  });

  it("keeps a grandchild attached to its parent extension's scheduled outer end", () => {
    const root = plannedRoute("root", positions.slice(0, 2), { name: "3호선" });
    const parent = plannedRoute("parent", [positions[1], positions[2]], {
      name: "3호선", parentBlueprintId: root.id, operationKind: "extension", extensionGeometry: "addition", extensionAtStart: false,
    });
    const child = plannedRoute("child", [positions[2], positions[3]], {
      name: "3호선", parentBlueprintId: parent.id, operationKind: "extension", extensionGeometry: "addition", extensionAtStart: false,
    });
    const result = preview({ routes: [root, parent, child], selection: segmentEntries([root, parent, child]) });
    expect([result.created, result.merged, result.after]).toEqual([1, 0, 1]);
    expect(result.absorbedRoutes.map((entry) => [entry.routeId, entry.intoLineId])).toEqual([
      ["parent", "planned:root"],
      ["child", "planned:root"],
    ]);
    const later = preview({
      routes: [{ ...parent, actualRouteId: "actual" }, child], selection: segmentEntries([child]),
      actualRoutes: [{ id: "actual", coordinates: root.coordinates }],
      pendingParents: new Map([[parent.id, { coordinates: parent.coordinates, atStart: false }]]),
    });
    expect(later.after).toBe(1);
  });

  it("does not predict completion of a mixed valid and off-plan trunk selection", () => {
    const route = plannedRoute("root", positions.slice(0, 3));
    route.segments[1].coordinates = [positions[1], positions[3]];
    expect(preview({ routes: [route], selection: segmentEntries([route]) }).after).toBeNull();
  });

  it("gives a detached sibling its own line and merges it through the drawn connection", () => {
    const parent = plannedRoute("parent-root", [[35.18, 126.93], [35.185539, 126.932981]], { name: "3호선" });
    const detached = plannedRoute("detached", [[35.188122, 126.932568], [35.185994, 126.931501]], {
      name: "3호선",
      parentBlueprintId: parent.id, operationKind: "extension", rootLineId: parent.id, targetLineId: parent.id,
      extensionAtStart: false, extensionGeometry: "addition",
    });
    const attached = plannedRoute("attached", [[35.185539, 126.932981], [35.188575, 126.932793]], {
      name: "3호선",
      parentBlueprintId: parent.id, operationKind: "extension", rootLineId: parent.id, targetLineId: parent.id,
      extensionAtStart: false, extensionGeometry: "addition",
    });
    const connection = lineMerge("connection",
      { entityId: attached.id, lineId: parent.id, endpoint: "end" },
      { entityId: detached.id, lineId: parent.id, endpoint: "start" });
    const result = preview({
      routes: [parent, detached, attached],
      connections: [connection],
      selection: [...segmentEntries([parent, detached, attached]), connectionEntry(connection.id)],
    });
    expect([result.current, result.created, result.merged, result.after]).toEqual([0, 2, 1, 1]);
    expect(result.mergedLines.map((entry) => entry.connectionId)).toEqual([connection.id]);
  });

  it("forecasts the Gwangju duplicate-root merge as two new lines folded into one", () => {
    const path: GeoCoordinate[] = [[35.201168, 126.810035], [35.168944, 126.80929]];
    const duplicate = plannedRoute("duplicate-root", path, { name: "광주 3호선" });
    const sibling = plannedRoute("sibling-root", path.map(([lat, lng]) => [lat + 0.0004, lng] as GeoCoordinate), { name: "광주 3호선" });
    const connection = lineMerge("duplicate-merge",
      { entityId: duplicate.id, lineId: duplicate.id, endpoint: "end" },
      { entityId: sibling.id, lineId: sibling.id, endpoint: "end" });
    const unmerged = preview({
      routes: [duplicate, sibling],
      actualRoutes: [{ id: "route-2", name: "광주 2호선" }],
      selection: segmentEntries([duplicate, sibling]),
    });
    // 연결을 고르지 않으면 같은 이름·같은 선로여도 실제 노선은 두 개 생긴다.
    expect([unmerged.current, unmerged.created, unmerged.merged, unmerged.after]).toEqual([1, 2, 0, 3]);

    const merged = preview({
      routes: [duplicate, sibling],
      connections: [connection],
      actualRoutes: [{ id: "route-2", name: "광주 2호선" }],
      selection: [...segmentEntries([duplicate, sibling]), connectionEntry(connection.id)],
    });
    expect([merged.current, merged.created, merged.merged, merged.after]).toEqual([1, 2, 1, 2]);
    expect(merged.uncertainties).toEqual([]);
  });

  it("counts every distinct-route merge once, including chains into an existing line", () => {
    const a = plannedRoute("A", [positions[0], positions[1]]);
    const b = plannedRoute("B", [positions[1], positions[2]]);
    const c = plannedRoute("C", [positions[2], positions[3]]);
    const connections = [
      lineMerge("ab", { entityId: a.id, lineId: a.id, endpoint: "end" }, { entityId: b.id, lineId: b.id, endpoint: "start" }),
      lineMerge("bc", { entityId: b.id, lineId: b.id, endpoint: "end" }, { entityId: c.id, lineId: c.id, endpoint: "start" }),
      lineMerge("ce", { entityId: c.id, lineId: c.id, endpoint: "end" }, { entityId: "route-e", lineId: "route-e", endpoint: "end" }),
      // 이미 하나로 합쳐진 두 노선을 또 이어도 수를 또 줄이지 않는다.
      lineMerge("ab-again", { entityId: a.id, lineId: a.id, endpoint: "start" }, { entityId: b.id, lineId: b.id, endpoint: "end" }),
    ];
    const result = preview({
      routes: [a, b, c],
      connections,
      actualRoutes: [{ id: "route-e", name: "E" }],
      selection: [...segmentEntries([a, b, c]), ...connections.map((connection) => connectionEntry(connection.id))],
    });
    expect([result.current, result.created, result.merged, result.after]).toEqual([1, 3, 3, 1]);
    expect(result.mergedLines.map((entry) => entry.connectionId)).toEqual(["ab", "bc", "ce"]);
    expect(result.loopConnections).toEqual(["ab-again"]);
  });

  it("treats a connection between the two ends of one route as a loop that keeps the count", () => {
    const loopDesign = plannedRoute("loop-line", [positions[0], positions[1], positions[0]], { name: "순환선" });
    const result = preview({
      routes: [loopDesign],
      connections: [lineMerge("loop", { entityId: loopDesign.id, lineId: loopDesign.id, endpoint: "end" }, { entityId: loopDesign.id, lineId: loopDesign.id, endpoint: "start" })],
      selection: [...segmentEntries([loopDesign]), connectionEntry("loop")],
    });
    expect([result.created, result.merged, result.after]).toEqual([1, 0, 1]);
    expect(result.loopConnections).toEqual(["loop"]);
    expect(result.uncertainties.map((entry) => entry.code)).toEqual(["merge-loop-unverified"]);
    expect(result.uncertainties.every((entry) => !entry.blocking)).toBe(true);
  });

  it("adds a branch or an existing-line extension without creating a new line", () => {
    const branch = plannedRoute("branch-blueprint", [positions[1], [35.01, 127.02]], { name: "1호선 지선", actualBranch: { routeId: "route-1", junction: positions[1] } });
    const extension = plannedRoute("extension-blueprint", [positions[1], positions[2]], { name: "1호선 연장", actualExtension: { routeId: "route-1", atStart: false } });
    const result = preview({
      routes: [branch, extension],
      actualRoutes: [{ id: "route-1", name: "1호선" }],
      selection: segmentEntries([branch, extension]),
    });
    expect([result.current, result.created, result.merged, result.after]).toEqual([1, 0, 0, 1]);
    expect(result.absorbedRoutes.map((entry) => entry.intoName)).toEqual(["1호선", "1호선"]);
  });

  it("refuses to promise a count when the real conversion would fail", () => {
    const branch = plannedRoute("지선", [positions[0], positions[1], positions[2]], { actualBranch: { routeId: "route-1", junction: positions[0] } });
    const partialBranch = preview({
      routes: [branch],
      actualRoutes: [{ id: "route-1", name: "1호선" }],
      selection: [{ kind: "segment", assetId: branch.segments[0].id, routeId: branch.id }],
    });
    expect(partialBranch.after).toBeNull();
    expect(partialBranch.uncertainties.map((entry) => [entry.code, entry.blocking])).toEqual([["branch-partial-selection", true]]);

    const parent = plannedRoute("parent", positions.slice(0, 2), { name: "모선" });
    const child = plannedRoute("child", [positions[1], positions[2]], {
      name: "모선",
      parentBlueprintId: parent.id, operationKind: "extension", extensionGeometry: "addition", extensionAtStart: false,
    });
    const orphan = preview({ routes: [parent, child], selection: segmentEntries([child]) });
    expect(orphan.after).toBeNull();
    expect(orphan.uncertainties.map((entry) => entry.code)).toEqual(["parent-extension-not-converted"]);

    const unknownMerge = preview({
      routes: [plannedRoute("A", positions.slice(0, 2)), plannedRoute("B", positions.slice(1, 3))],
      connections: [lineMerge("unknown", { entityId: "A", lineId: "A", endpoint: "end" }, { entityId: "B", lineId: "B", endpoint: "start" })],
      actualRoutes: [{ id: "route-1" }],
      selection: [
        { kind: "segment", assetId: "A-segment-1", routeId: "A" },
        connectionEntry("unknown"),
      ],
    });
    expect(unknownMerge.after).toBeNull();
    expect(unknownMerge.uncertainties.map((entry) => entry.code)).toEqual(["merge-endpoint-unknown"]);

    const mismatch = preview({
      routes: [{ ...plannedRoute("1호선", positions.slice(0, 3)), actualRouteId: "route-1" }],
      actualRoutes: [{ id: "route-1", name: "1호선", coordinates: [[35, 127], [35, 127.01]] }],
      selection: [{ kind: "segment", assetId: "1호선-segment-2", routeId: "1호선" }],
    });
    expect(mismatch.after).toBeNull();
    expect(mismatch.uncertainties.map((entry) => entry.code)).toEqual(["existing-route-path-mismatch"]);
  });

  it("flags a planned attachment judgement it could not verify and leaves the count numeric", () => {
    const parent = plannedRoute("parent", positions.slice(0, 2), { name: "1호선", actualRouteId: "route-1" });
    const child = plannedRoute("child", [positions[1], positions[2]], {
      name: "1호선",
      parentBlueprintId: parent.id, operationKind: "extension", extensionGeometry: "addition", extensionAtStart: false,
    });
    const result = preview({
      routes: [parent, child],
      actualRoutes: [{ id: "route-1", name: "1호선" }],
      selection: segmentEntries([child]),
    });
    expect([result.created, result.merged, result.after]).toEqual([0, 0, 1]);
    expect(result.uncertainties.map((entry) => [entry.code, entry.blocking])).toEqual([["extension-attachment-assumed", false]]);
  });

  it("changes no input while forecasting", () => {
    const parent = plannedRoute("parent-root", positions.slice(0, 3), { name: "1호선" });
    const detached = plannedRoute("detached-root", [[35.02, 127.01], [35.03, 127.02]], { name: "1호선" });
    const connection = lineMerge("merge",
      { entityId: parent.id, lineId: parent.id, endpoint: "end" },
      { entityId: detached.id, lineId: detached.id, endpoint: "start" });
    const input = {
      routes: [parent, detached],
      connections: [connection],
      selection: [...segmentEntries([parent, detached]), connectionEntry(connection.id)],
      actualRoutes: [{ id: "route-1", name: "1호선" }],
    };
    const before = structuredClone(input);
    previewPlanRouteCounts(input);
    expect(input).toEqual(before);
  });
});
