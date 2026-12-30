// The live window (engine copy, 2026-12-13; was copied run to run as kit/live.ts): one sign-in, then it runs <CMD>/<n>.ts
// (export default async (ctx) => …) as they appear, so one OTP serves every step. Ends when <CMD>/close exists.
// Env: OUT, CMD=<S>/kit/<agent>/<one folder per window, e.g. cmd-co, cmd-bo> (a crew agent is refused any other folder, and a folder another live window runs), WHO=company|backoffice, anything else = the individual account,
//      NJ_QA_ROLE AGENT_NAME NJQA_RUN NJQA_KEY (or NJQA_SERVICE_DIR) NJQA_SERVICE (else service.json name_ar) and the suite's own environment names.
// Run: npx tsx <NJ-QA>/engine/tools/live.ts   (never a copy: a copied runner has no guard)
import * as fs from 'fs'; import * as os from 'os'; import * as path from 'path'; import { pathToFileURL } from 'url';
import { claimCmdFolder, cmdFolderProblem, commandProblem } from '../lib/cmd-guard';
import { serviceDirFromEnv } from '../lib/otp-stage';

const OUT = process.env.OUT, CMD = process.env.CMD;
if (!OUT || !CMD) { console.error('REFUSED: set OUT and CMD'); process.exit(2); }
const bad = cmdFolderProblem(CMD); // before any folder is made and before sign-in
if (bad) { console.error('REFUSED: ' + bad); process.exit(2); }
const S = serviceDirFromEnv();
const readName = () => { try { return JSON.parse(fs.readFileSync(path.join(S || '.', 'service.json'), 'utf8')).name_ar || ''; } catch { return ''; } };
const SERVICE = process.env.NJQA_SERVICE || readName();
if (!SERVICE) { console.error('REFUSED: set NJQA_SERVICE (the Arabic service name; evidence names carry it)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(CMD, { recursive: true });
const held = claimCmdFolder(CMD); // one window per command folder
if (held) { console.error('REFUSED: ' + held); process.exit(2); }
const lib = (r: string) => import(pathToFileURL(path.join(__dirname, '..', 'lib', r)).href);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PDF = path.join(os.tmpdir(), 'njqa-sample.pdf');
if (!fs.existsSync(PDF)) fs.writeFileSync(PDF, '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const log = (...a: unknown[]) => console.log(new Date().toTimeString().slice(0, 8), ...a);
(async () => {
  const { freshWindow } = await lib('browser.ts'); const signin = await lib('signin.ts'); const { DEFAULT_ACCOUNTS, HOSTS } = await lib('env.ts');
  const { evidenceName } = await lib('evidence-name.ts'); const { ringShotOf } = await lib('shot.ts'); const { recordFiled } = await lib('filed.ts');
  const { context, page: p } = await freshWindow(null, { locale: 'ar' }); p.setDefaultTimeout(20000);
  const ring = async (issue: string, at: any, pg = p) => { const n = evidenceName(issue, SERVICE, new Date(), { dir: OUT }); await ringShotOf(pg, at, path.join(OUT, n)); log('RING', n); return n; };
  const ctx = { p, context, HOSTS, SERVICE, PDF, OUT, log, sleep, ring, recordFiled, lib, shared: {} as any };
  try {
    if (process.env.WHO === 'backoffice') await signin.backOfficeSignIn(p, DEFAULT_ACCOUNTS.backoffice);
    else if (process.env.WHO === 'company') await signin.portalSignIn(p, DEFAULT_ACCOUNTS.establishment);
    else { const key = Object.keys(DEFAULT_ACCOUNTS).find((k) => k.endsWith('Individual'))!; await signin[key.replace('Individual', 'SignIn')](p, DEFAULT_ACCOUNTS[key], 20 * 3600_000); } // a person types the OTP: no practical ceiling
    log('SIGNED-IN', p.url());
  } catch (e) { log('FAIL-SIGNIN', String(e).slice(0, 500)); await ring('تعذر-الدخول', p.locator('body')).catch(() => p.screenshot({ path: path.join(OUT, 'fail.png') })); await context.close().catch(() => 0); process.exit(1); }
  const done = new Set<string>();
  while (!fs.existsSync(path.join(CMD, 'close'))) {
    for (const f of fs.readdirSync(CMD).filter((x) => x.endsWith('.ts') && !done.has(x)).sort()) {
      done.add(f);
      const no = commandProblem(CMD, f); // 2026-12-30: a pass that report-check would refuse stops here, before it costs a request
      if (no) { log('CMD-REFUSED', f, no); continue; }
      log('CMD', f);
      try { await (await import(pathToFileURL(path.join(CMD, f)).href)).default(ctx); log('CMD-DONE', f); } catch (e) { log('CMD-FAIL', f, String(e).slice(0, 600)); }
    }
    await sleep(1000);
  }
  await context.close().catch(() => undefined); log('CLOSED'); process.exitCode = 0; // never process.exit() after work: it can hang on Windows
})();
