import test from 'node:test';
import assert from 'node:assert/strict';
import { weightWarnings } from '../helper/weight.mjs';

const KiB = 1024, MiB = 1024 * KiB;
const file = (path, bytes, text) => ({ path, bytes: bytes ?? Buffer.byteLength(text ?? ''), text });
const page = (path, text) => file(path, undefined, text);
const codes = files => weightWarnings(files).map(w => w.code);
const one = (files, code) => weightWarnings(files).find(w => w.code === code);

test('a light, self-contained, readable bit gets no warning', () => {
  assert.deepEqual(weightWarnings([
    page('index.html', '<link rel="stylesheet" href="styles.css"><script type="module" src="game.js"></script><a href="https://example.com/about">about</a>'),
    page('preview.html', '<img src="assets/cover.webp" data-differ-open>'),
    page('styles.css', 'body { background: url(assets/cover.webp); }\n'),
    page('game.js', 'import { step } from "./step.js";\nconst api = "https://example.com/not-loaded";\n'),
    file('assets/cover.webp', 90 * KiB),
    file('assets/theme.mp3', 400 * KiB),
    file('assets/face.woff2', 30 * KiB),
  ]), []);
});

test('the whole bit is weighed against 2 MiB and 5 MiB', () => {
  const pages = [page('index.html', ''), page('preview.html', '')];
  const parts = n => Array.from({ length: n }, (_, i) => file(`assets/part${i}.webp`, 500 * KiB));
  assert.deepEqual(codes([...pages, ...parts(4)]), [], 'just under 2 MiB');
  const heavy = one([...pages, ...parts(5)], 'heavy_bit');
  assert.equal(heavy.bytes, 5 * 500 * KiB);
  assert.match(heavy.action, /under 2 MiB/);
  assert.match(one([...pages, ...parts(11)], 'heavy_bit').action, /Over 5 MiB/);
});

test('the preview is weighed by what it and its scripts and styles name, not by the whole bit', () => {
  const files = [
    page('index.html', '<script src="game.js"></script><video src="assets/intro.mp4"></video>'),
    page('preview.html', '<link rel="stylesheet" href="preview.css"><script src="preview.js"></script>'),
    page('preview.css', '.card { background: url(assets/card.jpg); }'),
    page('preview.js', 'new Image().src = "assets/sprites.webp";'),
    page('game.js', '// the open bit only'),
    file('assets/card.jpg', 300 * KiB),
    file('assets/sprites.webp', 300 * KiB),
    file('assets/intro.mp4', 900 * KiB),
  ];
  const heavy = one(files, 'heavy_preview');
  assert.ok(heavy, 'a preview that loads 600 KiB is told');
  assert.ok(heavy.bytes > 600 * KiB && heavy.bytes < 610 * KiB, 'the open bit\'s video is not counted');
  assert.deepEqual(heavy.files.slice(0, 2).sort(), ['assets/card.jpg', 'assets/sprites.webp']);
  const lighter = files.map(f => f.path === 'assets/sprites.webp' ? file(f.path, 100 * KiB) : f);
  assert.equal(one(lighter, 'heavy_preview'), undefined, '400 KiB is fine');
  const linked = files.map(f => f.path === 'preview.html' ? page('preview.html', '<a data-differ-open href="index.html">open</a>') : f);
  assert.equal(one(linked, 'heavy_preview'), undefined, 'naming index.html does not pull the open bit into the preview');
});

test('files of the wrong kind or size are named one by one', () => {
  const found = weightWarnings([
    page('index.html', ''), page('preview.html', ''),
    file('assets/photo.png', 600 * KiB), file('assets/art.webp', 600 * KiB), file('assets/small.png', 500 * KiB),
    file('assets/hit.wav', 40 * KiB), file('assets/face.ttf', 300 * KiB), file('assets/icons.ttf', 20 * KiB),
    file('assets/loop.mp3', 1.5 * MiB), file('vendor/model.wasm', 1.2 * MiB), file('assets/words.txt', 900 * KiB, 'a\n'),
  ]);
  assert.deepEqual(found.filter(w => w.path).map(w => [w.code, w.path]), [
    ['large_image', 'assets/photo.png'], ['large_image', 'assets/art.webp'],
    ['wav_audio', 'assets/hit.wav'], ['unsubset_font', 'assets/face.ttf'],
    ['large_file', 'assets/loop.mp3'], ['large_file', 'vendor/model.wasm'],
  ]);
  assert.match(found.find(w => w.path === 'assets/loop.mp3').action, /Shorten/);
  assert.match(found.find(w => w.path === 'vendor/model.wasm').action, /never in the preview/);
});

test('a picture or font inlined as base64 is told, a small icon is not', () => {
  const font = `@font-face { src: url(data:font/ttf;base64,${'A'.repeat(40 * KiB)}); }`;
  const icon = `<img src="data:image/png;base64,${'A'.repeat(2 * KiB)}">`;
  const found = weightWarnings([page('index.html', `<style>${font}</style>${icon}`), page('preview.html', icon)]);
  assert.deepEqual(found.map(w => [w.code, w.path]), [['inline_base64', 'index.html']]);
  assert.ok(found[0].bytes >= 40 * KiB);
});

test('what loads from another site is told with its hosts; a link or a string is not', () => {
  const found = weightWarnings([
    page('index.html', '<script src="https://cdn.example/three.js"></script><link rel="stylesheet" href="//fonts.example/css"><a href="https://example.com">me</a>'),
    page('preview.html', '<img src="assets/a.webp">'),
    page('styles.css', '@import "https://fonts.example/face.css";\n.a { background: url("https://img.example/a.png"); }'),
    page('app.js', 'import confetti from "https://esm.example/confetti";\nconst m = await import("https://esm.example/more");\nconst link = "https://example.com/share";'),
    file('assets/a.webp', 10 * KiB),
  ]).filter(w => w.code === 'outside_request');
  assert.deepEqual(found.map(w => [w.path, w.hosts]), [
    ['index.html', ['cdn.example', 'fonts.example']],
    ['styles.css', ['fonts.example', 'img.example']],
    ['app.js', ['esm.example']],
  ]);
});

test('minified code of the bit\'s own is told; a vendored library and short files are not', () => {
  const minified = 'var a=1;'.repeat(5000);
  const readable = 'const a = 1;\n'.repeat(5000);
  assert.deepEqual(weightWarnings([
    page('index.html', ''), page('preview.html', ''),
    page('app.js', minified), page('readable.js', readable), page('vendor/three.module.min.js', minified), page('tiny.js', 'var a=1;'.repeat(100)),
  ]).map(w => [w.code, w.path]), [['minified_source', 'app.js']]);
});
