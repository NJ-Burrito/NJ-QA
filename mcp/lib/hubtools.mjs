// The MCP tools that make every action of the hub reachable without the hub: data folder, folder picker, profile, settings, credentials,
// updates, and the open window itself (state, navigation, commands). docs/MCP-PARITY.md lists, action by action, which tool does what the
// hub's control does; mcp/lib/actions.mjs is that table as data and hub/test/parity.mjs fails when a control has no tool.
// Each tool calls the SAME node function the hub's page reaches through the bridge (mcp/bridge.mjs): folders.mjs, picker.mjs, userdata.mjs,
// updater.mjs, creds.mjs. Tools that need the open window (picker state, hub_*) go through the bridge; the others work with no hub open and
// tell a running hub (bridge notify) so it re-reads.
import fs from 'node:fs';
import path from 'node:path';
import { roots } from './paths.mjs';
import { ROOTS } from './roots.mjs';
import { NjqaError } from './messages.mjs';
import { bridgeCall, bridgeNotify, readBridge, bridgeAlive, ensureBridge } from './bridge-ctl.mjs';
import { ensureNjqaMcp } from './wb-ext.mjs';
import { dataState, assignData, readAssigned, assignFolder, unassignFolder, confineOut } from './folders.mjs';
import { saveProfile, getSettings, setSettings, getBudget, setBudgetLimit, effectiveBudget, LANGS, THEMES } from './userdata.mjs';
import { updateInspect, updateApply, updateStatus, updateScan } from './updater.mjs';
import { updateCheck } from './update-online.mjs';
import { exportVersion, exportStatus, exportReveal, shareNotes } from './exporter.mjs';
import { listing as credListing, allAccounts, saveGroup, groupKeys, layers, redact, projectOf, projectList, editProjects } from './creds.mjs';
import { freeOp, setsOfProject } from './creds-sets.mjs';
import { mattermostSend } from './mattermost.mjs';
import { refreshFolderIcons, resetFolderIcons } from './firstrun.mjs';
import { toolVersion } from './version.mjs';
import { readJson, S } from './util.mjs';
import { DATA_FILE } from './data-files.mjs';
import { ACTION_COMMANDS } from './actions.mjs';
import { listLessons, setLesson, STATUSES, KINDS, SET_ACTIONS, ROLES } from './lessons.mjs';
import { exportLessons, importLessonsFile, lessonPeople, ioError, LIMITS as LESSON_LIMITS } from './lessons-io.mjs';
import { listKnowledge, setKnowledge, distill, distillChanged, STATUSES as K_STATUSES, SET_ACTIONS as K_ACTIONS, OWNER_ACTIONS } from './knowledge.mjs';

/** lessons_import: read the file (size checked first; its content is data only), plan, and append only with apply + confirm (the owner's consent,
 *  as update_apply and export_version ask it). Photos are left out of the answer. */
async function lessonsImportTool(a) {
  const file = path.resolve(String(a.path || ''));
  let st; try { st = fs.statSync(file); } catch { throw ioError('not_found', `No file at ${file}`, 'لا يوجد ملف في هذا المسار.'); }
  if (!st.isFile()) throw ioError('not_found', `${file} is not a file`, 'هذا المسار ليس ملفاً.');
  if (st.size > LESSON_LIMITS.bytes) throw ioError('lessons_file_too_big', `The file is over ${LESSON_LIMITS.bytes / 1048576} MB`, `الملف أكبر من ${LESSON_LIMITS.bytes / 1048576} ميغابايت، فلم يُستورد.`);
  if (a.apply === true && a.confirm !== true) throw ioError('confirm_needed', 'apply:true needs confirm:true (the owner agreed to add these lessons); call with apply:false first to read the summary', 'الإضافة تحتاج موافقة المالك: اعرض الملخص أولاً ثم أعد الطلب مع confirm:true.');
  const r = importLessonsFile({ text: fs.readFileSync(file, 'utf8'), from_file: path.basename(file), apply: a.apply === true });
  r.by_contributor = r.by_contributor.map(({ photo, ...x }) => ({ ...x, has_photo: !!photo }));
  return r.applied ? done(fileEvent(DATA_FILE.lessons), r) : r;
}

