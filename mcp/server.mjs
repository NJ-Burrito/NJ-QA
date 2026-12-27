#!/usr/bin/env node
// NJ-QA stdio MCP server: its tools plus the skills it ships, over MCP (skills/list, skills/get, resources/read), newline-delimited JSON-RPC, no port, no dependencies. Logs go to stderr.
import './lib/hide-windows.cjs';   // no console window ever pops up (Nader 2026-11-12)
import { makeHandler, serveStdio } from './lib/rpc.mjs';
import { TOOLS } from './lib/tools.mjs';
import { toolVersion } from './lib/version.mjs';
import { ROOTS, SELF_HOME } from './lib/roots.mjs';
import { skillCatalog } from './lib/skills-mcp.mjs';
import { registerSession } from './lib/mcp-sessions.mjs';
import fs from 'node:fs';
import path from 'node:path';

const log = (m) => process.stderr.write(`[njqa-mcp] ${m}\n`);
// every skill folder that ships with the server (nj-qa first), so a client that loads skills over MCP always gets the matching skills
// (nj-kit «Skills over MCP», 2026-11-30). agent-halo is the pre-rename copy of nj-agent-halo and is not served twice.
const LEGACY = new Set(['agent-halo']);
const skillsRoot = path.join(SELF_HOME, 'skills');
const dirs = fs.existsSync(skillsRoot) ? fs.readdirSync(skillsRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !LEGACY.has(d.name) && fs.existsSync(path.join(skillsRoot, d.name, 'SKILL.md')))
  .map((d) => d.name).sort((a, b) => (a === ROOTS.skill ? -1 : b === ROOTS.skill ? 1 : a.localeCompare(b))) : [];
const skills = dirs.length ? skillCatalog(dirs.map((d) => ({ dir: path.join(skillsRoot, d) }))) : null;
const handle = makeHandler({ tools: TOOLS, serverInfo: { name: ROOTS.id, version: toolVersion() }, skills, log });
// the bridge and the hub's header learn from this file that Claude is connected (lib/mcp-sessions.mjs)
const handleAndRegister = (msg) => { if (msg?.method === 'initialize') registerSession(msg.params?.clientInfo); return handle(msg); };
serveStdio(handleAndRegister, { log });
