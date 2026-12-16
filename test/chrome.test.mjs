import test from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launch } from '../helper/chrome.mjs';

// A machine with these files and folders, and nothing else.
const machine = (files, folders = {}) => ({ isFile: path => files.includes(path), list: path => folders[path] ?? [] });

test('the browser is the one named, then an installed one, then Playwright\'s', () => {
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const named = { DIFFER_CHROME: '/opt/chrome/chrome' };
  assert.equal(findChrome({ env: named, platform: 'darwin', home: '/Users/a', ...machine([mac, '/opt/chrome/chrome']) }), '/opt/chrome/chrome', 'the one named wins');
  assert.throws(() => findChrome({ env: named, platform: 'darwin', home: '/Users/a', ...machine([mac]) }), { code: 'browser_not_found' }, 'a name that is no file is said, not replaced by another browser');

  assert.equal(findChrome({ env: {}, platform: 'darwin', home: '/Users/a', ...machine([mac]) }), mac);
  const edge = '/Users/a/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
  assert.equal(findChrome({ env: {}, platform: 'darwin', home: '/Users/a', ...machine([edge]) }), edge, 'another Chromium browser, in the person\'s own Applications');

  const path = { PATH: '/usr/local/bin:/usr/bin' };
  assert.equal(findChrome({ env: path, platform: 'linux', home: '/home/a', ...machine(['/usr/bin/chromium']) }), '/usr/bin/chromium');
  assert.equal(findChrome({ env: path, platform: 'linux', home: '/home/a', ...machine(['/usr/local/bin/chromium', '/usr/bin/google-chrome']) }), '/usr/bin/google-chrome', 'Chrome before Chromium, wherever each is');

  const windows = { PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' };
  const msedge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  assert.equal(findChrome({ env: windows, platform: 'win32', home: 'C:\\Users\\a', ...machine([msedge]) }), msedge);

  // Playwright keeps each Chromium it installed in a numbered folder: the
  // newest, and never the headless shell, which is another program.
  const cache = '/home/a/.cache/ms-playwright';
  const playwright = machine([`${cache}/chromium-900/chrome-linux/chrome`, `${cache}/chromium-1243/chrome-linux64/chrome`, `${cache}/chromium_headless_shell-1300/chrome-linux/headless_shell`], {
    [cache]: ['chromium-900', 'chromium-1243', 'chromium_headless_shell-1300', 'firefox-1500'],
    [`${cache}/chromium-900`]: ['chrome-linux'], [`${cache}/chromium-1243`]: ['chrome-linux64', 'INSTALLATION_COMPLETE'],
  });
  assert.equal(findChrome({ env: path, platform: 'linux', home: '/home/a', ...playwright }), `${cache}/chromium-1243/chrome-linux64/chrome`);
  const kept = '/pw', testing = `${kept}/chromium-1300/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
  assert.equal(findChrome({ env: { PLAYWRIGHT_BROWSERS_PATH: kept }, platform: 'darwin', home: '/Users/a', ...machine([testing], { [kept]: ['chromium-1300'], [`${kept}/chromium-1300`]: ['chrome-mac-arm64'] }) }), testing, 'where PLAYWRIGHT_BROWSERS_PATH says, in the layout of a Mac');

  assert.equal(findChrome({ env: path, platform: 'linux', home: '/home/a', ...machine([]) }), null);
});

const browser = (() => { try { return findChrome(); } catch { return null; } })();

test('a launched browser answers over its pipe, and closing it leaves nothing behind', { skip: !browser && 'no Chrome on this machine' }, async () => {
  const chrome = launch(browser);
  const heard = [];
  chrome.on(message => heard.push(message.method));
  try {
    assert.match((await chrome.send('Browser.getVersion')).product, /\d+\.\d+/);
    const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
    assert.equal((await chrome.send('Runtime.evaluate', { expression: '6 * 7' }, sessionId)).result.value, 42, 'a command reaches the page it names');
    await chrome.send('Page.enable', {}, sessionId);
    await chrome.send('Page.navigate', { url: 'about:blank#again' }, sessionId);
    await assert.rejects(chrome.send('No.suchMethod'), /No\.suchMethod/, 'a refusal names the command');
  } finally { await chrome.close(); }
  assert.ok(heard.length > 0, 'what the browser says without being asked is passed on');
  assert.notEqual(chrome.child.exitCode ?? chrome.child.signalCode, null, 'the browser has gone');
  await assert.rejects(chrome.send('Browser.getVersion'), 'a browser that has gone says so, and never leaves a caller waiting');
});
