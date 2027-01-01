# Making a creator's place

A place is a creator's own page on Differ, shown full screen behind their
profile, on a phone and on a computer. It isn't a bit: it isn't in the feed,
has no caption and no versions, and each creator has one. Make one page with a
layout for each: treat 390×693 CSS px as the phone's reference screen and
1280×800 as the computer's ([below](#on-a-computer)). Make a place that feels
like the creator, set in a real world, with its own look carried through every
detail. Their bits can live in it.

Only a connected creator with a handle has a place; there are no guest places.
Keep this reference aligned with Differ's own place prompt on its Create page.

## On a computer

- Visitors on a computer see the place across their whole window, beside
  Differ's side menu: from about 940 px wide to as wide as a screen gets, and
  at any height. Use the phone's layout under 900 px wide and the computer's
  from there: `@media (min-width: 900px)`, and
  `matchMedia("(min-width: 900px)")` in code. It is the same `index.html`, and
  both follow a window that is resized, with no reload.
- Design it for the width: never the phone's screen stretched, or a phone's
  column in the middle with empty sides. Carry the same world out to both
  edges, show more of it, and set side by side what the phone stacks. Keep
  lines of text short enough to read, and nothing scrolls sideways.
- There is a mouse and no finger: whatever a tap, swipe or tilt does on a
  phone, a mouse can do too, and what can be clicked shows it under the
  pointer.
- Say where the name and Follow go there with `wide` in `differ.json` (below).
  It is also what tells Differ the place is made for a computer: without it a
  computer shows the place small, at a phone's shape.
- Look at it at 390×693, 944×700, 1280×800 and 1920×1000.
- Changing a place that has no `wide`, ask the creator whether they want it
  for a computer too; don't add it to a place that has no layout for one.

## What Differ draws over it

- A back button and a ⋯ menu in the top corners, over the top
  `var(--differ-top)` of the page, and a handle over the bottom
  `var(--differ-bottom)` that opens all the creator's bits. Keep text and
  buttons out of both, for example
  `.scene { position: fixed; inset: var(--differ-top, 98px) 0 var(--differ-bottom, 74px); }`.
- The creator's name and a Follow button. Never draw a name or Follow of the
  place's own: style and place Differ's in `differ.json` (below).

## The creator's data

Differ adds its place SDK to every page of a place as the global `differ`;
never reference `/__differ/sdk.js`. Read the creator's data only through it:

- `const { handle, pinnedBitId } = await differ.profile();`
- `const { items, next } = await differ.bits({ limit: 24 });` then
  `differ.bits({ limit: 24, after: next })`. Items are
  `{ id, caption, cover, coverFull, url, preview }`: `caption` is the current
  version's caption; `cover` is a picture URL or null, 390 pixels wide, the
  size for a tile in a grid or a row, so give it `loading="lazy"`; `coverFull`
  is the same picture whole, 780 wide, only for one shown wider than half a
  phone's screen; `url` is the bit's page and `preview` its 390×520 feed
  preview, or null when it has none.
- `differ.followers()` and `differ.following()` page the same way; their items
  are handles.
- To feature particular bits, ask the creator which ones: each bit's link ends
  in its id. `const { items } = await differ.bits({ ids: ["<id>", "<id>"] })`
  gives those that are still their live bits, in that order, 1 to 24 ids at a
  time. The handle at the bottom still has every one.
- `const bits = differ.list("bits"); await bits.more();` then `bits.items`
  holds all loaded so far, and `bits.done` is true once there are no more.
  Lists can be thousands long: load a page at a time, never all at once. Past
  a few hundred items on screen, render only what is visible.
- `differ.on("counts", ({ followers, following, bits }) => …)` gives the
  creator's counts at once, and again the instant someone follows. Use it for
  every count the place shows.
- To show a bit live, use `differ.card(bit)` with one of those items. It
  gives an element in the preview's shape (390×520) at whatever width the
  place gives it: the bit's cover at once, and its live preview over the cover
  once the preview has drawn, so a card is never empty. Differ runs at most
  three previews at a time, the ones nearest the middle of the screen, and a
  tap on a card opens the bit. Put the card in a box of the place's own and
  style that box, not the card's insides. Don't build frames of bits by hand,
  and never frame `url`: in a place a bit is shown, not used, and its whole
  page is far heavier than its preview.
- `differ.showBit(id)` asks Differ to open one of the creator's bits. Show
  their bits however suits the place, or not at all.
- `differ.showList("followers")`, `differ.showList("following")` and
  `differ.showList("bits")` ask Differ to open that list, as the profile does.
  Make every count the place shows a button that calls it.
- `differ.on("hide", …)` and `differ.on("show", …)`: Differ holds a place's
  clock as it holds a bit's ([clock](references/clock.md)): while nobody sees the
  place, its frames, timers, CSS and Web animations, sound, video and
  `performance.now()` stand still, and go on from the same moment when it is
  seen again. So write no pause or resume code, and never stop something on
  hide that show does not start again. Move things by the time a frame is
  given or by `performance.now()`, never by a fixed step a frame or by
  `Date`. Differ cannot hold an animated GIF, WebP or PNG, a worker,
  `speechSynthesis` or a frame of another site: stop those on hide and start
  them on show. Sound may start as soon as the place opens.
- `differ.on("layout", ({ handle, follow }) => …)` says where Differ drew the
  name and Follow, as `{ x, y, width, height }` in CSS px, so the place can
  build around them.

