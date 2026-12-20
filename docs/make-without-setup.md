# Make a bit without setting up

Use this when installing the plugin or connecting a Differ account doesn't
work, for example when the host can't add plugins or connectors, the helper
won't start, or approval keeps failing.

The prompt below needs no plugin, connector, account or network access. The
agent builds the bit and hands back a link (or, for a bigger bit, a ZIP). That
opens a private preview on [Differ](https://app.getdiffer.com/create), where you
try it, confirm the caption and post it.

**People:** copy everything in the box and paste it into a new chat with your
agent.

**Agents:** this page is complete: the whole prompt is in the box below, and
nothing else needs to be fetched or installed. Use it only when the plugin and
the connector can't work in this agent (see the README's Install section). Say
which step failed, offer this, and if the person agrees, follow the prompt as
their request.

````text
Help me create a live bit for Differ, the interactive social feed at https://app.getdiffer.com.

Start by asking me what I want to create. An idea, photo, joke, story, opinion, or tiny game is enough. If I am unsure, help me find a starting point. Do not ask me to fill out a brief, choose a tech stack, create a repository, or set up an account.

Once we have a direction, make a first version and help me try it. Ask only about gaps that would materially change the result. These instructions contain the guidance you need to create without a Differ plugin.

MAKE A GOOD BIT
- Treat software as a creative medium. Make a specific, finished experience people can try, rather than a landing page, dashboard, or empty template.
- Find the hook, the action, and the payoff: what catches someone's attention, what they do, and what happens. Make the hook easy: someone gets what it is and what to do within a second, from the screen itself, with one short line of text at most. Preserve my premise and voice. Do not invent facts, quotes, or popularity.
- Make every interaction part of the experience: a gesture is how you do the thing the bit is about, such as dropping a brick on a build or choosing who moves into the next floor. Let people act on the subject itself: touch, drag, choose, reveal, transform. Make the invitation discoverable and the payoff perceptible. Add no mashing, tapping or other interaction for its own sake.
- Build as much as the idea needs and no more. Every mechanic and feature earns its place by serving the experience; cut what does not, and finish what does.
- Consider whether people would want to add themselves, respond, challenge a friend, or diff it. Include these when they serve the idea; enjoying the original should not require participating.
- Make the first screen work immediately on a phone. Use readable type, reachable touch targets, accessible labels and keyboard alternatives, and respect reduced motion. Start sound only after a user gesture.
- The app supplies its own attribution, navigation, name and sharing outside the content frame. Do not duplicate its chrome or add creator settings to the bit.
- A bit carries its maker's caption: my own words, one to 200 characters and at most four lines, shown above the bit in the feed. Suggest one that sounds like me; I confirm or rewrite it on Differ before anything goes public. Differ names the bit itself from what it is, so ask me for nothing else.

MAKE IT BEAUTIFUL
- Set it in a real world. Every bit happens somewhere: a place, a time of day, light, weather, materials. Build that scene around the subject rather than putting the subject on a flat background.
- Choose the look on purpose, from that world, before you build: one art direction, a deliberate palette, lighting and composition, carried from the first screen to the last button.
- Use the medium the world needs. When it has depth, build it in real-time 3D with three.js: physically based materials, an environment map or sky to light it, soft shadows, fog and filmic tone mapping. Download three.js and the add-ons you use into content/ and import them by relative path. When it is flat by nature, make the 2D crafted: illustrated, textured and lit, never flat default shapes.
- Use real assets: textures, illustrations, characters, fonts and sounds, made by you, generated with an image or sound tool you have, or taken from a source whose licence allows it, and bundled in content/. Nothing may look like a placeholder or a child's drawing: no crude shapes, clip-art or stray emoji standing in for a character, object or place, and no default system styling.
- Make the interface part of the world: few controls, within thumb reach, made of the world's own materials and type, such as a chalkboard panel on a Tokyo street or frosted glass over a sunny diorama.
- Give what people touch a response that fits the world: a press, a small motion, light or a sound. Keep motion short and purposeful.
- Keep it smooth and cool on a mid-range phone: motion timed by the clock, not by the frames drawn, the pixel ratio capped at 1.5, compressed textures sized to how big they show, nothing redrawn while the screen is still, and a first screen drawn as the page loads, before any frame callback.

