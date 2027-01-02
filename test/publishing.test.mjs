import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeControl } from './fake-control.mjs';

const bundle = fileURLToPath(new URL('../plugins/differ/scripts/differ.cjs', import.meta.url));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const b64 = text => Buffer.from(text).toString('base64');
const preview = '<p>Tap to open</p>';
const lines = requests => requests.map(r => `${r.method} ${r.path}`);
// A version's files as Control keeps them: each path's SHA-256.
const digests = files => Object.fromEntries(Object.entries(files).map(([path, text]) => [path, createHash('sha256').update(text).digest('hex')]));
const uploads = control => control.calls().filter(r => r.method === 'POST' && r.path.endsWith('/versions'));

// Each test drives the bundled CLI, as agents and the MCP bridge do, against a
// fresh fake Control with a private configuration file.
async function harness(t) {
  const control = await fakeControl();
  const root = mkdtempSync(join(tmpdir(), 'differ-publishing-'));
  t.after(async () => { await control.close(); rmSync(root, { recursive: true }); });
  const env = { ...process.env, DIFFER_PUBLISH_URL: control.origin, DIFFER_CONFIG: join(root, 'publisher.json'), CLAUDE_CONFIG_DIR: join(root, 'claude') };
  const cli = (...args) => new Promise((resolve, reject) => execFile(process.execPath, [bundle, ...args], { env, encoding: 'utf8', timeout: 30_000 }, (error, stdout, stderr) => {
    try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`differ ${args.join(' ')} failed: ${stderr || stdout || error}`)); }
  }));
  const bit = (name, files) => {
    const directory = join(root, name); mkdirSync(directory);
    for (const [path, text] of Object.entries(files)) writeFileSync(join(directory, path), text);
    return directory;
  };
  const config = () => json(env.DIFFER_CONFIG);
  const state = directory => json(join(directory, '.differ', 'state.json'));
  // Time passes locally: the next connection-status may poll immediately.
  const pollNow = () => writeFileSync(env.DIFFER_CONFIG, JSON.stringify({ ...config(), pendingConnection: { ...config().pendingConnection, nextPollAt: 0 } }));
  async function connectAs(handle) {
    await cli('connect');
    control.approve(handle);
    const connected = await cli('connection-status');
    assert.equal(connected.state, 'connected', JSON.stringify(connected));
  }
  return { control, cli, bit, config, state, env, pollNow, connectAs };
}

test('guest publishing reserves once, uploads a draft with the upload pass as a bearer and the caption, and returns the reservation claim link', async t => {
  const h = await harness(t);
  const html = '<!doctype html><title>Guest piece</title><link rel="stylesheet" href="style.css"><h1>One</h1>';
  const css = 'h1{color:red}';
  const directory = h.bit('guest', { 'preview.html': preview, 'index.html': html, 'style.css': css });

  const first = await h.cli('publish', directory, '--caption', '  Tap the\nred one  ');
  const id = first.bitId;
  assert.match(id, uuid);
  const [reserve, upload, ...others] = h.control.calls();
  assert.deepEqual(others, [], 'no capabilities read to build a claim link');
  assert.deepEqual([reserve.method, reserve.path, reserve.authorization, reserve.contentType], ['POST', `/v1/publishing/bits/${id}/reservation`, undefined, 'application/json']);
  assert.deepEqual(Object.keys(reserve.body), ['ownerProof']);
  assert.match(reserve.body.ownerProof, /^[a-f0-9]{64}$/);
  const pass = h.control.bit(id).uploadToken;
  assert.equal(reserve.response.uploadToken, pass);
  assert.deepEqual([upload.method, upload.path, upload.authorization, upload.contentType], ['POST', `/v1/publishing/bits/${id}/versions`, `Bearer ${pass}`, 'application/json']);
  assert.deepEqual(Object.keys(upload.body).sort(), ['caption', 'expectedVersionId', 'files', 'publish', 'requestId']);
  assert.equal(upload.body.publish, false, "a guest's upload is a draft until they post it");
  assert.equal(upload.body.expectedVersionId, null);
  assert.equal(upload.body.caption, 'Tap the\nred one', 'the caption is sent trimmed, never taken from the page title');
  assert.match(upload.body.requestId, uuid);
  assert.deepEqual(upload.body.files, [{ path: 'index.html', content: b64(html) }, { path: 'preview.html', content: b64(preview) }, { path: 'style.css', content: b64(css) }]);

  assert.equal(first.state, 'succeeded');
  assert.equal(first.draft, true);
  assert.equal(first.versionId, h.control.bit(id).draft.id);
  assert.equal(h.control.bit(id).versions.length, 0, 'nothing is public');
  assert.equal(first.url, `https://app.test/create/${id}`);
  assert.equal(first.claimUrl, h.control.claimUrl(id, reserve.body.ownerProof));
  assert.equal(first.claimLinkPrivate, true);
  assert.match(first.notice, /draft, not posted/i);
  assert.match(first.notice, /only you/i);
  assert.equal(first.expiresAt, h.control.bit(id).expiresAt);
  assert.equal(first.contentVerified, false);
  assert.deepEqual(h.state(directory).bit, { id, mode: 'guest', ownerProof: reserve.body.ownerProof, uploadToken: pass, claimUrl: first.claimUrl });
  assert.deepEqual(json(join(directory, 'differ-bit.json')), { version: 1, publisher: h.control.origin, bitId: id, versionId: first.versionId, caption: 'Tap the\nred one' });

  writeFileSync(join(directory, 'index.html'), html.replace('One', 'Two'));
  h.control.reset();
  const second = await h.cli('publish', directory);
  const [update, ...extra] = h.control.calls();
  assert.deepEqual(extra, [], 'a new version reuses the reservation');
  assert.deepEqual([update.method, update.path, update.authorization], ['POST', `/v1/publishing/bits/${id}/versions`, `Bearer ${pass}`]);
  assert.equal(update.body.expectedVersionId, first.versionId, 'the next upload replaces the draft');
  assert.equal(update.body.publish, false);
  assert.equal(update.body.caption, 'Tap the\nred one', 'the saved caption carries to the next version of the same bit');
  assert.notEqual(update.body.requestId, upload.body.requestId);
  assert.equal(second.claimUrl, first.claimUrl);

  h.control.reset();
  const status = await h.cli('status', directory);
  assert.deepEqual(h.control.calls().map(({ method, path, authorization, contentType, body }) => ({ method, path, authorization, contentType, body })),
    [{ method: 'GET', path: `/v1/publishing/bits/${id}/operations/${update.body.requestId}`, authorization: `Bearer ${pass}`, contentType: undefined, body: undefined }]);
  assert.equal(status.state, 'succeeded');
  assert.equal(status.versionId, second.versionId);
  assert.equal(status.claimUrl, first.claimUrl);

  h.control.reset();
  assert.equal((await h.cli('publish', directory)).versionId, second.versionId);
  assert.deepEqual(lines(h.control.calls()), [`GET /v1/publishing/bits/${id}/operations/${update.body.requestId}`], 'unchanged content is not uploaded again');

  h.control.reset();
  const remote = await h.cli('get-bit', id);
  assert.deepEqual(h.control.calls().map(r => [r.method, r.path, r.authorization]), [['GET', `/v1/publishing/bits/${id}`, undefined]]);
  assert.equal(remote.code, 'bit_not_ready', 'a draft is not public');
  assert.equal(h.control.bit(id).draft.id, second.versionId);
});

