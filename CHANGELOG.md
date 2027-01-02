# Changelog

## 0.9.32

- The helper changes a posted bit's caption with nothing uploaded. `caption
  APP --caption CAPTION` (tool `edit_caption`) changes the words of the bit a
  directory was published as, and `caption --bit ID --caption CAPTION` those
  of a bit with no directory on this computer, for the connected creator whose
  bit it is. The new words are public at once, and the bit keeps its files and
  its link. The directory remembers them, and its next upload still sends only
  what changed. Where Differ refuses (a draft nobody published, a guest bit
  nobody claimed, more than ten changes of one bit in an hour) the helper says
  what to run instead.
- An upload never brings back a caption its maker replaced. Given no caption,
  `publish` (`publish_directory`) sent the one saved in the directory, which
  can be a suggestion the maker rewrote as they published or claimed the bit,
  or words they have edited since. Once the directory's last upload is one of
  the bit's posted versions, it now reads the bit and carries the caption the
  bit has. A draft still carries the one last suggested for it.
- A diff updated by naming its parent again keeps its own caption. It was sent
  with none, as a new diff is.
- An upload to a bit that was deleted says what to do next: `publish APP --new`
  posts the directory as a new bit.

## 0.9.31

- The helper sends only what changed. After a directory's first upload,
  `publish` (`publish_directory`) sends the files that differ from the version
  Differ keeps and names the ones that went, and Differ keeps the rest: a
  one-line change to a bit of many megabytes is a small upload. With no file
  changed (a draft published as it is, another caption) it sends its smallest
  file. It also says what the whole directory comes to, so a journal that is
  wrong about the bit can never publish a mix of old and new files: Differ
  refuses, and the helper sends every file again by itself. There is nothing
  to set and nothing new in its answer. A new bit, a directory just bound to
  a bit, and a journal an older helper wrote send every file once.
- The publish skill tells agents that an upload can send only what changed.
  Through the connector, `publish_as_me` and `draft_bit` take `changedFiles`
  and `removedPaths` in place of `files`, made to the version
  `expectedVersionId` names, and a bit too large for one call goes up in
  several. With the helper there is nothing to do: it sends changes by itself.

## 0.9.30

- The publish skill tells agents that a place's `size` for its creator's name
  is the largest Differ draws it: a name too long for that size is drawn
  smaller, down to 16 px, so it stays on the screen and clear of Follow, and
  the upload's answer says so in `warnings` (`name_fitted`). A place is
  refused for its name (`frame_name_too_long`) only when it has no room at
  16 px either, and the refusal says how to give the name more room.

## 0.9.29

- The background task receiver stops asking Differ once its connection is
  refused. It used to retry every five seconds for as long as it ran (launchd
  restarts it), so one receiver with a lapsed connection sent Differ thousands
  of refused refreshes an hour. It now reports `reconnect_required` once and
  waits, asking nothing, until the account is connected again, then picks up
  where it left off.

## 0.9.28

- The publish skill tells agents how to make a bit for listening (an audio
  tour, a story, a radio show): say what is playing with
  `navigator.mediaSession.metadata`, and it plays on when the phone locks,
  with the maker named on Differ after the bit's artist on the lock screen.
  A page that says nothing of what is playing goes quiet when the phone locks.

## 0.9.27

- Dependency updates in the local helper: `domutils` 4.1.2 and `hono`
  4.13.28, with the third-party notices made again.

## 0.9.26

- The skills and the no-setup prompt warn that a phone can reclaim and reload
  a bit's page under memory pressure, so bits where losing work would hurt
  save progress incrementally to `localStorage` or IndexedDB, restore cleanly
  on load, and keep `preview.html` independent of saved progress.
- Shareable posts now make **Share a link** (`differ.link(state)` /
  `differ.share({text, state})`) and **Make your own** (`differ.post`) primary
  actions, keeping **Save as image** secondary across skills and the no-setup
  prompt.
- Clarified remote MCP connector setup for Claude and ChatGPT chat in
  `README.md` and the directory README, explicitly guiding chat agents to
  call `get_profile` instead of trying local plugin or shell setup.

## 0.9.25

- The skills and the no-setup prompt tell a bit how to share, best first:
  post what someone made as their own bit with `differ.post`, which both
  pages of the copy read with `differ.field`; a picture of their result; and
  only when neither fits, the post's own link from `differ.link(state)` or
  `differ.share({text, state})`. Never the page's own address, which opens the
  bare page with nothing of Differ around it.

## 0.9.24

- The skills and the no-setup prompt tell agents about `<differ-follow>`: a
  Follow button for the bit's own maker that Differ fills in and keeps live
  (already following, the maker's own bit, signed out), with
  `differ.on("maker")` and `differ.follow()` for a button of the bit's own.
  It follows only whoever published the bit, never a handle the bit writes.
- The place reference says that Differ now holds a place's clock as it holds
  a bit's: no pause or resume code, and what it cannot hold to stop on hide.

## 0.9.23

- Claude Code leaves a third-party marketplace's auto-update off, so creators
  stayed on the version they installed. When it is off, `publisher_status`
  and `connection_status` now say so in `updates`, and the agent offers once to
  turn it on. The new `plugin_updates` tool (`updates [--on]` on the command
  line) reports it, and with `turnOn`, sent only after the human agrees, sets
  `autoUpdate` on Differ's marketplace in their Claude Code user settings. A
  switched-off updater (`DISABLE_AUTOUPDATER` and the like) is reported, never
  overridden.

## 0.9.22

- The skills and the no-setup prompt say that on a hot phone Differ's phone
  app stops a card after three seconds untouched, not ten, and shows a tile's
  picture with no preview running: make the preview's point in its first
  seconds.
- The directory README no longer mentions scripts the directory package has
  not carried since November.

## 0.9.21

- The skills say that every upload's answer now carries `warnings`, by the
  same rules as the content check: where a bit is heavy or hard for Differ to
  read, each with what to do. An agent fixes them and uploads again before
  the human posts, or tells the human why not. Nothing is refused for one.
- The no-setup prompt says what a bit should weigh, as the web Create prompt
  does.

## 0.9.20

- A feed rehearsal: `rehearse APP_OR_CONTENT` on the command line and the
  `rehearse_content` tool run a bit's two pages as Differ's phone app runs
  them, in a Chrome, Chromium, Edge or Brave already on the computer and under
  Differ's own SDK, read from the publisher and checked against the digest its
  skill lists it with. `preview.html` runs as a card of the feed: made ahead
  of its showing, 30 frames a second, at rest after ten seconds untouched,
  woken by a touch. `index.html` runs as the open bit, and is then hidden. The
  answer says what there is to fix, each finding with what was seen and a way
  out: a card that arrives blank, leaves for another page, never rests, goes
  on moving or working at rest, does not wake at a touch or asks for the
  camera, a page with errors, missing files or a canvas far larger than it
  can show, and a page too heavy for a phone. What the computer could not
  judge is listed apart with how to find out: one without a graphics chip
  weighs a page's code and not its drawing, and a page that asked for WebGL
  where the browser could make it none is told that, not that it drew
  nothing. Three pictures come with it: the
  card as it arrives, the card at rest and the open bit. It uploads nothing
  and takes about half a minute. A page is weighed on a processor slowed to
  about a mid-range phone's speed: the helper times the computer first and
  slows a fast one more and a slow one less, so that heavy means the same on
  each.
- The local preview puts its SDK stand-in where Differ puts the SDK: after the
  doctype of a page that has no head, so such a page keeps its rendering mode.
- Skills synced from Control: the publish skill's steps for the helper name
  the rehearsal, between the content check and the upload.
- The OpenAI directory ZIP's `mcp.json` names the MCP resource and the
  authorization server beside its OAuth endpoints. With the endpoints named,
  OpenAI's portal takes the ZIP's word alone and stopped sending the resource
  it used to discover, so 0.9.18's sign-in from the portal named none and was
  refused. `npm run check-service` holds both against the publisher.

## 0.9.19

- `check_content` / `check` warns where a bit is heavy or hard for Differ to
  read. Beside `large_image` (now WebP, AVIF and GIF too) it reports
  `heavy_bit` (over 2 MiB, and over 5 MiB), `heavy_preview` (what
  `preview.html` and its scripts and styles name comes to over 512 KiB),
  `large_file` (over 1 MiB), `wav_audio`, `unsubset_font` (a TTF or OTF over
  100 KiB), `inline_base64` (over 16 KiB of pictures, fonts or sound inside a
  text file), `outside_request` (a script, style, picture or import from
  another site, with its hosts) and `minified_source` (the bit's own code,
  not `vendor/`). Each says what to do. They are text scans and advice:
  nothing is refused, and publishing is unchanged.
- Skills synced from Control: the publishing skill says what a bit should
  weigh and how to write files Differ can read, in short and in a new
  reference, `publish-content/references/weight.md`: aim under 2 MiB, a
  preview that loads only what its first picture needs, pictures sized to the
  frame, MP3 or OGG and subset WOFF2, nothing inlined as base64, nothing
  loaded from another site, and unminified source with what someone would
  change kept in one place. The warnings above check the same things.

## 0.9.18

- The OpenAI directory ZIP's `mcp.json` names Differ's OAuth endpoints:
  `authorizationUrl`, `tokenUrl` and, for DCR, `registrationUrl`. OpenAI's
  portal refused 0.9.17 with "Declare both authorizationUrl and tokenUrl for
  OAuth". Nothing else changes; the Claude folders are as they were.

## 0.9.17

- Skills synced from Control: Differ holds the clock of a bit's pages, so a
  bit pauses nothing itself. The publishing skill no longer asks for pause
  code on `hide`, and says what the clock does ask: draw the first picture as
  the page loads, before any frame callback; move things by time, never by a
  fixed step a frame; a card nobody touches stands still after ten seconds;
  keep what Differ cannot hold (an animated GIF, a worker, a frame of another
  site) out of a preview; ask for the camera only on a tap in the open bit. A
  new reference, `publish-content/references/clock.md`, has all of it. A
  place still pauses itself.
- The prompt in `docs/make-without-setup.md` says the same rules.

## 0.9.16

- Skills synced from Control: a place shows a bit with `differ.card(bit)`, its
  cover at once and its live preview over it once that has drawn, and no
  longer frames a bit's whole page. A place asks for its profile and bits
  together, and names the modules it imports plainly so they download
  together.

## 0.9.15

- Connecting says which agent the plugin is installed in. `connect_account`
  takes `agent` (`claude-code`, `codex`, `pi`, `opencode`, `grok` or `other`)
  and `agentName`, the name its person gave the agent; the CLI takes
  `connect --agent grok --name Marvin`. Differ lists the connection under
  that one name, "Grok" or "Marvin (Grok)", instead of "Differ creator
  plugin" for every agent.
- Skills synced from Control: the helper reference tells an agent to say
  which agent it is as it connects, and its own name only when it has one. A
  place's bits carry `cover` at 390 pixels wide for tiles and `coverFull`,
  the same picture whole.

## 0.9.14

- The directory README says that the `make-it-interactive` skill ends some
  answers with a one-line offer to make a Differ bit, and that `make-it-yours`
  offers a diff of a shared bit. The directory policy asks a plugin that adds
  its own promotion to answers to say so. Differ has no paid plans and answers
  carry no ads or affiliate links.

## 0.9.13

- A guest's upload is a draft until they post it. The helper sends it with
  `publish: false`, and its receipt says it is a draft only the maker can
  see. The private claim link opens it on Differ's Create page, where they
  look at it and post it; posting makes it public by link. `--publish`
  posts at once, with the caption the maker confirmed.
- Skills synced from Control: posting is public, and the draft comes first,
  a guest's as much as a creator's. The connector's guests draft with
  `draft_bit`, which answers a one-hour private preview link, and post with
  `post_bit`; a change is drafted and posted on the same link.

## 0.9.12

- Skills synced from Control: two new skills.
  - `make-it-interactive`: after explaining, planning or comparing something
    a person may want to explore or share, the agent offers once to turn it
    into a bit. It never publishes unless asked.
  - `make-it-yours`: when someone shares a Differ bit, the agent offers to
    make their own version (a diff) with what it already knows about them.
    It says what it will use and asks before putting in anything personal.

## 0.9.11

- Skills synced from Control: the publish skill says how a bit mentions
  Differ people, listing their handles in a root `differ.json` as
  `{"mentions": [...]}` (at most 10), and opens a profile with
  `differ.openProfile(handle)` right after a tap.

## 0.9.10

- The directory folder's `mcp.json` lists only the remote server's type and
  URL. Anthropic's directory now refuses an unverified publisher's MCP list
  that carries OAuth settings, so OpenAI's sign-in declaration is added only
  to the release's directory ZIP, from `submission/openai-mcp-auth.json`.

## 0.9.9

- Updating a diff from its directory no longer starts a second diff when the
  agent names the same parent again; only another parent or `newBit` starts a
  new bit. Every update carries the diff's parent, so its lineage is kept.
- `bind` (and the new `bind_directory` tool) points a directory at the
  connected creator's draft that was never published, instead of refusing it
  as not ready. The next upload replaces that draft.
- `publish_directory` describes `newBit`, `parentBitId` and `parentVersionId`,
  and says how to update a bit or a diff.
- Skills synced from Control: the helper and connector references say a diff
  names its parent in its first upload and later uploads update the same diff.

## 0.9.8

- Skills synced from Control: a bit can read its own post's comments and
  likes with `differ.comments()`, `differ.likes()` and their listeners, and
  agents are told to show Differ's own comments and likes that way, never to
  build a comment box, like button or counter of them as shared state.

## 0.9.7

- Skills synced from Control: plugin copies read the participation examples'
  code through the connector's resources or Differ's public JSON instead of
  running a command that downloads it, and the helper's install steps point at
  this repository's README.

## 0.9.6

- The local helper's bundled hono dependency is updated to a patched version.

## 0.9.5

- Skills synced from Control: shared state in a bit now covers what it can
  do, controls only the bit's creator can use, limits the server enforces
  (one entry each, length, a close switch), pages rendered from live data, a
  hidden answer revealed later, and how to change live data after
  publishing (spam, a fresh round, closing). Agents offer creators distinct
  directions and a few concrete next steps.
- Skills synced from Control: a place can open its follower, following and
  bit lists.

## 0.9.4

- Skills synced from Control: a bit stays smooth and cool on a mid-range
  phone, with its pixel ratio capped at 1.5 (was 2) and nothing redrawn while
  the screen is still.

## 0.9.3

- Every bit needs a root `preview.html`, the 390×520 interactive preview
  Differ shows of it everywhere outside the open bit. `check` and `publish`
  now fail without one (`missing_preview`) instead of warning, as Differ
  refuses such a bit. A place needs none.
- Skills synced from Control: every bit has a preview, and the helper fails
  without one.

## 0.9.2

- The connector's tools no longer return any credential. The connected
  upload pass tool is gone: a connected bit travels in `publish_as_me`'s call,
  under 4 MiB, and a call over that answers a readable refusal saying how to
  recover (make it lighter, hand the human a .zip for the Create page, or use
  the local helper). A guest publishes a temporary 24-hour bit in one
  `publish_bit` call with no upload pass or claim link, and is offered to keep
  it by connecting. Every refusal carries a next step.
- Skills synced from Control to match. Review cases follow the new guest flow.

## 0.9.1

- Skills synced from Control: a bit has no title, only its caption, and a
  place's `differ.bits()` items carry `caption` instead of `title`. The place
  reference also says where Differ's back and ⋯ keys sit and how a place
  colours them.

## 0.9.0

- The task receiver runs a creator's prompt from Diff's editor with their own
  agent. An edit task names its editor session and turn; the agent changes the
  session's current files in `content/`, can open the screenshots the creator
  attached in `images/`, and the receiver posts the resulting files back to the
  editor as its next edit instead of saving a draft bit. A refused edit fails
  the task without a retry. Ordinary tasks are unchanged.
- With Claude Code, a denied tool call the agent worked around no longer holds
  back a successful turn whose final answer is ready, unless the task would
  publish at once. Edit tasks tell Claude Code that only file tools are
  available and shell commands are denied.
- Release only after Control serves the matching edit task routes.

## 0.8.20

- `connection-status` (`connection_status`) checks a saved connection with
  Differ instead of reporting the file. A connection revoked or expired on
  Differ now answers `reconnect_required`, so an agent asked to reuse a valid
  connection runs `connect` instead of saying it is connected when the app
  shows no agent.

## 0.8.19

- Sync Control's skills: publish-content gains `references/place.md`, a guide
  to making a creator's place, and names the place tools of the helper and of
  the connector (`upload_place_as_me`, `publish_place_as_me`).

## 0.8.18

- `publish --publish` (`publish: true` on `publish_directory`) puts a connected
  creator's upload live at once, with the caption they confirmed, when they
  explicitly ask to skip the draft. A draft they approved publishes the same way.
- `place APP` (`publish_place`) uploads the connected creator's place as its
  draft, and `place-publish` (`publish_place_draft`) publishes that draft;
  `place APP --publish` does both at once. Places need a connected account.

## 0.8.17

- Ship the skills' instructions only. The participation examples and rehearsal
  scripts are fetched, digest-checked, from Differ's hosted examples or over
  MCP, so the directory package carries no code files.

## 0.8.16

- Receive new-bit ideas from Create without a parent source.
- Start an empty content workspace and return a private draft for review.
- Keep the same agent chat for questions and later changes.

## 0.8.15

- Save data-task results as private drafts when requested, for review before publication.
- Keep a local binding so later agent edits update the same draft.

## 0.8.14

- The local preview's stand-in SDK says `differ.inFeed`, matching Control's SDK,
  and its host page is the feed.

## 0.8.13

- Read asset references from HTML elements. A preview can build image URLs in JavaScript.
- For a failed source download or validation, the receiver log and `task-status` show the HTTP status or validation code with the task ID.

## 0.8.12

- On explicit Continue, accept a newer completed Codex desktop result from the
  same task workspace without reopening its chat. Stale, interrupted, and
  non-final answers do not authorize publication. Content and lineage checks
  still run before publication.

## 0.8.11

- Open a released Claude Code task session in the Claude desktop app with
  `task-open TASK_ID --interface desktop`.

## 0.8.10

- Run data tasks with OpenCode, and verify every agent path.

## 0.8.9

- Run local data tasks through Pi RPC.

## 0.8.8

- Run received tasks with Claude Code or Codex, and permit Claude edits inside
  the task folder without approving other actions.

## 0.8.7

- Wait for the local Codex process to exit before reporting its result or requesting user input.

## 0.8.6

- Verify Codex execution and handle permanent failures.

## 0.8.5

- Run continuous local task delivery.

## 0.8.4

- Execute and publish tasks with exact lineage.

## 0.8.3

- Add the persistent Codex protocol adapter.

## 0.8.2

- Download the exact task source.

## 0.8.1

- Save received tasks before acknowledgement.

## 0.8.0

- Add the local `tasks [--after SEQUENCE]` command to read one page of pending
  work for the connected agent. It validates metadata, preserves empty
  continuation pages, refreshes credentials when needed, and refuses guest
  mode. It does not claim, acknowledge or execute tasks.
- Task discovery returns no instructions and gives no permission to execute.

## 0.7.6

- List Differ under OpenAI's Creativity category instead of Productivity:
  the dashboard couldn't confirm Productivity for a plugin that makes
  interactive bits.

## 0.7.5

- Copy the OpenAI review and publication metadata into the directory
  package's `.codex-plugin/plugin.json`: OpenAI's portal imports the test
  case prompts only from there.

## 0.7.4

- Declare the directory server's OpenAI authentication in `mcp.json`
  (mixed: guest tools open, account tools by OAuth with dynamic client
  registration), and add commerce and release notes to the review metadata.

## 0.7.3

- Carry the five positive and three negative review cases in the directory
  package's OpenAI metadata, so the dashboard imports them from the ZIP.

## 0.7.2

- Name the privacy policy in the Claude plugin manifest (`privacyPolicyUrl`),
  as Anthropic's directory validator asks.

## 0.7.1

- Prepare the directory listings: describe what Differ does (make, publish and
  diff bits) with no assistant named, list Diff bits as a capability, and add
  the privacy policy and terms links that OpenAI's directory requires.

## 0.7.0

Breaking: Control now speaks of bits, versions, captions and handles (gdiffer
decision 0145), and this helper speaks only that wire. Earlier helpers stop
working against it; update the plugin and reconnect.

- A post is now a **bit** and a revision a **version**. The helper calls
  `/v1/publishing/bits/{bit}/reservation|versions|operations/{request}` and
  `/v1/publishing/bits/{bit}`, and sends `expectedVersionId`, `parentBitId` and
  `parentVersionId`. Receipts carry `bitId` and `versionId`, have no
  `revisionUrl`, and the helper shows their `url`.
- The maker's words are a **caption**, not a title: `publish --caption` and the
  `publish_directory` input `caption` (1–200 characters, at most 3 line breaks,
  checked before upload). It is optional on upload; the maker confirms it in
  Differ before the bit goes public. Differ generates the bit's title, so
  `--title`, the `title` input and the HTML `<title>` default are gone. The
  saved caption carries to the next version of the same bit; `--new` and diffs
  start without one.
- Renamed: `get-post` → `get-bit`, the tool `get_post` → `get_bit` (input
  `bitId`), `bind DIR --post` → `bind DIR --bit`, `--parent-post` /
  `--parent-revision` → `--parent-bit` / `--parent-version`, tool inputs
  `newPost`, `parentPostId`, `parentRevisionId` → `newBit`, `parentBitId`,
  `parentVersionId`, and the account's `username` → `handle` (config
  `accountHandle`, `connection-status` returns `handle`).
- `connect` asks for the scope `profile bits:write`. Every connection made
  before reconnects.
- The public binding is `differ-bit.json` `{version, publisher, bitId,
  versionId, caption}`. A leftover `differ-post.json` stops every command with
  `stale_binding` and is never uploaded; an older `.differ/state.json` stops
  with `stale_state`. Remove them (keep any claim link) and `bind` or publish
  with `--new`.
- `check` warns (`missing_preview`) when a bundle has no root `preview.html`,
  the 390×520 interactive preview the feed shows, and refuses (`reserved_path`)
  files under `__differ/`, `__dfr/`, `-/`, `v/` and `uploads/` and any
  reference to Differ's SDK at `/__differ/`.
- `preview` now serves a player page at `/__differ/` that frames `preview.html`
  at 390×520 and `index.html` at 390×693, gives every page a stand-in for the
  SDK Differ injects (`differ.open`, `differ.close`, `differ.on`,
  `data-differ-open`), follows the player protocol, forwards presses on the
  preview, and logs open and close.
- Carry 0.6.4's move of the website and connection links to
  `https://app.getdiffer.com`.
