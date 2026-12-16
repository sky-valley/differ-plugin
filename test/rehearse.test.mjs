import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { findChrome, launch } from '../helper/chrome.mjs';
import { readPNG } from '../helper/picture.mjs';
import { pace, rehearse, sdkFile, slowdown } from '../helper/rehearse.mjs';
import { fakeSkills } from './fake-skills.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = join(repo, 'plugins/differ/scripts/differ.cjs');
const run = promisify(execFile);
const browser = findChrome();
const skip = browser ? false : 'no Chrome, Chromium, Edge or Brave is installed to rehearse in';
const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const codes = (report, page) => report.findings.filter(finding => finding.page === page).map(finding => finding.code);

// A stand-in for Differ's SDK with just what a rehearsal talks to: it reads
// what the page is held to off its address and keeps to it (frames a second,
// pixels to a point, the rest), holds the page's frames until it is shown and
// while it rests, counts them, and tells its host what the SDK tells. The SDK
// itself is not in this repository; where gdiffer lies beside this checkout,
// the last test rehearses under the real one.
function standIn() {
  if (window.parent === window) return;
  var limits = {}, held = /^#differ:(.*)$/.exec(location.hash);
  if (held) {
    held[1].split('&').forEach(function (pair) { limits[pair.split('=')[0]] = Number(pair.split('=')[1]); });
    history.replaceState(null, '', location.pathname + location.search);
  }
  var real = window.devicePixelRatio;
  if (limits.dpr) Object.defineProperty(window, 'devicePixelRatio', { get: function () { return Math.min(real, limits.dpr); } });
  var tell = function (message) { message.v = 1; window.parent.postMessage(message, '*'); };
  var frame = window.requestAnimationFrame.bind(window), waiting = [], asked = false, shown = false, resting = false, timer = 0, totals, last;
  function fresh() { totals = { frames: 0, ms: 0, slow: 0, worst: 0, work: 0 }; last = 0; }
  function vitals() { tell({ type: 'differ:vitals', frames: totals.frames, ms: Math.round(totals.ms), slow: totals.slow, worst: Math.round(totals.worst), work: Math.round(totals.work), taps: 0, delay: 0, late: 0, answer: 0, done: true }); }
  function pump() {
    if (asked || !shown || resting || !waiting.length) return;
    asked = true;
    frame(function (time) {
      asked = false;
      if (!shown || resting) return;
      if (limits.fps && last && time - last < 1000 / limits.fps - 4) return pump();
      var callbacks = waiting, began = performance.now();
      waiting = [];
      if (last) { totals.ms += time - last; totals.worst = Math.max(totals.worst, time - last); if (time - last > 50) totals.slow++; }
      last = time;
      totals.frames++;
      callbacks.forEach(function (callback) { callback(time); });
      totals.work += performance.now() - began;
    });
  }
  window.requestAnimationFrame = function (callback) { waiting.push(callback); pump(); return waiting.length; };
  window.addEventListener('message', function (event) {
    if (event.source !== window.parent || !event.data) return;
    if (event.data.type === 'differ:show' && !shown) {
      shown = true; resting = false; fresh(); pump();
      if (limits.rest) timer = setTimeout(function () { resting = true; vitals(); tell({ type: 'differ:rested' }); }, limits.rest);
    }
    if (event.data.type === 'differ:hide' && shown) { shown = false; clearTimeout(timer); vitals(); }
  });
  window.addEventListener('touchstart', function () { if (resting) { resting = false; fresh(); tell({ type: 'differ:woke' }); pump(); } }, true);
  tell({ type: 'differ:ready', page: /preview\.html$/.test(location.pathname) ? 'preview' : 'index', limits: limits });
}