const done = async (event, value) => { await bridgeNotify('file', { by: 'tool', ...event }); return value; };
const fileEvent = (rel) => ({ root: 'data', rel });

// ------------------------------------------------------------------ settings and credentials
async function setSettingsTool(a) {
  const r = setSettings(a);
  await done(fileEvent(DATA_FILE.settings));
  return r;
}

/** One account of a group: edit it, add it, remove it, restore a removed default, or put the accounts in a new order. */
async function setCredentials(a) {
  if (a.op !== undefined) {   // sets, entries, rows, notes, remove, restore (creds-sets.mjs)
    const r = freeOp(a.project, a);
    await done(fileEvent(DATA_FILE.credentials));
    return redact({ ...r, groups: credListing(r.group, r.project), sets: setsOfProject(r.project, { set: r.set, removed: a.op === 'restore' }) });
  }
  const K = groupKeys(a.group);
  if (!K) throw new NjqaError('bad_path', { detail: a.group ? `unknown group ${a.group}: to edit a set of your own use op (set, entry, row, notes, remove, restore)` : 'give group (a wired set) or op (set, entry, row, notes, remove, restore)' });
  const proj = projectOf(a.project);
  if (!proj) throw new NjqaError('bad_path', { detail: a.project ? `unknown project ${a.project}` : "this run's project has no credentials project: add it in Settings › Credentials under the same name (another project's accounts are never used)" });
  const { defaults } = layers(proj.id);
  const list = (allAccounts(proj.id)[a.group] || []).map((x) => ({ id: x.id, title: x.title, fields: { ...x.fields }, enabled: x.enabled }));
  const find = (sel) => {
    const s = String(sel);
    return list.find((x) => x.id === s) || (/^\d+$/.test(s) ? list[+s - 1] : null) || list.find((x) => (x.title || '').toLowerCase() === s.toLowerCase()) || null;
  };
  if (a.remove !== undefined) {
    const x = find(a.remove); if (!x) throw new NjqaError('bad_path', { detail: `no account ${a.remove}` });
    list.splice(list.indexOf(x), 1);
  } else if (a.restore !== undefined) {
    const d = (defaults[a.group]?.accounts || []).find((x) => x.id === String(a.restore));
    if (!d) throw new NjqaError('bad_path', { detail: `${a.restore} is not a default account of ${a.group}` });
    if (!list.some((x) => x.id === d.id)) list.push({ id: d.id, title: d.title, fields: { ...d.fields }, enabled: d.enabled });
  } else if (a.order !== undefined) {
    const ids = a.order.map(String);
    if (ids.length !== list.length || !ids.every((id) => list.some((x) => x.id === id))) throw new NjqaError('bad_path', { detail: 'order must name every account once' });
    list.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
  } else {
    let x = a.account !== undefined ? find(a.account) : null;
    if (!x) {
      if (a.account !== undefined && !/^[A-Za-z0-9._-]{1,40}$/.test(String(a.account))) throw new NjqaError('bad_path', { detail: 'a new account needs an id of letters, digits . _ -' });
      x = { id: a.account !== undefined ? String(a.account) : `a${list.length + 1}`, title: '', fields: Object.fromEntries(K.map((k) => [k, ''])), enabled: true };
      if (list.some((y) => y.id === x.id)) x.id = `${x.id}-${list.length + 1}`;
      list.push(x);
    }
    for (const [k, v] of Object.entries(a.fields || {})) {
      if (!K.includes(k)) throw new NjqaError('bad_path', { detail: `${a.group} has no field ${k}` });
      x.fields[k] = String(v ?? '');
    }
    if (a.title !== undefined) x.title = String(a.title);
    if (a.enabled !== undefined) x.enabled = !!a.enabled;
  }
  saveGroup(a.group, list, proj.id);
  await done(fileEvent(DATA_FILE.credentials));
  return redact({ project: proj.id, groups: credListing(a.group, proj.id) });
}

