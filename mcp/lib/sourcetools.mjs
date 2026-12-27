// The source-panel tools (E2): source_add, source_extract, sources_list. Same functions as the CLI commands `source-add` and `extract`.
import { S } from './util.mjs';
import { addSource, extract, extractAll, readSources, SOURCE_TYPES } from './sources.mjs';


export function sourceTools() {
  return [
    { name: 'source_add', description: `Add a source to a work (مصدر جديد للعمل): type ${SOURCE_TYPES.join(' | ')}, uri = a local path (code folder/.zip/.7z, doc PDF/DOCX/MD, flowable BPMN, media, build APK/EXE/MSI/IPA), Jira keys, a URL, or the idea text. Writes <work_dir>/sources.json (status queued); the same type + uri is added once.`,
      inputSchema: { type: 'object', required: ['work_dir', 'type', 'uri'], properties: { work_dir: S(), type: S({ enum: SOURCE_TYPES }), uri: S() } },
      handler: (a) => addSource(a.work_dir, a) },
    { name: 'source_extract', description: 'Extract the facts of one source (id), or of every queued/failed source (no id), or of all of them (all=true) (استخراج الحقائق). Local tools only, no model call. Writes sources/<id>/facts.json + facts.md; a failed extractor sets status failed with a reason and never stops the others.',
      inputSchema: { type: 'object', required: ['work_dir'], properties: { work_dir: S(), id: S(), all: { type: 'boolean' } } },
      handler: async (a) => (a.id ? extract(a.work_dir, a.id) : extractAll(a.work_dir, { all: !!a.all })) },
    { name: 'sources_list', description: 'The sources of a work with their state (queued, extracting, done, failed + reason) and the path of each facts.json (قائمة المصادر).',
      inputSchema: { type: 'object', required: ['work_dir'], properties: { work_dir: S() } },
      handler: (a) => readSources(a.work_dir) },
  ];
}
