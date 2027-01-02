import { lstatSync, readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync, rmSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { createServer } from 'node:http';
import { randomUUID, randomBytes } from 'node:crypto';
import { validateArtifact, mimeTypes, safePath, reserved, reservedPrefixes, limits } from './artifact.mjs';
import { problem } from './diagnostics.mjs';
import { contentDirectory, caption as checkCaption, bindingName, readBinding, assetReport, requirePreview } from './project.mjs';
import { previewPage, sdkStandIn } from './preview.mjs';
import { withSDK } from './splice.mjs';
import { updateHint } from './updates.mjs';

import { atomic, configuration, activeConfiguration, request } from './connection.mjs';
export { configuration };
export { connect, connectingAgents, connectionStatus, disconnect } from './connection.mjs';
const read = path => JSON.parse(readFileSync(path, 'utf8'));
// The connected creator, read with the access token. Control refuses a token it
// cannot authenticate (reconnect_required); nothing falls back to guest.
const account = config => config.mode === 'connected' ? request(config.url, '/v1/publishing/account', { bearer: config.token }) : null;
const publicState = (config, bitId) => request(config.url, `/v1/publishing/bits/${bitId}`);
export async function doctor() {
  const config = await activeConfiguration();
  const capabilities = await request(config.url, '/v1/publishing/capabilities');
  return { ready: true, mode: config.mode, url: config.url, ...await account(config), limits: capabilities.limits, ...updateHint(),
    notice: config.mode === 'guest' ? 'Ready without sign-in. A guest upload is a draft only its maker sees until they post it from its private claim link, within 24 hours; show that link and deadline after publishing. Run connect to publish as yourself.' : 'New bits are automatically yours. Earlier guest bits need their own claim link.' };
}
export function pack(directory) {
  const root = contentDirectory(directory); const files = []; let bytes = 0;
  readBinding(root); // Metadata is excluded only after validating its exact public schema.
  function walk(path) {
    for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === '.differ') continue;
      const full = join(path, entry.name); const name = relative(root, full).replaceAll('\\', '/');
      if (name === bindingName) continue;
      const stat = lstatSync(full);
      const reason = entry.isSymbolicLink() ? 'symbolic link' : stat.isFile() && stat.nlink > 1 ? 'hard-linked file' : entry.name.startsWith('.') ? 'hidden entry' : ['node_modules', 'tools', 'research', 'artifacts', 'recordings'].includes(entry.name) ? 'tooling/scratch directory' : null;
      if (reason) throw problem('unsafe_input', `Refusing ${name}: ${reason}.`, 'Select a content-only directory; keep originals, experiments and recordings outside it.');
      if (reserved(entry.isDirectory() ? `${name}/` : name)) throw problem('reserved_path', `Refusing ${name}: Differ reserves ${reservedPrefixes.join(', ')}.`, 'Rename or move it; Differ serves those paths itself.');
      if (entry.isDirectory()) { walk(full); continue; }
      if (!stat.isFile() || !safePath(name)) throw problem('unsupported_file', `Unsupported static asset: ${name}.`, 'Select the built content output, not source or server code.');
      bytes += stat.size;
      if (bytes > limits.bytes || files.length >= limits.files) throw problem('artifact_too_large', 'The bit exceeds 20 MiB or 256 files.', 'Compress media or remove unused assets.');
      files.push({ path: name, content: readFileSync(full).toString('base64') });
    }
  }
  walk(root);
  const validated = validateArtifact({ files });
  return { root, files, artifactId: validated.artifactId, digests: validated.digests, bytes: validated.bytes };
}
export function check(directory) {
  const artifact = requirePreview(pack(directory));
  const participation = artifact.files.some(file => file.path === 'rules.html') ? {
    state: 'unverified', rules: 'rules.html',
    nextStep: 'Read publish-content/references/participation.md and run its disposable runtime rehearsal with the actual UI payloads, an anonymous viewer and two participants. Static validation and a publication receipt do not verify permissions or live updates.',
  } : { state: 'not_requested' };
  return { valid: true, validation: 'static', participation, directory: artifact.root, files: artifact.files.length, bytes: artifact.bytes, artifactId: artifact.artifactId, ...assetReport(artifact), checks: 'Static paths and obvious secrets checked; browser interaction and visual quality still need review.' };
}
const statePath = directory => join(resolve(directory), '.differ', 'state.json');
// The private journal. Version 2 names bits and versions; an older helper's
// journal is refused, never read.
const stateVersion = 2;
function stateFor(directory, config, rebinding = false) {
  const binding = readBinding(directory);
  if (binding && binding.publisher !== config.url) throw problem('target_changed', 'The portable binding names another publisher.', 'Use the intended publisher configuration; never silently retarget this bit.');
  const path = statePath(directory); const state = existsSync(path) ? read(path) : { version: stateVersion, url: config.url,
    ...(binding ? { receipt: { bitId: binding.bitId, versionId: binding.versionId } } : {}) };
  if (state.version !== stateVersion) throw problem('stale_state', '.differ/state.json was written by an older Differ helper.', 'Move .differ out of the content directory, keeping any claim link it holds, then bind DIR --bit ID or publish with --new.');
  if (state.url !== config.url) throw problem('target_changed', 'This content is bound to another publisher.', 'Keep its receipt. Use a separate directory for a different destination.');
  if (!rebinding && !state.pending && binding && state.receipt && (binding.bitId !== state.receipt.bitId || binding.versionId !== state.receipt.versionId)) throw problem('binding_conflict', 'Portable and local state name different bits/versions.', 'Review both identities; deliberately bind only after reconciling pending work.');
  return state;
}
function saveBinding(directory, state, caption) {
  const receipt = state.receipt;
  atomic(join(directory, bindingName), { version: 1, publisher: state.url, bitId: receipt.bitId, versionId: receipt.versionId, caption: caption ?? '' });
}
function lock(directory) {
  const path = join(resolve(directory), '.differ', 'lock');
  if (existsSync(dirname(path)) && (!lstatSync(dirname(path)).isDirectory() || lstatSync(dirname(path)).isSymbolicLink())) throw problem('unsafe_state', '.differ must be a real directory, not a link.', 'Use a safe content directory.');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  // The journal now holds claim proof as well as receipts. Protect it even in
  // a new repository that has no root .gitignore yet.
  const ignore = join(dirname(path), '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n', { mode: 0o600, flag: 'wx' });
  try { writeFileSync(path, JSON.stringify({ pid: process.pid }), { flag: 'wx', mode: 0o600 }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    let active = true;
    try { process.kill(read(path).pid, 0); } catch (e) { if (e.code === 'ESRCH') active = false; }
    if (active) throw problem('publication_busy', 'Another publisher is using this directory.', 'Wait for it to finish, then run status.');
    unlinkSync(path); return lock(directory);
  }
  return () => unlinkSync(path);
}
export async function status(directory) {
  directory = contentDirectory(directory);
  const config = await activeConfiguration(); const unlock = lock(directory);
  try { return await creatorStatus(config, stateFor(directory, config), directory); }
  finally { unlock(); }
}
// The caption is the maker's words for this version: the one supplied, or
// the one the bit goes by when the same bit is updated (publishCreator). The maker confirms it in Differ
// before the bit goes public, so an upload may carry none. A connected upload
// goes live at once only when asked to (now), with the caption the maker confirmed.
export async function publish(directory, caption, { newBit = false, parentBitId, parentVersionId, publish: now = false } = {}) {
  directory = contentDirectory(directory);
  if (!!parentBitId !== !!parentVersionId) throw problem('invalid_diff', 'A diff requires the source bit and version IDs.', 'Read the source bit first.');
  const given = caption === undefined ? undefined : checkCaption(caption);
  const config = await activeConfiguration(); const artifact = requirePreview(pack(directory)); const unlock = lock(directory);
  try { return await publishCreator(config, stateFor(directory, config), directory, artifact, given, { newBit, parentBitId, parentVersionId, now }); }
  finally { unlock(); }
}
// A posted bit's caption changes with nothing uploaded (gdiffer decision
// 0248): Differ gives the bit a version with the files it has and the new
// words, public at once. Only its creator's connected agent edits one, for
// the bit a directory was published as or the one named by id.
//
// The edit is no upload, so a directory's record of the files Differ keeps
// (its receipt and their digests) stays as it was: the version it names still
// has the bit's files, and the next upload is made to it. What the directory
// takes is the words, since an upload sends the caption saved here when it is
// given none: left with the old ones, it would suggest them again.
const captionRecoveries = {
  not_published: 'A draft has no caption to edit: its maker confirms one as they publish it. To suggest another, run publish APP --caption CAPTION, which replaces the draft.',
  bit_unclaimed: 'Post it again with the new caption, from the directory it was published from: publish APP --caption CAPTION --publish. Once its maker has claimed it, its caption is edited as theirs.',
  caption_rate_limited: "A bit's caption changes ten times an hour. Tell the human the caption it has now, and run caption again in an hour if they still want the change.",
  bit_not_found: "Check the id with get-bit ID: it is the UUID in the bit's link. Only the creator who posted a bit edits its caption, so connect as them.",
};
const unnamedBit = message => problem('bit_required', message, "Name the directory the bit was published from (caption APP --caption CAPTION), or its id, the UUID in its link (caption --bit ID --caption CAPTION). A bit that is not posted yet takes its caption as it is published: publish APP --caption CAPTION.");
export async function editCaption({ directory, bitId, caption } = {}) {
  const words = checkCaption(caption, "Use the maker's own words, 1–200 characters with at most 3 line breaks. An edited caption is public at once.");
  const config = await activeConfiguration();
  if (config.mode !== 'connected') throw problem('connection_required', "Only a bit's creator edits its caption.", 'Run connect as the creator who posted it, then caption again. A guest bit nobody claimed changes its caption by posting it again: publish APP --caption CAPTION --publish.');
  // The same words twice change nothing more, so an edit that got no answer is sent again.
  const edit = async id => {
    try {
      const edited = await request(config.url, `/v1/publishing/bits/${id}/caption`, { bearer: config.token, method: 'PUT', body: { caption: words }, after: 'Then run caption again: the same words twice change nothing more.' });
      return { ...edited, notice: 'The new caption is public now. The bit keeps its files and its link.' };
    } catch (error) { throw Object.assign(error, { recovery: captionRecoveries[error.code] ?? error.recovery }); }
  };
  if (directory === undefined) {
    if (!bitId) throw unnamedBit('Name the bit whose caption changes.');
    return edit(bitId);
  }
  directory = contentDirectory(directory);
  const unlock = lock(directory);
  try {
    const state = stateFor(directory, config);
    const published = state.bit?.id ?? state.receipt?.bitId;
    if (!published && !bitId) throw unnamedBit('Nothing was published from this directory.');
    if (published && bitId && published !== bitId) throw problem('bit_mismatch', 'This directory was published as another bit.', 'Name the bit one way: the directory alone, to edit the bit it was published as, or --bit ID alone.');
    if (!published) return await edit(bitId);
    // A pending upload comes back with the caption it was sent with, and is
    // refused if the caption saved here has changed under it.
    if (state.pending) throw problem('pending_publication', 'This directory has an upload whose outcome is unknown.', 'Run status APP to settle it, and publish again if it is still unknown; then caption again. Or name the bit by id, which leaves this directory alone: caption --bit ID --caption CAPTION.');
    const edited = await edit(published);
    if (state.lastInput) { state.lastInput.caption = edited.caption; atomic(statePath(directory), state); }
    // differ-bit.json names a published version; a draft bound before its first upload has none.
    if (state.receipt?.versionId) saveBinding(directory, state, edited.caption);
    return edited;
  } finally { unlock(); }
}
export async function getBit(bitId) {
  const state = await publicState(configuration(), bitId);
  if (!state.bit) throw problem('bit_not_ready', 'This bit has not been published.', 'Finish the first upload.');
  return state.bit;
}
export async function bind(directory, bitId) {
  directory = contentDirectory(directory);
  const config = await activeConfiguration(); const unlock = lock(directory);
  try {
    const state = stateFor(directory, config, true);
    if (state.pending) throw problem('pending_publication', 'Reconcile the pending publication first.', 'Run status.');
    const current = await publicState(config, bitId);
    // A creator's draft that was never published has no public version to
    // name: bind as its creator, and the next upload replaces that draft.
    if (!current.bit && current.claimed) return bindDraft(directory, config, state, bitId);
    const bit = await getBit(bitId);
    if (state.bit && state.bit.id !== bit.id) {
      state.previous = [...(state.previous ?? []), { bit: state.bit, receipt: state.receipt, lastInput: state.lastInput }];
      delete state.bit;
    }
    state.receipt = { bitId: bit.id, versionId: bit.currentVersionId };
    delete state.lastInput;
    atomic(statePath(directory), state);
    saveBinding(directory, state, bit.versions.find(v => v.id === bit.currentVersionId)?.caption);
    return { bound: true, bitId: bit.id, expectedVersionId: bit.currentVersionId, recovery: 'Local files were not changed. Publish only after deliberately reconciling this draft with the current bit.' };
  } finally { unlock(); }
}
async function bindDraft(directory, config, state, bitId) {
  const me = await account(config);
  if (!me) throw problem('connection_required', 'This bit is a draft that was never published; only its creator can update it.', 'Connect as its creator, then bind again. To make your own version instead, publish a diff of a published bit.');
  if (state.bit?.id !== bitId) {
    if (state.bit) state.previous = [...(state.previous ?? []), { bit: state.bit, receipt: state.receipt, lastInput: state.lastInput }];
    // Control checks the upload is the creator's; the source stays the draft's own.
    state.bit = { id: bitId, mode: 'connected', accountHandle: me.handle };
  }
  state.receipt = { bitId, versionId: null };
  delete state.lastInput;
  atomic(statePath(directory), state);
  // differ-bit.json names a published version; a draft has none yet, so the
  // next upload writes it.
  rmSync(join(directory, bindingName), { force: true });
  return { bound: true, bitId, draft: true, expectedVersionId: null, recovery: 'Local files were not changed. The next publish replaces this draft; it stays unpublished until the creator publishes it in Differ.' };
}
// The bearer decides who a publication acts for: the connected creator for its
// own drafts and for guest bits it has since claimed, otherwise the guest
// upload pass. A claimed bit is the account's when Control names its handle.
// A caller that already read the account passes it as me, and one that reads
// the bit as anyone may, that read as posted.
async function bearerFor(config, state, me, posted = () => publicState(config, state.bit.id)) {
  const bit = state.bit;
  if (me === undefined) me = await account(config);
  if (bit.mode === 'connected') {
    if (me?.handle !== bit.accountHandle) throw problem('account_changed', 'This draft belongs to a different connected creator.', 'Reconnect that account, or deliberately create a separate diff.');
    return config.token;
  }
  if (me) {
    const current = await posted();
    if (current.claimed) {
      if (current.bit?.handle !== me.handle) throw problem('owner_conflict', 'This claimed bit belongs to another creator.', 'Connect its owner or create a diff.');
      bit.mode = 'connected'; bit.accountHandle = me.handle;
      return config.token;
    }
  }
  return bit.uploadToken;
}
function claimReceipt(receipt, state) {
  // A guest's draft is looked at and posted through its private claim link.
  if (receipt.draft && !receipt.claimed && state.bit?.claimUrl) return { ...receipt, claimUrl: state.bit.claimUrl, claimLinkPrivate: true, contentVerified: false,
    notice: 'A draft, not posted yet: only you can see it. Open the private claimUrl to look at it and post it before expiresAt; posting makes it public by link.' };
  if (receipt.draft) return { ...receipt, contentVerified: false, notice: 'Saved as a draft, not published yet. Open the returned url to preview it, confirm its caption and publish it.' };
  return receipt.state === 'succeeded' && !receipt.claimed && state.bit?.claimUrl
    ? { ...receipt, claimUrl: state.bit.claimUrl, claimLinkPrivate: true } : receipt;
}
// The path names the bit and the bearer its author; the body carries neither.
// sent is the version's files, every one or only what changed (sending).
const draft = ({ requestId, caption, expectedVersionId, parentBitId, parentVersionId, publish }, sent) =>
  ({ requestId, ...(caption ? { caption } : {}), expectedVersionId, ...sent, ...(parentBitId ? { parentBitId, parentVersionId } : {}), ...(publish !== undefined ? { publish } : {}) });
// What an upload sends of the directory. Once an upload of it has succeeded,
// Differ keeps that version and the journal its files (kept: each path's
// digest), so only the files that differ from it go, whole, with the paths
// that went and the artifact the whole directory makes. Differ makes the
// version from those and the files it kept, holds it to every rule a whole
// upload is held to, and refuses it unless it comes to that artifact: a
// journal that is wrong about the bit cannot publish a mix. Changes cannot be
// empty, so an upload that changes no file (another caption, a draft now
// published) sends its smallest file again. With nothing kept, every file goes.
function sending(artifact, kept) {
  if (!kept) return { files: artifact.files };
  let changedFiles = artifact.files.filter(file => !Object.hasOwn(kept, file.path) || kept[file.path] !== artifact.digests[file.path]);
  const removedPaths = Object.keys(kept).filter(path => !Object.hasOwn(artifact.digests, path)).sort();
  if (!changedFiles.length && !removedPaths.length) changedFiles = [artifact.files.reduce((least, file) => file.content.length < least.content.length ? file : least)];
  return { ...(changedFiles.length ? { changedFiles } : {}), ...(removedPaths.length ? { removedPaths } : {}), artifactId: artifact.artifactId };
}
// Control refuses with a 4xx before committing anything, so that request is
// dropped. A retry refused for its credential or a busy upload slot may follow
// an attempt that did commit; those, network failures and 5xx keep the request.
const outcomeUnknown = error => !(error.status >= 400 && error.status < 500) || ['reconnect_required', 'upload_busy'].includes(error.code);
async function creatorStatus(config, state, directory, me) {
  if (state.pending && !state.bit) throw problem('invalid_state', 'The pending publication has no saved publishing identity.', 'Keep the private journal and recover its publishing identity before retrying.');
  if (!state.bit) return state.receipt ? { state: 'bound', ...await getBit(state.receipt.bitId) } : { state: 'local', mode: config.mode };
  const input = state.pending ?? state.lastInput;
  if (!input) return { state: 'reserved', bitId: state.bit.id };
  const receipt = await request(config.url, `/v1/publishing/bits/${state.bit.id}/operations/${input.requestId}`, { bearer: await bearerFor(config, state, me) });
  if (receipt.state === 'succeeded') {
    state.receipt = receipt; state.lastInput = input; delete state.pending;
    saveBinding(directory, state, input.caption); atomic(statePath(directory), state);
  }
  return claimReceipt(receipt, state);
}
// given is the caption passed with this upload, if one was.
async function publishCreator(config, state, directory, artifact, given, { newBit, parentBitId, parentVersionId, now }) {
  const me = await account(config);
  if (state.pending) {
    const recovered = await creatorStatus(config, state, directory, me);
    if (recovered.state === 'succeeded') return { ...recovered, recovered: true, recovery: 'Recovered the previous upload. Run publish again only if more edits were requested.' };
    if (state.pending.artifactId !== artifact.artifactId || (given !== undefined && state.pending.caption !== given) || !!state.pending.publish !== now) throw problem('pending_changed', 'Pending publication belongs to different content.', 'Restore the pending content/caption and retry; never discard uncertain state.');
  }
  // A diff's directory keeps updating that diff: naming its own parent again
  // is an update, and an update names the parent the diff was made from.
  // Only --new or another parent starts another bit.
  const saved = state.bit?.parent ?? (state.lastInput?.parentBitId ? { bitId: state.lastInput.parentBitId, versionId: state.lastInput.parentVersionId } : undefined);
  const sameDiff = !!(parentBitId && saved && saved.bitId === parentBitId && saved.versionId === parentVersionId);
  const fork = !state.pending && (newBit || (parentBitId && !sameDiff));
  // The same content again answers from its receipt, unless it comes with
  // other words or is a draft that is now to be published.
  if (!state.pending && !fork && state.receipt?.artifactId === artifact.artifactId && (given === undefined || state.lastInput?.caption === given) && !(now && state.receipt.draft)) return creatorStatus(config, state, directory, me);
  // The bit this upload goes to, as anyone may read it: read at most once.
  // A new bit or a new diff is not read before it is made below.
  let read;
  const posted = () => read ??= publicState(config, state.bit?.id ?? state.receipt.bitId);
  // The caption an upload carries when it is given none is the one saved
  // beside the files: the last this directory sent. Once its last upload is
  // one of the bit's posted versions, though, the bit's own caption has had
  // the last word: its maker confirmed or rewrote it as they published or
  // claimed the bit, and may have edited it since (gdiffer decision 0248).
  // The upload carries that one, so it never brings back words the maker
  // replaced. A bit that is gone refuses the read as it would the upload.
  const carried = async () => {
    const kept = readBinding(directory)?.caption || '';
    if (!state.receipt?.versionId) return kept;
    const { bit } = await posted();
    if (!bit?.versions.some(version => version.id === state.receipt.versionId)) return kept;
    return bit.versions.find(version => version.id === bit.currentVersionId)?.caption || kept;
  };
  // A pending request goes again as it was saved. A new bit or a new diff
  // starts with no words: a child never copies its parent's.
  const caption = given ?? (state.pending ? state.pending.caption : fork ? '' : await carried());
  if (now && !caption) throw problem('caption_required', 'Publishing now needs the caption the maker confirmed.', 'Ask the maker to confirm a caption and pass it with --caption, or upload a draft they publish in Differ.');
  if (fork) {
    state.previous = [...(state.previous ?? []), { bit: state.bit, receipt: state.receipt, lastInput: state.lastInput }];
    delete state.bit; delete state.receipt; delete state.lastInput;
  }
  if (!state.bit) {
    if (state.receipt && !me) throw problem('ownership_required', 'A public bit binding does not grant editing rights.', 'Use the original private workspace or connect the owner. To make your own, create a diff.');
    state.bit = { id: state.receipt?.bitId ?? randomUUID(), mode: me ? 'connected' : 'guest',
      ...(me ? { accountHandle: me.handle } : { ownerProof: randomBytes(32).toString('hex') }),
      ...(parentBitId ? { parent: { bitId: parentBitId, versionId: parentVersionId } } : {}) };
    atomic(statePath(directory), state);
  }
  if (state.bit.mode === 'guest' && !state.bit.uploadToken) {
    // The proof is saved first, so a lost response is recovered by reserving again.
    const reserved = await request(config.url, `/v1/publishing/bits/${state.bit.id}/reservation`, { body: { ownerProof: state.bit.ownerProof } });
    state.bit.uploadToken = reserved.uploadToken; state.bit.claimUrl = reserved.claimUrl;
    atomic(statePath(directory), state);
  }
  const bearer = await bearerFor(config, state, me, posted);
  const parent = parentBitId ? { bitId: parentBitId, versionId: parentVersionId } : state.bit.parent ?? (fork ? undefined : saved);
  // Every upload is a draft unless asked to publish now: a guest's says so,
  // as Control keeps it live otherwise; a creator's is one by default.
  const input = state.pending ?? { requestId: randomUUID(), artifactId: artifact.artifactId, digests: artifact.digests, caption,
    expectedVersionId: state.receipt?.versionId ?? null, ...(parent ? { parentBitId: parent.bitId, parentVersionId: parent.versionId } : {}),
    ...(now ? { publish: true } : state.bit.mode === 'guest' ? { publish: false } : {}) };
  state.pending = input; atomic(statePath(directory), state);
  // paths, every file of a version made from changes, is for a sender that
  // holds no directory: here the directory is that list.
  const send = async sent => { const { paths, ...receipt } = await request(config.url, `/v1/publishing/bits/${state.bit.id}/versions`, { bearer, body: draft(input, sent) }); return receipt; };
  // The version input.expectedVersionId names is the one the last upload
  // made, whose files the journal keeps. A retry of a saved request finds
  // them as its first try did, so it is the same request again.
  const kept = state.lastInput?.digests;
  let receipt;
  try {
    try { receipt = await send(sending(artifact, kept)); }
    catch (error) {
      // Differ could not make this version from the one it keeps. Nothing was
      // saved, so the journal's record of that version is dropped and the
      // same publication goes again with every file.
      if (!kept || !['artifact_mismatch', 'invalid_changes'].includes(error.code)) throw error;
      delete state.lastInput.digests; atomic(statePath(directory), state);
      receipt = await send(sending(artifact));
    }
  } catch (error) {
    if (!outcomeUnknown(error)) { state.rejected = { input, code: error.code }; delete state.pending; atomic(statePath(directory), state); }
    throw error;
  }
  state.receipt = receipt; state.lastInput = input; delete state.pending;
  saveBinding(directory, state, caption); atomic(statePath(directory), state);
  if (receipt.draft) return claimReceipt(receipt, state);
  const live = await fetch(receipt.runtimeUrl, { redirect: 'error', signal: AbortSignal.timeout(15_000) }).then(r => r.ok).catch(() => false);
  return { ...claimReceipt(receipt, state), contentVerified: live, ...(live ? {} : { recovery: 'Publication committed; its public content could not be verified. Run status, never create a duplicate.' }) };
}
// A connected creator's place: their own page behind their profile. It is
// not a bit, so it has no journal: an upload replaces the place's draft, and
// an uncertain one is sent again. There are no guest places.
const placeBytes = 8 << 20;
async function placeConfiguration() {
  const config = await activeConfiguration();
  if (config.mode !== 'connected') throw problem('connection_required', 'A place belongs to a connected creator.', 'Run connect to publish as yourself, then upload the place again.');
  return config;
}
const placeResult = place => ({ ...place, notice: place.draft
  ? "Saved as a draft, not published yet. Open reviewUrl to look at it in your profile's frame and publish it."
  : 'Published. Visitors see it behind your profile on their next visit.' });
export async function uploadPlace(directory, { publish: now = false } = {}) {
  const artifact = pack(directory);
  if (artifact.bytes > placeBytes) throw problem('place_too_large', 'A place is at most 8 MiB.', 'Compress media or remove unused assets.');
  const config = await placeConfiguration();
  return placeResult(await request(config.url, '/v1/publishing/place/draft', { bearer: config.token, method: 'PUT', body: { files: artifact.files, ...(now ? { publish: true } : {}) } }));
}
export async function publishPlaceDraft() {
  const config = await placeConfiguration();
  return placeResult(await request(config.url, '/v1/publishing/place/draft/publish', { bearer: config.token, body: {} }));
}
// A bundle's files on loopback, as the content Worker serves them: every page
// a browser opens or frames gets the SDK's tag first in its head, or after its
// doctype when it has no head, and a bit's own fetch of HTML is left alone.
// own is pages the helper adds, under __differ/, which no bundle may use.
export function serveFiles(files, tag, own = {}) {
  return createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const send = (type, body) => { response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); response.end(request.method === 'HEAD' ? undefined : body); };
    let path;
    try { path = decodeURIComponent(url.pathname.slice(1)) || 'index.html'; } catch { path = ''; }
    if (!['GET', 'HEAD'].includes(request.method)) path = '';
    if (own[path]) return send(...own[path]);
    if (!files.has(path)) { response.writeHead(404); response.end('Not found'); return; }
    const ext = '.' + path.split('.').pop().toLowerCase();
    const framed = ext === '.html' && ['document', 'iframe'].includes(request.headers['sec-fetch-dest']);
    send(mimeTypes[ext], framed ? withSDK(files.get(path), tag) : files.get(path));
  });
}
// The local preview opens the bit as the feed does: preview.html in its
// 390×520 box and index.html open at 390×693, side by side on one page at
// /__differ/, each page given a stand-in for the SDK the content Worker
// injects. Bundles cannot use __differ/, so its pages never shadow a file.
export function preview(directory, port = 0) {
  const artifact = pack(directory); const files = new Map(artifact.files.map(f => [f.path, Buffer.from(f.content, 'base64')]));
  if (files.has('rules.html')) throw problem('runtime_preview_required', 'This bit uses shared document state.', 'Use a pagelike runtime preview; this local file server cannot verify shared writes or participation.');
  const server = serveFiles(files, '<script src="/__differ/sdk.js"></script>', {
    '__differ/': [mimeTypes['.html'], previewPage({ preview: files.has('preview.html') })],
    '__differ/sdk.js': [mimeTypes['.js'], sdkStandIn],
  });
  server.listen(port, '127.0.0.1');
  return { server, mount: '/__differ/', pages: files.has('preview.html') ? ['index.html', 'preview.html'] : ['index.html'] };
}
