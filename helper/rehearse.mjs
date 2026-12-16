// A rehearsal runs a bit's two pages in an installed Chrome as Differ's phone
// app runs them, under the SDK Differ itself serves, which holds a page's
// clock, and says what there is to fix before publishing. preview.html is run
// as a card of the feed: made ahead of its showing, held to 30 frames a second
// and 1.5 pixels to a point, at rest once it has been shown ten seconds
// untouched, and woken by a touch. index.html is run as the open bit, and
// then hidden. The processor is slowed to about a mid-range phone's speed, by
// how fast this computer is: a stand-in for a phone and not a phone.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, requireChrome } from './chrome.mjs';
import { pack, serveFiles } from './client.mjs';
import { publisher } from './connection.mjs';
import { problem } from './diagnostics.mjs';
import { changed, flatness, readPNG } from './picture.mjs';
import { requirePreview } from './project.mjs';
import { servedFile } from './skills.mjs';

// What the phone app holds a card and an open bit to (differ-mobile
// src/box.tsx, the Android app's, which holds a page to the most), and what a
// page may cost before it is worth a word.
const CARD = { width: 390, height: 520, fps: 30, dpr: 1.5 };
const OPEN = { width: 390, height: 693, dpr: 2 };
const SCALE = 2;
export const budgets = {
  card: 0.2, open: 0.7, // the share of the slowed processor a page may keep busy while shown
  late: 0.1, frames: 20, // the share of a card's frames that may come late, once it drew enough to say
  cpu: 0.05, // the share of a processor a page may use at rest or hidden
  moved: 16, // pixels that may plainly change between two looks at a resting card
  flat: 0.999, // a picture this much one colour is blank
  canvas: 2, // times the pixels its page is told of that a canvas may hold
};
export const sdkFile = 'skill://publish-content/scripts/differ.js';

// The app's side of a page, put in before the SDK as the phone app puts its
// own: a parent that passes on what the SDK tells its host, a way to tell the
// page what a host tells it, the camera and the microphone refused as a card
// is refused them, and a count of what the page asked for: the camera, the
// microphone, and WebGL, with whether the browser made it any. It is run as
// this function's source text, so it may use only the page's own globals.
function host() {
  if (window.top !== window) return;
  var parent = new MessageChannel().port1, wanted = false, made = false, asks = [];
  Object.defineProperty(parent, 'postMessage', { value: function (data) { try { window.__differHost(JSON.stringify(data)); } catch (error) {} } });
  Object.defineProperty(window, 'parent', { get: function () { return parent; }, configurable: true });
  Object.defineProperty(window, '__differDeliver', { value: function (data) {
    window.dispatchEvent(new MessageEvent('message', { data: data, origin: 'https://app.getdiffer.com', source: parent }));
  } });
  var getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind) {
    var context = getContext.apply(this, arguments);
    if (/webgl/i.test(String(kind))) { wanted = true; if (context) made = true; }
    return context;
  };
  var refused = function () { return new DOMException('Permission denied', 'NotAllowedError'); };
  var asked = function (wants) {
    [['video', 'camera'], ['audio', 'microphone']].forEach(function (pair) { if (wants && wants[pair[0]] && asks.indexOf(pair[1]) < 0) asks.push(pair[1]); });
  };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = function (wants) { asked(wants); return Promise.reject(refused()); };
  ['getUserMedia', 'webkitGetUserMedia'].forEach(function (name) {
    if (navigator[name]) navigator[name] = function (wants, given, failed) { asked(wants); if (typeof failed === 'function') setTimeout(function () { failed(refused()); }, 0); };
  });
  Object.defineProperty(window, '__differSeen', { value: function () {
    return JSON.stringify({ asks: asks, webgl: wanted, webglUnavailable: wanted && !made,
      canvases: Array.prototype.map.call(document.querySelectorAll('canvas'), function (canvas) { return { width: canvas.width, height: canvas.height }; }) });
  } });
}

