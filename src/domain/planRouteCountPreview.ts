import type { ConnectionBlueprint } from "../routeBlueprints.ts";
import type { GeoCoordinate } from "../geometry/constructionGeometry.ts";
import type { PlannedRoute } from "./constructionTypes.ts";
import { extensionAttachesToLine } from "./extensionChain.ts";

/** 확정 전에 보여 줄 실제 노선(운영 노선) 요약. 좌표를 주면 연장이 붙는 점·합쳐지는 선로까지 맞춰 본다. */
export interface PreviewActualRoute {
  id: string;
  name?: string;
  coordinates?: ReadonlyArray<GeoCoordinate>;
}

/** 확정 대화상자가 넘기는 선택 항목(src/main.ts getPlanConversionSelection)과 같은 모양. */
export interface PlanRouteCountSelectionEntry {
  kind: string;
  assetId: string;
  routeId: string;
}

export interface PlanRouteCountPreviewInput {
  routes: readonly PlannedRoute[];
  connections?: readonly ConnectionBlueprint[];
  selection: readonly PlanRouteCountSelectionEntry[];
  /** 지금 운영 중인 노선들 (networkState.routes) */
  actualRoutes: readonly PreviewActualRoute[];
  pendingParents?: ReadonlyMap<string, { coordinates: GeoCoordinate[]; atStart: boolean }>;
}

export type PlanRouteCountUncertaintyCode =
  | "branch-partial-selection"
  | "extension-partial-selection"
  | "parent-extension-not-converted"
  | "existing-route-missing"
  | "branch-target-missing"
  | "extension-target-missing"
  | "branch-without-trunk"
  | "existing-route-path-mismatch"
  | "merge-endpoint-unknown"
  | "merge-loop-endpoints-invalid"
  | "extension-attachment-assumed"
  | "merge-loop-unverified";

export interface PlanRouteCountUncertainty {
  code: PlanRouteCountUncertaintyCode;
  /** 화면에 그대로 보여 줄 수 있는 안내 문장 */
  message: string;
  /** 확정 자체가 실패해 노선 수를 약속할 수 없으면 true (after는 null) */
  blocking: boolean;
  routeId?: string;
  connectionId?: string;
}

export interface PlanRouteCountCreatedLine {
  /** 새 노선을 만드는 설계 노선 id */
  routeId: string;
  name: string;
}

export interface PlanRouteCountMergedLine {
  connectionId: string;
  /** 남는 노선 */
  intoLineId: string;
  intoName: string;
  /** 합쳐져 사라지는 노선 */
  absorbedLineId: string;
  absorbedName: string;
}

export interface PlanRouteCountAbsorbedRoute {
  /** 새 노선을 만들지 않고 이미 있는(또는 새로 만드는) 노선에 이어 붙는 설계 노선 id */
  routeId: string;
  name: string;
  intoLineId: string;
  intoName: string;
}

export interface PlanRouteCountPreview {
  /** 지금 운영 노선 수 */
  current: number;
  /** 이번 확정으로 새로 생기는 운영 노선 수 */
  created: number;
  /** 이번 확정과 그 공사 완공으로 한 노선으로 합쳐져 줄어드는 수 */
  merged: number;
  /** 확정 후 모든 공사가 끝난 시점의 운영 노선 수 = current + created − merged. 확정이 실패하면 null. */
  after: number | null;
  createdLines: readonly PlanRouteCountCreatedLine[];
  mergedLines: readonly PlanRouteCountMergedLine[];
  /** 노선 수는 늘리지 않고 기존 노선에 이어 붙는 설계 노선들 */
  absorbedRoutes: readonly PlanRouteCountAbsorbedRoute[];
  /** 같은 노선의 두 끝을 이어 순환선으로 만드는 연결 id (노선 수 변화 없음) */
  loopConnections: readonly string[];
  uncertainties: readonly PlanRouteCountUncertainty[];
}

const plannedLinePrefix = "planned:";

