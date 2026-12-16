import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, note, reference, slowdown, summary } from '../helper/rehearse.mjs';

// What a rehearsal measures of a bit with nothing to fix.
const healthy = () => ({
  card: { page: 'preview.html', readyMs: 300, loadedMs: 350, left: null, arrivedDrawn: true, drawn: true,
    shown: { seconds: 10, busy: 0.12, code: 0.04, frames: 299, late: 0, worstGapMs: 34, ownWorkMs: 90 }, restedAfter: 10, atRest: { changedPixels: 0, cpu: 0, plays: [] }, wokeAtTouch: true,
    asks: [], errors: [], failed: [], requests: 3, requestsAfterShown: 0, heapBytes: 1300000, canvases: [{ width: 585, height: 780 }], webgl: false },
  open: { page: 'index.html', readyMs: 300, loadedMs: 350, shown: { seconds: 5, busy: 0.4, code: 0.2, frames: 300, late: 12, worstGapMs: 70, ownWorkMs: 600 }, hidden: { cpu: 0 },
    asks: [], errors: [], failed: [], requests: 4, heapBytes: 2600000, canvases: [{ width: 780, height: 1386 }], webgl: false },
});
const named = list => list.map(entry => `${entry.page}: ${entry.code}`);
const judged = (change, options) => { const run = healthy(); change(run); const { findings, unjudged } = judge(run, options); return { fix: named(findings), unknown: named(unjudged) }; };
const software = { software: true };

test('a bit with nothing to fix is told nothing', () => {
  assert.deepEqual(judge(healthy()), { findings: [], unjudged: [] });
  assert.deepEqual(judge(healthy(), software), { findings: [], unjudged: [] });
});

test('each thing a page does wrong is named once, for its page', () => {
  for (const [want, change, why] of [
    [['preview.html: page_silent'], run => { run.card.readyMs = null; run.card.arrivedDrawn = false; run.card.drawn = false; run.card.restedAfter = null; run.card.wokeAtTouch = null; delete run.card.shown; }],
    [['preview.html: page_left'], run => { run.card.left = '/level2.html'; }],
    [['preview.html: page_left'], run => { run.card.left = '/level2.html'; run.card.restedAfter = null; run.card.atRest = null; run.card.wokeAtTouch = null; }, 'a card that left lost its rest with its address: said once, with the leaving'],
    [['preview.html: blank_until_shown'], run => { run.card.arrivedDrawn = false; }],
    [['preview.html: nothing_drawn'], run => { run.card.arrivedDrawn = false; run.card.drawn = false; }],
    [['preview.html: heavy'], run => { run.card.shown.busy = 0.21; }],
    [[], run => { run.card.shown.busy = 0.2; }],
    [['preview.html: frames_late'], run => { run.card.shown.late = 31; }],
    [[], run => { run.card.shown.late = 29; }],
    [[], run => { run.card.shown.frames = 19; run.card.shown.late = 19; }, 'too few frames to say that they came late'],
    [['preview.html: heavy'], run => { run.card.shown.busy = 0.9; run.card.shown.late = 200; }, 'a busy processor and late frames are one finding'],
    [['preview.html: heavy'], run => { run.card.shown.busy = 0.9; run.card.webgl = true; }, 'with a graphics chip a WebGL page is weighed like any other'],
    [['preview.html: never_rested'], run => { run.card.restedAfter = null; run.card.atRest = null; run.card.wokeAtTouch = null; }],
    [['preview.html: moves_at_rest'], run => { run.card.atRest.changedPixels = 16; }],
    [[], run => { run.card.atRest.changedPixels = 15; }],
    [['preview.html: works_at_rest'], run => { run.card.atRest.cpu = 0.06; }],
    [[], run => { run.card.atRest.cpu = 0.05; }],
    [['preview.html: touch_not_heard'], run => { run.card.wokeAtTouch = false; }],
    [['preview.html: asks_capture'], run => { run.card.asks = ['camera']; }],
    [['preview.html: oversized_canvas'], run => { run.card.canvases = [{ width: 1170, height: 1560 }]; }],
    [[], run => { run.card.canvases = [{ width: 780, height: 1040 }]; }, 'a canvas at two pixels to a point is more than a card is told, but not worth a word'],
    [['preview.html: page_errors'], run => { run.card.errors = ['ReferenceError: start is not defined (preview.html:12)']; }],
    [['preview.html: failed_requests'], run => { run.card.failed = ['/scores.json (404)']; }],
    [['index.html: page_silent'], run => { run.open.readyMs = null; delete run.open.shown; delete run.open.hidden; }],
    [['index.html: heavy'], run => { run.open.shown.busy = 0.71; }],
    [[], run => { run.open.shown.busy = 0.7; }],
    [[], run => { run.open.shown.late = 290; }, 'an open bit is weighed by how busy it keeps the processor, not by the frames of its first seconds'],
    [['index.html: works_while_hidden'], run => { run.open.hidden.cpu = 0.2; }],
    [['index.html: asks_capture'], run => { run.open.asks = ['microphone']; }],
    [['index.html: oversized_canvas'], run => { run.open.canvases = [{ width: 1560, height: 2772 }]; }],
    [['index.html: page_errors', 'index.html: failed_requests'], run => { run.open.errors = ['x']; run.open.failed = ['/a.png (404)']; }],
    [['preview.html: blank_until_shown', 'preview.html: heavy', 'index.html: heavy'], run => { run.card.arrivedDrawn = false; run.card.shown.busy = 0.5; run.open.shown.busy = 0.9; }],
  ]) assert.deepEqual(judged(change), { fix: want, unknown: [] }, why ?? (want.join(', ') || 'within what a page may do'));
});