test('an unknown outcome keeps the exact saved request; a 4xx rejection drops it', async t => {
  const h = await harness(t);
  const directory = h.bit('retry', { 'preview.html': preview, 'index.html': '<title>Retry</title>v1' });
  const edit = text => writeFileSync(join(directory, 'index.html'), `<title>Retry</title>${text}`);
  const first = await h.cli('publish', directory);
  const id = first.bitId;

  edit('v2');
  h.control.reset();
  h.control.failNextVersion(503, 'content_unavailable');
  assert.equal((await h.cli('publish', directory)).code, 'content_unavailable');
  const [failed] = uploads(h.control);
  assert.deepEqual(failed.body.changedFiles.map(file => file.path), ['index.html']);
  const pending = h.state(directory).pending;
  h.control.reset();
  const retried = await h.cli('publish', directory);
  const [check, resend] = h.control.calls();
  assert.deepEqual(lines([check, resend]), [`GET /v1/publishing/bits/${id}/operations/${pending.requestId}`, `POST /v1/publishing/bits/${id}/versions`]);
  assert.deepEqual(check.response, { state: 'unknown', requestId: pending.requestId });
  assert.equal(resend.body.requestId, pending.requestId);
  assert.equal(resend.body.expectedVersionId, first.versionId);
  assert.deepEqual(resend.body, failed.body, 'the retry is the request that was saved, the same changes to the same version');
  assert.equal(retried.state, 'succeeded');
  assert.equal(h.state(directory).pending, undefined);

  edit('v3');
  writeFileSync(join(directory, 'notes.txt'), 'added with v3');
  h.control.failNextVersion(503, 'content_unavailable', { commit: true });
  assert.equal((await h.cli('publish', directory)).code, 'content_unavailable');
  h.control.reset();
  const recovered = await h.cli('publish', directory);
  assert.equal(recovered.recovered, true);
  assert.equal(recovered.versionId, h.control.bit(id).draft.id);
  assert.deepEqual(h.control.calls().map(r => r.method), ['GET'], 'a committed request is recovered, not uploaded again');

  // What was recovered is what Differ keeps now: the next upload changes it.
  edit('v3 again');
  h.control.reset();
  assert.equal((await h.cli('publish', directory)).state, 'succeeded');
  const [next] = uploads(h.control);
  assert.equal(next.body.expectedVersionId, recovered.versionId);
  assert.deepEqual(next.body.changedFiles.map(file => file.path), ['index.html'], 'notes.txt went up with the recovered upload');
  assert.deepEqual(h.control.bit(id).draft.files, digests({ 'preview.html': preview, 'index.html': '<title>Retry</title>v3 again', 'notes.txt': 'added with v3' }));

  h.control.advance(id);
  edit('v4');
  const conflict = await h.cli('publish', directory);
  assert.equal(conflict.code, 'version_conflict');
  assert.equal(conflict.message, 'The bit changed after this draft.');
  assert.match(conflict.recovery, /bind DIR --bit ID/);
  const after = h.state(directory);
  assert.equal(after.pending, undefined);
  assert.equal(after.rejected.code, 'version_conflict');
});

