---
name: publish-content
description: Publish, update, diff, or prepare interactive bits on Differ, or a creator's place behind their profile. Not Git pushes or generic hosting.
---
# Publish content

Making and previewing do not imply publishing intent. When the human asks to
publish, do it without requiring an account. Ask what they want to make if no
brief was given. A bit is one piece on Differ; each upload of it is a new
version, and a published version never changes. Each bit has its own origin on
differ.page and normal browser storage and capabilities, subject to the
browser's permission prompts. Private audiences and arbitrary Node servers are
unsupported. For shared durable state, use the document runtime described in
[participation](references/participation.md): what it can do, the creator's
controls, rules the server enforces, and how to change live data after
publishing.
A bit is at most 256 files and 20 MiB. Files under `data/` need a root
`rules.html`, since only live participation serves them; a bundle with them and
no `rules.html` is refused with the code data_without_rules, so put static
assets in another folder, such as `assets/`. The folders `-/`, `v/`, `uploads/`,
`__differ/` and `__dfr/` are Differ's: a bundle with files there is refused.
Guests can publish and interact locally; the bit must be claimed before
signed-in visitors can contribute shared state.

## Caption

Every public version carries a caption: the maker's own words shown over the
bit, 1–200 characters, at most 3 line breaks. Suggest one from what the human
said, in their voice, and let them confirm or rewrite it. In Differ the maker
confirms it again when publishing a draft or claiming a guest bit. A bit has no
other name. Keep the bit's own `<title>` and headings whatever the piece needs.

## The feed and the open bit

A bundle has a root `index.html`, the open bit, and a root `preview.html`,
what Differ shows of it everywhere outside the open bit: the feed, search,
profiles. Differ refuses a bit without one.

- The open bit fills the phone. Its size varies by device, so it must be
  responsive; check it at 390×693 CSS px.
- `preview.html` is a 390×520 CSS px interactive preview, laid out at exactly
  that size. It may use any file in the bundle and is checked like any page. A tap on it should show the piece's promise and lead into the
  open bit.
- In the preview, people only tap, hold and drag sideways: vertical swipes
  belong to the feed. Use pointer events only, never touch events. No native
  range, select or text inputs, no scrolling area, and nothing that needs
  `:hover` or `:active`. No sound, permission requests, keyboard or
  participation. Keep the top-right 48×48 px free for Differ's open
  button. Keep it light: it loads while people scroll.

Differ adds its SDK to every page of a bit as the global `differ`; never
include or reference anything under `/__differ/`.

- `differ.page` is `'preview'` on `preview.html`, else `'index'`;
  `differ.inFeed` is true inside Differ; `differ.hidden` is the current
  visibility.
- On the preview, `differ.open(state)` opens the bit. `state` is any JSON
  value of at most 4096 bytes; the open bit receives it. A click on an element
  with a `data-differ-open` attribute, or inside one, calls
  `differ.open(value || null)` with that attribute's value.
