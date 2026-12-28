// Builds the website: site/ plus the hub files its live demo needs. node tools/site.mjs [out=_site]
// hub/demo.html is generated from hub/index.html, so the page always runs the real hub code (its built-in demo, invented data, no request leaves the page).
import fs from 'node:fs';
import path from 'node:path';
const R = path.resolve(import.meta.dirname, '..'), OUT = path.resolve(process.argv[2] || path.join(R, '_site'));
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(R, 'site'), OUT, { recursive: true });
for (const d of ['brand/nj-font', 'brand/sounds/crew']) if (fs.existsSync(path.join(R, d))) fs.cpSync(path.join(R, d), path.join(OUT, d), { recursive: true });
for (const f of ['hub/film/one-night.html', 'brand/characters/characters.classic.js']) { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.copyFileSync(path.join(R, f), path.join(OUT, f)); }   // the film One night and the faces it draws
for (const f of ['brand/logo/mark.svg', 'brand/logo/mark-animated-dark.svg', 'brand/logo/lockup-rich-ltr-dark.svg']) { fs.mkdirSync(path.join(OUT, 'brand/logo'), { recursive: true }); fs.copyFileSync(path.join(R, f), path.join(OUT, f)); }
const src = fs.readFileSync(path.join(R, 'hub/index.html'), 'utf8'), seen = new Set();
const NOT = /app\.js|vendor|workbench|wb-|intro\.|folder-picker\.js|settings|profile|inbox|dailymail|knowledge|lessons|claude-account|export|update/;
const put = (rel) => { const f = path.posix.normalize('hub/' + rel); if (seen.has(f)) return f; seen.add(f); const to = path.join(OUT, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(R, f), to);
  if (f.endsWith('.css')) for (const m of fs.readFileSync(path.join(R, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(["']?([^"')]+)["']?\)|@import\s+["']([^"']+)["']/g)) { const u = (m[1] || m[2]).split(/[?#]/)[0]; if (u && !/^(data:|https?:)/.test(u) && fs.existsSync(path.join(R, path.posix.dirname(f), u))) put(path.posix.relative('hub', path.posix.join(path.posix.dirname(f), u))); }
  return f; };
const css = [...src.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]).filter((x) => !NOT.test(x)).map(put);
const js = [...src.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]).filter((x) => !NOT.test(x)).map(put);
for (const f of ['js/demo/live-data.js', 'js/demo/live-pages.js', 'js/demo/live.js', 'i18n/demo-live.js']) if (!js.includes('hub/' + f)) js.push(put(f));
if (!css.includes('hub/css/demo-live.css')) css.push(put('css/demo-live.css'));
fs.writeFileSync(path.join(OUT, 'hub/demo.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>NJ-QA live demo</title>
<script>(function(){var q=new URLSearchParams(location.search);try{localStorage.setItem('njqa:prefs',JSON.stringify({lang:q.get('lang')==='ar'?'ar':'en',theme:q.get('theme')==='light'?'light':'dark'}))}catch(e){}})()</script>
${css.map((f) => `<link rel="stylesheet" href="${path.posix.relative('hub', f)}">`).join('\n')}
</head><body>
${js.map((f) => `<script src="${path.posix.relative('hub', f)}"></script>`).join('\n')}
<script src="../demo.js"></script></body></html>
`);
console.log(`site: ${css.length} styles, ${js.length} scripts, ${seen.size} hub files -> ${OUT}`);
