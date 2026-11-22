import { defineConfig } from "vite";

/** Windows·Linux 모두 같은 조각으로 나뉘도록 모듈 경로 구분자를 통일한다. */
function normalizeModuleId(id: string) {
  return id.replace(/\\/g, "/");
}

export default defineConfig({
  server: {
    port: 5173,
  },
  build: {
    // 생성 데이터(src/data/worldPopKorea2020.ts, 약 3.2MB)는 시작할 때 그대로 쓰는 한 덩어리라
    // Vite 기본 500kB 경고 기준을 넘는 것이 정상이다. 데이터를 줄이거나 나누지 않고 기준만 데이터 크기에 맞춘다.
    chunkSizeWarningLimit: 3300,
    rollupOptions: {
      output: {
        // 시작할 때 그대로 쓰는 모듈이라 지연 로딩으로 바꾸지 않는다. 대신 생성 데이터와 지도 라이브러리,
        // 나머지 외부 패키지를 따로 묶어 첫 청크(앱 코드)가 작아지게 한다.
        manualChunks(id) {
          const moduleId = normalizeModuleId(id);
          if (moduleId.includes("/src/data/worldPopKorea2020.ts")) return "worldpop-data";
          if (moduleId.includes("/node_modules/leaflet/")) return "leaflet-vendor";
          if (moduleId.includes("/node_modules/")) return "vendor";
          return undefined;
        },
      },
    },
  },
});