/**
 * 확정(confirmPlanConversion) 전에 운영 노선 수 변화를 미리 센다.
 *
 * 실제 확정 순서(설계 노선 → 역·기지·환승 → 연결)를 그대로 따르며, 게임 상태는 절대 바꾸지 않는다.
 * - 구간 선택: 이미 만든 노선(actualRouteId)이 있으면 그 노선에 이어 붙고, 없으면 새 노선 하나를 만든다.
 *   일부 구간만 골라도 노선은 하나이고, 고르지 않은 사이 구간은 선로 없이 남는다.
 * - 운영 노선 지선(actualBranch)·연장(actualExtension): 대상 운영 노선에 붙으므로 새 노선이 아니다.
 * - 이어 붙는 연장(parentBlueprintId): 모선 끝에 붙으면 그 노선에 합쳐지고, 떨어진 조각이면 자기 노선을 만든다.
 *   모선을 먼저 실제 노선으로 만들어 두지 않으면 확정이 실패한다.
 * - line-merge 연결: 서로 다른 노선을 하나로 합쳐 노선 수를 하나 줄이고, 같은 노선의 두 끝을 이으면 순환선이 된다.
 *   물리 선로(physical-track)·환승·기지 연결은 노선 수를 바꾸지 않는다.
 */
export function previewPlanRouteCounts(input: PlanRouteCountPreviewInput): PlanRouteCountPreview {
  const connections = input.connections ?? [];
  const routeById = new Map(input.routes.map((route) => [route.id, route]));
  const actualRoutes = new Map(input.actualRoutes.map((route) => [route.id, route]));
  const uncertainties: PlanRouteCountUncertainty[] = [];
  let blocking = false;

  const report = (
    code: PlanRouteCountUncertaintyCode,
    message: string,
    detail: { routeId?: string; connectionId?: string; blocking?: boolean } = {},
  ) => {
    const isBlocking = detail.blocking ?? true;
    if (isBlocking) blocking = true;
    uncertainties.push({ code, message, blocking: isBlocking, ...(detail.routeId ? { routeId: detail.routeId } : {}), ...(detail.connectionId ? { connectionId: detail.connectionId } : {}) });
  };

  const copy = ([lat, lng]: GeoCoordinate): GeoCoordinate => [lat, lng];
  const isLineId = (id: string | undefined): id is string =>
    Boolean(id && (actualRoutes.has(id) || id.startsWith(plannedLinePrefix)));

  // 합쳐진 노선은 하나로 본다(여러 연결이 이어서 합쳐도 수를 두 번 줄이지 않는다).
  const absorbedInto = new Map<string, string>();
  const find = (id: string): string => {
    const parent = absorbedInto.get(id);
    if (!parent || parent === id) return id;
    const root = find(parent);
    absorbedInto.set(id, root);
    return root;
  };
  const merge = (absorbed: string, into: string) => {
    const a = find(absorbed);
    const b = find(into);
    if (a === b) return false;
    absorbedInto.set(a, b);
    return true;
  };

  const lineName = (lineId: string): string => {
    const actual = actualRoutes.get(find(lineId)) ?? actualRoutes.get(lineId);
    if (actual) return actual.name ?? actual.id;
    const blueprintId = lineId.startsWith(plannedLinePrefix) ? lineId.slice(plannedLinePrefix.length) : lineId;
    return routeById.get(blueprintId)?.name ?? lineId;
  };

  // 이번 확정으로 처리된 설계 노선 → 노선 id (새 노선은 "planned:설계노선id")
  const lineByBlueprint = new Map<string, string>();
  const predictedCoordinates = new Map<string, GeoCoordinate[]>();

  const lineCoordinates = (lineId: string | undefined): GeoCoordinate[] | undefined => {
    if (!lineId) return undefined;
    for (const key of [find(lineId), lineId]) {
      const predicted = predictedCoordinates.get(key);
      if (predicted) return predicted.map(copy);
      const actual = actualRoutes.get(key);
      if (actual?.coordinates) return actual.coordinates.map(copy);
    }
    return undefined;
  };

  const plannedExtensionCoordinates = (route: PlannedRoute, parent: PlannedRoute): GeoCoordinate[] => {
    // 새 형태 조각은 새 구간만 담는다(src/domain/extensionChain.ts). 예전 형태는 부모 경로를 잘라 낸다.
    if (route.extensionGeometry === "addition") return route.coordinates.map(copy);
    const parentCount = parent.coordinates.length;
    if (route.extensionAtStart) {
      const added = Math.max(0, route.coordinates.length - parentCount);
      return route.coordinates.slice(0, added + 1).reverse().map(copy);
    }
    return route.coordinates.slice(Math.max(0, parentCount - 1)).map(copy);
  };

  const extendLine = (coordinates: GeoCoordinate[], extension: GeoCoordinate[], atStart: boolean): GeoCoordinate[] => {
    const added = extension.slice(1).map(copy);
    const merged = atStart ? [...added.reverse(), ...coordinates] : [...coordinates, ...added];
    return merged.filter((point, index) => index === 0 || point[0] !== merged[index - 1][0] || point[1] !== merged[index - 1][1]);
  };

  /** 좌표를 못 받은 모선의 붙는 점을 계획 경로로 판정할 때 쓴다. */
  const plannedLinePath = (blueprintId: string, seen = new Set<string>()): GeoCoordinate[] | undefined => {
    const route = routeById.get(blueprintId);
    if (!route || seen.has(blueprintId)) return undefined;
    if (route.parentBlueprintId) {
      const parent = routeById.get(route.parentBlueprintId);
      if (parent) {
        const parentPath = plannedLinePath(parent.id, new Set([...seen, blueprintId]));
        if (parentPath) {
          const extensionCoordinates = plannedExtensionCoordinates(route, parent);
          if (extensionAttachesToLine(extensionCoordinates, parentPath, Boolean(route.extensionAtStart))) {
            return extendLine(parentPath, extensionCoordinates, Boolean(route.extensionAtStart));
          }
        }
      }
    }
    return route.coordinates.map(copy);
  };

  const resolveBlueprintLine = (blueprintId: string, seen = new Set<string>()): string | undefined => {
    if (seen.has(blueprintId)) return undefined;
    const converted = lineByBlueprint.get(blueprintId);
    if (converted) return converted;
    const route = routeById.get(blueprintId);
    if (!route) return undefined;
    if (isLineId(route.actualRouteId)) return route.actualRouteId;
    if (isLineId(route.actualExtension?.routeId)) return route.actualExtension!.routeId;
    if (isLineId(route.actualBranch?.routeId)) return route.actualBranch!.routeId;
    return route.parentBlueprintId ? resolveBlueprintLine(route.parentBlueprintId, new Set([...seen, blueprintId])) : undefined;
  };

  const resolveConnectionLine = (connection: ConnectionBlueprint, side: "source" | "target"): string | undefined => {
    const entityId = side === "source" ? connection.sourceEntityId : connection.targetEntityId;
    const declaredId = side === "source" ? connection.sourceLineId : connection.targetLineId;
    const entity = routeById.get(entityId);
    // 확정은 연결 대상 설계의 실제 노선 → 선언한 노선 → 대상 연장 순으로 찾는다(resolvePlanConnectionRouteId).
    const direct = [lineByBlueprint.get(entityId), entity?.actualRouteId, declaredId, entity?.actualExtension?.routeId]
      .find((candidate) => isLineId(candidate));
    if (direct) return find(direct);
    const pending: Array<string | undefined> = [declaredId, entityId];
    const visited = new Set<string>();
    for (let index = 0; index < pending.length; index += 1) {
      const id = pending[index];
      if (!id || visited.has(id)) continue;
      visited.add(id);
      if (isLineId(id)) return find(id);
      const route = routeById.get(id);
      if (!route) continue;
      const mapped = [lineByBlueprint.get(route.id), route.actualRouteId, route.actualExtension?.routeId, route.actualBranch?.routeId]
        .find((candidate) => isLineId(candidate));
      if (mapped) return find(mapped);
      if (route.operationKind === "extension" || route.parentBlueprintId) {
        pending.push(route.rootLineId, route.targetLineId, route.parentBlueprintId);
      }
    }
    return undefined;
  };

  // 선택 항목을 실제 확정과 같은 기준으로 거른다(이미 완공된 구간·이미 처리된 연결은 세지 않는다).
  const selectedSegmentsByRoute = new Map<string, Set<string>>();
  const selectedConnections: ConnectionBlueprint[] = [];
  for (const entry of input.selection) {
    if (entry.kind === "segment") {
      const route = routeById.get(entry.routeId);
      const segment = route?.segments.find((item) => item.id === entry.assetId);
      if (!route || !segment || route.completedSegmentIds.includes(segment.id)) continue;
      const selected = selectedSegmentsByRoute.get(route.id) ?? new Set<string>();
      selected.add(segment.id);
      selectedSegmentsByRoute.set(route.id, selected);
    } else if (entry.kind === "connection") {
      const connection = connections.find((item) => item.id === entry.assetId);
      if (!connection || (connection.status !== "draft" && connection.status !== "approved")) continue;
      selectedConnections.push(connection);
    }
  }

  const stagedLineCoordinates = (
    route: PlannedRoute,
    selectedIds: ReadonlySet<string>,
    previousCoordinates: readonly GeoCoordinate[] | undefined,
  ): GeoCoordinate[] | null => {
    const edgeIndices = new Map<string, number>();
    const edgeKey = (first: GeoCoordinate, last: GeoCoordinate) => [first, last]
      .map(([lat, lng]) => `${lat.toFixed(6)},${lng.toFixed(6)}`)
      .sort()
      .join("|");
    route.coordinates.slice(1).forEach((point, index) => edgeIndices.set(edgeKey(route.coordinates[index], point), index));
    if (previousCoordinates) {
      const mismatch = previousCoordinates.slice(1).some((point, index) => !edgeIndices.has(edgeKey(previousCoordinates[index], point)));
      if (mismatch) {
        report("existing-route-path-mismatch", "이미 만든 노선의 경로가 계획과 달라 남은 구간을 이어 붙일 수 없습니다.", { routeId: route.id });
        return null;
      }
    }
    const branchIds = new Set((route.branches ?? []).flatMap((branch) => branch.segmentIds));
    const paths = [
      ...(previousCoordinates ? [previousCoordinates] : []),
      ...route.segments.filter((segment) => selectedIds.has(segment.id) && !branchIds.has(segment.id)).map((segment) => segment.coordinates),
    ];
    const indices = paths.flatMap((path) => path.slice(1).map((point, index) => edgeIndices.get(edgeKey(path[index], point))));
    const known = indices.filter((index): index is number => index !== undefined);
    if (known.length !== indices.length) {
      report("existing-route-path-mismatch", "선택한 구간이 계획 본선 경로와 일치하지 않습니다.", { routeId: route.id });
      return null;
    }
    if (known.length === 0) {
      report("branch-without-trunk", "본선 구간을 먼저 건설한 뒤 지선을 건설할 수 있습니다. 본선 구간을 함께 선택하세요.", { routeId: route.id });
      return null;
    }
    const first = Math.min(...known);
    const last = Math.max(...known);
    return route.coordinates.slice(first, last + 2).map(copy);
  };

  const createdLines: PlanRouteCountCreatedLine[] = [];
  const absorbedRoutes: PlanRouteCountAbsorbedRoute[] = [];
  const absorb = (route: PlannedRoute, intoLineId: string) => {
    const lineId = find(intoLineId);
    lineByBlueprint.set(route.id, lineId);
    absorbedRoutes.push({ routeId: route.id, name: route.name, intoLineId: lineId, intoName: lineName(lineId) });
    return lineId;
  };

  for (const route of input.routes) {
    const selectedIds = selectedSegmentsByRoute.get(route.id);
    if (!selectedIds || selectedIds.size === 0) continue;
    const wholeRoute = selectedIds.size === route.segments.length;

    if (route.actualBranch) {
      if (!wholeRoute) {
        report("branch-partial-selection", "운영 노선 지선은 전체 구간을 함께 선택해야 해서 노선 수를 예상할 수 없습니다.", { routeId: route.id });
        continue;
      }
      const target = route.actualBranch.routeId;
      if (!isLineId(target)) {
        report("branch-target-missing", "지선이 붙을 운영 노선을 찾을 수 없습니다.", { routeId: route.id });
        continue;
      }
      absorb(route, target);
      continue;
    }

    if (route.parentBlueprintId) {
      if (!wholeRoute) {
        report("extension-partial-selection", "이어 붙는 연장은 전체 구간을 함께 선택해야 해서 노선 수를 예상할 수 없습니다.", { routeId: route.id });
        continue;
      }
      const parent = routeById.get(route.parentBlueprintId);
      const parentLine = parent ? resolveBlueprintLine(parent.id) : undefined;
      if (!parent || !parentLine) {
        report("parent-extension-not-converted", "이 연장이 붙을 모선을 먼저 실제 노선으로 전환해야 합니다.", { routeId: route.id });
        continue;
      }
      // 확정은 모선의 실제 선로 끝(공사 중 연장이 있으면 그 연장까지)에서 붙는 점을 확인한다.
      const extensionCoordinates = plannedExtensionCoordinates(route, parent);
      const knownLineCoordinates = lineCoordinates(parentLine);
      const pending = input.pendingParents?.get(parent.id);
      const attachmentLine = knownLineCoordinates && pending
        ? extendLine(knownLineCoordinates, pending.coordinates, pending.atStart)
        : knownLineCoordinates ?? plannedLinePath(parent.id);
      if (!knownLineCoordinates) {
        report("extension-attachment-assumed", "모선의 실제 선로 좌표가 없어 계획 좌표로 붙는 점을 판정했습니다.", { routeId: route.id, blocking: false });
      }
      const attaches = attachmentLine
        ? extensionAttachesToLine(extensionCoordinates, attachmentLine, Boolean(route.extensionAtStart))
        : false;
      if (attaches && attachmentLine) {
        const lineId = absorb(route, parentLine);
        predictedCoordinates.set(lineId, extendLine(attachmentLine, extensionCoordinates, Boolean(route.extensionAtStart)));
        continue;
      }
      // 모선 끝에서 떨어진 조각은 별도 운영 노선이 된다(연결 공사가 두 끝을 잇는다).
      const lineId = `${plannedLinePrefix}${route.id}`;
      lineByBlueprint.set(route.id, lineId);
      createdLines.push({ routeId: route.id, name: route.name });
      predictedCoordinates.set(lineId, route.coordinates.map(copy));
      continue;
    }

    if (route.actualExtension) {
      if (!wholeRoute) {
        report("extension-partial-selection", "운영 노선 연장은 전체 구간을 함께 선택해야 해서 노선 수를 예상할 수 없습니다.", { routeId: route.id });
        continue;
      }
      const target = route.actualExtension.routeId;
      if (!isLineId(target)) {
        report("extension-target-missing", "연장할 운영 노선을 찾을 수 없습니다.", { routeId: route.id });
        continue;
      }
      const lineId = absorb(route, target);
      const targetCoordinates = lineCoordinates(lineId);
      if (targetCoordinates) {
        predictedCoordinates.set(lineId, extendLine(targetCoordinates, route.coordinates.map(copy), Boolean(route.actualExtension.atStart)));
      }
      continue;
    }

    const previousId = route.actualRouteId;
    if (previousId && !actualRoutes.has(previousId)) {
      report("existing-route-missing", "분할 건설로 이어 붙일 기존 노선을 찾을 수 없습니다.", { routeId: route.id });
      continue;
    }
    const previousCoordinates = previousId ? actualRoutes.get(previousId)?.coordinates : undefined;
    const coordinates = stagedLineCoordinates(route, selectedIds, previousCoordinates);
    if (!coordinates) continue;
    if (previousId) {
      const lineId = absorb(route, previousId);
      predictedCoordinates.set(lineId, coordinates);
      continue;
    }
    const lineId = `${plannedLinePrefix}${route.id}`;
    lineByBlueprint.set(route.id, lineId);
    createdLines.push({ routeId: route.id, name: route.name });
    predictedCoordinates.set(lineId, coordinates);
  }

  const mergedLines: PlanRouteCountMergedLine[] = [];
  const loopConnections: string[] = [];
  for (const connection of selectedConnections) {
    if (connection.connectionType !== "line-merge") continue;
    const source = resolveConnectionLine(connection, "source");
    const target = resolveConnectionLine(connection, "target");
    if (!source || !target) {
      report("merge-endpoint-unknown", "합칠 두 운영 노선을 확정 전에는 정할 수 없어 노선 수를 예상할 수 없습니다.", { connectionId: connection.id });
      continue;
    }
    const from = find(source);
    const to = find(target);
    if (from === to) {
      const sameEndpoint = connection.sourceEntityId === connection.targetEntityId && connection.sourceEndpoint === connection.targetEndpoint;
      if (!connection.sourceEndpoint || !connection.targetEndpoint || sameEndpoint) {
        report("merge-loop-endpoints-invalid", "같은 노선을 잇는 연결이지만 두 끝이 정해지지 않아 순환선으로 만들 수 없습니다.", { connectionId: connection.id });
        continue;
      }
      loopConnections.push(connection.id);
      report("merge-loop-unverified", "같은 노선의 두 끝을 잇는 연결이라 노선 수는 그대로입니다. 순환선으로 닫히는지는 확정할 때 확인됩니다.", { connectionId: connection.id, blocking: false });
      continue;
    }
    merge(to, from);
    mergedLines.push({ connectionId: connection.id, intoLineId: from, intoName: lineName(from), absorbedLineId: to, absorbedName: lineName(to) });
  }

  return {
    current: input.actualRoutes.length,
    created: createdLines.length,
    merged: mergedLines.length,
    after: blocking ? null : input.actualRoutes.length + createdLines.length - mergedLines.length,
    createdLines,
    mergedLines,
    absorbedRoutes,
    loopConnections,
    uncertainties,
  };
}
