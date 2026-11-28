/**
 * 노선도 내보내기의 비율 계산.
 *
 * 미리보기·PNG·SVG가 같은 상자를 쓰도록 화면과 무관한 순수 계산만 둔다. "screen"은 지금
 * 캔버스 비율을 그대로 쓰고, 나머지는 인쇄·공유에 익숙한 고정 비율이다.
 */
export type DiagramExportFormat = "png" | "svg" | "json";
export type DiagramExportRatio = "screen" | "wide" | "square" | "a3";

export type DiagramBox = { x: number; y: number; width: number; height: number };

const ratioAspects: Record<Exclude<DiagramExportRatio, "screen">, number> = {
  wide: 16 / 9,
  square: 1,
  // A3 가로(420 × 297mm)
  a3: 420 / 297,
};

export function diagramExportAspect(ratio: DiagramExportRatio, screenWidth: number, screenHeight: number) {
  if (ratio !== "screen") return ratioAspects[ratio];
  return screenWidth > 0 && screenHeight > 0 ? screenWidth / screenHeight : ratioAspects.wide;
}

/** 긴 변 1920px(화면 그대로) 또는 인쇄 해상도(A3 300dpi)로 픽셀 크기를 정한다. */
export function diagramExportPixelSize(ratio: DiagramExportRatio, screenWidth: number, screenHeight: number) {
  const aspect = diagramExportAspect(ratio, screenWidth, screenHeight);
  if (ratio === "wide") return { width: 1920, height: 1080 };
  if (ratio === "square") return { width: 1600, height: 1600 };
  if (ratio === "a3") return { width: 3508, height: 2480 };
  return aspect >= 1
    ? { width: 1920, height: Math.max(1, Math.round(1920 / aspect)) }
    : { width: Math.max(1, Math.round(1920 * aspect)), height: 1920 };
}

/** 범례 항목 폭(노선 기호 24 + 이름 글자 폭 + 간격)과 줄바꿈을 화면 밖 미리보기와 같게 계산한다. */
export function layoutExportLegendRows<T extends { name: string; status?: string }>(items: readonly T[], width: number) {
  const rows: T[][] = [];
  let row: T[] = [];
  let cursor = 0;
  for (const item of items) {
    const drawnName = `${item.name}${item.status === "building" ? " (공사 중)" : ""}`;
    const itemWidth = 34 + Array.from(drawnName).length * 15 + 28;
    if (row.length > 0 && cursor + itemWidth > width) {
      rows.push(row);
      row = [];
      cursor = 0;
    }
    row.push(item);
    cursor += itemWidth;
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/** 내용 상자를 잘라 내지 않고 목표 비율만큼 바깥으로 넓힌다(가운데 정렬). */
export function fitDiagramBoxToAspect(box: DiagramBox, aspect: number): DiagramBox {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : ratioAspects.wide;
  if (box.width / box.height > safeAspect) {
    const height = box.width / safeAspect;
    return { ...box, y: box.y - (height - box.height) / 2, height };
  }
  const width = box.height * safeAspect;
  return { ...box, x: box.x - (width - box.width) / 2, width };
}
