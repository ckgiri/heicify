import { platform } from '#platform';
import { isBlob, isHeic } from './container.js';
import { decode, DEFAULT_MAX_PIXELS, mapPictures } from './decoder.js';
import { addToJpeg, addToPng } from './profile.js';
import {
  HeicifyError,
  type ConvertOptions,
  type DecodedPicture,
  type HeicSource,
  type OutputFormat,
  type OutputType,
} from './types.js';

const TYPES = new Map<OutputFormat, OutputType>([
  ['jpeg', 'image/jpeg'],
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
]);
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function readOptions({ to = 'jpeg', quality = 0.92 }: ConvertOptions): { type: OutputType; quality: number } {
  const type = TYPES.get(to);
  if (!type) throw new HeicifyError('UNSUPPORTED_FORMAT', `"${to}" is not an output format. Use jpeg, png or webp.`);
  if (typeof quality !== 'number' || !(quality >= 0 && quality <= 1)) {
    throw new RangeError('heicify: quality must be a number from 0 to 1.');
  }
  return { type, quality };
}

/** Puts the picture on white, because JPEG has no transparency. */
function removeAlpha({ data }: DecodedPicture): void {
  for (let alpha = 3; alpha < data.length; alpha += 4) {
    const opacity = data[alpha]! / 255;
    if (opacity === 1) continue;
    for (let i = alpha - 3; i < alpha; i++) data[i] = data[i]! * opacity + 255 * (1 - opacity);
    data[alpha] = 255;
  }
}

async function encode(picture: DecodedPicture, type: OutputType, quality: number): Promise<Blob> {
  if (type === 'image/jpeg') removeAlpha(picture);
  let bytes = await platform.encode(picture, type, quality);
  if (picture.profile && type === 'image/jpeg') bytes = addToJpeg(bytes, picture.profile);
  if (picture.profile && type === 'image/png') bytes = await addToPng(bytes, picture.profile);
  return new Blob([bytes], { type });
}

/**
 * Converts a HEIC or HEIF photo. A file with several pictures gives its main one.
 * For a `File` the result is a `File` too, and `photo.heic` becomes `photo.jpg`.
 */
export async function convert(source: File, options?: ConvertOptions): Promise<File>;
export async function convert(source: HeicSource, options?: ConvertOptions): Promise<Blob>;
export async function convert(source: HeicSource, options: ConvertOptions = {}): Promise<Blob> {
  const { type, quality } = readOptions(options);
  const { maxPixels = DEFAULT_MAX_PIXELS, native = true } = options;
  let result: Blob | undefined;
  // Browsers decode other images as well, so make sure that this is a HEIC file.
  if (native && isBlob(source) && (await isHeic(source))) {
    const bytes = await platform.convertNatively(source, type, quality, maxPixels);
    if (bytes) result = new Blob([bytes], { type });
  }
  result ??= await encode(await decode(source, { maxPixels }), type, quality);
  if (typeof File === 'undefined' || !(source instanceof File)) return result;
  const name = `${source.name.replace(/\.(hei[cf]|hif)$/i, '')}.${EXTENSIONS[type]}`;
  return new File([result], name, { type, lastModified: source.lastModified });
}

/** Converts every picture in the file, in file order. */
export async function convertAll(source: HeicSource, options: ConvertOptions = {}): Promise<Blob[]> {
  const { type, quality } = readOptions(options);
  return mapPictures(source, options, (picture) => encode(picture, type, quality));
}