// The pictures of a page that animate by themselves, by kind: a file with
// more than one frame, or an SVG used as a picture with motion of its own.
// The browser plays those with no timer or frame of the page's, so no clock
// holds them. Run in the page, like host.
async function moving() {
  var addresses = new Set(), found = new Set();
  var kinds = { 'image/gif': 'an animated GIF', 'image/webp': 'an animated WebP', 'image/png': 'an animated PNG', 'image/apng': 'an animated PNG', 'image/avif': 'an animated AVIF' };
  for (var element of document.querySelectorAll('*')) {
    if (element.tagName === 'IMG' && (element.currentSrc || element.src)) addresses.add(element.currentSrc || element.src);
    for (var part of [null, '::before', '::after']) {
      var style = getComputedStyle(element, part);
      for (var value of [style.backgroundImage, style.content, style.maskImage, style.borderImageSource, style.listStyleImage]) {
        for (var match of String(value || '').matchAll(/url\("?([^")]+)"?\)/g)) addresses.add(match[1]);
      }
    }
  }
  for (var address of Array.from(addresses).slice(0, 40)) {
    try {
      var response = await fetch(address), type = (response.headers.get('content-type') || '').split(';')[0].trim(), data = await response.arrayBuffer();
      if (type === 'image/svg+xml') { if (/<animate|<set[\s>]|@keyframes|animation\s*:/.test(new TextDecoder().decode(data))) found.add('an SVG used as a picture'); continue; }
      if (!kinds[type] || !('ImageDecoder' in window) || !(await ImageDecoder.isTypeSupported(type))) continue;
      var decoder = new ImageDecoder({ data: data, type: type });
      await decoder.tracks.ready;
      if (decoder.tracks.selectedTrack && decoder.tracks.selectedTrack.animated) found.add(kinds[type]);
      decoder.close();
    } catch (error) {}
  }
  return Array.from(found).sort();
}

const sleep = ms => new Promise(done => setTimeout(done, ms));
const now = () => performance.now();
const round = (value, places = 2) => Number(Math.max(0, value).toFixed(places));

// The work a computer is timed over, run in a page as this function's source
// text. It is four kinds of what a page's main thread does, each about a
// quarter of the time on the computer the budgets were set on: whole numbers
// copied between two arrays, text built a letter at a time, small objects
// made, sorted and read, and boxes made, styled and laid out. One kind alone
// misleads. A cloud machine copied the numbers as fast as that computer did
// and took up to three times as long over the others (2026-12-16), so timed
// by the copying alone it was slowed nearly twice too much. No text is laid
// out, because that would time the computer's fonts.
function work() {
  var began = performance.now(), turn, at, sum = 0;
  var a = new Int32Array(100000), b = new Int32Array(100000), from, to;
  for (turn = 0; turn < 250; turn++) {
    from = turn % 2 ? b : a; to = turn % 2 ? a : b;
    for (at = 0; at < 100000; at++) to[at] = from[at] + 1;
  }
  sum += a[7] + b[7];
  var text;
  for (turn = 0; turn < 600; turn++) {
    text = '';
    for (at = 0; at < 10000; at++) text += 'a';
    sum += text.length;
  }
  var list;
  for (turn = 0; turn < 8; turn++) {
    list = [];
    for (at = 0; at < 20000; at++) list.push({ id: at, key: 'k' + (at * 7919 % 1000), value: at % 13 });
    list.sort(function (one, other) { return one.value - other.value || one.id - other.id; });
    for (at = 0; at < list.length; at++) sum += list[at].key.length + list[at].value;
  }
  var host = document.createElement('div'), row;
  (document.body || document.documentElement).appendChild(host);
  for (turn = 0; turn < 7; turn++) {
    host.textContent = '';
    for (at = 0; at < 400; at++) {
      row = document.createElement('div');
      row.style.cssText = 'display:flex;padding:' + (at % 7) + 'px;width:' + (50 + at % 50) + '%';
      row.appendChild(document.createElement('i')).style.cssText = 'flex:1;height:' + (4 + at % 9) + 'px';
      row.appendChild(document.createElement('i')).style.cssText = 'flex:2;height:' + (2 + at % 5) + 'px';
      host.appendChild(row);
    }
    sum += host.offsetHeight;
  }
  host.remove();
  return sum > 0 ? performance.now() - began : -1;
}
// The budgets above are shares of one processor: a MacBook's M1 Pro, which
// does that work in `reference` ms at its best (64.4 to 70.6 over thirty
// readings while it was busy with other things), slowed four times, about a
// Fairphone 4 (2026-12-16). Left at four times everywhere, the same page
// would keep a computer half again as fast a third less busy and one half as
// fast twice as busy. So a computer that does the work faster is slowed more
// and one that does it slower less, between not at all and the twenty times
// the browser's own tools stop at.
export const reference = 64.5;
export const slowdown = ms => Math.min(20, Math.max(1, round(4 * reference / ms, 1)));
// How long this computer takes over the work, the best of five tries in a tab
// of its own at the computer's full speed, and what that slows it by.
export async function pace(chrome) {
  const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
    const times = [];
    for (let turn = 0; turn < 5; turn++) times.push((await chrome.send('Runtime.evaluate', { expression: `(${work})()`, returnByValue: true }, sessionId)).result.value);
    const ms = round(Math.min(...times), 1);
    return { ms, slow: slowdown(ms) };
  } finally { await chrome.send('Target.closeTarget', { targetId }).catch(() => {}); }
}

