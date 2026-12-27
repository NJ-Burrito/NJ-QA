// Workbench terminal (docs/2.0/checkpoints/w-terminal.md). A persistent PowerShell 7 (else Windows PowerShell, else cmd) per tab, started hidden
// (windowsHide) with PIPES, never a pseudo-terminal: plain text out, no full-screen programs (vim, less, python REPL). Output streams to the hub as
// 'wbterm' events; the whole log stays here so a reload brings it back. One command at a time per tab: the command goes in as a base64 line (so Arabic,
// quotes and several lines survive the pipe), followed by a marker line that carries the exit state and the new folder, which tells us it finished.
// Ctrl+C = kill the shell's whole process tree (taskkill /T) and start a fresh shell in the same folder on the next command; never the bridge.
// A tab's process dies when the tab closes, when the hub has been gone for a grace period (hub-opened tabs only), and when the bridge stops.
// Besides the owner's tabs there is a read-only «Claude» tab per chat tab: every Bash/PowerShell command Claude runs, with its output.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { NjqaError } from './messages.mjs';
import { foldersGet } from './wb-files.mjs';
import { roots } from './paths.mjs';
import { pidAlive } from './util.mjs';

const MAX_TABS = 8, MAX_LOG = 300000, MAX_SEND = 20000;
const MARK = '@@NJQA@@';
const SHELLS = ['pwsh', 'powershell', 'cmd'];

