/* Strings of Settings › Demo › the crew (js/components/demo-crew.js): for a client who meets the agents for the first time. line = on the card; does, gives, when = in focus. */
(function (N) {
  'use strict';
  var W = {
    ar: {
      director: ['يخطّط للعمل كله ويوزّعه.', 'يقرأ طلبك ويقدّر الوقت، ثم يسلّم كل خدمة إلى قائدة، ويقرّر متى انتهى العمل.', 'خطة العمل، والأسئلة التي تحتاج قرارك.', 'من أول لحظة حتى انتهاء العمل.'],
      leader: ['تقود اختبار خدمة واحدة.', 'تقسّم ملاحظات الخدمة إلى مسارات، وتشغّل المختبرين معاً، وتراجع تقاريرهم قبل أن تصلك.', 'بطاقات نتائج جاهزة لقرارك.', 'طوال اختبار خدمتها، ولكل خدمة قائدة خاصة.'],
      tester: ['يجرّب الخدمة كأنه عميل.', 'يقدّم طلباً جديداً على الموقع التجريبي، ويتبع خطوات كل ملاحظة، ثم يحكم: أُصلحت أم لا.', 'حكم لكل ملاحظة، ومعه الدليل.', 'بعد جمع المعلومات، ولكل مسار مختبِر.'],
      scavenger: ['تبحث عن عيوب لم يكتبها أحد.', 'تستخدم الخدمة بطرق غير متوقعة: بيانات غريبة، وخطوات معكوسة، ونقرات متكررة.', 'عيوب جديدة، كل واحد مع صورته.', 'بينما يعمل المختبِرون.'],
      security: ['يفحص أمان الخدمة.', 'ينظر إلى ما تكشفه الخدمة للخارج: الملفات المكشوفة، وإعدادات الاتصال، وملفات تعريف الارتباط.', 'قائمة بالثغرات المحتملة ومكان كل منها.', 'حين تطلبه أنت. ولا يهاجم الخدمة إلا بتفويض مكتوب.'],
      harvester: ['يجمع المعلومات قبل الاختبار.', 'يفتح الخدمة ويقرأ خطواتها وحقولها وشاشات الموظفين، كي يعمل الجميع من معلومات حديثة.', 'وصف كامل للخدمة كما هي اليوم.', 'في البداية، قبل أي اختبار.'],
      data: ['يجهّز بيانات الاختبار.', 'يعطي كل مختبِر حساباً وبيانات خاصة به، ويسجّل من يستخدم ماذا، كي لا يتعارض اثنان.', 'حسابات وبيانات جاهزة وصحيحة.', 'قبل أن يبدأ المختبِرون.'],
      judge: ['يفحص كل دليل قبل أن تراه.', 'يتأكد أن الصورة حقيقية، وأن الدائرة حول القيمة الصحيحة، وأن التقرير يقول ما تظهره الصورة.', 'أدلة يمكنك الوثوق بها.', 'بعد المختبِرين، وقبل أن تصلك النتائج.'],
      automator: ['يحوّل الاختبار إلى سكربت.', 'يكتب سكربتاً يعيد رحلة الطلب كاملة وحده، ويجرّبه حتى ينجح.', 'سكربت تشغّله متى شئت.', 'حين تطلبه أنت.'],
      scribe: ['يكتب التقارير والبلاغات.', 'يحوّل قراراتك إلى بلاغات وتعليقات مكتوبة بوضوح. يكتب مسودات فقط، ولا يرسل شيئاً وحده.', 'مسودات جاهزة للإرسال.', 'بعد أن تقرّر أنت.'],
      silver: ['يساعد حيث يلزم.', 'يتولى أي مهمة صغيرة لا تخص غيره، ويظهر باسم المهمة التي يعمل عليها.', 'نتيجة مهمته لمن طلبها.', 'عند الحاجة.'],
      monitor: ['يراقب سير العمل.', 'يتابع كل الوكلاء ويحدّث الأرقام على الشاشة، وينبّهك إن توقف شيء. لا يختبر بنفسه.', 'صورة حيّة لما يجري الآن.', 'طوال العمل دون توقف.'],
      regression: ['يعيد الاختبار بعد كل تحديث.', 'حين يصل إصدار جديد، يعيد فحص ما فشل سابقاً ليعرف ما أُصلح وما عاد إليه الخطأ.', 'قائمة: أُصلح، ما زال يفشل، عاد الخطأ.', 'حين تطلبه بعد إصدار جديد.'],
      maintainer: ['يتابع البلاغات حتى تُغلق.', 'يراقب كل بلاغ فتحناه: تغيّر حالته، والتعليقات الجديدة، ومن يعمل عليه.', 'قائمة بما يحتاج إعادة اختبار أو رداً.', 'بعد انتهاء العمل، وفي أي وقت.']
    },
    en: {
      director: ['Plans the whole job and shares it out.', 'Reads your request and estimates the time, then gives each service to a leader and decides when the work is done.', 'The work plan, and the questions that need your decision.', 'From the first moment to the last.'],
      leader: ['Leads the testing of one service.', 'Splits the service\'s notes into routes, runs the testers at the same time, and reviews their reports before they reach you.', 'Result cards ready for your decision.', 'For as long as her service is tested. Every service has its own leader.'],
      tester: ['Tries the service as a customer would.', 'Files a fresh request on the trial site, follows the steps of each note, then decides whether it is fixed.', 'A verdict for every note, with its proof.', 'After the information is gathered. Every route has its own tester.'],
      scavenger: ['Looks for defects nobody wrote down.', 'Uses the service in unexpected ways: odd data, steps in the wrong order, repeated presses.', 'New defects, each with its picture.', 'While the testers work.'],
      security: ['Checks the service\'s security.', 'Looks at what the service shows the outside world: exposed files, connection settings and cookies.', 'A list of possible weak points and where each one is.', 'When you ask for him. He attacks a service only with written permission.'],
      harvester: ['Gathers the information before testing.', 'Opens the service and reads its steps, fields and staff screens, so everyone works from current information.', 'A full description of the service as it is today.', 'At the start, before any testing.'],
      data: ['Prepares the test data.', 'Gives every tester an account and data of their own, and records who uses what, so no two get in each other\'s way.', 'Accounts and data that are ready and valid.', 'Before the testers start.'],
      judge: ['Checks every proof before you see it.', 'Makes sure the picture is real, the circle is round the right value, and the report says what the picture shows.', 'Proof you can trust.', 'After the testers, before the results reach you.'],
      automator: ['Turns the test into a script.', 'Writes a script that repeats the whole journey of a request by itself, and tries it until it works.', 'A script you can run whenever you like.', 'When you ask for him.'],
      scribe: ['Writes the reports and the tickets.', 'Turns your decisions into clearly written tickets and comments. He writes drafts only and sends nothing by himself.', 'Drafts that are ready to send.', 'After you have decided.'],
      silver: ['Helps wherever needed.', 'Takes any small job that belongs to nobody else, and shows the name of that job.', 'The result of the job, to whoever asked.', 'When needed.'],
      monitor: ['Watches the work.', 'Follows every agent, keeps the numbers on screen current, and tells you if something stops. He does no testing himself.', 'A live picture of what is happening now.', 'All through the work, without a break.'],
      regression: ['Tests again after every update.', 'When a new version arrives, he checks what failed before, to see what is fixed and what broke again.', 'A list: fixed, still failing, broken again.', 'When you ask for him after a new version.'],
      maintainer: ['Follows the tickets until they close.', 'Watches every ticket we opened: its status, new comments and who is working on it.', 'A list of what needs another test or an answer.', 'After the work ends, and at any time.']
    }
  };
  var out = {
    ar: { 'da.title': 'تعرّف على الفريق', 'da.sub': 'اضغط على أي وكيل أو صنف لتعرف عمله.', 'da.does': 'ماذا يفعل', 'da.gives': 'ماذا يسلّم', 'da.when': 'متى يعمل', 'da.prev': 'السابق', 'da.next': 'التالي', 'da.close': 'إغلاق',
      'da.cat.lead': 'القيادة', 'da.cat.lead.tx': 'يخطّطون للعمل ويوزّعونه ويراجعونه.', 'da.cat.lead.why': 'تتحدث إليهم أنت، ومنهم تصلك النتائج.',
      'da.cat.test': 'الاختبار', 'da.cat.test.tx': 'يستخدمون الخدمة بأنفسهم ويكتشفون ما لا يعمل.', 'da.cat.test.why': 'يعملون معاً في الوقت نفسه، لذلك ينتهي الاختبار أسرع.',
      'da.cat.facts': 'المعلومات والأدلة', 'da.cat.facts.tx': 'يجهّزون ما يلزم قبل الاختبار، ويفحصون الأدلة بعده.', 'da.cat.facts.why': 'لولاهم لاعتمد الاختبار على الذاكرة، ولما عرفت أي نتيجة تصدّق.',
      'da.cat.build': 'البناء والكتابة', 'da.cat.build.tx': 'يحوّلون النتائج إلى سكربتات وتقارير وبلاغات.', 'da.cat.build.why': 'يبقى عملهم معك بعد انتهاء الاختبار.',
      'da.cat.watch': 'المتابعة', 'da.cat.watch.tx': 'يراقبون العمل، ثم يتابعون المشكلات حتى تُحل.', 'da.cat.watch.why': 'يستمر عملهم مع كل إصدار جديد من خدمتك.' },
    en: { 'da.title': 'Meet the crew', 'da.sub': 'Press any agent or category to see what it does.', 'da.does': 'What they do', 'da.gives': 'What they hand over', 'da.when': 'When they work', 'da.prev': 'Previous', 'da.next': 'Next', 'da.close': 'Close',
      'da.cat.lead': 'Leading', 'da.cat.lead.tx': 'They plan the work, share it out and review it.', 'da.cat.lead.why': 'You talk to them, and the results reach you through them.',
      'da.cat.test': 'Testing', 'da.cat.test.tx': 'They use the service themselves and find what does not work.', 'da.cat.test.why': 'They work at the same time, so testing ends sooner.',
      'da.cat.facts': 'Information and proof', 'da.cat.facts.tx': 'They prepare what is needed before testing, and check the proof after it.', 'da.cat.facts.why': 'Without them testing would rely on memory, and you could not tell which result to believe.',
      'da.cat.build': 'Building and writing', 'da.cat.build.tx': 'They turn the results into scripts, reports and tickets.', 'da.cat.build.why': 'Their work stays with you after the testing ends.',
      'da.cat.watch': 'Following up', 'da.cat.watch.tx': 'They watch the work, then follow the problems until they are solved.', 'da.cat.watch.why': 'Their work goes on with every new version of your service.' }
  };
  ['ar', 'en'].forEach(function (l) { Object.keys(W[l]).forEach(function (c) { ['line', 'does', 'gives', 'when'].forEach(function (k, i) { out[l]['da.' + c + '.' + k] = W[l][c][i]; }); }); });
  N.i18n.add(out);
})(window.NJQA);
