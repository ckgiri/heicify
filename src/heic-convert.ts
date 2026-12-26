import { readBytes } from './container.js';
import { convert, convertAll } from './convert.js';
import type { HeicSource } from './types.js';

export interface Options {
  buffer: HeicSource;
  format: 'JPEG' | 'PNG';
  quality?: number;
}

const translate = ({ format, quality }: Options) => ({ to: format === 'PNG' ? 'png' : 'jpeg', quality }) as const;

/** Works like the `heic-convert` package, with the same options. */
async function heicConvert(options: Options): Promise<Uint8Array> {
  return readBytes(await convert(options.buffer, translate(options)));
}

/** Gives one object with a `convert` function for each picture. All are converted right away. */
heicConvert.all = async (options: Options): Promise<{ convert: () => Promise<Uint8Array> }[]> => {
  const blobs = await convertAll(options.buffer, translate(options));
  return blobs.map((blob) => ({ convert: () => readBytes(blob) }));
};

export default heicConvert;
