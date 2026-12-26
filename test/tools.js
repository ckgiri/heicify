import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

export const COLORS = {
  orange: [230, 120, 20, 255],
  teal: [20, 150, 140, 255],
  purple: [120, 40, 170, 255],
  gray: [200, 200, 200, 255],
};

export const photoUrl = (name) => new URL(`fixtures/${name}.heic`, import.meta.url);
export const photo = (name) => readFileSync(photoUrl(name));

export async function open(output) {
  const bytes = Buffer.from(output instanceof Blob ? await output.arrayBuffer() : output);
  return bytes.subarray(1, 4).equals(Buffer.from('PNG')) ? PNG.sync.read(bytes) : jpeg.decode(bytes);
}

export function expectColor({ width, data }, x, y, color) {
  const pixel = [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
  const wanted = COLORS[color] ?? color;
  assert.ok(
    pixel.every((value, i) => Math.abs(value - wanted[i]) <= 5),
    `(${x}, ${y}) is ${pixel} and should be ${wanted}`,
  );
}

/** The picture has three stripes on the left and one color on the right. */
export function expectFlag(image) {
  assert.deepEqual([image.width, image.height], [160, 96]);
  expectColor(image, 40, 16, 'orange');
  expectColor(image, 40, 48, 'teal');
  expectColor(image, 40, 80, 'purple');
  expectColor(image, 120, 48, 'gray');
}
