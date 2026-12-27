// Evidence file names: <issue>-<service>-<YYYY-MM-DD>-<HH.MM>[-N].<ext>, Arabic or English words.
import fs from 'node:fs';
import path from 'node:path';

export const MAX_LEN = 150;
/** Bytes, not characters: Linux keeps at most 255 bytes per file name, an Arabic letter is 2 bytes, and the
 *  `<name>.evidence.json` record adds 14. The name stays within 186 bytes so the record stays within 200. */
export const MAX_BYTES = 200 - '.evidence.json'.length;
const bytes = (s) => Buffer.byteLength(s, 'utf8');
export const MEDIA_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'webm']);
const AR = 'A-Za-z\\u0621-\\u063a\\u0641-\\u064a\\u0660-\\u0669'; // letters and Arabic-Indic digits
const TOKEN = new RegExp(`^[${AR}0-9]+$`);
const LETTER = new RegExp(`[A-Za-z\\u0621-\\u063a\\u0641-\\u064a]`);
const VERSION_TAIL = /-(v\d+(?:\.\d+)+(?:-[0-9a-z]+)*)$/i; // the portal build «رقم الإصدار» (v0.2.0-230-stg) may sit before the date
const TAIL = /^(?<head>.+)-(?<d>\d{4}-\d{2}-\d{2})-(?<h>\d{2})\.(?<m>\d{2})(?:-(?<n>\d{1,3}))?$/u;
const CODE = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/;
const CODE_G = new RegExp(CODE.source, 'g');
const pad = (n) => String(n).padStart(2, '0');

const words = (text) =>
  String(text ?? '').normalize('NFC').replace(/[ً-ٰٟـ]/g, '').replace(new RegExp(`[^${AR}0-9]+`, 'g'), ' ').split(' ').filter(Boolean);

/** when: Date | 'YYYY-MM-DD HH:MM' | 'YYYY-MM-DD HH.MM' | ISO string | undefined (now, local time). */
function toDate(when) {
  if (when == null) return new Date();
  if (when instanceof Date) return when;
  const m = String(when).replace('T', ' ').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2})[:.](\d{2})/);
  if (!m) throw new Error(`evidenceName: cannot read the time ${when}`);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

export function evidenceName(issue, service, when, { ext = 'png', code, dir } = {}) {
  code = code || (String(issue ?? '').match(CODE) || [])[0];
  const iw = words(String(issue ?? '').replace(CODE_G, ' '));
  const sw = words(String(service ?? '').replace(CODE_G, ' '));
  if (!iw.length) throw new Error('evidenceName: the issue needs words naming the defect');
  if (!sw.length) throw new Error('evidenceName: the service needs a name');
  if (code && !new RegExp(`^${CODE.source}$`).test(code)) throw new Error(`evidenceName: code ${code} is not like DEMO-101`);
  ext = ext.replace(/^\./, '').toLowerCase();
  const t = toDate(when);
  const tail = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}-${pad(t.getHours())}.${pad(t.getMinutes())}`;
  for (let n = 1; ; n++) {
    const suffix = n > 1 ? `-${n}` : '';
    const budget = MAX_LEN - ext.length - 1 - tail.length - 1 - suffix.length;
    const a = [...iw], s = [...sw];
    const join = () => [...a, ...(code ? [code] : []), ...s].join('-');
    while (join().length > budget || bytes(`${join()}-${tail}${suffix}.${ext}`) > MAX_BYTES) {
      if (s.length > 1) s.pop();
      else if (a.length > 1) a.pop();
      else if (s[0].length > 1) s[0] = s[0].slice(0, Math.max(1, s[0].length - Math.max(1, join().length - budget)));
      else if (a[0].length > 1) a[0] = a[0].slice(0, -1);
      else break; // only the codes are left, and they never shrink
    }
    const name = `${join()}-${tail}${suffix}.${ext}`;
    if (!dir || !fs.existsSync(path.join(dir, name))) return name;
  }
}

/** null when the name follows the rule (or the file is not a picture/video), else the reason in one sentence. */
export function nameProblem(filename) {
  const base = path.win32.basename(String(filename));
  const dot = base.lastIndexOf('.');
  const stem = dot < 0 ? base : base.slice(0, dot);
  if (!MEDIA_EXT.has((dot < 0 ? '' : base.slice(dot + 1)).toLowerCase())) return null;
  const why = 'expected <issue>-<service>-<YYYY-MM-DD>-<HH.MM>.<ext>, e.g. submit-button-no-response-leave-request-2026-01-31-14.35.png';
  const m = TAIL.exec(stem);
  if (!m) return `evidence name «${base}» does not end with date and time (-YYYY-MM-DD-HH.MM); ${why}`;
  const { d, h, m: mi } = m.groups;
  const head = m.groups.head.replace(VERSION_TAIL, '');
  const dd = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(dd.getTime()) || dd.toISOString().slice(0, 10) !== d || +h > 23 || +mi > 59) return `evidence name «${base}» has an impossible date or time (${d} ${h}.${mi}, 24-hour clock)`;
  const toks = head.split('-');
  let arabic = 0;
  for (let i = 0; i < toks.length; i++) {
    if (arabic && /^[A-Z][A-Z0-9]{1,9}$/.test(toks[i]) && /^\d+$/.test(toks[i + 1] ?? '')) { i++; continue; } // a ticket code such as an earlier ticket
    if (arabic && /^(?:CP\d{2,3}|TC\d{2,3}\.\d{1,3})$/.test(toks[i])) continue; // a checkpoint or test-case code of an automation package (CP05, TC05.1)
    if (!TOKEN.test(toks[i])) return `evidence name «${base}» has a forbidden part «${toks[i]}»; ${why}`;
    arabic++;
  }
  if (arabic < 2 || !LETTER.test(toks[0])) return `evidence name «${base}» must carry an issue and then the service; ${why}`;
  if ([...base].length > MAX_LEN) return `evidence name «${base}» is ${[...base].length} characters, over ${MAX_LEN}`;
  if (bytes(base) > MAX_BYTES) return `evidence name «${base}» is ${bytes(base)} bytes, over ${MAX_BYTES} (Linux keeps 255 bytes per name; Arabic letters are 2 bytes each)`;
  return null;
}
