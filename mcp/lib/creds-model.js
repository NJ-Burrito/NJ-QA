/* Credentials model v2, shared by the hub (classic script: NJQA.credsModel) and Node (mcp/lib/creds.mjs evaluates this file).
   skills/nj-qa/scripts/creds.py and docs/contract/engine-creds/njqa-creds.ts implement the same rules; mcp/test/creds-accounts.test.mjs
   checks that they agree.

   File shape v2 (defaults.json and local.json):
     {"v":2, "groups": {"<group>": {"accounts": [{"id","title","fields":{"<key>":"..."},"enabled"}], "removed": ["<default id>"]}},
      "values": {"<group>.<key>": "..."}}            <- v1 mirror of the primary account, for readers older than v2
   v1 ({"v":1,"values":{"<group>.<key>":"..."}}) reads as one account "d1" per group.
   Layering: a local group replaces the default list's order; a local account whose id is a default id overlays that default per
   field (an empty local value means "use the default"); defaults the local list neither names nor removes are appended.
   Order is the user's order; the first account is the primary, the rest are backups. A title left empty shows a placeholder:
   «حساب 1» / "Account 1" for the first, «حساب احتياطي n» / "Backup n" for the others.

   Free sets: a project may also hold SETS of any type, each with entries, and each entry with rows the user names himself.
   They live in ONE top-level key of local.json, never inside `groups` (older readers ignore an unknown top-level key; the wired groups keep
   their ids, keys and storage because code reads them by name):
     "sets": {"<project id>": {"free": [Set], "notes": {"<wired group>": {"set": "", "entries": {"<account id>": ""}}}, "hidden": ["<wired group>"]}}
     Set   = {id, type, title, notes, access: "owner"|"crew", removed?: iso, updated, entries: [Entry]}
     Entry = {id, title, notes, enabled, removed?: iso, updated, rows: [Row]}
     Row   = {key, label, kind, value, file?: {name, mime, size, rel, enc}, removed?: iso, updated}
   A free set reads as a wired group whose accounts are its entries and whose fields are its rows (entryFields), so get(set, key), the
   NJQA_ACCOUNT_<SET> selector, primary and active work as they do for a wired group. Removal is a soft delete (`removed`). */
