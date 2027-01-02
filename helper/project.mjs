import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { problem } from './diagnostics.mjs';
import { weightWarnings } from './weight.mjs';

export const bindingName = 'differ-bit.json';
// The binding an older helper wrote. It is refused, never read or uploaded.
const staleBindingName = 'differ-post.json';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function contentDirectory(input) {
  if (typeof input !== 'string' || !input) throw problem('missing_directory', 'Supply an app or content directory.', 'Use the app name from the repo root, or an absolute directory.');
  let root;
  try { root = realpathSync(resolve(input)); } catch { throw problem('missing_directory', 'The selected app directory does not exist.', 'Check the app name/path; do not search or publish an unrelated app.'); }
  const candidates = [root, join(root, 'content')].filter(path => existsSync(join(path, 'index.html')));
  if (candidates.length !== 1) throw problem('content_directory_required', candidates.length ? 'Both app root and content/ contain index.html.' : 'No index.html at the app root or in content/.', 'Select the exact static output directory; do not upload source/tooling or remove backend features.');
  const selected = candidates[0];
  if (!lstatSync(selected).isDirectory() || lstatSync(selected).isSymbolicLink()) throw problem('unsafe_input', 'Content must be a real directory.', 'Select a content-only directory without links.');
  return selected;
}
// The caption is the maker's own words over the bit, as Control checks them:
// 1–200 characters after trimming, at most 800 bytes, no control characters
// (Go's unicode.IsControl: C0, DEL and C1) but line breaks, and at most 3 of those.
export function caption(value, recovery = 'Use the maker\'s own words; they confirm the caption in Differ before the bit goes public.') {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || [...text].length > 200 || Buffer.byteLength(text) > 800 || /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(text) || text.split('\n').length > 4)
    throw problem('invalid_caption', 'Supply a caption of 1–200 characters with at most 3 line breaks.', recovery);
  return text;
}
export function readBinding(directory) {
  if (existsSync(join(directory, staleBindingName))) throw problem('stale_binding', 'differ-post.json was written by an older Differ helper, which named bits posts.', 'Remove differ-post.json; it is never uploaded. To keep updating the bit it names, run bind DIR --bit <its postId> after reviewing get-bit <its postId>.');
  const path = join(directory, bindingName);
  if (!existsSync(path)) return;
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1 || stat.size > 4096) throw problem('invalid_binding', 'Unsafe publication binding.', 'Restore the regular differ-bit.json file; never discard pending state.');
  let value;
  try { value = JSON.parse(readFileSync(path, 'utf8')); } catch { /* Report without echoing contents. */ }
  if (!value || value.version !== 1 || !uuid.test(value.bitId) || !uuid.test(value.versionId)
      || typeof value.publisher !== 'string' || typeof value.caption !== 'string'
      || Object.keys(value).some(k => !['version', 'publisher', 'bitId', 'versionId', 'caption'].includes(k)))
    throw problem('invalid_binding', 'Invalid differ-bit.json.', 'Restore its public bit/version identity or deliberately bind after reviewing the remote bit.');
  if (value.caption) caption(value.caption);
  try { const url = new URL(value.publisher); if (url.origin !== value.publisher || url.username || url.password) throw Error(); }
  catch { throw problem('invalid_binding', 'Invalid publisher origin in differ-bit.json.', 'Restore the intended public publisher origin.'); }
  return value;
}
// Every bit has a root preview.html, the 390×520 interactive preview Differ
// shows of it outside its open view; Differ refuses a bit without one. A
// place needs none.
export function requirePreview(artifact) {
  if (!artifact.files.some(f => f.path === 'preview.html'))
    throw problem('missing_preview', 'A bit needs a root preview.html.', 'Add preview.html at the root: the 390×520 interactive preview Differ shows of the bit everywhere outside it (see the publish-content skill).');
  return artifact;
}
export function assetReport(artifact) {
  const decoded = artifact.files.map(f => ({ path: f.path, data: Buffer.from(f.content, 'base64') }));
  const assets = decoded.map(f => ({ path: f.path, bytes: f.data.length })).sort((a,b) => b.bytes - a.bytes || a.path.localeCompare(b.path));
  const stateful = artifact.files.some(f => f.path === 'rules.html');
  const text = decoded.filter(f => /\.(html|css|js|mjs|json|txt|webmanifest)$/.test(f.path)).map(f => f.data.toString()).join('\n');
  const warnings = weightWarnings(decoded.map(f => ({ path: f.path, bytes: f.data.length, text: /\.(html|css|js|mjs|json|txt|svg|webmanifest)$/i.test(f.path) ? f.data.toString() : undefined })));
  return { largestAssets: assets.slice(0, 10), warnings,
    // These are consumed by the runtime at installation, not by an HTML link.
    unreferencedCandidates: assets.filter(f => !['index.html', 'preview.html'].includes(f.path)
      && !(stateful && (f.path === 'rules.html' || /^data\/.*\.(html|json|txt)$/.test(f.path)))
      && !text.includes(f.path.split('/').pop())).map(f => f.path),
    note: 'Warnings and unreferenced candidates are text-scan heuristics, not proof; dynamic references may be missed. Warnings are advice (see the publish-content skill on what a bit weighs) and refuse nothing. No files changed.' };
}
