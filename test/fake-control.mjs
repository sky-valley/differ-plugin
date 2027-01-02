import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

// An in-process stand-in for Control's publishing surface (gdiffer
// services/control/internal/content). It enforces the parts of the wire
// contract the plugin depends on (routes, bearer rules, strict JSON bodies,
// receipts and OAuth errors) and records every request it receives.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const deviceGrant = 'urn:ietf:params:oauth:grant-type:device_code';
class Rejection { constructor(status, body, headers = {}) { Object.assign(this, { status, body, headers }); } }
const reject = (status, code, message, headers) => { throw new Rejection(status, { code, message }, headers); };
const oauthReject = (status, error, description) => { throw new Rejection(status, { error, error_description: description }); };
const hex = () => randomBytes(32).toString('hex');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));

export async function fakeControl() {
  const requests = [], bits = new Map(), grants = new Map(), devices = new Map(), failures = [], places = new Map();
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString();
      let body;
      try { body = text ? JSON.parse(text) : undefined; } catch { body = text; }
      const path = new URL(req.url, control.origin).pathname;
      const entry = { method: req.method, path, authorization: req.headers.authorization, contentType: req.headers['content-type'], body };
      requests.push(entry);
      let status = 200, value, headers = {};
      try { [status, value] = route(req.method, path, req.headers, body); }
      catch (error) {
        ({ status, body: value, headers } = error instanceof Rejection ? error : { status: 500, body: { code: 'fake_failed', message: String(error) }, headers: {} });
      }
      Object.assign(entry, { status, response: value });
      if (path.startsWith('/runtime/')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>live</h1>'); return; }
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(value));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const control = {
    origin: `http://127.0.0.1:${server.address().port}`, requests,
    // Requests the plugin made, without the public content check after publishing.
    calls: () => requests.filter(r => !r.path.startsWith('/runtime/')),
    reset() { requests.length = 0; },
    bit: id => bits.get(id),
    place: handle => places.get(handle),
    // Deliberately not derivable from capabilities: the plugin must use the one it was given.
    claimUrl: (id, proof) => `https://claims.test/private/${id}#${proof}`,
    failNextVersion(status, code, { commit = false } = {}) { failures.push({ status, code, commit }); },
    claim(id, handle, caption) { const bit = bits.get(id); bit.owner = handle; bit.versions.at(-1).caption = caption; },
    // Its maker publishes the draft in Differ with the caption they confirm:
    // the draft's version goes live under its own id.
    publishDraft(id, caption) { const bit = bits.get(id); const { basedOn, expiresAt, ...version } = bit.draft; bit.versions.push({ ...version, caption }); delete bit.draft; },
    // Its maker edits the caption in Differ, from the bit's own menu.
    editCaption(id, caption) { const bit = bits.get(id); bit.versions.push({ ...bit.versions.at(-1), id: randomUUID(), caption }); },
    remove(id) { bits.get(id).deleted = true; },
    // Another holder of the bit's credential publishes behind the plugin's back.
    advance(id) { bits.get(id).versions.push({ id: randomUUID(), caption: 'Elsewhere', createdAt: new Date().toISOString(), files: {} }); },
    approve(handle) { [...devices.values()].at(-1).handle = handle; },
    deny() { [...devices.values()].at(-1).denied = true; },
    revokeAll() { for (const grant of grants.values()) grant.live = false; },
    close: () => new Promise(resolve => server.close(resolve)),
  };
  const challenge = () => ({ 'www-authenticate': `Bearer resource_metadata="${control.origin}/.well-known/oauth-protected-resource", scope="profile bits:write"` });
  const bitURL = bit => bit.owner ? `https://app.test/@${bit.owner}/bit/${bit.id}` : `https://app.test/bit/${bit.id}`;
  const runtimeURL = (id, version) => `${control.origin}/runtime/${id}/v/${version}/`;

  function agent(bearer) {
    const grant = grants.get(bearer);
    if (!bearer?.startsWith('dfa_') || grant?.kind !== 'access' || !grant.live) reject(401, 'reconnect_required', 'Your agent connection expired or was revoked. Reconnect to publish as yourself.', challenge());
    return grant.handle;
  }
  function author(bearer, bit) {
    if (!bearer) reject(401, 'unauthorized', 'Supply this bit\'s upload pass, or connect your account to publish as yourself.', challenge());
    // A deleted bit refuses everyone.
    if (bit?.deleted) reject(410, 'bit_deleted', 'This bit was deleted.');
    if (bearer.startsWith('dfa_')) {
      const handle = agent(bearer);
      if (bit && bit.owner !== handle) reject(403, 'owner_conflict', 'This bit belongs to another creator.');
      return { handle };
    }
    if (!bit) reject(404, 'bit_not_found', 'Bit not found.');
    if (bearer !== bit.uploadToken) reject(401, 'invalid_upload_pass', 'The upload pass is invalid.');
    return { guest: true };
  }
  function strict(headers, body, keys) {
    if (headers['content-type'] !== 'application/json') reject(415, 'content_type', 'Expected application/json.');
    // Control decodes with DisallowUnknownFields, nested structs included.
    if (!only(body, keys)) reject(400, 'invalid_json', 'Supply one valid JSON request.');
  }
  // A version's files as Control names them: each path's SHA-256, and the
  // artifact, the digest of that map with its paths in order.
  const digestsOf = files => Object.fromEntries(files.map(file => [file.path, sha256(Buffer.from(file.content, 'base64'))]));
  const artifactOf = digests => sha256(JSON.stringify({ files: Object.fromEntries(Object.keys(digests).sort().map(path => [path, digests[path]])) }));
  const artifactId = files => artifactOf(digestsOf(files));
  // Receipts carry no per-version page: url is the bit's page (or its draft:
  // a guest's is reviewed and posted on App's Create page).
  // A draft published since reads back as the version it became, and only a
  // draft that still waits says when it lapses.
  const receiptView = (bit, receipt) => {
    const { draft, ...posted } = receipt;
    if (!draft || bit.versions.some(version => version.id === receipt.versionId)) return { ...posted, runtimeUrl: runtimeURL(bit.id, receipt.versionId), url: bitURL(bit), ...(bit.owner ? { claimed: true } : { expiresAt: bit.expiresAt }) };
    const lapses = bit.draft?.id === receipt.versionId ? { expiresAt: bit.draft.expiresAt } : {};
    return bit.owner ? { ...receipt, claimed: true, url: `${bitURL(bit)}/draft`, ...lapses } : { ...receipt, url: `https://app.test/create/${bit.id}`, ...lapses };
  };
  // Control's caption rule, checked when a caption is sent: an upload's
  // caption is optional (the agent's suggestion) unless a person publishes it now.
  const validCaption = caption => typeof caption === 'string' && !!caption.trim() && [...caption].length <= 200 && Buffer.byteLength(caption) <= 800
    && !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(caption) && caption.split('\n').length <= 4;
  // Control's standingCaption (gdiffer decision 0248): a posted bit keeps the
  // caption it has unless an upload brings words the bit has never had. One
  // that brings none, or repeats a caption the bit has or had, says nothing
  // new about the caption.
  const standingCaption = (bit, caption) => {
    const current = bit?.versions.at(-1);
    if (!current) return caption;
    return (!caption || bit.versions.some(version => version.caption === caption)) && current.caption ? current.caption : caption;
  };
  function publish(id, headers, body) {
    const bit = bits.get(id); const as = author(bearerOf(headers), bit);
    strict(headers, body, ['requestId', 'caption', 'expectedVersionId', 'files', 'changedFiles', 'removedPaths', 'artifactId', 'parentBitId', 'parentVersionId', 'publish']);
    const listed = files => files === undefined || (Array.isArray(files) && files.every(file => only(file, ['path', 'content'])));
    const paths = body.removedPaths === undefined || (Array.isArray(body.removedPaths) && body.removedPaths.every(path => typeof path === 'string'));
    if (!uuid.test(body.requestId) || !listed(body.files) || !listed(body.changedFiles) || !paths || !['undefined', 'string'].includes(typeof body.artifactId)) reject(400, 'invalid_publication', 'Supply valid bit, request and expected version identifiers.');
    // Control's upload of changes (gdiffer decision 0249): the files that are
    // new or changed and the paths that go, made to the version the upload
    // names. A list that holds nothing counts as left out.
    const changes = !!(body.changedFiles?.length || body.removedPaths?.length);
    if (changes && body.files?.length) reject(400, 'invalid_changes', 'Send every file as files, or only what changed as changedFiles and removedPaths: not both.');
    if (changes && !body.expectedVersionId) reject(400, 'invalid_changes', 'Changes are made to one version of the bit: name it as expectedVersionId.');
    if (!changes && !body.files?.length) reject(400, 'invalid_bundle', 'Supply 1–256 static files.');
    if (body.caption !== undefined && !validCaption(body.caption)) reject(400, 'invalid_caption', 'Supply a caption of 1–200 characters.');
    if (body.publish !== undefined && typeof body.publish !== 'boolean') reject(400, 'invalid_json', 'Supply one valid JSON request.');
    // A person's upload is a draft unless it publishes now; a guest's when it
    // says publish: false, and one that says nothing goes live as before.
    const drafts = as.handle ? !body.publish : body.publish === false;
    if (as.handle && body.publish && body.caption === undefined) reject(400, 'caption_required', "Supply a caption: the maker's own words, 1–200 characters.");
    const failure = failures.shift();
    if (failure && !failure.commit) reject(failure.status, failure.code, 'Injected failure.');
    // Every file is known again by the artifact it makes; changes by what
    // they ask for, since a retry finds the draft they changed replaced.
    const asked = [body.caption ?? '', body.expectedVersionId, body.parentBitId ?? '', body.parentVersionId ?? '', body.publish === true];
    const fingerprint = JSON.stringify(changes
      ? ['changes', digestsOf(body.changedFiles ?? []), [...body.removedPaths ?? []].sort(), body.artifactId ?? '', ...asked]
      : [artifactId(body.files ?? []), ...asked]);
    const saved = bit?.receipts.get(body.requestId);
    if (saved) {
      if (saved.fingerprint !== fingerprint) reject(409, 'request_conflict', 'This request identifier belongs to a different publication.');
      return { ...receiptView(bit, saved.receipt), ...saved.made };
    }
    if (as.guest && bit.owner) reject(403, 'owner_conflict', 'This bit was claimed. Publish its changes as its owner.');
    // Control's checkPublication: the upload names the bit's current version,
    // one only captions were written over since (0248), or the waiting draft
    // made from either. Its base is that version.
    const live = bit?.versions.at(-1), current = live?.id ?? null, expected = body.expectedVersionId ?? null;
    const base = expected !== current && bit?.draft?.id === expected ? bit.draft.basedOn : expected;
    if (base !== current && !(live && bit.versions.some(version => version.id === base && artifactOf(version.files) === artifactOf(live.files)))) reject(409, 'version_conflict', 'The bit changed after this draft.');
    const parent = body.parentBitId ? { bitId: body.parentBitId, versionId: body.parentVersionId } : undefined;
    if (current && parent && (bit.parent?.bitId !== parent.bitId || bit.parent?.versionId !== parent.versionId)) reject(409, 'parent_conflict', 'A version cannot replace its original source.');
    // The whole version: every file sent, or the files of the version named
    // but for those removed, with those changed over them.
    let files = digestsOf(body.files ?? []);
    if (changes) {
      files = { ...(bit.draft?.id === expected ? bit.draft : bit.versions.at(-1)).files };
      for (const path of body.removedPaths ?? []) {
        if (!Object.hasOwn(files, path)) reject(400, 'invalid_changes', `${path} is not a file of the version these changes are made to, so it cannot be removed.`);
        delete files[path];
      }
      Object.assign(files, digestsOf(body.changedFiles ?? []));
    }
    const artifact = artifactOf(files);
    if (body.artifactId !== undefined && body.artifactId !== artifact) reject(409, 'artifact_mismatch', 'These changes do not make the artifactId sent with them. Nothing was saved. Send every file as files instead.');
    const target = bit ?? { id, owner: as.handle, versions: [], receipts: new Map() };
    // A bit not yet published takes the source an upload names and keeps its
    // own when an upload names none.
    if (!current && parent) target.parent = parent;
    bits.set(id, target);
    const versionId = randomUUID();
    // The caption the upload leaves: the version's, or the one its draft
    // suggests. A draft keeps the words it was sent.
    const caption = standingCaption(target, body.caption ?? '');
    const version = { id: versionId, caption: drafts ? body.caption ?? '' : caption, createdAt: new Date().toISOString(), files };
    // A draft waits as the bit's one draft, a guest's for the rest of its
    // day; going live replaces it.
    if (drafts) target.draft = { ...version, basedOn: base, expiresAt: as.handle ? new Date(Date.now() + 7 * 86_400_000).toISOString() : target.expiresAt };
    else { target.versions.push(version); delete target.draft; }
    const receipt = { state: 'succeeded', requestId: body.requestId, bitId: id, versionId, artifactId: artifact, ...(drafts ? { draft: true } : {}), ...(caption ? { caption } : {}) };
    // An upload of changes is answered with every path of the version it
    // made, its retry too. The operation route answers the receipt alone.
    const made = changes ? { paths: Object.keys(files).sort() } : {};
    target.receipts.set(body.requestId, { fingerprint, receipt, made });
    if (failure) reject(failure.status, failure.code, 'Injected failure after commit.');
    return { ...receiptView(target, receipt), ...made };
  }
  // Control's caption edit (gdiffer decision 0248): only a connected agent's
  // token, for a bit its creator posted. The bit takes a version with the
  // current one's files and the new words; the same words again change
  // nothing, and a bit's caption changes ten times an hour.
  function editCaption(id, headers, body) {
    const handle = agent(bearerOf(headers));
    strict(headers, body, ['caption']);
    if (typeof body.caption !== 'string' || !body.caption.trim()) reject(400, 'caption_required', "Supply a caption: the maker's own words, 1–200 characters.");
    if (!validCaption(body.caption)) reject(400, 'invalid_caption', 'Supply a caption of 1–200 characters with at most three line breaks.');
    const caption = body.caption.trim(), bit = bits.get(id), current = bit?.versions.at(-1);
    if (!current || bit.owner !== handle) {
      if (bit && !bit.deleted && !current && bit.owner === handle) reject(409, 'not_published', 'This bit is still a draft. Its caption is confirmed when it is published.');
      if (bit && !bit.deleted && current && !bit.owner) reject(409, 'bit_unclaimed', 'This is a guest bit nobody has claimed. Its caption is set when it is claimed, or by posting it again.');
      reject(404, 'bit_not_found', 'Bit not found.');
    }
    if (bit.deleted) reject(410, 'bit_deleted', 'This bit was deleted.');
    const edited = versionId => ({ bitId: id, versionId, caption, url: bitURL(bit) });
    if (current.caption === caption) return edited(current.id);
    const hour = (bit.captionEdits ?? []).filter(at => at > Date.now() - 3_600_000);
    if (hour.length >= 10) reject(429, 'caption_rate_limited', 'This caption changed a lot in the last hour. Try again later.');
    bit.captionEdits = [...hour, Date.now()];
    bit.versions.push({ id: randomUUID(), caption, createdAt: new Date().toISOString(), files: current.files });
    return edited(bit.versions.at(-1).id);
  }
  function operation(id, request, headers) {
    const bit = bits.get(id); author(bearerOf(headers), bit);
    const saved = bit?.receipts.get(request);
    return saved ? receiptView(bit, saved.receipt) : { state: 'unknown', requestId: request };
  }
  function publicState(id) {
    const bit = bits.get(id);
    if (!bit) reject(404, 'bit_not_found', 'Bit not found.');
    if (bit.deleted) reject(410, 'bit_deleted', 'This bit was deleted.');
    const current = bit.versions.at(-1);
    return { id, ready: !!current, claimed: !!bit.owner, ...(bit.owner ? {} : { expiresAt: bit.expiresAt }), url: bitURL(bit),
      bit: current ? { id, ...(bit.owner ? { handle: bit.owner } : {}), title: '', currentVersionId: current.id,
        versions: bit.versions.map(v => ({ id: v.id, caption: v.caption, runtimeUrl: runtimeURL(id, v.id), createdAt: v.createdAt })), commentCount: 0 } : null };
  }
  function issue(handle) {
    const access = `dfa_${hex()}`, refresh = `dfr_${hex()}`;
    grants.set(access, { handle, kind: 'access', live: true }); grants.set(refresh, { handle, kind: 'refresh', live: true });
    return { access_token: access, token_type: 'Bearer', expires_in: 900, refresh_token: refresh, scope: 'profile bits:write' };
  }
  function token(headers, body) {
    if (headers['content-type'] !== 'application/json' || !only(body, ['grant_type', 'client_id', 'device_code', 'refresh_token', 'resource', 'scope'])) oauthReject(400, 'invalid_request', 'Send OAuth parameters as strings.');
    if (body.resource !== `${control.origin}/mcp`) oauthReject(400, 'invalid_target', 'Use the Differ MCP resource.');
    if (body.grant_type === 'refresh_token') {
      const grant = grants.get(body.refresh_token);
      if (grant?.kind !== 'refresh' || !grant.live || body.client_id !== 'differ-plugin') oauthReject(400, 'invalid_grant', 'Reconnect your agent.');
      grant.live = false;
      return issue(grant.handle);
    }
    if (body.grant_type !== deviceGrant) oauthReject(400, 'unsupported_grant_type', 'Unsupported grant type.');
    const device = devices.get(body.device_code);
    if (!device || device.used || body.client_id !== 'differ-plugin') oauthReject(400, 'invalid_grant', 'Authorization expired or was already used.');
    if (device.denied) oauthReject(400, 'access_denied', 'Connection declined.');
    if (!device.handle) oauthReject(400, 'authorization_pending', 'Finish sign-in in your browser.');
    device.used = true;
    return issue(device.handle);
  }
  const bearerOf = headers => /^Bearer (.+)$/.exec(headers.authorization ?? '')?.[1];
  // A creator's place, as Control's places_agents.go answers it: an upload
  // carries its reviewUrl while it waits as a draft; a publish does not.
  const placeView = (handle, place) => ({ url: `https://${handle}.places.test`, live: !!place.live, draft: !!place.draft,
    ...(place.live ? { publishedAt: place.publishedAt } : {}) });
  function uploadPlace(headers, body) {
    const handle = agent(bearerOf(headers));
    strict(headers, body, ['files', 'publish']);
    if (!Array.isArray(body.files) || !body.files.every(file => only(file, ['path', 'content'])) || !body.files.some(file => file.path === 'index.html')) reject(400, 'invalid_publication', 'Supply the place\'s files with index.html at the root.');
    const place = places.get(handle) ?? {};
    places.set(handle, place);
    place.draft = artifactId(body.files);
    if (!body.publish) return { ...placeView(handle, place), reviewUrl: 'https://app.test/create/place' };
    return publishPlace(headers, {}, handle);
  }
  function publishPlace(headers, body, handle = agent(bearerOf(headers))) {
    strict(headers, body, []);
    const place = places.get(handle);
    if (!place?.draft) reject(404, 'place_draft_not_found', 'There is no place waiting to publish.');
    Object.assign(place, { live: place.draft, publishedAt: new Date().toISOString() });
    delete place.draft;
    return placeView(handle, place);
  }

  function route(method, path, headers, body) {
    let match;
    if (method === 'GET' && path === '/v1/publishing/capabilities') return [200, { appOrigin: 'https://app.test', limits: { files: 256, bytes: 20 << 20, wireBytes: 29 << 20 } }];
    if (method === 'GET' && path === '/v1/publishing/account') return [200, { handle: agent(bearerOf(headers)) }];
    if (method === 'POST' && (match = /^\/v1\/publishing\/bits\/([^/]+)\/reservation$/.exec(path))) {
      strict(headers, body, ['ownerProof']);
      const [, id] = match;
      if (!uuid.test(id) || !/^[a-f0-9]{64}$/.test(body.ownerProof)) reject(400, 'invalid_reservation', 'Supply a bit identifier and a 64-character owner proof.');
      const existing = bits.get(id);
      if (existing && existing.ownerProof !== body.ownerProof) reject(409, 'bit_conflict', 'That bit already exists.');
      const bit = existing ?? { id, ownerProof: body.ownerProof, uploadToken: hex(), expiresAt: new Date(Date.now() + 86_400_000).toISOString(), versions: [], receipts: new Map() };
      bits.set(id, bit);
      return [201, { ...publicState(id), uploadUrl: `${control.origin}/v1/publishing/bits/${id}/versions`, uploadToken: bit.uploadToken, claimUrl: control.claimUrl(id, bit.ownerProof) }];
    }
    if (method === 'POST' && (match = /^\/v1\/publishing\/bits\/([^/]+)\/versions$/.exec(path))) return [200, publish(match[1], headers, body)];
    if (method === 'GET' && (match = /^\/v1\/publishing\/bits\/([^/]+)\/operations\/([^/]+)$/.exec(path))) return [200, operation(match[1], match[2], headers)];
    if (method === 'PUT' && (match = /^\/v1\/publishing\/bits\/([^/]+)\/caption$/.exec(path))) return [200, editCaption(match[1], headers, body)];
    if (method === 'GET' && (match = /^\/v1\/publishing\/bits\/([^/]+)$/.exec(path))) return [200, publicState(match[1])];
    if (method === 'PUT' && path === '/v1/publishing/place/draft') return [200, uploadPlace(headers, body)];
    if (method === 'POST' && path === '/v1/publishing/place/draft/publish') return [200, publishPlace(headers, body)];
    if (method === 'POST' && path === '/oauth/device') {
      if (!only(body, ['client_id', 'resource', 'scope', 'agent', 'agent_name']) || body.client_id !== 'differ-plugin') oauthReject(400, 'invalid_client', 'Device login is available for the Differ creator plugin.');
      if (body.resource !== `${control.origin}/mcp` || body.scope !== 'profile bits:write') oauthReject(400, 'invalid_target', 'Use the Differ MCP resource.');
      const code = hex(), id = hex();
      devices.set(code, {});
      return [200, { device_code: code, user_code: 'ABCDE12345', verification_uri: 'https://app.test/connect', verification_uri_complete: `https://app.test/connect/${id}`, expires_in: 600, interval: 0 }];
    }
    if (method === 'POST' && path === '/oauth/token') return [200, token(headers, body)];
    if (method === 'POST' && path === '/oauth/revoke') {
      const grant = grants.get(body?.token);
      if (grant && body.client_id === 'differ-plugin') for (const other of grants.values()) if (other.handle === grant.handle) other.live = false;
      return [200, {}];
    }
    if (method === 'GET' && path.startsWith('/runtime/')) return [200, null];
    reject(404, 'not_found', 'No such route.');
  }
  return control;
}
