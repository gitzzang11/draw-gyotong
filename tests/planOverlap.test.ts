import { expect, it } from "vitest";
import type { PlannedRoute } from "../src/domain/constructionTypes";
import { overlappingPlanRoots } from "../src/domain/planOverlap";

it("compares independent same-name roots only where both selected paths share track", () => {
  const route = (id: string, coordinates: [number, number][], extra = {}) => ({
    id, name: "3호선", segments: [{ id, coordinates }], ...extra,
  } as PlannedRoute);
  const path: [number, number][] = [[35,127],[35.1,127]];
  const routes = [route("A", path), route("B", [...path].reverse()), route("C", [[35,127],[35,127.1]]),
    route("extension", path, { parentBlueprintId: "A" }), route("unselected", path)];
  const selection = routes.slice(0,-1).map(r => ({ kind: "segment", routeId: r.id, assetId: r.id }));
  expect(overlappingPlanRoots(routes, selection)).toEqual([["A","B"]]);
});