/** The project bar of the Credentials card: list, add, rename, remove (remove needs confirm:true: the project's accounts go with it). */
async function credentialProjects(a) {
  if (!a.action || a.action === 'list') return { projects: projectList() };
  if (a.action === 'remove' && a.confirm !== true) throw new NjqaError('bad_path', { detail: 'confirm:true is required: the project and its accounts are removed' });
  let r;
  try { r = editProjects(a); } catch (e) { throw new NjqaError('bad_path', { detail: e.message }); }
  await done(fileEvent(DATA_FILE.credentials));
  return r;
}

function paths() {
  const r = roots();
  return {
    version: toolVersion(r.home), data: r.data, local: r.local, home: r.home, live: r.live, engine: path.join(r.home, 'engine'), reference: path.join(r.home, 'reference'),
    mcp_command: `claude mcp add-json ${ROOTS.id} '${JSON.stringify({ type: 'stdio', command: 'node', args: [path.join(r.home, 'mcp', 'server.mjs')] })}' -s user`,
    node_command: 'winget install -e --id OpenJS.NodeJS.LTS',
    cli: `node "${path.join(r.home, 'mcp', 'cli.mjs')}" <tool> --json '<input>'`,
    update_package_hint: 'update_inspect {path}, then update_apply {path, confirm:true}',
  };
}

// ------------------------------------------------------------------ the data folder
async function dataFolder(a) {
  if (a.path === undefined) return dataState();
  const r = assignData(a.path);
  await bridgeNotify('data', dataState());
  return r;
}

// ------------------------------------------------------------------ picker tools: the picker lives in the bridge
const pk = (op, mapArgs = (a) => a) => async (a) => bridgeCall(op, mapArgs(a), { start: true });
const PURPOSES = ['data', 'updates-folder', 'update-package', 'image', 'export', 'folder'];
const PICKER_NOTE = ' The picker is the hub\'s own folder browser (no native dialog); the open hub window shows the same picker. picker.error carries a refusal with a plain message in Arabic and English; the picker stays open.';

// ------------------------------------------------------------------ updates
async function updateFolder(a) {
  if (a.clear) { unassignFolder('updates'); await bridgeNotify('folders', readAssigned().folders); return { folder: null, found: null }; }
  if (a.path !== undefined) { assignFolder('updates', a.path); await bridgeNotify('folders', readAssigned().folders); }
  return updateScan();
}

// ------------------------------------------------------------------ the open window
const ui = (cmd, args = {}, timeout_ms) => bridgeCall('ui.run', { cmd, args, timeout_ms }, { start: false });
async function hubCommand(a) {
  if (!a.cmd) return { commands: ACTION_COMMANDS };
  return ui(a.cmd, a.args || {}, a.timeout_ms);
}
async function bridgeStatus(a = {}) {
  // start:true starts the bridge when none runs; register:true links Claude Code / VS Code to this install
  if (a.start) await ensureBridge();
  const registered = a.register ? ensureNjqaMcp() : null;
  const info = readBridge();
  if (!info || !(await bridgeAlive(info))) return { running: false, ...(registered ? { registered } : {}), hint: 'Open NJ-QA from its icon (NJ-QA.exe), call this with start:true, or any picker_* tool starts one that ends by itself when idle.' };
  const live = await bridgeCall('bridge.info');
  let links = null; try { links = await bridgeCall('link.status'); } catch { /* an older bridge */ }
  return { running: true, ...live, ...(links ? { claude: links.mcp } : {}), ...(registered ? { registered } : {}) };
}