// With no graphics chip the processor draws every pixel, far slower than a
// phone's chip does: a page is weighed there by its own code alone, and one
// whose drawing kept the computer busy is not called heavy.
test('a computer that draws with its processor weighs only what it can', () => {
  for (const [fix, unknown, change, why] of [
    [[], ['preview.html: weight_not_judged'], run => { run.card.shown.busy = 0.95; }, 'busy with drawing, light in its code'],
    [[], [], run => { run.card.shown.busy = 0.2; }],
    [['preview.html: heavy'], [], run => { run.card.shown.busy = 0.95; run.card.shown.code = 0.21; }, 'its own code is over what a card may use'],
    [[], ['preview.html: weight_not_judged'], run => { run.card.shown.busy = 0.95; run.card.shown.code = 0.2; }],
    [[], ['preview.html: weight_not_judged'], run => { run.card.shown.late = 31; }, 'late frames say little where the processor draws them'],
    [[], ['preview.html: weight_not_judged'], run => { run.card.webgl = true; }, 'WebGL without a chip says nothing, however it ran'],
    [[], ['preview.html: weight_not_judged'], run => { run.card.webgl = true; run.card.shown.busy = 1; run.card.shown.code = 0.9; }, 'even its code waits on the drawing there'],
    [['index.html: heavy'], [], run => { run.open.shown.busy = 1; run.open.shown.code = 0.71; }],
    [[], ['index.html: weight_not_judged'], run => { run.open.shown.busy = 1; run.open.shown.code = 0.7; }],
    [[], ['index.html: weight_not_judged'], run => { run.open.webgl = true; }],
    [['preview.html: asks_capture'], ['preview.html: weight_not_judged'], run => { run.card.shown.busy = 0.95; run.card.asks = ['camera']; }, 'what a run can tell is still told'],
  ]) assert.deepEqual(judged(change, software), { fix, unknown }, why);
});

