/**
 * 노선도 PNG 안에 공유 데이터(공유 JSON 묶음)를 넣고 읽는다.
 * PNG 표준 텍스트 조각(iTXt, zlib 압축)에 넣으므로 이미지는 어떤 뷰어에서도 그대로 열리고,
 * 이 이미지만 다시 불러오면 노선도 배치·계획을 가져올 수 있다(별도 SVG·JSON 파일이 필요 없다).
 * 메신저 등이 이미지를 다시 압축하면 이 조각이 지워질 수 있으므로, 공유는 "파일로" 보내야 한다.
 */

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** iTXt 조각의 키워드. 다른 프로그램의 텍스트 조각과 구분한다. */
export const SHARE_PNG_KEYWORD = "draw-gyotong-share";

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function isPng(bytes: Uint8Array) {
  return bytes.length >= 8 && PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  // 이 파일의 바이트는 모두 일반 ArrayBuffer 위에 있다(SharedArrayBuffer를 쓰지 않는다).
  const output = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(output).arrayBuffer());
}

/** PNG 바이트의 IEND 앞에 공유 데이터 iTXt 조각을 넣은 새 PNG를 돌려준다(이미 있던 같은 키워드 조각은 뺀다). */
export async function embedShareInPng(png: Uint8Array, json: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!isPng(png)) throw new Error("PNG 이미지가 아니어서 공유 데이터를 넣지 못했습니다.");
  const encoder = new TextEncoder();
  const compressed = await transform(encoder.encode(json), new CompressionStream("deflate"));
  // iTXt: 키워드 \0 · 압축 여부(1) · 압축 방식(0=zlib) · 언어 \0 · 번역 키워드 \0 · 본문
  const header = encoder.encode(`${SHARE_PNG_KEYWORD}\0`);
  const data = new Uint8Array(header.length + 4 + compressed.length);
  data.set(header, 0);
  data.set([1, 0, 0, 0], header.length);
  data.set(compressed, header.length + 4);
  const chunk = makeChunk("iTXt", data);

  const kept: Uint8Array[] = [png.subarray(0, 8)];
  for (const item of readChunks(png)) {
    if (item.type === "IEND") kept.push(chunk);
    if (item.type === "iTXt" && keywordOf(item.data) === SHARE_PNG_KEYWORD) continue;
    kept.push(item.raw);
  }
  const total = kept.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of kept) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** PNG에 들어 있는 공유 데이터(JSON 문자열). 없으면 null. */
export async function readShareFromPng(png: Uint8Array): Promise<string | null> {
  if (!isPng(png)) return null;
  for (const item of readChunks(png)) {
    if (item.type !== "iTXt" || keywordOf(item.data) !== SHARE_PNG_KEYWORD) continue;
    const data = item.data;
    let index = SHARE_PNG_KEYWORD.length + 1;
    const compressedFlag = data[index];
    index += 2;
    // 언어 태그와 번역 키워드는 각각 \0으로 끝난다.
    for (let skip = 0; skip < 2; skip += 1) {
      while (index < data.length && data[index] !== 0) index += 1;
      index += 1;
    }
    const body = data.subarray(index);
    const text = compressedFlag === 1 ? await transform(body, new DecompressionStream("deflate")) : body;
    return new TextDecoder().decode(text);
  }
  return null;
}

function makeChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  const typeBytes = new TextEncoder().encode(type);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

function* readChunks(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > png.length) throw new Error("PNG 이미지가 손상되어 읽을 수 없습니다.");
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    yield { type, data: png.subarray(offset + 8, offset + 8 + length), raw: png.subarray(offset, end) };
    offset = end;
    if (type === "IEND") return;
  }
}

function keywordOf(data: Uint8Array) {
  const end = data.indexOf(0);
  return end < 0 ? "" : new TextDecoder("latin1").decode(data.subarray(0, end));
}
