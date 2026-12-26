import { convert, convertAll } from './convert.js';
import { HeicifyError, type OutputFormat } from './types.js';

export interface Options {
  blob: Blob;
  /** Default: `'image/png'`. GIF is not supported. */
  toType?: string;
  quality?: number;
  /** Return an array with every picture in the file. */
  multiple?: true;
}

/** Works like the `heic2any` package, with the same options. */
export default async function heic2any({
  blob,
  toType = 'image/png',
  quality,
  multiple,
}: Options): Promise<Blob | Blob[]> {
  const to = /^image\/(jpeg|jpg|png|webp)$/.exec(toType)?.[1] as OutputFormat | undefined;
  if (!to) throw new HeicifyError('UNSUPPORTED_FORMAT', `heicify cannot write ${toType}.`);
  return multiple ? convertAll(blob, { to, quality }) : convert(blob, { to, quality });
}
