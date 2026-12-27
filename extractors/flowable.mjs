// flowable: a BPMN 2.0 / Flowable export (.bpmn, .bpmn20.xml, .xml, or a folder of them). Tasks become screens, gateways entities,
// sequence flows "A -> B" outcomes (with the condition in brackets), formProperty entries fields. Plain regex: no XML dependency.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { must, emptyFacts, writeFacts } from './_lib.mjs';

const dec = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const attr = (s, k) => { const m = s.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${k}\\s*=\\s*"([^"]*)"`)); return m ? dec(m[1]) : ''; };
const TASKS = 'userTask|serviceTask|task|manualTask|scriptTask|sendTask|receiveTask|businessRuleTask|callActivity';
const GATES = 'exclusiveGateway|parallelGateway|inclusiveGateway|eventBasedGateway|complexGateway';
const tag = (names) => new RegExp(`<(?:\\w+:)?(${names})\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?\\1>)`, 'g');

export async function extract(uri, outDir) {
  must(uri);
  const list = fs.statSync(uri).isDirectory() ? fs.readdirSync(uri).filter((n) => /\.(bpmn|xml)$/i.test(n)).map((n) => path.join(uri, n)) : [uri];
  if (!list.length) throw new Error('no .bpmn or .xml file in the folder');
  const f = emptyFacts('flowable');
  const names = {}; let processes = 0;
  const flows = [];
  for (const file of list) {
    const xml = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    if (!/<(?:\w+:)?definitions\b/.test(xml)) { f.risks.push(`${path.basename(file)} is not BPMN (no definitions element)`); continue; }
    processes += (xml.match(/<(?:\w+:)?process\b/g) || []).length;
    for (const m of xml.matchAll(tag(TASKS))) {
      const id = attr(m[2], 'id'); const name = attr(m[2], 'name') || id;
      names[id] = name;
      f.screens.push({ id, name, type: m[1], ...(attr(m[2], 'assignee') ? { assignee: attr(m[2], 'assignee') } : {}), ...(attr(m[2], 'candidateGroups') ? { groups: attr(m[2], 'candidateGroups') } : {}) });
      for (const p of (m[3] || '').matchAll(/<(?:\w+:)?formProperty\b([^>]*?)\/?>/g)) f.fields.push({ id: attr(p[1], 'id'), name: attr(p[1], 'name'), type: attr(p[1], 'type') || 'string', screen: id, ...(/required\s*=\s*"true"/.test(p[1]) ? { required: true } : {}) });
    }
    for (const m of xml.matchAll(tag(GATES))) {
      const id = attr(m[2], 'id'); names[id] = attr(m[2], 'name') || id;
      f.entities.push({ id, kind: m[1], name: names[id] });
    }
    for (const m of xml.matchAll(/<(?:\w+:)?(startEvent|endEvent)\b([^>]*?)\/?>/g)) { const id = attr(m[2], 'id'); names[id] = attr(m[2], 'name') || id; f.entities.push({ id, kind: m[1], name: names[id] }); }
    for (const m of xml.matchAll(tag('sequenceFlow'))) {
      const cond = (m[3] || '').match(/<(?:\w+:)?conditionExpression\b[^>]*>([\s\S]*?)<\/(?:\w+:)?conditionExpression>/);
      flows.push({ from: attr(m[2], 'sourceRef'), to: attr(m[2], 'targetRef'), name: attr(m[2], 'name'), cond: cond ? dec(cond[1].replace(/<!\[CDATA\[|\]\]>/g, '')).trim() : '' });
    }
  }
  for (const w of flows) f.outcomes.push(`${names[w.from] || w.from} -> ${names[w.to] || w.to}${w.name || w.cond ? ` [${[w.name, w.cond].filter(Boolean).join(': ')}]` : ''}`);
  const out = new Set(flows.map((w) => w.from)); const into = new Set(flows.map((w) => w.to));
  for (const s of f.screens) {
    if (!out.has(s.id)) f.risks.push(`task «${s.name}» has no outgoing flow`);
    if (!into.has(s.id)) f.risks.push(`task «${s.name}» is not reached by any flow`);
  }
  const gates = f.entities.filter((e) => /Gateway$/.test(e.kind));
  for (const g of gates) if (g.kind === 'exclusiveGateway' && flows.filter((w) => w.from === g.id).length > 1 && !flows.some((w) => w.from === g.id && w.cond)) f.risks.push(`gateway «${g.name}» branches with no condition`);
  f.files = list.map((x) => path.basename(x));
  f.meta = { processes, tasks: f.screens.length, gateways: gates.length, flows: flows.length };
  f.summary = `${f.files.join(', ')}: ${processes} process(es), ${f.screens.length} tasks, ${gates.length} gateways, ${flows.length} flows`;
  return writeFacts(outDir, f);
}
