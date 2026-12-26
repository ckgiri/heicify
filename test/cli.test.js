import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { expectFlag, open, photoUrl } from './tools.js';

const program = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
let home;
before(async () => {
  home = await mkdtemp(join(tmpdir(), 'heicify-'));
  for (const name of ['flag', 'album']) await copyFile(photoUrl(name), join(home, `${name}.heic`));
});
after(() => rm(home, { recursive: true, force: true }));

const heicify = (...args) =>
  new Promise((resolve) => {
    execFile(process.execPath, [program, ...args], { cwd: home }, (error, stdout, stderr) => {
      resolve({ code: error?.code ?? 0, stdout, stderr });
    });
  });

test('converts a photo, and replaces a file only with --force', async () => {
  assert.equal((await heicify('flag.heic')).code, 0);
  const target = join(home, 'flag.jpg');
  expectFlag(await open(await readFile(target)));
  await writeFile(target, 'precious');
  const second = await heicify('flag.heic');
  assert.equal(second.code, 1);
  assert.match(second.stderr, /already exists/);
  assert.equal(await readFile(target, 'utf8'), 'precious');
  assert.equal((await heicify('flag.heic', '-f')).code, 0);
  expectFlag(await open(await readFile(target)));
});

test('converts a folder with all pictures', async () => {
  const { code, stderr } = await heicify('.', '-a', '-t', 'png', '-o', 'new/png');
  assert.equal(code, 0, stderr);
  assert.deepEqual((await readdir(join(home, 'new/png'))).sort(), [
    'album-1.png',
    'album-2.png',
    'album-3.png',
    'flag.png',
  ]);
});

test('continues after a photo that fails', async () => {
  await writeFile(join(home, 'broken.txt'), 'text');
  const { code, stdout, stderr } = await heicify('gone.heic', 'broken.txt', 'flag.heic', '-o', 'rest');
  assert.equal(code, 1);
  assert.match(stderr, /gone\.heic[^]*broken\.txt: The input is not a HEIC/);
  assert.match(stdout, /flag\.heic -> /);
});

test('explains itself', async () => {
  assert.match((await heicify('-h')).stdout, /^Usage/);
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal((await heicify('-v')).stdout.trim(), version);
  const wrong = [[], ['--what'], ['flag.heic', '-t', 'gif'], ['flag.heic', '-q', '0'], ['flag.heic', '--out=']];
  for (const args of wrong) assert.equal((await heicify(...args)).code, 2, args.join(' '));
});
