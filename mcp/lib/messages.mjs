// Plain-language messages the node side returns with an error code, in both languages ([ar, en]). The hub shows the one for its
// language; MCP and the CLI return both. One source: the folder picker, the data-folder checks and the bridge all use it.
const M = {
  // folder picker and paths
  relative: ['اكتب مساراً كاملاً، مثل ‎C:\\Users‎.', 'Type a full path, like C:\\Users.'],
  missing: ['المجلد «{name}» غير موجود.', 'The folder “{name}” does not exist.'],
  notfolder: ['«{name}» ليس مجلداً.', '“{name}” is not a folder.'],
  unreadable: ['تعذّرت قراءة «{name}»: لا إذن لهذا الحساب.', 'Could not read “{name}”: this account has no access.'],
  badname: ['اسم المجلد يجب أن يكون اسماً واحداً بلا ‎\\ / : * ? " < > |‎.', 'A folder name is one name, without \\ / : * ? " < > |.'],
  exists: ['يوجد مجلد بهذا الاسم.', 'A folder with that name already exists.'],
  failed: ['تعذّر التنفيذ: {detail}', 'It did not work: {detail}'],
  nofolder: ['اختر مجلداً، لا قائمة الأقراص.', 'Choose a folder, not the list of drives.'],
  closed: ['لا توجد نافذة اختيار مجلد مفتوحة.', 'No folder picker is open.'],
  badfile: ['اختر ملفاً من نوع {types}.', 'Choose a file of type {types}.'],
  toobig: ['الملف أكبر من الحد المسموح ({max}).', 'The file is larger than allowed ({max}).'],
  'not-package': ['«{name}» ليس حزمة تحديث NJ-QA: لا يحوي ‎VERSION‎ و‎MANIFEST.sha256‎.', '“{name}” is not an NJ-QA update package: it has no VERSION and MANIFEST.sha256.'],
  // data folder
  'not-data-folder': ['المجلد «{name}» ليس مجلد البيانات: لا يحوي الملف ‎.njqa-data‎. اختر المجلد ‎{path}‎.', '“{name}” is not the data folder: it has no .njqa-data file. Choose {path}.'],
  'tool-folder': ['المجلد «{name}» هو مجلد الأداة نفسها وليس مجلد البيانات. اختر «بياناتي» من الأماكن، أو المجلد ‎{path}‎ مباشرة.', '“{name}” is the tool folder itself, not the data folder. Choose “بياناتي” from the places, or {path} directly.'],
  'inside-data': ['اخترت «{name}»، وهو مجلد داخل مجلد البيانات. ارجع مستوى واحداً واختر NJ-QA-data نفسه.', 'You chose “{name}”, a folder inside the data folder. Go up one level and choose NJ-QA-data itself.'],
  'no-access': ['لا يمكن الكتابة في «{name}». اختر مجلداً آخر.', '“{name}” cannot be written to. Choose another folder.'],
  'data-missing': ['مجلد البيانات غير موجود بعد على هذا الجهاز (‎{path}‎). شغّل NJ-QA.exe مرة واحدة فيُنشأ، ثم اختره.', 'The data folder does not exist on this machine yet ({path}). Run NJ-QA.exe once to create it, then choose it.'],
  // bridge, writes and updates
  outside: ['هذا المسار خارج المجلدات التي تملكها NJ-QA.', 'That path is outside the folders NJ-QA owns.'],
  bad_path: ['مسار غير صالح: {detail}', 'Invalid path: {detail}'],
  protected: ['هذا الملف محمي ولا تكتبه الأداة.', 'That file is protected; the tool does not write it.'],
  conflict: ['تغيّر الملف أثناء الحفظ. أعد المحاولة.', 'The file changed while saving. Try again.'],
  confirm_required: ['التحديث يحتاج تأكيداً صريحاً (confirm: true).', 'The update needs an explicit confirmation (confirm: true).'],
  downgrade_refused: ['هذا الإصدار أقدم من الذي عندك. أضف allow_downgrade: true إن أردت الرجوع إليه.', 'This version is older than the one you have. Add allow_downgrade: true to go back to it.'],
  removals_refused: ['هذا التحديث سيزيل {n} ملفاً من نسختك. أضف allow_removals: true إن كان ذلك مقصوداً.', 'This update would remove {n} files from your copy. Add allow_removals: true if that is meant.'],
  update_latest: ['أنت على أحدث نسخة.', 'You have the newest version.'],
  update_none: ['لا توجد نسخة جاهزة للتثبيت على GitHub الآن.', 'GitHub has no version ready to install right now.'],
  update_offline: ['تعذّر الوصول إلى GitHub. تحقق من الإنترنت ثم أعد المحاولة.', 'GitHub could not be reached. Check the internet connection and try again.'],
  update_no_access: ['هذه النسخة تُحدَّث من مستودع خاص، وحساب GitHub على هذا الجهاز لا يصل إليه. نفّذ gh auth login بحساب له صلاحية، أو اختر ملف التحديث.', 'This edition updates from a private repository that the GitHub account on this computer cannot open. Run gh auth login with an account that can, or choose the update file.'],
  update_download: ['لم يكتمل تنزيل التحديث، فلم يتغيّر شيء: {detail}', 'The update could not be downloaded, so nothing changed: {detail}'],
  update_running: ['يجري تحديث الآن. انتظر حتى ينتهي.', 'An update is already running. Wait until it finishes.'],
  export_confirm: ['التصدير يحتاج تأكيداً صريحاً (confirm: true).', 'The export needs an explicit confirmation (confirm: true).'],
  export_running: ['يجري تصدير الآن. انتظر حتى ينتهي.', 'An export is already running. Wait until it finishes.'],
  export_bad_dest: ['لا يصلح «{path}» للتصدير: {detail}.', '“{path}” cannot be used for the export: {detail}.'],
  export_no7z: ['لم أجد برنامج 7-Zip على هذا الجهاز. ثبّته (7-zip.org) ثم أعد التصدير.', '7-Zip was not found on this computer. Install it (7-zip.org) and export again.'],
  export_nothing: ['لا يوجد ملف تصدير حديث لفتح مجلده.', 'There is no recent export file to show.'],
  no_page: ['لا نافذة مركز مفتوحة لتنفيذ هذا الأمر.', 'No hub window is open to run this.'],
  bridge_down: ['الجسر متوقف. افتح NJ-QA من أيقونته.', 'The bridge is not running. Open NJ-QA from its icon.'],
  ui_timeout: ['لم تردّ نافذة المركز في الوقت المناسب.', 'The hub window did not answer in time.'],
  // Workbench (docs/2.0/04-WORKBENCH.md)
  wb_folder: ['المجلد غير مضاف إلى منضدة العمل: {detail}', 'That folder is not added to the Workbench: {detail}'],
  wb_binary: ['هذا ملف ثنائي ولا يُفتح في المحرر.', 'That is a binary file; the editor does not open it.'],
  wb_secret: ['هذا الملف يحوي رموز دخول، ولا تقرؤه المنضدة.', 'That file holds sign-in tokens; the Workbench never reads it.'],
  wb_busy: ['المحادثة تعمل الآن. أوقفها أو انتظر.', 'This chat is running. Stop it or wait.'],
  wb_bad: ['طلب غير صالح: {detail}', 'Invalid request: {detail}'],
  wb_exists: ['موجود مسبقاً: {detail}', 'Already there: {detail}'],
  wb_confirm: ['الوصول الكامل للجهاز يحتاج تأكيداً صريحاً.', 'Full machine access needs an explicit confirmation.'],
  wb_readonly: ['هذا التبويب للقراءة فقط (أوامر Claude).', 'This tab is read-only (the commands Claude ran).'],
  wb_limit: ['وصلت إلى الحد الأقصى من تبويبات الطرفية.', 'The terminal tab limit is reached.'],
  wb_term_busy: ['أمر ما زال يعمل في هذا التبويب. اضغط Ctrl+C أو انتظر.', 'A command is still running in this tab. Press Ctrl+C or wait.'],
  wb_unknown: ['غير موجود: {detail}', 'Not found: {detail}'],
  unknown_command: ['أمر غير معروف في المركز: {detail}', 'Unknown hub command: {detail}'],
};