const page = body => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:#113;color:#fff;font:700 40px system-ui}</style></head><body>${body}</body></html>`;
// A first picture in plain code, then a square moved by the time each frame is given.
// It sizes its canvas by the pixels to a point it is told, as the skills ask.
const light = '<h1>Hello</h1><div id="dot" style="width:40px;height:40px;background:#fa0"></div><canvas id="c" style="display:block;width:390px;height:100px"></canvas><script>var c=document.getElementById("c");c.width=390*devicePixelRatio;c.height=100*devicePixelRatio;var dot=document.getElementById("dot");requestAnimationFrame(function loop(time){dot.style.transform="translateX("+(150+Math.sin(time/400)*120)+"px)";requestAnimationFrame(loop);});</script>';
// Drawn only in frames, with 25 ms of work in each, asking for the camera as it loads, with a mistake and a missing file.
const troubled = `<canvas id="c" width="585" height="780" style="display:block;width:390px;height:520px"></canvas><script>
navigator.mediaDevices.getUserMedia({ video: true, audio: true }).catch(function () {});
fetch('scores.json').catch(function () {});
var x = document.getElementById('c').getContext('2d');
requestAnimationFrame(function loop(time) {
  for (var end = performance.now() + 25; performance.now() < end;) {}
  x.fillStyle = '#113'; x.fillRect(0, 0, 585, 780); x.fillStyle = '#fa0'; x.fillRect(200 + Math.sin(time / 300) * 100, 300, 120, 120);
  requestAnimationFrame(loop);
});
start();
</script>`;
const spin = 'setInterval(function () { for (var end = performance.now() + 20; performance.now() < end;) {} }, 50);';
// Two frames of 300 ms, looping: a picture that plays by itself.
const gif = Buffer.from('47494638396108000800f10000ff00000000ff00ff00ffffff21ff0b4e45545343415045322e30030100000021f904001e0000002c0000000008000800000225040810204080000102040810204080000102040810204080000102040810204080000102050021f904001e0000002c00000000080008000002254c983061c2840913264c983061c2840913264c983061c2840913264c983061c28409132605003b', 'hex');

const folders = [];
function bit(files) {
  const directory = mkdtempSync(join(tmpdir(), 'differ-rehearse-test-'));
  folders.push(directory);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), content);
  }
  return directory;
}
const sdk = join(bit({}), 'sdk.js');
writeFileSync(sdk, `(${standIn})();`);
test.after(() => { for (const folder of folders) rmSync(folder, { recursive: true, force: true }); });
const kept = report => { for (const path of [...Object.values(report.card.pictures), ...Object.values(report.open.pictures)]) folders.push(dirname(path)); return report; };
// A card that rests after 1.2 s, so a rehearsal takes seconds.
const quick = { chrome: browser, rest: 1200, ahead: 300, patience: 1500, shown: 1200, watch: 800, wait: 5000, slow: 4 };

test('a bit with nothing to fix is run as a card and as the open bit, and told nothing', { skip }, async () => {
  const directory = bit({ 'preview.html': page(light), 'index.html': page(light) });
  const report = kept(await rehearse(directory, { sdk, ...quick }));
  assert.deepEqual([report.findings, report.unjudged], [[], []]);
  assert.equal(report.rehearsed, true);
  assert.equal(report.sdk, digest(readFileSync(sdk)), 'the report names the SDK the pages ran under');
  assert.deepEqual([report.machine.slowed, typeof report.machine.browser, ['software', 'hardware'].includes(report.machine.graphics)], [4, 'string', true]);

  const { card, open } = report;
  assert.equal(card.page, 'preview.html');
  assert.ok(card.readyMs >= 0 && card.loadedMs >= 0);
  assert.equal(card.arrivedDrawn, true, 'its words are there before it is shown');
  assert.ok(card.shown.frames > 5 && card.shown.frames <= 30 * card.shown.seconds + 3, `frames run once it is shown, 30 a second at most (${card.shown.frames} in ${card.shown.seconds} s)`);
  assert.deepEqual([card.canvases, open.canvases], [[{ width: 585, height: 150 }], [{ width: 780, height: 200 }]], 'a card is told 1.5 pixels to a point and the open bit 2');
  assert.ok(card.restedAfter >= 1.1 && card.restedAfter < 2.5, `it rests when its address says (${card.restedAfter} s)`);
  assert.deepEqual(card.atRest, { changedPixels: 0, cpu: card.atRest.cpu, plays: [] });
  assert.ok(card.atRest.cpu <= 0.05, `a resting card costs nothing (${card.atRest.cpu})`);
  assert.equal(card.wokeAtTouch, true);
  assert.deepEqual([card.left, card.asks, card.errors, card.failed], [null, [], [], []]);
  assert.match(card.summary, /^Arrived drawn\. Shown for 1\.\d s it drew \d+ frames, .* At rest after 1\.\d s and still; a touch woke it\.$/);

  assert.equal(open.page, 'index.html');
  assert.ok(open.shown.frames > 5, `the open bit draws (${open.shown.frames})`);
  assert.ok(open.hidden.cpu <= 0.05);
  assert.match(open.summary, /^Open for \d\.\d s it drew \d+ frames, .* Hidden, it used \d+% of a processor\.$/);

  // The pictures are the page at its points: a card's 390×520, the open bit's 390×693.
  const size = path => { const { width, height } = readPNG(readFileSync(path)); return [width, height]; };
  assert.deepEqual([size(card.pictures.arrived), size(card.pictures.atRest), size(open.pictures.shown)], [[390, 520], [390, 520], [390, 693]]);
  assert.match(report.note, /not a phone/);
});