test("after a directory's first upload only what changed is sent, and the version Differ makes is the directory", async t => {
  const h = await harness(t);
  const page = '<!doctype html><link rel="stylesheet" href="style.css"><script src="game.js"></script><h1>One</h1>';
  const files = { 'preview.html': preview, 'index.html': page, 'style.css': 'h1{color:red}', 'game.js': 'let score = 0;', 'notes.txt': 'first draft' };
  const directory = h.bit('changes', files);
  const first = await h.cli('publish', directory, '--caption', 'Tap the red one');
  const id = first.bitId;
  const [whole] = uploads(h.control);
  assert.deepEqual(Object.keys(whole.body).sort(), ['caption', 'expectedVersionId', 'files', 'publish', 'requestId'], 'a first upload sends every file and says nothing of changes');
  assert.equal(whole.body.files.length, 5);
  assert.deepEqual(h.control.bit(id).draft.files, digests(files));

  // One file edited, one added, one deleted.
  const sun = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  writeFileSync(join(directory, 'game.js'), 'let score = 1;');
  writeFileSync(join(directory, 'sun.svg'), sun);
  rmSync(join(directory, 'notes.txt'));
  h.control.reset();
  const second = await h.cli('publish', directory);
  const [update, ...rest] = h.control.calls();
  assert.deepEqual(rest, [], 'one request');
  assert.deepEqual(Object.keys(update.body).sort(), ['artifactId', 'caption', 'changedFiles', 'expectedVersionId', 'publish', 'removedPaths', 'requestId']);
  assert.deepEqual(update.body.changedFiles, [{ path: 'game.js', content: b64('let score = 1;') }, { path: 'sun.svg', content: b64(sun) }]);
  assert.deepEqual(update.body.removedPaths, ['notes.txt']);
  assert.equal(update.body.expectedVersionId, first.versionId, 'the changes are made to the version the last upload made');
  assert.equal(update.body.artifactId, (await h.cli('check', directory)).artifactId, 'and say what the whole directory comes to, so Differ can refuse a mix');
  const now = { 'preview.html': preview, 'index.html': page, 'style.css': 'h1{color:red}', 'game.js': 'let score = 1;', 'sun.svg': sun };
  assert.deepEqual(h.control.bit(id).draft.files, digests(now), 'the draft is the directory, file for file');
  assert.equal(second.state, 'succeeded');
  assert.equal(second.artifactId, update.body.artifactId);
  assert.equal(update.response.paths.length, 5);
  assert.equal(second.paths, undefined, "the list of the version's files is for a sender that has no directory");
  assert.equal(h.state(directory).receipt.paths, undefined);
  assert.equal(json(join(directory, 'differ-bit.json')).versionId, second.versionId);

  // A file that only went is named, and no file is sent.
  rmSync(join(directory, 'sun.svg'));
  h.control.reset();
  const third = await h.cli('publish', directory);
  const [removal] = uploads(h.control);
  assert.deepEqual([removal.body.files, removal.body.changedFiles, removal.body.removedPaths, removal.body.expectedVersionId], [undefined, undefined, ['sun.svg'], second.versionId]);
  delete now['sun.svg'];
  assert.deepEqual(h.control.bit(id).draft.files, digests(now));

  // Unchanged content is still answered from its receipt, with no upload.
  h.control.reset();
  assert.equal((await h.cli('publish', directory)).versionId, third.versionId);
  assert.deepEqual(uploads(h.control), []);

  // Posted, the bit's version is the draft Differ made from the changes.
  writeFileSync(join(directory, 'style.css'), 'h1{color:blue}');
  h.control.reset();
  const posted = await h.cli('publish', directory, '--caption', 'Tap the blue one', '--publish');
  const [post] = uploads(h.control);
  assert.deepEqual([post.body.changedFiles.map(file => file.path), post.body.publish, post.body.expectedVersionId], [['style.css'], true, third.versionId]);
  assert.equal(posted.draft, undefined);
  assert.deepEqual(h.control.bit(id).versions.at(-1).files, digests({ ...now, 'style.css': 'h1{color:blue}' }));
});

test('an upload that changes no file, for a new caption or to publish a draft as it is, sends one small file and not the bit', async t => {
  const h = await harness(t);
  await h.connectAs('maker');
  const files = { 'preview.html': preview, 'index.html': '<title>Same</title><script src="big.js"></script>', 'big.js': `// ${'x'.repeat(4096)}`, 'a.txt': 'a' };
  const directory = h.bit('same', files);
  const drafted = await h.cli('publish', directory, '--caption', 'First words');
  assert.equal(uploads(h.control)[0].body.files.length, 4);

  h.control.reset();
  const reworded = await h.cli('publish', directory, '--caption', 'Better words');
  const [caption] = uploads(h.control);
  assert.deepEqual(Object.keys(caption.body).sort(), ['artifactId', 'caption', 'changedFiles', 'expectedVersionId', 'requestId']);
  assert.deepEqual(caption.body.changedFiles, [{ path: 'a.txt', content: b64('a') }], 'changes cannot be empty, so the smallest file goes again');
  assert.deepEqual([caption.body.caption, caption.body.expectedVersionId, caption.body.artifactId], ['Better words', drafted.versionId, drafted.artifactId]);
  assert.equal(reworded.artifactId, drafted.artifactId);
  assert.equal(h.control.bit(drafted.bitId).draft.caption, 'Better words');

  h.control.reset();
  const live = await h.cli('publish', directory, '--caption', 'Better words', '--publish');
  const [publish] = uploads(h.control);
  assert.deepEqual([publish.body.files, publish.body.changedFiles, publish.body.publish, publish.body.expectedVersionId], [undefined, [{ path: 'a.txt', content: b64('a') }], true, reworded.versionId]);
  assert.equal(live.draft, undefined);
  assert.equal(live.contentVerified, true);
  assert.deepEqual(h.control.bit(drafted.bitId).versions.at(-1).files, digests(files), 'the live version holds every file of the draft');
});

test('when Differ cannot make the version from the one it keeps, every file is sent once under the same request, with nothing for the agent to do', async t => {
  const h = await harness(t);
  const directory = h.bit('fallback', { 'preview.html': preview, 'index.html': '<title>Fallback</title>v1', 'style.css': 'p{}' });
  const edit = text => writeFileSync(join(directory, 'index.html'), `<title>Fallback</title>${text}`);
  const first = await h.cli('publish', directory);
  const id = first.bitId;
  let version = 1;
  for (const [status, code] of [[409, 'artifact_mismatch'], [400, 'invalid_changes']]) {
    edit(`v${++version}`);
    h.control.failNextVersion(status, code);
    h.control.reset();
    const sent = await h.cli('publish', directory);
    const [refused, again, ...rest] = uploads(h.control);
    assert.deepEqual(rest, [], code);
    assert.deepEqual([refused.status, refused.response.code, refused.body.changedFiles.map(file => file.path)], [status, code, ['index.html']]);
    assert.deepEqual(Object.keys(again.body).sort(), ['expectedVersionId', 'files', 'publish', 'requestId'], 'every file, and nothing of changes');
    assert.deepEqual(again.body.files.map(file => file.path), ['index.html', 'preview.html', 'style.css']);
    assert.deepEqual([again.body.requestId, again.body.expectedVersionId], [refused.body.requestId, refused.body.expectedVersionId], 'the same publication, sent whole');
    assert.equal(sent.state, 'succeeded', JSON.stringify(sent));
    assert.equal(sent.code, undefined);
    const journal = h.state(directory);
    assert.deepEqual([journal.pending, journal.rejected], [undefined, undefined]);
    assert.deepEqual(h.control.bit(id).draft.files, digests({ 'preview.html': preview, 'index.html': `<title>Fallback</title>v${version}`, 'style.css': 'p{}' }));

    // What went up whole is what Differ keeps: the next edit is changes again.
    edit(`v${++version}`);
    h.control.reset();
    assert.equal((await h.cli('publish', directory)).state, 'succeeded');
    assert.deepEqual(uploads(h.control).map(r => r.body.changedFiles?.map(file => file.path)), [['index.html']], code);
  }

  // Refused whole as well, the upload stops there and says how to go on:
  // run again, it never loops.
  edit('stuck');
  h.control.failNextVersion(409, 'artifact_mismatch');
  h.control.failNextVersion(409, 'artifact_mismatch');
  h.control.reset();
  const stuck = await h.cli('publish', directory);
  assert.equal(stuck.code, 'artifact_mismatch');
  assert.match(stuck.recovery, /publish again/i);
  assert.deepEqual(uploads(h.control).map(r => [!!r.body.changedFiles, !!r.body.files]), [[true, false], [false, true]]);
  assert.deepEqual([h.state(directory).pending, h.state(directory).rejected.code], [undefined, 'artifact_mismatch']);
  h.control.reset();
  assert.equal((await h.cli('publish', directory)).state, 'succeeded');
  assert.deepEqual(uploads(h.control).map(r => [!!r.body.changedFiles, r.body.files?.length]), [[false, 3]], 'the next run sends every file');
});

