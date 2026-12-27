// Builds ../echarts.njqa.min.js from entry.js. esbuild comes from the engine (engine/node_modules/esbuild).
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const mods = process.argv[2];
if (!mods) { console.error('usage: node build.mjs <node_modules with echarts>'); process.exit(2); }
const require = createRequire(path.join(here, '../../../engine/package.json'));
const esbuild = require('esbuild');
await esbuild.build({
  entryPoints: [path.join(here, 'entry.js')], bundle: true, minify: true, format: 'iife', target: 'chrome110',
  nodePaths: [mods], outfile: path.join(here, '..', 'echarts.njqa.min.js'), legalComments: 'none',
  banner: { js: '/*! Apache ECharts 6.1.0 + ZRender 6.1.0 (Apache-2.0), custom NJ-QA build: see LICENSE-echarts.txt */' }
});
console.log('ok');
