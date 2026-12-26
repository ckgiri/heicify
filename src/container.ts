import type { HeicSource } from './types.js';

export const isBlob = (source: unknown): source is Blob => typeof Blob !== 'undefined' && source instanceof Blob;

export async function readBytes(source: HeicSource): Promise<Uint8Array> {
  if (isBlob(source)) return new Uint8Array(await source.arrayBuffer());
  if (ArrayBuffer.isView(source)) return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  // Unlike instanceof, this also accepts buffers from an iframe or another realm.
  if (Object.prototype.toString.call(source) === '[object ArrayBuffer]') return new Uint8Array(source);
  throw new TypeError('heicify: the input must be a File, Blob, ArrayBuffer or typed array.');
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const name = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/** Checks the brands that a HEIF file lists at its start. */
export function looksLikeHeic(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || name(bytes, 4) !== 'ftyp') return false;
  const end = Math.min(viewOf(bytes).getUint32(0), bytes.length);
  const brands = [name(bytes, 8)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(name(bytes, at));
  if (brands.some((brand) => /^he[iv][cxms]$/.test(brand))) return true;
  // Any HEIF file can say "mif1", and AVIF files do as well.
  return brands.includes('mif1') && !brands.some((brand) => /^avi[fs]$/.test(brand));
}

/** Tells whether a file is HEIC or HEIF from its content. Names and MIME types are often missing or wrong. */
export async function isHeic(source: HeicSource): Promise<boolean> {
  return looksLikeHeic(await readBytes(isBlob(source) ? source.slice(0, 512) : source));
}

/** Finds boxes of a type inside a part of the file. Stops at the first box that is broken. */
function* findBoxes(bytes: Uint8Array, type: string, start: number, end: number): Generator<[number, number]> {
  const view = viewOf(bytes);
  for (let at = start; at + 8 <= end;) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1 && at + 16 <= end) {
      size = Number(view.getBigUint64(at + 8));
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header || at + size > end) return;
    if (name(bytes, at + 4) === type) yield [at + header, at + size];
    at += size;
  }
}

/**
 * Finds the ICC profile, which the decoder does not pass on. Phones store Display P3 this way, and without the
 * profile their photos look dull. All pictures of one photo share it, so the first is used.
 */
export function findProfile(bytes: Uint8Array): Uint8Array | undefined {
  for (const [meta, metaEnd] of findBoxes(bytes, 'meta', 0, bytes.length)) {
    for (const [iprp, iprpEnd] of findBoxes(bytes, 'iprp', meta + 4, metaEnd)) {
      for (const [ipco, ipcoEnd] of findBoxes(bytes, 'ipco', iprp, iprpEnd)) {
        for (const [colr, end] of findBoxes(bytes, 'colr', ipco, ipcoEnd)) {
          // An ICC profile has a 128 byte header and says "acsp" at byte 36.
          const isIcc =
            /^(prof|rICC)$/.test(name(bytes, colr)) && end - colr > 132 && name(bytes, colr + 40) === 'acsp';
          if (isIcc) return bytes.slice(colr + 4, end);
        }
      }
    }
  }
  return undefined;
}