test('every file is sent where the helper has no record of what Differ keeps: a new bit, another bit bound, a journal an older helper wrote', async t => {
  const h = await harness(t);
  const directory = h.bit('whole', { 'preview.html': preview, 'index.html': '<title>Whole</title>v1', 'style.css': 'p{}' });
  const edit = text => writeFileSync(join(directory, 'index.html'), `<title>Whole</title>${text}`);
  const sentBy = async (...args) => {
    h.control.reset();
    const receipt = await h.cli('publish', directory, ...args);
    assert.equal(receipt.state, 'succeeded', JSON.stringify(receipt));
    const [upload] = uploads(h.control);
    return [upload.body.files?.length, upload.body.changedFiles?.length, upload.body.artifactId === undefined];
  };
  assert.deepEqual(await sentBy(), [3, undefined, true]);
  edit('v2');
  assert.deepEqual(await sentBy(), [undefined, 1, false]);

  // An older helper's journal records no files.
  const path = join(directory, '.differ', 'state.json');
  const journal = json(path);
  assert.deepEqual(Object.keys(journal.lastInput.digests).sort(), ['index.html', 'preview.html', 'style.css']);
  delete journal.lastInput.digests;
  writeFileSync(path, JSON.stringify(journal));
  edit('v3');
  assert.deepEqual(await sentBy(), [3, undefined, true]);
  edit('v4');
  assert.deepEqual(await sentBy(), [undefined, 1, false]);

  // A new bit from the same directory has nothing kept yet.
  edit('v5');
  assert.deepEqual(await sentBy('--new'), [3, undefined, true]);
  edit('v6');
  assert.deepEqual(await sentBy(), [undefined, 1, false]);
});

test('connecting says which agent the plugin is installed in, and the name its person gave it', async t => {
  const h = await harness(t);
  const target = { client_id: 'differ-plugin', resource: `${h.control.origin}/mcp`, scope: 'profile bits:write' };
  for (const [args, said] of [
    [['--agent', 'grok', '--name', ' Marvin '], { agent: 'grok', agent_name: 'Marvin' }],
    [['--agent', 'claude-code'], { agent: 'claude-code' }],
    // Differ has no name for other agents: only a given name travels.
    [['--agent', 'other', '--name', 'Marvin'], { agent_name: 'Marvin' }],
    [['--agent', 'other'], {}],
  ]) {
    h.control.reset();
    assert.equal((await h.cli('connect', ...args)).state, 'awaiting_approval');
    assert.deepEqual(h.control.calls()[0].body, { ...target, ...said });
  }
  h.control.reset();
  for (const [args, code] of [[['--agent', 'somebot'], 'unsupported_agent'], [['--agent', 'grok', '--name', 'M'.repeat(41)], 'invalid_agent_name'], [['--agent', 'grok', '--name', 'Marvin\nDiffer'], 'invalid_agent_name']])
    assert.equal((await h.cli('connect', ...args)).code, code);
  assert.deepEqual(h.control.calls(), [], 'a refused name asks Control for nothing');
});

