# Publishing with the Differ connector

The connector's tools run on Differ's server and cannot read the human's files.
A bit travels in the call, base64 encoded: on its first upload every finished
file, with `index.html` at the root, and after that
[only what changed](#sending-only-what-changed). One call holds 4 MiB. Keep a
bit light: compress images (JPEG or WebP), prefer SVG and CSS to bitmaps, and
leave out anything it does not use. No tool answers with a credential, and
none needs one: a guest needs nothing, a connected creator's sign-in is the
host's.

Every refusal is JSON with a `code` and a `message` that says what to do next;
do that, and tell the human plainly when it needs them. A call too large to
run says it is too large: make the bit lighter and retry, send it in
[several calls](#a-bit-too-large-for-one-call), give the human a .zip of the
content with `index.html` at its root for Differ's Create page, or, on a
computer, install the Differ plugin, whose helper publishes bits up to 20 MiB
from disk.

The connector's sign-in belongs to the human's account, not this machine, so
in a cloud sandbox it is usually already connected: check `get_profile` before
asking them to sign in.

## As a guest

Posting is public: a posted bit opens for anyone with its link at once. Before
that, a guest has a draft space: a draft nobody else can find, which the human
looks at through a private preview link and changes as often as they like.
Tell the human which one they have.

1. `draft_bit` saves the bit as a draft: a `draftId` UUID saved before the
   first draft and sent again with every change, a fresh `requestId` UUID per
   upload, an optional `caption` and `files` as `{path, content}` pairs,
   content base64 encoded. Give the human its `previewUrl` and say it is a
   draft, not posted; the link shows it for an hour, and retrying the identical
   call answers a new one. A change is another `draft_bit` with the same
   `draftId`, which replaces the draft: send only what changed, or every file
   again.
2. When the human asks to post it, ask for its caption in their own words if
   they have not given one, and call `post_bit` with the `draftId`, the
   `versionId` `draft_bit` answered for the draft they looked at, and that
   caption. Give them the public `url`: it is live by link until `expiresAt`,
   24 hours after the first draft.
3. When the human asks to publish or post the bit as it is, `publish_bit` posts
   it in one call, with a fresh `requestId` saved before sending, an optional
   `caption` and the `files`. After an uncertain response, retry the identical
   call: the same `requestId` answers the same bit. Give them the public `url`
   and say it lasts 24 hours.
4. A posted bit changes by drafting again, with its `draftId` (or, for a bit
   posted with `publish_bit`, its `requestId` as the `draftId`), and posting
   that draft: the bit keeps its link. What changed since it was posted goes
   alone, as changes to the posted `versionId`. Never post a change as another
   bit.
5. Offer once to keep a posted bit. If they want to, they connect their Differ
   account through the host's sign-in, you ask them for its caption in chat,
   and you publish the same files with `publish_as_me`, a fresh `id` and
   `"publish": true`. That is a permanent bit in their name, with a new link.
6. An unposted draft is gone at `expiresAt`. Past the guest limits a refusal
   says so: connecting lifts them.

## As the connected creator

`get_profile` names the connected creator. To connect, the human signs in
through the host's own sign-in for this connector; connecting never claims
earlier guest bits. `publish_as_me` creates a bit under a fresh UUID `id`, or
uploads a new version of a bit the creator owns given its `id` and
`expectedVersionId`, with every file in the call or only what changed. Never
fall back to guest publishing if it fails for lack of a connection.

The creator's uploads are drafts. The bit keeps showing what it showed (a new
bit shows nothing) until the creator previews the draft at the receipt's
`url`, confirms its caption and publishes it. A bit holds one draft: the next
upload replaces it, naming the draft's `versionId` as `expectedVersionId`.
The draft keeps the `caption` you suggest, if any. The receipt's `expiresAt`
is when an unpublished draft lapses. Add `"publish": true` to the request only
when the human explicitly asked to publish now without previewing; it then
goes live at once, replacing any draft, and needs the `caption` they confirmed.

## Sending only what changed

After a bit's first upload, a change travels alone. In place of `files`,
`publish_as_me` and `draft_bit` take `changedFiles`, each new or changed file
whole as a `{path, content}` pair, and `removedPaths`, the paths that go,
with `expectedVersionId` set to the `versionId` your last upload of the bit
answered. Every other file stays as that version has it. Differ checks the
version the changes make as it checks one sent whole, so a refusal means what
it always means, and the answer's `paths` lists every file the new version
holds: compare it with what you meant to be there.

Changes are made to exactly the version they name. When the bit has moved on
from it (a version_conflict refusal), or you no longer hold that version's
files, send every file as `files` again. A bit's first upload sends every
file too, a diff's as much as any, and so does `publish_bit`.

A file sent again as it was changes nothing, so one you are not sure of can
go again. That is also how a creator's draft is published as it is once the
human asks for that: `publish_as_me` with `"publish": true`, the caption they
confirmed, and any one of the draft's files as `changedFiles`. Changes cannot
be empty, and Differ keeps the rest.

## A bit too large for one call

A bit may weigh 20 MiB and one call holds 4 MiB, so a heavy bit goes up in
several calls. Every call has to leave a whole bit by Differ's rules:
`index.html` and `preview.html` there, and no file referring to one that is
not there yet.

1. The first call sends, as `files`, a small stand-in `index.html` and
   `preview.html` with the files that refer to no others: pictures, sounds,
   fonts.
2. Each call after it sends more as `changedFiles`, with `expectedVersionId`
   set to the `versionId` the call before answered, and every file after the
   files it refers to: a stylesheet after its pictures, a script after the
   modules it imports.
3. The last call sends the real `index.html` and `preview.html` the same way.

A guest's calls are `draft_bit` with one `draftId`, then `post_bit`. A
creator's are `publish_as_me` with one `id`, with `publish` only on the last
call, and only when the human asked to publish now. Give the human the link
after the last call: until then the draft shows the stand-in pages. A file
travels whole, so one that no call can hold, about 3 MiB, has to be made
lighter. A bit that is already up needs no stand-ins: its changed files go
in as many calls as they need.

## The creator's place

`upload_place_as_me` uploads the connected creator's place, made as
[place](references/place.md) says, with every file base64 encoded in the call and the
whole call under 4 MiB. It is saved as the place's draft, replacing any draft
before it, and the answer's `reviewUrl` is where the creator looks at it in
their profile's frame and publishes it. When they ask you to publish the
draft, call `publish_place_as_me`. Add `"publish": true` to the upload only
when the human explicitly asked to publish the place now without looking at
it first; it then replaces their live place at once.

## Reading and diffing

`get_bit` reads a bit's public state and version identifiers; it grants
no editing or claiming rights. For a diff, add `parentBitId` and
`parentVersionId` to the first publishing request, with the maker's own
caption. Later uploads of that diff send its own bit `id` and the last
`versionId` you uploaded as `expectedVersionId`, with every file or only what
changed; the parent may be left out, since the diff keeps it.
