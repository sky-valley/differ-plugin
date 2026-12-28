---
name: interactive-content
description: >-
  Create or refine interactive social content, live bits, and small browser
  experiences: hooks, gestures, payoffs, participation, sharing, and diffing.
  Use before choosing architecture. Excludes general SaaS interfaces,
  deployment-only work, and read-only app analysis.
---

# Interactive content

Author a bit people encounter, enjoy, and may pass on. Treat software as the
medium; preserve the creator's specific premise, voice, and requested scope.
Deliver a runnable interactive webpage unless explicitly asked otherwise.
Images, copy, and screenshots support it; they are not substitutes.

## Frame

Before coding, identify the hook, action, payoff, sharing motive, and recipient
experience. Always assess self-insertion, response, challenge, and diffing;
implement opportunities inherent in the premise, not unrelated mechanics.
Participation is optional for visitors, not optional to consider.
Infer from the brief; ask only about consequential gaps.

When the human is exploring or asks what they could make, offer a few
distinct directions, not variations of one: for example a passive piece, a
personal result, something everyone adds to, and something the creator runs
(a reveal, rounds, a winner). Make each concrete in a line or two: what
people do and what they get. The participation reference's "What shared state
can do" lists what Differ can hold and enforce; promise nothing outside it.

## Author

- Start with a finished, specific piece: this dog, this handshake, someone's
  three picks. Avoid empty templates, landing pages, onboarding, dashboards,
  accounts, and settings unless the experience requires them.
- Derive the hook from the material: a real contrast, curiosity, joke, opinion,
  or recognizable situation. Make it easy: understood within a second from the
  screen, with one short line at most. Fulfil its promise; never invent facts or popularity.
- Make the subject actionable: boop the nose, wash the wall, shake back.
  Every gesture is how you do what the piece is about; add no mashing or
  interaction for its own sake. Make the invitation noticeable without
  obscuring the subject; retire hints once learned. Prefer direct gestures to
  redundant narration; retain accessible labels.
- Build as much as the idea needs and no more. Every mechanic and feature
  earns its place by serving the experience; cut what does not, finish what does.
- Deliver a perceptible payoff: reveal, transformation, answer, punchline,
  personal artifact, win/loss, or satisfying loop. Spend effort on assets,
  composition, timing, motion, sound, and exact copy.
- Participation fills the format (your location/picks/answers); diffing changes
  it (time spans/rules/style/premise). Make invitations concrete and optional.
  Consumption and participation must stand alone without diffing.
- Separate invariants from variation. Preserve the agreed subject/context;
  vary meaningful form or behavior, not merely branding, unless a reskin was requested.
- Identify why someone would send this to whom: challenge, gift, identity,
  opinion, surprise. A share button supplies transport, not motivation.
  Share the actual piece or personal result; recipients need context and a
  meaningful next action without reconstructing the sender's session.
  Share through Differ, never the page's own address. Lead with two primary actions.
  **Share a link** with `differ.share` or copy the result's URL from `differ.link`.
  Offer **Make your own** alongside it when recipients can personalize the piece
  and post their copy with `differ.post`. Keep **Save as image** secondary.
  See the publishing skill's sharing reference.
- Preserve authored moments and saved artifacts. Freeze snapshots when the
  moment matters; distinguish edits, versions, and someone else's response.
- Design for the actual surface: immediate mobile readability, reachable touch
  targets, intact focal subjects, and deliberate desktop/iframe adaptation.
  Keep authoring controls and implementation details off the consuming surface
  unless needed there; respect Differ's existing navigation and sharing.
- On Differ the open bit fills the phone, so make it responsive and check it
  at 390×693 CSS px. Its root `preview.html`, which every bit needs, is the
  390×520 interactive preview Differ shows outside the open bit, the piece's
  first impression: give it the hook, and let a tap open the bit. Read the publishing skill's section on
  the feed and the open bit for its rules and Differ's SDK before building it.

