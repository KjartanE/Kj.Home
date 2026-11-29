/**
 * Text inside PNG files, so a saved image carries the view it shows. Chunks follow the PNG
 * specification: length, type, data, CRC-32 of type and data. The text goes in an iTXt chunk
 * (UTF-8, uncompressed) just before IEND.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function chunkType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
}

function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && SIGNATURE.every((byte, i) => bytes[i] === byte);
}

/** Each chunk's offset and type, in order. */
function chunks(bytes: Uint8Array): { offset: number; type: string; length: number }[] {
  const out: { offset: number; type: string; length: number }[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = u32(bytes, offset);
    out.push({ offset, type: chunkType(bytes, offset), length });
    offset += 12 + length;
  }
  return out;
}

/** The PNG with `text` stored under `keyword` in an iTXt chunk before IEND. */
export function withPngText(png: Uint8Array, keyword: string, text: string): Uint8Array {
  if (!isPng(png)) throw new Error("not a PNG");
  const end = chunks(png).find((chunk) => chunk.type === "IEND");
  if (!end) throw new Error("PNG has no IEND chunk");
  const encoder = new TextEncoder();
  const key = encoder.encode(keyword);
  const body = encoder.encode(text);
  // keyword \0, compression flag 0, method 0, empty language tag \0, empty translated keyword \0, text.
  const data = new Uint8Array(key.length + 5 + body.length);
  data.set(key, 0);
  data.set(body, key.length + 5);
  const typed = new Uint8Array(4 + data.length);
  typed.set(encoder.encode("iTXt"), 0);
  typed.set(data, 4);
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(typed, 4);
  view.setUint32(8 + data.length, crc32(typed));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, end.offset), 0);
  out.set(chunk, end.offset);
  out.set(png.subarray(end.offset), end.offset + chunk.length);
  return out;
}

/** The text stored under `keyword` in an uncompressed iTXt chunk, or null. */
export function readPngText(png: Uint8Array, keyword: string): string | null {
  if (!isPng(png)) return null;
  const decoder = new TextDecoder();
  for (const { offset, type, length } of chunks(png)) {
    if (type !== "iTXt") continue;
    const data = png.subarray(offset + 8, offset + 8 + length);
    const keyEnd = data.indexOf(0);
    if (keyEnd < 0 || decoder.decode(data.subarray(0, keyEnd)) !== keyword) continue;
    if (data[keyEnd + 1] !== 0) return null; // compressed text isn't written here
    const languageEnd = data.indexOf(0, keyEnd + 3);
    const translatedEnd = data.indexOf(0, languageEnd + 1);
    return decoder.decode(data.subarray(translatedEnd + 1));
  }
  return null;
}