test('connecting uses the device grant, saves the account handle and uploads drafts with the access token', async t => {
  const h = await harness(t);
  const started = await h.cli('connect');
  const [device] = h.control.calls();
  assert.deepEqual([device.method, device.path, device.authorization], ['POST', '/oauth/device', undefined]);
  assert.deepEqual(device.body, { client_id: 'differ-plugin', resource: `${h.control.origin}/mcp`, scope: 'profile bits:write' });
  assert.equal(started.state, 'awaiting_approval');
  assert.equal(started.url, device.response.verification_uri_complete);
  assert.equal(started.code, device.response.user_code);
  const grant = { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: 'differ-plugin', device_code: device.response.device_code, resource: `${h.control.origin}/mcp` };

  h.control.reset();
  assert.equal((await h.cli('connection-status')).state, 'awaiting_approval');
  const [poll] = h.control.calls();
  assert.deepEqual([poll.method, poll.path, poll.body, poll.response.error], ['POST', '/oauth/token', grant, 'authorization_pending']);

  h.control.approve('maker');
  h.pollNow();
  h.control.reset();
  const connected = await h.cli('connection-status');
  const [exchange, account] = h.control.calls();
  assert.deepEqual(exchange.body, grant);
  const tokens = exchange.response;
  assert.deepEqual([account.method, account.path, account.authorization], ['GET', '/v1/publishing/account', `Bearer ${tokens.access_token}`]);
  assert.equal(connected.state, 'connected');
  assert.equal(connected.handle, 'maker');
  assert.equal(statSync(h.env.DIFFER_CONFIG).mode & 0o777, 0o600);
  const saved = h.config();
  assert.deepEqual({ ...saved, expiresAt: typeof saved.expiresAt },
    { url: h.control.origin, mode: 'connected', accessToken: tokens.access_token, refreshToken: tokens.refresh_token, expiresAt: 'number', accountHandle: 'maker' });

  // A saved connection is checked with Control, never reported from the file alone.
  h.control.reset();
  assert.deepEqual(await h.cli('connection-status'), { state: 'connected', handle: 'maker' });
  assert.deepEqual(h.control.calls().map(r => [r.method, r.path, r.authorization]), [['GET', '/v1/publishing/account', `Bearer ${tokens.access_token}`]]);
  h.control.reset();

  const directory = h.bit('mine', { 'preview.html': preview, 'index.html': '<title>Mine</title>made by me' });
  const receipt = await h.cli('publish', directory);
  assert.match(receipt.bitId, uuid);
  const [whoami, upload, ...rest] = h.control.calls();
  assert.deepEqual(rest, [], 'no guest reservation');
  assert.deepEqual([whoami.path, whoami.authorization], ['/v1/publishing/account', `Bearer ${tokens.access_token}`]);
  assert.deepEqual([upload.method, upload.path, upload.authorization], ['POST', `/v1/publishing/bits/${receipt.bitId}/versions`, `Bearer ${tokens.access_token}`]);
  assert.deepEqual(Object.keys(upload.body).sort(), ['expectedVersionId', 'files', 'requestId'], 'without --caption the draft carries no caption, and the page title is never one');
  assert.equal(upload.body.expectedVersionId, null);
  assert.equal(receipt.claimed, true);
  assert.equal(receipt.url, `https://app.test/@maker/bit/${receipt.bitId}/draft`);
  assert.equal(receipt.claimUrl, undefined);
  assert.deepEqual(h.state(directory).bit, { id: receipt.bitId, mode: 'connected', accountHandle: 'maker' });
  assert.deepEqual(json(join(directory, 'differ-bit.json')), { version: 1, publisher: h.control.origin, bitId: receipt.bitId, versionId: receipt.versionId, caption: '' });
});

test('a claimed guest bit refuses its upload pass and is updated as its connected owner; another owner stops before upload', async t => {
  const h = await harness(t);
  const mine = h.bit('mine', { 'preview.html': preview, 'index.html': '<title>Mine</title>v1' });
  const theirs = h.bit('theirs', { 'preview.html': preview, 'index.html': '<title>Theirs</title>v1' });
  // Only a posted bit is claimed.
  const guest = await h.cli('publish', mine, '--caption', 'Mine', '--publish');
  const other = await h.cli('publish', theirs, '--caption', 'Theirs', '--publish');
  h.control.claim(guest.bitId, 'maker', 'Mine, claimed');
  h.control.claim(other.bitId, 'someone-else', 'Theirs, claimed');

  writeFileSync(join(mine, 'index.html'), '<title>Mine</title>v2');
  h.control.reset();
  const refused = await h.cli('publish', mine);
  assert.deepEqual(h.control.calls().map(r => [r.path, r.authorization, r.status]), [[`/v1/publishing/bits/${guest.bitId}/versions`, `Bearer ${h.control.bit(guest.bitId).uploadToken}`, 403]]);
  assert.equal(refused.code, 'owner_conflict');
  assert.match(refused.recovery, /Connect the account that owns this bit/);
  assert.equal(h.state(mine).pending, undefined);

  await h.connectAs('maker');
  const token = h.config().accessToken;
  h.control.reset();
  const updated = await h.cli('publish', mine);
  assert.deepEqual(h.control.calls().map(r => [r.method, r.path, r.authorization]), [
    ['GET', '/v1/publishing/account', `Bearer ${token}`],
    ['GET', `/v1/publishing/bits/${guest.bitId}`, undefined],
    ['POST', `/v1/publishing/bits/${guest.bitId}/versions`, `Bearer ${token}`],
  ]);
  assert.equal(updated.claimed, true);
  assert.equal(updated.url, `https://app.test/@maker/bit/${guest.bitId}/draft`);
  assert.equal(updated.claimUrl, undefined);
  assert.deepEqual([h.state(mine).bit.mode, h.state(mine).bit.accountHandle], ['connected', 'maker']);

  writeFileSync(join(theirs, 'index.html'), '<title>Theirs</title>v2');
  h.control.reset();
  const blocked = await h.cli('publish', theirs);
  assert.equal(blocked.code, 'owner_conflict');
  assert.deepEqual(lines(h.control.calls()), ['GET /v1/publishing/account', `GET /v1/publishing/bits/${other.bitId}`]);
  assert.equal(h.state(theirs).pending, undefined);
});

