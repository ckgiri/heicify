// Converts the test photos in Chromium, Firefox and WebKit, from a page with a strict Content Security Policy.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';

const root = new URL('..', import.meta.url);
const bundle = await build({
  stdin: { contents: `export * from 'heicify';`, resolveDir: process.cwd() },
  bundle: true,
  minify: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  outdir: '/',
  entryNames: 'heicify',
  write: false,
});
const scripts = Object.fromEntries(
  bundle.outputFiles.map((file) => [file.path.replace(/^.*[\\/]/, '/'), file.contents]),
);
for (const [path, bytes] of Object.entries(scripts)) console.log(path, gzipSync(bytes).length, 'bytes gzipped');

const server = createServer(async ({ url }, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'");
  if (scripts[url]) response.setHeader('Content-Type', 'text/javascript').end(scripts[url]);
  else if (/^\/\w+\.heic$/.test(url)) response.end(await readFile(new URL(`test/fixtures${url}`, root)));
  else response.setHeader('Content-Type', 'text/html').end('<!doctype html>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

/** Runs in the page. Gives a list of problems. */
async function testPage() {
  const { convert, convertAll } = await import('/heicify.js');
  const problems = [];
  const load = async (name) => (await fetch(`/${name}.heic`)).blob();
  const check = (what, actual, wanted) => {
    const close = [wanted]
      .flat()
      .every((value, i) => value === [actual].flat()[i] || Math.abs(value - [actual].flat()[i]) <= 8);
    if (!close) problems.push(`${what}: ${actual} instead of ${wanted}`);
  };
  const pixel = async (blob, x, y) => {
    const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(x, y, 1, 1).data];
  };
  const checkFlag = async (what, blob) => {
    check(what, await pixel(blob, 40, 16), [230, 120, 20, 255]);
    check(what, await pixel(blob, 40, 80), [120, 40, 170, 255]);
    check(what, await pixel(blob, 120, 48), [200, 200, 200, 255]);
  };
  const holds = async (blob, text) => new TextDecoder('latin1').decode(await blob.arrayBuffer()).split(text).length - 1;

  const flag = await load('flag');
  const file = await convert(new File([flag], 'photo.heic'));
  check('name', file.name, 'photo.jpg');
  await checkFlag('jpeg', file);
  await checkFlag('png', await convert(flag, { to: 'png' }));
  await checkFlag('turned', await convert(await load('turned')));
  const profile = await load('profile');
  const [jpeg, png] = [await convert(profile, { native: false }), await convert(profile, { native: false, to: 'png' })];
  check('profiles in jpeg', await holds(jpeg, 'ICC_PROFILE'), 1);
  check('profiles in png', await holds(png, 'iCCP'), 1);
  check('sRGB marks in png', await holds(png, 'sRGB\0'), 0);
  await checkFlag('jpeg with profile', jpeg);
  await checkFlag('png with profile', png);
  const glass = await load('glass');
  check('white', await pixel(await convert(glass), 120, 48), [255, 255, 255, 255]);
  check('clear', (await pixel(await convert(glass, { to: 'png' }), 120, 48))[3], 0);
  check('album', (await convertAll(await load('album'))).length, 3);
  const webp = await convert(flag, { to: 'webp' }).then(
    (blob) => blob.type,
    (error) => error.code,
  );
  if (webp !== 'image/webp' && webp !== 'UNSUPPORTED_FORMAT') problems.push(`webp: ${webp}`);

  // An older browser without OffscreenCanvas, and a browser that decodes HEIC itself.
  const { OffscreenCanvas, createImageBitmap: decodeImage } = window;
  window.OffscreenCanvas = undefined;
  const old = await convert(flag, { native: false });
  window.OffscreenCanvas = OffscreenCanvas;
  await checkFlag('without OffscreenCanvas', old);
  window.createImageBitmap = () => decodeImage(png);
  const native = await convert(glass);
  window.createImageBitmap = decodeImage;
  await checkFlag('native', native);
  return { problems, webp };
}

const run = async (type) => {
  const browser = await type.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const { problems, webp } = await page.evaluate(testPage);
    if (problems.length > 0) throw new Error(problems.join('\n'));
    console.log(`${type.name()} ${browser.version()}: passed (webp: ${webp})`);
  } catch (error) {
    console.error(`${type.name()}: FAILED\n${error.message}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
};
await Promise.all([chromium, firefox, webkit].map(run));
server.close();
