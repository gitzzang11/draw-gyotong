/** 문자열을 파일로 내려받는다(다운로드 앵커를 눌렀다가 URL을 정리한다). */
export function downloadTextFile(filename: string, contents: string, mimeType: string) {
  const blob = new Blob([contents], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 파일 이름에 쓸 수 없는 문자를 지운다. */
export function safeFilename(value: string) {
  return (value || "draw-gyotong").replace(/[\\/:*?"<>|]+/g, "-").trim();
}
