// An installed Chrome, Chromium, Edge or Brave, found on the machine and driven
// over its debugging pipe (the DevTools protocol: JSON messages, each ended by
// a NUL, written to the browser's fd 3 and read from its fd 4). No port is
// opened, and nothing is installed: the helper stays one file with no browser
// of its own.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { problem } from './diagnostics.mjs';

const isFileOnDisk = path => { try { return statSync(path).isFile(); } catch { return false; } };
const listOnDisk = path => { try { return readdirSync(path); } catch { return []; } };
const waysToABrowser = 'Install Chrome, or set DIFFER_CHROME to the program of a Chrome, Chromium, Edge or Brave you have (or to a script that starts it with the flags it needs here). Without one, upload a draft and open its link in Differ, which runs it under the same clock.';

// The browser to run: the one DIFFER_CHROME names, else one installed where
// its system puts it, else the newest Chromium that Playwright keeps. null
// when the machine has none.
export function findChrome({ env = process.env, platform = process.platform, home = homedir(), isFile = isFileOnDisk, list = listOnDisk } = {}) {
  if (env.DIFFER_CHROME) {
    if (isFile(env.DIFFER_CHROME)) return env.DIFFER_CHROME;
    throw problem('browser_not_found', 'DIFFER_CHROME names no file.', waysToABrowser);
  }
  const { join } = platform === 'win32' ? win32 : posix;
  const installed = platform === 'darwin'
    ? ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'].flatMap(name => ['/Applications', join(home, 'Applications')].map(folder => join(folder, `${name}.app`, 'Contents', 'MacOS', name)))
    : platform === 'win32'
      ? [['Google', 'Chrome', 'Application', 'chrome.exe'], ['Chromium', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe'], ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe']]
        .flatMap(parts => [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).map(folder => join(folder, ...parts)))
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']
        .flatMap(name => (env.PATH ?? '').split(':').filter(Boolean).map(folder => join(folder, name)));
  const found = installed.find(isFile);
  if (found) return found;
  const caches = [env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH !== '0' ? env.PLAYWRIGHT_BROWSERS_PATH : null,
    platform === 'darwin' ? join(home, 'Library', 'Caches', 'ms-playwright') : platform === 'win32' ? env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'ms-playwright') : join(env.XDG_CACHE_HOME || join(home, '.cache'), 'ms-playwright')];
  const programs = [['chrome'], ['chrome.exe'], ['Chromium.app', 'Contents', 'MacOS', 'Chromium'], ['Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing']];
  for (const cache of caches.filter(Boolean)) {
    const builds = list(cache).filter(name => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
    for (const build of builds) {
      for (const folder of list(join(cache, build)).filter(name => name.startsWith('chrome-'))) {
        const program = programs.map(parts => join(cache, build, folder, ...parts)).find(isFile);
        if (program) return program;
      }
    }
  }
  return null;
}

export function requireChrome(options) {
  const chrome = findChrome(options);
  if (!chrome) throw problem('browser_not_found', 'No Chrome, Chromium, Edge or Brave was found on this computer.', waysToABrowser);
  return chrome;
}

// Starts the browser headless on a profile of its own, which is deleted when
// it closes. send(method, params, sessionId) answers with the command's
// result, on(fn) hears every event, close() ends the browser.
export function launch(binary) {
  const profile = mkdtempSync(join(tmpdir(), 'differ-chrome-'));
  const child = spawn(binary, ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--disable-sync', '--metrics-recording-only',
    '--password-store=basic', '--use-mock-keychain', '--mute-audio', '--hide-scrollbars', `--user-data-dir=${profile}`,
    // Where Chrome finds no graphics chip it will use (most cloud machines), a
    // current one no longer draws WebGL with the processor by itself on Linux
    // or macOS: a page that asks for WebGL there is made none. This lets it,
    // as browser test tools start it. Chrome calls it unsafe for pages one
    // does not trust, because their drawing code is then compiled in the
    // process all of a browser's pages share. This browser has a profile of
    // its own, no sign-ins and one bit's pages in it.
    '--enable-unsafe-swiftshader',
    // Chrome refuses to start its sandbox as root, which is who a cloud machine runs as.
    ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const [, , said, out, back] = child.stdio;
  const waiting = new Map(), listeners = new Set();
  let next = 0, buffer = Buffer.alloc(0), gone = null, last = '';
  // What the browser last said for itself, for when it will not start.
  said.on('data', chunk => { last = (last + chunk).slice(-600); });
  const end = why => {
    if (gone) return;
    const line = last.trim().split('\n').pop();
    gone = problem('browser_failed', `The browser ${why}.${line ? ` It said: ${line}` : ''}`, waysToABrowser);
    for (const { reject } of waiting.values()) reject(gone);
    waiting.clear();
  };
  back.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (let at; (at = buffer.indexOf(0)) >= 0;) {
      const message = JSON.parse(buffer.subarray(0, at).toString('utf8'));
      buffer = buffer.subarray(at + 1);
      if (message.id === undefined) { for (const fn of listeners) fn(message); continue; }
      const asked = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) asked?.reject(new Error(`${asked.method}: ${message.error.message}`));
      else asked?.resolve(message.result);
    }
  });
  out.on('error', () => {});
  child.once('exit', code => end(`stopped (${code ?? child.signalCode})`));
  child.once('error', error => end(`could not be started (${error.code})`));
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (gone) return reject(gone);
    const id = ++next;
    waiting.set(id, { resolve, reject, method });
    out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  const close = async () => {
    const exited = new Promise(done => child.exitCode !== null || child.signalCode !== null ? done() : child.once('exit', done));
    send('Browser.close').catch(() => {});
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    await exited;
    clearTimeout(timer);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* A file the browser still holds is the system's to clear. */ }
  };
  return { send, on: fn => { listeners.add(fn); return () => listeners.delete(fn); }, close, child };
}
