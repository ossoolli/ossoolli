# أصولي (Osoolli)

موقع أصولي التعريفي لخدمة إدارة ما بعد التأجير في الأردن. مالك العقار هو من يختار المستأجر بنفسه؛ أصولي تعمل بعد ذلك وفق اتفاقية واضحة. أصولي ليست وسيطًا عقاريًا ولا منصة إعلانات.

- الموقع: <https://ossoolli.online>
- المستودع: <https://github.com/ossoolli/ossoolli>
- النشر: GitHub Pages من جذر `main`، مع النطاق `ossoolli.online`.
- هذه الشفرة موقع ثابت بـHTML وCSS وJavaScript عادي؛ لا توجد حزمة بناء أو خدمة خلفية ضمن المستودع.

> النصوص التجارية والمالية والقانونية المعتمدة مصدرها تعليمات صاحب المشروع. البنود القانونية والمالية المنشورة تحتاج مراجعة محامٍ قبل النشر أو الاعتماد. لا تعتبر أمثلة الواجهة حالات عميل أو ضمانًا لنتيجة.

## حقائق يجب الحفاظ عليها

- المالك يختار المستأجر بنفسه؛ أصولي لا تختار المستأجر ولا تتوسط في التأجير ولا تنشر إعلان العقار.
- لا رسوم مقدمة. العمولة المتفق عليها بين 8% و12% من الإيجار المحصّل فعلًا، بحسب نوع العقار وحجمه ونطاق الخدمة وما يتفق عليه الطرفان؛ تُثبت النسبة النهائية كتابةً قبل البدء وتُخصم قبل تحويل المتبقي للمالك. لا تعرض أمثلة بمبلغ العمولة بالدينار، واجعل أي مقارنة توعوية مشروطة وغير ضامنة لنتيجة.
- تنسق أصولي صياغة العقود والمطالبة والإخلاء عبر المحامين؛ وتتكفل ضمن الاتفاقية بمصاريف المحاكم وأتعاب المحاماة المتفق عليها دون دفعة مقدمة من المالك، مع السعي لاستردادها من المستأجر. لا تضمن نتيجة قضائية أو تحصيل الإيجار، وتخضع الإجراءات للاتفاقية والقانون ووقائع الملف. تحميل عمولة الخدمة على المستأجر اختياري ويتطلب موافقة موثقة.
- أصولي ليست جهة ضمان للإيجار أو تأمينًا عليه، ولا تضمن التحصيل. المرحلة الحالية تجربة محدودة.
- بيانات التواصل الثابتة: `+962 780 719 787` و`info@ossoolli.online`، والعنوان عمان، الأردن.
- لا تضف أرقامًا أو شهادات أو شعارات عملاء أو صور فريق أو أسماء محامين/شركات لم يعتمدها صاحب المشروع، ولا تقييمات أو `aggregateRating`.

## خريطة الصفحات

- [مسار المالك وسجل التطوير](docs/owner-journey.md) يوضح حدود الخدمة وفحوص المسارات والمهام التي تحتاج اعتمادًا.
- `apartment.html`، `building.html`، `commercial.html`، `arrears.html` صفحات تعريفية توجّه إلى النموذج مع اختيار موضوع قابل للتعديل.

- `index.html`: الصفحة الرئيسية، بمسار المالك ومثال الدفعة الجزئية والمقارنة والأسئلة الشائعة ونموذج التواصل.
- `owner.html` و`Osoolli-Owner.pdf` دليل المالك.
- `investors.html` و`Osoolli-Investor.pdf` مذكرة نموذج العمل. الحسابات افتراضية وفق الإصدار التأسيسي الأول. حدّث الكتيبين مع الصفحات عند تغيير الأرقام والنصوص. راجع الالتزامات المالية والقانونية قبل النشر. صورة العمارة المولدة في `assets/amman.webp` للتوضيح فقط.
- `about.html`: تعريف أصولي، المبادئ وحدود الخدمة، دون اسم مؤسس غير معتمد.
- `lawyers.html`: شبكة المحامين المعتمدين؛ لا أسماء أو أعداد غير معتمدة.
- `partners.html`: معلومات الشراكة دون أسماء شركاء مفترضة.
- `legal.html`: الشروط والتسعير وسياسة الخصوصية. يلزم عرض البنود على محامٍ قبل النشر.
- `login.html`: بوابتا المالك والمستأجر، وكلتاهما «قريبًا»؛ لا توجد مصادقة متصلة.
- `404.html`: صفحة خطأ مخصصة.
- `sitemap.xml` و`robots.txt`: فهرسة الصفحات.

المراسي الرئيسية في `index.html`: `#what-we-offer`, `#how-it-works`, `#what-we-cover`, `#pricing`, `#compare`, `#faq`, `#contact`, و`#contact-form`. حدّث الروابط الواردة عند تغيير أي معرّف.

## بنية الملفات

