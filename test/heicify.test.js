import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { convert, convertAll, decode, decodeAll, HeicifyError, isHeic } from 'heicify';
import heic2any from 'heicify/heic2any';
import heicConvert from 'heicify/heic-convert';
import { expectColor, expectFlag, open, photo } from './tools.js';

const withCode = (code) => (error) => error instanceof HeicifyError && error.code === code;

describe('convert', () => {
  test('writes JPEG, and PNG when asked', async () => {
    const jpeg = await convert(photo('flag'));
    assert.equal(jpeg.type, 'image/jpeg');
    expectFlag(await open(jpeg));
    const png = await convert(photo('flag'), { to: 'png' });
    assert.equal(png.type, 'image/png');
    expectFlag(await open(png));
    assert.equal((await convert(photo('flag'), { to: 'jpg' })).type, 'image/jpeg');
  });

  test('PNG holds exactly the decoded pixels', async () => {
    for (const name of ['flag', 'glass', 'profile']) {
      const { data } = await decode(photo(name));
      const png = await open(await convert(photo(name), { to: 'png' }));
      assert.ok(png.data.equals(Buffer.from(data)), name);
    }
  });

  test('takes Blob, ArrayBuffer and views', async () => {
    const bytes = photo('flag');
    const inside = Buffer.concat([Buffer.alloc(5), bytes, Buffer.alloc(9)]).subarray(5, 5 + bytes.length);
    const copy = new Uint8Array(bytes);
    for (const source of [new Blob([bytes]), copy.buffer, copy, inside, new DataView(copy.buffer)]) {
      expectFlag(await open(await convert(source)));
    }
    for (const source of ['flag.heic', null, undefined, {}]) await assert.rejects(convert(source), TypeError);
  });

  test('renames a File', async () => {
    const rename = async (name, to) => (await convert(new File([photo('flag')], name), { to })).name;
    assert.equal(await rename('IMG_0001.HEIC', 'jpeg'), 'IMG_0001.jpg');
    assert.equal(await rename('a.b.heif', 'png'), 'a.b.png');
    assert.equal(await rename('noname', 'jpg'), 'noname.jpg');
    const file = await convert(new File([photo('flag')], 'x.heic', { lastModified: 5 }));
    assert.ok(file instanceof File && file.lastModified === 5 && file.type === 'image/jpeg');
  });

  test('turns pictures upright', async () => {
    expectFlag(await open(await convert(photo('turned'))));
  });

  test('keeps transparency in PNG, and puts JPEG on white', async () => {
    const png = await open(await convert(photo('glass'), { to: 'png' }));
    assert.equal(png.data[(48 * 160 + 120) * 4 + 3], 0);
    expectColor(png, 40, 16, 'orange');
    const jpeg = await open(await convert(photo('glass')));
    expectColor(jpeg, 120, 48, [255, 255, 255, 255]);
    expectColor(jpeg, 40, 16, 'orange');
  });

  test('uses the main picture, and convertAll takes every picture', async () => {
    expectColor(await open(await convert(photo('album'))), 30, 30, 'teal');
    const all = await Promise.all((await convertAll(photo('album'))).map(open));
    assert.deepEqual(
      all.map(({ width }) => width),
      [64, 80, 96],
    );
    ['orange', 'teal', 'purple'].forEach((color, i) => expectColor(all[i], 30, 30, color));
    assert.equal((await decodeAll(photo('album'))).length, 3);
  });

  test('quality changes the size', async () => {
    const [low, high] = [await convert(photo('flag'), { quality: 0 }), await convert(photo('flag'), { quality: 1 })];
    assert.ok(low.size < high.size);
    for (const quality of [-1, 80, NaN, '0.5']) await assert.rejects(convert(photo('flag'), { quality }), RangeError);
  });
});