const fill = (t, p) => t.replace(/\{(\w+)\}/g, (_, k) => (p[k] == null ? '' : String(p[k])));

/** { ar, en } for a code; params fill {name}, {path}, {detail}, … */
export function say(code, p = {}) {
  const m = M[code];
  if (!m) return { ar: String(p.detail || code), en: String(p.detail || code) };
  return { ar: fill(m[0], p), en: fill(m[1], p) };
}

/** An Error that carries a code and both messages. */
export class NjqaError extends Error {
  constructor(code, params = {}) {
    const m = say(code, params);
    super(m.en);
    this.code = code; this.message_ar = m.ar; this.params = params;
  }
}

export const errorBody = (e) => ({ code: e.code || 'error', message: e.message, ...(e.message_ar ? { message_ar: e.message_ar } : {}) });

// ------------------------------------------------------------------ «كتابة ما يراه نادر»
// The ONE lint for every crew text the owner reads outside the review page: a needs-nader file, a hub headline (walls' summaries included),
// a blocked agent's status line. Python reaches it through `node mcp/cli.mjs plain-check`. Rules: Arabic, not mostly Latin; an Arabic
// first line; a 👉 line (needs only); no internal jargon. Quoted on-screen text «…», ticket codes and machine lines (**Window:**,
// **At:**, **Where:**, <!-- … -->) are not judged.
export const UNCLEAR_MARK = '⚠️ unclear · ';
const JARGON = /\b[\w-]+\.(md|json|jsonl|py|mjs|js|ts|log|txt)\b|\b(nj_qa|cli\.mjs)\b/;
const words = (s) => (s.match(/\p{L}{2,}/gu) || []).length;

