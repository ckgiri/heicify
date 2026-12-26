#!/usr/bin/env node
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { parseArgs } from 'node:util';
import { convert, convertAll } from './convert.js';

const HELP = `Usage: heicify <photos or folders...> [options]

Converts HEIC and HEIF photos to JPG or PNG, next to the originals.
From a folder, it takes every .heic, .heif and .hif file, without subfolders.

Options:
  -t, --to <format>     jpg or png (default: jpg)
  -q, --quality <n>     JPG quality from 1 to 100 (default: 92)
  -o, --out <folder>    where to write the results
  -a, --all             convert all pictures of each file, numbered from 1
  -f, --force           replace files that exist
  -v, --version         show the version
  -h, --help            show this help
`;

class UsageError extends Error {}

async function expandFolders(paths: string[]): Promise<string[]> {
  const lists = paths.map(async (path) => {
    const info = await stat(path).catch(() => undefined);
    if (!info?.isDirectory()) return [path];
    const names = await readdir(path);
    return names
      .filter((name) => /\.(hei[cf]|hif)$/i.test(name))
      .sort()
      .map((name) => join(path, name));
  });
  return (await Promise.all(lists)).flat();
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        to: { type: 'string', short: 't', default: 'jpg' },
        quality: { type: 'string', short: 'q', default: '92' },
        out: { type: 'string', short: 'o' },
        all: { type: 'boolean', short: 'a' },
        force: { type: 'boolean', short: 'f' },
        version: { type: 'boolean', short: 'v' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

/** Gives the exit code: 0 when every photo was converted, otherwise 1. */
async function run(): Promise<number> {
  const { values, positionals } = readArguments();
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.version) {
    const manifest = await readFile(new URL('../package.json', import.meta.url), 'utf8');
    console.log((JSON.parse(manifest) as { version: string }).version);
    return 0;
  }
  const { to, out } = values;
  if (to !== 'jpg' && to !== 'jpeg' && to !== 'png') throw new UsageError(`--to must be jpg or png, not "${to}".`);
  const quality = Number(values.quality) / 100;
  if (!(quality >= 0.01 && quality <= 1)) throw new UsageError('--quality must be a number from 1 to 100.');
  // An unset shell variable gives an empty value, which would write to the current folder.
  if (out?.trim() === '') throw new UsageError('--out needs a folder.');
  if (positionals.length === 0) throw new UsageError(`Name at least one photo or folder.\n\n${HELP}`);

  const photos = await expandFolders(positionals);
  if (photos.length === 0) {
    console.error('There are no HEIC photos in that folder.');
    return 1;
  }
  if (out) await mkdir(out, { recursive: true });

  let failed = 0;
  for (const photo of photos) {
    try {
      const input = await readFile(photo);
      const results = values.all ? await convertAll(input, { to, quality }) : [await convert(input, { to, quality })];
      for (const [i, result] of results.entries()) {
        const number = results.length > 1 ? `-${i + 1}` : '';
        const target = join(out ?? dirname(photo), `${parse(photo).name}${number}.${to === 'png' ? 'png' : 'jpg'}`);
        const bytes = new Uint8Array(await result.arrayBuffer());
        await writeFile(target, bytes, { flag: values.force ? 'w' : 'wx' });
        console.log(`${photo} -> ${target}`);
      }
    } catch (error) {
      failed++;
      const { code, path, message } = error as NodeJS.ErrnoException;
      console.error(`${photo}: ${code === 'EEXIST' ? `${path} already exists. Add --force to replace it.` : message}`);
    }
  }
  return failed > 0 ? 1 : 0;
}

try {
  process.exitCode = await run();
} catch (error) {
  console.error(`heicify: ${(error as Error).message}`);
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
