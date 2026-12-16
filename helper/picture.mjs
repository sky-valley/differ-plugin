// Just enough of PNG to look at a browser's screenshot: 8 bits a channel, RGB
// or RGBA, not interlaced, which is what Chrome writes.
import { inflateSync } from 'node:zlib';

export function readPNG(bytes) {
  let width = 0, height = 0, channels = 0;
  const data = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8);
    if (type === 'IHDR') {
      width = bytes.readUInt32BE(at + 8); height = bytes.readUInt32BE(at + 12);
      channels = { 2: 3, 6: 4 }[bytes[at + 17]];
      if (bytes[at + 16] !== 8 || !channels || bytes[at + 20]) throw new Error('Not a PNG of the kind a screenshot is.');
    } else if (type === 'IDAT') data.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  if (!channels) throw new Error('Not a PNG.');
  const raw = inflateSync(Buffer.concat(data)), stride = width * channels, pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = y * (stride + 1) + 1, out = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[out + x - channels] : 0, b = y ? pixels[out + x - stride] : 0, c = x >= channels && y ? pixels[out + x - stride - channels] : 0;
      let guess = 0;
      if (filter === 1) guess = a;
      else if (filter === 2) guess = b;
      else if (filter === 3) guess = (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      pixels[out + x] = (raw[line + x] + guess) & 255;
    }
  }
  return { width, height, channels, pixels };
}

// The share of a picture that is its most common colour: 1 when it is flat.
export function flatness({ width, height, channels, pixels }) {
  const counts = new Map();
  let most = 0;
  for (let at = 0; at < pixels.length; at += channels) {
    const colour = pixels[at] << 16 | pixels[at + 1] << 8 | pixels[at + 2], count = (counts.get(colour) ?? 0) + 1;
    counts.set(colour, count);
    if (count > most) most = count;
  }
  return most / (width * height);
}

// How many pixels plainly changed from one picture to the next: by a quarter
// of the way from black to white at least, so a shade is not counted.
export function changed(a, b) {
  if (a.width !== b.width || a.height !== b.height) return Math.max(a.width * a.height, b.width * b.height);
  let count = 0;
  for (let i = 0, j = 0; i < a.pixels.length; i += a.channels, j += b.channels) {
    const by = 0.299 * Math.abs(a.pixels[i] - b.pixels[j]) + 0.587 * Math.abs(a.pixels[i + 1] - b.pixels[j + 1]) + 0.114 * Math.abs(a.pixels[i + 2] - b.pixels[j + 2]);
    if (by >= 25) count++;
  }
  return count;
}
