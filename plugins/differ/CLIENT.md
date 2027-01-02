# Publishing contract

The local bridge exposes publisher_status, check_content, rehearse_content, publish_directory,
edit_caption, publication_status, get_bit, publish_place, publish_place_draft,
connect_account, connection_status, disconnect_account and plugin_updates, plus optional media
helpers. It transfers local asset bytes
without making the model transcribe them. Copied web app prompts retain their
reserved bit and upload pass; do not replace them with a fresh plugin publication.

Control is the publisher. The helper addresses https://publish.getdiffer.com, or
DIFFER_PUBLISH_URL (HTTPS, or loopback HTTP for a local Control); saved
configuration never chooses it. Publishing errors are {code, message}; OAuth
errors are {error, error_description}. The helper reports both as code and
message and adds its own recovery.

## Bits, versions and captions

A bit is one piece of content and all its versions; a version is one immutable
upload of it. The caption is the maker's own words shown over the bit: 1–200
characters after trimming, at most 800 bytes, no control characters but line
breaks and at most 3 of those. An upload's caption is optional, a suggestion the
maker confirms in Differ before the bit goes public. Given --caption (tool input
caption), the helper sends that. Given none, it sends the words the bit goes by:
once the directory's last upload is one of the bit's posted versions, the
caption of the bit's current version, read from the public bit, so an upload
never brings back words the maker replaced as they published, claimed or edited
the bit; until then, the caption differ-bit.json saved for the same bit. A new
bit (--new) and a diff start with none: a diff never copies its parent's words.
A bit has no title: its caption is the only name it has.

A posted bit's caption changes with nothing uploaded. PUT
/v1/publishing/bits/{id}/caption {caption}, with the connected account's access
token, answers {bitId, versionId, caption, mentions, url}: Control gives the bit
a version with the files it has and the new words, public at once, and the same
words twice change nothing more. Only the bit's creator edits it. The helper's
caption command (tool edit_caption) names the bit by the directory it was
published from, or by --bit (bitId) when no directory here was published as it.
Control refuses a draft nobody published (not_published: its maker confirms a
caption as they publish it), a guest bit nobody claimed (bit_unclaimed: it is
posted again with the new words) and an eleventh change of one bit in an hour
(caption_rate_limited); the helper adds the way out to each. An edit made by
directory saves the new words in differ-bit.json and leaves the receipt and the
files' digests as they were: the version they name still has the bit's files,
so the next upload is made to it and sends only what changed. A directory with
an upload whose outcome is unknown settles that first (pending_publication).

## Guest and connected publishing

A guest bit starts with POST /v1/publishing/bits/{id}/reservation
{ownerProof}: a fresh UUID and 64 lowercase hex characters, saved before the
request so a lost response is recovered by reserving again. Control stores
hashes and derives the upload pass from the proof. Its 201 reservation returns
the pass, the private claim link and the deadline. The helper keeps the link in
its private journal and shows it; it never builds one.

POST /v1/publishing/bits/{id}/versions carries Authorization: Bearer with the
guest upload pass or the connected account's access token. The body is
{requestId, caption (optional), expectedVersionId (null first), files [{path,
base64 content}]}, plus parentBitId and parentVersionId for a diff. The bit id
and credentials never travel in it. A connected account creates a bit by
publishing to a fresh UUID and adds versions only to bits it owns. GET
/v1/publishing/bits/{id}/operations/{requestId} with the same bearer returns
the saved receipt, or state unknown: retry the exact saved request.

Same request/payload returns the saved upload receipt; changed content
conflicts (request_conflict), and so does a stale expectedVersionId
(version_conflict). Control stores each file once by SHA-256, then saves a
complete manifest and a draft or published version. A 4xx refuses a request
before anything commits, so the helper drops it. reconnect_required and
upload_busy can follow an earlier attempt that did commit; those, network
failures and 5xx keep the request for status and an exact retry.

A receipt is {state, requestId, bitId, versionId, artifactId, runtimeUrl, url,
claimed, expiresAt, draft}; the helper shows its `url`, the bit's page.
Unclaimed receipts include the deadline. Connected helper uploads instead
return `draft: true`, a draft `url` where the maker previews it, confirms its
caption and publishes it, the `versionId` it becomes, and an expiry, with no
runtime URL. The next upload names that pending version as `expectedVersionId`.
The helper reports drafts as unpublished and skips public-content
verification. It sends `publish: true` only when given --publish (tool input
publish), for a human who explicitly asked to skip preview, and then needs a
caption (caption_required, checked before upload); Control publishes that
version at once, replacing any draft. The same content as a saved draft is sent
again with the flag, naming the draft as `expectedVersionId`. A guest version
is live anyway. artifactId is the lowercase SHA-256 of compact UTF-8
JSON `{"files":{"path":"sha256 of file bytes"}}`, with paths sorted lexically.
The helper computes that same manifest digest to recognize unchanged content.

