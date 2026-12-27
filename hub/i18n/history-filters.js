/* Strings of the History filters (dropdown buttons with a checklist, «الكل / لا شيء», the folded «＋ N», the calm empty line). */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'hf.project': 'المشروع', 'hf.all': 'الكل', 'hf.none': 'لا شيء', 'hf.some': '{n} من {m}',
      'hf.moreAria': '{n} فترات أخرى بلا تشغيلات',
      'hf.zero': 'بلا تشغيلات', 'hf.zeroToggle': '＋ {n} بلا تشغيلات',
      'hf.empty.none': 'لم تختر شيئاً في «{which}»، فلا يظهر أي تشغيل.',
      'hf.empty.by': 'لا يظهر تشغيل بسبب «{which}». أعد الاختيار ليعود ما أُخفي.',
      'hf.empty.all': 'لا تشغيلات تطابق هذه المرشحات معاً.',
      'hf.restore': 'أعد اختيار الكل'
    },
    en: {
      'hf.project': 'Project', 'hf.all': 'All', 'hf.none': 'None', 'hf.some': '{n} of {m}',
      'hf.moreAria': '{n} more periods with no runs',
      'hf.zero': 'No runs', 'hf.zeroToggle': '＋ {n} with no runs',
      'hf.empty.none': 'Nothing is chosen in “{which}”, so no run shows.',
      'hf.empty.by': 'No run shows because of “{which}”. Choose again to bring back what was hidden.',
      'hf.empty.all': 'No run matches these filters together.',
      'hf.restore': 'Restore all'
    }
  });
})(window.NJQA);