// One tab at a page's size, slowed, with the app's side in place: what the
// page's SDK said and when, what it asked the network for, what went wrong.
async function tab(chrome, { width, height }, slow) {
  const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => chrome.send(method, params, sessionId);
  const said = [], errors = [], failed = [], requests = [], addresses = [];
  let loaded = null, origin = '', bytes = 0;
  const local = url => origin && url.startsWith(origin) ? url.slice(origin.length) : url;
  // The browser asks for a tab's icon by itself; it is no request of the page's.
  const own = url => !/^(data|blob):/.test(url) && url !== `${origin}/favicon.ico`;
  const off = chrome.on(({ sessionId: from, method, params }) => {
    if (from !== sessionId) return;
    if (method === 'Runtime.bindingCalled') { try { said.push({ at: now(), ...JSON.parse(params.payload) }); } catch { /* Not the SDK's. */ } }
    else if (method === 'Page.loadEventFired') loaded ??= now();
    else if (method === 'Page.frameNavigated' && !params.frame.parentId) addresses.push(params.frame.url);
    else if (method === 'Page.javascriptDialogOpening') {
      errors.push(`${params.type}() opened a dialog, which stops a page until someone answers it`);
      send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    } else if (method === 'Runtime.exceptionThrown') {
      const { exception, text, url, lineNumber } = params.exceptionDetails;
      errors.push(`${exception?.description?.split('\n')[0] ?? text}${url ? ` (${local(url)}:${lineNumber + 1})` : ''}`);
    } else if (method === 'Log.entryAdded' && params.entry.source === 'security' && params.entry.level === 'error') errors.push(params.entry.text);
    else if (method === 'Network.requestWillBeSent' && own(params.request.url)) requests.push({ id: params.requestId, at: now(), url: params.request.url });
    else if (method === 'Network.responseReceived' && params.response.status >= 400 && own(params.response.url)) failed.push(`${local(params.response.url)} (${params.response.status})`);
    else if (method === 'Network.loadingFinished' && requests.some(entry => entry.id === params.requestId)) bytes += params.encodedDataLength;
    else if (method === 'Network.loadingFailed' && !params.canceled) {
      const request = requests.find(entry => entry.id === params.requestId);
      if (request) failed.push(`${local(request.url)} (${params.errorText})`);
    }
  });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable'].map(method => send(method)));
  await send('Performance.enable', { timeDomain: 'timeTicks' });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: SCALE, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setCPUThrottlingRate', { rate: slow });
  await send('Runtime.addBinding', { name: '__differHost' });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${host})();` });
  const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const until = async (look, ms) => {
    for (const end = now() + ms; ;) {
      const found = look();
      if (found || now() >= end) return found || null;
      await sleep(25);
    }
  };
  const heard = (type, since = 0) => said.find(message => message.type === type && message.at >= since);
  return {
    said, heard, until, evaluate,
    // Opens the page and waits for its SDK to say it is ready. Answers when
    // the page was asked for, and what the SDK said, if it said anything.
    async open(address, wait) {
      origin = new URL(address).origin;
      const began = now(), { errorText } = await send('Page.navigate', { url: address });
      if (errorText) throw problem('rehearsal_failed', `The browser could not open the page (${errorText}).`, 'Run the rehearsal again. If it fails the same way, upload a draft and open its link in Differ.');
      const ready = await until(() => heard('differ:ready'), wait);
      if (ready) await until(() => loaded !== null, 8000);
      return { began, ready };
    },
    loadedAt: () => loaded,
    tell: message => send('Runtime.evaluate', { expression: `window.__differDeliver(${JSON.stringify({ v: 1, ...message })})` }),
    last: (type, since) => said.findLast(message => message.type === type && message.at >= since),
    slow: rate => send('Emulation.setCPUThrottlingRate', { rate }),
    // The seconds of its main thread the page has used, slowed as it is: in
    // all, and of that in its own code, styles and layout, which cost the same
    // whatever draws the pixels.
    async used() {
      const metric = Object.fromEntries((await send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
      return { all: metric.TaskDuration, code: metric.ScriptDuration + metric.RecalcStyleDuration + metric.LayoutDuration, heap: metric.JSHeapUsedSize };
    },
    // The seconds of processor the browser's page processes have used, a worker's too.
    processor: async () => (await chrome.send('SystemInfo.getProcessInfo')).processInfo.filter(process => process.type === 'renderer').reduce((sum, process) => sum + process.cpuTime, 0),
    picture: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 / SCALE } })).data, 'base64'),
    // A finger goes down in the middle of the page and is taken away again: no tap, so nothing of the bit's is pressed.
    async touch() {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: width / 2, y: height / 2 }] });
      await send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    },
    // What the run leaves to tell of the page, whatever became of it.
    async seen(shownAt) {
      let seen = {};
      try { seen = JSON.parse(await evaluate('window.__differSeen()')); } catch { /* A page that left or broke says nothing. */ }
      return { left: addresses.length > 1 ? local(addresses[1]) : null, asks: seen.asks ?? [], errors: [...new Set(errors)].slice(0, 8), failed: [...new Set(failed)].slice(0, 8),
        requests: requests.length, requestsAfterShown: shownAt === null ? 0 : requests.filter(request => request.at > shownAt).length, bytes,
        canvases: seen.canvases ?? [], webgl: !!seen.webgl, webglUnavailable: !!seen.webglUnavailable };
    },
    async close() {
      off();
      await chrome.send('Target.closeTarget', { targetId }).catch(() => {});
    },
  };
}

const drawn = picture => flatness(readPNG(picture)) < budgets.flat;
const frames = vitals => ({ frames: vitals?.frames ?? 0, late: vitals?.slow ?? 0, worstGapMs: vitals?.worst ?? 0, ownWorkMs: vitals?.work ?? 0 });
// What a page's main thread did over some seconds, as shares of the slowed processor.
const spent = (before, after, seconds) => ({ busy: round(Math.min(1, (after.all - before.all) / seconds)), code: round(Math.min(1, (after.code - before.code) / seconds)) });
const timing = (name, page, { began, ready }) => ({ page: name, readyMs: ready ? Math.round(ready.at - began) : null, loadedMs: page.loadedAt() === null ? null : Math.round(page.loadedAt() - began) });

// A bit's preview as a card of the feed, from the page's address.
export async function runCard(chrome, address, { rest, ahead, wait, patience, watch, slow }) {
  const page = await tab(chrome, CARD, slow);
  try {
    const opened = await page.open(`${address}#differ:fps=${CARD.fps}&dpr=${CARD.dpr}&rest=${rest}`, wait);
    const timed = timing('preview.html', page, opened);
    if (!opened.ready) return { run: { ...timed, ...await page.seen(null) }, pictures: { arrived: await page.picture() } };
    // The card beside the one in view: loaded, and not yet shown.
    await sleep(ahead);
    const arrived = await page.picture();
    const before = await page.used(), shownAt = now();
    await page.tell({ type: 'differ:show' });
    const rested = await page.until(() => page.heard('differ:rested', shownAt), rest + patience);
    const seconds = ((rested ? rested.at : now()) - shownAt) / 1000;
    const shown = { seconds: round(seconds, 1), ...spent(before, await page.used(), seconds), ...frames(page.last('differ:vitals', shownAt)) };
    let atRest = null, wokeAtTouch = null, last;
    if (rested) {
      // At rest nothing of the page runs, so what it costs now is read at the
      // processor's own speed: what its processes used while nothing looked
      // at it, then four looks at its picture, unevenly apart, so that
      // something playing in a loop is not met at the same moment each time.
      await page.slow(1);
      await sleep(600);
      last = await page.picture();
      await sleep(100);
      const used = await page.processor(), from = now();
      await sleep(watch);
      const cpu = (await page.processor() - used) / ((now() - from) / 1000);
      const looks = [];
      for (const gap of [0, 130, 290, 470]) { await sleep(gap); looks.push(readPNG(await page.picture())); }
      const changedPixels = Math.max(...looks.slice(1).map((picture, at) => changed(looks[at], picture)));
      atRest = { changedPixels, cpu: round(cpu), plays: changedPixels >= budgets.moved ? await page.evaluate(`(${moving})()`).catch(() => []) ?? [] : [] };
      await page.slow(slow);
      const touchedAt = now();
      await page.touch();
      wokeAtTouch = !!await page.until(() => page.heard('differ:woke', touchedAt), 1500);
    } else last = await page.picture();
    return { run: { ...timed, arrivedDrawn: drawn(arrived), drawn: drawn(last), shown, restedAfter: rested ? round((rested.at - shownAt) / 1000, 1) : null, atRest, wokeAtTouch,
      heapBytes: (await page.used()).heap, ...await page.seen(shownAt) }, pictures: { arrived, atRest: last } };
  } finally { await page.close(); }
}

