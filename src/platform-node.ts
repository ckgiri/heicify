import { encode as encodePng } from 'fast-png';
import jpeg from 'jpeg-js';
import { HeicifyError, type DecodedPicture, type Platform } from './types.js';

const JPEG_MAX_SIDE = 65535;

/** Leaves out the alpha bytes when every pixel is opaque, which makes the PNG smaller. */
function toPng({ width, height, data }: DecodedPicture): Uint8Array {
  let opaque = true;
  for (let i = 3; i < data.length && opaque; i += 4) opaque = data[i] === 255;
  if (!opaque) return encodePng({ width, height, data, channels: 4 });
  const rgb = new Uint8Array(width * height * 3);
  for (let from = 0, to = 0; from < data.length; from += 4) {
    rgb[to++] = data[from]!;
    rgb[to++] = data[from + 1]!;
    rgb[to++] = data[from + 2]!;
  }
  return encodePng({ width, height, data: rgb, channels: 3 });
}

export const platform: Platform = {
  async encode(picture, type, quality) {
    if (type === 'image/webp') {
      throw new HeicifyError('UNSUPPORTED_FORMAT', 'Node.js cannot write WebP with heicify. Use jpeg or png.');
    }
    if (type === 'image/png') return new Uint8Array(toPng(picture));
    const { width, height, data } = picture;
    if (Math.max(width, height) > JPEG_MAX_SIDE) {
      throw new HeicifyError('TOO_LARGE', `JPEG files can have at most ${JPEG_MAX_SIDE} pixels per side.`);
    }
    return new Uint8Array(jpeg.encode({ width, height, data }, Math.max(1, Math.round(quality * 100))).data);
  },

  async convertNatively() {
    return undefined;
  },
};
