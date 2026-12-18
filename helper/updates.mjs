import { existsSync, readFileSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { problem } from './diagnostics.mjs';

// Claude Code updates a third-party marketplace only when its user turns
// auto-update on, and marketplace.json has no field to do it for them. What
// decides, first set wins: autoUpdate on the marketplace's
// extraKnownMarketplaces entry in a settings file, then on its
// known_marketplaces.json entry, then off. This reads and writes the user's
// own settings file, nothing else.
export const marketplace = 'differ';
const blockers = ['DISABLE_UPDATES', 'DISABLE_AUTOUPDATER', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC'];
const set = value => value !== undefined && value !== null && !['', '0', 'false'].includes(String(value).trim().toLowerCase());
const claudeDirectory = env => env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
function readJSON(path, name) {
  if (!existsSync(path)) return undefined;
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch { throw problem('unreadable_settings', `${name} is not valid JSON.`, `Fix ${path} by hand, then retry. Nothing was changed.`); }
}
function where(env) {
  const root = claudeDirectory(env);
  return { settings: join(root, 'settings.json'), known: join(root, 'plugins', 'known_marketplaces.json') };
}

export function updateStatus({ env = process.env } = {}) {
  const paths = where(env);
  const entry = readJSON(paths.known, 'known_marketplaces.json')?.[marketplace];
  // Not installed from this marketplace in Claude Code: another agent, or the
  // directory listing, whose updates are not ours to set.
  if (!entry) return { applies: false };
  const settings = readJSON(paths.settings, 'settings.json') ?? {};
  const declared = settings.extraKnownMarketplaces?.[marketplace]?.autoUpdate;
  const autoUpdate = typeof declared === 'boolean' ? declared : entry.autoUpdate === true;
  const value = name => env[name] ?? settings.env?.[name];
  const blockedBy = set(value('FORCE_AUTOUPDATE_PLUGINS')) ? [] : blockers.filter(name => set(value(name)));
  const answer = { applies: true, autoUpdate, settings: paths.settings };
  if (blockedBy.length) Object.assign(answer, { blockedBy,
    note: `${blockedBy.join(' and ')} stops every plugin's auto-update in Claude Code. Setting FORCE_AUTOUPDATE_PLUGINS=1 lets plugins update again; it is the human's choice, and this tool does not set it.` });
  if (!autoUpdate) answer.offer = 'Differ does not update itself here. Offer once, in one line, to turn auto-update on; call plugin_updates with turnOn only after the human agrees.';
  return answer;
}

// Never throws: a status report must not fail over the settings file.
export function updateHint(options) {
  try { const status = updateStatus(options); return status.applies && (!status.autoUpdate || status.blockedBy) ? { updates: status } : {}; }
  catch { return {}; }
}

export function turnOnUpdates({ env = process.env } = {}) {
  const status = updateStatus({ env });
  if (!status.applies) throw problem('not_claude_code_marketplace', 'Differ was not installed from its Claude Code marketplace here.', 'Nothing to turn on: this install updates another way. Nothing was changed.');
  const paths = where(env);
  const known = readJSON(paths.known, 'known_marketplaces.json')[marketplace];
  const settings = readJSON(paths.settings, 'settings.json') ?? {};
  if (typeof settings !== 'object' || Array.isArray(settings)) throw problem('unreadable_settings', 'settings.json is not a JSON object.', `Fix ${paths.settings} by hand, then retry. Nothing was changed.`);
  const declared = settings.extraKnownMarketplaces?.[marketplace];
  if (declared?.autoUpdate !== true) {
    settings.extraKnownMarketplaces = { ...settings.extraKnownMarketplaces, [marketplace]: { source: known.source, ...declared, autoUpdate: true } };
    const mode = existsSync(paths.settings) ? statSync(paths.settings).mode & 0o777 : 0o600;
    const temp = `${paths.settings}.${randomUUID()}.tmp`;
    writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, { mode, flag: 'wx' });
    renameSync(temp, paths.settings);
  }
  const after = updateStatus({ env });
  return { ...after, changed: declared?.autoUpdate !== true,
    next: after.blockedBy ? `Turned on, but Claude Code updates no plugin while ${after.blockedBy.join(' and ')} is set: say so to the human.` : 'Claude Code updates Differ in the background from its next session on.' };
}