const onPath = (exe, env) => { for (const d of (env.PATH || env.Path || '').split(path.delimiter)) { const f = d && path.join(d, exe); if (f && fs.existsSync(f)) return f; } return null; };
/** The shell a new tab starts: want = 'pwsh' | 'powershell' | 'cmd' (or NJQA_TERM_SHELL), else the best present. -> { kind, exe, name } */
function findShell(want, env = process.env) {
  want = want || env.NJQA_TERM_SHELL || '';
  if (want && !SHELLS.includes(want)) throw new NjqaError('wb_bad', { detail: `shell is one of ${SHELLS.join(', ')}` });
  if (process.platform !== 'win32') { const e = onPath('pwsh', env); return e ? { kind: 'pwsh', exe: e, name: 'PowerShell 7' } : { kind: 'sh', exe: '/bin/sh', name: 'sh' }; }
  const sys = env.SystemRoot || 'C:\\Windows';
  const found = {
    pwsh: onPath('pwsh.exe', env) || [path.join(env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe')].find((f) => fs.existsSync(f)) || null,
    powershell: [path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')].find((f) => fs.existsSync(f)) || null,
    cmd: env.ComSpec || path.join(sys, 'System32', 'cmd.exe'),
  };
  const kind = (want && found[want] ? want : SHELLS.find((k) => found[k]));
  if (!kind) throw new NjqaError('wb_bad', { detail: 'no shell found (pwsh, powershell, cmd)' });
  return { kind, exe: found[kind], name: kind === 'pwsh' ? 'PowerShell 7' : kind === 'powershell' ? 'Windows PowerShell' : 'cmd' };
}

/** Where a chunk of stdout may be cut without splitting the marker token or an ANSI escape sequence (the rest waits for the next chunk). */
function holdFrom(s, token = MARK) {
  let cut = s.length;
  for (let k = Math.min(token.length - 1, s.length); k > 0; k--) if (token.startsWith(s.slice(-k))) { cut = s.length - k; break; }
  const e = s.lastIndexOf('\x1b');
  if (e >= 0 && e >= s.length - 40 && e < cut && !/^\x1b(\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)|[^[\]])/.test(s.slice(e))) cut = e;
  if (cut === s.length && s.endsWith('\r')) cut = s.length - 1;
  return cut;
}

function killTree(pid, sync) {
  if (!pid) return Promise.resolve();
  if (process.platform !== 'win32') { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } return Promise.resolve(); }
  const a = ['/PID', String(pid), '/T', '/F'], o = { windowsHide: true, stdio: 'ignore' };
  if (sync) { try { spawnSync('taskkill', a, o); } catch { /* gone */ } return Promise.resolve(); }
  return new Promise((res) => { try { const c = spawn('taskkill', a, o); c.on('error', () => res()); c.on('close', () => res()); } catch { res(); } });
}
export const alive = pidAlive;

/** emit(event, data) tells the hub. graceMs: how long the hub may be gone before its tabs are closed. */
export function createTerms({ emit, graceMs = 8000 }) {
  const tabs = new Map();
  let counter = 0, graceTimer = null;
  const bad = (detail) => new NjqaError('wb_bad', { detail });
  const tabOf = (id) => { const t = tabs.get(String(id || '')); if (!t) throw new NjqaError('wb_unknown', { detail: `terminal ${id}` }); return t; };
  const metaOf = (t) => ({ id: t.id, kind: t.kind, title: t.title, cwd: t.cwd, shell: t.shell?.name || '', state: t.run || t.inflight > 0 ? 'running' : 'idle', last: t.last, owner: t.owner, readonly: t.kind === 'claude', pid: t.child?.pid || null });
  const push = (t, ev) => { t.seq++; emit('wbterm', { tab: t.id, seq: t.seq, ...ev }); };
  const meta = (t) => push(t, { op: 'meta', meta: metaOf(t) });
  const size = (t) => t.log.reduce((n, x) => n + (x.text ? x.text.length : 20), 0);
  function add(t, item) {
    item.i = t.next++; t.log.push(item); push(t, { op: 'add', item });
    while (t.log.length > 1 && size(t) > MAX_LOG) t.log.shift();   // old lines fall off the front; items keep their own numbers
    return item;
  }
  function out(t, text, err) {
    text = String(text).replace(/\r/g, ''); if (!text) return;
    const l = t.log[t.log.length - 1];
    if (l && l.t === 'out' && !!l.err === !!err) { l.text += text; push(t, { op: 'delta', i: l.i, text }); } else add(t, { t: 'out', text, err: !!err });
  }

  const mk = (o) => ({ id: o.id, kind: o.kind, title: o.title, cwd: o.cwd, shell: o.shell || null, owner: o.owner || 'mcp', seq: o.seq || 0, next: o.next || 1, log: o.log || [], child: null, run: null, inflight: 0, last: o.last || null, pend: '', stopping: false, claude: new Map() });
  function newTab(o) {
    if (tabs.size >= MAX_TABS) throw new NjqaError('wb_limit');
    const id = o.id || 't' + (++counter) + crypto.randomBytes(2).toString('hex');
    const t = mk({ ...o, id });
    tabs.set(id, t);
    emit('wbterm', { op: 'list', tabs: [...tabs.values()].map(metaOf) });
    return t;
  }

  // ------------------------------------------------------------ the shell process
  function ensureShell(t) {
    if (t.child) return;
    const env = { ...process.env, NJQA_TERMINAL: '1' };
    const args = t.shell.kind === 'cmd' ? ['/d', '/q'] : t.shell.kind === 'sh' ? [] : ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '-'];
    const c = spawn(t.shell.exe, args, { cwd: t.cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    t.child = c; t.stopping = false; t.pend = ''; t.init = null;
    c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
    c.stdout.on('data', (d) => stdout(t, d));
    c.stderr.on('data', (d) => { if (t.child === c) out(t, d, true); });
    c.stdin.on('error', () => { /* the shell is gone: the exit handler reports it */ });
    c.on('error', (e) => { if (t.child === c) { t.child = null; out(t, `Could not start ${t.shell.name}: ${e.message}\n`, true); endRun(t, 'failed', 1); } });
    c.on('exit', (code) => {
      if (t.child !== c) return;
      t.child = null;
      if (t.run) { const st = t.stopping ? 'stopped' : 'failed'; if (!t.stopping) out(t, `The shell ended (exit ${code}).\n`, true); endRun(t, st, code ?? 1); }
      else if (!t.stopping && tabs.has(t.id)) { add(t, { t: 'info', text: 'shell-exited' }); meta(t); }
    });
    if (t.shell.kind === 'cmd') { t.init = MARK + 'init' + crypto.randomBytes(3).toString('hex'); c.stdin.write(`@echo off\r\nchcp 65001>nul\r\necho ${t.init}\r\n`); }   // cmd prints a banner and prompts first: dropped up to this marker
    else if (t.shell.kind !== 'sh') c.stdin.write('[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$OutputEncoding=[Text.UTF8Encoding]::new($false)\n');
  }

  function stdout(t, chunk) {
    t.pend += chunk.replace(/\r\n/g, '\n');
    if (t.init) {
      const i = t.pend.indexOf(t.init), e = i < 0 ? -1 : t.pend.indexOf('\n', i);
      if (e < 0) { t.pend = t.pend.slice(-t.init.length); return; }
      t.pend = t.pend.slice(e + 1); t.init = null;
    }
    const run = t.run;
    if (!run) { const cut = holdFrom(t.pend); if (cut) { out(t, t.pend.slice(0, cut)); t.pend = t.pend.slice(cut); } return; }
    for (;;) {
      const i = t.pend.indexOf(run.token);
      if (i < 0) { const cut = holdFrom(t.pend, run.token); if (cut) { out(t, t.pend.slice(0, cut)); t.pend = t.pend.slice(cut); } return; }
      const e = t.pend.indexOf('\n', i);
      if (e < 0) { if (i) { out(t, t.pend.slice(0, i)); t.pend = t.pend.slice(i); } return; }   // the marker line is not complete yet
      out(t, t.pend.slice(0, i));
      const [bad1, lec, ...cwd] = t.pend.slice(i + run.token.length, e).split('@@');
      t.pend = t.pend.slice(e + 1);
      const dir = cwd.join('@@').trim();
      const code = parseInt(lec, 10) || (bad1 === '1' ? 1 : 0);
      if (dir && fs.existsSync(dir)) t.cwd = dir;
      run.finishing = setTimeout(() => endRun(t, code === 0 ? 'done' : 'failed', code), 25);   // stderr is a second pipe: let its last bytes land first
      return;
    }
  }

  function endRun(t, state, code) {
    const run = t.run; if (!run) return;
    clearTimeout(run.finishing); t.run = null;
    if (t.pend) { out(t, t.pend); t.pend = ''; }
    t.last = { state, code, ms: Date.now() - run.t0 };
    add(t, { t: 'end', state, code, ms: t.last.ms });
    meta(t);
  }

  // ------------------------------------------------------------ operations
  function folderOk(p) {
    const f = foldersGet();
    if (!p) return f[0]?.path || roots().data;
    const hit = f.find((x) => x.path.toLowerCase() === String(p).toLowerCase());
    if (!hit) throw new NjqaError('wb_folder', { detail: String(p) });
    return hit.path;
  }
  // every shell answers with  token + <new error 0|1> @@ <native exit code> @@ <folder>
  function wrap(t, text, token) {
    if (t.shell.kind === 'cmd') return `${text}

echo ${token}0@@%ERRORLEVEL%@@%CD%

`;
    if (t.shell.kind === 'sh') return `${text}
__s=$?; echo "${token}0@@$__s@@$PWD"
`;
    const b64 = Buffer.from(text, 'utf8').toString('base64');
    const top = '$(if($Error.Count){$Error[0]}else{$null})';
    return `$__e=${top};$global:LASTEXITCODE=0
. ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')))) 2>&1
$__n=[int](-not [object]::ReferenceEquals(${top},$__e));$__l=$LASTEXITCODE;Write-Output "${token}$__n@@$__l@@$((Get-Location).Path)"
`;
  }

  const api = {
    tabs,
    /** A new owner's tab: cwd must be an added folder (the shell itself may then go anywhere: it is the owner's own terminal). by: 'hub' tabs end with the hub. */
    open({ cwd, shell, title, by } = {}) {
      const sh = findShell(shell);
      const dir = folderOk(cwd);
      const n = [...tabs.values()].filter((x) => x.kind === 'user').length + 1;
      const t = newTab({ kind: 'user', title: String(title || '').slice(0, 40) || `Terminal ${n}`, cwd: dir, shell: sh, owner: by === 'hub' ? 'hub' : 'mcp' });
      meta(t);
      return { ok: true, ...metaOf(t) };
    },
    send({ tab, text }) {
      const t = tabOf(tab);
      if (t.kind === 'claude') throw new NjqaError('wb_readonly');
      if (t.run) throw new NjqaError('wb_term_busy');
      text = String(text ?? '').replace(/\r\n/g, '\n').replace(/\n+$/, '');
      if (!text.trim()) throw bad('an empty command');
      if (text.length > MAX_SEND) throw bad(`a command is at most ${MAX_SEND} characters`);
      ensureShell(t);
      const token = MARK + crypto.randomBytes(4).toString('hex') + '@@';
      t.run = { token, t0: Date.now(), finishing: null };
      add(t, { t: 'cmd', text, cwd: t.cwd }); meta(t);
      try { t.child.stdin.write(wrap(t, text, token)); } catch (e) { out(t, `Could not write to the shell: ${e.message}\n`, true); endRun(t, 'failed', 1); }
      return { ok: true, tab: t.id, state: 'running' };
    },
    /** Ctrl+C: the running command's whole tree dies; the next command starts a fresh shell in the same folder. */
    async stop({ tab }) {
      const t = tabOf(tab);
      if (!t.run || !t.child) return { ok: true, state: metaOf(t).state, stopped: false };
      const c = t.child; t.stopping = true;
      await killTree(c.pid);
      await new Promise((r) => { if (c.exitCode !== null || c.signalCode) r(); else { c.once('exit', r); setTimeout(r, 1500); } });
      if (t.child === c) t.child = null;
      if (t.run) { out(t, '^C\n'); endRun(t, 'stopped', 130); } else meta(t);
      return { ok: true, state: 'idle', stopped: true };
    },
    clear({ tab }) {
      const t = tabOf(tab); t.log.length = 0; t.seq++; emit('wbterm', { tab: t.id, seq: t.seq, op: 'reset' }); return { ok: true };
    },
    async close({ tab }) {
      const t = tabOf(tab); const c = t.child;
      tabs.delete(t.id); t.stopping = true; t.child = null;
      clearTimeout(t.run?.finishing); t.run = null;
      if (c) await killTree(c.pid);
      emit('wbterm', { op: 'closed', tab: t.id }); emit('wbterm', { op: 'list', tabs: [...tabs.values()].map(metaOf) });
      return { ok: true, closed: t.id, pid: c?.pid || null };
    },
    list() { return { tabs: [...tabs.values()].map(metaOf) }; },
    state({ tab, tail } = {}) {
      const t = tabOf(tab);
      const log = tail ? t.log.slice(-tail) : t.log;
      const text = log.map((x) => x.t === 'cmd' ? `${x.who === 'claude' ? '[Claude] ' : ''}$ ${x.text}\n` : x.t === 'out' ? x.text : x.t === 'end' ? `[${x.state} · exit ${x.code} · ${x.ms} ms]\n` : '').join('').slice(-8000);
      return { ...metaOf(t), seq: t.seq, log, text };
    },

    // ---------------------------------------------------------- the read-only Claude tab (one per chat tab)
    claudeTab(chatTab) {
      const id = chatTab && chatTab !== 'main' ? `claude-${chatTab}` : 'claude';
      return tabs.get(id) || newTab({ id, kind: 'claude', title: 'Claude', cwd: '', owner: 'claude' });
    },
    claudeStart(chatTab, id, command, cwd) {
      const t = api.claudeTab(chatTab);
      t.claude.set(id, Date.now()); t.inflight = t.claude.size;
      add(t, { t: 'cmd', text: String(command ?? ''), cwd: cwd || '', who: 'claude', id });
      meta(t);
    },
    claudeEnd(chatTab, id, text, isError) {
      const t = api.claudeTab(chatTab);
      const t0 = t.claude.get(id) || Date.now(); t.claude.delete(id); t.inflight = t.claude.size;
      if (text) out(t, String(text).endsWith('\n') ? text : text + '\n', !!isError);
      t.last = { state: isError ? 'failed' : 'done', code: isError ? 1 : 0, ms: Date.now() - t0 };
      add(t, { t: 'end', state: t.last.state, code: t.last.code, ms: t.last.ms });
      meta(t);
    },

    // ---------------------------------------------------------- the end of things
    /** The hub's last window is gone: its own tabs end after the grace period unless a window comes back. */
    hubGone() { clearTimeout(graceTimer); graceTimer = setTimeout(() => { for (const t of [...tabs.values()]) if (t.owner === 'hub') api.close({ tab: t.id }).catch(() => {}); }, graceMs); graceTimer.unref?.(); },
    hubBack() { clearTimeout(graceTimer); graceTimer = null; },
    /** What a hand-over carries to the next bridge: every tab with no command running, as the page sees it (its shell is not carried: the next command starts a fresh one in the same folder). */
    snapshot() { return [...tabs.values()].filter((t) => !t.run && !t.inflight).map((t) => ({ id: t.id, kind: t.kind, title: t.title, cwd: t.cwd, shell: t.shell, owner: t.owner, seq: t.seq, next: t.next, log: t.log, last: t.last })); },
    restore(list) { for (const o of list || []) if (o && /^[\w-]{1,40}$/.test(String(o.id)) && !tabs.has(o.id) && tabs.size < MAX_TABS) tabs.set(o.id, mk(o)); },
    /** The bridge stops: every shell dies now (synchronously). */
    stopAll() {
      clearTimeout(graceTimer);
      for (const t of tabs.values()) { t.stopping = true; const c = t.child; t.child = null; if (c) killTree(c.pid, true); }
      tabs.clear();
    },
  };
  return api;
}