// A bit's index.html as the open bit, from the page's address: shown from its first moment and left untouched, then hidden.
export async function runOpen(chrome, address, { shown: length, wait, watch, slow }) {
  const page = await tab(chrome, OPEN, slow);
  try {
    const opened = await page.open(`${address}#differ:dpr=${OPEN.dpr}`, wait);
    const timed = timing('index.html', page, opened);
    if (!opened.ready) return { run: { ...timed, ...await page.seen(null) }, pictures: { shown: await page.picture() } };
    const shownAt = now();
    await page.tell({ type: 'differ:show' });
    await page.tell({ type: 'differ:open', state: null });
    // Loading is its own work: the bit is weighed once it has settled.
    await sleep(1000);
    const before = await page.used(), from = now();
    await sleep(length);
    const work = spent(before, await page.used(), (now() - from) / 1000);
    const picture = await page.picture();
    await page.tell({ type: 'differ:hide' });
    const hiddenAt = now();
    await page.slow(1);
    await sleep(400);
    const shown = { seconds: round((hiddenAt - shownAt) / 1000, 1), ...work, ...frames(page.last('differ:vitals', shownAt)) };
    const used = await page.processor(), since = now();
    await sleep(watch);
    const hidden = { cpu: round((await page.processor() - used) / ((now() - since) / 1000)) };
    return { run: { ...timed, shown, hidden, heapBytes: (await page.used()).heap, ...await page.seen(shownAt) }, pictures: { shown: picture } };
  } finally { await page.close(); }
}

