// Workbench «صلاحيات الجهاز / Machine access».
// Three levels, kept in settings.local.json (workbench.machineAccess), off = 'ask' by default:
//   ask      every tool request is a ✅ Allow / ❌ Deny card (the SDK permission mode still applies on top).
//   folders  a file edit inside an added folder is allowed without a card; a shell command ALWAYS asks (security F-08: a text filter cannot tell
//            a rooted path, a path built from parts, `.Delete()`, `curl -d @file` or `iex (iwr ...)` from a harmless command).
//   full     everything is allowed without a card, EXCEPT destructive commands and community MCP servers, which always ask.
// Destructive patterns ask at every level (also from a PreToolUse hook, so the owner's own allow rules cannot skip the card).
// The level maps onto canUseTool (mcp/lib/wb-chat.mjs); it never uses permissionMode "bypassPermissions", which would skip canUseTool and with it the destructive check.
import path from 'node:path';
import { NjqaError } from './messages.mjs';
import { wbSettings, setWb, locate } from './wb-files.mjs';

export const LEVELS = ['ask', 'folders', 'full'];
export const SHELL_TOOLS = /^(Bash|PowerShell)$/;
const EDIT_TOOLS = /^(Write|Edit|MultiEdit|NotebookEdit)$/;

export const machineLevel = () => { const l = wbSettings().machineAccess; return LEVELS.includes(l) ? l : 'ask'; };

/** 'full' needs confirm:true (the hub's warning sheet); the other two never do. */
export function setMachineLevel({ level, confirm } = {}) {
  if (!LEVELS.includes(level)) throw new NjqaError('wb_bad', { detail: `level is one of ${LEVELS.join(', ')}` });
  if (level === 'full' && confirm !== true) throw new NjqaError('wb_confirm');
  setWb((w) => { if (level === 'ask') delete w.machineAccess; else w.machineAccess = level; });
  return { ok: true, level: machineLevel() };
}

// ------------------------------------------------------------------ destructive patterns (ask whatever the level)
// A command is split into its words first, so `Remove-Item` inside a quoted message is still caught (cheap and on the safe side: a false ask is a click).
const DESTRUCTIVE = [
  ['delete outside the Recycle Bin', /(^|[\s;|&(])(rm|rmdir|rd|del|erase|unlink|shred|Remove-Item|ri)(\s|$)/i],
  ['delete outside the Recycle Bin', /\[\s*(System\.)?IO\.(File|Directory)\s*\]\s*::\s*Delete|\bshutil\.rmtree|\bfs\.rm(Sync)?\b|\bgit\s+clean\b/i],
  ['format a disk', /(^|[\s;|&(])(format(\.com)?\s+[a-z]:|Format-Volume|Clear-Disk|Initialize-Disk|diskpart|mkfs(\.\w+)?|cipher\s+\/w)/i],
  ['registry delete', /\breg(\.exe)?\s+delete\b|Remove-ItemProperty|Remove-Item\s+(-\w+\s+)*(HK(LM|CU|CR|U|CC)|Registry::)/i],
  ['git force push', /\bgit\b[^|;&\n]*\bpush\b[^|;&\n]*(--force\b|--force-with-lease|\s-[a-zA-Z]*f\b|\s\+\S)/i],
  ['shutdown or restart', /(^|[\s;|&(])(shutdown(\.exe)?|Stop-Computer|Restart-Computer|logoff|bcdedit)(\s|$)/i],
];

/** -> a short reason (English) when the request is destructive, else null. Looks at shell commands only; file tools have their own diff view. */
export function destructive(name, input) {
  if (!SHELL_TOOLS.test(String(name || ''))) return null;
  const cmd = String(input?.command ?? input?.cmd ?? '');
  for (const [why, re] of DESTRUCTIVE) if (re.test(cmd)) return why;
  return null;
}

// ------------------------------------------------------------------ the decision

/** -> 'allow' | 'ask'. folders = the added folder paths; cwd = where the command runs (the chat's work folder). */
export function decide(level, name, input, { folders = [], cwd = '' } = {}) {
  if (level === 'ask' || (level !== 'folders' && level !== 'full')) return 'ask';
  if (destructive(name, input)) return 'ask';
  if (/^mcp__/.test(name)) return 'ask';                      // community servers must ask; other MCP tools are not "machine" commands
  if (level === 'full') return 'allow';
  // folders
  const inFolder = (p) => { try { return !!locate(p); } catch { return false; } };
  if (SHELL_TOOLS.test(name)) return 'ask';   // F-08: a shell command always asks at "folders"; deciding safety by parsing a shell is what the 2.0.2 filter got wrong
  if (EDIT_TOOLS.test(name)) return input?.file_path && inFolder(input.file_path) ? 'allow' : 'ask';
  return 'ask';
}
