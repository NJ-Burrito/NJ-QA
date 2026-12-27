// doc: PDF (poppler pdftotext -enc UTF-8, the only reader that keeps Arabic whole), DOCX (pandoc to markdown), MD/TXT direct. Headings become entities.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { run, must, emptyFacts, writeFacts } from './_lib.mjs';

export async function extract(uri, outDir) {
  must(uri);
  const ext = path.extname(uri).toLowerCase();
  let text; let ext2 = 'txt';
  if (ext === '.pdf') {
    const r = await run('pdftotext', ['-enc', 'UTF-8', '-layout', uri, '-'], { tool: 'pdftotext (poppler)' });
    if (r.code !== 0) throw new Error(`pdftotext failed: ${r.stderr.trim().slice(0, 200)}`);
    text = r.stdout;
  } else if (ext === '.docx') {
    const r = await run('pandoc', ['-f', 'docx', '-t', 'markdown', '--wrap=none', uri], { tool: 'pandoc' });
    if (r.code !== 0) throw new Error(`pandoc failed: ${r.stderr.trim().slice(0, 200)}`);
    text = r.stdout; ext2 = 'md';
  } else {
    text = fs.readFileSync(uri, 'utf8').replace(/^﻿/, '');
    ext2 = ext === '.md' || ext === '.markdown' ? 'md' : 'txt';
  }
  fs.mkdirSync(path.join(outDir, 'raw'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'raw', `text.${ext2}`), text, 'utf8');
  const f = emptyFacts('doc');
  const lines = text.split(/\r?\n/);
  let fence = false;
  for (const l of lines) {
    if (/^\s*```/.test(l)) fence = !fence;
    const m = !fence && l.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) f.entities.push({ id: `h${m[1].length}`, kind: 'heading', name: m[2] });
  }
  for (const l of lines) if (f.risks.length < 50 && /\b(TBD|TODO|FIXME)\b|\?\?|غير محدد|يحدد لاحق/.test(l)) f.risks.push(l.trim().slice(0, 200));
  const words = (text.match(/\S+/g) || []).length;
  if (!words) f.risks.push('no text extracted (a scanned PDF needs OCR: not confirmed)');
  f.files = [path.basename(uri)];
  f.meta = { name: path.basename(uri), format: ext.slice(1) || 'txt', words, lines: lines.length, headings: f.entities.length, text: `raw/text.${ext2}` };
  f.summary = `${path.basename(uri)}: ${words} words, ${f.entities.length} headings. ${text.replace(/\s+/g, ' ').trim().slice(0, 200)}`;
  return writeFacts(outDir, f);
}
