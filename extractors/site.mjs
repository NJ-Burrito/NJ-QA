// site: a URL. Headless Playwright from engine/node_modules when it is installed: title, links, forms and their fields on the first page.
// No sign-in here (credentialed crawls are the harvester's job); a page behind a login yields the login form, which is what is true.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { emptyFacts, writeFacts } from './_lib.mjs';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine');

function playwright() {
  const req = createRequire(path.join(ENGINE, 'package.json'));
  for (const m of ['playwright', 'playwright-core', '@playwright/test']) { try { return req(m); } catch { /* next */ } }
  throw new Error('Playwright is not installed (engine/node_modules): run setup, then extract again');
}

export async function extract(uri, outDir) {
  if (!/^https?:\/\//i.test(uri)) throw new Error('site source must be an http(s) URL');
  const { chromium } = playwright();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const resp = await page.goto(uri, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    const d = await page.evaluate(() => {
      const label = (el) => (el.labels && el.labels[0]?.innerText) || el.getAttribute('aria-label') || el.placeholder || '';
      return {
        title: document.title, url: location.href, lang: document.documentElement.lang || '',
        headings: [...document.querySelectorAll('h1,h2,h3')].slice(0, 40).map((h) => h.innerText.trim()).filter(Boolean),
        links: [...document.querySelectorAll('a[href]')].slice(0, 150).map((a) => ({ text: a.innerText.trim().slice(0, 80), href: a.href })),
        forms: [...document.querySelectorAll('form')].slice(0, 20).map((fm, i) => ({
          id: fm.id || `form-${i + 1}`, action: fm.action || '',
          fields: [...fm.querySelectorAll('input,select,textarea')].filter((x) => x.type !== 'hidden').map((x) => ({ name: x.name || x.id || '', type: x.tagName === 'INPUT' ? x.type : x.tagName.toLowerCase(), label: label(x).trim().slice(0, 80), required: !!x.required })),
        })),
      };
    });
    const f = emptyFacts('site');
    f.screens.push({ id: d.url, name: d.title || d.url, type: 'page', status: resp ? resp.status() : null });
    for (const fm of d.forms) for (const x of fm.fields) f.fields.push({ ...x, form: fm.id });
    for (const h of d.headings) f.entities.push({ id: 'heading', kind: 'heading', name: h });
    f.files = [...new Set(d.links.map((l) => l.href))].slice(0, 100);
    if (resp && resp.status() >= 400) f.risks.push(`first page answered HTTP ${resp.status()}`);
    if (!d.title) f.risks.push('the page has no title');
    f.meta = { url: d.url, lang: d.lang, links: d.links.length, forms: d.forms.length };
    fs.mkdirSync(path.join(outDir, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(outDir, 'raw', 'page.json'), JSON.stringify(d, null, 1), 'utf8');
    f.summary = `${d.title || d.url}: ${d.links.length} links, ${d.forms.length} forms, ${f.fields.length} fields`;
    return writeFacts(outDir, f);
  } finally { await browser.close().catch(() => {}); }
}
