# heicify

Convert HEIC and HEIF photos to JPG, PNG or WebP, and keep their colors.

[![npm version](https://img.shields.io/npm/v/heicify?color=cb3837&logo=npm)](https://www.npmjs.com/package/heicify)
[![CI](https://github.com/ckgiri/heicify/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/heicify/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

iPhones save photos as HEIC with Display P3 colors. Chrome and Firefox cannot open HEIC, and a converter that drops the color profile makes the photo look dull. heicify copies the profile into the JPG or PNG. It runs in browsers, in Node.js and on the command line, and it uploads nothing.

```sh
npm install heicify
```

## In the browser

```js
import { convert, isHeic } from 'heicify';

async function prepareUpload(file) {
  return (await isHeic(file)) ? convert(file, { quality: 0.85 }) : file;
}
```

`photo.heic` becomes a `File` called `photo.jpg`.

The decoder is about 720 kB gzipped and loads with the first HEIC photo. Browsers that open HEIC themselves, such as Safari, don't load it.

## In Node.js

```js
import { readFile, writeFile } from 'node:fs/promises';
import { convert } from 'heicify';

const png = await convert(await readFile('photo.heic'), { to: 'png' });
await writeFile('photo.png', png.stream());
```

Node.js 20 or newer is needed. Nothing is compiled during installation.

## On the command line

```sh
npx heicify photo.heic
npx heicify ./camera --out ./jpg --quality 80
npx heicify album.heic --all --to png
```

Files that exist are not replaced without `--force`.

## Functions

| Function                      | Returns                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `convert(photo, options?)`    | The main picture: a renamed `File` for a `File`, otherwise a `Blob`             |
| `convertAll(photo, options?)` | A `Blob` for every picture in the file                                          |
| `decode(photo, options?)`     | `{ width, height, data, profile }` with RGBA pixels and the ICC profile, if any |
| `decodeAll(photo, options?)`  | The same for every picture in the file                                          |
| `isHeic(photo)`               | `true` for HEIC and HEIF, checked by content                                    |

All of them return promises. `photo` can be a `File`, `Blob`, `ArrayBuffer`, typed array or `Buffer`.

### Options

| Option      | Default     | Meaning                                                           |
| ----------- | ----------- | ----------------------------------------------------------------- |
| `to`        | `'jpeg'`    | `'jpeg'`, `'jpg'`, `'png'`, or `'webp'` in browsers that write it |
| `quality`   | `0.92`      | 0 to 1, for JPEG and WebP                                         |
| `maxPixels` | `268435456` | Larger pictures are refused                                       |
| `native`    | `true`      | `convert` uses the browser's own decoder when there is one        |

### Errors

A failed conversion throws a `HeicifyError`. Its `code` is one of these:

- `NOT_HEIC`: the input is another kind of file. Some files named `.heic` are really JPEGs.
- `DECODE_FAILED`: the file is damaged or uses an unsupported feature.
- `TOO_LARGE`: the picture is over `maxPixels`, or over the limit of the browser or format.
- `UNSUPPORTED_FORMAT`: the output format is unknown or not available here.
- `ENCODE_FAILED`: the browser could not write the output.

## Replacing heic2any or heic-convert

Both have a version with the same options:

```js
import heic2any from 'heicify/heic2any';
import convert from 'heicify/heic-convert';
```

`heicify/heic2any` cannot write GIF. `heicify/heic-convert` returns a `Uint8Array`, which is not always a Node.js `Buffer`.

## Details

- **Color:** JPG and PNG files get the photo's ICC profile. With the browser's own decoder, colors are converted to sRGB instead. WebP files get no profile, so Display P3 photos look less vivid in WebP.
- **Metadata:** date, camera and GPS position are not copied. The rotation is applied to the picture.
- **Transparency:** PNG keeps it. JPG gets a white background.
- **Speed:** a photo with 12 megapixels takes about 3 seconds to decode and 6 seconds in total in Node.js, measured on one desktop computer. That time blocks the thread, so use a Web Worker or worker thread to keep a page or server responsive.
- **Content Security Policy:** `script-src` needs `'wasm-unsafe-eval'`.
- **Not supported:** AVIF files, and HEIF image sequences that have no still picture.

## License

[MIT](LICENSE). The decoder is [libheif](https://github.com/strukturag/libheif), installed as the separate package [libheif-js](https://github.com/catdad-experiments/libheif-js) under LGPL-3.0. HEIC uses the HEVC codec, which has patents in some countries.
