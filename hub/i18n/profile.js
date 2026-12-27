/* Profile strings, and the lines that address the user by name ("<key>.named" variants take {name}). */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'tab.profile': 'الملف الشخصي',
      'pf.title': 'الملف الشخصي',
      'pf.welcome.title': 'أهلاً بك في NJ-QA',
      'pf.welcome.body': 'اكتب اسمك كما تحب أن تراه، بالعربية وبالإنجليزية، وأضف صورة إن شئت. تخاطبك الأداة ووكلاؤها بهذا الاسم.',
      'pf.state.saved': 'محفوظ · آخر تعديل {at}', 'pf.state.new': 'لا يوجد ملف شخصي بعد', 'pf.state.noFolder': 'يُحفظ ملفك على هذا الجهاز، ويُنسخ إلى مجلد البيانات حين تربطه',
      'pf.names': 'الاسم المعروض', 'pf.nameAr': 'الاسم بالعربية', 'pf.nameAr.hint': 'يظهر في الواجهة العربية. يمكن أن يحوي رموزاً، مثل «نادر :flask:».',
      'pf.nameEn': 'الاسم بالإنجليزية', 'pf.nameEn.hint': 'يظهر في الواجهة الإنجليزية، مثل "the owner :bolt:".',
      'pf.photo': 'الصورة', 'pf.photo.hint': 'اختيارية. تُقص دائرةً من وسطها بحجم 256 بكسل. بدونها تظهر الأحرف الأولى.',
      'pf.photoPick': 'اختر صورة', 'pf.photoRemove': 'احذف الصورة', 'pf.photoBad': 'تعذّر فتح هذا الملف كصورة.',
      'pf.noName': 'بلا اسم بعد', 'pf.save': 'احفظ', 'pf.unsaved': 'تغييرات غير محفوظة', 'pf.why.clean': 'لا شيء لحفظه بعد: غيّر الاسم أو الصورة أولاً', 'pf.why.name': 'اكتب اسماً بالعربية أو بالإنجليزية أولاً',
      'pf.saved': 'حُفظ ملفك الشخصي.', 'pf.saved.named': 'حُفظ ملفك الشخصي يا {name}.',
      'pf.where': 'أين يُحفظ', 'pf.where.body': 'على هذا الجهاز أولاً، ثم في مجلد بياناتك (NJ-QA-data\\profile.json) حين يكون مربوطاً، لا في مجلد الأداة، فلا يُشارك عند ضغط المجلد. يقرؤه وكلاؤك عبر MCP ليخاطبوك باسمك.',
      'needs.title.named': 'يا {name}، يحتاجك الوكيل',
      'dec.by': 'بقرار {name}',
      'rv.hi.named': '{name}، هذه القرارات بانتظارك في هذه الخدمة.'
    },
    en: {
      'tab.profile': 'Profile',
      'pf.title': 'Profile',
      'pf.welcome.title': 'Welcome to NJ-QA',
      'pf.welcome.body': 'Write your name the way you like to see it, in Arabic and in English, and add a photo if you want. The hub and its agents address you by it.',
      'pf.state.saved': 'Saved · last changed {at}', 'pf.state.new': 'No profile yet', 'pf.state.noFolder': 'Your profile is saved on this machine and copied into the data folder once you connect it',
      'pf.names': 'Display name', 'pf.nameAr': 'Name in Arabic', 'pf.nameAr.hint': 'Shown in the Arabic interface. Symbols are fine, e.g. «نادر :flask:».',
      'pf.nameEn': 'Name in English', 'pf.nameEn.hint': 'Shown in the English interface, e.g. "the owner :bolt:".',
      'pf.photo': 'Photo', 'pf.photo.hint': 'Optional. Cropped to a circle from the centre, 256 px. Without one, your initials show.',
      'pf.photoPick': 'Choose a photo', 'pf.photoRemove': 'Remove photo', 'pf.photoBad': 'That file could not be opened as an image.',
      'pf.noName': 'No name yet', 'pf.save': 'Save', 'pf.unsaved': 'Unsaved changes', 'pf.why.clean': 'Nothing to save yet: change a name or the photo first', 'pf.why.name': 'Type a name in Arabic or English first',
      'pf.saved': 'Profile saved.', 'pf.saved.named': 'Profile saved, {name}.',
      'pf.where': 'Where it is kept', 'pf.where.body': 'On this machine first, then in your data folder (NJ-QA-data\\profile.json) once it is connected; never in the tool folder, so it is not shared when the folder is zipped. Your agents read it through MCP to address you by name.',
      'needs.title.named': '{name}, the agent needs you',
      'dec.by': 'by {name}',
      'rv.hi.named': '{name}, these decisions are waiting for you in this service.'
    }
  });
})(window.NJQA);