export function hubTools() {
  const settingsProps = {
    lang: S({ enum: LANGS }), theme: S({ enum: THEMES }), notify: { type: 'boolean' }, updates: { type: 'boolean', description: 'look for a newer version on GitHub when the hub opens' }, browser: S(),
    sound: { type: 'object', description: 'on, volume 0-100, dnd, types {type:bool}, quiet {on, from HH:MM, to HH:MM}, crew {on, replace, members {name:bool}}' },
    inbox: { type: 'object', description: 'where Jira emails are read from: source outlook_classic|off, jira_sender (the address Jira sends from), me (your Jira display name)' },
  };
  return [
    { name: 'data_folder', description: 'The data folder (NJ-QA-data): its path, whether it exists and is writable, and whether it was assigned. With path it ASSIGNS that folder, no permission needed: the NJ-QA-data folder, a folder with the marker file, or a folder that holds NJ-QA-data are accepted; the tool folder, its defaults\\ folder and a folder inside the data folder are refused with a plain message.',
      inputSchema: { type: 'object', properties: { path: S() } }, handler: dataFolder },
    { name: 'picker_open', description: `Open the hub's folder picker for a purpose (data: the data folder · updates-folder: where update files arrive · update-package: a .zip, .7z or folder · image: a profile photo · export: where to save the exported version · folder: any folder). Optional path to start in. If one is open it is returned.${PICKER_NOTE}`,
      inputSchema: { type: 'object', properties: { purpose: S({ enum: PURPOSES }), path: S() } }, handler: pk('picker.open', (a) => ({ purpose: a.purpose || 'folder', path: a.path, by: 'tool' })) },
    { name: 'picker_go', description: 'Navigate the open picker to an absolute path ("" lists the drives; up:true goes to the parent). A file of the wanted type is selected. A missing path comes back as picker.error and the listing stays.',
      inputSchema: { type: 'object', properties: { path: S(), up: { type: 'boolean' } } }, handler: (a) => (a.up ? bridgeCall('picker.up', {}, { start: true }) : bridgeCall('picker.go', { path: a.path ?? '' }, { start: true })) },
    { name: 'picker_mkdir', description: 'Create a folder named `name` inside the picker\'s current folder and go into it. One name only (no \\ / : * ? " < > |). picker.error: badname, exists, failed.',
      inputSchema: { type: 'object', required: ['name'], properties: { name: S() } }, handler: pk('picker.mkdir') },
    { name: 'picker_choose', description: `Choose the current folder (or \`path\`, which it goes to first) — or the selected file. The purpose decides what happens: for data it assigns the data folder; a refusal (for example the tool folder or defaults\\) leaves the picker open with picker.error. On success: open=false and last = {outcome:"chosen", purpose, path, result}.${PICKER_NOTE}`,
      inputSchema: { type: 'object', properties: { path: S() } }, handler: pk('picker.choose') },
    { name: 'picker_cancel', description: 'Close the open picker; nothing changes.', inputSchema: { type: 'object', properties: {} }, handler: pk('picker.cancel') },
    { name: 'picker_state', description: 'The picker the hub shows: {rev, open, picker:{purpose, path, selected, listing:{entries:[{name,path,kind,role?}], parent, error?}, places, error?}, last}. Reading it starts nothing.',
      inputSchema: { type: 'object', properties: {} }, handler: async () => { try { return await bridgeCall('picker.state'); } catch (e) { if (e.code === 'bridge_down') return { rev: 0, open: false, picker: null, last: null, bridge: false }; throw e; } } },
    { name: 'set_profile', description: 'Save the profile (DATA/profile.json): name_ar and name_en (up to 60 characters, emoji fine; at least one), and photo as a data URL (webp/png/jpeg under 400 KB; "" removes it; omitted keeps it). Atomic. The open hub shows it at once.',
      inputSchema: { type: 'object', properties: { name_ar: S(), name_en: S(), photo: S() } }, handler: async (a) => done(fileEvent(DATA_FILE.profile), (({ photo, ...d }) => ({ ...d, has_photo: !!photo }))(saveProfile(a))) },
    { name: 'get_settings', description: 'The personal settings from DATA/settings.local.json: language, theme, notifications switch, browser choice, and the sound block (switches per type, volume, quiet hours, Windows Do Not Disturb, crew sounds).',
      inputSchema: { type: 'object', properties: {} }, handler: () => ({ ...getSettings(), browsers: readJson(path.join(roots().local, 'browsers.json'), {})?.list || [], launch: readJson(path.join(roots().local, 'browsers.json'), {})?.launch || null }) },
    { name: 'set_settings', description: 'Change personal settings: lang (ar|en), theme (light|dark|system), notify, tray (minimize NJ-QA to the Windows notification area instead of the taskbar; read by NJ-QA.exe at launch), browser (an id from the browser list, used from the next launch) and sound {on, volume, dnd, types, quiet, crew}. Only what you give changes. The open hub applies it at once (newest `updated` wins).',
      inputSchema: { type: 'object', properties: settingsProps }, handler: setSettingsTool },
    { name: 'get_budget', description: 'The token budget (thousands of fresh tokens per ticket): the default {warn_k, stop_k, source: settings|built-in} (built-in 3000/4000 = 3.0M warn / 4.0M stop), per_task overrides by work or ticket id, the limits (stop 100 to 20000). With id, also the budget that work runs under and where it comes from (task|default|built-in). Read only: the owner changes it in Settings (set_budget does the same).',
      inputSchema: { type: 'object', properties: { id: S() } }, handler: (a) => ({ ...getBudget(), ...(a.id !== undefined ? { effective: effectiveBudget(a.id) } : {}) }) },
    { name: 'set_budget', description: 'Set the per-ticket token limit, as Settings › الميزانية does: limit_m in millions of fresh tokens (0.5 to 20, steps of 0.5; default 4). Warn is 75% of it. A run warns and stops at these figures. Owner decision: use only when the owner asked for it; never raise it to get past a stop.',
      inputSchema: { type: 'object', required: ['limit_m'], properties: { limit_m: { type: 'number' } } }, handler: (a) => done(fileEvent(DATA_FILE.settings), setBudgetLimit(a)) },
    { name: 'set_credentials', description: "Edit credentials (the hub's Credentials card). Wired set: {group, account (id, position or title; a new id adds one), fields {key:value}, title, enabled} · {group, remove} · {group, restore} · {group, order [ids]}. Your own sets, with op: set {type, title, owner_only; or set to edit} · entry {set, entry?, title, enabled} (a new one copies the last entry's rows, empty) · row {set, entry, row?, label, kind text|secret|email|url|phone|number|date|multiline|image|file, value, file_path} · notes {set|group, entry?, notes} · remove|restore {set|group, entry?, row?}. A wired type in a new project adds that set. Answers are masked.",
      inputSchema: { type: 'object', properties: { group: S(), project: S(), op: S({ enum: ['set', 'entry', 'row', 'notes', 'remove', 'restore'] }), set: S(), type: S(), entry: S(), row: S(), label: S(), kind: S({ enum: ['text', 'secret', 'email', 'url', 'phone', 'number', 'date', 'multiline', 'image', 'file'] }), value: S(), file_path: S(), notes: S(), owner_only: { type: 'boolean' }, lang: S({ enum: ['ar', 'en'] }), account: S(), fields: { type: 'object' }, title: S(), enabled: { type: 'boolean' }, remove: S(), restore: S(), order: { type: 'array', items: S() } } }, handler: setCredentials },
    { name: 'credential_projects', description: 'The credential projects (the project bar above the Credentials card): DEMO (the shipped defaults, always first) and your own, e.g. another client. {action:list} · {action:add, name} -> id · {action:rename, id, name} · {action:remove, id, confirm:true} (its accounts go with it). Scripts and the engine read the project of the run they work in (its work.json: give the credentials project the same name as the project) or the one NJQA_PROJECT=<id or name> names; outside a run, unset = DEMO.',
      inputSchema: { type: 'object', properties: { action: S({ enum: ['list', 'add', 'rename', 'remove'] }), id: S(), name: S(), confirm: { type: 'boolean' } } }, handler: credentialProjects },
    { name: 'mattermost_send', description: 'Post a message to Mattermost through the incoming webhook in Settings › Credentials › Mattermost: {text, channel?}. channel "@user" sends to that person, a channel name posts there, empty uses the saved default. The post shows under the owner’s name: send only a message the owner asked for. Markdown and emoji shortcodes work. The webhook URL is never returned. Errors: bad_input, not_configured, network, refused.',
      inputSchema: { type: 'object', required: ['text'], properties: { text: S(), channel: S() } }, handler: (a) => mattermostSend(a) },
    { name: 'get_paths', description: 'Where everything is (data folder, live cache and logs, the tool folder, engine, reference) and the ready-to-paste commands the Settings page copies: register the MCP server, install Node, the CLI line.',
      inputSchema: { type: 'object', properties: {} }, handler: () => paths() },
    { name: 'update_inspect', description: 'Look inside an update package (a folder, .zip or .7z) and say what it is: from/to version, older|same|newer, how many files change, are added, are removed. Changes nothing. Errors: not-found, not-package, damaged, unsafe, no-7z, edition, edition-conflict. `merged` = the public edition onto a team copy: only public changes come in and the team\'s own files stay.',
      inputSchema: { type: 'object', required: ['path'], properties: { path: S() } }, handler: (a) => updateInspect(a) },
    { name: 'update_check', description: 'Is a newer NJ-QA released on GitHub? {state: newer|latest|none|no_access|offline|off, current, latest, notes}. Changes nothing. Asks GitHub at most every 6 hours unless force:true. Install it with update_apply {latest:true, confirm:true}, only after the person agreed.',
      inputSchema: { type: 'object', properties: { force: { type: 'boolean' } } }, handler: (a) => updateCheck(a) },
    { name: 'update_apply', description: 'Install an update package: path (on this computer) or latest:true (the newest GitHub release). Needs confirm:true (explicit consent); an older package also needs allow_downgrade:true, and one that removes unusually many files allow_removals:true (ask the person first). Verifies every hash, backs up, swaps only the tool\'s own files, runs setup, rolls back on any failure; personal data is never touched. Runs as a job: read update_status, or pass wait:true to get the final result. `setup` (full|lite|none) is for tests on a copy of the tool.',
      inputSchema: { type: 'object', properties: { path: S(), latest: { type: 'boolean' }, confirm: { type: 'boolean' }, allow_downgrade: { type: 'boolean' }, allow_removals: { type: 'boolean' }, wait: { type: 'boolean' }, timeout_s: { type: 'integer', minimum: 5 }, setup: S({ enum: ['full', 'lite', 'none'] }) } }, handler: (a) => updateApply(a) },
    { name: 'update_status', description: 'Progress and result of the last update: {state: idle|starting|verifying|backing-up|swapping|setup|checking|done|failed, pct, from, to, message [ar, en], ok, code, log, running}. The hub card shows the same file.',
      inputSchema: { type: 'object', properties: {} }, handler: () => updateStatus() },
    { name: 'update_folder', description: 'The updates folder the hub watches for NJ-QA-x.y.z.zip|.7z: with path assigns it, with clear:true stops watching; always returns the folder and the newest package newer than this build.',
      inputSchema: { type: 'object', properties: { path: S(), clear: { type: 'boolean' } } }, handler: updateFolder },
    { name: 'export_version', description: 'Export this version as NJ-QA-<version>.7z (7-Zip ultra) for a coworker to unpack and run setup.cmd: the tool\'s own files only, never the data folder (history, runs, decisions, projects, profile, settings, notifications, own credentials), install-id, logs, dist or handoff. Jira/Azure/email defaults blank, staging test accounts kept. Needs dest (a folder) and confirm:true; an existing file is never replaced (-2). Runs as a job: read export_status, or pass wait:true. The result carries path, size, files, credential groups and the self-check (7z t, listing, search for personal values). Needs 7-Zip.',
      inputSchema: { type: 'object', required: ['dest'], properties: { dest: S(), confirm: { type: 'boolean' }, wait: { type: 'boolean' }, timeout_s: { type: 'integer', minimum: 5 } } }, handler: (a) => exportVersion(a) },
    { name: 'export_status', description: 'Progress and result of the last export: {state: idle|starting|checking|staging|guards|manifest|compressing|verifying|done|failed, pct, message [ar, en], ok, code, result:{path, size, files, credentials, self_check}, running}. With open:true it also shows the exported file in Explorer; with share:true it adds share_notes {v, date, ar, en}: the share-ready release notes of this version (the box under the export card, hub/i18n/share-notes.js). The hub card reads the same file.',
      inputSchema: { type: 'object', properties: { open: { type: 'boolean' }, share: { type: 'boolean' } } }, handler: (a) => ({ ...exportStatus(), ...(a.open ? exportReveal() : {}), ...(a.share ? { share_notes: shareNotes() } : {}) }) },
    { name: 'hub_state', description: 'What the open hub window shows: route and tab, language, theme, bridge and data-folder state, open picker, banners, filter chips pressed, History filters, notification drawer, open dialogs. Needs a hub window open.',
      inputSchema: { type: 'object', properties: {} }, handler: () => ui('state') },
    { name: 'hub_navigate', description: 'Go to a place in the open hub: a tab (live, review, history, settings, profile) or a deep link (review/<run>/<KEY>/note/<id>), as «اذهب / Go to» and the tab keys do. Without a window open, `hash` is queued for the next start.',
      inputSchema: { type: 'object', properties: { route: S(), hash: S() } }, handler: async (a) => {
        const route = a.route || a.hash;
        if (!route) throw new NjqaError('bad_path', { detail: 'route is needed' });
        try { return await ui('navigate', { route }); } catch (e) {
          if (e.code !== 'no_page' && e.code !== 'bridge_down') throw e;
          const { writeGoto } = await import('./notify.mjs'); const hash = '#/' + String(route).replace(/^#?\/?/, '');
          return { queued: true, rev: writeGoto(hash) };
        }
      } },
    { name: 'hub_command', description: 'Run one of the hub\'s own commands in the open window (press the control a person presses): filters, Organize, group-by, notification drawer, history filters, report export, sound preview, shortcut sheet, journal flush. Call with no cmd to list them. Needs a hub window open.',
      inputSchema: { type: 'object', properties: { cmd: S(), args: { type: 'object' }, timeout_ms: { type: 'integer', minimum: 100 } } }, handler: hubCommand },
    { name: 'lessons_list', description: 'The durable lessons (what earlier runs and sessions taught the crew; DATA/lessons): rule, why, scope (project, preset, type, service, role), source (run, decision, wall, session, import-1.0), status (active, candidate, retired), hits and last_used. Filters: status, source, project, preset, type, service, role, scope:"none" (no scope), q (text). Counts per status and source cover all lessons.',
      inputSchema: { type: 'object', properties: { status: S({ enum: STATUSES }), source: S({ enum: KINDS }), project: S(), preset: S(), type: S(), service: S(), role: S({ enum: ROLES }), scope: S({ enum: ['none'] }), q: S(), limit: { type: 'integer', minimum: 1 }, people: { type: 'boolean', description: 'also return people: who added the lessons (History «من أضاف الدروس»): per person the lessons, by state, kind, type and role, first and last import' } } },
      handler: (a) => (a.people ? { ...listLessons(a), people: lessonPeople({ photos: false }).people } : listLessons(a)) },
    { name: 'lessons_set', description: 'Change one lesson, as the hub’s «📚 الدروس» buttons do: accept (a candidate becomes active), edit (rule, why or scope; a new record, same id), retire (kept, never printed to agents), restore (retired -> active). Records are appended, never deleted.',
      inputSchema: { type: 'object', required: ['id', 'action'], properties: { id: S(), action: S({ enum: SET_ACTIONS }), rule: S(), why: S(), scope: { type: 'object', description: 'project, preset, type, service, role (leader|tester|harvester|scavenger); empty = every work' }, who: S() } },
      handler: async (a) => done(fileEvent(DATA_FILE.lessons), setLesson({ ...a, by: a.who || 'the owner' })) },
    { name: 'lessons_export', description: 'Export every lesson into one .json (as Settings › «📚 الدروس» · «⬇️ تصدير الدروس»): each lesson\'s full record, the exporter\'s identity (profile names, photo, install id) on the file and on each lesson they authored, the people of every trace, and an index by project › directorate › service, by kind, type, role and state, plus the whole set. The store is only read. path: a folder or a .json inside the data folder, an assigned folder or the njqa-exports temp folder (default DATA/exports); an existing file is never replaced.',
      inputSchema: { type: 'object', properties: { path: S() } }, handler: (a) => exportLessons({ out: confineOut(a.path) || undefined }) },
    { name: 'lessons_import', description: 'Import a lessons .json (as «⬆️ استيراد الدروس»). apply:false (default) returns the summary only: new, merged, skipped, by contributor. apply:true with confirm:true (the owner agreed) appends: a lesson with the same rule and scope keeps its status and gains the contributor in its trace; any other comes in as a candidate for the owner to accept; nothing is deleted or overwritten; the same file twice adds nothing. A wrong, newer, malformed or over-size file is refused with a plain message.',
      inputSchema: { type: 'object', required: ['path'], properties: { path: S(), apply: { type: 'boolean' }, confirm: { type: 'boolean' } } }, handler: lessonsImportTool },
    { name: 'knowledge_list', description: 'The knowledge of ONE project (Settings › 📚 الدروس › 🧠 المعرفة): short rules distilled from several lessons of the same project and topic. Each entry: topic, statement_ar, statement_en, status (draft = waits for the owner, active = given to agents, retired), confidence (active source lessons + their hits), stale (a source lesson was retired), sources and sources_detail. project: id or name (default NJQA_PROJECT, else DEMO); a project never sees the knowledge of another. Counts and topics cover all entries of the project.',
      inputSchema: { type: 'object', properties: { project: S(), status: S({ enum: K_STATUSES }) } }, handler: (a) => listKnowledge(a) },
    { name: 'knowledge_set', description: 'Change one knowledge entry of a project. rewrite: the text of a DRAFT (statement_ar, statement_en): what an agent may do, never more. activate | retire | edit belong to the owner (the hub buttons اعتمد / استبعد / عدّل): refused unless confirm:true (the owner said so in this conversation) and refused for a crew agent (NJ_QA_ROLE set). Records are appended, never deleted.',
      inputSchema: { type: 'object', required: ['project', 'id', 'action'], properties: { project: S(), id: S(), action: S({ enum: K_ACTIONS }), statement_ar: S(), statement_en: S(), confirm: { type: 'boolean', description: 'the owner agreed (needed for activate, retire, edit)' }, who: S() } },
      handler: async (a) => {
        const owner = OWNER_ACTIONS.includes(a.action) && a.confirm === true && !process.env.NJ_QA_ROLE;
        const r = setKnowledge(a, { owner });
        return done(fileEvent(DATA_FILE.knowledge(r.project)), r);
      } },
    { name: 'knowledge_distill', description: 'Grow and purify one projects knowledge from its lessons (no model call; `learn` runs it too): 3 or more active lessons on one topic that no entry covers become a DRAFT (up to 6 sources) for the owner; drafts sharing half their sources merge; a retired source lesson marks its entry stale. Idempotent. Never activates anything.',
      inputSchema: { type: 'object', properties: { project: S() } }, handler: async (a) => { const r = distill(a); return distillChanged(r) ? done(fileEvent(DATA_FILE.knowledge(r.project)), r) : r; } },
    { name: 'folder_icons_apply', description: 'Put NJ-QA\'s custom icons on every tool folder and the data folder now (as Settings → «📁 أيقونات المجلدات», setup.cmd and the updater do), then ask Explorer to repaint. Never overwrites a desktop.ini NJ-QA did not write.',
      inputSchema: { type: 'object', properties: {} }, handler: () => refreshFolderIcons() },
    { name: 'folder_icons_reset', description: 'Back to the Windows default folder icons (Settings → «📁 أيقونات المجلدات» · «استعادة الافتراضي»): removes the desktop.ini NJ-QA wrote from the tool folders and the data folder and the folders read-only flag, asks Explorer to repaint, and remembers the choice so setup and the updater leave the folders plain until folder_icons_apply is used again. Never touches a desktop.ini NJ-QA did not write, nor any folder outside the tool and data folders.',
      inputSchema: { type: 'object', properties: {} }, handler: () => resetFolderIcons() },
    { name: 'bridge_status', description: "Is NJ-QA's bridge (the local helper behind the hub's folder access) running: pid, port, version, hub windows, and the Claude side: whether Claude Code / VS Code are linked to this install (claude.registered: ok | stale | missing | unreadable) and which Claude sessions have the MCP server running now (claude.sessions; stale:true = a session that started before the tool's code changed). It starts with NJ-QA.exe and ends by itself 2 minutes after the last window closes. start:true starts it when it is not running; register:true links Claude Code / VS Code to this install (its settings file is backed up first; reload the VS Code window afterwards): the two fixes of the hub footer's link chips.",
      inputSchema: { type: 'object', properties: { start: { type: 'boolean' }, register: { type: 'boolean' } } }, handler: bridgeStatus },
  ];
}