test('refresh keeps the handle, unclaimed guest drafts keep their pass, a refused token never falls back to guest, and disconnect revokes', async t => {
  const h = await harness(t);
  const draft = h.bit('draft', { 'preview.html': preview, 'index.html': '<title>Draft</title>v1' });
  await h.cli('publish', draft);
  await h.connectAs('maker');
  const before = h.config();
  writeFileSync(h.env.DIFFER_CONFIG, JSON.stringify({ ...before, expiresAt: 0 }));
  h.control.reset();
  const doctor = await h.cli('doctor');
  const [refresh, capabilities, account] = h.control.calls();
  assert.deepEqual([refresh.method, refresh.path, refresh.authorization], ['POST', '/oauth/token', undefined]);
  assert.deepEqual(refresh.body, { grant_type: 'refresh_token', client_id: 'differ-plugin', refresh_token: before.refreshToken, resource: `${h.control.origin}/mcp` });
  assert.deepEqual([capabilities.path, capabilities.authorization], ['/v1/publishing/capabilities', undefined]);
  assert.deepEqual([account.path, account.authorization], ['/v1/publishing/account', `Bearer ${refresh.response.access_token}`]);
  assert.deepEqual([doctor.mode, doctor.handle, doctor.url, doctor.limits.files], ['connected', 'maker', h.control.origin, 256]);
  const after = h.config();
  assert.deepEqual([after.accessToken, after.refreshToken, after.accountHandle], [refresh.response.access_token, refresh.response.refresh_token, 'maker']);

  // Connecting claims nothing: an unclaimed guest bit is still updated with its upload pass.
  writeFileSync(join(draft, 'index.html'), '<title>Draft</title>v2');
  h.control.reset();
  const bitId = h.state(draft).bit.id;
  const guestVersion = await h.cli('publish', draft);
  assert.deepEqual(h.control.calls().map(r => [r.method, r.path, r.authorization]), [
    ['GET', '/v1/publishing/account', `Bearer ${after.accessToken}`],
    ['GET', `/v1/publishing/bits/${bitId}`, undefined],
    ['POST', `/v1/publishing/bits/${bitId}/versions`, `Bearer ${h.control.bit(bitId).uploadToken}`],
  ]);
  assert.equal(guestVersion.claimUrl, h.state(draft).bit.claimUrl);

  // Control revokes the connection, for example from the web app's connections page.
  h.control.revokeAll();
  h.control.reset();
  const status = await h.cli('connection-status');
  assert.deepEqual([status.state, status.code], [undefined, 'reconnect_required'], 'a revoked connection is not reported as connected');
  assert.match(status.recovery, /Run connect/);
  assert.deepEqual(lines(h.control.calls()), ['GET /v1/publishing/account']);
  writeFileSync(join(draft, 'index.html'), '<title>Draft</title>v3');
  h.control.reset();
  const refused = await h.cli('publish', draft);
  assert.equal(refused.code, 'reconnect_required');
  assert.match(refused.recovery, /Run connect/);
  assert.deepEqual(lines(h.control.calls()), ['GET /v1/publishing/account'], 'the guest draft is not published with its upload pass');
  const fresh = h.bit('fresh', { 'preview.html': preview, 'index.html': '<title>Fresh</title>new' });
  h.control.reset();
  assert.equal((await h.cli('publish', fresh)).code, 'reconnect_required');
  assert.deepEqual(lines(h.control.calls()), ['GET /v1/publishing/account'], 'no guest reservation');

  h.control.reset();
  const disconnected = await h.cli('disconnect');
  const [revoke] = h.control.calls();
  assert.deepEqual([revoke.method, revoke.path, revoke.authorization], ['POST', '/oauth/revoke', undefined]);
  assert.deepEqual(revoke.body, { client_id: 'differ-plugin', token: after.refreshToken });
  assert.equal(disconnected.state, 'guest');
  assert.deepEqual(h.config(), { mode: 'guest' });
});

test('a refresh Control refuses is asked once: the dead sign-in is forgotten and every process is told to reconnect', async t => {
  const h = await harness(t);
  const draft = h.bit('draft', { 'preview.html': preview, 'index.html': '<title>Draft</title>v1' });
  await h.connectAs('maker');
  writeFileSync(h.env.DIFFER_CONFIG, JSON.stringify({ ...h.config(), expiresAt: 0 }));
  h.control.revokeAll();
  h.control.reset();
  const refused = await h.cli('doctor');
  assert.equal(refused.code, 'reconnect_required');
  assert.match(refused.recovery, /connect/);
  assert.deepEqual(lines(h.control.calls()), ['POST /oauth/token']);
  // The refused tokens are gone from disk, and the file no longer says
  // connected: a receiver installed from an older plugin fails on it at
  // once instead of refreshing the dead token every few seconds.
  assert.deepEqual(h.config(), { mode: 'refused', url: h.control.origin, accountHandle: 'maker' });

  // Nothing asks Control again, and nothing falls back to guest.
  h.control.reset();
  for (const args of [['doctor'], ['connection-status'], ['tasks'], ['publish', draft]]) {
    const again = await h.cli(...args);
    assert.equal(again.code, 'reconnect_required', args.join(' '));
    assert.match(again.message, /@maker/, args.join(' '));
  }
  assert.deepEqual(h.control.calls(), [], 'a dead sign-in is not refreshed again');

  // Connecting again replaces it.
  await h.connectAs('maker');
  assert.equal(h.config().mode, 'connected');
  assert.equal((await h.cli('connection-status')).state, 'connected');

  // Disconnecting a dead sign-in has nothing to revoke.
  writeFileSync(h.env.DIFFER_CONFIG, JSON.stringify({ mode: 'refused', url: h.control.origin, accountHandle: 'maker' }));
  h.control.reset();
  assert.equal((await h.cli('disconnect')).state, 'guest');
  assert.deepEqual(h.control.calls(), []);
  assert.deepEqual(h.config(), { mode: 'guest' });
});

test('OAuth errors surface as code and message', async t => {
  const h = await harness(t);
  await h.cli('connect');
  h.control.deny();
  const declined = await h.cli('connection-status');
  assert.deepEqual([declined.code, declined.message], ['access_denied', 'Connection declined.']);
});

test('a connected draft is reported as unpublished and replaced by naming its pending version', async t => {
  const h = await harness(t);
  await h.connectAs('maker');
  const directory = h.bit('draft-receipt', { 'preview.html': preview, 'index.html': '<title>Draft</title>First' });
  h.control.reset();
  const first = await h.cli('publish', directory);
  assert.equal(first.draft, true);
  assert.equal(first.contentVerified, false);
  assert.equal(first.recovery, undefined, 'a successful draft is not a failed public-content verification');
  assert.match(first.notice, /not published yet/);
  assert.equal(first.runtimeUrl, undefined);
  assert.equal(h.control.bit(first.bitId).versions.length, 0);
  assert.equal(h.control.requests.some(request => request.path.startsWith('/runtime/')), false);
  assert.equal(h.state(directory).pending, undefined);

  writeFileSync(join(directory, 'index.html'), '<title>Draft</title>Second');
  h.control.reset();
  const second = await h.cli('publish', directory);
  const upload = h.control.calls().find(request => request.method === 'POST');
  assert.equal(upload.body.expectedVersionId, first.versionId);
  assert.equal(upload.body.publish, undefined, 'the helper does not silently skip preview');
  assert.equal(second.bitId, first.bitId);
  assert.notEqual(second.versionId, first.versionId);
  assert.equal((await h.cli('status', directory)).draft, true);
});