// Technical text never goes in the headline: it goes after a line «التفاصيل التقنية:» (or «Detail:»), which the hub shows collapsed.
const DETAIL_LINE = /^\s*(?:#{1,6}\s*)?\**\s*(?:details?|التفاصيل التقنية|تفاصيل تقنية)\s*\**\s*:?\s*\**\s*(.*)$/i;
/** {plain, detail}: the text the owner reads first, and the technical text after the detail marker line (the marker line's own tail included). */
export function splitDetail(text) {
  const lines = String(text || '').split(/\r?\n/);
  const i = lines.findIndex((l) => DETAIL_LINE.test(l));
  if (i < 0) return { plain: lines.join('\n'), detail: '' };
  return { plain: lines.slice(0, i).join('\n'), detail: [DETAIL_LINE.exec(lines[i])[1], ...lines.slice(i + 1)].join('\n').trim() };
}

const PATHCODE = /`|&&|\s--[a-z]|\b[A-Za-z]:[\\/]|\b[\w.-]+\/[\w.-]+\/|\b\w+\(\)|=>|\{\s*"/;

/** Problems (English, for the author) with one owner-facing text; [] = clear. need:true also asks for the 👉 line.
 *  Only the part before the detail marker is judged. */
export function plainProblems(text, { need = false } = {}) {
  const lines = splitDetail(text).plain.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !/^\*{0,2}(Window|At|Where)\*{0,2}\s*:/i.test(l) && !/^Dismissed\b/i.test(l));
  const judged = (s) => s.replace(/«[^»]*»/g, ' ').replace(/\b[A-Z]{2,6}-\d+\b/g, ' ');
  const all = judged(lines.join('\n'));
  const bad = [];
  if (!lines.length) return ['empty: write what happened in one line'];
  if (/^👉/.test(lines[0]) || words(judged(lines[0])) < 3) bad.push('first line: say what happened in one sentence with the service\'s name');
  if (need && !lines.some((l) => /^\W{0,3}👉/u.test(l))) bad.push('no 👉 line: say exactly what is needed (button, screen, value) or that nothing is');
  const j = JARGON.exec(all);
  if (j) bad.push(`file or script name «${j[0]}»: say it in plain words`);
  const pc = PATHCODE.exec(all);
  if (pc) bad.push(`path or code «${pc[0].trim()}»: no file paths, commands or code in the headline; put them in the detail`);
  if (lines.length > 6 || lines.some((l) => l.length > 220)) bad.push('too long: at most about 3 short lines (6 at the very most), each one idea, each under ~200 characters');
  return bad;
}

/** The refusal an agent reads when a text for the owner is posted unclear. kind: 'need' | 'headline' | 'status'. */
export function plainRefusal(problems, kind = 'headline') {
  const where = kind === 'need' ? 'after a line «Detail:» at the end of the file' : 'in the `detail` field of the same call';
  return [
    `REFUSED (not posted): this ${kind} is for the owner and must be plain Arabic or English. Fix: ${problems.join(' | ')}`,
    'Rewrite it so: (1) the result first, with the service\'s name; (2) one idea per line, at most ~3 short lines;',
    '(3) what the owner must decide on its own line starting with 👉; (4) an emoji + a word for the state (✅ ❌ 🟡 ⏳ 🔐);',
    '(5) no file path, command or code.',
    `Technical text goes ${where}; the hub shows it collapsed.`,
    'Model: «🔐 «<service>» is waiting for the sign-in code.» / «👉 Type the code in the tester\'s window.»',
  ].join('\n');
}
