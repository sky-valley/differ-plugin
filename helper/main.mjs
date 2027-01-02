import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { doctor, check, preview, publish, editCaption, status, getBit, bind, connect, connectingAgents, connectionStatus, disconnect, uploadPlace, publishPlaceDraft } from './client.mjs';
import { errorResult } from './diagnostics.mjs';
import {openTask} from './task-agents.mjs';
import { watchTasks } from './task-watch.mjs';
import { installReceiver } from './task-service.mjs';
import { advanceTask, localTaskView } from './task-runner.mjs';
import { readTask } from './task-store.mjs';
import { prepareTask } from './task-source.mjs';
import { receiveTask } from './task-receipt.mjs';
import { pollTasks, taskCursor } from './tasks.mjs';
import { imageCandidate, inspectVideo } from './media.mjs';
import { rehearse } from './rehearse.mjs';
import { updateStatus, turnOnUpdates } from './updates.mjs';
import metadata from '../package.json' with { type: 'json' };

const error = errorResult;
const output = value => process.stdout.write(JSON.stringify(value) + '\n');
async function mcp() {
  const server = new McpServer({ name: 'differ-local', version: metadata.version });
  const wrap = fn => async args => {
    try { const value = await fn(args); return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value }; }
    catch (e) { return { isError: true, content: [{ type: 'text', text: JSON.stringify(error(e)) }] }; }
  };
  const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
  const directory = z.string().describe('Absolute app directory (content/index.html) or content-only directory (index.html).');
  server.registerTool('publisher_status', { description: 'Check publishing service access, account, and limits. No publication.', inputSchema: {}, annotations }, wrap(doctor));
  server.registerTool('check_content', { description: 'Validate local static files without uploading or publishing. Its warnings say where the bit is heavy or hard for Differ to read (total and preview weight, large files, WAV and unsubset fonts, inlined base64, files loaded from another site, minified source): advice to act on or answer, never a refusal. Reports shared participation as unverified: read the participation reference and examples and rehearse with the real runtime. Does not test authorization, live updates or browser behavior.', inputSchema: { directory }, annotations }, wrap(({ directory }) => check(directory)));
  // The report, and the pictures it names, for an agent that can look at them.
  const rehearsal = wrap(({ directory }) => rehearse(directory));
  server.registerTool('rehearse_content', {
    description: "Before publishing, run the bit's two pages in an installed Chrome as Differ's phone app runs them, under Differ's own SDK, read from the publisher: preview.html as a card of the feed (made ahead of its showing, 30 frames a second, at rest after ten seconds untouched, woken by a touch) and index.html as the open bit, then hidden. Answers what there is to fix, each finding with a way out, and three pictures to look at: the card as it arrives, the card at rest, the open bit. Takes about half a minute and uploads nothing; the pictures are also written to a temporary folder. The processor is slowed four times: a stand-in for a mid-range phone, not a phone.",
    inputSchema: { directory },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async args => {
    const answer = await rehearsal(args);
    if (answer.isError) return answer;
    const { card, open } = answer.structuredContent;
    return { ...answer, content: [...answer.content, ...[card.pictures.arrived, card.pictures.atRest, open.pictures.shown].filter(Boolean).map(path => ({ type: 'image', data: readFileSync(path).toString('base64'), mimeType: 'image/png' }))] };
  });
  server.registerTool('publish_directory', {
    description: 'Upload content when the human asks. Works as a guest without sign-in, or as the deliberately connected creator. A new directory creates a bit; its saved identity uploads a new version of that bit, or replaces its draft, so to update a bit or a diff call it again with the same directory: only the files that changed since its last upload are sent. To update a draft made from another directory, run bind with its bit id first. Connected uploads are drafts: when the receipt has draft:true, say it is not published yet and show its url, where the maker previews it, confirms its caption and publishes it. A guest upload is a draft too: say it is not posted, only they can see it, and show its private claim link and expiry, where they look at it and post it; posting makes it public by link. Never hide them or block publishing to demand sign-in.',
    inputSchema: { directory,
      caption: z.string().optional().describe("The maker's own words shown over the bit: 1–200 characters, at most 3 line breaks, checked before upload. Suggest it and let the maker confirm it; they confirm it again in Differ before the bit goes public. Omit it when the words stay: a posted bit keeps the caption it has, and a draft the one last suggested for it. To change only a posted bit's caption, call edit_caption, which uploads nothing."),
      newBit: z.boolean().optional().describe('true only when the human asked for a separate, unrelated bit from this directory. Omit it to update the bit this directory already published or drafted.'),
      parentBitId: z.string().uuid().optional().describe("For a diff's first upload: the source bit's id, with parentVersionId. Later uploads from the same directory update that diff whether or not you name it again; another parent starts another diff."),
      parentVersionId: z.string().uuid().optional().describe("For a diff's first upload: the source bit's exact version id."),
      publish: z.boolean().optional().describe('true only when the human explicitly asked to publish or post now without previewing, with the caption they confirmed: it goes public at once. Otherwise omit it, and the upload waits as a draft.') },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  }, wrap(({ directory, caption, ...options }) => publish(directory, caption, options)));
  server.registerTool('edit_caption', {
    description: "Change the caption of a bit the connected creator has posted, with nothing uploaded, only when the human asks and with the words they gave or confirmed. The new caption is public at once, and the bit keeps its files and its link. Name the bit by the directory it was published from, or by bitId when it has no directory on this computer. A draft nobody published has no caption to edit: the human confirms one as they publish it. A guest bit changes its caption by publishing it again.",
    inputSchema: {
      directory: z.string().optional().describe('The app or content directory the bit was published from. Omit it, and pass bitId, when the bit has none on this computer.'),
      bitId: z.string().uuid().optional().describe("The bit's id, the UUID in its link, when no directory here was published as it. Otherwise omit it."),
      caption: z.string().describe("The new caption, the human's own words or ones they confirmed: 1–200 characters, at most 3 line breaks.") },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  }, wrap(editCaption));
  server.registerTool('publish_place', {
    description: "Upload the connected creator's place, their own page behind their profile, when the human asks. It is saved as the place's draft and changes nothing visitors see: say it is not published yet and show its reviewUrl, where they look at it in their profile's frame and publish it. There are no guest places.",
    inputSchema: { directory,
      publish: z.boolean().optional().describe('true only when the human explicitly asked to publish the place now without looking at it first; it then replaces their live place at once.') },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  }, wrap(({ directory, publish }) => uploadPlace(directory, { publish })));
  server.registerTool('publish_place_draft', { description: "Publish the connected creator's place draft, replacing their live place. Only when the human asks to publish the place they looked at.", inputSchema: {},
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } }, wrap(publishPlaceDraft));
  server.registerTool('connect_account', { description: 'When the human asks to sign in/connect, start browser approval and return its private link and verification code. Do not approve it on their behalf. This authorizes future bits, not claims of earlier guest bits.',
    inputSchema: {
      agent: z.enum(connectingAgents).describe('Which agent you are. Differ lists this connection under it, so its human can tell their agents apart. Use other when you are none of these.'),
      agentName: z.string().max(40).optional().describe('Only when your human gave you a name of your own, such as a named Grok bot: that name, shown as "Marvin (Grok)". Never make one up.') },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } }, wrap(({ agent, agentName }) => connect({ agent, name: agentName })));
  server.registerTool('connection_status', { description: 'Check the saved connection with Differ, or finish connecting after the human approves the connection link. Respect retryAfter; do not poll in a tight loop.', inputSchema: {}, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } }, wrap(connectionStatus));
  server.registerTool('disconnect_account', { description: 'Only when the human requests it, revoke this agent connection and explicitly return future publishing to guest mode. Existing bits keep their ownership.', inputSchema: {}, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } }, wrap(disconnect));
  server.registerTool('plugin_updates', { description: "Claude Code only: whether Differ's plugin updates itself, which it does not until the human turns it on. When publisher_status or connection_status answer with updates.offer, offer once, in one line, to turn it on. Send turnOn only after the human agrees: it sets autoUpdate on Differ's marketplace in their Claude Code user settings and changes nothing else.",
    inputSchema: { turnOn: z.boolean().optional().describe('true only after the human agreed to turn on auto-update for Differ. Omit it to only report.') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, wrap(({ turnOn }) => turnOn ? turnOnUpdates() : updateStatus()));
  server.registerTool('publication_status', { description: 'Recover a pending publication or verify the saved receipt for a local directory.', inputSchema: { directory }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, wrap(({ directory }) => status(directory)));
  server.registerTool('bind_directory', { description: "Point a directory at an existing bit, or at the connected creator's draft that was never published, so the next publish_directory updates it. Only after the human asked to update that bit and you compared it; local files are not changed.",
    inputSchema: { directory, bitId: z.string().uuid() }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, wrap(({ directory, bitId }) => bind(directory, bitId)));
  server.registerTool('get_bit', { description: 'Inspect a remote bit and its versions before conflict recovery or diffing.', inputSchema: { bitId: z.string().uuid() }, annotations }, wrap(({ bitId }) => getBit(bitId)));
  server.registerTool('image_candidate', { description: 'Create a separate WebP candidate using installed cwebp. Never replaces source or adopts visual quality automatically.', inputSchema: { source: z.string(), output: z.string(), quality: z.number().min(0).max(100).optional() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } }, wrap(({ source, output, quality }) => imageCandidate(source, output, quality)));
  server.registerTool('inspect_video', { description: 'Read recording dimensions, codec, duration and encoded frame rate using installed ffprobe. Not proof of smooth motion or good composition.', inputSchema: { file: z.string() }, annotations }, wrap(({ file }) => inspectVideo(file)));
  await server.connect(new StdioServerTransport());
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  const option = name => { const at = args.indexOf(`--${name}`); return at < 0 ? undefined : args[at + 1]; };
  switch (command) {
    case 'mcp': return mcp();
    case 'doctor': return output(await doctor());
    case 'tasks-install': return output(installReceiver(false,option('agent')));
    case 'tasks-uninstall': return output(installReceiver(true));
    case 'tasks-watch': {
      const controller=new AbortController(); const stop=()=>controller.abort();
      process.once('SIGINT',stop);process.once('SIGTERM',stop);
      try{return await watchTasks({signal:controller.signal,report:output,agent:option('agent')});}
      finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
    }
    case 'task-run': return output(await advanceTask(args[0],{agent:option('agent')}));
    case 'task-open': return openTask(args[0],args.includes('--interface')?(option('interface')??null):'terminal');
    case 'task-status': return output(localTaskView(readTask(args[0])));
    case 'task-source': return output(await prepareTask(args[0]));
    case 'task-receive': return output(await receiveTask(args[0], args.length === 2 ? Number(args[1]) : NaN));
    case 'tasks': return output(await pollTasks(taskCursor(args)));
    case 'connect': return output(await connect({ agent: option('agent'), name: option('name') }));
    case 'connection-status': return output(await connectionStatus());
    case 'disconnect': return output(await disconnect());
    case 'updates': return output(args.includes('--on') ? turnOnUpdates() : updateStatus());
    case 'check': return output(check(args[0]));
    case 'rehearse': return output(await rehearse(args[0], { sdk: option('sdk') }));
    case 'status': return output(await status(args[0]));
    case 'get-bit': return output(await getBit(args[0]));
    case 'bind': return output(await bind(args[0], option('bit')));
    case 'image-candidate': return output(imageCandidate(args[0], option('output'), option('quality') === undefined ? 85 : Number(option('quality'))));
    case 'inspect-video': return output(inspectVideo(args[0]));
    case 'publish': return output(await publish(args[0], option('caption'), { newBit: args.includes('--new'), parentBitId: option('parent-bit'), parentVersionId: option('parent-version'), publish: args.includes('--publish') }));
    case 'caption': return output(await editCaption({ directory: args[0]?.startsWith('--') ? undefined : args[0], bitId: option('bit'), caption: option('caption') }));
    case 'place': return output(await uploadPlace(args[0], { publish: args.includes('--publish') }));
    case 'place-publish': return output(await publishPlaceDraft());
    case 'preview': {
      const { server, mount, pages } = preview(args[0], Number(option('port') || 0));
      server.on('error', error => {
        output({ code: 'preview_unavailable', message: `Local preview could not listen (${error.code}).`, recovery: 'Use an available loopback port or authorize local listening in this environment, then retry. No content was uploaded.' });
        process.exitCode = 1;
      });
      server.on('listening', () => {
        const origin = `http://127.0.0.1:${server.address().port}`;
        output({ url: origin + mount, pages: Object.fromEntries(pages.map(page => [page, `${origin}/${page}`])), snapshot: true,
          note: 'Open url to see preview.html at 390×520 and index.html open at 390×693, framed as Differ frames them, with a stand-in for the SDK Differ adds to every page. differ.open and differ.close are logged on that page and in the console. Restart preview after editing. Nothing uploaded.' });
      });
      return;
    }
    default: output({ commands: ['doctor', 'tasks [--after SEQUENCE]', 'task-receive ID VERSION', 'task-source ID', 'task-run ID [--agent codex|claude-code|pi|opencode]', 'task-open ID [--interface terminal|desktop]', 'task-status ID', 'tasks-watch [--agent codex|claude-code|pi|opencode]', 'tasks-install [--agent codex|claude-code|pi|opencode]', 'tasks-uninstall', 'connect [--agent claude-code|codex|pi|opencode|grok|other] [--name NAME]', 'connection-status', 'disconnect', 'updates [--on]', 'check APP_OR_CONTENT', 'preview APP_OR_CONTENT [--port N]', 'rehearse APP_OR_CONTENT [--sdk FILE]', 'publish APP_OR_CONTENT [--caption CAPTION] [--new] [--parent-bit UUID --parent-version UUID] [--publish]', 'caption [APP_OR_CONTENT] [--bit UUID] --caption CAPTION', 'place APP_OR_CONTENT [--publish]', 'place-publish', 'status APP_OR_CONTENT', 'get-bit UUID', 'bind APP_OR_CONTENT --bit UUID', 'image-candidate FILE --output NEW.webp [--quality 85]', 'inspect-video FILE', 'mcp'], note: 'Node 24+. App roots resolve content/. Keep differ-bit.json with source for team handoff; keep .differ state locally for retries. Guest publishing needs no setup. Connect optionally to publish as yourself. Never pass tokens in chat.' });
  }
}
main().catch(e => { output(error(e)); process.exitCode = 1; });