## Bundles and preview

A bundle is static files with a root index.html, the bit as it opens: laid out
at 390×693 CSS pixels for checking and responsive on every phone. A root
preview.html is optional: the 390×520 interactive preview the feed shows. check
warns when it is missing, because the feed then shows index.html scaled into
that box. Differ reserves the paths __differ/, __dfr/, -/, v/ and uploads/;
check refuses files under them and any reference to /__differ/ or /__dfr/. Differ adds its
SDK, /__differ/sdk.js, to every page of a bit itself.

preview serves the bundle on loopback with a stand-in for that SDK at the head
of every page a browser opens or frames, and a feed page at /__differ/ that
frames preview.html at 390×520 and index.html at 390×693. It follows the
feed protocol: a frame hears nothing before its differ:ready, then
differ:show, and the open index.html then hears differ:open with the state a
preview opened it with, or null. Presses on the preview are forwarded as
differ:pointer; a vertical drag is the feed's and cancels the gesture.
differ:open counts only from preview.html within a second of a tap, and
differ:close only from index.html, which closes it. Open and close are logged
on the page and in the console. Stateful bundles (rules.html) need a runtime
preview instead.

rehearse (rehearse_content) runs the two pages under Differ's own SDK instead
of the stand-in. It reads skill://publish-content/scripts/differ.js from the
publisher's /mcp, refuses it unless it matches the digest and size its skill
lists it with (sdk_unavailable), and serves the bundle on loopback with that
SDK inline at the head of each page, where the content Worker puts it; --sdk
FILE uses a file instead. It starts an installed Chrome, Chromium, Edge or
Brave headless with a temporary profile (DIFFER_CHROME names one;
browser_not_found says where it looked) and opens each page as a page of its
own with a stand-in for its host, as the phone app shows one, with the
processor slowed to about a mid-range phone's speed: it first times this
computer over a fixed piece of work (machine.paceMs) and slows it by how fast
it is against the computer the budgets were set on (machine.slowed, four
times there). preview.html opens at 390×520 with what the Android app
holds a card to on its address (#differ:fps=30&dpr=1.5&rest=10000), is left
two and a half seconds unshown, then hears differ:show; the rehearsal waits
for differ:rested, looks at the resting page four times and at what its
processes use, and puts a finger down for differ:woke. index.html opens at
390×693 with #differ:dpr=2, hears differ:show and differ:open with null, runs
six seconds untouched and hears differ:hide. The camera and the microphone
are refused and counted. The answer is {rehearsed, directory, sdk, machine,
card, open, findings, unjudged, note}: each finding is {code, page, message,
recovery}, and unjudged lists the same way what this computer could not
tell. A page is weighed by how busy it keeps the slowed processor's main
thread; where machine.graphics is "software" the processor draws the pixels
too, so only the page's own code, styles and layout are weighed there and
its drawing is listed in unjudged (weight_not_judged). A page that asked for
WebGL (webgl) where the browser could make it none (webglUnavailable) ran
without it: what it drew and how heavy it is are not judged, and it is
listed in unjudged (webgl_unavailable). What a page's drawing
asks of a phone's graphics chip is weighed on no computer, and the note says
so. card.pictures and
open.pictures name PNG files in a temporary folder, which the tool also
returns as images. Nothing is uploaded. A bundle with rules.html is refused
(runtime_rehearsal_required).

## A creator's place

A place is a connected creator's own page behind their profile, at most 8 MiB;
there are no guest places (connection_required). `place APP` (publish_place)
sends PUT /v1/publishing/place/draft with the account's bearer and {files
[{path, base64 content}]}, plus `publish: true` with --publish. The answer is
{url, live, draft, publishedAt, reviewUrl}: reviewUrl, the app page where the
creator looks at the draft in their profile's frame and publishes it, comes
only while it waits as a draft. `place-publish` (publish_place_draft) sends
POST /v1/publishing/place/draft/publish {} and answers the place without
reviewUrl; with no draft it is place_draft_not_found. A place has no journal or
binding: an upload replaces the draft and an uncertain one is sent again.
Control checks differ.json and the files as it does for the app's own upload.