test('a rehearsal slows the processor by what it measured of this computer, unless it is told', { skip }, async () => {
  const chrome = launch(browser);
  let first, second;
  try { first = await pace(chrome); second = await pace(chrome); } finally { await chrome.close(); }
  assert.ok(first.ms > 0.5 && first.ms < 5000, `the work took this computer ${first.ms} ms`);
  assert.ok(Math.max(first.ms, second.ms) / Math.min(first.ms, second.ms) < 1.5, `two measures of one computer agree (${first.ms} ms, ${second.ms} ms)`);
  assert.equal(first.slow, slowdown(first.ms));

  const directory = bit({ 'preview.html': page(light), 'index.html': page(light) });
  const told = kept(await rehearse(directory, { sdk, ...quick, slow: 3 }));
  assert.deepEqual([told.machine.slowed, 'paceMs' in told.machine], [3, false], 'told how much to slow it, it measures nothing');
  assert.match(told.note, /processor slowed 3 times/);
  const { slow, ...unslowed } = quick;
  const measured = kept(await rehearse(directory, { sdk, ...unslowed })).machine;
  assert.equal(measured.slowed, slowdown(measured.paceMs), 'left to itself it slows this computer by what it measured of it');
  assert.ok(Math.max(measured.paceMs, first.ms) / Math.min(measured.paceMs, first.ms) < 1.5, `and measures what a measure apart does (${measured.paceMs} ms, ${first.ms} ms)`);
});

test('what a card and an open bit do wrong is found, each thing for its page', { skip }, async () => {
  const directory = bit({
    'preview.html': page(troubled),
    'index.html': page('<h1>Open</h1><canvas width="1560" height="2772" style="width:390px;height:693px"></canvas><script>new Worker("spin.js");navigator.mediaDevices.getUserMedia({ audio: true }).catch(function () {});document.createElement("canvas").getContext("webgl");</script>'),
    'spin.js': spin,
  });
  const report = kept(await rehearse(directory, { sdk, ...quick }));
  assert.deepEqual(codes(report, 'preview.html'), ['blank_until_shown', 'heavy', 'asks_capture', 'page_errors', 'failed_requests']);
  assert.deepEqual(codes(report, 'index.html'), ['works_while_hidden', 'asks_capture', 'oversized_canvas']);
  assert.deepEqual([report.card.arrivedDrawn, report.card.drawn], [false, true]);
  assert.deepEqual([report.card.asks, report.open.asks], [['camera', 'microphone'], ['microphone']]);
  assert.match(report.card.errors.join(), /start is not defined \(\/preview\.html:\d+\)/, 'an error says where it is');
  assert.deepEqual(report.card.failed, ['/scores.json (404)']);
  assert.ok(report.card.shown.busy > 0.5 && report.card.shown.code > 0.5, `25 ms of its own work in every frame keeps the processor busy (${report.card.shown.busy}, ${report.card.shown.code})`);
  assert.ok(report.open.hidden.cpu > 0.2, `a worker runs on while its page is hidden (${report.open.hidden.cpu})`);
  assert.equal(report.open.webgl, true, 'a page that makes a WebGL context is known as one');
  assert.deepEqual(report.unjudged.map(one => `${one.page}: ${one.code}`), report.machine.graphics === 'software' ? ['index.html: weight_not_judged'] : [], 'where the processor does the drawing, a WebGL page is not weighed');
  for (const finding of [...report.findings, ...report.unjudged]) assert.ok(finding.message && finding.recovery, `${finding.code} says what was seen and a way out`);
});

