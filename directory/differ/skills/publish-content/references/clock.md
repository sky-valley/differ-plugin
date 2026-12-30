# How Differ runs a bit's pages

Differ shows a bit inside its apps: `preview.html` as a card in the feed, in
search and on profiles, `index.html` when someone opens it. There its SDK is
first in every page and holds the page's clock: its frames, timers, idle
callbacks, CSS, SVG and Web animations, Web Audio, and every `<audio>` and
`<video>`, in the page and in each shadow tree. A bit needs no code for any of
it. This is what it means for the code you write. Opened by its own link in a
browser, a page starts shown and nothing is held.

## While nobody sees a page

- Nothing of it runs or sounds, and its time stands still:
  `performance.now()`, the time each frame and event is given, and
  `document.timeline`. Seen again, it goes on from the same moment: nothing
  jumps and nothing has to catch up. Write no pause or resume code, and never
  stop something on `hide` that `show` does not start again.
- `Date` stays the real time of day. Show the hour with it; never time motion
  with it, or the motion jumps ahead after every rest.
- `differ.on('show', fn)` and `differ.on('hide', fn)` still say when. Use them
  for what belongs to that moment, such as an intro that must be seen from
  its beginning.

## Before a page is first shown

A card loads before anyone swipes to it. Until it is shown:

- Its frame callbacks do not run (`requestAnimationFrame`, three.js's
  `setAnimationLoop`). A page that draws only in its loop comes on screen
  empty, and people look at its cover picture until its first frame. Draw
  the first picture in plain code as the page loads (in three.js, one
  `renderer.render(scene, camera)` when the scene is ready), then start the
  loop.
- Its timers and its CSS and Web animations do run, until about two seconds
  after the page has loaded, so a first screen built by a timer or brought in
  by an animation is up when the card arrives. Then the page stands still
  until it is shown.
- Nothing of it is heard.

## While a page is shown

- A card nobody touches for ten seconds stands still where it is, and goes on
  at the next touch or the next time it is shown. The bit is not told: no
  `hide`, and for it no time passes. Make the preview's point well inside ten
  seconds and let wherever it stops look finished. The phone app rests it
  after three seconds on a hot phone, and shows a tile's picture with no
  preview running behind it: the first seconds are what most people see. A
  preview that runs by itself (a clock face, a ticker) rests like any other.
  The open bit has no such rest.
- In the Android app a card draws at most 30 frames a second: frames are
  passed over, time is not slowed. Move things by the time a frame is given,
  or by `performance.now()`, never by a fixed step a frame, or they run at
  half speed there.
- `devicePixelRatio` reads at most 1.5 in a card in the Android app and 2 in
  the open bit there, whatever the screen has. Size every canvas from it and
  cap it yourself at 1.5: more pixels are heat nobody sees.
- Draw only when something changes. A loop that redraws a still screen costs
  what a moving one does.

## A bit made for listening

An audio tour, a story, a radio show or a podcast is listened to with the
phone locked or in a pocket. Say what is playing for the lock screen, as
music sites do: `navigator.mediaSession.metadata = new MediaMetadata({ title,
artist, album, artwork })`, set as it starts playing and again as the track
or stop changes.

- A page that says so plays on when the phone locks or it rests untouched:
  what is playing goes on, and the next sound, started from the last one's
  `ended`, plays too. Its drawing and its time still stand still, so move on
  from the sound's own events (`ended`, `timeupdate`), never from a timer.
  Moving on to another bit stops it.
- Play it from an `<audio>` element. Safari on the iPhone stops Web Audio
  when the phone locks.
- The lock screen names its maker on Differ after your `artist`. Give an
  `artwork` picture from the bit's own files, or none.
- A page that says nothing of what is playing goes quiet when the phone
  locks. A game's music should: leave the lock screen alone there.

## What Differ cannot hold

These run on behind a hidden card and through a rest, where they cost battery
and nobody sees them:

- a picture that animates by itself: an animated GIF, WebP or PNG, or an SVG
  with its own animation used as an image. Use a `<video>`, a CSS animation
  or a canvas instead;
- a worker, `speechSynthesis`, `scheduler.postTask`, a timer given a string
  of code, and a loop a page keeps going with messages to itself;
- a frame of another site, or one the page fills itself (`srcdoc`, a `blob:`
  or `data:` address);
- a sound or video made in code and never put in the page, which starts by
  `autoplay` instead of `play()`.

Keep them out of a preview. In the open bit, stop them on `hide` and start
them on `show`.

## The camera and the microphone

Ask only in the open bit, and only when someone taps for it: never as the
page loads or is shown. After a no, go on without it and ask again only on
another tap. A bit that asks every time it is shown makes the phone ask, or
refuse, over and over.

## When the phone reloads a page

A hidden page can go on from the same moment only if the phone keeps it.
When memory is tight, a phone can reclaim the bit's WebView while Differ is
in the background, the person is in another tab or they have scrolled past
the card in the feed. When they come back, the page loads from scratch.
Anything held only in JavaScript variables is gone.

Where losing progress would hurt, save it as the person goes. Save each
move in a game or puzzle, each stroke of a drawing, each step of something
they make, each choice or answer. Use `localStorage` or `IndexedDB` on the
bit's own origin (`<bit-id>.differ.page`). Do not wait for `beforeunload` or
`pagehide`. The phone may send neither.

On load, parse and check what you saved. Pick up where the person left off
or start fresh if it is missing or corrupt. Where it fits, give them a clear
way to start over.

Keep saves small. Save the strokes of a drawing, for instance, instead of
putting a large base64 image in `localStorage`. Use `IndexedDB` for larger
files. Never make the first screen of `preview.html` depend on a save.

## Seeing it

Your own browser checks and the helper's local preview run a page without
this clock: nothing waits for the page to be shown, and nothing rests. The
helper's rehearsal runs both pages under it, as the phone app does, and says
what to fix: see [helper](references/helper.md). Without the helper, upload a
draft and open its link in Differ.