## Claims and ownership

GET /v1/publishing/bits/{id} is public: {id, ready, claimed, expiresAt, url,
bit}; bit names its owner's handle only once claimed. No public binding, bit,
feed, runtime or URL grants ownership. Opening the claim link claims nothing;
the web app's verified sign-in binds the bit to that person's handle with the
caption they confirm, keeps every bit and version ID and ends the guest pass.
Later guest versions are refused (owner_conflict); an exact earlier request
still returns its receipt.

A connected account is its handle: GET /v1/publishing/account returns
{handle}. The helper uploads a guest bit's next version as the account once the
bit is claimed under that handle, and stops before upload when another creator
owns it. Connecting claims nothing: unclaimed guest bits keep using their pass.

## Connections

The stdio bridge uses the OAuth device flow for deliberate browser approval:
POST /oauth/device (client_id differ-plugin, resource <publisher>/mcp, scope
"profile bits:write", and optionally agent (claude-code, codex, pi, opencode or
grok) and agent_name, the name its person gave the agent, at most 40
characters on one line; Differ names the connection from them, as "Grok" or
"Marvin (Grok)"), POST /oauth/token with the device_code grant and then
refresh_token grants, and POST /oauth/revoke on disconnect. Tokens are opaque;
access lasts 15 minutes and a connection 30 days. Refresh tokens rotate and a
replayed one revokes the connection. Concurrent refresh is serialized locally.

The private mode-600 config holds {url, mode, accessToken, refreshToken,
expiresAt, accountHandle}. No tokens appear in receipts or normal tool output.
A token Control refuses (401 reconnect_required) stops publishing; the helper
never falls back to guest. A connection saved for another publisher fails with
target_changed: run connect. Disconnect revokes the grant before selecting
guest mode. The web app's /connect page can revoke other connections.

Remote MCP at <publisher>/mcp offers get_profile, publish_bit, draft_bit,
post_bit, get_bit, publish_as_me, edit_caption, upload_place_as_me and
publish_place_as_me; the bit tools' inputs name caption, parentBitId and
parentVersionId, and publish_as_me's expectedVersionId. No tool answers with a credential. publish_bit publishes a
temporary 24-hour guest bit in one call, retry-safe by requestId, with no
claim link; keeping it means connecting and publishing it with publish_as_me.
Every refusal carries a next step. Protected tools advertise OAuth scopes and return MCP
authorization challenges. Discovery uses RFC 9728 and OAuth
authorization-server metadata, exact registered redirects, authorization code +
S256 PKCE, resource validation, and revocation. Dynamic client registration is
supported for current host interoperability; client metadata documents (CIMD)
are not yet supported. Production host acceptance still needs testing in each
host; this is not a claim of App Directory approval or mobile file access.

## Plugin updates

Claude Code auto-updates a third-party marketplace only when its user turns it
on; marketplace.json cannot. When Differ was installed from its Claude Code
marketplace with auto-update off, or with every plugin update switched off by
DISABLE_AUTOUPDATER, DISABLE_UPDATES or CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC,
publisher_status and connection_status answer with `updates`, and
`updates.offer` while it is off. The agent offers once; plugin_updates with
turnOn, sent only after the human agrees, sets autoUpdate on the differ entry
of extraKnownMarketplaces in the user's Claude Code settings.json and changes
nothing else. It never sets FORCE_AUTOUPDATE_PLUGINS: lifting a switched-off
updater is the human's choice. Other agents and the directory listing get no
`updates`.

## Durable local state

Keep differ-bit.json with source: {version: 1, publisher, bitId, versionId,
caption}, the caption being the words this directory last gave the bit, with
that upload or in an edit since ("" when none). This public binding is excluded
from uploads and does not grant editing permission. Keep .differ/state.json private: it contains the guest proof,
upload pass and claim link, requests, receipts and earlier bits' handoffs when
intentionally starting new bits. Never delete uncertain pending state.
Destination and account changes stop; bind is deliberate conflict recovery after
reviewing the current version. Bindings and journals made for another publisher
stop with target_changed.

A differ-post.json or a .differ journal from a helper before 0.7.0 stops every
command (stale_binding, stale_state) and is never read or uploaded: remove it,
keeping any claim link it holds, then bind DIR --bit ID or publish with --new.
Unsupported saved configurations fail closed instead of silently changing
identity.
