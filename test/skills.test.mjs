import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { readLock, readSnapshot, servedFile } from '../helper/skills.mjs';
import { fakeSkills } from './fake-skills.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(repo, 'plugins/differ');
const run = promisify(execFile);

test('the shipped skills are exactly the snapshot synced from Control', () => {
  const lock = readLock(root);
  assert.ok(lock.length > 0);
  assert.deepEqual(readSnapshot(root), lock,
    'skills/ differs from skills.lock.json: edit skills in Control, then run npm run sync-skills');
});

// The helper's procedure is written in Control's skill tree, away from this
// code, so every helper tool and command it names must exist here.
test('the skills name only tools and commands the helper has', async () => {
  const text = ['publish-content/references/helper.md', 'interactive-content/references/recording.md']
    .map(file => readFileSync(join(root, 'skills', file), 'utf8')).join('\n');
  const client = new Client({ name: 'skills-test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, 'scripts/differ.cjs'), 'mcp'] }));
  const listed = (await client.listTools()).tools;
  await client.close();
  const tools = listed.map(tool => tool.name);
  for (const tool of listed) {
    for (const field of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) assert.equal(typeof tool.annotations[field], 'boolean', `${tool.name}: ${field}`);
    if (tool.name === 'publish_directory') {
      assert.equal(tool.annotations.destructiveHint, true, 'publication can replace the current public version of a bit');
      assert.equal(tool.annotations.openWorldHint, true, 'publication exposes content to the public');
    }
  }
  const named = [...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(match => match[1]);
  assert.ok(named.length > 0);
  for (const name of named) assert.ok(tools.includes(name), `the skills name ${name}, which the helper does not offer`);

  const usage = JSON.parse((await run(process.execPath, [join(root, 'scripts/differ.cjs'), '--help'])).stdout).commands;
  const commands = [...text.matchAll(/`[a-z_]+` \/ `([a-z][a-z-]*)[^`]*`|`([a-z][a-z-]*)(?: [A-Z]+| --[a-z]+)+`/g)].map(match => match[1] ?? match[2]);
  assert.ok(commands.length > 0);
  for (const command of commands) assert.ok(usage.some(line => line.split(' ')[0] === command), `the skills name the command ${command}, which the helper does not have`);
  for (const [flag] of text.matchAll(/--[a-z]+/g)) assert.ok(usage.some(line => line.includes(flag)), `the skills name ${flag}, which no helper command takes`);
});

async function sync(url, plugin, ...args) {
  try {
    const { stdout } = await run(process.execPath, [join(repo, 'scripts/sync-skills.mjs'), '--plugin', plugin, ...args], { env: { ...process.env, DIFFER_PUBLISH_URL: url } });
    return { ok: true, output: stdout };
  } catch (error) {
    return { ok: false, output: error.stdout + error.stderr };
  }
}

test('syncing replaces the snapshot with exactly what Control serves, and refuses what does not verify', async () => {
  const plugin = mkdtempSync(join(tmpdir(), 'differ-skills-sync-'));
  try {
    mkdirSync(join(plugin, 'skills/retired'), { recursive: true });
    writeFileSync(join(plugin, 'skills/retired/SKILL.md'), 'old');
    const files = { 'tidy/SKILL.md': '---\nname: tidy\n---\n', 'tidy/references/how.md': 'how', 'tidy/scripts/run.mjs': 'code', 'tidy/examples/a/index.html': '<p>' };
    const control = await fakeSkills({ files });
    try {
      assert.equal((await sync(control.url, plugin)).ok, true);
      assert.equal(existsSync(join(plugin, 'skills/retired')), false);
      assert.equal(readFileSync(join(plugin, 'skills/tidy/references/how.md'), 'utf8'), 'how');
      assert.deepEqual(readLock(plugin).map(file => file.uri), ['skill://tidy/SKILL.md', 'skill://tidy/references/how.md'], 'code Control serves stays out of the snapshot');
      assert.equal(existsSync(join(plugin, 'skills/tidy/scripts')), false);
      assert.deepEqual(readSnapshot(plugin), readLock(plugin));
      assert.deepEqual(readdirSync(plugin).sort(), ['skills', 'skills.lock.json']);
      assert.equal((await sync(control.url, plugin, '--check')).ok, true);

      files['tidy/scripts/run.mjs'] = 'code, revised';
      assert.equal((await sync(control.url, plugin, '--check')).ok, true, 'code changes do not touch the snapshot');
      files['tidy/references/how.md'] = 'how, revised';
      const drift = await sync(control.url, plugin, '--check');
      assert.equal(drift.ok, false);
      assert.match(drift.output, /skill:\/\/tidy\/references\/how\.md/);
      writeFileSync(join(plugin, 'skills/tidy/references/how.md'), 'edited by hand');
      assert.match((await sync(control.url, plugin, '--check')).output, /differs from skills\.lock\.json/);
    } finally {
      control.close();
    }

    const before = readFileSync(join(plugin, 'skills/tidy/references/how.md'), 'utf8');
    for (const options of [{ lie: true }, { advertise: false }, { escape: true }, { files: {} }]) {
      const bad = await fakeSkills({ files: { 'tidy/SKILL.md': 'changed' }, ...options });
      try {
        const refused = await sync(bad.url, plugin);
        assert.equal(refused.ok, false, JSON.stringify(options));
        assert.equal(readFileSync(join(plugin, 'skills/tidy/references/how.md'), 'utf8'), before, 'a refused sync leaves the snapshot alone');
        assert.deepEqual(readdirSync(plugin).sort(), ['skills', 'skills.lock.json'], 'nothing is written outside the snapshot');
      } finally {
        bad.close();
      }
    }
  } finally {
    rmSync(plugin, { recursive: true });
  }
});

// A skill's code is not in the snapshot (the directory takes none), so the
// helper reads the one file it runs from Control, and only as its skill lists it.
test('the helper reads one file of a skill from Control, code included, and refuses what does not verify', async () => {
  const files = { 'tidy/SKILL.md': '---\nname: tidy\n---\n', 'tidy/scripts/run.mjs': 'export const run = 1;\n' };
  const control = await fakeSkills({ files });
  try {
    assert.equal((await servedFile(control.url, 'skill://tidy/scripts/run.mjs')).toString('utf8'), 'export const run = 1;\n');
    await assert.rejects(servedFile(control.url, 'skill://tidy/scripts/gone.mjs'), /lists no skill:\/\/tidy\/scripts\/gone\.mjs/);
  } finally {
    control.close();
  }
  for (const [options, why] of [[{ lie: true }, /does not match its advertised digest and size/], [{ advertise: false }, /does not serve skills/], [{ escape: true }, /is not a file of tidy/]]) {
    const bad = await fakeSkills({ files, ...options });
    try {
      await assert.rejects(servedFile(bad.url, 'skill://tidy/scripts/run.mjs'), why, JSON.stringify(options));
    } finally {
      bad.close();
    }
  }
});