test('an older helper\'s differ-post.json or journal stops every command before anything is sent', async t => {
  const h = await harness(t);
  const directory = h.bit('older', { 'preview.html': preview, 'index.html': '<title>Older</title>v1' });
  const legacy = { version: 1, publisher: h.control.origin, postId: '11111111-1111-4111-8111-111111111111', revisionId: '22222222-2222-4222-8222-222222222222', title: 'Older' };
  writeFileSync(join(directory, 'differ-post.json'), JSON.stringify(legacy));
  for (const args of [['publish', directory, '--caption', 'Older'], ['check', directory], ['status', directory], ['bind', directory, '--bit', legacy.postId]]) {
    const refused = await h.cli(...args);
    assert.equal(refused.code, 'stale_binding', args[0]);
    assert.match(refused.recovery, /Remove differ-post\.json/);
  }
  assert.deepEqual(h.control.calls(), [], 'nothing reaches Control, so differ-post.json is never uploaded');

  rmSync(join(directory, 'differ-post.json'));
  mkdirSync(join(directory, '.differ'), { recursive: true });
  writeFileSync(join(directory, '.differ', 'state.json'), JSON.stringify({ version: 1, url: h.control.origin, creation: { id: legacy.postId, mode: 'guest' } }));
  const stale = await h.cli('publish', directory);
  assert.equal(stale.code, 'stale_state');
  assert.deepEqual(h.control.calls(), [], 'an older journal is refused, not reinterpreted');
});

test('a caption is checked before upload; a new bit or a diff never inherits the saved caption', async t => {
  const h = await harness(t);
  const directory = h.bit('words', { 'preview.html': preview, 'index.html': '<title>Words</title>v1' });
  for (const caption of ['   ', 'x'.repeat(201), 'one\ntwo\nthree\nfour\nfive', 'tab\tinside']) {
    assert.equal((await h.cli('publish', directory, '--caption', caption)).code, 'invalid_caption', JSON.stringify(caption));
  }
  assert.deepEqual(h.control.calls(), [], 'an invalid caption is refused locally');
  const emoji = '🎈'.repeat(200);
  const first = await h.cli('publish', directory, '--caption', emoji);
  assert.equal(h.control.bit(first.bitId).draft.caption, emoji, 'the limit counts characters, not UTF-16 units');

  h.control.reset();
  writeFileSync(join(directory, 'index.html'), '<title>Words</title>v2');
  const fresh = await h.cli('publish', directory, '--new');
  assert.notEqual(fresh.bitId, first.bitId);
  const upload = h.control.calls().find(request => request.method === 'POST' && request.path.endsWith('/versions'));
  assert.equal(upload.body.caption, undefined, 'a new bit starts without the old bit\'s words');
  assert.equal(json(join(directory, 'differ-bit.json')).caption, '');

  h.control.reset();
  writeFileSync(join(directory, 'differ-bit.json'), JSON.stringify({ ...json(join(directory, 'differ-bit.json')), caption: 'Saved words' }));
  rmSync(join(directory, '.differ'), { recursive: true });
  const diff = await h.cli('publish', directory, '--parent-bit', first.bitId, '--parent-version', first.versionId);
  const child = h.control.calls().find(request => request.method === 'POST' && request.path.endsWith('/versions'));
  assert.deepEqual([child.body.parentBitId, child.body.parentVersionId, child.body.caption], [first.bitId, first.versionId, undefined], 'a diff never copies saved words');
  assert.equal(diff.state, 'succeeded');
});

test('a diff is updated from its directory whether or not its parent is named again; only another parent starts a new diff', async t => {
  const h = await harness(t);
  const source = await h.cli('publish', h.bit('source', { 'preview.html': preview, 'index.html': 'source' }), '--caption', 'Source');
  await h.connectAs('iris');
  const directory = h.bit('bouquet', { 'preview.html': preview, 'index.html': 'v1' });
  const parents = ['--parent-bit', source.bitId, '--parent-version', source.versionId];
  const first = await h.cli('publish', directory, ...parents);
  assert.equal(first.draft, true);

  writeFileSync(join(directory, 'index.html'), 'v2 botanical');
  h.control.reset();
  const again = await h.cli('publish', directory, ...parents);
  const repeated = h.control.calls().find(request => request.path.endsWith('/versions'));
  assert.equal(again.bitId, first.bitId, 'naming the same parent again updates the diff, never starts a second one');
  assert.equal(repeated.body.expectedVersionId, first.versionId);
  assert.deepEqual([repeated.body.files, repeated.body.changedFiles.map(file => file.path)], [undefined, ['index.html']], 'and sends only what changed in it');

  writeFileSync(join(directory, 'index.html'), 'v3');
  h.control.reset();
  const plain = await h.cli('publish', directory);
  const update = h.control.calls().find(request => request.path.endsWith('/versions'));
  assert.equal(plain.bitId, first.bitId);
  assert.deepEqual([update.body.parentBitId, update.body.parentVersionId], [source.bitId, source.versionId], 'an update carries the diff\'s parent');
  assert.deepEqual(h.control.bit(first.bitId).parent, { bitId: source.bitId, versionId: source.versionId });

  writeFileSync(join(directory, 'index.html'), 'v4');
  h.control.reset();
  const other = await h.cli('publish', directory, '--parent-bit', first.bitId, '--parent-version', first.versionId);
  assert.notEqual(other.bitId, first.bitId, 'another parent is another diff');
  const [started] = uploads(h.control);
  assert.deepEqual([started.body.files.length, started.body.changedFiles], [2, undefined], 'which starts with every file: Differ keeps nothing of it yet');
});

test('bind points another directory at a draft that was never published; the next upload replaces that draft', async t => {
  const h = await harness(t);
  await h.connectAs('iris');
  const first = await h.cli('publish', h.bit('first', { 'preview.html': preview, 'index.html': 'v1' }));
  assert.equal(first.draft, true);
  const copy = h.bit('copy', { 'preview.html': preview, 'index.html': 'v2' });
  const bound = await h.cli('bind', copy, '--bit', first.bitId);
  assert.equal(bound.bound, true, JSON.stringify(bound));
  assert.equal(bound.draft, true);
  h.control.reset();
  const update = await h.cli('publish', copy);
  assert.equal(update.bitId, first.bitId, JSON.stringify(update));
  assert.equal(update.draft, true);
  const [sent] = uploads(h.control);
  assert.deepEqual([sent.body.files.length, sent.body.changedFiles], [2, undefined], "a directory bound to a bit has no record of the bit's files, so all of its own go");
  assert.equal(h.control.bit(first.bitId).draft.id, update.versionId);
  assert.equal(h.control.bit(first.bitId).versions.length, 0);
});