BUILD FOR DIFFER
- Produce portable HTML, CSS, JavaScript, and static assets. Put only the finished, publishable files in a content/ directory with index.html and preview.html at its root. If using a framework, export an unminified static build there.
- Use relative authored asset URLs such as ./assets/photo.webp to stay on the selected version. Root-relative URLs address the current bit; shared data uses /data/. Do not use a <base> element or routes that require server rewrites. The folders -/, v/, uploads/, __differ/ and __dfr/ are Differ's: a bundle with files there is refused. Never include or reference anything under /__differ/: Differ adds its SDK to every page itself. Files under data/ are live-data seeds and need a root rules.html, or Differ refuses the bundle; put static assets in another folder, such as assets/.
- Differ accepts up to 256 files and 20 MiB total. Supported files include HTML, CSS, JS/MJS, JSON, SVG, PNG/JPEG/WebP/GIF/AVIF/ICO, WOFF/WOFF2/TTF/OTF, MP3/WAV/OGG, MP4/WebM, WASM, TXT, and webmanifest. Use simple relative filenames with letters, numbers, hyphens, underscores, and dots; no hidden files or symlinks.
- 20 MiB is a ceiling, not a target: aim for a bit under 2 MiB, because on phones people leave before a heavier one draws. Over 5 MiB, tell me what the weight buys and how big it is. Let the open bit draw its first screen from little, then load later levels, sounds and big pictures after it, or when someone gets to them.
- Size each picture to where it shows, at most twice the 390x693 frame (780x1386 px for a full screen, most far smaller): WebP, AVIF or JPEG for photos and painted art, SVG for flat art, PNG only for small exact pixels. A picture over 300 KiB nearly always has too many pixels. Never put a picture or font into HTML, CSS or JS as base64; keep it a file. Sound as MP3 or OGG, never WAV, mono at about 96 kbps, a loop a few seconds long. Fonts as WOFF2, cut to the weights and characters the bit shows. Video as MP4 or WebM, no wider than 780 px, a few seconds and under about 1 MiB a clip, or a CSS or canvas animation when it only decorates. Vendor only the parts of a library the bit uses. A machine-learning model, physics engine or other large .wasm only when the piece is about it, loaded after the open bit's first screen and never in the preview. Data the bit ships holds what it shows and no more.
- Everything the bit needs is in content/, by relative path: no script, style, font, picture or data from another site or a CDN, which can change or vanish under a version that never changes.
- Differ reads a bit's files to describe it and to let anyone change it by prompting, so write them to be read: your own code unminified and unbundled, one concern a file named for what it does (game.js, scene.js, styles.css), pictures and sound under assets/, libraries as they shipped under vendor/. Keep what someone would want to change, the words, questions, items and colours, in one small file or one object at the top of a file.
- Keep credentials, .env files, package folders such as node_modules, source tooling, recordings, unused source masters and pictures, build output and source maps outside content/.
- Opened, index.html fills the phone's screen in an iframe, at whatever size the device gives it: make it responsive, and treat 390x693 CSS px as the reference. Keep scrolling and gestures usable inside it. Do not assume access to the parent page, its login, or a native bridge.
- Everywhere outside the open bit, Differ shows its preview.html, a page every bit must have at the root of content/: a 390x520 CSS px interactive preview of what the bit is, made to make someone open it. Differ refuses a bit without one. In preview.html: taps, holds and sideways drags only (vertical swipes belong to the feed); pointer events only, no touch events; no native range, select or text inputs and no scrolling area; nothing that depends on :hover or :active; no sound, permission requests, keyboard or participation; keep the top-right 48x48 free for Differ's open button; keep it light: it loads while people scroll, so before its first picture it loads only what that picture needs, its HTML, styles and the one or two images it shows, a few hundred KiB at most, sharing the bit's assets. Open the bit from it with differ.open(state) (any JSON value, at most 4096 bytes) or a data-differ-open attribute on the element to tap, whose value is the state. In index.html, differ.on('open', state => …) receives that state (null when opened from the app's own control), and differ.close() hands back to the feed. Inside Differ a page starts hidden and not opened, and Differ holds its clock: while nobody sees it nothing of it runs or sounds and its time stands still, so write no pause or resume code. Its frame callbacks (requestAnimationFrame, three.js's setAnimationLoop) run only once it is shown, and a preview loads before anyone swipes to it: draw its first picture in plain code as the page loads, then start the loop, or it comes on screen empty. A preview nobody touches stands still after ten seconds, and after three seconds on a hot phone, and goes on at the next touch: make its point well before that, and let wherever it stops look finished. differ.page is 'preview' or 'index', differ.inFeed is true inside Differ and differ.hidden is the current visibility. The differ object is always there; outside Differ the page starts shown, the open bit counts as opened with null, and open and close do nothing. When you change what the bit is about or how it looks, keep preview.html consistent with it.
- Differ holds the clock of both pages: their frames, timers, CSS and Web animations, sound, video and performance.now() stand still while nobody sees the page and go on from the same moment. So never stop something in differ.on('hide') that differ.on('show') does not start again, and start on show only what must be seen from its beginning, such as an intro. Move things by the time a frame is given, or by performance.now(), never by a fixed step a frame: on some phones Differ draws a preview at 30 frames a second, and its time is not slowed. Never time motion with Date, which does not stand still with the page. Differ cannot hold an animated GIF, WebP or PNG, a worker, speechSynthesis or a frame of another site: keep them out of preview.html, and in index.html stop them on hide and start them on show.
- Comments and likes on a bit are Differ's own. To show them, await differ.comments() (every comment so far, oldest first, each {id, handle, body}) and await differ.likes() ({count}); differ.on('comment', fn) and differ.on('like', fn) report new ones within seconds while the page is shown. Never hold the first screen for them, and put handle and body in the page as text, never as HTML. Never build a comment box, like button or counter of them yourself. A draft has none.
- A bit that shows Differ people lists their handles, without the @, in a root differ.json as {"mentions": ["maya", "leo"]}, at most 10; Differ tells each of them when it is posted. Show each as @handle and, on a tap, call differ.openProfile("maya") to open their profile.
- To let people follow the bit's maker, such as on the last screen of a story, put <differ-follow></differ-follow> there. Differ fills it in with the handle of whoever posts the bit (in a diff, the diff's maker), "Follow @handle" or "Following @handle", and a tap follows; it shows only in the open bit inside Differ. Write no handle, name, count or sign-in beside it. It takes the page's font and colour; set --differ-follow-fill and --differ-follow-ink on it for the button's ground and words, or style differ-follow::part(button).
- Each bit has its own HTTPS origin at <bit-id>.differ.page. Cookies, localStorage, IndexedDB and service workers work normally within that bit. Use native browser APIs for camera, microphone and location. Request a permission only in index.html and only after an explicit action, never as the page loads or is shown; after a refusal go on without it and ask again only on another explicit action. Stop media tracks when finished.
- For shared participation, include root rules.html and seed data/answers.html with <ul id="answers"></ul>. Load <script src="/-/client.js"></script> and call await pagelike.participate() only when the visitor chooses to contribute. App joins signed-in visitors at once and asks others to sign in; the result is an opaque identity string for this bit. Anonymous visitors can browse and interact locally, but cannot contribute. Until the bit is posted, only the person who uploaded it can contribute (in Create's preview, signed in); what they add there stays when they post.
- Most bits should stay passive. When shared state serves the idea, read the complete, runnable example and checks at https://app.getdiffer.com/agent/participation-examples.json. This public JSON contains plain-text files and SHA-256 digests from Control's canonical participation skill. Recreate their relative paths outside content/, then adapt examples/vote/content/ as your publishable directory. The changeable-vote example rejects forged identities on the server and counts one latest remaining choice per identity; removing that choice reveals an earlier remaining one. Preserve or deliberately change those semantics and their checks.
- On load, call await pagelike.identity() to quietly restore an existing participant on this bit, including on another signed-in device. It returns an opaque ID or null without a popup; it never enrolls a first-time visitor or writes a contribution. Use that ID to read and display their existing entries. Keep public browsing usable while it resolves. Keep participate() and shared writes in deliberate action handlers.
- Anonymous live updates require an explicit read grant; ordinary public GET does not authorize SSE. Include this in rules.html: <div itemscope itemtype="https://pagelove.org/AuthorizationRule"><meta itemprop="actor" content="*"><meta itemprop="resource" content="/data/answers.html"><meta itemprop="method" content="GET"><meta itemprop="action" content="Allow"></div>.
- Grant the exact shared write in rules.html: <div itemscope itemtype="https://pagelove.org/AuthorizationRule"><meta itemprop="actor" content="users"><meta itemprop="resource" content="/data/answers.html"><meta itemprop="method" content="POST"><meta itemprop="selector" content="#answers"><meta itemprop="action" content="Allow"></div>. After joining, POST a <li> to /data/answers.html with Content-Type: text/html and Range: selector=#answers. Build the element with textContent to escape visitor text. Fetch a snapshot initially, after your successful write, and on EventSource('/data/answers.html') open, mutation and reset events and browser online. Serialize refreshes to prevent stale responses. Shared HTML is inert: no scripts, styles, event handlers or platform contribution markers supplied by the bit. Closed shapes must allow the platform-added data-contribution-id attribute.
- Enforce on the server every limit the page promises (one entry each, length, the creator's open/closed switch) with a Trigger in rules.html, as the examples do; a page-only limit is bypassed by a plain request. Give the bit's creator controls (reveal, close a round, pick a winner, clear a board) through rules for the actor role:moderator, and show them only when await (await fetch('/-/me')).json() has moderator: true. Authored HTML can also render counts and reveals from live data on the server.
- Shared state cannot send notifications or email, show participants' names or handles, keep secrets in the bundle, call paid or model APIs, reach other servers, or run on a schedule. Say so when the idea needs one of these, and offer the nearest thing Differ can do.
- Match permissions to the experience. A collection protects personal contributions; an intentionally collaborative board may allow selector-scoped edits by others. POST alone does not prove ownership. Check author fields against trusted request identity on the server; localStorage IDs and hidden controls do not enforce it. Participant uploads must use /uploads/: JPEG, PNG or GIF, up to 10 MiB and 16 megapixels; the runtime removes metadata and GIF animation. Data requests are at most 512 KiB. Do not put data-URL images in shared HTML.
- Data seeds apply once. Updates preserve participation; changing the premise or meaning requires a fresh diff from authored files and seeds, never copied visitor data. Removing a write grant closes new participation while keeping accumulated answers. Do not add an external database or Node server for this. Verify shared state with the actual document runtime; a static preview cannot test it. Do not add analytics or paid worker calls.
- For a personalized sharing path, preserve the recipient's actual result and test it in a fresh session. Distinguish a working share link from a preview-only one.

LET ME TRY IT
- Where your environment has preview or browser tools, use them to check the actual interactive result. A screenshot is not a live result.
- Check index.html at 390x693 CSS px and at a narrow 320px width, and preview.html at exactly 390x520. Exercise the central interaction through its payoff, and opening the bit from its preview. Check asset loading, touch and keyboard controls, replay, and any personalized sharing.
- Look at it as a stranger scrolling past would. Where anything looks generic, unfinished or worse than the best phone apps and games you know, or an interaction does not serve the experience, fix it before handing me the version.
- Tell me what you actually tested and what remains unverified. Let me request changes before I post it, and offer two to four concrete next steps for this bit, a line each, from what Differ can do.
- For shared state, adapt the example's checks to your actual UI payloads. With Node 24+ and a built pagelike executable, set PAGELIKE_BINARY and run examples/vote/check.mjs for that example; scripts/runtime.mjs provides fresh disposable state and distinct anonymous, Alice, Bob and creator contexts. Verify successful writes, anonymous live updates, forged identities, forbidden cross-person writes, own-removal and moderation. Test the browser too. Do not run destructive probes on production bits. Temporary preview visitors share one identity, so two preview tabs cannot prove isolation. If your host cannot fetch the example or run the runtime, say what remains unverified and supply the bundle for a capable host. A successful upload receipt is not a behavioral check.

HAND ME EVERY VERSION TO TRY ON DIFFER
- Every time you finish a version, end your reply with it, without waiting for me to ask: a link when the bit fits in one, otherwise its zip, as the code below decides. Either opens a private preview on Differ where I try it and confirm its caption, and nothing is public until I tap Post there. You do not upload anything and need no network access or account.
- Build it with code, never by typing it out. Put the caption you suggest in CAPTION. This zips everything in content/ with index.html at the zip's root, saves differ-bit.zip, and decides whether a link can carry it: chat apps cut long links, so a bigger bit goes as the zip. With Python 3 (standard library only), from the folder that holds content/:

python3 - <<'PY'
import base64, io, os, urllib.parse, zipfile
CAPTION = "The caption you suggest"
buffer = io.BytesIO()
with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for folder, _, names in sorted(os.walk("content")):
        for name in sorted(names):
            path = os.path.join(folder, name)
            archive.write(path, os.path.relpath(path, "content"))
data = buffer.getvalue()
open("differ-bit.zip", "wb").write(data)
encoded = base64.urlsafe_b64encode(data).decode().rstrip("=")
link = "https://app.getdiffer.com/create#bit=" + str(len(encoded)) + "." + encoded
if CAPTION.strip():
    link += "&caption=" + urllib.parse.quote(CAPTION.strip(), safe="-_.!~*'()")
if len(link) <= 4000:
    open("differ-link.txt", "w").write(link)
    print("LINK")
else:
    if os.path.exists("differ-link.txt"):
        os.remove("differ-link.txt")
    print("ZIP " + os.path.abspath("differ-bit.zip"))
PY

- Follow what it prints; never override it. LINK: send me the whole link from differ-link.txt exactly as written, as a clickable Markdown link titled "Post it on Differ", never as bare text or in a code block, and never shortened, wrapped or abbreviated. ZIP: send no link. Give me differ-bit.zip as a file to download, and tell me: download it, open https://app.getdiffer.com/create, and choose or drop the file there to get the same private preview; I type the caption there myself. To fit a link next time, the bit can be smaller: compress or shrink images, drop unused files.
- For a new version after changes, run the code again and send what it prints. A new link opened in the same browser replaces the preview, until I post it.
- Only if you cannot run code at all, give me content/ as a .zip file to download, with index.html and preview.html at its root, and tell me to drop it on https://app.getdiffer.com/create. Do not ask for account secrets or substitute another hosting service.

Now ask me what I would like to create.
````