// Chrome makes a page no WebGL context where it finds no graphics chip it
// will use and nothing to draw with in its place, and any browser makes none
// for a page that asks for a fast one only where the processor would do the
// drawing. Such a page ran its failure, not itself: it is told that once, and
// is not blamed for what it could not draw.
test('a page this computer could make no WebGL for is told so, and not blamed for what it drew without it', () => {
  const without = (change, options) => judged(run => { Object.assign(run.card, { webgl: true, webglUnavailable: true }); change(run); }, options);
  for (const [fix, change, why] of [
    [[], () => {}, 'said once, as something this computer could not tell'],
    [[], run => { run.card.arrivedDrawn = false; run.card.drawn = false; }, 'a card that stayed blank without it is not told it draws nothing'],
    [[], run => { run.card.arrivedDrawn = false; }, 'nor that it arrives blank'],
    [[], run => { run.card.shown.busy = 0.9; run.card.shown.code = 0.8; run.card.shown.late = 200; }, 'how its failure ran says nothing of how it runs'],
    [['preview.html: page_errors'], run => { run.card.errors = ["TypeError: Cannot read properties of null (reading 'clearColor') (/preview.html:3)"]; }, 'its errors are still listed'],
    [['preview.html: never_rested', 'preview.html: asks_capture', 'preview.html: failed_requests'], run => { run.card.restedAfter = null; run.card.atRest = null; run.card.wokeAtTouch = null; run.card.asks = ['camera']; run.card.failed = ['/scores.json (404)']; }, 'what does not hang on its drawing is still told'],
  ]) for (const options of [undefined, software]) assert.deepEqual(without(change, options), { fix, unknown: ['preview.html: webgl_unavailable'] }, `${why}${options ? ', with no graphics chip either' : ''}`);
  assert.deepEqual(judged(run => { Object.assign(run.open, { webgl: true, webglUnavailable: true }); run.open.shown.busy = 1; run.open.hidden.cpu = 0.2; }),
    { fix: ['index.html: works_while_hidden'], unknown: ['index.html: webgl_unavailable'] }, 'an open bit likewise');
  assert.deepEqual(judged(run => { Object.assign(run.card, { webgl: true, webglUnavailable: true, readyMs: null, arrivedDrawn: false, drawn: false, restedAfter: null, wokeAtTouch: null }); delete run.card.shown; }),
    { fix: ['preview.html: page_silent'], unknown: ['preview.html: webgl_unavailable'] }, 'a page that never spoke is told both');

  const run = healthy();
  Object.assign(run.card, { webgl: true, webglUnavailable: true });
  const { unjudged: [told] } = judge(run);
  assert.match(told.message, /^preview\.html asked for WebGL and this computer's browser could not make it one\b.*not how it runs on a phone/);
  assert.match(told.message, /error/, 'an error listed beside it may be this and nothing else');
  assert.match(told.recovery, /browser makes WebGL.*draft.*phone/);
  assert.equal(summary(run.card, 'card'), "This computer's browser could not make the WebGL it asked for, so this is its run without it. Arrived drawn. Shown for 10 s it drew 299 frames, none late; the slowed processor was 12% busy, 4% with the page's own code. At rest after 10 s and still; a touch woke it.");
});

test('every finding says what was seen, in numbers where there are any, and a way out', () => {
  const run = healthy();
  Object.assign(run.card, { arrivedDrawn: false, restedAfter: null, wokeAtTouch: false, asks: ['camera', 'microphone'], errors: ['a', 'b'], failed: ['/x.json (404)'], requestsAfterShown: 14, canvases: [{ width: 1170, height: 1560 }] });
  Object.assign(run.card.shown, { busy: 0.62, code: 0.31, frames: 120, late: 40 });
  run.card.atRest = { changedPixels: 900, cpu: 0.41, plays: ['an animated GIF'] };
  Object.assign(run.open, { asks: ['camera'], hidden: { cpu: 0.3 } });
  Object.assign(run.open.shown, { busy: 0.85, code: 0.8 });
  const said = list => Object.fromEntries(list.map(entry => [`${entry.page}: ${entry.code}`, entry.message]));
  const plain = entries => { for (const entry of entries) {
    assert.ok(entry.message.length > 20 && entry.recovery.length > 40, `${entry.code} says what happened and what to do`);
    assert.doesNotMatch(entry.message + entry.recovery, /undefined|NaN|null|\.\./, entry.code);
  } };

  const { findings, unjudged } = judge(run);
  plain(findings);
  assert.deepEqual(unjudged, []);
  const fix = said(findings);
  assert.match(fix['preview.html: heavy'], /62% busy.*31% of it in its own code.*under 20%\. 40 of its 120 frames came late\.$/);
  assert.match(fix['preview.html: never_rested'], /14 requests began after it was shown/);
  assert.match(fix['preview.html: moves_at_rest'], /an animated GIF plays by itself/);
  assert.match(fix['preview.html: works_at_rest'], /41%/);
  assert.match(fix['preview.html: asks_capture'], /camera and microphone/);
  assert.match(fix['preview.html: oversized_canvas'], /1170×1560.*585×780/);
  assert.match(fix['preview.html: page_errors'], /2 errors.*a; b/);
  assert.match(fix['index.html: heavy'], /85% busy.*under 70%\.$/);
  assert.match(fix['index.html: works_while_hidden'], /30%/);

  // The same run where the processor draws: the code is still over, and says so in its own number.
  const drawn = judge(run, software);
  plain([...drawn.findings, ...drawn.unjudged]);
  assert.match(said(drawn.findings)['preview.html: heavy'], /own code, styles and layout kept the slowed processor 31% busy.*under 20%\.$/);
  assert.match(said(drawn.findings)['index.html: heavy'], /80% busy.*under 70%/);

  const one = (change, options) => { const fine = healthy(); change(fine); const result = judge(fine, options); plain([...result.findings, ...result.unjudged]); return result.findings[0] ?? result.unjudged[0]; };
  assert.match(one(fine => { fine.card.left = '/level2.html'; fine.card.restedAfter = null; fine.card.atRest = null; fine.card.wokeAtTouch = null; }).message, /left for another address as it ran: \/level2\.html\.$/);
  const late = one(fine => { fine.card.shown.late = 40; });
  assert.match(late.message, /^40 of the card's 299 frames came late, though the page kept the slowed processor only 12% busy\.$/, 'frames late with the processor idle is its own finding, not a busy processor');
  assert.match(late.recovery, /blur|shadow|filter/, 'what costs time with no code running is what the browser paints');
  const busy = one(fine => { fine.card.shown.busy = 0.95; fine.card.shown.late = 40; }, software);
  assert.match(busy.message, /drawing kept this computer's slowed processor 95% busy, and 40 of its 299 frames came late\. This computer has no graphics chip.*took 4%/);
  assert.match(busy.recovery, /graphics chip.*phone/, 'what could not be judged says where it can be');
  assert.match(one(fine => { fine.card.webgl = true; }, software).message, /WebGL.*no graphics chip/);
  const quiet = one(fine => { fine.card.restedAfter = null; fine.card.atRest = null; fine.card.wokeAtTouch = null; });
  assert.doesNotMatch(quiet.message, /request/, 'no requests after the show, so none are blamed');
  assert.match(one(fine => { fine.card.restedAfter = null; fine.card.atRest = null; fine.card.wokeAtTouch = null; fine.card.requestsAfterShown = 1; }).message, /1 request began after it was shown/);
  assert.match(one(fine => { fine.card.atRest.changedPixels = 400; }).message, /^The card's picture went on changing at rest\.$/);
});

test('a page is summed up in a sentence or two an agent can pass on', () => {
  const run = healthy();
  assert.equal(summary(run.card, 'card'), "Arrived drawn. Shown for 10 s it drew 299 frames, none late; the slowed processor was 12% busy, 4% with the page's own code. At rest after 10 s and still; a touch woke it.");
  assert.equal(summary(run.open, 'open'), "Open for 5 s it drew 300 frames, 12 late; the slowed processor was 40% busy, 20% with the page's own code. Hidden, it used 0% of a processor.");
  Object.assign(run.card, { arrivedDrawn: false, restedAfter: null, atRest: null, wokeAtTouch: null });
  run.card.shown.frames = 0;
  assert.equal(summary(run.card, 'card'), "Arrived blank. Shown for 10 s it drew no frames; the slowed processor was 12% busy, 4% with the page's own code. It had not come to rest when the rehearsal stopped waiting.");
  run.card.atRest = { changedPixels: 900, cpu: 0, plays: [] };
  Object.assign(run.card, { restedAfter: 10.2, wokeAtTouch: false });
  assert.match(summary(run.card, 'card'), /At rest after 10\.2 s and still changing; a touch did not wake it\.$/);
  run.card.readyMs = null;
  assert.equal(summary(run.card, 'card'), 'It never told Differ it was ready, so nothing else of it could be run.');
});

// Every report ends in what the run stood in for and what it could not weigh.
// On a computer with a graphics chip that is the drawing a phone's chip pays
// for: a card that redraws a canvas thirty times a second with little code
// kept a MacBook's slowed main thread 13% busy and a Fairphone 4 at 2.2 of its
// 8 cores (2026-12-16).
test('the note says what the run stood in for and what this computer does not weigh', () => {
  const chip = note({ rest: 10000, slow: 4, software: false }), none = note({ rest: 10000, slow: 4, software: true });
  for (const said of [chip, none]) {
    assert.match(said, /^preview\.html ran as a card of the phone app's feed \(made ahead, 30 frames a second, 1\.5 pixels to a point, at rest after 10 s untouched\) and index\.html as the open bit/);
    assert.match(said, /processor slowed 4 times: a stand-in for a mid-range phone, not a phone\./);
    assert.match(said, / Look at the pictures\. Nothing was uploaded\.$/);
  }
  assert.match(chip, /Only what a page's own main thread does is weighed.*phone's graphics chip.*draft opened in Differ/);
  assert.doesNotMatch(chip, /no graphics chip/);
  assert.match(none, /This computer has no graphics chip, so only a page's own code is weighed here, not its drawing\./);
  assert.doesNotMatch(none, /main thread/);
  assert.match(note({ rest: 3000, slow: 2, software: false }), /at rest after 3 s untouched.*slowed 2 times/);
});

// A page's share of the slowed processor is weighed against budgets set on
// one computer. Left at four times everywhere, a card that kept that computer
// 27% busy would keep one half again as fast 18% busy and pass, and one half
// as fast 54%: so each computer is slowed by how fast it does the same work.
test('a computer is slowed by how fast it is against the one the budgets were set on', () => {
  assert.ok(reference > 1 && reference < 1000, `the work takes the reference computer ${reference} ms`);
  assert.equal(slowdown(reference), 4, 'the computer the budgets were set on is slowed four times');
  assert.equal(slowdown(reference / 2), 8, 'one twice as fast, eight times');
  assert.equal(slowdown(reference * 2), 2, 'one half as fast, twice');
  assert.equal(slowdown(reference * 1.6), 2.5);
  assert.equal(slowdown(reference * 100), 1, 'no computer is sped up');
  assert.equal(slowdown(reference / 100), 20, "none is slowed more than the browser's own tools go");
});
