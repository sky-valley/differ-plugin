import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// docs/make-without-setup.md carries the web app's Create prompt for an agent
// that has neither the plugin nor the connector. Differ holds the clock of a
// bit's pages, so that prompt asks for no pause code and says what the clock
// does ask of a bit, as the publish skill does (references/clock.md). The box
// is a copy made from the web app's prompt: one made from an old prompt, or
// edited by hand, loses a rule here and nowhere else.
test('the prompt for making a bit without setup says what Differ\'s clock asks of it', async () => {
  const page = await readFile(new URL('../docs/make-without-setup.md', import.meta.url), 'utf8');
  const box = page.match(/````text\n([\s\S]*?)````/);
  assert.ok(box, 'the page has no prompt box');
  const prompt = box[1];
  for (const rule of [
    'write no pause or resume code',
    "never stop something in differ.on('hide') that differ.on('show') does not start again",
    'draw its first picture in plain code as the page loads',
    'never by a fixed step a frame',
    'stands still after ten seconds',
    'Differ cannot hold',
    'never as the page loads or is shown',
  ]) {
    assert.ok(prompt.includes(rule), `the prompt lacks: ${rule}`);
  }
  assert.doesNotMatch(prompt, /pause them on differ\.on\('hide'\)/);
});

// The same prompt says what a bit should weigh and how its files are written,
// as the publish skill does (references/weight.md): bits over 2 MiB draw much
// slower on phones, and more people leave before they do.
test('the prompt for making a bit without setup says what a bit should weigh', async () => {
  const page = await readFile(new URL('../docs/make-without-setup.md', import.meta.url), 'utf8');
  const prompt = page.match(/````text\n([\s\S]*?)````/)[1];
  for (const rule of [
    'aim for a bit under 2 MiB',
    'only what that picture needs',
    'as base64',
    'MP3 or OGG, never WAV',
    'never in the preview',
    'from another site or a CDN',
    'unminified',
  ]) {
    assert.ok(prompt.includes(rule), `the prompt lacks: ${rule}`);
  }
});

// On phones, Differ can close and reload a bit's WebView under memory pressure
// (gdiffer #698), so the fallback prompt asks bits to persist progress and
// restore cleanly on load.
test('the prompt for making a bit without setup says to persist progress across reloads', async () => {
  const page = await readFile(new URL('../docs/make-without-setup.md', import.meta.url), 'utf8');
  const prompt = page.match(/````text\n([\s\S]*?)````/)[1];
  for (const rule of [
    'When memory is tight',
    "reclaim and reload the bit's page",
    'save progress to localStorage or IndexedDB',
    'beforeunload or pagehide',
    'Restore progress on load',
    'Keep preview.html independent of saved progress',
  ]) {
    assert.ok(prompt.includes(rule), `the prompt lacks: ${rule}`);
  }
});

// Shareable posts make Share a link and Make your own primary and keep Save as
// image secondary.
test('the prompt for making a bit without setup leads with Share a link and Make your own', async () => {
  const page = await readFile(new URL('../docs/make-without-setup.md', import.meta.url), 'utf8');
  const prompt = page.match(/````text\n([\s\S]*?)````/)[1];
  assert.match(prompt, /two actions primary:[\s\S]*1\. Share a link[\s\S]*2\. Make your own[\s\S]*Save as image secondary/);
  assert.doesNotMatch(prompt, /Only when neither fits/);
});
