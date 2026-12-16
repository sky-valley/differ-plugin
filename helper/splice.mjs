// Where Differ's SDK goes in a page, as the content Worker places it (gdiffer
// services/content-delivery/shared.ts): right after the opening <head> tag,
// and in a page with no head before its body, after its doctype (so the page
// keeps its rendering mode) or else first. The first <head> or <body> tag
// decides, looked for in the page's first 64 KiB.
const search = 64 * 1024;
const space = character => character === ' ' || (character >= '\t' && character <= '\r');
function tagAt(html, at, name) {
  if (html.slice(at, at + name.length + 1).toLowerCase() !== '<' + name) return false;
  const next = html[at + name.length + 1];
  return next === '>' || next === '/' || (next !== undefined && space(next));
}
function pageTop(html) {
  let at = html[0] === '﻿' ? 1 : 0;
  while (at < html.length && space(html[at])) at++;
  if (html.slice(at, at + 9).toLowerCase() !== '<!doctype') return 0;
  const end = html.indexOf('>', at);
  return end < 0 ? 0 : end + 1;
}
function offset(html) {
  for (let at = html.indexOf('<'); at >= 0 && at < search; at = html.indexOf('<', at + 1)) {
    if (tagAt(html, at, 'head')) {
      const end = html.indexOf('>', at);
      return end < 0 ? pageTop(html) : end + 1;
    }
    if (tagAt(html, at, 'body')) break;
  }
  return pageTop(html);
}
export function withSDK(bytes, tag) {
  const html = bytes.toString('utf8'), at = offset(html);
  return html.slice(0, at) + tag + html.slice(at);
}
