// Hand-written JSON-RPC 2.0 over newline-delimited stdio for MCP (docs/ARCHITECTURE.md section 4). No dependencies.
// initialize echoes the client's protocolVersion when it is or, else answers.
import readline from 'node:readline';
import { validate } from './validate.mjs';
import { errorBody } from './messages.mjs';

const SUPPORTED = ['2025-06-18', '2025-03-26'];

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** skills (optional): a skillCatalog from skills-mcp.mjs; the server then also serves its skill over MCP (skills/list, skills/get, resources/*). */
export function makeHandler({ tools, serverInfo, skills = null, log = () => {} }) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  return function handle(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg?.id, -32600, 'invalid request');
    const { id, method, params } = msg;
    const isNote = id === undefined;
    try {
      switch (method) {
        case 'initialize':
          return ok(id, {
            protocolVersion: SUPPORTED.includes(params?.protocolVersion) ? params.protocolVersion : SUPPORTED[0],
            capabilities: { tools: {}, ...(skills ? { resources: {}, extensions: skills.capability } : {}) }, serverInfo,
          });
        case 'notifications/initialized': case 'notifications/cancelled': return undefined;
        case 'ping': return ok(id, {});
        case 'tools/list':
          return ok(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
        case 'tools/call': {
          const tool = byName.get(params?.name);
          if (!tool) return fail(id, -32602, `unknown tool: ${params?.name}`);
          const args = params.arguments ?? {};
          const bad = validate(args, tool.inputSchema);
          if (bad) return fail(id, -32602, bad);
          const done = (result) => ok(id, {
            content: [{ type: 'text', text: JSON.stringify(result) }],
            structuredContent: Array.isArray(result) ? { items: result } : result,
          });
          const failed = (e) => {
            log(`tool ${tool.name} failed: ${e.message}`);
            const body = errorBody(e);
            return ok(id, { content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body, isError: true });
          };
          try {
            const result = tool.handler(args);
            // a tool that talks to the bridge or waits (update_apply) returns a promise: the answer follows when it settles
            return result && typeof result.then === 'function' ? result.then(done, failed) : done(result);
          } catch (e) { return failed(e); }
        }
        case 'skills/list': case 'skills/get': case 'resources/list': case 'resources/read': case 'resources/templates/list': {
          if (!skills) return isNote ? undefined : fail(id, -32601, `method not found: ${method}`);
          try {
            if (method === 'skills/list') return ok(id, skills.list());
            if (method === 'skills/get') return ok(id, skills.get(params?.uri));
            if (method === 'resources/list') return ok(id, skills.resources());
            if (method === 'resources/templates/list') return ok(id, { resourceTemplates: [] });
            return ok(id, skills.read(params?.uri));
          } catch (e) { return fail(id, e.code === -32602 ? -32602 : -32603, e.message); }
        }
        default:
          return isNote ? undefined : fail(id, -32601, `method not found: ${method}`);
      }
    } catch (e) {
      return isNote ? undefined : fail(id, -32603, e.message);
    }
  };
}

/** Serve stdin to stdout until it closes. Logs go to stderr only. */
export function serveStdio(handle, { input = process.stdin, output = process.stdout, log = () => {} } = {}) {
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const send = (o) => output.write(JSON.stringify(o) + '\n');
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { send(fail(null, -32700, 'parse error')); return; }
    if (Array.isArray(msg)) { Promise.all(msg.map(handle)).then((all) => { const out = all.filter(Boolean); if (out.length) send(out); }); return; }
    Promise.resolve(handle(msg)).then((res) => { if (res) send(res); });
  });
  rl.on('close', () => log('stdin closed'));
  return rl;
}
