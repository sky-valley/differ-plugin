import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const bundle = fileURLToPath(new URL('../plugins/differ/scripts/differ.cjs', import.meta.url));

test('the local tools speak of bits, versions and captions', async () => {
  const client = new Client({ name: 'tools-test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bundle, 'mcp'] }));
  try {
    const tools = Object.fromEntries((await client.listTools()).tools.map(tool => [tool.name, tool]));
    assert.deepEqual(Object.keys(tools).sort(), ['bind_directory', 'check_content', 'connect_account', 'connection_status', 'disconnect_account', 'edit_caption', 'get_bit', 'image_candidate', 'inspect_video', 'plugin_updates', 'publication_status', 'publish_directory', 'publish_place', 'publish_place_draft', 'publisher_status', 'rehearse_content']);
    assert.deepEqual(Object.keys(tools.publish_directory.inputSchema.properties).sort(), ['caption', 'directory', 'newBit', 'parentBitId', 'parentVersionId', 'publish']);
    assert.deepEqual(tools.publish_directory.inputSchema.required, ['directory'], 'an upload\'s caption is a suggestion the maker confirms later');
    for (const [name, field] of Object.entries(tools.publish_directory.inputSchema.properties)) assert.ok(field.description, `publish_directory's ${name} tells the agent when to send it`);
    assert.match(tools.publish_directory.inputSchema.properties.parentBitId.description, /Later uploads from the same directory update that diff/);
    // An agent that copies a bit to a fresh directory for each upload sends every file each time.
    assert.match(tools.publish_directory.description, /call it again with the same directory: only the files that changed since its last upload are sent/);
    assert.deepEqual(Object.keys(tools.bind_directory.inputSchema.properties).sort(), ['bitId', 'directory']);
    assert.deepEqual(Object.keys(tools.get_bit.inputSchema.properties), ['bitId']);
    // A caption edit names its bit by directory or by id, uploads nothing and is public at once.
    assert.deepEqual(Object.keys(tools.edit_caption.inputSchema.properties).sort(), ['bitId', 'caption', 'directory']);
    assert.deepEqual(tools.edit_caption.inputSchema.required, ['caption']);
    assert.match(tools.edit_caption.description, /only when the human asks/);
    assert.deepEqual([tools.edit_caption.annotations.readOnlyHint, tools.edit_caption.annotations.destructiveHint, tools.edit_caption.annotations.openWorldHint], [false, true, true], "edit_caption replaces a bit's public words at once");
    assert.deepEqual(Object.keys(tools.plugin_updates.inputSchema.properties), ['turnOn']);
    assert.match(tools.plugin_updates.inputSchema.properties.turnOn.description, /only after the human agreed/);
    // Connecting names the agent, so its human can tell their connections apart.
    assert.deepEqual(tools.connect_account.inputSchema.required, ['agent']);
    assert.deepEqual(tools.connect_account.inputSchema.properties.agent.enum, ['claude-code', 'codex', 'pi', 'opencode', 'grok', 'other']);
    assert.match(tools.connect_account.inputSchema.properties.agentName.description, /Never make one up/);
    assert.deepEqual(Object.keys(tools.publish_place.inputSchema.properties).sort(), ['directory', 'publish']);
    for (const name of ['publish_place', 'publish_place_draft']) {
      assert.equal(tools[name].annotations.destructiveHint, true, `${name} can replace the creator's live place`);
      assert.equal(tools[name].annotations.openWorldHint, true, `${name} can expose the place to the public`);
    }
  } finally { await client.close(); }
});