const share = value => `${Math.round(value * 100)}%`;
const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const clock = 'publish-content/references/clock.md';

// What there is to fix, each thing with what was seen and a way out, and what
// this computer could not tell, with how to find out. A page that never spoke
// is told only that, and what went wrong on it.
//
// A page is weighed by how busy it keeps the slowed processor's main thread.
// On a computer with no graphics chip the processor draws the pixels too, far
// slower than a phone's chip does, so there only the page's own code, styles
// and layout are weighed, and a page whose drawing kept the computer busy is
// listed as not judged instead of being called heavy.
//
// A page that asked for WebGL and was made none ran its failure, not itself:
// Chrome makes none where it finds no graphics chip it will use and nothing
// to draw with in its place, and no browser makes one for a page that wants
// a fast one only where the processor would do the drawing. What such a page
// drew and how it ran are listed as not judged, once.
export function judge({ card, open }, { software = false } = {}) {
  const findings = [], unjudged = [];
  for (const [page, kind] of [[card, 'card'], [open, 'open']]) {
    if (!page) continue;
    const name = page.page, what = kind === 'card' ? 'The card' : 'The open bit', a = kind === 'card' ? 'a card' : 'an open bit';
    const told = kind === 'card' ? CARD : OPEN;
    const say = (code, message, recovery) => findings.push({ code, page: name, message, recovery });
    const spoke = page.readyMs !== null, without = !!page.webglUnavailable;
    if (without) unjudged.push({ code: 'webgl_unavailable', page: name, message: `${name} asked for WebGL and this computer's browser could not make it one, so what ran here is the page without it, not how it runs on a phone: what it drew and how heavy it is were not judged, and an error listed for it may come from this alone.`, recovery: 'Run the rehearsal on a computer whose browser makes WebGL, or upload a draft and open its link on a phone.' });
    if (!spoke) say('page_silent', `${name} never told Differ it was ready.`, "Differ's SDK runs first in every page and speaks for it as the page starts. Fix the errors listed for this page, and do not send the page to another address as it loads.");
    if (spoke && kind === 'card') {
      if (page.left) say('page_left', `${name} left for another address as it ran: ${page.left}.`, 'A card is one page. Draw the next screen in the same page, or open the bit with differ.open: a page that leaves loses what Differ holds it to, and never rests.');
      if (!without && !page.arrivedDrawn && page.drawn) say('blank_until_shown', 'The card arrives blank: nothing was drawn until it was shown.', `Draw the first picture in plain code as the page loads, not in a requestAnimationFrame callback: no frame runs before a card is on screen (${clock}).`);
      if (!without && !page.arrivedDrawn && !page.drawn) say('nothing_drawn', 'The card stayed one flat colour from loading to the end of its run.', `Give ${name} a first screen that draws itself with no tap, and fix the errors listed for this page.`);
    }
    if (spoke && !without) {
      const { busy, code, frames, late } = page.shown, budget = budgets[kind];
      const lateFrames = kind === 'card' && frames >= budgets.frames && late / frames > budgets.late;
      const came = lateFrames ? `${late} of its ${frames} frames came late` : '';
      const lighter = `Draw only what changed, and nothing while nothing moves. Size a canvas by its box times devicePixelRatio, which Differ tells ${kind === 'card' ? 'a card as 1.5' : 'an open bit as 2'} at most. Draw shadows, blurs and gradients once, to a canvas kept aside, and reuse them. Move things with transform and opacity (${clock}).`;
      const elsewhere = 'Run the rehearsal on a computer with a graphics chip, or upload a draft and open its link on a phone.';
      if (software && page.webgl) unjudged.push({ code: 'weight_not_judged', page: name, message: `${name} draws with WebGL and this computer has no graphics chip: its processor does the drawing, many times slower than a phone's chip, so how the page ran here says nothing of its weight.`, recovery: elsewhere });
      else if ((software ? code : busy) > budget) say('heavy', software
        ? `${what}'s own code, styles and layout kept the slowed processor ${share(code)} busy while it was shown; ${a} should stay under ${share(budget)}.`
        : `${what} kept the slowed processor ${share(busy)} busy while it was shown, ${share(code)} of it in its own code, styles and layout; ${a} should stay under ${share(budget)}${came && `. ${came[0].toUpperCase()}${came.slice(1)}`}.`, lighter);
      else if (software && (busy > budget || lateFrames)) unjudged.push({ code: 'weight_not_judged', page: name,
        message: `${what}'s drawing kept this computer's slowed processor ${share(busy)} busy${came && `, and ${came}`}. This computer has no graphics chip, so its processor does the drawing, far slower than a phone's chip: that says little of a phone. The page's own code, styles and layout took ${share(code)}, within what ${a} may use.`, recovery: elsewhere });
      else if (lateFrames) say('frames_late', `${late} of the card's ${frames} frames came late, though the page kept the slowed processor only ${share(busy)} busy.`, `The time goes in what the browser paints, not in the page's code: a blur, a shadow or a filter over a large area, a picture far larger than its box, many layers moving at once. Draw those once, to a picture or a canvas kept aside, and move that with transform and opacity (${clock}).`);
    }
    if (spoke && kind === 'card') {
      // A card that left lost what it was held to with its address: that is told with its leaving.
      if (page.restedAfter === null && !page.left) say('never_rested', `The card had not come to rest ${page.shown.seconds} seconds after it was shown${page.requestsAfterShown ? `: ${count(page.requestsAfterShown, 'request')} began after it was shown` : ''}.`, `A card rests once ten seconds pass with no touch and nothing new arriving for it, and for its first half minute every file that arrives puts the rest off. Load what the first screen needs before it is shown, and keep polling, sockets and streams for the open bit (${clock}).`);
      if (page.atRest && page.atRest.changedPixels >= budgets.moved) {
        const plays = page.atRest.plays;
        say('moves_at_rest', `The card's picture went on changing at rest${plays.length ? `: ${list(plays)} ${plays.length > 1 ? 'play by themselves' : 'plays by itself'}, which no clock can hold` : ''}.`,
          plays.length ? 'Use a still picture and move it with CSS or code, or use a video element: Differ holds those.' : `Something Differ's clock does not hold is still drawing: a worker, messages from the network, or a picture that animates by itself. Keep those out of ${name} (${clock}).`);
      }
      if (page.atRest && page.atRest.cpu > budgets.cpu) say('works_at_rest', `The card went on using ${share(page.atRest.cpu)} of a processor at rest.`, `A worker and messages from the network run on through a rest, and a card is not told that it rests. Start them in the open bit, not in ${name} (${clock}).`);
      if (page.wokeAtTouch === false) say('touch_not_heard', 'A touch did not wake the resting card.', 'A touch wakes a card through its own page. One that lands in a frame of another site is never heard: put an element of your own over that frame, or keep the frame for the open bit.');
    }
    if (spoke && kind === 'open' && page.hidden.cpu > budgets.cpu) say('works_while_hidden', `${name} went on using ${share(page.hidden.cpu)} of a processor while it was hidden.`, `Differ rests a hidden page's frames, timers, animations and sound by itself. A worker and messages from the network run on: stop them in differ.on('hide') and start them again in differ.on('show').`);
    if (page.asks.length) {
      if (kind === 'card') say('asks_capture', `${name} asked for the ${list(page.asks)} as a card.`, 'A card is refused both. Ask in the open bit, after a tap.');
      else say('asks_capture', `${name} asked for the ${list(page.asks)} as it opened, before any tap.`, 'Ask after a tap. Someone asked before they have done anything says no, and the page keeps that answer.');
    }
    const most = told.width * told.dpr * told.height * told.dpr, big = page.canvases.find(canvas => canvas.width * canvas.height > budgets.canvas * most);
    if (big) say('oversized_canvas', `A canvas of ${big.width}×${big.height} pixels is more than ${name} can show: ${told.width * told.dpr}×${told.height * told.dpr} fills it at the ${told.dpr} pixels to a point it is told.`, 'Size a canvas by its box times devicePixelRatio, never by a number of your own: every pixel past that is drawn and thrown away.');
    if (page.errors.length) say('page_errors', `${count(page.errors.length, 'error')} in ${name}: ${page.errors.join('; ')}.`, 'Fix them: an error as a page starts usually leaves it half drawn.');
    if (page.failed.length) say('failed_requests', `${count(page.failed.length, 'request')} of ${name} failed: ${page.failed.join(', ')}.`, 'Put the files in the bundle, or correct their addresses: a bit loads its own files from its own folder.');
  }
  return { findings, unjudged };
}