(function (root, make) {
  var m = make();
  if (typeof module === 'object' && module && module.exports) module.exports = m;
  else (root.NJQA = root.NJQA || {}).credsModel = m;
})(this, function () {
  'use strict';
  var MASK = '••••';

  function str(v) { return typeof v === 'string' ? v : v == null ? '' : String(v); }
  function placeholder(i, lang) {
    if (lang === 'ar') return i === 0 ? 'حساب 1' : 'حساب احتياطي ' + i;
    return i === 0 ? 'Account 1' : 'Backup ' + i;
  }
  function clean(a, keys, fallbackId) {
    var f = {}, src = (a && a.fields) || {};
    keys.forEach(function (k) { f[k] = str(src[k]); });
    return { id: str(a && a.id) || fallbackId, title: str(a && a.title).trim(), fields: f, enabled: !(a && a.enabled === false) };
  }

  /* A file (either version) -> {group: {accounts, removed}}. keysOf: {group: [key, ...]} in schema order.
     all=true (defaults): every group appears, v1 groups get an account even when empty; all=false (local): only groups the file holds. */
  function normalize(file, keysOf, all) {
    var o = file && typeof file === 'object' ? file : {}, out = {};
    var groups = o.groups && typeof o.groups === 'object' ? o.groups : null, vals = (o.values && typeof o.values === 'object') ? o.values : {};
    Object.keys(keysOf).forEach(function (g) {
      var keys = keysOf[g];
      if (groups) {
        var gg = groups[g];
        if (!gg || typeof gg !== 'object') { if (all) out[g] = { accounts: [], removed: [] }; return; }
        var seen = {}, accs = [];
        (Array.isArray(gg.accounts) ? gg.accounts : []).forEach(function (a, i) { var c = clean(a, keys, 'a' + (i + 1)); if (!seen[c.id]) { seen[c.id] = 1; accs.push(c); } });
        out[g] = { accounts: accs, removed: (Array.isArray(gg.removed) ? gg.removed : []).map(str).filter(Boolean) };
      } else {
        var f = {}, any = false;
        keys.forEach(function (k) { f[k] = str(vals[g + '.' + k]); if (f[k]) any = true; });
        if (any || all) out[g] = { accounts: [{ id: 'd1', title: '', fields: f, enabled: true }], removed: [] };
      }
    });
    return out;
  }

  function own(a, keys) { var f = {}; keys.forEach(function (k) { f[k] = a.fields[k] || ''; }); return { id: a.id, title: a.title, fields: f, enabled: a.enabled, source: 'own', base: null }; }
  function fromDefault(d, a, keys) {
    var f = {}; keys.forEach(function (k) { f[k] = (a && a.fields[k]) || d.fields[k] || ''; });
    return { id: d.id, title: (a && a.title) || d.title || '', fields: f, enabled: a ? a.enabled : d.enabled, source: 'default', base: d };
  }
  /* The effective ordered list of one group. Each account: {id, title, fields, enabled, source: 'default'|'own', base: default|null}. */
  function merge(def, loc, keys) {
    var dl = def ? def.accounts : [], byId = {};
    dl.forEach(function (d) { byId[d.id] = d; });
    if (!loc) return dl.map(function (d) { return fromDefault(d, null, keys); });
    var out = [], used = {}, removed = {};
    loc.removed.forEach(function (id) { removed[id] = 1; });
    loc.accounts.forEach(function (a) { used[a.id] = 1; out.push(byId[a.id] ? fromDefault(byId[a.id], a, keys) : own(a, keys)); });
    dl.forEach(function (d) { if (!used[d.id] && !removed[d.id]) out.push(fromDefault(d, null, keys)); });
    return out;
  }
  function mergeAll(def, loc, keysOf) {
    var out = {};
    Object.keys(keysOf).forEach(function (g) { out[g] = merge(def[g], loc[g], keysOf[g]); });
    return out;
  }

  /* What the local file must hold so that merge(def, result) gives `list` back; null when the list is exactly the defaults. */
  function toLocal(list, def, keys) {
    var dl = def ? def.accounts : [], byId = {}, ids = {};
    dl.forEach(function (d) { byId[d.id] = d; });
    var accounts = list.map(function (a) {
      var d = byId[a.id], f = {}, t = str(a.title).trim();
      ids[a.id] = 1;
      keys.forEach(function (k) { var v = str(a.fields[k]).trim(); if (v && (!d || v !== d.fields[k])) f[k] = v; });
      return { id: a.id, title: d && t === d.title ? '' : t, fields: f, enabled: a.enabled !== false };
    });
    var removed = dl.filter(function (d) { return !ids[d.id]; }).map(function (d) { return d.id; });
    var same = !removed.length && accounts.length === dl.length && accounts.every(function (a, i) {
      return a.id === dl[i].id && !a.title && !Object.keys(a.fields).length && a.enabled === dl[i].enabled;
    });
    return same ? null : { accounts: accounts, removed: removed };
  }

  /* The primary is the first enabled account (null when none is enabled). */
  function primary(list) { for (var i = 0; i < (list || []).length; i++) if (list[i].enabled) return list[i]; return null; }
  function titleOf(list, a, lang) { var i = list.indexOf(a); return a.title || placeholder(i, lang); }
  /* NJQA_ACCOUNT_<GROUP>: a position (1 = first), an id, or a title (the placeholder counts, either language). Unknown -> null. */
  function pick(list, sel) {
    sel = str(sel).trim(); if (!sel) return null;
    if (/^\d+$/.test(sel)) return list[+sel - 1] || null;
    var low = sel.toLowerCase();
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.id === sel || (a.title || '').toLowerCase() === low || placeholder(i, 'en').toLowerCase() === low || placeholder(i, 'ar') === sel) return a;
    }
    return null;
  }
  /* The account scripts use: the one NJQA_ACCOUNT_<GROUP> names, else the primary. */
  function active(list, sel) { return pick(list, sel) || primary(list); }

  /* v1 mirror: the primary's values that differ from the defaults' primary (what a v1 reader overlays). */
  function mirror(all, defAll, keysOf) {
    var v = {};
    Object.keys(keysOf).forEach(function (g) {
      var p = primary(all[g]), dp = primary(defAll[g]);
      keysOf[g].forEach(function (k) { var x = p ? p.fields[k] : ''; if (x && x !== (dp ? dp.fields[k] : '')) v[g + '.' + k] = x; });
    });
    return v;
  }
  /* The defaults' own mirror: every primary value. */
  function flat(all, keysOf) {
    var v = {};
    Object.keys(keysOf).forEach(function (g) { var p = primary(all[g]); keysOf[g].forEach(function (k) { v[g + '.' + k] = p ? p.fields[k] : ''; }); });
    return v;
  }

  /* What MCP and the CLI show: groups in schema order, accounts in the user's order, secret values as ••••. */
  function listing(all, groups, secretOf, only) {
    return groups.filter(function (g) { return !only || g.id === only; }).map(function (g) {
      var list = all[g.id] || [], p = primary(list);
      return { group: g.id, label_en: g.label_en, label_ar: g.label_ar, accounts: list.map(function (a, i) {
        var f = {};
        Object.keys(a.fields).forEach(function (k) { var v = a.fields[k]; f[k] = !v ? '' : secretOf[g.id + '.' + k] ? MASK : v; });
        return { n: i + 1, id: a.id, title: a.title || placeholder(i, 'en'), title_ar: a.title || placeholder(i, 'ar'), placeholder: !a.title,
          role: a === p ? 'primary' : 'backup', enabled: a.enabled, source: a.source, fields: f };
      }) };
    });
  }

  function secrets(all, secretOf) {
    var out = [];
    Object.keys(all).forEach(function (g) { all[g].forEach(function (a) { Object.keys(a.fields).forEach(function (k) { if (secretOf[g + '.' + k] && a.fields[k]) out.push(a.fields[k]); }); }); });
    return out;
  }

  /* Projects. The top-level `groups` of local.json (and the shipped defaults) are the main project, one project. Every other
     project lives in local.json `projects: [{id, name, groups}]` with the same group shape and no shipped defaults.
     NJQA_PROJECT=<id|name> makes scripts and the engine read another project; unset means the project of the run the process
     works in (creds.mjs projectOf, creds.py select_project, engine njqa-creds), else one project. */
  var MAIN = 'demo';
  function projectRows(local) { return local && Array.isArray(local.projects) ? local.projects.filter(function (p) { return p && typeof p.id === 'string' && p.id && p.id !== MAIN; }) : []; }
  function projects(local) {
    var out = [{ id: MAIN, name: 'DEMO', main: true }], seen = {};
    projectRows(local).forEach(function (p) { if (!seen[p.id]) { seen[p.id] = 1; out.push({ id: p.id, name: str(p.name).trim() || p.id, main: false }); } });
    return out;
  }
  /* A project by id or name (any case); empty -> DEMO; unknown -> null (scripts then get no accounts, never one project's by mistake). */
  function pickProject(list, sel) {
    sel = str(sel).trim(); if (!sel) return list[0];
    var low = sel.toLowerCase();
    for (var i = 0; i < list.length; i++) if (list[i].id.toLowerCase() === low || list[i].name.toLowerCase() === low) return list[i];
    return null;
  }
  /* The two raw files one project reads: one project reads the defaults and the top of local.json; another project only its own groups. */
  function projectFiles(defaults, local, pid) {
    if (!pid || pid === MAIN) return { defaults: defaults || {}, local: local || {} };
    var p = projectRows(local).filter(function (x) { return x.id === pid; })[0];
    return { defaults: { v: 2, groups: {} }, local: { v: 2, groups: (p && p.groups && typeof p.groups === 'object') ? p.groups : {} } };
  }
  /* local.json with one project's groups replaced by `groups` (one project: the top level; its v1 mirror is the caller's job). */
  function withProjectGroups(local, pid, groups) {
    var out = JSON.parse(JSON.stringify(local || {}));
    if (!pid || pid === MAIN) { out.groups = groups; return out; }
    out.projects = projectRows(out).map(function (p) { if (p.id !== pid) return p; var r = {}; Object.keys(p).forEach(function (k) { r[k] = p[k]; }); r.groups = groups; return r; });
    return out;
  }
  /* A new project id from its name: ASCII slug, else p-<n>; never demo, never taken. */
  function projectId(list, name) {
    var base = str(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'p', id = base, n = 2;
    var taken = function (x) { return x === MAIN || list.some(function (p) { return p.id === x; }); };
    while (taken(id)) id = base + '-' + n++;
    return id;
  }

  /* ================================================================ free sets ================================================================ */
  var KINDS = ['text', 'secret', 'email', 'url', 'phone', 'number', 'date', 'multiline', 'image', 'file'];
  var ACCESS = ['owner', 'crew'];
  /* A row is a secret by its KIND (not by a schema): its value is stored DPAPI-protected, masked in every listing and redacted from every output.
     A `file` row holds a key or certificate: its bytes are encrypted on disk; an `image` is stored plain. */
  function isSecretKind(k) { return k === 'secret'; }

  /* Types. wired = a group the code reads by name (its ids, keys and storage never change); the rest are free. icon = a name of brand/icons.
     rows = the seed of the first entry: [kind, key, English label, Arabic label]. */
  function T(id, icon, en, ar, rows) { return { id: id, icon: icon, wired: false, label_en: en, label_ar: ar, rows: (rows || []).map(function (r) { return { kind: r[0], key: r[1], label_en: r[2], label_ar: r[3] }; }) }; }
  function W(id, icon, en, ar) { return { id: id, icon: icon, wired: true, label_en: en, label_ar: ar, rows: [] }; }
  /* Categories, QA first. The picker groups types by these, in this order. */
  var CATS = [
    { id: 'testdata', label_en: 'Test data', label_ar: 'بيانات الاختبار' },
    { id: 'accounts', label_en: 'Accounts of the system under test', label_ar: 'حسابات النظام تحت الاختبار' },
    { id: 'env', label_en: 'Environments and servers', label_ar: 'البيئات والخوادم' },
    { id: 'team', label_en: 'QA team tools', label_ar: 'أدوات فريق الجودة' },
    { id: 'payment', label_en: 'Payment', label_ar: 'الدفع' },
    { id: 'other', label_en: 'Other', label_ar: 'أخرى' }
  ];
  function C(cat, list) { list.forEach(function (t) { t.cat = cat; }); return list; }
  var USER = ['text', 'username', 'Username', 'اسم المستخدم'], PASS = ['secret', 'password', 'Password', 'كلمة المرور'], MAIL = ['email', 'email', 'Email', 'البريد الإلكتروني'],
    URL_ = ['url', 'website', 'Website', 'الموقع'], PHONE = ['phone', 'phone', 'Phone', 'الهاتف'], NOTE = ['multiline', 'expected', 'Expected result', 'النتيجة المتوقعة'];
  var TYPES = [].concat(
  C('testdata', [
    T('test_person', 'person', 'Test person (applicant)', 'شخص اختبار (مقدّم طلب)', [['text', 'full_name', 'Full name', 'الاسم الكامل'], ['text', 'national_id', 'National ID', 'الرقم الوطني'], ['date', 'birth_date', 'Date of birth', 'تاريخ الميلاد'], PHONE, MAIL, ['multiline', 'address', 'Address', 'العنوان']]),
    T('test_company', 'archive', 'Test establishment', 'منشأة اختبار', [['text', 'name', 'Establishment name', 'اسم المنشأة'], ['text', 'national_no', 'National number', 'الرقم الوطني للمنشأة'], ['text', 'registry_no', 'Registry number', 'رقم السجل'], ['text', 'licence_no', 'Licence number', 'رقم الرخصة'], ['text', 'tax_no', 'Tax number', 'الرقم الضريبي'], ['multiline', 'address', 'Address', 'العنوان']]),
    T('test_values', 'clipboard', 'Field input values', 'قيم إدخال الحقول', [['text', 'field', 'Field', 'الحقل'], ['text', 'valid', 'Valid value', 'قيمة صحيحة'], ['text', 'invalid', 'Invalid value', 'قيمة خاطئة'], ['text', 'boundary', 'Boundary value', 'قيمة حدّية'], NOTE]),
    T('test_card', 'budget', 'Test payment card', 'بطاقة دفع اختبار', [['text', 'card_no', 'Card number', 'رقم البطاقة'], ['text', 'expiry', 'Expiry (MM/YY)', 'تاريخ الانتهاء'], ['secret', 'cvv', 'CVV', 'رمز CVV'], ['text', 'holder', 'Holder name', 'اسم حامل البطاقة'], NOTE]),
    T('test_files', 'clip', 'Test attachments', 'مرفقات اختبار', [['file', 'file', 'File', 'الملف'], ['text', 'purpose', 'Used for', 'يُستخدم في'], NOTE]),
    T('test_request', 'ticket', 'Test request / ticket', 'طلب / تذكرة اختبار', [['text', 'request_no', 'Request number', 'رقم الطلب'], ['text', 'service', 'Service', 'الخدمة'], ['text', 'status', 'Status', 'الحالة'], ['url', 'url', 'Link', 'الرابط']]),
    T('otp_inbox', 'inbox', 'OTP mailbox / phone', 'بريد / هاتف رمز التحقق', [MAIL, PASS, PHONE, ['url', 'inbox_url', 'Inbox link', 'رابط البريد']]),
    T('test_dataset', 'doc', 'Data file / sheet', 'ملف بيانات / جدول', [['file', 'file', 'File', 'الملف'], ['url', 'url', 'Link', 'الرابط'], ['multiline', 'columns', 'What it holds', 'ما يحتويه']]),
    W('licences', 'doc', 'Licences', 'التراخيص'), W('walkin', 'people', 'Walk-in: service recipients', 'التقديم الحضوري: متلقي الخدمة')
  ]),
  C('accounts', [
    W('sanad', 'person', 'Sign-in identity account', 'حساب الهوية'), W('portal', 'profile', 'Portal account', 'حساب البوابة'), W('backoffice', 'desktop', 'Back office', 'المكتب الخلفي'),
    T('website', 'language', 'Website login', 'حساب موقع', [URL_, USER, PASS, MAIL]),
    T('sso', 'person', 'SSO / national ID', 'دخول موحّد / رقم وطني', [['text', 'national_id', 'National ID', 'الرقم الوطني'], PASS, ['secret', 'pin', 'PIN', 'الرمز السري'], PHONE]),
    T('admin', 'shield', 'Admin / back office', 'لوحة إدارة / مكتب خلفي', [URL_, USER, PASS]),
    T('mobile', 'mobile', 'Mobile app / device', 'تطبيق جوال / جهاز', [['text', 'device', 'Device', 'الجهاز'], ['text', 'os', 'OS', 'نظام التشغيل'], USER, PASS, ['secret', 'pin', 'PIN / passcode', 'الرمز']])
  ]),
  C('env', [
    W('site', 'link', 'Project site', 'موقع المشروع'), W('api', 'plug', 'API', 'واجهة API'), W('flowable', 'route', 'Process modeler', 'مصمم process diagram'),
    T('apikey', 'key', 'API key', 'مفتاح API', [['url', 'base_url', 'Base URL', 'العنوان'], ['secret', 'api_key', 'API key', 'المفتاح']]),
    T('oauth', 'key', 'OAuth app', 'تطبيق OAuth', [['text', 'client_id', 'Client ID', 'معرّف العميل'], ['secret', 'client_secret', 'Client secret', 'سر العميل'], ['url', 'redirect_url', 'Redirect URL', 'رابط التحويل']]),
    T('database', 'archive', 'Database', 'قاعدة بيانات', [['text', 'host', 'Host', 'الخادم'], ['number', 'port', 'Port', 'المنفذ'], ['text', 'database', 'Database', 'القاعدة'], USER, PASS]),
    T('ssh', 'terminal', 'SSH / server', 'خادم / SSH', [['text', 'host', 'Host', 'الخادم'], ['number', 'port', 'Port', 'المنفذ'], USER, PASS, ['file', 'key_file', 'Key file', 'ملف المفتاح']]),
    T('aws', 'package', 'Cloud: AWS', 'سحابة: AWS', [['text', 'account_id', 'Account ID', 'رقم الحساب'], ['text', 'access_key_id', 'Access key ID', 'معرّف المفتاح'], ['secret', 'secret_access_key', 'Secret access key', 'المفتاح السري'], ['text', 'region', 'Region', 'المنطقة']]),
    T('azure_cloud', 'package', 'Cloud: Azure', 'سحابة: Azure', [['text', 'tenant_id', 'Tenant ID', 'معرّف المستأجر'], ['text', 'client_id', 'Client ID', 'معرّف العميل'], ['secret', 'client_secret', 'Client secret', 'سر العميل'], ['text', 'subscription', 'Subscription', 'الاشتراك']]),
    T('gcp', 'package', 'Cloud: GCP', 'سحابة: GCP', [['text', 'project_id', 'Project ID', 'معرّف المشروع'], ['file', 'service_account', 'Service-account key file', 'ملف مفتاح الخدمة']]),
    T('vpn', 'lock', 'VPN', 'VPN', [['text', 'server', 'Server', 'الخادم'], USER, PASS, ['file', 'config', 'Config file', 'ملف الإعداد']])
  ]),
  C('team', [
    W('jira', 'ticket', 'Jira', 'Jira'), W('azure', 'package', 'Azure DevOps', 'Azure DevOps'), W('email', 'mail', 'Email', 'البريد'), W('mattermost', 'chat', 'Mattermost', 'Mattermost'),
    T('tracker', 'ticket', 'Issue tracker', 'متتبع المشكلات', [URL_, USER, ['secret', 'token', 'API token', 'رمز API']]),
    T('git', 'flag', 'Git host', 'منصة Git', [URL_, USER, ['secret', 'token', 'Access token', 'رمز الوصول'], ['file', 'ssh_key', 'SSH key file', 'ملف مفتاح SSH']]),
    T('cicd', 'refresh', 'CI/CD', 'تكامل/نشر مستمر', [URL_, USER, ['secret', 'token', 'Token', 'الرمز']]),
    T('smtp', 'mail', 'Email / SMTP', 'بريد / SMTP', [['text', 'host', 'Host', 'الخادم'], ['number', 'port', 'Port', 'المنفذ'], USER, PASS, MAIL]),
    T('webhook', 'plug', 'Webhook', 'Webhook', [['url', 'url', 'URL', 'الرابط'], ['secret', 'secret', 'Signing secret', 'سر التوقيع']])
  ]),
  C('payment', [
    W('payment', 'budget', 'Payment', 'الدفع'),
    T('payment_gateway', 'budget', 'Payment gateway', 'بوابة دفع', [['text', 'merchant_id', 'Merchant ID', 'معرّف التاجر'], ['secret', 'api_key', 'API key', 'المفتاح'], ['secret', 'secret', 'Secret', 'السر'], ['url', 'dashboard', 'Dashboard', 'لوحة التحكم']]),
    T('bank', 'budget', 'Bank', 'بنك', [URL_, USER, PASS, ['text', 'account_no', 'Account number', 'رقم الحساب'], ['text', 'iban', 'IBAN', 'آيبان']])
  ]),
  C('other', [
    T('licence_key', 'key', 'Licence key', 'مفتاح ترخيص', [['text', 'product', 'Product', 'المنتج'], ['secret', 'licence_key', 'Licence key', 'المفتاح'], ['date', 'expires', 'Expires', 'ينتهي في']]),
    T('certificate', 'shield', 'Certificate / key file', 'شهادة / ملف مفتاح', [['file', 'file', 'File', 'الملف'], ['secret', 'passphrase', 'Passphrase', 'عبارة المرور'], ['date', 'expires', 'Expires', 'ينتهي في']]),
    T('wifi', 'live', 'Wi-Fi', 'شبكة Wi-Fi', [['text', 'ssid', 'Network name (SSID)', 'اسم الشبكة'], PASS]),
    T('facebook', 'people', 'Facebook', 'فيسبوك', [USER, PASS, MAIL, PHONE]),
    T('instagram', 'people', 'Instagram', 'إنستغرام', [USER, PASS, MAIL, PHONE]),
    T('x', 'people', 'X (Twitter)', 'إكس (تويتر)', [USER, PASS, MAIL, PHONE]),
    T('linkedin', 'people', 'LinkedIn', 'لينكدإن', [USER, PASS, MAIL, PHONE]),
    T('tiktok', 'people', 'TikTok', 'تيك توك', [USER, PASS, MAIL, PHONE]),
    T('social', 'people', 'Social media (other)', 'وسائل تواصل (أخرى)', [['text', 'platform', 'Platform', 'المنصة'], USER, PASS, MAIL]),
    T('custom', 'note', 'Custom', 'مخصّص', [])
  ])
  );
  var TYPE_BY = {}; TYPES.forEach(function (t) { TYPE_BY[t.id] = t; });
  function typeOf(id) { return TYPE_BY[id] || null; }
  var WIRED = ['sanad', 'backoffice', 'walkin', 'portal', 'payment', 'licences', 'flowable', 'site', 'api', 'jira', 'azure', 'email', 'mattermost'];   // the schema's order, which callers rely on; TYPES is in picker order
  function wiredIds() { return WIRED.slice(); }
  function catOf(id) { var t = typeOf(id); return t ? t.cat : 'other'; }
  function typeRank(id) { var i = TYPES.indexOf(typeOf(id)); return i < 0 ? TYPES.length : i; }   // unknown types sort last
  function typeLabel(id, lang) { var t = typeOf(id); return t ? (lang === 'ar' ? t.label_ar : t.label_en) : str(id); }

  function slug(label) {
    var x = str(label); if (x.normalize) x = x.normalize('NFKD');
    return x.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
  }
  /* An id or key from a label: an ASCII slug when the label has Latin letters or digits, else <prefix><n> (an Arabic label slugs to nothing).
     Never one already in `used` or `reserved` (suffix _2, _3 ...). It is stored and never changes when the label is renamed. */
  function makeKey(used, label, prefix, reserved) {
    var taken = {}; (used || []).forEach(function (u) { taken[u] = 1; }); (reserved || []).forEach(function (u) { taken[u] = 1; });
    var base = slug(label), id = base, n = 2;
    if (!base) { n = 1; while (taken[prefix + n]) n++; return prefix + n; }
    while (taken[id]) id = base + '_' + n++;
    return id;
  }
  function nextN(used, prefix) { var n = 1; while ((used || []).indexOf(prefix + n) >= 0) n++; return prefix + n; }

  function cleanFile(f) {
    if (!f || typeof f !== 'object') return null;
    var rel = str(f.rel); if (!rel) return null;
    return { name: str(f.name), mime: str(f.mime), size: +f.size || 0, rel: rel, enc: !!f.enc };
  }
  function cleanRow(r, i) {
    r = r && typeof r === 'object' ? r : {};
    var kind = KINDS.indexOf(r.kind) >= 0 ? r.kind : 'text', o = { key: str(r.key) || 'f' + (i + 1), label: str(r.label), kind: kind, value: str(r.value), updated: str(r.updated) };
    var f = cleanFile(r.file); if (f && (kind === 'image' || kind === 'file')) { o.file = f; o.value = ''; }
    if (r.removed) o.removed = str(r.removed) || '1';
    return o;
  }
  function cleanEntry(e, i) {
    e = e && typeof e === 'object' ? e : {};
    var seen = {}, rows = [];
    (Array.isArray(e.rows) ? e.rows : []).forEach(function (r, j) { var c = cleanRow(r, j); if (!seen[c.key]) { seen[c.key] = 1; rows.push(c); } });
    var o = { id: str(e.id) || 'e' + (i + 1), title: str(e.title).trim(), notes: str(e.notes), enabled: e.enabled !== false, updated: str(e.updated), rows: rows };
    if (e.removed) o.removed = str(e.removed) || '1';
    return o;
  }
  function cleanSet(s, i) {
    s = s && typeof s === 'object' ? s : {};
    var seen = {}, entries = [];
    (Array.isArray(s.entries) ? s.entries : []).forEach(function (e, j) { var c = cleanEntry(e, j); if (!seen[c.id]) { seen[c.id] = 1; entries.push(c); } });
    var o = { id: str(s.id) || 's' + (i + 1), type: str(s.type) || 'custom', title: str(s.title).trim(), notes: str(s.notes), access: s.access === 'crew' ? 'crew' : 'owner', updated: str(s.updated), entries: entries };
    if (s.removed) o.removed = str(s.removed) || '1';
    return o;
  }
  /* The `sets` section of one project, tolerant of anything: {free: [Set], notes: {group: {set, entries}}, hidden: [group]}. */
  function setsOf(file, pid) {
    var sec = file && file.sets && typeof file.sets === 'object' ? file.sets[pid || MAIN] : null;
    sec = sec && typeof sec === 'object' ? sec : {};
    var seen = {}, free = [];
    (Array.isArray(sec.free) ? sec.free : []).forEach(function (s, i) { var c = cleanSet(s, i); if (!seen[c.id]) { seen[c.id] = 1; free.push(c); } });
    var notes = {};
    if (sec.notes && typeof sec.notes === 'object') Object.keys(sec.notes).forEach(function (g) {
      var n = sec.notes[g]; if (!n || typeof n !== 'object') return;
      var ent = {}; if (n.entries && typeof n.entries === 'object') Object.keys(n.entries).forEach(function (id) { if (str(n.entries[id])) ent[id] = str(n.entries[id]); });
      if (str(n.set) || Object.keys(ent).length) notes[g] = { set: str(n.set), entries: ent };
    });
    return { free: free, notes: notes, hidden: (Array.isArray(sec.hidden) ? sec.hidden : []).map(str).filter(Boolean) };
  }
  /* A copy of `file` whose project section is `sec` (an empty section, and an empty `sets`, are dropped so a file that never had sets stays byte-identical). */
  function withSets(file, pid, sec) {
    var out = JSON.parse(JSON.stringify(file || {})), k = pid || MAIN;
    var all = out.sets && typeof out.sets === 'object' ? out.sets : {};
    if (sec && (sec.free.length || Object.keys(sec.notes || {}).length || (sec.hidden || []).length)) {
      var o = { free: sec.free }; if (Object.keys(sec.notes || {}).length) o.notes = sec.notes; if ((sec.hidden || []).length) o.hidden = sec.hidden;
      all[k] = o;
    } else delete all[k];
    if (Object.keys(all).length) out.sets = all; else delete out.sets;
    return out;
  }
  /* Every writer rebuilds local.json from parts; whatever else the file holds (sets, anything a newer version added) must come along. */
  function keepRest(raw, out) {
    Object.keys(raw || {}).forEach(function (k) { if (!(k in out)) out[k] = raw[k]; });
    return out;
  }
  /* A wired group exists in a project when it is the main project (shipped defaults) or the project's `groups` names it and it is not hidden. */
  function presentGroups(local, pid, ids) {
    if (!pid || pid === MAIN) return ids.slice();
    var p = projectRows(local).filter(function (x) { return x.id === pid; })[0], g = p && p.groups && typeof p.groups === 'object' ? p.groups : {}, hid = setsOf(local, pid).hidden;
    return ids.filter(function (id) { return Object.prototype.hasOwnProperty.call(g, id) && hid.indexOf(id) < 0; });
  }

  function live(list) { return (list || []).filter(function (x) { return !x.removed; }); }
  function entryPlaceholder(i, lang) { return lang === 'ar' ? 'إدخال ' + (i + 1) : 'Entry ' + (i + 1); }
  /* A free set read as a wired group: entries are accounts, rows are fields (a file row is not a value). Removed entries and rows are gone. */
  function entryFields(e) { var f = {}; live(e.rows).forEach(function (r) { if (r.kind !== 'image' && r.kind !== 'file') f[r.key] = r.value; }); return f; }
  function setAccounts(set) {
    return live(set.entries).map(function (e) { return { id: e.id, title: e.title, fields: entryFields(e), enabled: e.enabled, source: 'own' }; });
  }
  function findSet(sec, sel) {
    sel = str(sel).trim().toLowerCase(); if (!sel) return null;
    var l = live(sec.free), i;
    for (i = 0; i < l.length; i++) if (l[i].id.toLowerCase() === sel) return l[i];
    for (i = 0; i < l.length; i++) if (l[i].title.toLowerCase() === sel) return l[i];
    return null;
  }
  /* NJQA_ACCOUNT_<SET>: a position, an id, a title or the «Entry n» placeholder. */
  function pickEntry(set, sel) {
    var l = live(set.entries); sel = str(sel).trim(); if (!sel) return null;
    if (/^\d+$/.test(sel)) return l[+sel - 1] || null;
    var low = sel.toLowerCase();
    for (var i = 0; i < l.length; i++) if (l[i].id === sel || l[i].title.toLowerCase() === low || entryPlaceholder(i, 'en').toLowerCase() === low || entryPlaceholder(i, 'ar') === sel) return l[i];
    return null;
  }
  function primaryEntry(set) { var l = live(set.entries); for (var i = 0; i < l.length; i++) if (l[i].enabled) return l[i]; return null; }
  function activeEntry(set, sel) { return pickEntry(set, sel) || primaryEntry(set); }

  function maskRow(r) {
    var o = { key: r.key, label: r.label, kind: r.kind, value: !r.value ? '' : isSecretKind(r.kind) ? MASK : r.value, has_value: !!(r.value || r.file), updated: r.updated };
    if (r.file) o.file = { name: r.file.name, mime: r.file.mime, size: r.file.size };
    if (r.removed) o.removed = true;
    return o;
  }
  /* What MCP, the CLI and the hub show of one project's free sets: stored order, secrets as ••••, files as name/size only.
     opts.removed = also the soft-deleted ones; opts.restricted(set) = true -> the set is named but holds nothing (an owner-only set for a crew role). */
  function setsListing(sec, opts) {
    opts = opts || {};
    return (opts.removed ? sec.free : live(sec.free)).map(function (s) {
      var o = { id: s.id, type: s.type, title: s.title, notes: s.notes, access: s.access, updated: s.updated };
      if (s.removed) o.removed = true;
      if (opts.restricted && opts.restricted(s)) { o.restricted = true; o.entries = []; return o; }
      var all = live(s.entries), p = primaryEntry(s);
      o.entries = (opts.removed ? s.entries : all).map(function (e, i) {
        var n = all.indexOf(e);
        var x = { n: n < 0 ? 0 : n + 1, id: e.id, title: e.title || entryPlaceholder(i, 'en'), title_ar: e.title || entryPlaceholder(i, 'ar'), placeholder: !e.title, notes: e.notes,
          role: e === p ? 'primary' : 'backup', enabled: e.enabled, updated: e.updated, rows: (opts.removed ? e.rows : live(e.rows)).map(maskRow) };
        if (e.removed) x.removed = true;
        return x;
      });
      return o;
    });
  }
  /* Every secret value of every free set of every project, soft-deleted rows included (they are still in the file): the redaction list. */
  function freeSecrets(file) {
    var out = [], all = file && file.sets && typeof file.sets === 'object' ? file.sets : {};
    Object.keys(all).forEach(function (pid) { setsOf(file, pid).free.forEach(function (s) { s.entries.forEach(function (e) { e.rows.forEach(function (r) { if (isSecretKind(r.kind) && r.value) out.push(r.value); }); }); }); });
    return out;
  }
  /* The seed rows of a type, labelled in one language ('ar' or 'en'). */
  function seedRows(typeId, lang) {
    var t = typeOf(typeId);
    return (t ? t.rows : []).map(function (r) { return { key: r.key, label: lang === 'ar' ? r.label_ar : r.label_en, kind: r.kind, value: '', updated: '' }; });
  }

  /* Preview: the rows of the read-only sheet across projects. items = [{project, projectName, set}].
     sort: 'title' | 'type' | 'updated' (newest first) | 'project'. filter: {project, type, secrets (only sets that hold a secret), q (text; secrets are never searched)}. */
  function lastChange(s) { var m = s.updated || ''; s.entries.forEach(function (e) { if (e.updated > m) m = e.updated; e.rows.forEach(function (r) { if (r.updated > m) m = r.updated; }); }); return m; }
  function hasSecrets(s) { return live(s.entries).some(function (e) { return live(e.rows).some(function (r) { return (isSecretKind(r.kind) && r.value) || (r.kind === 'file' && r.file); }); }); }
  function haystack(it) {
    var s = it.set, t = [it.projectName, s.title, s.notes, typeLabel(s.type, 'en'), typeLabel(s.type, 'ar')];
    live(s.entries).forEach(function (e) { t.push(e.title, e.notes); live(e.rows).forEach(function (r) { t.push(r.label); if (!isSecretKind(r.kind) && r.kind !== 'file') t.push(r.value); }); });
    return t.join('\n').toLowerCase();
  }
  function previewRows(items, sort, filter) {
    filter = filter || {};
    var q = str(filter.q).trim().toLowerCase();
    var rows = items.filter(function (it) {
      var s = it.set;
      if (s.removed) return false;
      if (filter.project && it.project !== filter.project) return false;
      if (filter.type && (filter.type.indexOf('cat:') === 0 ? catOf(s.type) !== filter.type.slice(4) : s.type !== filter.type)) return false;   // 'cat:<id>' = a whole category
      if (filter.secrets && !hasSecrets(s)) return false;
      return !q || haystack(it).indexOf(q) >= 0;
    }).map(function (it) { return { project: it.project, projectName: it.projectName, set: it.set, changed: lastChange(it.set), secrets: hasSecrets(it.set) }; });
    var cmp = function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }, low = function (x) { return str(x).toLowerCase(); };
    rows.sort(function (a, b) {
      var c = 0;
      if (sort === 'type') c = typeRank(a.set.type) - typeRank(b.set.type);   // QA order: category, then the picker's order
      else if (sort === 'updated') c = cmp(b.changed, a.changed);
      else if (sort === 'project') c = cmp(low(a.projectName), low(b.projectName));
      return c || cmp(low(a.set.title), low(b.set.title)) || cmp(a.project, b.project) || cmp(a.set.id, b.set.id);
    });
    return rows;
  }

  return { MASK: MASK, MAIN: MAIN, KINDS: KINDS, ACCESS: ACCESS, TYPES: TYPES, CATS: CATS, catOf: catOf, typeRank: typeRank, typeOf: typeOf, typeLabel: typeLabel, wiredIds: wiredIds, isSecretKind: isSecretKind, slug: slug, makeKey: makeKey, nextN: nextN,
    setsOf: setsOf, withSets: withSets, keepRest: keepRest, presentGroups: presentGroups, live: live, entryFields: entryFields, setAccounts: setAccounts, findSet: findSet, pickEntry: pickEntry,
    primaryEntry: primaryEntry, activeEntry: activeEntry, entryPlaceholder: entryPlaceholder, setsListing: setsListing, freeSecrets: freeSecrets, seedRows: seedRows, previewRows: previewRows, lastChange: lastChange, hasSecrets: hasSecrets, cleanFile: cleanFile, projects: projects, pickProject: pickProject, projectFiles: projectFiles, withProjectGroups: withProjectGroups, projectId: projectId,
    placeholder: placeholder, normalize: normalize, merge: merge, mergeAll: mergeAll, toLocal: toLocal, primary: primary,
    pick: pick, active: active, titleOf: titleOf, mirror: mirror, flat: flat, listing: listing, secrets: secrets };
});
