import test from 'node:test';
import assert from 'node:assert/strict';
import { withSDK } from '../helper/splice.mjs';

// The same pages as the content Worker's own table (gdiffer
// services/content-delivery/sdk.test.mjs), so a page meets Differ's SDK at the
// same place here as when Differ serves it.
test('the SDK goes where the content Worker puts it', () => {
  const tag = '<script>sdk()</script>';
  for (const [name, page, want] of [
    ['a plain head', '<!doctype html><html><head><title>A</title></head><body></body></html>', `<!doctype html><html><head>${tag}<title>A</title></head><body></body></html>`],
    ['upper case with attributes', '<!DOCTYPE html><HTML><HEAD data-x="1"><title>A</title>', `<!DOCTYPE html><HTML><HEAD data-x="1">${tag}<title>A</title>`],
    ['a head tag with a space', '<!doctype html><head >rest', `<!doctype html><head >${tag}rest`],
    ['a head with no doctype', '<p><head>x', `<p><head>${tag}x`],
    ['a header is not a head', '<!doctype html><header>x</header><body>y', `<!doctype html>${tag}<header>x</header><body>y`],
    ['no head: after the doctype, so the page keeps its rendering mode', '﻿ \n<!DOCTYPE html>\n<title>x</title>', `﻿ \n<!DOCTYPE html>${tag}\n<title>x</title>`],
    ['no head and no doctype: first', '<p>Live</p>', `${tag}<p>Live</p>`],
    ['a head after the body is not one', '<body><head>', `${tag}<body><head>`],
    ['an unfinished head tag', '<!doctype html><head', `<!doctype html>${tag}<head`],
    ['an empty page', '', tag],
    ['a head past the first 64 KiB is not waited for', 'a'.repeat(70 * 1024) + '<head>late', tag + 'a'.repeat(70 * 1024) + '<head>late'],
  ]) assert.equal(withSDK(Buffer.from(page), tag), want, name);
});