// A page's run in a sentence or two.
export function summary(page, kind) {
  if (page.readyMs === null) return 'It never told Differ it was ready, so nothing else of it could be run.';
  const { seconds, busy, code, frames, late } = page.shown;
  const without = page.webglUnavailable ? "This computer's browser could not make the WebGL it asked for, so this is its run without it. " : '';
  const ran = `${kind === 'card' ? 'Shown' : 'Open'} for ${seconds} s it drew ${frames ? `${count(frames, 'frame')}, ${late || 'none'} late` : 'no frames'}; the slowed processor was ${share(busy)} busy, ${share(code)} with the page's own code.`;
  if (kind === 'open') return `${without}${ran} Hidden, it used ${share(page.hidden.cpu)} of a processor.`;
  const rest = page.restedAfter === null ? 'It had not come to rest when the rehearsal stopped waiting.'
    : `At rest after ${page.restedAfter} s and ${page.atRest.changedPixels >= budgets.moved ? 'still changing' : 'still'}; a touch ${page.wokeAtTouch ? 'woke it' : 'did not wake it'}.`;
  return `${without}${page.arrivedDrawn ? 'Arrived drawn' : 'Arrived blank'}. ${ran} ${rest}`;
}

// Differ's SDK as Control serves it with the publish skill, checked against
// the digest the skill lists it with. It is read each time: what the feed runs
// can change without a release of this helper.
export async function servedSDK() {
  const endpoint = publisher() + '/mcp';
  let timer;
  try {
    return await Promise.race([servedFile(endpoint, sdkFile), new Promise((_, refuse) => { timer = setTimeout(() => refuse(new Error('no answer in 30 seconds')), 30000); })]);
  } catch (error) {
    throw problem('sdk_unavailable', `Differ's SDK could not be read from ${endpoint} (${error.message}).`, 'Check that this computer can reach the publisher, then run the rehearsal again. Without it, upload a draft and open its link in Differ, which runs it under the same clock.');
  } finally { clearTimeout(timer); }
}