```text
.
├── index.html, about.html, lawyers.html, partners.html, legal.html, login.html, 404.html
├── style.css                 نظام التصميم والتجاوب والمظهرين
├── script.js                 التفاعلات والنموذج والتحليلات الاختيارية
├── site-config.js            إعدادات عامة فارغة افتراضيًا؛ لا أسرار
├── assets/
│   ├── fonts/                خطوط WOFF2 محلية ورخص OFL 1.1
│   ├── icons/                أيقونات SVG محلية
│   ├── og-image.jpg          صورة مشاركة 1200×630
│   └── favicon.*             الأيقونات وsite.webmanifest
├── tools/check-links.py      فحص الروابط والمراسي وSEO وJSON-LD وCSP
├── tools/check-budgets.py    فحص أحجام HTML/CSS/JS والصور والخطوط
├── .github/workflows/checks.yml
├── .lighthouserc.json
├── .htmlvalidate.json
├── logo-nav.png, logo-footer.png
├── CNAME                     نطاق GitHub Pages
└── google87c8e2ed448b8ea7.html ملف تحقق Search Console؛ لا تغيّره
```

ملفات توجيه أدوات الذكاء الاصطناعي في الجذر: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, ومجلدا `.claude/` و`.gemini/`. قواعد التجاهل: `.gitignore` و`.geminiignore`.

## التقنية والهوية

التزم بـHTML/CSS/JavaScript الأصليين؛ لا تضف framework أو bundler أو مدير حزم. الصفحة الأساسية عربية RTL (`lang="ar"`, `dir="rtl"`)، وتدعم العرض الضيق والمظهرين الفاتح والداكن. استخدم متغيرات `style.css`، تركيز لوحة مفاتيح ظاهرًا، أهداف لمس مناسبة، وعناصر دلالية. حركة الكشف تراعي `prefers-reduced-motion`.

الهوية اللونية الأساسية أزرق داكن `#1e3a5f`، والذهبي `#f59e0b` للتأكيد المحدود. الخطان Cairo للعناوين وTajawal للنصوص مستضافان محليًا بصيغة WOFF2 مع subset عربي/لاتيني و`font-display: swap`؛ لا تعِد Google Fonts CDN. ملفات الخط والرخص موجودة في `assets/fonts/`.

