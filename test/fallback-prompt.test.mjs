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
