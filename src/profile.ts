/** Adds an ICC color profile to a finished JPEG or PNG file. */

function join(parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));
const uint32 = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const readUint32 = (bytes: Uint8Array, at: number) =>
  ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;

const JPEG_ID = 'ICC_PROFILE\0';
/** A segment holds 65533 bytes, and 14 of them are the name and the part number. */
const JPEG_PART = 65533 - 14;

export function addToJpeg(file: Uint8Array, profile: Uint8Array): Uint8Array<ArrayBuffer> {
  const count = Math.ceil(profile.length / JPEG_PART);
  if (count > 255) return new Uint8Array(file);
  const segments = Array.from({ length: count }, (_, i) => {
    const part = profile.subarray(i * JPEG_PART, (i + 1) * JPEG_PART);
    const size = part.length + 16;
    return join([[0xff, 0xe2, size >> 8, size & 255], ascii(JPEG_ID), [i + 1, count], part]);
  });
  const kept: Uint8Array[] = [];
  let at = 2;
  // Goes through the "application" segments at the start. Some browsers put their own profile there.
  while (file[at] === 0xff && file[at + 1]! >= 0xe0 && file[at + 1]! <= 0xef) {
    const end = at + 2 + ((file[at + 2]! << 8) | file[at + 3]!);
    if (file[at + 1] !== 0xe2) kept.push(file.subarray(at, end));
    at = end;
  }
  return join([file.subarray(0, 2), ...kept, ...segments, file.subarray(at)]);
}

function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return ~crc >>> 0;
}

/** Chunks that describe colors. A file must not have two answers. */
const COLOR_CHUNKS = new Set(['iCCP', 'sRGB', 'gAMA', 'cHRM', 'cICP']);

export async function addToPng(file: Uint8Array, profile: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([new Uint8Array(profile)]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const body = join([ascii('iCCPICC profile\0\0'), compressed]);
  const chunk = join([uint32(body.length - 4), body, uint32(crc32(body))]);
  const parts: Uint8Array[] = [file.subarray(0, 8)];
  for (let at = 8; at + 12 <= file.length;) {
    const end = at + 12 + readUint32(file, at);
    const type = String.fromCharCode(...file.subarray(at + 4, at + 8));
    if (!COLOR_CHUNKS.has(type)) parts.push(file.subarray(at, end));
    if (type === 'IHDR') parts.push(chunk);
    at = end;
  }
  return join(parts);
}