مصادر الخطوط والرخص الرسمية:
- [Cairo على Google Fonts](https://fonts.google.com/specimen/Cairo) — [ملفات Cairo ورخصته OFL على GitHub](https://github.com/google/fonts/tree/main/ofl/cairo).
- [Tajawal على Google Fonts](https://fonts.google.com/specimen/Tajawal) — [ملفات Tajawal ورخصته OFL على GitHub](https://github.com/google/fonts/tree/main/ofl/tajawal).

تتضمن الصفحات سياسة CSP داخل `<meta http-equiv="Content-Security-Policy">`. بيانات JSON-LD المضمنة مسموحة ببصمة SHA-256 خاصة بكل صفحة؛ يتحقق `tools/check-links.py` من صحة البصمة ومن عدم وجود `unsafe-inline`. الموارد الخارجية محصورة بالتحليلات الاختيارية ومحمية بـSRI في `script.js`.

## `site-config.js`

الملف إعدادات عامة للواجهة فقط:

```js
window.OSOOLLI_CONFIG = {
  lawyerPartners: [],
  supabase: { url: '', anonKey: '' },
  analytics: { provider: '', id: '' }
};
```

اترك القيمة فارغة ما لم يعتمدها صاحب المشروع. يجوز أن يكون `anonKey` مفتاح Supabase العام فقط؛ **لا تضع `service_role` أو أي سر في ملف عام**. الإعدادات الاختيارية الفارغة تبقي التكاملات والشركاء غير المعتمدين معطّلين؛ لا تضف أسماء أو بيانات تسجيل قبل اعتمادها.

## النموذج وSupabase وواتساب

يتحقق `script.js` من الاسم والهاتف الأردني (`07XXXXXXXX` أو `+9627XXXXXXXX`)، يدعم الأرقام العربية، ويتطلب الموافقة على سياسة الخصوصية. يتضمن النموذج honeypot، حدًا زمنيًا لمحاولات الإرسال، رسائل خطأ مرتبطة بالحقول، والتقاط `utm_source` و`utm_medium` و`utm_campaign`.

إذا ضُبطت `supabase.url` و`supabase.anonKey` بقيم حقيقية، يحاول النموذج إدراج الطلب في جدول `leads` عبر REST. لا تظهر رسالة النجاح إلا بعد استجابة إدراج ناجحة من Supabase. يجب على مالك المشروع إنشاء المخطط والجدول وضبط CORS وسياسات RLS بحيث يُسمح بالإدراج المطلوب فقط مع منع القراءة/التعديل غير المصرح به. لا يُعد وجود المفتاح العام بديلًا عن RLS، ولا نؤكد أن التكامل يعمل قبل اختباره فعليًا من الطرف إلى الطرف.

إذا غاب الإعداد أو فشل الإدراج، يعرض الموقع تنبيهًا بأن الطلب لم يُرسل وينشئ رسالة جاهزة بالاسم والهاتف وعدد الوحدات والموقع والملاحظات ثم يتيح للمستخدم فتح `https://wa.me/962780719787`. لا تُسجل بيانات النموذج في وحدة التحكم ولا تعرض «وصلنا طلبك» في هذا المسار.

التحليلات معطلة افتراضيًا. لا تُحمّل Plausible أو GoatCounter إلا بعد إدخال المزود والمعرّف في الإعدادات. أداة التتبع تتلقى أحداثًا عامة فقط ولا تتلقى قيم النموذج. راجع سياسة المزود قبل التفعيل؛ روابط توثيق Plausible: [السكريبت](https://plausible.io/docs/plausible-script) و[الأحداث المخصصة](https://plausible.io/docs/custom-event-goals).

سياسة الخصوصية تشرح الحقول والغرض منها ومسار واتساب وSupabase والتحليلات والتخزين المحلي، وتصرّح بأنه لا توجد مدة حذف آلية محددة في النسخة الحالية؛ على المالك تحديد مدة الاحتفاظ وآلية الحذف قبل تفعيل التخزين الفعلي.

## SEO والأصول

كل صفحة لها عنوان ووصف وcanonical وبيانات Open Graph وTwitter، إضافة إلى `lang="ar"` و`og:locale=ar_JO`. تحتوي الصفحات على Organization وWebPage، والرئيسية أيضًا على FAQPage. لا تضف تقييمات أو `aggregateRating`. صورة OG محلية بأبعاد 1200×630، كما توجد `favicon.ico` وSVG وApple touch icon وweb manifest و`theme-color`. يحتوي `sitemap.xml` على عناوين الموقع المنشور فقط.

## المعاينة والفحوص

من جذر المستودع شغّل خادمًا محليًا:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

ثم افتح `http://127.0.0.1:8000/`. أوامر الفحص اليدوي/المحلي:

```bash
node --check script.js
node --check site-config.js
node --check estimate.js
node --test tools/analytics.test.cjs
npx --yes html-validate@10.5.0 index.html about.html legal.html lawyers.html partners.html login.html 404.html owner.html investors.html apartment.html building.html commercial.html arrears.html
python3 tools/check-links.py
python3 tools/check-owner-paths.py
python3 tools/check-budgets.py
npx --yes @lhci/cli@0.14.0 autorun --config=.lighthouserc.json
```

تشغّل `.github/workflows/checks.yml` فحوص HTML والروابط والمراسي وJavaScript والميزانيات على Pull Request، ثم Lighthouse CI على النسخة المحمولة. حدود Lighthouse المضبوطة: الأداء ≥90، وإمكانية الوصول وأفضل الممارسات وSEO ≥95، وLCP ≤2.5 ثانية، وCLS ≤0.1. فحص الأحجام يضع 150 KiB حدًا لمجموع HTML/CSS/JS المضغوط لكل صفحة و120 KiB للصورة و150 KiB لمجموع الخطوط. INP مقياس ميداني لا تثبته معاينة Lighthouse المحلية وحدها.

للتأكد من عمل النموذج عند تعطل القياس، شغّل `python3 tools/check-lead-flow.py` في بيئة اختبار فيها Playwright وChromium. يقرأ الاختبار ملفات المشروع محليًا ويحظر الطلبات الخارجية. يمكن تحديد مسار المتصفح بمتغير `CHROME_PATH` وحفظ آثار اختبار اصطناعية باستخدام `--trace-dir` في مجلد خاص خارج المستودع. لا تُستخدم بيانات زوار. راجع [تفسير الأحداث وحدود الاختبار](docs/owner-journey.md#measurement).

ملف `.github/workflows/actions.lock` المولّد يربط إجراءات GitHub Actions بإصداراتها وبصمات commits. عند تعديل ملفات سير العمل، ثبّت إضافة GitHub الرسمية `github/gh-actions-lock` ثم شغّل `gh actions-lock` من جذر المستودع، وراجع التغييرات والزم ملف سير العمل وملف القفل معًا.

استبعد فحص HTML ملف `google87c8e2ed448b8ea7.html` عمدًا: يجب أن يبقى ملف تحقق Google كما أنشأه المزود. لا توثق نجاح Safari/iOS أو Chrome Android أو axe أو تشغيل Lighthouse إلا بعد تنفيذ ذلك الفحص وتسجيل نتيجته.

## Git والمراجعة والنشر

العمل الحالي على `feature/pro-redesign`، والوسم `v1-before-redesign` يحفظ النسخة الأصلية. أنشئ التزامات صغيرة وواضحة، ولا تستخدم `--force`. ادفع فرع المراجعة فقط وافتح Pull Request؛ لا تدمج PR ولا تدفع إلى `main` قبل موافقة صاحب المشروع واستيفاء معايير القبول. دفع `main` قد ينشر الموقع مباشرة عبر GitHub Pages.
