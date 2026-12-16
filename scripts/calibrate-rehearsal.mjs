// Explicit opt-in, read-only: the feed rehearsal's two runs against bits that
// are live, one at a time, as any visitor loads them. It is how the budgets in
// helper/rehearse.mjs are set against what phones measured, and how a change
// to them is checked. Nothing is published and nowhere is signed in to.
//
//   node scripts/calibrate-rehearsal.mjs OUT.jsonl [--every 7] [--only ID,ID] [--card] [--slow 4]
//   node scripts/calibrate-rehearsal.mjs --pace
//
// Each line of OUT is one bit: its id, what the computer draws with, how many
// times its processor was slowed, both runs whole, and what the rehearsal
// would tell of it. --only takes the first characters of bit ids; --card
// leaves the open bit out; --slow slows the processor that many times instead
// of by what the computer measures of itself. --pace runs no bit: it times
// this computer over the helper's piece of work ten times, which is how
// `reference` in helper/rehearse.mjs is read on the computer the budgets are
// set on. Run it on a computer that does nothing else: a build beside it
// shows up in every number.
import { appendFileSync, writeFileSync } from 'node:fs';
import { launch, requireChrome } from '../helper/chrome.mjs';
import { publisher } from '../helper/connection.mjs';
import { judge, pace, reference, runCard, runOpen } from '../helper/rehearse.mjs';

const args = process.argv.slice(2), out = args[0];
const option = name => { const at = args.indexOf(`--${name}`); return at < 0 ? null : args[at + 1]; };
if (out === '--pace') {
  const chrome = launch(requireChrome());
  try {
    for (let turn = 0; turn < 10; turn++) { const { ms, slow } = await pace(chrome); console.log(`${ms} ms, slowed ${slow} times (the reference is ${reference} ms)`); }
  } finally { await chrome.close(); }
  process.exit(0);
}
if (!out || out.startsWith('--')) {
  console.error('usage: node scripts/calibrate-rehearsal.mjs OUT.jsonl [--every 7] [--only ID,ID] [--card] [--slow 4]\n       node scripts/calibrate-rehearsal.mjs --pace');
  process.exit(2);
}
const every = Number(option('every') ?? 7), only = (option('only') ?? '').split(',').filter(Boolean), cardOnly = args.includes('--card');
const fixed = option('slow') === null ? null : Number(option('slow'));
const sleep = ms => new Promise(done => setTimeout(done, ms));

// Every live bit Search can list, with the two addresses of its current version.
async function live() {
  const api = `${publisher()}/v1/publishing/`;
  const get = async path => {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const response = await fetch(api + path, { headers: { 'user-agent': 'differ-rehearsal-calibration' }, signal: AbortSignal.timeout(40000) });
        if (response.ok) return await response.json();
        if (response.status < 500) return null;
      } catch { /* Tried again below. */ }
      await sleep(1500 * (attempt + 1));
    }
    throw new Error(`The publisher did not answer ${path}`);
  };
  const bits = new Map();
  const add = bit => {
    const versions = Array.isArray(bit?.versions) ? bit.versions : [];
    const version = versions.find(one => one.id === bit.currentVersionId) ?? versions.at(-1);
    if (typeof bit?.id === 'string' && version?.previewUrl && version?.runtimeUrl && !bits.has(bit.id)) bits.set(bit.id, { id: bit.id, preview: version.previewUrl, index: version.runtimeUrl });
  };
  for (const bit of (await get('explore'))?.bits ?? []) add(bit);
  for (const category of (await get('categories'))?.categories ?? []) {
    for (const bit of (await get(`explore?category=${encodeURIComponent(category.slug)}`))?.bits ?? []) add(bit);
  }
  return [...bits.values()].sort((a, b) => a.id < b.id ? -1 : 1);
}

const all = await live();
const chosen = only.length ? all.filter(bit => only.some(id => bit.id.startsWith(id))) : all.filter((_, at) => at % every === 0);
console.error(`${all.length} live bits, ${chosen.length} chosen`);
// As `rehearse` runs a bit.
const options = { rest: 10000, ahead: 2500, wait: 10000, patience: 8000, shown: 5000, watch: 1500 };
const browser = requireChrome();
writeFileSync(out, '');
for (const bit of chosen) {
  // A browser for each bit, so that one bit's leftovers are not the next one's weight.
  const chrome = launch(browser), row = { id: bit.id.slice(0, 8) };
  try {
    const info = await chrome.send('SystemInfo.getInfo');
    const software = /software/.test(info.gpu?.featureStatus?.gpu_compositing ?? '');
    const slow = fixed ?? (await pace(chrome)).slow;
    const card = (await runCard(chrome, bit.preview, { ...options, slow })).run;
    const open = cardOnly ? null : (await runOpen(chrome, bit.index, { ...options, slow })).run;
    const told = judge({ card, open }, { software });
    const short = finding => `${finding.page === 'preview.html' ? 'card' : 'open'}:${finding.code}`;
    Object.assign(row, { graphics: software ? 'software' : 'hardware', slowed: slow, card, open, findings: told.findings.map(short), unjudged: told.unjudged.map(short) });
  } catch (error) { row.error = String(error.message).slice(0, 200); } finally { await chrome.close(); }
  appendFileSync(out, JSON.stringify(row) + '\n');
  const { card, open } = row;
  console.error(row.error ? `${row.id} ${row.error}` : `${row.id} slowed ${row.slowed} card busy ${card.shown?.busy} code ${card.shown?.code} frames ${card.shown?.frames} late ${card.shown?.late} rested ${card.restedAfter}${open ? ` | open busy ${open.shown?.busy} code ${open.shown?.code}` : ''} | ${[...row.findings, ...row.unjudged.map(one => `(${one})`)].join(' ') || 'nothing to fix'}`);
}