describe('color profile', () => {
  test('is copied to JPEG and PNG byte for byte', async () => {
    const { profile } = await decode(photo('profile'));
    assert.equal(Buffer.from(profile).toString('latin1', 36, 40), 'acsp');

    const jpeg = Buffer.from(await (await convert(photo('profile'))).arrayBuffer());
    const at = jpeg.indexOf('ICC_PROFILE\0');
    assert.deepEqual([...jpeg.subarray(at + 12, at + 14)], [1, 1]);
    assert.ok(jpeg.subarray(at + 14, at + 14 + profile.length).equals(profile));
    assert.equal(jpeg.readUInt16BE(at - 2), profile.length + 16);

    const png = Buffer.from(await (await convert(photo('profile'), { to: 'png' })).arrayBuffer());
    const chunk = png.indexOf('iCCP');
    assert.equal(chunk, 37, 'right after the header chunk');
    const body = png.subarray(chunk + 4, chunk + 4 + png.readUInt32BE(chunk - 4));
    assert.ok(inflateSync(body.subarray(body.indexOf(0) + 2)).equals(Buffer.from(profile)));
    expectFlag(await open(png));
  });

  test('is not made up when the photo has none', async () => {
    assert.equal((await decode(photo('flag'))).profile, undefined);
    assert.equal(Buffer.from(await (await convert(photo('flag'))).arrayBuffer()).indexOf('ICC_PROFILE'), -1);
  });
});

describe('problems', () => {
  test('have a code', async () => {
    const flag = photo('flag');
    await assert.rejects(convert(Buffer.from('this is not a photo')), withCode('NOT_HEIC'));
    await assert.rejects(convert(new Blob([])), withCode('NOT_HEIC'));
    await assert.rejects(convert(flag.subarray(0, 200)), withCode('DECODE_FAILED'));
    await assert.rejects(convert(flag, { maxPixels: 15000 }), withCode('TOO_LARGE'));
    await assert.rejects(decodeAll(flag, { maxPixels: 15000 }), withCode('TOO_LARGE'));
    await assert.rejects(convert(flag, { to: 'webp' }), withCode('UNSUPPORTED_FORMAT'));
    await assert.rejects(convert(flag, { to: 'bmp' }), withCode('UNSUPPORTED_FORMAT'));
  });

  test('damaged photos never give another kind of error, or harm the next photo', async () => {
    const source = photo('profile');
    let failed = 0;
    for (let at = 8; at < source.length; at += 9) {
      const damaged = Buffer.from(source);
      damaged.fill(0xee, at, Math.min(at + 3, source.length));
      await convert(damaged).catch((error) => {
        assert.ok(error instanceof HeicifyError, `byte ${at}: ${String(error).slice(0, 200)}`);
        failed++;
      });
    }
    assert.ok(failed > 5);
    expectFlag(await open(await convert(photo('flag'))));
  });

  test('many photos at once', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => convert(photo('turned'))));
    for (const result of results) expectFlag(await open(result));
  });
});

test('isHeic', async () => {
  const file = (...brands) => {
    const box = Buffer.from(`....ftyp${brands[0]}....${brands.join('')}`);
    box.writeUInt32BE(box.length);
    return box;
  };
  assert.equal(await isHeic(photo('flag')), true);
  assert.equal(await isHeic(new Blob([photo('flag')])), true);
  assert.equal(await isHeic(file('heix')), true);
  assert.equal(await isHeic(file('mif1', 'hevc')), true);
  assert.equal(await isHeic(file('mif1')), true);
  assert.equal(await isHeic(file('avif', 'mif1')), false);
  assert.equal(await isHeic(file('mp42', 'isom')), false);
  assert.equal(await isHeic(Buffer.from('\xff\xd8\xff\xe0 a JPEG photo', 'latin1')), false);
});

test('heicify/heic2any', async () => {
  const blob = new Blob([photo('flag')]);
  const png = await heic2any({ blob });
  assert.equal(png.type, 'image/png');
  expectFlag(await open(png));
  assert.equal((await heic2any({ blob, toType: 'image/jpeg', quality: 0.3 })).type, 'image/jpeg');
  assert.equal((await heic2any({ blob: new Blob([photo('album')]), multiple: true })).length, 3);
  await assert.rejects(heic2any({ blob, toType: 'image/gif' }), withCode('UNSUPPORTED_FORMAT'));
});

test('heicify/heic-convert', async () => {
  expectFlag(await open(await heicConvert({ buffer: photo('flag'), format: 'JPEG', quality: 1 })));
  const images = await heicConvert.all({ buffer: photo('album'), format: 'PNG' });
  assert.equal(images.length, 3);
  expectColor(await open(await images[2].convert()), 5, 5, 'purple');
});