// Chrome makes a page no WebGL context where it finds no graphics chip it
// will use and nothing to draw with in its place. --disable-3d-apis is that
// browser on any computer, started as DIFFER_CHROME may name one: by a script.
test('a card this browser could make no WebGL for is told so, and not that it drew nothing', { skip: skip || (process.platform === 'win32' ? 'the browser that makes no WebGL is a shell script' : false) }, async () => {
  const blind = join(bit({}), 'chrome-with-no-webgl');
  writeFileSync(blind, `#!/bin/sh\nexec "${browser}" --disable-3d-apis "$@"\n`, { mode: 0o755 });
  const directory = bit({
    'preview.html': page('<canvas id="c" width="585" height="780" style="display:block;width:390px;height:520px"></canvas><script>var gl = document.getElementById("c").getContext("webgl"); gl.clearColor(1, 0.6, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);</script>'),
    'index.html': page(light),
  });
  const report = kept(await rehearse(directory, { sdk, ...quick, chrome: blind }));
  assert.deepEqual([report.card.webgl, report.card.webglUnavailable, report.card.drawn], [true, true, false], 'the card asked for WebGL, was made none and drew nothing');
  assert.deepEqual(codes(report, 'preview.html'), ['page_errors'], 'it is not told that it draws nothing: this browser never ran its drawing');
  assert.deepEqual(report.unjudged.map(one => `${one.page}: ${one.code}`), ['preview.html: webgl_unavailable']);
  assert.match(report.card.summary, /^This computer's browser could not make the WebGL it asked for/);
  assert.deepEqual([report.open.webgl, report.open.webglUnavailable, codes(report, 'index.html')], [false, false, []], 'a page that asks for none is told nothing of it');
});

test('a picture that plays by itself and a worker are found at rest, where no clock holds them', { skip }, async () => {
  const directory = bit({
    'preview.html': page('<h1>Card</h1><img src="blink.gif" style="width:128px;height:128px;image-rendering:pixelated"><script>new Worker("spin.js");</script>'),
    'index.html': page('<h1>Open</h1>'), 'blink.gif': gif, 'spin.js': spin,
  });
  const report = kept(await rehearse(directory, { sdk, ...quick }));
  assert.deepEqual(codes(report, 'preview.html'), ['moves_at_rest', 'works_at_rest']);
  assert.deepEqual(report.card.atRest.plays, ['an animated GIF']);
  assert.match(report.findings[0].message, /an animated GIF plays by itself/);
  assert.ok(report.card.atRest.changedPixels > 1000 && report.card.atRest.cpu > 0.2);
  assert.match(report.card.summary, /still changing/);
  assert.deepEqual(codes(report, 'index.html'), []);
});

test('a page whose SDK says nothing is told so, and the rest of its run is left out', { skip }, async () => {
  const directory = bit({ 'preview.html': page(light), 'index.html': page(light) });
  const silent = join(bit({}), 'silent.js');
  writeFileSync(silent, '/* says nothing */');
  const report = kept(await rehearse(directory, { sdk: silent, ...quick, wait: 700 }));
  assert.deepEqual(report.findings.map(finding => `${finding.page}: ${finding.code}`), ['preview.html: page_silent', 'index.html: page_silent']);
  assert.deepEqual([report.card.readyMs, report.card.shown, report.open.shown], [null, undefined, undefined]);
  assert.equal(report.card.summary, 'It never told Differ it was ready, so nothing else of it could be run.');
});

test('a card that leaves for another page is told it left', { skip }, async () => {
  const directory = bit({ 'preview.html': page('<h1>Card</h1><script>setTimeout(function () { location.href = "level2.html"; }, 100);</script>'), 'level2.html': page(light), 'index.html': page(light) });
  const report = kept(await rehearse(directory, { sdk, ...quick }));
  assert.deepEqual(codes(report, 'preview.html'), ['page_left']);
  assert.equal(report.card.left, '/level2.html');
});

test("the SDK is read from the publisher's skills, checked, each time a bit is rehearsed", { skip }, async t => {
  const directory = bit({ 'preview.html': page(light), 'index.html': page(light) });
  const files = { 'publish-content/SKILL.md': '---\nname: publish-content\n---\n', [sdkFile.slice('skill://'.length)]: readFileSync(sdk, 'utf8') };
  const before = process.env.DIFFER_PUBLISH_URL;
  t.after(() => { if (before === undefined) delete process.env.DIFFER_PUBLISH_URL; else process.env.DIFFER_PUBLISH_URL = before; });

  const control = await fakeSkills({ files });
  try {
    process.env.DIFFER_PUBLISH_URL = control.url;
    const report = kept(await rehearse(directory, quick));
    assert.equal(report.sdk, digest(readFileSync(sdk)));
    assert.deepEqual(report.findings, []);
  } finally { control.close(); }

  const lying = await fakeSkills({ files, lie: true });
  try {
    process.env.DIFFER_PUBLISH_URL = lying.url;
    await assert.rejects(rehearse(directory, quick), error => {
      assert.equal(error.code, 'sdk_unavailable');
      assert.match(error.message, /does not match its advertised digest and size/);
      assert.match(error.recovery, /upload a draft/, 'without the SDK there is still a way to see the bit run');
      return true;
    });
  } finally { lying.close(); }
});

test('a rehearsal that cannot run says why, and what to do instead', async () => {
  const refused = async (files, options, code, recovery) => {
    await assert.rejects(rehearse(bit(files), { sdk, chrome: '/nowhere/chrome', ...options }), error => {
      assert.equal(error.code, code);
      assert.match(error.recovery, recovery);
      return true;
    });
  };
  await refused({ 'index.html': page(light) }, {}, 'missing_preview', /preview\.html/);
  await refused({ 'index.html': page(light), 'preview.html': page(light), 'rules.html': '<p>' }, {}, 'runtime_rehearsal_required', /participation\.md/);
  const unusable = join(bit({}), 'sdk.js');
  writeFileSync(unusable, 'document.write("</script>")');
  await refused({ 'index.html': page(light), 'preview.html': page(light) }, { sdk: unusable }, 'sdk_unusable', /Differ's own SDK/);
});

// The command as an agent runs it, from the bundle that ships.
test('the bundled helper rehearses from the command line and over MCP', { skip }, async () => {
  const directory = bit({ 'preview.html': page(troubled), 'index.html': page(light) });
  const { stdout } = await run(process.execPath, [bundle, 'rehearse', directory, '--sdk', sdk], { env: { ...process.env, DIFFER_CHROME: browser } });
  const report = kept(JSON.parse(stdout));
  assert.equal(report.rehearsed, true);
  assert.deepEqual(codes(report, 'preview.html'), ['blank_until_shown', 'heavy', 'asks_capture', 'page_errors', 'failed_requests']);
  // What the card was held to is in the note to the second; when it rested is the page's doing too, and this
  // one keeps the processor busy, on a computer that may be doing other things.
  assert.match(report.note, /at rest after 10 s untouched/, 'run with no options, a card is held to the feed\'s ten seconds');
  assert.ok(report.card.restedAfter >= 9.9 && report.card.restedAfter < 13, `and it rests then, not before (${report.card.restedAfter})`);
  assert.ok(existsSync(report.card.pictures.atRest));

  const none = await run(process.execPath, [bundle, 'rehearse', directory, '--sdk', sdk], { env: { ...process.env, DIFFER_CHROME: '/nowhere/chrome' } }).catch(error => error);
  assert.equal(none.code, 1);
  const problem = JSON.parse(none.stdout);
  assert.equal(problem.code, 'browser_not_found');
  assert.match(problem.recovery, /DIFFER_CHROME|upload a draft/);
});

test('rehearse_content answers with the report and the pictures an agent can look at', { skip }, async () => {
  const directory = bit({ 'preview.html': page(light), 'index.html': page(light) });
  const control = await fakeSkills({ files: { 'publish-content/SKILL.md': '---\nname: publish-content\n---\n', [sdkFile.slice('skill://'.length)]: readFileSync(sdk, 'utf8') } });
  const client = new Client({ name: 'rehearse-test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bundle, 'mcp'], env: { ...process.env, DIFFER_PUBLISH_URL: control.url, DIFFER_CHROME: browser } }));
  try {
    const tool = (await client.listTools()).tools.find(one => one.name === 'rehearse_content');
    assert.deepEqual(Object.keys(tool.inputSchema.properties), ['directory']);
    assert.deepEqual(tool.annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }, 'it writes pictures to a temporary folder and runs pages that may load from anywhere');
    const result = await client.callTool({ name: 'rehearse_content', arguments: { directory } }, undefined, { timeout: 120000 });
    assert.notEqual(result.isError, true, JSON.stringify(result.content[0]));
    const report = kept(result.structuredContent);
    assert.deepEqual(report.findings, []);
    assert.deepEqual(JSON.parse(result.content[0].text), report);
    const pictures = result.content.slice(1);
    assert.deepEqual(pictures.map(block => [block.type, block.mimeType]), [['image', 'image/png'], ['image', 'image/png'], ['image', 'image/png']]);
    assert.deepEqual(pictures.map(block => { const { width, height } = readPNG(Buffer.from(block.data, 'base64')); return [width, height]; }), [[390, 520], [390, 520], [390, 693]]);

    const refused = await client.callTool({ name: 'rehearse_content', arguments: { directory: bit({ 'index.html': page(light) }) } });
    assert.equal(refused.isError, true);
    assert.equal(JSON.parse(refused.content[0].text).code, 'missing_preview');
  } finally {
    await client.close();
    control.close();
  }
});

// Where gdiffer lies beside this checkout, the same rehearsal under the SDK
// Differ serves: what the stand-in above says, the real one must say too.
const real = resolve(repo, '../gdiffer/services/content-delivery/sdk/differ.js');
test("under Differ's own SDK a card is held as the feed holds it", { skip: skip || (existsSync(real) ? false : 'gdiffer is not beside this checkout') }, async () => {
  const framesOnly = '<canvas id="c" width="585" height="780" style="display:block;width:390px;height:520px"></canvas><script>var x=document.getElementById("c").getContext("2d");requestAnimationFrame(function loop(time){x.fillStyle="#113";x.fillRect(0,0,585,780);x.fillStyle="#fa0";x.fillRect(200+Math.sin(time/300)*100,300,120,120);requestAnimationFrame(loop);});</script>';
  const good = kept(await rehearse(bit({ 'preview.html': page(light), 'index.html': page(light) }), { sdk: real, chrome: browser, rest: 3000, shown: 2000 }));
  assert.deepEqual([good.findings, good.unjudged], [[], []]);
  assert.equal(good.card.arrivedDrawn, true);
  assert.ok(good.card.restedAfter >= 2.9 && good.card.restedAfter < 4, `rested ${good.card.restedAfter} s after it was shown`);
  assert.ok(good.card.shown.frames > 30 && good.card.shown.frames <= 30 * good.card.shown.seconds + 3, `a card draws at most 30 frames a second (${good.card.shown.frames} in ${good.card.shown.seconds} s)`);
  assert.ok(good.open.shown.frames > good.card.shown.frames / good.card.shown.seconds * 1.5, 'the open bit is not held to 30 frames a second');
  assert.equal(good.card.wokeAtTouch, true);
  assert.equal(good.card.atRest.changedPixels, 0);

  const blank = kept(await rehearse(bit({ 'preview.html': page(framesOnly), 'index.html': page(light) }), { sdk: real, chrome: browser, rest: 3000, shown: 2000 }));
  assert.deepEqual(codes(blank, 'preview.html'), ['blank_until_shown'], 'no frame runs before a card is shown, so one drawn only in frames arrives blank');
});
