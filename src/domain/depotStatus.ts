/**
 * 차량기지 운영 상태 판정.
 *
 * 기지를 포함한 공사가 하나라도 운영 중("operating")이 아니면 운영 전으로 본다.
 * 지도 표시·열차 배정·확장 견적이 모두 이 규칙 하나를 쓰도록 main.ts 밖에 둔다(테스트도 같은 함수를 쓴다).
 */
import type { ConstructionProject } from "./constructionTypes.ts";

/** 기지 운영 여부를 판정하는 데 필요한 공사 정보만 받는다. */
export type DepotStatusProject = Pick<ConstructionProject, "depotIds" | "status">;

export function isDepotOperational(depotId: string, projects: readonly DepotStatusProject[]) {
  return !projects.some((project) => project.depotIds.includes(depotId) && project.status !== "operating");
}
