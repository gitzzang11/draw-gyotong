export type FileSaveResult = { location: string };
export type FileShareResult = { shared: boolean; canceled?: boolean; location?: string };

/** Android Share 플러그인은 사용자가 시트를 닫으면 "Share canceled"로 거절한다. 실패가 아니다. */
export function isShareCancellation(error: unknown) {
  if (error && typeof error === "object" && "name" in error && error.name === "AbortError") return true;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /share\s*cancel/i.test(message);
}

/** 웹은 내려받기, 네이티브 앱은 사용자가 찾을 수 있는 Documents 폴더를 쓴다. */
export function fileSaveDestination(platform: string, filename: string) {
  return platform === "web"
    ? { mode: "download" as const, path: filename, location: "다운로드 폴더" }
    : { mode: "filesystem" as const, path: `DrawGyotong/${filename}`, location: `Documents/DrawGyotong/${filename}` };
}

/** 공유는 네이티브에서만 앱 캐시에 임시 파일을 만든 뒤 Android 공유 시트를 연다. */
export function fileShareDestination(platform: string, filename: string) {
  return platform === "web"
    ? { mode: "web" as const, path: filename }
    : { mode: "cache" as const, path: `DrawGyotong/${filename}` };
}

/** 웹 다운로드 앵커(네이티브 앱에서는 쓰지 않는다). */
export function downloadBlobFile(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 앱의 모든 파일 저장이 지나는 길. 네이티브는 Filesystem, 웹은 다운로드 앵커다. */
export async function saveBlobFile(filename: string, blob: Blob): Promise<FileSaveResult> {
  const platform = await nativePlatform();
  const destination = fileSaveDestination(platform, filename);
  if (destination.mode === "download") {
    downloadBlobFile(filename, blob);
    return { location: destination.location };
  }
  const [{ Filesystem, Directory }, uri] = await Promise.all([
    import("@capacitor/filesystem"),
    blobToBase64(blob),
  ]);
  if (platform === "android") {
    const permission = await Filesystem.checkPermissions();
    if (permission.publicStorage !== "granted") {
      const requested = await Filesystem.requestPermissions();
      if (requested.publicStorage !== "granted") throw new Error("파일 저장 권한이 없습니다.");
    }
  }
  await Filesystem.writeFile({
    path: destination.path,
    data: uri,
    directory: Directory.Documents,
    recursive: true,
  });
  return { location: destination.location };
}

export async function saveTextFile(filename: string, contents: string, mimeType: string) {
  return saveBlobFile(filename, new Blob([contents], { type: `${mimeType};charset=utf-8` }));
}

/**
 * 기기가 파일 공유를 지원하면 공유 시트를 연다. 지원하지 않으면 shared=false를 돌려주고,
 * 부르는 쪽이 저장 경로로 내려받게 한다. 네이티브는 앱 캐시에 임시 파일을 쓴다.
 */
export async function shareBlobFile(filename: string, blob: Blob, mimeType: string): Promise<FileShareResult> {
  const platform = await nativePlatform();
  const destination = fileShareDestination(platform, filename);
  if (destination.mode === "cache") {
    const [{ Filesystem, Directory }, { Share }, data] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
      blobToBase64(blob),
    ]);
    await Filesystem.writeFile({
      path: destination.path,
      data,
      directory: Directory.Cache,
      recursive: true,
    });
    const { uri } = await Filesystem.getUri({ path: destination.path, directory: Directory.Cache });
    try {
      await Share.share({ title: filename, url: uri, dialogTitle: filename });
      return { shared: true };
    } catch (error) {
      if (isShareCancellation(error)) return { shared: true, canceled: true };
      throw new Error("공유를 열지 못했습니다.");
    }
  }
  if (typeof File === "undefined" || typeof navigator === "undefined") return { shared: false };
  const file = new File([blob], filename, { type: mimeType });
  const navigatorWithShare = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; title?: string }) => Promise<void>;
  };
  if (!navigatorWithShare.share || !navigatorWithShare.canShare?.({ files: [file] })) return { shared: false };
  try {
    await navigatorWithShare.share({ files: [file], title: filename });
    return { shared: true };
  } catch (error) {
    // 사용자가 공유 시트를 닫은 것은 실패가 아니다. 그 밖의 오류는 저장 경로로 넘긴다.
    if (isShareCancellation(error)) return { shared: true, canceled: true };
    return { shared: false };
  }
}

async function nativePlatform() {
  if (typeof window === "undefined") return "web";
  const { Capacitor } = await import("@capacitor/core");
  return Capacitor.isNativePlatform() ? Capacitor.getPlatform() : "web";
}

async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

/** 파일 이름에 쓸 수 없는 문자를 지운다. */
export function safeFilename(value: string) {
  return (value || "draw-gyotong").replace(/[\\/:*?"<>|]+/g, "-").trim();
}
