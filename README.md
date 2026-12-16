# Legend Launcher

شريط بحث سريع لويندوز من عائلة Legend Code. تضغط الاختصار، تكتب، وEnter يفتح.

**النسخة 0.1** فيها: البرامج المثبتة، والملفات والمجلدات، ومشاريع Legend Code.
الأوامر والحاسبة والإضافات تجي في نسخ لاحقة.

## الاستخدام

| المفتاح | وش يسوي |
|---|---|
| `Alt+Space` | يفتح ويقفل الشريط (إذا كان محجوز يصير `Ctrl+Alt+Space`) |
| `↑` `↓` | تتنقل بين النتائج |
| `Enter` | يفتح العنصر المختار |
| `Shift+Enter` | يفتح المجلد اللي فيه العنصر |
| `Esc` | يمسح النص، والضغطة الثانية تقفل الشريط |

إذا كان الشريط فاضي يطلع لك آخر شي فتحته. وكل ما تفتح شي يتعلّم: لو كتبت "ch" واخترت Chrome، المرة الجاية يطلع Chrome أول نتيجة.

## الإعدادات

من أيقونة الشريط تحت ← **الإعدادات…**. يفتح لك الملف
`%APPDATA%\Legend Launcher\settings.json`، وأي تعديل تحفظه ينطبق على طول بدون ما تعيد تشغيل البرنامج.

```jsonc
{
  "hotkey": "Alt+Space",
  "maxResults": 8,
  "launchOnStartup": true,
  "reindexMinutes": 30,
  "apps":  { "includeStoreApps": true, "extraFolders": [] },
  "files": {
    "roots": ["%USERPROFILE%\\Desktop", "%USERPROFILE%\\Documents", "%USERPROFILE%\\Downloads"],
    "maxDepth": 5, "maxItems": 50000, "includeFolders": true, "includeHidden": false,
    "excludeNames": ["node_modules", ".git", "..."], "excludeExtensions": [".tmp", "..."]
  },
  "legendCode": {
    "executable": "",
    "projectRoots": ["%USERPROFILE%\\Projects", "%USERPROFILE%\\LegendCode\\Projects"],
    "recentProjectsFile": ""
  }
}
```

### مشاريع Legend Code

- **`executable`**: مسار `Legend Code.exe`. إذا تركته فاضي، يدوّره البرنامج بنفسه: أول شي في اختصارات قائمة ابدأ، وبعدها في
  `%LOCALAPPDATA%\Programs\Legend Code\` و`Program Files`.
- **`projectRoots`**: كل مجلد فرعي مباشر داخل هذي المجلدات ينحسب مشروع، ويفتح في Legend Code.
- **`recentProjectsFile`** (اختياري): ملف JSON فيه المشاريع الأخيرة، إما مصفوفة مسارات أو مصفوفة `{ "name", "path" }`.

إذا ما لقى البرنامج Legend Code، يفتح لك مجلد المشروع في المستكشف ويطلّع لك تنبيه.

## من وين يجيب النتائج

- **البرامج**: اختصارات قائمة ابدأ (لكل المستخدمين وللمستخدم الحالي)، وتطبيقات المتجر عن طريق `Get-StartApps`. يتجاهل روابط إلغاء التثبيت والمساعدة.
- **الملفات**: يمشي على المجلدات اللي في `files.roots` بحدود العمق والعدد اللي محددها، وما يدخل الاختصارات الرمزية (junctions).
- **البحث**: يفهم الكتابة التقريبية (`vsc` يطلع Visual Studio Code، و`chrm` يطلع Chrome)، والعربي بدون ما يفرق بين أ/إ/آ/ا، ولا ة/ه، ولا ى/ي، ويتجاهل التشكيل.

الفهرس ينحفظ على الجهاز، فأول بحث بعد التشغيل يطلع على طول، والتحديث يصير بالخلفية.

## التطوير

```bash
npm install
npm start          # تشغيل وقت التطوير
npm test           # الاختبارات
npm run dist       # على ويندوز: يطلع Setup.exe وPortable.exe في مجلد dist
```

> ملاحظة: بناء `Setup.exe` يحتاج تشغيل NSIS على ويندوز (أو Wine سليم). نسخة Portable والـ zip ينبنون من لينكس عادي:
> `npx electron-builder --win portable zip --x64`
