import type { LibHeif } from 'libheif-js/libheif-wasm/libheif-bundle.mjs';
import { findProfile, looksLikeHeic, readBytes } from './container.js';
import { HeicifyError, type DecodedPicture, type DecodeOptions, type HeicSource } from './types.js';

export const DEFAULT_MAX_PIXELS = 2 ** 28;

let loading: Promise<LibHeif> | undefined;

/** The decoder is large, so it loads with the first photo. */
async function loadLibrary(): Promise<LibHeif> {
  loading ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then((module) => module.default());
  try {
    return await loading;
  } catch (error) {
    loading = undefined; // a failed download can be tried again
    throw error;
  }
}

export function assertSize(width: number, height: number, maxPixels: number): void {
  if (width * height <= maxPixels) return;
  throw new HeicifyError('TOO_LARGE', `The picture has ${width} x ${height} pixels, and the limit is ${maxPixels}.`);
}

/** Turns the decoder's error objects into exceptions. */
function expectResult<T extends object>(result: T | { code: unknown; message: string } | null | undefined): T {
  if (result && !('code' in result)) return result as T;
  const reason = result && 'message' in result ? `: ${result.message}` : '.';
  throw new HeicifyError('DECODE_FAILED', `The photo could not be decoded${reason}`);
}

/** One open file in the decoder's memory. */
class HeicFile {
  readonly #lib: LibHeif;
  readonly #context: object;
  readonly #profile: Uint8Array | undefined;

  constructor(lib: LibHeif, bytes: Uint8Array) {
    this.#lib = lib;
    this.#profile = findProfile(bytes);
    const context = lib.heif_context_alloc();
    if (!context) throw new HeicifyError('DECODE_FAILED', 'The decoder is out of memory.');
    this.#context = context;
    const status = lib.heif_context_read_from_memory(context, bytes);
    if (status.code !== lib.heif_error_Ok) {
      this.close();
      expectResult(status);
    }
  }

  close(): void {
    this.#lib.heif_context_free(this.#context);
  }

  openPrimary(): object {
    return expectResult(this.#lib.heif_js_context_get_primary_image_handle(this.#context));
  }

  get ids(): number[] {
    return expectResult(this.#lib.heif_js_context_get_list_of_top_level_image_IDs(this.#context));
  }

  open(id: number): object {
    return expectResult(this.#lib.heif_js_context_get_image_handle(this.#context, id));
  }

  /** Decodes a picture and releases its handle. */
  async read(handle: object, maxPixels: number): Promise<DecodedPicture> {
    const lib = this.#lib;
    try {
      assertSize(lib.heif_image_handle_get_width(handle), lib.heif_image_handle_get_height(handle), maxPixels);
      const { image, channels } = expectResult(
        await lib.heif_js_decode_image2(handle, lib.heif_colorspace_RGB, lib.heif_chroma_interleaved_RGBA),
      );
      try {
        const plane = channels.find((channel) => channel.id === lib.heif_channel_interleaved);
        if (!plane) throw new HeicifyError('DECODE_FAILED', 'The photo has no colors.');
        const { width, height, stride } = plane;
        const data = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) {
          // The decoder can leave unused bytes at the end of a row.
          data.set(plane.data.subarray(y * stride, y * stride + width * 4), y * width * 4);
        }
        return { width, height, data, profile: this.#profile };
      } finally {
        lib.heif_image_release(image);
      }
    } finally {
      lib.heif_image_handle_release(handle);
    }
  }
}

/** Opens a file, runs `work` on it and always closes it. */
async function withFile<T>(source: HeicSource, work: (file: HeicFile) => Promise<T>): Promise<T> {
  const bytes = await readBytes(source);
  if (!looksLikeHeic(bytes)) throw new HeicifyError('NOT_HEIC', 'The input is not a HEIC or HEIF photo.');
  const lib = await loadLibrary();
  let file: HeicFile | undefined;
  try {
    file = new HeicFile(lib, bytes);
    return await work(file);
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError) && !/^(Aborted|OOM)/.test(String((error as Error)?.message))) {
      throw error;
    }
    // The decoder stopped in the middle of its work. Its memory can be broken, so the next photo gets a new one.
    file = undefined;
    loading = undefined;
    throw new HeicifyError('DECODE_FAILED', 'The decoder crashed on this photo.', { cause: error });
  } finally {
    file?.close();
  }
}

/** Decodes the main picture to pixels. */
export function decode(source: HeicSource, options: DecodeOptions = {}): Promise<DecodedPicture> {
  const { maxPixels = DEFAULT_MAX_PIXELS } = options;
  return withFile(source, (file) => file.read(file.openPrimary(), maxPixels));
}

/** Decodes every picture and hands each to `use`, one at a time to save memory. */
export function mapPictures<T>(
  source: HeicSource,
  { maxPixels = DEFAULT_MAX_PIXELS }: DecodeOptions,
  use: (picture: DecodedPicture) => T | Promise<T>,
): Promise<T[]> {
  return withFile(source, async (file) => {
    const results: T[] = [];
    for (const id of file.ids) results.push(await use(await file.read(file.open(id), maxPixels)));
    return results;
  });
}

/** Decodes every picture in the file to pixels, in file order. */
export function decodeAll(source: HeicSource, options: DecodeOptions = {}): Promise<DecodedPicture[]> {
  return mapPictures(source, options, (picture) => picture);
}
