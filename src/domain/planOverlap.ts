import type { PlannedRoute } from "./constructionTypes";

/** 같은 이름뿐 아니라 실제로 선택된 선분이 겹치는 독립 본선만 비교한다. */
export function overlappingPlanRoots(routes: readonly PlannedRoute[], selection: readonly { kind: string; routeId: string; assetId: string }[]) {
  const selected = new Map<string, Set<string>>();
  for (const entry of selection) {
    if (entry.kind !== "segment") continue;
    if (!selected.has(entry.routeId)) selected.set(entry.routeId, new Set());
    selected.get(entry.routeId)!.add(entry.assetId);
  }
  const roots = routes.filter(r => selected.has(r.id) && !r.actualRouteId && !r.parentBlueprintId && !r.actualExtension && !r.actualBranch && (!r.operationKind || r.operationKind === "new-line"));
  const seen = new Map<string, Set<string>>();
  const pairs = new Map<string, [string, string]>();
  for (const route of roots) {
    for (const segment of route.segments) {
      if (!selected.get(route.id)!.has(segment.id)) continue;
      for (let i = 1; i < segment.coordinates.length; i++) {
        const a = segment.coordinates[i - 1].join(","), b = segment.coordinates[i].join(",");
        if (a === b) continue;
        const key = JSON.stringify([route.name.trim(), ...(a < b ? [a,b] : [b,a])]);
        const owners = seen.get(key) ?? new Set<string>();
        for (const other of owners) if (other !== route.id) pairs.set(JSON.stringify([other, route.id]), [other, route.id]);
        owners.add(route.id);
        seen.set(key, owners);
      }
    }
  }
  return [...pairs.values()];
}
