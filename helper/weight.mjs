// What a bit's files say about its weight and how readable they are: advice
// the content check gives beside its report, by the publish-content skill's
// reference on what a bit weighs. Nothing here refuses a bit. Each finding is
// a text scan, so a warning is a question to answer, not proof.
const KiB = 1024, MiB = 1024 * KiB;
const textFile = /\.(html|css|js|mjs|json|txt|svg|webmanifest)$/i;
const picture = /\.(png|jpe?g|webp|avif|gif)$/i;
const inlineData = /data:(?:image|font|audio|video|application\/(?:font|x-font|octet-stream))[a-z0-9.+/-]*;base64,[A-Za-z0-9+/=]+/gi;
// A page, style or script that loads from another site: a tag's src or href
// (never a plain link, <a href>), a CSS url() or @import, a JS import.
const outside = [
  /<(?:script|link|img|audio|video|source|iframe|embed|object)\b[^>]*?\s(?:src|href|data)\s*=\s*["']?(?:https?:)?\/\/[^\s"'>]+/gi,
  /url\(\s*["']?(?:https?:)?\/\/[^\s"')]+/gi,
  /@import\s+["'](?:https?:)?\/\/[^\s"']+/gi,
  /\bimport\s*(?:[^"'()]*?\bfrom\s*)?\(?\s*["']https?:\/\/[^\s"']+/gi,
];
const host = match => (/\/\/([^/\s"'>)]+)/.exec(match) || [])[1];

// Every file a page loads, as far as its text names them: the page, then what
// each text file it reaches names in turn, by file name.
function reached(entry, files) {
  const seen = new Map();
  const queue = files.filter(f => f.path === entry);
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file.path)) continue;
    seen.set(file.path, file);
    if (file.text === undefined) continue;
    for (const other of files) if (!seen.has(other.path) && other.path !== 'index.html' && file.text.includes(other.path.split('/').pop())) queue.push(other);
  }
  return [...seen.values()];
}

// files are {path, bytes, text}: text is the file's own, for a text file.
export function weightWarnings(input) {
  const files = input.map(f => ({ ...f, text: textFile.test(f.path) ? f.text : undefined }));
  const warnings = [];
  const warn = (code, action, more = {}) => warnings.push({ code, ...more, action });
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  if (total > 2 * MiB) warn('heavy_bit', total > 5 * MiB
    ? 'Over 5 MiB: few bits are. Say what the weight buys the person using it, tell the human the number, and cut what it does not.'
    : 'Most bits are under 2 MiB. See the largest files and cut or shrink what the piece does not need.', { bytes: total });
  const preview = reached('preview.html', files);
  const previewBytes = preview.reduce((sum, f) => sum + f.bytes, 0);
  if (previewBytes > 512 * KiB) warn('heavy_preview', 'preview.html seems to load this much, by the file names it and its scripts and styles mention. It loads while people scroll: keep to what its first picture needs.',
    { bytes: previewBytes, files: preview.sort((a, b) => b.bytes - a.bytes).slice(0, 5).map(f => f.path) });
  for (const file of files) {
    const { path, bytes, text } = file;
    const at = { path, bytes };
    if (/\.(png|jpe?g)$/i.test(path) && bytes > 512 * KiB) warn('large_image', 'Compare a compressed candidate visually; retain the original.', at);
    else if (picture.test(path) && bytes > 512 * KiB) warn('large_image', 'Size it to where it is shown: a full screen is at most 780×1386 px.', at);
    else if (/\.wav$/i.test(path)) warn('wav_audio', 'Encode it as MP3 or OGG, mono unless stereo is the point.', at);
    else if (/\.(ttf|otf)$/i.test(path) && bytes > 100 * KiB) warn('unsubset_font', 'Convert it to WOFF2 with only the weights and characters the bit shows.', at);
    else if (bytes > MiB) warn('large_file', /\.(mp3|ogg|mp4|webm)$/i.test(path)
      ? 'Shorten it, loop a few seconds, or lower its bitrate or size.'
      : 'Say what it is for. Load it in the open bit after the first screen, never in the preview.', at);
    if (text === undefined) continue;
    const inline = (text.match(inlineData) || []).reduce((sum, m) => sum + m.length, 0);
    if (inline > 16 * KiB) warn('inline_base64', 'Keep pictures, fonts and sound as files: inlined they are a third larger and the page cannot draw until all of it arrives.', { path, bytes: inline });
    if (/\.(html|css|js|mjs)$/i.test(path)) {
      const sites = [...new Set(outside.flatMap(pattern => text.match(pattern) || []).map(host).filter(Boolean))].sort();
      if (sites.length) warn('outside_request', 'Put the file in the bit and reference it by a relative path: a published version never changes, and another site can.', { path, hosts: sites.slice(0, 5) });
    }
    if (/\.(js|mjs|css)$/i.test(path) && !/(^|\/)(vendor|lib|libs|third_party)\//.test(path) && bytes > 20 * KiB && bytes / text.split('\n').length > 500)
      warn('minified_source', 'Ship your own code as written, unminified and unbundled, so Differ and Diff\'s editor can read and change it. Put a library under vendor/.', at);
  }
  return warnings;
}
