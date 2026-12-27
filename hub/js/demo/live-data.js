/* Live work demo, content (hub/js/demo/live.js): what the simulated pages say, per family of project type. Invented sample data only:
   no person, number, email or request code of a real system. A family changes the words and nouns; the code path is the same.
   N.demo.liveData = { fam, famOf(type), tickets(fam) } */
(function (N) {
  'use strict';
  var D = N.demo = N.demo || {};
  function P(ar, en) { return { ar: ar, en: en }; }

  /* the same six fields and three tickets in every family; only nouns differ */
  var DATES = { f4: '2025-03-01', f5: '2026-03-01', bad: '2024-01-01' };

  var FAM = {
    site: {
      work: P('فحص طلب ترخيص مزاولة نشاط', 'Check the activity-licence request'), proj: P('بوابة DEMO', 'DEMO portal'),
      loc: 'https://portal.example/services/licence', addr: 'portal.example/services/licence', brand: P('بوابة DEMO للخدمات', 'DEMO e-services'),
      /* the sites one request passes through: the name on the tab and the page, the address */
      sites: { confirm: [P('الهوية الرقمية', 'Digital ID'), 'id.example/sign'], summary: [P('الدفع الإلكتروني', 'e-Payment'), 'e-payment/REQ-0001'], queue: [P('المكتب الخلفي', 'Back office'), 'backoffice.portal.example/tasks'],
        paper: [P('الوثيقة النهائية', 'Final document'), 'portal.example/output/REQ-0001.pdf'], run: [P('سكربت الاختبار', 'Test script'), 'licence.spec.ts'] },
      nav: [P('الرئيسية', 'Home'), P('خدماتي', 'My services'), P('طلباتي', 'My requests')],
      form: { title: P('طلب ترخيص مزاولة نشاط', 'Activity licence request'),
        f: [{ l: P('رقم السجل', 'Registry number'), v: '48217', bad: 'AB-12x', err: P('أرقام فقط', 'Digits only') },
            { l: P('اسم المنشأة', 'Facility name'), v: P('شركة تجريبية للخدمات', 'Sample Services Co.') },
            { l: P('نوع النشاط', 'Activity'), v: P('مخبز', 'Bakery'), sel: [P('مطعم', 'Restaurant'), P('مخبز', 'Bakery'), P('مستودع', 'Warehouse')] },
            { l: P('تاريخ البدء', 'Start date'), v: DATES.f4 }, { l: P('تاريخ الانتهاء', 'End date'), v: DATES.f5, bad: DATES.bad },
            { l: P('مرفق', 'Attachment'), file: [P('مخطط-كبير.pdf', 'big-plan.pdf'), P('رخصة.pdf', 'licence.pdf')], big: P('أكبر من 5 ميجا', 'Over 5 MB'), small: '1.2 MB' }],
        send: P('إرسال الطلب', 'Send request') },
      confirm: { title: P('الدخول بالهوية الرقمية', 'Sign in with a digital ID'), rows: [P('الهوية', 'ID'), P('كلمة المرور', 'Password'), P('رمز التحقق', 'Code')], btn: P('دخول', 'Sign in'), ok: P('تم التحقق من الهوية', 'Identity confirmed') },
      summary: { title: P('الرسوم والدفع', 'Fees and payment'), rows: [[P('رسم الترخيص', 'Licence fee'), '50'], [P('رسم الطلب', 'Request fee'), '10'], [P('الطوابع', 'Stamps'), '2']], total: [P('المجموع', 'Total'), '62'], btn: P('ادفع الآن', 'Pay now'), stamp: P('مدفوع', 'Paid') },
      queue: { title: P('مكتب الموظف', 'Officer desk'), nav: [P('بانتظاري', 'Mine'), P('الكل', 'All'), P('منتهية', 'Closed')], cols: [P('الطلب', 'Request'), P('المنشأة', 'Facility'), P('الحالة', 'Status')],
        rows: [['REQ-0001', P('شركة تجريبية للخدمات', 'Sample Services Co.')], ['REQ-0002', P('مخبز العينة', 'Sample Bakery')], ['REQ-0003', P('مستودع العينة', 'Sample Depot')]],
        pending: P('قيد المراجعة', 'In review'), approved: P('موافق عليه', 'Approved'), approve: P('موافقة', 'Approve'), ret: P('إعادة', 'Return') },
      paper: { title: P('رخصة مزاولة نشاط', 'Activity licence'), kv: [[P('رقم الطلب', 'Request'), 'REQ-0001'], [P('نوع النشاط', 'Activity'), P('مخبز', 'Bakery')], [P('الصلاحية', 'Valid until'), DATES.f5]],
        cut: [P('اسم المنشأة', 'Facility name'), P('شركة تجريبية للخدمات والتجارة العامة المحدودة', 'Sample Services and General Trading Company Limited')], cutKind: 'ellipsis', note: P('وثيقة تجريبية لا قيمة قانونية لها', 'Sample document, no legal value') },
      run: { title: P('تشغيل السكربت: مسار الطلب كاملاً', 'Script run: the whole request path'),
        steps: [P('فتح صفحة الخدمة', 'Open the service page'), P('تسجيل الدخول', 'Sign in'), P('تعبئة الحقول', 'Fill the fields'), P('إرفاق الملف', 'Attach the file'), P('إرسال الطلب', 'Send the request'),
                P('الدفع', 'Pay'), P('الموافقة عند الموظف', 'Approve at the desk'), P('فتح الوثيقة النهائية', 'Open the final document'), P('مطابقة الأسماء', 'Compare the names')], done: P('اكتمل المسار: 9 من 9', 'Path complete: 9 of 9') } },
    app: {
      work: P('فحص تصدير التقارير', 'Check the report export'), proj: P('محرّر التقارير (تجريبي)', 'Report Studio (sample)'),
      loc: 'C:/Projects/report-studio', addr: 'app://report-studio/export', brand: P('محرّر التقارير', 'Report Studio'),
      nav: [P('ملف', 'File'), P('تصدير', 'Export'), P('مساعدة', 'Help')],
      form: { title: P('تصدير تقرير', 'Export a report'),
        f: [{ l: P('رقم المشروع', 'Project number'), v: '48217', bad: 'AB-12x', err: P('أرقام فقط', 'Digits only') },
            { l: P('عنوان التقرير', 'Report title'), v: P('تقرير الجودة الشهري', 'Monthly quality report') },
            { l: P('الصيغة', 'Format'), v: 'PDF', sel: ['PDF', 'CSV', 'HTML'] },
            { l: P('من تاريخ', 'From'), v: DATES.f4 }, { l: P('إلى تاريخ', 'To'), v: DATES.f5, bad: DATES.bad },
            { l: P('ملف الإعدادات', 'Settings file'), file: [P('إعدادات-كبيرة.json', 'big-settings.json'), P('إعدادات.json', 'settings.json')], big: P('أكبر من 5 ميجا', 'Over 5 MB'), small: '0.4 MB' }],
        send: P('صدّر', 'Export') },
      confirm: { title: P('تأكيد المستخدم', 'Confirm the user'), rows: [P('المستخدم', 'User'), P('كلمة المرور', 'Password'), P('رمز التحقق', 'Code')], btn: P('تأكيد', 'Confirm'), ok: P('تم التأكيد', 'Confirmed') },
      summary: { title: P('خطة التصدير', 'Export plan'), rows: [[P('الجداول', 'Tables'), '12'], [P('الرسوم البيانية', 'Charts'), '4'], [P('الصفحات', 'Pages'), '9']], total: [P('الحجم بالميجا', 'Size in MB'), '2.4'], btn: P('ابدأ التصدير', 'Start export'), stamp: P('اكتمل', 'Done') },
      queue: { title: P('قائمة المراجعة', 'Review queue'), nav: [P('بانتظاري', 'Mine'), P('الكل', 'All'), P('منتهية', 'Closed')], cols: [P('التقرير', 'Report'), P('الصيغة', 'Format'), P('الحالة', 'Status')],
        rows: [['REP-0001', 'PDF'], ['REP-0002', 'CSV'], ['REP-0003', 'HTML']],
        pending: P('قيد المراجعة', 'In review'), approved: P('موافق عليه', 'Approved'), approve: P('موافقة', 'Approve'), ret: P('إعادة', 'Return') },
      paper: { title: P('التقرير الناتج', 'The exported report'), kv: [[P('الرقم', 'Number'), 'REP-0001'], [P('الصيغة', 'Format'), 'PDF'], [P('التاريخ', 'Date'), DATES.f5]],
        cut: [P('العنوان', 'Title'), P('تقرير الجودة الشهري لمجموعة الخدمات المشتركة والفروع', 'Monthly quality report of the shared services group and branches')], cutKind: 'ellipsis', note: P('ملف تجريبي', 'Sample file') },
      run: { title: P('تشغيل السكربت: التصدير كاملاً', 'Script run: the whole export'),
        steps: [P('فتح التطبيق', 'Open the app'), P('تسجيل الدخول', 'Sign in'), P('تعبئة النموذج', 'Fill the form'), P('إرفاق الإعدادات', 'Attach settings'), P('بدء التصدير', 'Start the export'),
                P('انتظار الاكتمال', 'Wait for completion'), P('الموافقة على الناتج', 'Approve the result'), P('فتح التقرير', 'Open the report'), P('مطابقة العنوان', 'Compare the title')], done: P('اكتمل التصدير: 9 من 9', 'Export complete: 9 of 9') } },
    doc: {
      work: P('مراجعة دليل المستخدم', 'Review the user guide'), proj: P('دليل المنتج (تجريبي)', 'Product guide (sample)'),
      loc: 'C:/Documents/user-guide.docx', addr: 'review.example/guide', brand: P('مراجعة الوثائق', 'Document review'),
      nav: [P('وثائقي', 'My documents'), P('مراجعات', 'Reviews'), P('محفوظات', 'Archive')],
      form: { title: P('طلب مراجعة وثيقة', 'Document review request'),
        f: [{ l: P('رقم الوثيقة', 'Document number'), v: '48217', bad: 'AB-12x', err: P('أرقام فقط', 'Digits only') },
            { l: P('عنوان الوثيقة', 'Document title'), v: P('دليل المستخدم', 'User guide') },
            { l: P('القسم', 'Section'), v: P('الفصل الثالث', 'Chapter 3'), sel: [P('الفصل الأول', 'Chapter 1'), P('الفصل الثالث', 'Chapter 3'), P('الملحق', 'Appendix')] },
            { l: P('من تاريخ', 'From'), v: DATES.f4 }, { l: P('إلى تاريخ', 'To'), v: DATES.f5, bad: DATES.bad },
            { l: P('المصدر', 'Source file'), file: [P('مصدر-كبير.docx', 'big-source.docx'), P('مصدر.docx', 'source.docx')], big: P('أكبر من 5 ميجا', 'Over 5 MB'), small: '0.9 MB' }],
        send: P('أرسل للمراجعة', 'Send for review') },
      confirm: { title: P('توقيع المراجع', 'Reviewer sign-off'), rows: [P('المراجع', 'Reviewer'), P('كلمة المرور', 'Password'), P('رمز التحقق', 'Code')], btn: P('وقّع', 'Sign'), ok: P('تم التوقيع', 'Signed') },
      summary: { title: P('ملخص المراجعة', 'Review summary'), rows: [[P('الفقرات', 'Paragraphs'), '42'], [P('الجداول', 'Tables'), '6'], [P('الصور', 'Figures'), '8']], total: [P('الصفحات', 'Pages'), '24'], btn: P('اعتمد الملخص', 'Accept summary'), stamp: P('جاهز', 'Ready') },
      queue: { title: P('قائمة الاعتماد', 'Approval list'), nav: [P('بانتظاري', 'Mine'), P('الكل', 'All'), P('منتهية', 'Closed')], cols: [P('الوثيقة', 'Document'), P('القسم', 'Section'), P('الحالة', 'Status')],
        rows: [['DOC-0001', P('الفصل الثالث', 'Chapter 3')], ['DOC-0002', P('الملحق', 'Appendix')], ['DOC-0003', P('الفصل الأول', 'Chapter 1')]],
        pending: P('قيد المراجعة', 'In review'), approved: P('موافق عليه', 'Approved'), approve: P('موافقة', 'Approve'), ret: P('إعادة', 'Return') },
      paper: { title: P('الفصل الثالث: الرسوم', 'Chapter 3: Fees'), kv: [[P('الوثيقة', 'Document'), 'DOC-0001'], [P('الجدول', 'Table total'), '450']],
        cut: [P('الفقرة', 'Paragraph'), P('يبلغ المجموع في الفقرة 540 بينما يبلغ 450 في الجدول أعلاه.', 'The paragraph says the total is 540, while the table above says 450.')], cutKind: 'plain', note: P('وثيقة تجريبية', 'Sample document') },
      run: { title: P('تشغيل السكربت: المراجعة كاملة', 'Script run: the whole review'),
        steps: [P('فتح الوثيقة', 'Open the document'), P('تسجيل الدخول', 'Sign in'), P('تعبئة الطلب', 'Fill the request'), P('إرفاق المصدر', 'Attach the source'), P('إرسال للمراجعة', 'Send for review'),
                P('التوقيع', 'Sign off'), P('الاعتماد', 'Approve'), P('فتح الفصل الثالث', 'Open chapter 3'), P('مطابقة الأرقام', 'Compare the numbers')], done: P('اكتملت المراجعة: 9 من 9', 'Review complete: 9 of 9') } }
  };

  /* the four tickets of the Review: 2 fixed, 1 not fixed (still fails on the last page), 1 new (found by Sana). Words of the card come from the hub's own keys. */
  var TK = {
    site: [P('رقم السجل يقبل حروفاً', 'Registry number accepts letters'), P('مرفق كبير بلا رسالة', 'Large attachment, no message'), P('اسم المنشأة مقطوع في الوثيقة', 'Facility name is cut in the document'), P('تاريخ الانتهاء قبل البدء مقبول', 'End date before the start date is accepted')],
    app: [P('رقم المشروع يقبل حروفاً', 'Project number accepts letters'), P('ملف إعدادات كبير بلا رسالة', 'Large settings file, no message'), P('عنوان التقرير مقطوع في الناتج', 'Report title is cut in the output'), P('تاريخ النهاية قبل البداية مقبول', 'End date before the start date is accepted')],
    doc: [P('رقم الوثيقة يقبل حروفاً', 'Document number accepts letters'), P('مصدر كبير بلا رسالة', 'Large source file, no message'), P('فقرة تخالف الجدول', 'A paragraph disagrees with the table'), P('تاريخ النهاية قبل البداية مقبول', 'End date before the start date is accepted')]
  };
  var SAW = [P('عند إدخال ⁦AB-12x⁩ يظهر الآن «أرقام فقط» ولا يُقبل الحقل.', 'Typing AB-12x now shows "Digits only" and the field is refused.'),
             P('رفع الملف الكبير يظهر الآن رسالة تذكر الحد الأقصى 5 ميجا.', 'Attaching the large file now shows a message with the 5 MB limit.'),
             P('بعد الدفع والموافقة ما زال النص مقطوعاً أو مخالفاً في الصفحة الأخيرة.', 'After payment and approval the last page still shows the wrong text.'),
             P('قُبل تاريخ ⁦2024-01-01⁩ رغم أن البدء ⁦2025-03-01⁩، بلا أي رسالة.', 'The date 2024-01-01 was accepted although the start is 2025-03-01, with no message.')];
  var EXP = [P('يرفض الحقل الحروف ويذكر السبب.', 'The field refuses letters and says why.'), P('تظهر رسالة تذكر الحد الأقصى للملف.', 'A message names the largest file size.'),
             P('النص كاملاً وصحيحاً في الوثيقة النهائية.', 'The full, correct text in the final page.'), P('يُرفض تاريخ انتهاء سابق للبدء برسالة واضحة.', 'An end date before the start is refused with a clear message.')];
  var MEANS = [P('الإصلاح يعمل عند إعادة الفحص.', 'The repair holds when we test again.'), P('الإصلاح يعمل عند إعادة الفحص.', 'The repair holds when we test again.'),
               P('العيب ما زال موجوداً.', 'The defect is still there.'), P('لم يذكره أحد في الملاحظات، وجدته سناء.', 'Nobody listed it; Sana found it.')];

  D.liveData = {
    fam: FAM,
    /* every project type of the hub's «Start another work» form maps to one family */
    famOf: function (type) { return { web: 'site', saas: 'site', document: 'doc', media: 'doc', idea: 'doc' }[type] || 'app'; },
    tickets: function (fam) {
      return TK[fam].map(function (t, i) { return { id: i < 3 ? 'DEMO-10' + (i + 1) : 'NEW-1', t: t, exp: EXP[i], saw: SAW[i], means: MEANS[i], verdict: i < 2 ? 'fixed' : i === 2 ? 'not-fixed' : 'new' }; });
    }
  };
})(window.NJQA);
