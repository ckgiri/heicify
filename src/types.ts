/** A `File`, `Blob`, `ArrayBuffer`, typed array or Node.js `Buffer`. */
export type HeicSource = Blob | ArrayBuffer | ArrayBufferView;

/** `'jpg'` and `'jpeg'` are the same. Only browsers can write `'webp'`, and not all of them. */
export type OutputFormat = 'jpeg' | 'jpg' | 'png' | 'webp';

export interface DecodeOptions {
  /** Refuse larger pictures before decoding them. Default: 268435456 (2^28). */
  maxPixels?: number;
}

export interface ConvertOptions extends DecodeOptions {
  /** Default: `'jpeg'`. */
  to?: OutputFormat;
  /** From 0 to 1, for JPEG and WebP. Default: 0.92. */
  quality?: number;
  /** Use the browser's own HEIC decoder when it has one, as Safari does. Default: true. Only for `convert`. */
  native?: boolean;
}

export interface DecodedPicture {
  width: number;
  height: number;
  /** Red, green, blue and alpha bytes, row by row. */
  data: Uint8ClampedArray<ArrayBuffer>;
  /** The ICC color profile that the pixels are in. Undefined means sRGB. */
  profile: Uint8Array | undefined;
}

export type HeicifyErrorCode =
  /** The input is another kind of file. */
  | 'NOT_HEIC'
  /** The file is damaged or uses a feature that the decoder lacks. */
  | 'DECODE_FAILED'
  /** The picture is over `maxPixels`, or over the limit of the browser or the output format. */
  | 'TOO_LARGE'
  /** The output format is unknown, or this environment cannot write it. */
  | 'UNSUPPORTED_FORMAT'
  /** Writing the output failed. */
  | 'ENCODE_FAILED';

export class HeicifyError extends Error {
  override readonly name = 'HeicifyError';

  constructor(
    readonly code: HeicifyErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export type OutputType = 'image/jpeg' | 'image/png' | 'image/webp';

/** What each platform provides. */
export interface Platform {
  encode(picture: DecodedPicture, type: OutputType, quality: number): Promise<Uint8Array<ArrayBuffer>>;
  /** Converts without heicify's decoder. Gives undefined when that is not possible. */
  convertNatively(
    file: Blob,
    type: OutputType,
    quality: number,
    maxPixels: number,
  ): Promise<Uint8Array<ArrayBuffer> | undefined>;
}
