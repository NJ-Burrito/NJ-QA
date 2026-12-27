/* Folder-icon preview (Settings › Paths › Folder icons, 2026-12-01): the icons «تطبيق الأيقونات» (bridge icons.apply, MCP folder_icons_apply) will put on the
   tool folders and the data folder, each with the folder it goes on, shown BEFORE the owner presses apply. Pictures are the brand SVGs
   (brand/folder-icons/*.svg, <img> works on file://). The list mirrors brand/folder-icons/manifest.json: hub/test/glyphs.mjs fails when a
   key is added or removed there and not here. N.ui.folderPreview() -> element. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  /* [manifest key, the folder name shown, Arabic, English]; labels are the manifest's own `ar` / `en`, shortened */
  var FOLDERS = [
    ['nj-qa', 'NJ-QA', 'مجلد الأداة', 'The tool folder'],
    ['hub', 'hub', 'المركز: الواجهة', 'Hub: the GUI'],
    ['mcp', 'mcp', 'خادم MCP', 'MCP server'],
    ['agents', 'agents', 'ملفات أدوار الوكلاء', 'Agent role files'],
    ['skills', 'skills', 'المهارات', 'Skills'],
    ['engine', 'engine', 'محرك الاختبارات الآلية', 'Automation Tests engine'],
    ['reference', 'reference', 'المراجع', 'Reference'],
    ['userdata', 'NJ-QA-data', 'بياناتي (مجلد البيانات)', 'Your data folder'],
    ['defaults', 'defaults', 'الإعدادات الافتراضية', 'Shipped defaults'],
    ['brand', 'brand', 'الهوية', 'Brand'],
    ['docs', 'docs', 'الوثائق', 'Docs'],
    ['tools', 'tools', 'الأدوات', 'Tools'],
    ['tests', 'tests', 'الاختبارات', 'Tests'],
    ['launcher', 'launcher', 'المشغّل', 'Launcher'],
    ['dist', 'dist', 'الحزم الجاهزة', 'Packed builds'],
    ['.dev', '.dev', 'مساحة المطوّر', 'Developer scratch']
  ];
  var ar = {}, en = {};
  FOLDERS.forEach(function (f) { ar['fi.' + f[0]] = f[2]; en['fi.' + f[0]] = f[3]; });
  ar['fi.title'] = 'معاينة: هذه الأيقونات ستوضع'; en['fi.title'] = 'Preview: these icons will be applied';
  ar['fi.note'] = 'معاينة فقط. لا يتغير شيء حتى تضغط «تطبيق الأيقونات»، وتأخذ أيقونتها المجلدات الموجودة عندك فقط.';
  en['fi.note'] = 'Preview only. Nothing changes until you press “Apply icons”; only the folders you have get their icon.';
  ar['fi.count'] = '{n} أيقونة'; en['fi.count'] = '{n} icons';
  N.i18n.add({ ar: ar, en: en });
  FOLDERS.forEach(function (f) { f.push(f[0] === 'userdata' ? 'folder-userdata' : 'folder-' + (f[0] === '.dev' ? 'dev' : f[0])); });

  function tile(f) {
    return h('li', { class: 'fprev__tile', data: { folder: f[0] } },
      h('span', { class: 'fprev__pic' }, h('img', { src: '../brand/folder-icons/' + f[4] + '.svg', alt: '', width: 48, height: 48, loading: 'lazy', decoding: 'async' })),
      h('bdi', { dir: 'ltr', class: 'code fprev__name' }, f[1]),
      h('span', { class: 'muted fprev__lbl', data: { i18n: 'fi.' + f[0] }, text: N.t('fi.' + f[0]) }));
  }

  N.ui = N.ui || {};
  N.ui.folderPreview = function () {
    return h('figure', { class: 'fprev', id: 'folder-preview', attrs: { 'aria-labelledby': 'fprev-h' } },
      h('figcaption', { class: 'fprev__head' }, h('strong', { id: 'fprev-h', data: { i18n: 'fi.title' }, text: N.t('fi.title') }),
        h('span', { class: 'muted num', data: { i18n: 'fi.count', i18nP: JSON.stringify({ n: FOLDERS.length }) }, text: N.t('fi.count', { n: FOLDERS.length }) })),
      h('ul', { class: 'fprev__grid', role: 'list' }, FOLDERS.map(tile)),
      h('p', { class: 'muted fprev__note', data: { i18n: 'fi.note' }, text: N.t('fi.note') }));
  };
  N.ui.folderPreview.keys = FOLDERS.map(function (f) { return f[0]; });
})(window.NJQA);
