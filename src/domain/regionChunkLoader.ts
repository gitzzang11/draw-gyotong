import type { RegionChunk, RegionProvinceId } from "../data/regions/index.ts";

/**
 * 시·도 조각을 불러오는 함수. 게임은 조각 파일을 동적 import로 받는다.
 * 시험은 네트워크 실패를 흉내 내기 위해 이 로더를 바꿔 끼울 수 있다.
 */
export type RegionChunkLoader = (province: RegionProvinceId) => Promise<{ default: RegionChunk }>;

const chunkLoaders: Record<RegionProvinceId, () => Promise<{ default: RegionChunk }>> = {
  seoul: () => import("../data/regions/chunk-seoul.ts"),
  jeonnam: () => import("../data/regions/chunk-jeonnam.ts"),
  busan: () => import("../data/regions/chunk-busan.ts"),
  daegu: () => import("../data/regions/chunk-daegu.ts"),
  incheon: () => import("../data/regions/chunk-incheon.ts"),
  daejeon: () => import("../data/regions/chunk-daejeon.ts"),
  ulsan: () => import("../data/regions/chunk-ulsan.ts"),
  sejong: () => import("../data/regions/chunk-sejong.ts"),
  gyeonggi: () => import("../data/regions/chunk-gyeonggi.ts"),
  chungbuk: () => import("../data/regions/chunk-chungbuk.ts"),
  chungnam: () => import("../data/regions/chunk-chungnam.ts"),
  gyeongbuk: () => import("../data/regions/chunk-gyeongbuk.ts"),
  gyeongnam: () => import("../data/regions/chunk-gyeongnam.ts"),
  jeju: () => import("../data/regions/chunk-jeju.ts"),
  gangwon: () => import("../data/regions/chunk-gangwon.ts"),
  jeonbuk: () => import("../data/regions/chunk-jeonbuk.ts"),
};

let overrideLoader: RegionChunkLoader | null = null;

export function loadRegionChunk(province: RegionProvinceId): Promise<{ default: RegionChunk }> {
  return overrideLoader ? overrideLoader(province) : chunkLoaders[province]();
}

/** 시험용. null을 주면 원래 로더로 돌아간다. */
export function setRegionChunkLoaderForTest(loader: RegionChunkLoader | null): void {
  overrideLoader = loader;
}
