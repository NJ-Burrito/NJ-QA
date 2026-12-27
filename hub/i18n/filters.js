/* Strings of the shared filters (components/filter-chips.js, filter-bar.js): All / None per cluster, the dropdown value words, the «＋ N» button, the
   «nothing matches, because of X» line. «flt.all» already lives in i18n/organize.js. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'flt.noneBtn': 'لا شيء', 'flt.val.all': 'الكل', 'flt.val.none': 'لا شيء', 'flt.val.some': '{n} من {total}',
      'flt.more.sr': 'إظهار {n} خيارات فارغة من {label}', 'flt.moreW': 'أخرى', 'flt.noneChosen': 'لا شيء مختار',
      'flt.noneBy': 'لا شيء هنا يطابق التصفية بسبب: {which}'
    },
    en: {
      'flt.noneBtn': 'None', 'flt.val.all': 'All', 'flt.val.none': 'None', 'flt.val.some': '{n} of {total}',
      'flt.more.sr': 'Show {n} empty options of {label}', 'flt.moreW': 'more', 'flt.noneChosen': 'none chosen',
      'flt.noneBy': 'Nothing here matches because of: {which}'
    }
  });
})(window.NJQA);
