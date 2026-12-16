import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { readPNG, flatness, changed } from '../helper/picture.mjs';

// A PNG written the long way round, each line with the filter asked for, so
// reading one back proves every filter is undone.
function png(width, height, channels, pixels, filters) {
  const stride = width * channels, lines = [];
  const at = (x, y) => x < 0 || y < 0 ? 0 : pixels[y * stride + x];
  for (let y = 0; y < height; y++) {
    const filter = filters[y % filters.length], line = Buffer.alloc(stride + 1);
    line[0] = filter;
    for (let x = 0; x < stride; x++) {
      const a = at(x - channels, y), b = at(x, y - 1), c = x < channels ? 0 : at(x - channels, y - 1);
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      line[x + 1] = (at(x, y) - guess) & 255;
    }
    lines.push(line);
  }
  const chunk = (type, data) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type, 4, 'latin1'); return Buffer.concat([head, data, Buffer.alloc(4)]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = channels === 4 ? 6 : 2;
  const data = deflateSync(Buffer.concat(lines));
  // Two IDAT chunks: a reader has to join them before inflating.
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', data.subarray(0, 5)), chunk('IDAT', data.subarray(5)), chunk('IEND', Buffer.alloc(0))]);
}
const noise = (width, height, channels) => Buffer.from({ length: width * height * channels }, (_, i) => (i * 73 + (i >> 3) * 19) & 255);

test('a PNG is read back to its pixels through every line filter, with and without alpha', () => {
  for (const channels of [3, 4]) {
    const pixels = noise(7, 10, channels);
    const picture = readPNG(png(7, 10, channels, pixels, [0, 1, 2, 3, 4]));
    assert.equal(picture.width, 7); assert.equal(picture.height, 10); assert.equal(picture.channels, channels);
    assert.deepEqual(Buffer.from(picture.pixels), pixels);
  }
  const palette = png(2, 2, 3, noise(2, 2, 3), [0]); palette[25] = 3;
  assert.throws(() => readPNG(palette), /PNG/, 'a kind of PNG a screenshot never is says so, and is not misread');
});

test('a flat picture is all one colour; one mark on it is not', () => {
  const ground = Buffer.alloc(40 * 50 * 4, 0x33);
  assert.equal(flatness(readPNG(png(40, 50, 4, ground, [1]))), 1);
  const marked = Buffer.from(ground);
  for (let i = 0; i < 20; i++) marked[(25 * 40 + 10 + i) * 4] = 0xff;
  assert.equal(flatness(readPNG(png(40, 50, 4, marked, [4]))), 1980 / 2000);
});

test('two pictures differ by the pixels that plainly changed, not by a shade', () => {
  const before = Buffer.alloc(30 * 30 * 3, 100), faint = Buffer.from(before), plain = Buffer.from(before);
  for (let i = 0; i < 90; i++) faint[i * 3] = 110;
  for (let i = 0; i < 12; i++) plain[i * 3 + 1] = 250;
  const read = pixels => readPNG(png(30, 30, 3, pixels, [2]));
  assert.equal(changed(read(before), read(before)), 0);
  assert.equal(changed(read(before), read(faint)), 0, 'a shade on a busy machine is not motion');
  assert.equal(changed(read(before), read(plain)), 12);
  assert.equal(changed(read(before), readPNG(png(30, 31, 3, Buffer.alloc(30 * 31 * 3, 100), [0]))), 30 * 31, 'pictures of two sizes are different pictures');
});