// What every report ends in: what the run stood in for, and what this
// computer does not weigh.
export const note = ({ rest, slow, software }) => `preview.html ran as a card of the phone app's feed (made ahead, ${CARD.fps} frames a second, ${CARD.dpr} pixels to a point, at rest after ${rest / 1000} s untouched) and index.html as the open bit, left untouched, under Differ's own SDK, on this computer with its processor slowed ${slow} times: a stand-in for a mid-range phone, not a phone.${software
  ? ' This computer has no graphics chip, so only a page\'s own code is weighed here, not its drawing.'
  : ' Only what a page\'s own main thread does is weighed here. What its drawing asks of a phone\'s graphics chip is not: a page that draws in every frame is worth seeing on a phone too, as a draft opened in Differ.'} Look at the pictures. Nothing was uploaded.`;

export async function rehearse(directory, { sdk: file, chrome: binary, rest = 10000, ahead = 2500, wait = 10000, patience = 8000, shown = 5000, watch = 1500, slow: told } = {}) {
  const artifact = requirePreview(pack(directory));
  const files = new Map(artifact.files.map(entry => [entry.path, Buffer.from(entry.content, 'base64')]));
  if (files.has('rules.html')) throw problem('runtime_rehearsal_required', 'This bit uses shared document state, which a rehearsal of static files cannot serve.', 'Rehearse it with the runtime check in publish-content/references/participation.md, or upload a draft and open its link in Differ.');
  // As the content Worker has it: the SDK goes inline, so it may hold nothing that would end its script.
  const usable = bytes => {
    if (/<\/script|<!--/i.test(bytes.toString('utf8'))) throw problem('sdk_unusable', 'This file cannot be put in a page as Differ puts its SDK in.', "Pass Differ's own SDK, or leave --sdk out to read it from the publisher.");
    return bytes;
  };
  const given = file ? usable(readFileSync(file)) : null;
  const browser = binary ?? requireChrome();
  const sdk = given ?? usable(await servedSDK());
  const server = serveFiles(files, `<script>${sdk.toString('utf8')}</script>`);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`, chrome = launch(browser);
  try {
    const [{ product }, info] = await Promise.all([chrome.send('Browser.getVersion'), chrome.send('SystemInfo.getInfo')]);
    const software = /software/.test(info.gpu?.featureStatus?.gpu_compositing ?? '');
    const paced = told === undefined ? await pace(chrome) : null, slow = told ?? paced.slow;
    const card = await runCard(chrome, `${origin}/preview.html`, { rest, ahead, wait, patience, watch, slow });
    const open = await runOpen(chrome, `${origin}/index.html`, { shown, wait, watch, slow });
    const folder = mkdtempSync(join(tmpdir(), 'differ-rehearsal-'));
    const keep = (name, picture) => { const path = join(folder, name); writeFileSync(path, picture); return path; };
    return {
      rehearsed: true, directory: artifact.root, sdk: 'sha256:' + createHash('sha256').update(sdk).digest('hex'),
      machine: { browser: product, ...(paced ? { paceMs: paced.ms } : {}), slowed: slow, graphics: software ? 'software' : 'hardware' },
      card: { ...card.run, summary: summary(card.run, 'card'), pictures: Object.fromEntries(Object.entries(card.pictures).map(([name, picture]) => [name, keep(`card-${name === 'atRest' ? 'at-rest' : name}.png`, picture)])) },
      open: { ...open.run, summary: summary(open.run, 'open'), pictures: { shown: keep('open-shown.png', open.pictures.shown) } },
      ...judge({ card: card.run, open: open.run }, { software }),
      note: note({ rest, slow, software }),
    };
  } finally {
    server.close();
    server.closeAllConnections();
    await chrome.close();
  }
}