test('asked to publish now, a connected upload goes live with the confirmed caption; without one it stops before sending', async t => {
  const h = await harness(t);
  await h.connectAs('maker');
  const directory = h.bit('now', { 'preview.html': preview, 'index.html': '<title>Now</title>live at once' });
  h.control.reset();
  const refused = await h.cli('publish', directory, '--publish');
  assert.equal(refused.code, 'caption_required');
  assert.equal(h.control.calls().some(request => request.path.endsWith('/versions')), false, 'nothing is sent without a caption');

  h.control.reset();
  const live = await h.cli('publish', directory, '--caption', 'Tap to start', '--publish');
  const upload = h.control.calls().find(request => request.path.endsWith('/versions'));
  assert.equal(upload.body.publish, true);
  assert.equal(upload.body.caption, 'Tap to start');
  assert.equal(live.draft, undefined);
  assert.equal(live.contentVerified, true);
  assert.equal(h.control.bit(live.bitId).versions.length, 1);
  assert.equal(h.control.bit(live.bitId).draft, undefined);
});

test('a draft the maker approved goes live when publish is asked for the same content', async t => {
  const h = await harness(t);
  await h.connectAs('maker');
  const directory = h.bit('approved', { 'preview.html': preview, 'index.html': '<title>Approved</title>looked at first' });
  const draft = await h.cli('publish', directory, '--caption', 'Mine');
  assert.equal(draft.draft, true);
  h.control.reset();
  const live = await h.cli('publish', directory, '--caption', 'Mine', '--publish');
  const upload = h.control.calls().find(request => request.path.endsWith('/versions'));
  assert.ok(upload, 'the same content is sent again to publish it, not answered from the saved draft');
  assert.equal(upload.body.publish, true);
  assert.equal(upload.body.expectedVersionId, draft.versionId);
  assert.equal(live.draft, undefined);
  assert.equal(h.control.bit(draft.bitId).versions.length, 1);
});

test('a place uploads as the connected creator\'s draft, publishes when asked, and has no guest mode', async t => {
  const h = await harness(t);
  const frame = '{"v":1}';
  const directory = h.bit('place', { 'index.html': '<p>rooftop', 'differ.json': frame });
  const guest = await h.cli('place', directory);
  assert.equal(guest.code, 'connection_required');
  assert.equal(h.control.calls().some(request => request.path.includes('/place')), false);

  await h.connectAs('maker');
  const token = h.config().accessToken;
  h.control.reset();
  const draft = await h.cli('place', directory);
  const [upload, ...rest] = h.control.calls();
  assert.deepEqual(rest, []);
  assert.deepEqual([upload.method, upload.path, upload.authorization, upload.contentType], ['PUT', '/v1/publishing/place/draft', `Bearer ${token}`, 'application/json']);
  assert.deepEqual(Object.keys(upload.body), ['files'], 'a place is not published unless asked');
  assert.deepEqual(Object.fromEntries(upload.body.files.map(file => [file.path, file.content])), { 'differ.json': b64(frame), 'index.html': b64('<p>rooftop') });
  assert.equal(draft.draft, true);
  assert.equal(draft.live, false);
  assert.equal(draft.reviewUrl, 'https://app.test/create/place');
  assert.match(draft.notice, /not published yet/);

  h.control.reset();
  const published = await h.cli('place-publish');
  const [publish] = h.control.calls();
  assert.deepEqual([publish.method, publish.path, publish.authorization, publish.body], ['POST', '/v1/publishing/place/draft/publish', `Bearer ${token}`, {}]);
  assert.equal(published.live, true);
  assert.equal(published.draft, false);
  assert.match(published.notice, /^Published/);
  assert.equal((await h.cli('place-publish')).code, 'place_draft_not_found');

  writeFileSync(join(directory, 'index.html'), '<p>rooftop at night');
  h.control.reset();
  const now = await h.cli('place', directory, '--publish');
  assert.equal(h.control.calls()[0].body.publish, true);
  assert.deepEqual([now.live, now.draft, now.reviewUrl], [true, false, undefined]);
  assert.equal(h.control.place('maker').draft, undefined, 'publishing at upload leaves no draft behind');
});

test('a place over 8 MiB is refused before anything is sent', async t => {
  const h = await harness(t);
  await h.connectAs('maker');
  const directory = h.bit('big-place', { 'index.html': '<p>big' });
  writeFileSync(join(directory, 'sky.png'), Buffer.alloc((8 << 20) + 1));
  h.control.reset();
  const refused = await h.cli('place', directory);
  assert.equal(refused.code, 'place_too_large');
  assert.deepEqual(h.control.calls(), []);
});

test("a guest posts at once only when asked: the draft waiting is posted live by link, with its claim link", async t => {
  const h = await harness(t);
  const directory = h.bit('guest-post', { 'preview.html': preview, 'index.html': '<title>Post</title>One' });
  const drafted = await h.cli('publish', directory);
  assert.equal(drafted.draft, true);
  h.control.reset();
  const refused = await h.cli('publish', directory, '--publish');
  assert.equal(refused.code, 'caption_required', 'posting now needs the caption the maker confirmed');
  const posted = await h.cli('publish', directory, '--caption', 'Tap it', '--publish');
  const upload = h.control.calls().find(request => request.method === 'POST');
  assert.equal(upload.body.publish, true);
  assert.equal(upload.body.expectedVersionId, drafted.versionId, 'it posts over the draft it replaces');
  assert.equal(posted.draft, undefined);
  assert.equal(posted.url, `https://app.test/bit/${drafted.bitId}`);
  assert.equal(posted.claimUrl, drafted.claimUrl);
  assert.equal(h.control.bit(drafted.bitId).versions.length, 1);
  assert.equal(h.control.bit(drafted.bitId).draft, undefined);
});
