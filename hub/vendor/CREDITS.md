# hub/vendor: third-party code and credits

| File | What | Licence |
|---|---|---|
| `echarts.njqa.min.js` | Apache ECharts 6.1.0 + ZRender 6.1.0, custom build (bar, line, scatter; grid, tooltip, legend, markLine, aria; SVG renderer only), 590 KB (202 KB gzip). Source entry and build script: `echarts-src/`. | Apache-2.0, `LICENSE-echarts.txt` (with NOTICE and the bundled d3 licence) |
| `monaco/` | **Monaco Editor 0.52.2** (Microsoft), the `min/` build unmodified without the `nls.*` language packs, loaded on demand by the Workbench editor (`js/components/wb-files.js`) as classic scripts under the shipped CSP; no network, no web workers (it runs on the main thread under `file://`). | MIT, `monaco/LICENSE.txt` (and `monaco/ThirdPartyNotices.txt`) |
| `marked/` | **marked 18.2.0** (MarkedJS), the UMD build `lib/marked.umd.js` unmodified (only the trailing source-map comment removed), renders the Markdown of the Workbench chat replies (`js/core/md.js`). | MIT, `marked/LICENSE.txt` |
| `dompurify/` | **DOMPurify 3.4.17** (Cure53), `dist/purify.min.js` unmodified (source-map comment removed), sanitises that HTML before it reaches the page. Dual-licensed Apache-2.0 OR MPL-2.0; NJ-QA uses it under Apache-2.0. | `dompurify/LICENSE.txt` (Apache-2.0) and `dompurify/LICENSE-MPL.txt` |
| (design time only) | **nj-chart**, Nader's chart skill, a wrapper over **Flint** by Microsoft (flint-chart 1.0.1): every History chart was authored as a Flint spec, checked with `validate_chart` and compiled to ECharts; the hub ships no Flint code. | Flint: MIT, `LICENSE-flint.txt` |

Loaded on demand by `js/charts/charts.js` (first History visit), as a classic script under the shipped CSP (`script-src file:`); no network.