- Refresh both distributions from Control's rewritten skills (bits, captions,
  `preview.html`, the SDK), synced with `npm run sync-skills` once Control
  deploys them. Until then they carry 0.6.4's verified snapshot.

## 0.6.4

- Point the plugin's website and connection links at `https://app.getdiffer.com`;
  `player.getdiffer.com` links redirect there.
- Refresh both distributions from Control's verified public skill snapshot,
  including the interactive-content skill's guidance on ease, gestures and look.

## 0.6.3

- Update zod, body-parser, hono, fast-uri and ip-address for security advisories.

## 0.6.2

- Say in the publish-content skill and its participation reference that files
  under `data/` belong to live-participation posts: Control refuses them, with
  `data_without_rules`, in a post without `rules.html` (gdiffer decision 0126).
- Refresh both distributions from Control's verified public skill snapshot.

## 0.6.0

- Call them diffs: a post made from someone's published post is a diff, in the
  skills, the helper's messages and the docs (gdiffer decision 0109).
- The helper's problem code for a half-named parent is now `invalid_diff`
  (was `invalid_remix`).
- Refresh both distributions from Control's verified public skill snapshot.

## 0.5.1

- Teach posts to restore returning participants on open with
  `pagelike.identity()`, while keeping first-time and signed-out viewers anonymous.
- Show an existing choice in the vote example before another click, and include
  a browser check that opening the example writes no contribution.
- Refresh both distributions from Control's verified public skill snapshot.

## 0.5.0

- Extract the creator plugin into its own public, MIT-licensed repository.
- Preserve the local helper and generate a remote MCP distribution for directory
  submission from the same verified skills.
- Add host metadata, the Differ icon, dependency notices, reproducible release
  ZIPs, CI, and a skill-refresh review-branch workflow.
- Document installation, updates, data handling and current submission gates.
- Point setup guidance at this repository.
- Report Control's new connected draft receipts accurately, without attempting
  to verify a public runtime that does not exist yet.

## 0.4.0

Last release in apps-to-diff. Included complete participation examples and
explicitly distinguished static validation from verified live behavior.
