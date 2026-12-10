import { describe, expect, it } from "vitest";
import type { ConstructionPlan } from "../src/domain/constructionTypes";
import { directBuildCost, landCompensationShare, landPriceIndex, planLandIndexOn, segmentCostWithLand } from "../src/domain/landCost";

const plan = (cityId: ConstructionPlan["cityId"], announcement?: { landIndex: number }) => ({ cityId, announcement });

describe("땅값 지수와 토지 비용", () => {
  it("토지보상 비중은 동북선 사례 보상비 ÷ 총사업비(서울시 예산서)와 맞는다", () => {
    expect(landCompensationShare).toBeCloseTo(112887 / 1436060, 3);
  });

  it("게임 시작일 지수는 1이고 서울은 1년에 2025년 서울 지가변동률 4.02%만큼 오른다", () => {
    expect(landPriceIndex("seoul", 0)).toBe(1);
    expect(landPriceIndex("seoul", 365)).toBeCloseTo(1.0402, 6);
  });

  it("고시하지 않은 계획의 토지 비용은 시간이 지나면 오른다", () => {
    const early = segmentCostWithLand(6000, planLandIndexOn(plan("seoul"), 0));
    const later = segmentCostWithLand(6000, planLandIndexOn(plan("seoul"), 730));
    expect(later).toBeGreaterThan(early);
    expect(later).toBeCloseTo(6000 * (1 + landCompensationShare * 1.0402 ** 2), 6);
  });

  it("고시한 계획은 고시 시점 지수에 고정되어 이후 땅값이 올라도 비용이 같다", () => {
    const announced = plan("seoul", { landIndex: landPriceIndex("seoul", 100) });
    const atAnnouncement = segmentCostWithLand(6000, planLandIndexOn(announced, 100));
    const afterRise = segmentCostWithLand(6000, planLandIndexOn(announced, 465));
    expect(afterRise).toBe(atAnnouncement);
    expect(segmentCostWithLand(6000, planLandIndexOn(plan("seoul"), 465))).toBeGreaterThan(afterRise);
  });

  it("직접 건설은 건설하는 날의 땅값으로 토지 비용을 더하고, 늦게 지을수록 비싸다", () => {
    expect(directBuildCost(6000, "seoul", 0)).toBeCloseTo(6000 * (1 + 0.0786), 6);
    expect(directBuildCost(6000, "seoul", 730)).toBeCloseTo(6000 * (1 + 0.0786 * 1.0402 ** 2), 6);
    expect(directBuildCost(6000, "seoul", 730)).toBeGreaterThan(directBuildCost(6000, "seoul", 0));
  });

  it("지방 도시는 서울보다 땅값 상승이 완만하다", () => {
    expect(landPriceIndex("busan", 365)).toBeLessThan(landPriceIndex("seoul", 365));
  });
});
