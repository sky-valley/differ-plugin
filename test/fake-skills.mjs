import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');

// A stand-in for Control's skills endpoint: just enough MCP over JSON to serve
// SEP-2640 entries and their files.
export function fakeSkills({ files, advertise = true, lie = false, escape = false }) {
  if (escape) files = { ...files, 'tidy/../../escape.md': 'x' };
  const skills = () => {
    const bySkill = new Map();
    for (const [path, text] of Object.entries(files)) {
      const name = path.split('/')[0];
      const resources = bySkill.get(name) ?? [];
      const bytes = Buffer.from(text);
      resources.push({ uri: `skill://${path}`, digest: digest(lie ? Buffer.from(text + '!') : bytes), size: bytes.length });
      bySkill.set(name, resources);
    }
    return [...bySkill].map(([name, resources]) => ({ uri: `skill://${name}/SKILL.md`, frontmatter: { name, description: `${name} things` }, resources }));
  };
  const answer = message => {
    switch (message.method) {
      case 'initialize': return { protocolVersion: message.params.protocolVersion, serverInfo: { name: 'fake-control', version: '1' },
        capabilities: { resources: {}, ...(advertise ? { extensions: { 'io.modelcontextprotocol/skills': {} } } : {}) } };
      case 'skills/list': return { resultType: 'complete', skills: skills(), ttlMs: 1000, cacheScope: 'public' };
      case 'resources/read': return { contents: [{ uri: message.params.uri, mimeType: 'text/markdown', text: files[message.params.uri.slice('skill://'.length)] }] };
    }
  };
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST') { response.writeHead(405).end(); return; }
    let body = '';
    for await (const chunk of request) body += chunk;
    const message = JSON.parse(body);
    if (message.id === undefined) { response.writeHead(202).end(); return; }
    const result = answer(message);
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result
      ? { jsonrpc: '2.0', id: message.id, result }
      : { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found' } }));
  });
  return new Promise(ready => server.listen(0, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}
