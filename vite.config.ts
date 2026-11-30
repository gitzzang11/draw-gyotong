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
          // 시·도 지역 경계 조각은 게임이 필요할 때만 동적으로 불러오므로 묶지 않는다.
          if (moduleId.includes("/src/data/regions/chunk-")) return undefined;
          if (moduleId.includes("/node_modules/leaflet/")) return "leaflet-vendor";
          // 노선도 화면은 처음 열 때 불러온다(main.ts ensureDiagramDialog). 배치·SVG 그리기 코드가
          // 첫 청크에 섞이지 않도록 세 모듈을 한 이름으로 묶어 둔다.
          if (
            moduleId.includes("/src/diagram/schematicDialogController.ts") ||
            moduleId.includes("/src/diagram/schematicLayout.ts") ||
            moduleId.includes("/src/diagram/schematicRender.ts")
          ) return "schematic-diagram";
          // 묶음에 넣은 모듈이 함께 쓰는 모듈까지 이 청크로 끌어오면, 첫 화면도 그 청크를 정적으로
          // 불러와 지연 로딩이 풀린다. 첫 화면과 노선도가 함께 쓰는 모듈은 여기서 먼저 떼어 둔다
          // (노선도 컨트롤러에 새 공용 모듈을 더하면 이 목록에도 넣어야 한다).
          if (
            moduleId.includes("/src/diagramCanvasUnit.ts") ||
            moduleId.includes("/src/map/mapPalette.ts") ||
            moduleId.includes("/src/shareBundle.ts") ||
            moduleId.includes("/src/ui/displayFormatters.ts") ||
            moduleId.includes("/src/ui/fileDownload.ts") ||
            moduleId.includes("/src/ui/inspectorMarkup.ts") ||
            moduleId.includes("/src/ui/metroDiagramStateOwner.ts")
          ) return "app-core";
          if (moduleId.includes("/node_modules/")) return "vendor";
          return undefined;
        },
      },
    },
  },
});
