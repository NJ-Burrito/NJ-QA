// text: a free-text idea or brief, kept as is. The leader's devil pass gives the risks.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { emptyFacts, writeFacts } from './_lib.mjs';

export async function extract(uri, outDir) {
  const text = String(uri ?? '');
  if (!text.trim()) throw new Error('empty text');
  fs.mkdirSync(path.join(outDir, 'raw'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'raw', 'text.txt'), text, 'utf8');
  const f = emptyFacts('text', text.replace(/\s+/g, ' ').trim().slice(0, 200));
  f.meta = { chars: text.length, text: 'raw/text.txt' };
  return writeFacts(outDir, f);
}
