# Publishing with the Differ helper

The helper is the Differ plugin's local bridge. Use its tools, or run the
bundled Node 24+ script: `node <skill-directory>/../../scripts/differ.cjs <command>`.
To install it, read [setup](references/setup.md).

1. `publisher_status` / `doctor` reports guest or connected creator mode.
2. `check_content` / `check APP` selects `content/` or root `index.html` and
   validates static files, explicitly reporting participation as unverified.
   It fails on Differ's reserved folders and when `preview.html` is
   missing. Read `references/participation.md` and use its complete example
   and real runtime checks for shared state. Resolve the named app, not the
   repository. Keep source notes, recordings and credentials outside the
   content directory.
3. `preview APP` serves a local static snapshot and refuses stateful bundles.
   It shows `preview.html` at 390×520 and `index.html` open at 390×693, framed
   as Differ frames them, with a stand-in for Differ's SDK that logs
   `differ.open` and `differ.close`. It cannot test participation. Restart
   after edits. Tap through the preview into the open bit, reach the payoff
   and test recipient state. Image conversion candidates (`image_candidate`)
   are optional; compare them before adopting.
4. `rehearse_content` / `rehearse APP` runs both pages as Differ's phone app
   runs them, under Differ's clock, in a Chrome already on the computer:
   `preview.html` as a card of the feed (made ahead of its showing, 30 frames
   a second, at rest after ten seconds untouched, woken by a touch) and
   `index.html` as the open bit, then hidden. It takes about half a minute and
   uploads nothing. It answers what there is to fix, each finding with what
   was seen and a way out, and three pictures: the card as it arrives, the
   card at rest and the open bit. Look at the pictures, fix what it found and
   run it again before uploading. What it could not judge on this computer it
   lists apart, with how to find out. It refuses a bundle with `rules.html`,
   and says so when the computer has no browser it can use: then upload a
   draft and open its link in Differ, which runs it the same way. A helper
   without this tool is older than 0.9.20: update the plugin.
5. `publish_directory` / `publish APP --caption CAPTION` packages files, saves
   the request before mutation, publishes and stores the receipt. After a
   directory's first upload it sends only the files that changed since, and
   Differ keeps the rest: a small edit is a small upload, with nothing to
   set. The caption
   is the maker's own words: suggest it and let them confirm it. Without one
   it reuses the caption saved for the bit. Every upload is a draft, a guest's
   too: nothing is public until the human posts it. A guest's draft answers
   with the private `claimUrl`, where they look at it and post it; a
   connected creator's with the `url` where they preview and publish it. Add
   `publish: true` (`--publish`) only when the human explicitly asked to
   publish now without previewing, with the caption they confirmed.
6. Return the result as the skill's rules require.
7. A connected creator's place, made as [place](references/place.md) says, uploads with
   `publish_place` / `place APP` as its draft; `publish_place_draft` /
   `place-publish` publishes that draft when the human asks. Add
   `publish: true` (`--publish`) to the upload only when they explicitly
   asked to publish the place now without looking at it first.

## Connecting an account

When asked to sign in, `connect_account` / `connect` returns a browser link and
verification code. Say which agent you are (`agent`, `--agent`: `claude-code`,
`codex`, `pi`, `opencode`, `grok`, or `other`) and, only when your human gave
you a name of your own, that name (`agentName`, `--name`): Differ lists the
connection under it, as "Grok" or "Marvin (Grok)". Never make a name up. Give
the link and code to the human; they sign in with Google, choose a
handle and approve. Then use `connection_status` / `connection-status`,
respecting its retry delay. Differ issues separate, revocable publishing
credentials, saved privately in `~/.config/differ/publisher.json` (mode 600);
no credential belongs in chat, Git, command arguments or public bindings.
A claimed bit refuses its guest upload pass: connect its owner to update it
from the same directory. `disconnect_account` / `disconnect` is an explicit
user choice; it revokes this connection before returning future publishing to
guest mode. Manage other connections at https://app.getdiffer.com/connect.

Unrecognized configurations fail closed: `connect` to publish as yourself, or
deliberately `disconnect` for guest mode. A connection saved for another
publisher stops with target_changed: run `connect` again.

## Saved state

Keep public `differ-bit.json` with source; it is a reference, not editing
permission. Keep private `.differ/state.json` locally for ownership and retries,
never in Git or uploaded assets. On uncertainty run `publication_status` /
`status DIR`, then retry unchanged. Never delete pending state to retry.
Conflicts require comparing the current bit (`get_bit` / `get-bit ID`);
`bind DIR --bit ID` deliberately rebases after review. `--new` starts an
unrelated bit only when requested. A diff of someone's bit names its parent
in its first upload:
`publish APP --caption CAPTION --parent-bit ID --parent-version ID`.
Every later upload from the same directory updates that diff, draft or live:
plain `publish APP` / `publish_directory` with only the directory (naming the
same parent again also updates it, never starts a second diff). To update a
draft from another directory, `bind DIR --bit ID` first; it works for a draft
that was never published.
