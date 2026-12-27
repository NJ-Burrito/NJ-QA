/* Strings of the in-app folder picker (js/components/folder-picker.js) and of the bridge notices. Plain words. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'pk.title.data': 'اختر مجلد البيانات', 'pk.title.updates-folder': 'اختر مجلد التحديثات', 'pk.title.update-package': 'اختر حزمة التحديث',
      'pk.title.image': 'اختر صورة', 'pk.title.export': 'اختر أين تحفظ النسخة المصدَّرة', 'pk.title.folder': 'اختر مجلداً',
      'pk.hint.data': 'اختر «بياناتي»، أو المجلد NJ-QA-data. مجلد الأداة نفسها ليس مجلد البيانات.',
      'pk.hint.update-package': 'اختر ملف ‎.zip‎ أو ‎.7z‎ أرسله لك نادر، أو المجلد المفكوك منه.',
      'pk.hint.updates-folder': 'اختر المجلد الذي تصلك فيه ملفات التحديث.', 'pk.hint.image': 'اختر صورة ‎.png‎ أو ‎.jpg‎ أو ‎.webp‎.', 'pk.hint.export': 'اختر المجلد الذي تحفظ فيه الملف، ثم «اختر». يبدأ هنا من آخر مجلد اخترته.', 'pk.hint.folder': '',
      'pk.places': 'أماكن', 'pk.place.mydata': 'بياناتي', 'pk.place.desktop': 'سطح المكتب', 'pk.place.downloads': 'التنزيلات', 'pk.place.documents': 'المستندات',
      'pk.place.pictures': 'الصور', 'pk.place.home': 'مجلد المستخدم', 'pk.place.drive': 'قرص',
      'pk.crumbs': 'المسار', 'pk.pc': 'هذا الجهاز', 'pk.up': 'مجلد أعلى', 'pk.path': 'اكتب مساراً', 'pk.go': 'اذهب',
      'pk.list': 'محتوى المجلد', 'pk.empty': 'لا مجلدات هنا.', 'pk.emptyFiles': 'لا مجلدات ولا ملفات من النوع المطلوب هنا.', 'pk.truncated': 'القائمة طويلة: أظهرت أول ٣٠٠٠ عنصر.',
      'pk.new': 'مجلد جديد', 'pk.new.name': 'اسم المجلد الجديد', 'pk.new.make': 'أنشئ', 'pk.new.cancel': 'ألغِ',
      'pk.selected': 'المحدد', 'pk.choose': 'اختر', 'pk.cancel': 'إلغاء', 'pk.close': 'إغلاق',
      'pk.role.data': 'بيانات', 'pk.role.tool': 'مجلد الأداة', 'pk.role.package': 'حزمة تحديث',
      'bridge.down.short': 'الجسر متوقف: لا يمكن اختيار مجلد الآن.',
      'bridge.down.long': 'الجسر (الذي يقرأ المجلدات ويكتب فيها) متوقف الآن. افتح NJ-QA من أيقونته مرة أخرى.',
      'banner.bridgeDown': 'الجسر متوقف: القراءة الحية تعمل، أما الحفظ في الملفات فينتظر. افتح NJ-QA من أيقونته.',
      'h.bridge': 'الجسر (المجلدات والمساعد)', 'h.bridge.ok': 'يعمل: قراءة المجلدات وكتابتها بلا أذونات.', 'h.bridge.warn': 'متوقف: القراءة الحية تعمل، والحفظ في الملفات ينتظر.', 'h.bridge.none': 'لم يبدأ بعد.',
      'h.bridge.fix': 'أعد المحاولة', 'path.change': 'غيّر مجلد البيانات',
      'path.icons.title': ':folder: أيقونات المجلدات', 'path.icons.desc': 'أيقونات مجلدات الأداة ومجلد البيانات. يضعها التثبيت والتحديث تلقائياً؛ وبعد «استعادة الافتراضي» يتركانها على شكل ويندوز حتى تضغط «تطبيق الأيقونات».',
      'path.icons': ':folder: تطبيق الأيقونات', 'path.icons.ok': ':done: وُضعت أيقونات المجلدات', 'path.icons.fail': ':not-fixed: تعذّر وضع أيقونات المجلدات: افتح NJ-QA من أيقونته ثم أعد المحاولة',
      'path.icons.reset': ':undo: استعادة الافتراضي', 'path.icons.reset.ok': ':done: عادت مجلدات الأداة والبيانات إلى أيقونات ويندوز الافتراضية', 'path.icons.reset.fail': ':not-fixed: تعذّرت استعادة الأيقونات الافتراضية: افتح NJ-QA من أيقونته ثم أعد المحاولة'
    },
    en: {
      'pk.title.data': 'Choose the data folder', 'pk.title.updates-folder': 'Choose the updates folder', 'pk.title.update-package': 'Choose the update package',
      'pk.title.image': 'Choose a picture', 'pk.title.export': 'Choose where to save the exported version', 'pk.title.folder': 'Choose a folder',
      'pk.hint.data': 'Choose “بياناتي” or the NJ-QA-data folder. The tool folder itself is not the data folder.',
      'pk.hint.update-package': 'Choose the .zip or .7z the owner sent you, or the folder unpacked from it.',
      'pk.hint.updates-folder': 'Choose the folder where update files arrive.', 'pk.hint.image': 'Choose a .png, .jpg or .webp picture.', 'pk.hint.export': 'Choose the folder to save the file in, then “Choose”. It starts in the folder you chose last time.', 'pk.hint.folder': '',
      'pk.places': 'Places', 'pk.place.mydata': 'بياناتي', 'pk.place.desktop': 'Desktop', 'pk.place.downloads': 'Downloads', 'pk.place.documents': 'Documents',
      'pk.place.pictures': 'Pictures', 'pk.place.home': 'User folder', 'pk.place.drive': 'Drive',
      'pk.crumbs': 'Path', 'pk.pc': 'This PC', 'pk.up': 'Up one folder', 'pk.path': 'Type a path', 'pk.go': 'Go',
      'pk.list': 'Folder contents', 'pk.empty': 'No folders here.', 'pk.emptyFiles': 'No folders or files of the wanted type here.', 'pk.truncated': 'A long list: showing the first 3000 items.',
      'pk.new': 'New folder', 'pk.new.name': 'Name of the new folder', 'pk.new.make': 'Create', 'pk.new.cancel': 'Cancel',
      'pk.selected': 'Selected', 'pk.choose': 'Choose', 'pk.cancel': 'Cancel', 'pk.close': 'Close',
      'pk.role.data': 'data', 'pk.role.tool': 'tool folder', 'pk.role.package': 'update package',
      'bridge.down.short': 'The bridge is not running: a folder cannot be chosen now.',
      'bridge.down.long': 'The bridge (which reads and writes the folders) is not running. Open NJ-QA from its icon again.',
      'banner.bridgeDown': 'The bridge is not running: live data still updates, but saving to files waits. Open NJ-QA from its icon.',
      'h.bridge': 'Bridge (folders and helper)', 'h.bridge.ok': 'Running: folders are read and written with no permission prompts.', 'h.bridge.warn': 'Not running: live data still updates, saving to files waits.', 'h.bridge.none': 'Not started yet.',
      'h.bridge.fix': 'Try again', 'path.change': 'Change the data folder',
      'path.icons.title': ':folder: Folder icons', 'path.icons.desc': 'The icons on the tool folders and the data folder. Setup and updates apply them automatically; after “Restore default” they leave the Windows look alone until you press “Apply icons”.',
      'path.icons': ':folder: Apply icons', 'path.icons.ok': ':done: Folder icons applied', 'path.icons.fail': ':not-fixed: Could not apply the folder icons: open NJ-QA from its icon and try again',
      'path.icons.reset': ':undo: Restore default', 'path.icons.reset.ok': ':done: The tool and data folders are back to the default Windows icons', 'path.icons.reset.fail': ':not-fixed: Could not restore the default icons: open NJ-QA from its icon and try again'
    }
  });
})(window.NJQA);
