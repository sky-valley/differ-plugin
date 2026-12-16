# What a bit weighs, and how Differ reads it

Differ refuses a bit over 256 files or 20 MiB. That is a ceiling, not a
target: half of the bits on Differ are under 350 KiB, four in five under
2 MiB and nineteen in twenty under 5 MiB. On phones, people who gave up
before a bit over 2 MiB drew had waited twice as long as on a lighter one,
and more of them gave up.

Differ also reads a bit's files: to say what it is, to draw its cover and
icon, and to let anyone change it by prompting in Diff's editor. Files that
are easy to read make all of that work.

## Weight

- Aim for a bit under 2 MiB. Over 5 MiB, be able to say what the weight buys
  the person using it, and tell the human the number.
- `preview.html` loads while people scroll the feed. Before its first
  picture, load only what that picture needs: its HTML, its styles and the
  one or two images it shows, a few hundred KiB at most. No model, video,
  audio, 3D library or full-size artwork in the preview unless it is the
  point of it.
- The open bit draws its first screen from little too, then loads the rest:
  later levels, sounds, models and big pictures after the first screen is
  up, or when someone gets to them.

## Pictures

- Size a picture to where it is shown. The open bit is about 390×693 CSS
  px and the preview 390×520; twice that is all a phone shows, so a
  full-screen picture is at most 780×1386 px and most are far smaller.
- Photographs and painted art as WebP or AVIF, or JPEG; flat art as SVG; PNG
  only for small pictures that need its exact pixels. A picture over 300 KiB
  is nearly always too many pixels: the heaviest bits' pictures average
  about 100 KiB.
- Do not put a picture or a font into HTML, CSS or JS as base64. It is a
  third larger, the page cannot draw until all of it has arrived, and Diff's
  editor has to carry it through every edit. Keep it a file.

## Sound, video and fonts

- Sound as MP3 or OGG, never WAV. Mono unless stereo is the point, about 96
  kbps. A loop is a few seconds that repeat: a 2.7 MiB ambience track is a
  whole bit's weight in one file.
- Video as MP4 (H.264) or WebM, no wider than 780 px, a few seconds, under
  about 1 MiB a clip. A clip that only decorates is a CSS animation or a
  canvas instead.
- Fonts as WOFF2, with only the weights and characters the bit shows. An
  unsubset TTF is over 1 MiB; the same face cut down to the bit's text is a
  few tens of KiB.

## Code and models

- Vendor only what the bit uses. Import the parts of three.js it needs, not
  every add-on.
- A machine-learning model, a physics engine or another `.wasm` of several
  MiB is the heaviest thing a bit can carry: the largest files on Differ are
  all these. Use one only when the piece is about it, load it in the open
  bit after the first screen, and never in the preview.
- Data the bit ships (a word list, places, questions) holds what the bit
  shows and no more. Four MiB of place names for a bit that shows twenty is
  weight nobody sees.

## Memory

A phone decodes every picture to four bytes a pixel whatever its file
weighs: a 2048×2048 texture is 16 MiB of memory, and several of them close
the page. Keep textures at 1024 px or under on their long side unless
someone looks at them up close, one shadow map of 1024 px, and let go of
what a scene no longer shows (in three.js, `dispose()` its geometries,
materials and textures). Keep what a bit saves in the browser small and
bounded: a few KiB of state, never a log that grows with every visit.

## Files Differ can read

- Write source as it is meant to be read: unminified, one concern a file,
  named for what it does (`game.js`, `scene.js`, `styles.css`). Do not
  bundle or minify your own code; the files of a bit are small enough to be
  served as they are. A vendored library stays as it shipped, under
  `vendor/`.
- Keep a plain layout: `index.html` and `preview.html` at the root, pictures
  and sound under `assets/`, libraries under `vendor/`, and `data/` only for
  live participation.
- Everything the bit needs is in the bit, referenced by a relative path. No
  script, style, font, picture or data from another site or a CDN: it can
  change or vanish under a published version that never changes, it is not
  there when Differ reads the bit, and a diff of the bit cannot carry it.
- Keep what someone would want to change apart from how it works: the
  words, the questions, the list of items, the colours, in one small file
  or one object at the top of a file. That is what "use my own data" and
  most diffs change, and one clear place for it makes a diff a small edit.
- Leave out what the bit does not use: source masters, unused pictures,
  experiments, build output, `node_modules`, source maps.

## Before you upload

Add up what you are sending. Where the Differ helper is available, its
content check lists the largest files. Every upload's answer also carries
`warnings` by the same rules, each with what to do: fix them and upload
again before the human posts it, or tell them why not. Name the bit's weight
when you hand over, and what the heaviest file is for.