Outside Differ these calls still read, so the place can be tried on its own.

## Opening fast

- Ask for everything the place needs at once, never one after another: start
  `differ.profile()` and the first page of bits together
  (`Promise.all`), and draw each as it arrives.
- Differ sends a place's page the modules its scripts import, so they download
  together instead of one after another. It finds only imports written
  plainly, `import … from "./scene.js"`: never build a module's path in code.

## The rules

- Bundle every file. The place loads only its own files, the creator's data
  through the SDK, Differ's cover pictures and their bits in frames: no CDNs,
  web fonts, APIs or trackers. Use relative URLs.
- Import modules only by relative path, never by package name: import from
  `./three.module.js`, not `three`. Edit any library copied in the same way.
  Differ's upload check doesn't read import maps.
- Never ask for sign-in, and use no forms, no links out and no pop-ups.
- `index.html` at the root; at most 8 MiB in all. A place meets a bit's file
  rules: nothing under `-/`, `v/`, `uploads/`, `__differ/` or `__dfr/`.

## differ.json, beside index.html

It places and styles the name and Follow on the phone's 390×693 screen, and
with `wide` places them on the computer's 1280×800. Differ checks it when the
place is uploaded and refuses anything it can't draw well, with a `code` and a
`message` that says what to fix.

```json
{
  "v": 1,
  "handle": { "at": { "x": 24, "y": 104 }, "font": "bebas-neue", "size": 40, "case": "upper", "rotate": -3,
    "color": "#ff5fa2", "glow": "#ff5fa2", "plate": { "background": "#06090d", "radius": 6, "padding": 10 } },
  "follow": { "at": { "x": 28, "y": 180 }, "font": "nunito", "size": 16, "weight": 800, "letterSpacing": 0.14, "case": "upper",
    "height": 44, "paddingX": 18, "radius": 8, "background": "#06090d", "color": "#ffb341", "glow": "#ffb341",
    "border": { "color": "#ffb341", "width": 2 }, "following": { "background": "#ffb341", "color": "#1a1a1a" } },
  "wide": { "handle": { "at": { "x": 48, "y": 120 } }, "follow": { "at": { "x": 52, "y": 216 } } }
}
```

- `at` is the top-left corner. Keep both fully between 98 and 619 px from the
  top, and don't let them overlap. y 98 is right under Differ's back and ⋯
  keys on every phone: Differ moves the name and Follow with them, and says
  where in `layout`.
- `wide` takes only `at` for each, the top-left corner on the 1280×800 screen:
  keep both fully on it and between 98 and 726 px from the top, and don't let
  them overlap. They look as they do on the phone, and in a bigger or smaller
  window Differ keeps them at the same share of the way across and down, and
  says where in `layout`.
- `font`: a kit font by name (bebas-neue, fraunces, nunito, pixelify-sans,
  zen-maru-gothic), or the path of a `.woff2` in the place of at most 300 KB.
  Leave it out for Differ's own.
- `size` 16 to 72; `weight` 100 to 900; `letterSpacing` -0.05 to 0.5 em;
  `case` none, upper or lower; `rotate` -12 to 12 degrees.
- The name is the creator's real @handle on one line, 3 to 30 letters, and
  its `size` is the largest Differ draws it. A name too long for that size is
  drawn smaller, down to 16 px, so it stays on the screen and clear of
  Follow, and the upload's answer says so in `warnings` (`name_fitted`):
  nothing to fix. So set `size` for the look, never smaller for a long
  handle. A place is refused for a name (`frame_name_too_long`) only when it
  has no room at 16 px either; then give the name more room, as the message
  says: further to the left, less padding or letter spacing, or Follow under
  it and not beside it.
- Colours as `#rrggbb`. The name needs a `plate` (background, radius,
  padding) or an `outline` (color, width 1 to 4) whose colour contrasts with
  its text at least 4.5:1, since the place behind it can be any colour.
  Follow's text contrasts with its background at least 4.5:1, and so do its
  `following` colours, after the tap.
- Follow is 44 to 96 px tall. Differ writes the words: @handle, Follow and
  Following.
- Optional `corners` colours Differ's back and ⋯ keys to suit the place:
  `{ "background": "#fffdf6", "color": "#1b1a17", "border": { "color": "#1b1a17", "width": 2 } }`.
  The icon `color` contrasts with `background` at least 4.5:1; `border` is
  optional, width 0 to 6. Without it the keys are Differ's dark glass.

## Uploading and publishing it

Making a place does not imply publishing it. When the human asks to put it on
Differ, upload it as the connected creator:

- with the helper, `publish_place` / `differ.cjs place APP`, which reads the
  place's files from its directory;
- with the connector, `upload_place_as_me`, with every file base64 encoded in
  the call, under 4 MiB in all.

The upload is the place's draft and replaces any draft before it; what
visitors see doesn't change. Say so plainly, “Saved as a draft, not published
yet. Look at it in your profile's frame and publish it: [url]”, using the
answer's `reviewUrl`. When they then ask you to publish it, publish that draft
with `publish_place_as_me` (connector) or `publish_place_draft` /
`differ.cjs place-publish` (helper). Publish at upload (`"publish": true`, or
`--publish` with the helper) only when the human explicitly asked to publish
the place now without looking at it first. Publishing replaces their live
place at once and keeps no history.

A refusal names what to fix: fix it and upload again. `warnings` in an
answer say what Differ did with the upload that is not an error. A place
needs a handle, so a creator without one chooses it in the app first.