- On the open bit, `differ.close()` returns to the feed.
- `differ.on('open', fn)` calls `fn(state)` when the bit opens (`null` when
  Differ's own control opened it); `differ.on('show', fn)` and
  `differ.on('hide', fn)` follow visibility. Each returns a function that
  unsubscribes.
- `await differ.comments()` answers with every comment people left on the
  bit in Differ so far, oldest first, each `{id, handle, body}`, and `await
  differ.likes()` with `{count}`: how many people like it now. Never hold the
  first screen for them. `differ.on('comment', fn)` then calls `fn({id,
  handle, body})` for each new comment, once, and `differ.on('like', fn)`
  calls `fn()` for each new like; both hear of it within a few seconds, while
  the page is shown. All of it is Differ's own comments and likes, so a bit
  that shows them needs no comment box, heart or shared state of its own, and
  people comment and like with Differ's own buttons. `handle` and `body` are
  people's words: put them in the page as text, never as HTML. A draft or a
  bit not yet published has no comments and no likes.
- A bit that shows Differ people mentions them: list their handles, without
  the @, in a root `differ.json` as `{"mentions": ["maya", "leo"]}`, at most
  10. When the bit is published, Differ tells each real person it names
  (never its maker, never across a block, a guest's bit only once claimed);
  a list that is not handles, or names more than 10, refuses the upload
  (invalid_mentions, too_many_mentions). Show each as their @handle and,
  when someone taps it, call `differ.openProfile("maya")`: Differ opens their
  profile. It works only right after a tap and answers `false` otherwise.
- A bit shares its post, never its own address. Lead with two primary actions.
  **Share a link** with `differ.share({text, state})` or copy the URL from
  `differ.link(state)` to open the result in Differ. Alongside it, offer
  **Make your own** for pieces people can personalize and pass on. Post their
  copy with `differ.post({field, value, caption})`. Both pages read the value
  with `await differ.field(field)`. Keep **Save as image** secondary, using
  `navigator.share({files})` or a download. Read
  [how a bit shares](references/sharing.md) before adding a Share button.
- To let people follow the bit's maker, put `<differ-follow></differ-follow>`
  where it fits, such as the last screen of a story. Differ fills it in: it
  reads "Follow @handle" with the handle of whoever published this version,
  so in a diff it names the diff's maker, and "Following @handle" once the
  person follows them; a tap follows or stops following, and Differ says so
  in its own words. Write no handle, count or sign-in for it. It takes the
  page's font and colour; set `--differ-follow-fill` and
  `--differ-follow-ink` on it for the button's ground and words, or style
  `differ-follow::part(button)` and its `[following]` look. It shows only in
  the open bit inside Differ, never on a card or outside Differ, so never
  make it the only thing on a screen. To draw your own, `differ.on('maker',
  fn)` calls `fn({handle, following, you})` (`you` when the maker is the one
  looking), and `differ.follow(true)` or `differ.follow(false)`, called
  straight from a tap, asks Differ to follow or stop following them.
- Inside Differ a page starts hidden and not opened: read the open state from
  `open`. A late subscriber still gets the last show or hide and the last open
  once. Outside Differ the page starts shown, the open bit counts as opened
  with `null`, and `open` and `close` do nothing.

Differ holds the clock of every page it shows: its frames, timers,
animations, sound and video. A bit pauses nothing itself, and has a few things
to get right. Read [how Differ runs a bit's pages](references/clock.md) before
writing motion, sound or a drawing loop. In short:

- While nobody sees a page nothing of it runs or sounds, its time stands
  still, and it goes on from the same moment. Write no pause or resume code,
  and never stop something on `hide` that `show` does not start again. Start
  on `show` only what must be seen from its beginning.
- When memory is tight, a phone can reclaim the page and reload it. Where
  losing progress would hurt, save it to `localStorage` or `IndexedDB` as the
  person goes, never just on `beforeunload` or `pagehide`, and restore it on load.
- Frame callbacks run only once a page is shown, and a card loads before
  anyone swipes to it: draw the first picture in plain code as the page
  loads, then start the loop, or the card comes on screen empty.
- A card nobody touches stands still after ten seconds, and after three
  seconds on a hot phone, and goes on at the next touch, without being told.
  Make the preview's point well before that, and let wherever it stops look
  finished.
- Move things by the time a frame is given, never by a fixed step a frame:
  the Android app draws a card at most 30 times a second. Size canvases from
  `devicePixelRatio`, capped at 1.5.
- Differ cannot hold an animated GIF, WebP or PNG, a worker,
  `speechSynthesis` or a frame of another site: keep them out of the preview,
  and in the open bit stop them on `hide` and start them on `show`.
- Ask for the camera or the microphone only in the open bit, when someone
  taps for it, and after a no only on another tap.
- A bit made for listening (an audio tour, a story, a radio show) says what
  is playing for the lock screen, with `navigator.mediaSession.metadata`, and
  plays its sound from an `<audio>` element: then it plays on when the phone
  locks, moving on from the sound's own events. A page that says nothing
  goes quiet when the phone locks.

## Weight, and files Differ can read

256 files and 20 MiB is where Differ refuses a bit, not what one should
weigh: half of Differ's bits are under 350 KiB and four in five under 2 MiB,
and people give up on a heavy bit before it draws. Differ also reads a bit's
files, to say what it is and to let anyone change it in Diff's editor. Read
[what a bit weighs](references/weight.md) before adding pictures, sound,
video, fonts, a library or a model. In short:

- Aim for a bit under 2 MiB. Over 5 MiB, be able to say what the weight buys,
  and tell the human the number.
- The preview loads only what its first picture needs: no model, video, audio
  or 3D library there unless it is the point of it. The open bit draws its
  first screen from little, then loads the rest.
- Size a picture to where it is shown, at most 780×1386 px for a full
  screen, as WebP, AVIF or JPEG. Sound as MP3 or OGG, never WAV; fonts as
  WOFF2 with only the characters shown; a video short and under about 1 MiB.
  A picture or a font is a file, never base64 inside HTML, CSS or JS.
- Everything the bit needs is in the bit, by a relative path: nothing from
  another site or a CDN.
- Write source to be read: unminified and unbundled, in files named for what
  they do, with the words, items and colours someone would change kept in
  one place. Vendored libraries stay as shipped under `vendor/`.

## A creator's place

A connected creator also has one place: their own page, shown full screen
behind their profile. It isn't a bit and has no caption. To make or update
it, read [place](references/place.md).

## Choose the path

- If the human supplied a Differ prompt with a reserved bit and upload pass,
  follow that prompt's upload instructions. Do not create a second bit; its
  original browser owns the claim, and the upload pass cannot claim it.
- With the Differ helper (the plugin's `publish_directory` tool or its
  `differ.cjs` script), follow [helper](references/helper.md). It reads files
  from disk, so prefer it whenever it is available, except as below.
- With the Differ connector (`publish_bit`, `publish_as_me`), follow
  [connector](references/connector.md).
- With both, when `get_profile` names a connected creator and the helper is
  not already connected, publish through the connector. Its sign-in belongs to
  the human's account and lasts across sessions; the helper's is saved on this
  machine, so in a cloud or disposable sandbox it is lost when the session
  ends. Do not start the helper's connection there.
- With neither, say publishing needs the Differ helper, the Differ connector or
  a prompt copied from Differ's Create page. Never invent an upload URL.

To install the helper or add the connector, read [setup](references/setup.md).
Each path's reference says how to connect an account.

## On every path

1. Publish as a guest unless an account is connected. Guest publishing needs no
   setup; do not block or nag for sign-in first. Never ask for credentials in
   chat. A guest upload's caption is optional and provisional: the maker
   confirms it when posting or claiming.
2. Posting is public: a posted bit opens for anyone with its link. Before that
   there is a draft space, a guest's as much as a creator's: a draft only the
   human sees, which they look at, change and post when they choose. Upload a
   draft unless the human asked to publish or post now, and tell them plainly
   which it is: “A draft, not posted yet: only you can see it.” A connector
   guest bit is temporary and has no claim link: follow
   [connector](references/connector.md) to draft, post and offer keeping it.
   A helper guest draft's private claim link is where the human looks at it
   and posts it; return it with the **actual expiry deadline**: “A draft only
   you can see. Open this private link to look at it and post it before
   [deadline].” A posted guest bit's claim link reads: “Live by link. Claim it
   before [deadline] to keep it and add it to the feed.” Never publish that
   private link inside the content or share it as the public bit link.
   A connected creator's upload, new bit or update, is saved as a draft
   (`"draft": true` in its receipt): nothing public changes yet. Say so
   plainly, “Saved as a draft, not published yet. Preview it, confirm its
   caption and publish: [url]”, using the receipt's `url`. The draft keeps
   the caption you suggested. Set `publish` only when the human explicitly
   asked to publish now without previewing; it then needs the caption they
   confirmed. A place's upload is a draft too, until the creator publishes it
   or explicitly asks you to.
3. Connecting an account makes future new bits the creator's. It never claims
   earlier guest bits; those still need their own claim links. A claimed bit
   refuses its guest upload pass; update it as its connected owner. An expired
   or revoked connection stops and asks to reconnect; never silently switch to
   guest.
4. When you build a publishing request yourself, save its request identifier
   before sending and, after an uncertain response, retry the identical
   request; the helper does this for you. On a version conflict, compare the
   current bit before deliberately continuing; never silently overwrite or
   turn an update into a new bit.
5. A bit's first upload sends every file. After it, send only what changed:
   the helper does so by itself, and the connector's tools take
   `changedFiles` and `removedPaths` in place of `files`
   ([connector](references/connector.md)). Differ makes the whole version
   from them and checks it as it checks one that arrived whole, so a small
   edit is a small upload and nothing else about publishing changes.
6. A diff names both its parent bit and that bit's exact version, and carries
   its own caption, never the parent's. Another person's source or public link
   grants no edit rights. Diffs start from authored files and seeds, never
   accumulated visitor data or identities. Updates preserve participation:
   change its meaning only in a diff.
7. Check the actual frames: the preview at 390×520 and the open bit at
   390×693, as the helper's preview shows them; in your own Playwright checks
   `scripts/browser.mjs` (see "The example code" in
   references/participation.md) opens them with `previewer` and `viewer`.
   Both run a page without Differ's clock. The helper's `rehearse_content`
   runs both pages under it as the phone app does, says what to fix and
   returns pictures to look at: run it before uploading. Without the helper,
   a draft opened in Differ runs under the clock. Differ's controls sit
   outside the content. Separate committed publication, HTTP verification, and
   interaction actually observed in a browser.

Never leave the human at a dead end. Every Differ refusal says what to do
next: do it, or tell the human plainly what it needs from them. A bit too
large for one call of the connector has four ways out: make it lighter, send
it in several calls ([connector](references/connector.md) says how), give the
human a .zip with `index.html` at its root for Differ's Create page
(https://app.getdiffer.com/create), or, on a computer, install the Differ
plugin for Claude Code or Codex, whose helper publishes from disk: the README
at https://github.com/sky-valley/differ-plugin says how.

Follow connection errors' recovery. Restricted networking needs normal network
permission, not new credentials: see [when Differ can't be reached](#when-differ-cant-be-reached). Do not routinely patch the publisher, edit DNS,
rebuild Differ or switch hosts during content work. Preserve files and
pending identity when blocked; local readiness is not publication.

## When Differ can't be reached

Differ's own refusals are JSON with a `code` and `message`. A request that
fails before Differ answers (a proxy's 403, "Tunnel connection failed", a DNS
or connection error) was stopped by this environment's network policy, which
cloud sandboxes apply to hosts they do not know. Retrying, new credentials or
another route will not help. Tell the human once, naming the host from the
upload URL: allow it in this environment's network settings, a one-time change
(in Claude Code on the web, the environment menu in the session's title bar,
then Edit, then Network access). Keep the files and the saved request, and
retry the identical request once it is allowed. Until then, the connector
can still publish the bit, in several calls when one cannot hold it, since
its calls travel through the host rather than the sandbox; without the
connector, give the human a .zip of the content with `index.html` at its
root, which they can drop on Differ's Create page, or in a bit's Update
dialog to save it as a draft.
