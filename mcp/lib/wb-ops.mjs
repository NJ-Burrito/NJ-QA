// The Workbench's bridge operations (W-P1..W-P4, W7). The hub reaches them through the bridge ("wb.*" ops); the MCP tools workbench_* call the same
// ops through the bridge too, because the chat sessions live in the bridge process. mcp/bridge.mjs spreads wbOps() into its table.
import { createChats } from './wb-chat.mjs';
import { foldersGet, folderAdd, folderRemove, fsListWb, fsReadWb, fsWriteWb, fsCreateWb, fsRenameWb, fsDeleteWb, fsRevealWb, fsFilesWb, fsSearchWb } from './wb-files.mjs';
import { extensionsList, skillAdd, skillRemove, pluginAdd, pluginRemove, mcpAdd, mcpRemove, connectionsList, connectionAdd, connectionRemove, aboutList, communityList } from './wb-ext.mjs';
import { roots } from './paths.mjs';
import { createTerms } from './wb-term.mjs';
import { machineLevel, setMachineLevel } from './wb-machine.mjs';
import { HANDOVER, readJson, writeJson, dropJson, takeHandover } from './wb-cache.mjs';

export function wbOps({ engine, emit, termGraceMs }) {
  const terms = createTerms({ emit, graceMs: termGraceMs });
  const chats = createChats({ engine, emit, communityNames: communityList, terms });
  const MCP_FILE = 'wb-cache-mcp.json', saved = readJson(MCP_FILE);
  // { list, error, at: when the SDK answered, tried: last attempt }. The last good list survives a restart: served at once, refreshed in the background.
  let cache = saved && Array.isArray(saved.list) ? { list: saved.list, error: '', at: saved.at || 0, tried: 0 } : null, inflight = null;
  /** One Claude process at a time. A failed ask keeps the last good list and says why. */
  function load() {
    if (inflight) return inflight;
    inflight = (async () => {
      try { const list = await engine.mcpStatus({ cwd: foldersGet()[0]?.path || roots().data }); cache = { list, error: '', at: Date.now(), tried: Date.now() }; writeJson(MCP_FILE, { list, at: cache.at }); }
      catch (e) { cache = { list: cache?.list || null, error: String(e.message || e).slice(0, 300), at: cache?.list ? cache.at : Date.now(), tried: Date.now() }; }
      finally { inflight = null; }
      return cache;
    })();
    return inflight;
  }
  /** The live MCP status from the SDK (no model call); fresh for 20 s. Older: the last answer now and a new one in the background (the page hears 'changed'); refresh:true asks and waits. { list|null, error, at } */
  async function status(refresh) {
    if (!refresh && cache && Date.now() - cache.tried < 20000) return cache;
    if (!refresh && cache?.list) { const was = JSON.stringify([cache.list, cache.error]); load().then((r) => { if (JSON.stringify([r.list, r.error]) !== was) { changed('ext'); changed('conn'); } }); return cache; }
    return load();
  }
  const changed = (what) => emit('wb', { op: 'changed', what });
  const withStatus = async (a, fn) => { const s = await status(a?.refresh === true); return { ...fn(s.list), status_error: s.error, status_at: s.at ? new Date(s.at).toISOString() : null }; };
  const mut = (what, fn) => async (a) => { const r = await fn(a); cache = null; changed(what); return r; };   // a changed list must not be answered from the old one

  const ops = {
    'wb.chat.send': (a) => chats.send(a),
    'wb.chat.approve': (a) => chats.approve(a),
    'wb.chat.stop': (a) => chats.stop(a),
    'wb.chat.new': (a) => chats.newChat(a),
    'wb.chat.state': (a) => chats.state(a),
    'wb.chat.mode': (a) => chats.setMode(a),
    'wb.chat.sessions': (a) => chats.sessions(a),
    'wb.chat.resume': (a) => chats.resume(a),
    'wb.chat.caps': (a) => chats.caps(a),
    'wb.chat.session.rename': (a) => chats.renameSession(a),
    'wb.chat.session.delete': (a) => chats.deleteSession(a),
    'wb.fs.search': (a) => chats.fileSearch(a),
    'wb.folders.get': () => ({ folders: foldersGet() }),
    'wb.folders.add': mut('folders', (a) => folderAdd(a)),
    'wb.folders.remove': mut('folders', (a) => folderRemove(a)),
    'wb.fs.list': (a) => fsListWb(a),
    'wb.fs.read': (a) => fsReadWb(a),
    'wb.fs.write': (a) => { const r = fsWriteWb(a); emit('wb', { op: 'saved', folder: a.folder, rel: a.rel }); return r; },
    'wb.fs.create': (a) => { const r = fsCreateWb(a); emit('wb', { op: 'saved', folder: a.folder, rel: a.rel }); return r; },
    'wb.fs.rename': (a) => { const r = fsRenameWb(a); emit('wb', { op: 'saved', folder: a.folder, rel: a.rel }); return r; },
    'wb.fs.delete': (a) => fsDeleteWb(a).then((r) => { emit('wb', { op: 'saved', folder: a.folder, rel: a.rel }); return r; }),
    'wb.fs.reveal': (a) => fsRevealWb(a),
    'wb.fs.files': (a) => fsFilesWb(a || {}),
    'wb.fs.grep': (a) => fsSearchWb(a || {}),   // Search panel (find in files); wb.fs.search is the chat's @ file picker
    'wb.fs.diff': (a) => chats.diff(a),
    'wb.fs.keep': (a) => chats.keep(a),
    'wb.ext.list': (a) => withStatus(a, (list) => extensionsList(list)),
    'wb.ext.skill.add': mut('ext', (a) => skillAdd(a)),
    'wb.ext.skill.remove': mut('ext', (a) => skillRemove(a)),
    'wb.ext.plugin.add': mut('ext', (a) => pluginAdd(a)),
    'wb.ext.plugin.remove': mut('ext', (a) => pluginRemove(a)),
    'wb.ext.mcp.add': mut('ext', (a) => mcpAdd(a)),
    'wb.ext.mcp.remove': mut('ext', (a) => mcpRemove(a)),
    'wb.conn.list': (a) => withStatus(a, (list) => ({ connections: connectionsList(list) })),
    'wb.conn.add': mut('conn', (a) => connectionAdd(a)),
    'wb.conn.remove': mut('conn', (a) => connectionRemove(a)),
    'wb.about': () => aboutList(),
    'wb.term.open': (a) => terms.open(a),
    'wb.term.send': (a) => terms.send(a),
    'wb.term.stop': (a) => terms.stop(a),
    'wb.term.clear': (a) => terms.clear(a),
    'wb.term.close': (a) => terms.close(a),
    'wb.term.list': () => terms.list(),
    'wb.term.state': (a) => terms.state(a),
    'wb.machine.get': () => ({ level: machineLevel() }),
    'wb.machine.set': (a) => { const r = setMachineLevel(a); emit('wb', { op: 'machine', level: r.level }); return r; },
  };
  const stopChats = () => { for (const t of chats.tabs.values()) { try { chats.stop({ tab: t.id }); } catch { /* going */ } } };
  // What is running now: a chat turn (a request waiting for approval is part of one) or a terminal command, ours or Claude's. Idle tabs never count: a hand-over carries them.
  const running = () => ({ chats: [...chats.tabs.values()].filter((t) => t.state === 'running').length, approvals: [...chats.tabs.values()].reduce((n, t) => n + t.pending.size, 0), terminals: [...terms.tabs.values()].filter((t) => t.run || t.inflight > 0).length });
  const busy = () => { const r = running(); return r.chats + r.approvals + r.terminals; };
  const save = () => (writeJson(HANDOVER, { at: Date.now(), chats: chats.snapshot(), terms: terms.snapshot() }));
  const h = takeHandover(); if (h) { chats.restore(h.chats); terms.restore(h.terms); }   // the tabs the previous bridge left; the file is gone once read
  return { ops, busy, running, save, drop: () => dropJson(HANDOVER), stopAll: () => { stopChats(); terms.stopAll(); }, hubGone: () => terms.hubGone(), hubBack: () => terms.hubBack(), terms };
}
