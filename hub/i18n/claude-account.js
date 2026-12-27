/* Strings of Settings › بيانات الدخول › «:agent: حساب Claude» (js/components/claude-account.js). Every state shows its emoji with its word. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'ca.title': ':agent: حساب Claude',
      'ca.note': 'NJ-QA يعمل باشتراك Claude الخاص بك فقط — بلا مفتاح API وبلا تكلفة إضافية.',
      'ca.s.ok': ':done: مسجّل الدخول · اشتراك', 'ca.s.not-subscription': ':warn: ليس اشتراكاً', 'ca.s.signed-out': ':not-fixed: غير مسجّل الدخول',
      'ca.s.waiting': ':waiting: بانتظار المتصفح', 'ca.s.missing': ':not-fixed: Claude غير مثبّت', 'ca.s.error': ':warn: تعذّرت القراءة',
      'ca.s.nobridge': ':waiting: بانتظار NJ-QA', 'ca.s.checking': ':waiting: يتحقق…',
      'ca.email': 'الحساب', 'ca.plan': 'الخطة', 'ca.method': 'طريقة الدخول',
      'ca.m.subscription': 'اشتراك Claude', 'ca.m.api-key': 'مفتاح API', 'ca.m.console': 'Anthropic Console', 'ca.m.other': 'غير ذلك', 'ca.m.none': '—',
      'ca.d.ok': 'محادثة منضدة العمل جاهزة على اشتراكك.',
      'ca.d.not-subscription': 'هذا الدخول ليس اشتراك Claude: المحادثة تبقى متوقفة. اضغط «تبديل الحساب» وسجّل الدخول باشتراكك.',
      'ca.d.signed-out': 'لم تسجّل الدخول بعد: المحادثة متوقفة. اضغط «تسجيل الدخول»، فتُفتح نافذة المتصفح لتدخل بحساب Claude الخاص بك.',
      'ca.d.waiting': 'أكمل تسجيل الدخول في نافذة المتصفح التي فُتحت، ثم ارجع إلى هنا.',
      'ca.d.missing': 'برنامج Claude غير مثبّت على هذا الجهاز. نزّله من https://claude.ai/download وثبّته، ثم اضغط «تحقق مرة أخرى».',
      'ca.d.error': 'تعذّرت قراءة حالة الحساب.', 'ca.d.nobridge': 'NJ-QA لم يتصل بعد بمساعده على هذا الجهاز، فلا يمكن قراءة حالة الحساب الآن. انتظر لحظة، أو أعد فتح NJ-QA.',
      'ca.steps': 'خطوات تسجيل الدخول', 'ca.step.1': 'اضغط «تسجيل الدخول»', 'ca.step.2': 'أكمل الدخول في المتصفح', 'ca.step.3': 'المحادثة جاهزة', 'ca.adv': ':settings: متقدم', 'ca.adv.winget': 'للتثبيت من سطر الأوامر: winget install Anthropic.ClaudeCode',
      'ca.signin': 'تسجيل الدخول', 'ca.switch': 'تبديل الحساب', 'ca.signout': 'تسجيل الخروج', 'ca.check': 'تحقق مرة أخرى',
      'ca.out.title': 'تسجيل الخروج من Claude؟', 'ca.out.body': 'ستتوقف محادثة منضدة العمل حتى تسجّل الدخول من جديد. لن يُحذف شيء من عملك.',
      'ca.out.yes': 'سجّل الخروج', 'ca.out.no': 'إلغاء', 'ca.out.done': 'تم تسجيل الخروج.', 'ca.out.fail': 'لم ينجح تسجيل الخروج.',
      'ca.in.started': 'فُتحت نافذة المتصفح: أكمل تسجيل الدخول هناك.', 'ca.in.fail': 'تعذّر بدء تسجيل الدخول.',
      'ca.h.title': 'حساب Claude (المحادثة)', 'ca.h.ok': 'مسجّل الدخول باشتراك Claude{plan}.', 'ca.h.not-subscription': 'ليس اشتراكاً: المحادثة متوقفة.',
      'ca.h.signed-out': 'غير مسجّل الدخول: المحادثة متوقفة.', 'ca.h.waiting': 'بانتظار إكمال الدخول في المتصفح.', 'ca.h.missing': 'برنامج claude غير مثبّت.',
      'ca.h.error': 'تعذّرت قراءة الحالة.', 'ca.h.none': 'لم يُفحص بعد.', 'ca.h.fix': 'افتح حساب Claude',
      'ca.bar.ok': ':agent: Claude · {plan}', 'ca.bar.ok1': ':agent: Claude · اشتراك', 'ca.bar.bad': ':agent: Claude · :warn:', 'ca.bar.out': ':agent: Claude · :not-fixed:', 'ca.bar.wait': ':agent: Claude · :waiting:', 'ca.bar.aria': 'حساب Claude: افتح الإعدادات'
    },
    en: {
      'ca.title': ':agent: Claude account',
      'ca.note': 'NJ-QA uses your Claude subscription only — no API key, no extra cost.',
      'ca.s.ok': ':done: Signed in · subscription', 'ca.s.not-subscription': ':warn: Not subscription', 'ca.s.signed-out': ':not-fixed: Signed out',
      'ca.s.waiting': ':waiting: Waiting for browser', 'ca.s.missing': ':not-fixed: Claude not installed', 'ca.s.error': ':warn: Could not read',
      'ca.s.nobridge': ':waiting: Waiting for NJ-QA', 'ca.s.checking': ':waiting: Checking…',
      'ca.email': 'Account', 'ca.plan': 'Plan', 'ca.method': 'Sign-in method',
      'ca.m.subscription': 'Claude subscription', 'ca.m.api-key': 'API key', 'ca.m.console': 'Anthropic Console', 'ca.m.other': 'Other', 'ca.m.none': '—',
      'ca.d.ok': 'The Workbench chat is ready on your subscription.',
      'ca.d.not-subscription': 'This login is not a Claude subscription: the chat stays off. Press «Switch account» and sign in with your subscription.',
      'ca.d.signed-out': 'You are not signed in: the chat stays off. Press «Sign in» and a browser window opens for you to enter with your own Claude account.',
      'ca.d.waiting': 'Finish signing in in the browser window that opened, then come back here.',
      'ca.d.missing': 'The Claude program is not on this machine. Download it from https://claude.ai/download, install it, then press «Check again».',
      'ca.d.error': 'The account state could not be read.', 'ca.d.nobridge': 'NJ-QA has not connected to its helper on this machine yet, so the account state cannot be read now. Wait a moment, or reopen NJ-QA.',
      'ca.steps': 'Sign-in steps', 'ca.step.1': 'Press “Sign in”', 'ca.step.2': 'Finish signing in in the browser', 'ca.step.3': 'The chat is ready', 'ca.adv': ':settings: Advanced', 'ca.adv.winget': 'To install from the command line: winget install Anthropic.ClaudeCode',
      'ca.signin': 'Sign in', 'ca.switch': 'Switch account', 'ca.signout': 'Sign out', 'ca.check': 'Check again',
      'ca.out.title': 'Sign out of Claude?', 'ca.out.body': 'The Workbench chat stops until you sign in again. Nothing of your work is deleted.',
      'ca.out.yes': 'Sign out', 'ca.out.no': 'Cancel', 'ca.out.done': 'Signed out.', 'ca.out.fail': 'Sign-out did not work.',
      'ca.in.started': 'A browser window opened: finish signing in there.', 'ca.in.fail': 'Could not start the sign-in.',
      'ca.h.title': 'Claude account (chat)', 'ca.h.ok': 'Signed in with the Claude subscription{plan}.', 'ca.h.not-subscription': 'Not a subscription: the chat is off.',
      'ca.h.signed-out': 'Signed out: the chat is off.', 'ca.h.waiting': 'Waiting for the sign-in to finish in the browser.', 'ca.h.missing': 'The claude program is not installed.',
      'ca.h.error': 'The state could not be read.', 'ca.h.none': 'Not checked yet.', 'ca.h.fix': 'Open Claude account',
      'ca.bar.ok': ':agent: Claude · {plan}', 'ca.bar.ok1': ':agent: Claude · subscription', 'ca.bar.bad': ':agent: Claude · :warn:', 'ca.bar.out': ':agent: Claude · :not-fixed:', 'ca.bar.wait': ':agent: Claude · :waiting:', 'ca.bar.aria': 'Claude account: open Settings'
    }
  });
})(window.NJQA);
