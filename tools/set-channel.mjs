// Switch roots.json between the dev line (runs beside a live 1.0: NJ-QA-2-data, njqa2) and the release line (1.0's names, so an in-place
// update keeps every path). pack.ps1 refuses a release package on the dev line.   node tools/set-channel.mjs dev|release
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE } from '../mcp/lib/roots.mjs';

export const DEV = Object.freeze({ v: 1, channel: 'dev', id: 'njqa2', data: 'NJ-QA-2-data', local: 'NJ-QA-2', proto: 'njqa2', agentPrefix: 'nj-qa2', skill: 'nj-qa2', shortcut: 'NJ-QA 2' });
export function setChannel(home, channel) {
  if (!['dev', 'release'].includes(channel)) throw new Error('channel must be dev or release');
  const doc = channel === 'dev' ? DEV : RELEASE;
  fs.writeFileSync(path.join(home, 'roots.json'), JSON.stringify(doc, null, 2) + '\n');
  return doc;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const home = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const d = setChannel(home, process.argv[2]);
  console.log(`roots.json: ${d.channel} (data ${d.data}, local ${d.local}, MCP ${d.id})`);
}