## Look

- Set it in a real world: a place, time of day, light, weather, materials.
  Build that scene around the subject, not the subject on a flat background.
- Choose the look on purpose, from that world, before building: one art
  direction, a deliberate palette, lighting and composition, carried from the
  first screen to the last button.
- Use the medium the world needs. With depth, build real-time 3D in three.js:
  physically based materials, an environment map or sky for light, soft
  shadows, fog, filmic tone mapping; vendor three.js and its add-ons into
  `content/` and import them relatively. Flat by nature, make the 2D crafted:
  illustrated, textured, lit.
- Use real assets: textures, illustrations, characters, fonts and sounds, made,
  generated or licensed, bundled in `content/`. Nothing may look like a
  placeholder or a child's drawing: no crude shapes, clip-art or stray emoji
  standing in for a character, object or place, and no default system styling.
- Make the interface part of the world: few controls in thumb reach, made of
  the world's own materials and type.
- Keep it smooth and cool on a mid-range phone: motion timed by the clock, not
  by the frames drawn, pixel ratio capped at 1.5, textures sized to their
  display, nothing redrawn while the screen is still, and a first screen
  drawn as the page loads, before any frame callback. On Differ, the
  publishing skill's reference on how Differ runs a bit's pages says why.

## Implement

Default to portable HTML/CSS/JS and static assets. Simple infrastructure can
support rich content. Use browser storage/compute where appropriate; add server
capabilities only for concrete needs such as shared durable state, trusted
decisions, secrets, or work that must outlive a tab. A phone short of memory
can reload a bit's WebView, so save meaningful progress in browser storage
as the person goes and restore it on load. Honour explicit stack requirements
and the destination's runtime contract. This skill grants no publishing authority.

On Differ, a root `rules.html` selects the document runtime. Authored HTML can
compose live documents under `/data/`; `/uploads/` holds participant images.
Read the publishing skill's participation reference before building shared
state, including what shared state can do, the creator's controls, rules
the server enforces, and its complete examples and runtime checks. Enforce
the brief's limits (one each, short entries, creator-only actions) on the
server, not only in the page. Decide what each
person may do from the premise; do not treat every board as private contributions
or every interactive bit as shared state. Visitors can explore without signing in; ask them to join only when
they choose to save a contribution. Keep paid/server model actions out of bits.

Keep publishable files in `content/`; source masters, experiments and recordings
outside it. Keep it light and readable: pictures sized to where they are
shown, nothing loaded from another site, source unminified in files named for
what they do. On Differ, the publishing skill's reference on what a bit
weighs has the numbers. Where the Differ helper is available, its content check reports
weights and possible unused assets. Compare compression candidates visually
before adoption; never infer quality or dead files from size/reference checks
alone.

## Review

Verify the deliverable is the intended medium and natural participation
opportunities are implemented, not merely a working interaction.
Open the actual experience on phone and desktop, and on Differ its preview
too. Perform the interaction,
reach its payoff, and test participation/sharing as a fresh recipient when
present. Check loading, gestures, framing, and failure states; report what was
observed versus unverified. Remove friction and generic product chrome. Look
at it as a stranger scrolling past: fix whatever looks generic, unfinished or
worse than the best phone apps and games, and any interaction that does not
serve the experience.

When testing diff behaviour, distinguish consumption, participation, diffing,
and subsequent sharing. Forced steps do not demonstrate desire. Inherited
exposure is a distribution condition to verify, not assume; accept null results.

When you hand over, offer two to four concrete next steps for this bit, a
line each, chosen for this human from what Differ can do: for example a
creator control (reveal, close, pick a winner, remove junk), a new round
that keeps the last one readable, their own photo of the real thing, a
server-rendered count or reveal, or a limit they may want. Say plainly what
they asked for that Differ can't do, and the nearest thing it can. Describe
limits and protections only as you built and checked them.

For requested social videos, read [recording](references/recording.md).
