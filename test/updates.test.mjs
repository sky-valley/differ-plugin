import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { updateStatus, updateHint, turnOnUpdates } from '../helper/updates.mjs';

const source = { source: 'github', repo: 'sky-valley/differ-plugin' };
function claude(t, { known, settings } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'differ-claude-'));
  t.after(() => rmSync(root, { recursive: true }));
  mkdirSync(join(root, 'plugins'));
  if (known) writeFileSync(join(root, 'plugins', 'known_marketplaces.json'), JSON.stringify(known));
  if (settings !== undefined) writeFileSync(join(root, 'settings.json'), typeof settings === 'string' ? settings : JSON.stringify(settings, null, 2), { mode: 0o644 });
  return { root, env: { CLAUDE_CONFIG_DIR: root }, settings: () => JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) };
}

test('an install from elsewhere is not ours to update', t => {
  const { env } = claude(t, { known: { other: { source } } });
  assert.deepEqual(updateStatus({ env }), { applies: false });
  assert.deepEqual(updateHint({ env }), {});
  assert.throws(() => turnOnUpdates({ env }), { code: 'not_claude_code_marketplace' });
});

test('a third-party marketplace is off until the human turns it on', t => {
  const { env } = claude(t, { known: { differ: { source } } });
  const status = updateStatus({ env });
  assert.equal(status.autoUpdate, false);
  assert.match(status.offer, /only after the human agrees/);
  assert.equal(updateHint({ env }).updates.autoUpdate, false);
});

test('settings decide before known_marketplaces.json', t => {
  const { env } = claude(t, { known: { differ: { source, autoUpdate: true } }, settings: { extraKnownMarketplaces: { differ: { source, autoUpdate: false } } } });
  assert.equal(updateStatus({ env }).autoUpdate, false);
});

test('turning it on writes only the Differ entry and keeps the rest of settings', t => {
  const kept = { theme: 'dark', env: { KEEP: '1' }, extraKnownMarketplaces: { other: { source: { source: 'github', repo: 'a/b' } }, differ: { source, note: 'mine' } } };
  const home = claude(t, { known: { differ: { source } }, settings: kept });
  const answer = turnOnUpdates({ env: home.env });
  assert.equal(answer.changed, true);
  assert.match(answer.next, /next session/);
  assert.equal(answer.autoUpdate, true);
  assert.equal(answer.offer, undefined);
  const after = home.settings();
  assert.deepEqual(after.extraKnownMarketplaces.differ, { source, note: 'mine', autoUpdate: true });
  assert.deepEqual({ ...after, extraKnownMarketplaces: { ...after.extraKnownMarketplaces, differ: kept.extraKnownMarketplaces.differ } }, kept);
  assert.equal(statSync(join(home.root, 'settings.json')).mode & 0o777, 0o644, 'the file keeps its permissions');
  assert.deepEqual(updateHint({ env: home.env }), {}, 'nothing left to offer');
  assert.equal(turnOnUpdates({ env: home.env }).changed, false);
});

test('a missing settings file is created with the marketplace source', t => {
  const home = claude(t, { known: { differ: { source } } });
  turnOnUpdates({ env: home.env });
  assert.deepEqual(home.settings(), { extraKnownMarketplaces: { differ: { source, autoUpdate: true } } });
});

test('a settings file that is not JSON is never overwritten', t => {
  const home = claude(t, { known: { differ: { source } }, settings: '{ // mine\n}' });
  assert.throws(() => turnOnUpdates({ env: home.env }), { code: 'unreadable_settings' });
  assert.equal(readFileSync(join(home.root, 'settings.json'), 'utf8'), '{ // mine\n}');
  assert.deepEqual(updateHint({ env: home.env }), {}, 'a status report does not fail over it');
});

test('the updater switched off is reported, and only the human lifts it', t => {
  const home = claude(t, { known: { differ: { source } }, settings: { env: { DISABLE_AUTOUPDATER: '1' } } });
  const answer = turnOnUpdates({ env: home.env });
  assert.deepEqual(answer.blockedBy, ['DISABLE_AUTOUPDATER']);
  assert.match(answer.note, /FORCE_AUTOUPDATE_PLUGINS=1/);
  assert.match(answer.next, /updates no plugin while DISABLE_AUTOUPDATER is set/);
  assert.equal(home.settings().env.FORCE_AUTOUPDATE_PLUGINS, undefined, 'never set for them');
  assert.ok(updateHint({ env: home.env }).updates, 'still worth saying while blocked');
  assert.equal(updateStatus({ env: { ...home.env, FORCE_AUTOUPDATE_PLUGINS: '1' } }).blockedBy, undefined);
  assert.equal(updateStatus({ env: { ...home.env, DISABLE_AUTOUPDATER: '0' } }).blockedBy, undefined, 'the process environment wins over settings');
});
