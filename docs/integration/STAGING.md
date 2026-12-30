# معاينة أصولي الخاصة

## اليوم، من لوحة Cloudflare

1. تأكد من حساب الاختبار المقصود ومن توافر Zero Trust وطريقة دخول صالحة. عند ظهور طلب شراء أو تغيير إعداد مشترك توقّف. لا تنشئ Worker من قالب أو عنواناً عاماً.
2. من Zero Trust → Access controls → Policies افحص وجود Ossoolli Preview Reviewers. إن لم توجد، اختر Add a policy ثم Allow، وInclude → Emails وحدد البريد المعتمد لمعتز فقط داخل اللوحة. لا تستخدم Everyone أو Bypass أو نطاق بريد كاملاً. احفظ السياسة مستقلة دون إسنادها لأي تطبيق قائم. راجع الاسم والمستفيد الواحد وصفر تطبيقات مرتبطة. عند وجود سياسة بالاسم نفسه ومضمون مختلف لا تعدّلها.
3. افحص Workers & Pages للتأكد من عدم تعارض اسم ossoolli-integration-preview مع خدمة قائمة. أبقِ workers.dev وPreview URLs معطّلين ولا تضف Routes أو Custom Domains. لا يلزم MCP لهذه المراجعة. في GitHub يمكن إعداد بيئة isolated-preview بمراجع إلزامي ومنع الموافقة الذاتية وقصر النشر على فرع الدمج. اترك متغيرَي التفعيل غير مضبوطين. لا تضف أسراراً الآن.

## لاحقاً، بعد اعتماد بيئة منفصلة

1. أنشئ مشروع Supabase اختبارياً فارغاً فقط. عطّل التسجيل العام وراجع ونفّذ 001 ثم 002 ثم 003 من apps/erp/database. اختبر مستخدمين صناعيين منفصلين وعضويات preview_accounts. تأكد أن حاوية ossoolli-preview خاصة ولا تسمح بالقراءة المجهولة أو رفع الملفات من العميل. لا تنقل مستندات المقر أو بيانات إنتاج. يتطلب drafts.json اعتماداً مستقلاً. بيانات العقود في Worker ما زالت محاكاة.
2. بعد اعتماد اسم مضيف اختبار معزول، جهز Zero Trust → Access controls → Applications → Add an application → Self-hosted على المضيف المحدد لكل المسارات. اربط سياسة المراجعين وحدها وسجّل قيمة AUD. راجع نتيجة Policy tester للمستخدم المسموح ومستخدم آخر مرفوض. لا تربط أي مسار بالـWorker قبل التحقق. لا تغيّر DNS في هذه المرحلة.
3. للنشر المعتمد فقط، جهز في GitHub Environment isolated-preview سرّي PREVIEW_CF_ACCOUNT_ID وPREVIEW_CF_API_TOKEN لحساب الاختبار المحصور بإدارة Worker دون DNS. في متغيرات المستودع عيّن PREVIEW_APPROVED_SHA إلى SHA الكامل المدقّق قبل دفعه للفرع وENABLE_ISOLATED_PREVIEW إلى approved لمرة واحدة. تحقق من SHA في طلب المراجعة. يلزم نجاح اختبارات الموقع وLighthouse والمعاينة وموافقة المراجع. أزل المتغيرين فور انتهاء المحاولة. لا تعدّل main أو Pages.
4. أول رفع يكون بلا مسار. من Workers & Pages → ossoolli-integration-preview → Settings → Variables and Secrets اضبط PREVIEW_ORIGIN لأصل الاختبار HTTPS، وACCESS_ISSUER لأصل فريق Access مثل https://team.cloudflareaccess.com بلا شرطة نهائية، وACCESS_AUD لتطبيق المعاينة، وSUPABASE_URL لمشروع الاختبار. أدخل SUPABASE_PUBLISHABLE_KEY في خانة Secret داخل اللوحة. لا تستخدم service_role أو مفاتيح الإنتاج. لا ترسل القيم بالمحادثة. راجع بقاء العناوين العامة معطلة بعد كل نشر.
5. الربط الشبكي يحتاج موافقة منفصلة. بعد الربط اختبر من نافذة خاصة أن Access يحجب حتى الجذر والأصول، وأن الزائر غير المسموح لا يحصل على محتوى. بعد Access يجب أن يظل /api/me محجوباً حتى تسجيل دخول Supabase. اختبر رفض ملف الحساب الآخر ورفض السياسات لغير الإدارة والقانون والخروج. لا تعتبر الاختبارات المحلية إثباتاً لهذه الخطوات.

## الرجوع

قبل الربط احذف فقط السياسة الجديدة بعد التأكد من عدم إسنادها لأي تطبيق. بعد الربط أوقف النشر وأزل مسار الاختبار المعتمد أولاً مع إبقاء Access، وتحقق من توقف الوصول، ثم استعد نسخة Worker سابقة محمية أو اتركه بلا مسار. لا تحذف Access قبل فصل المسار. ألغِ اعتماد النشر التجريبي عند الحاجة. لا تسقط جداول ولا تعدّل نطاق الإنتاج.

[إدارة سياسات Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/policy-management/) · [التحقق من التوقيع](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [إعداد Worker](https://developers.cloudflare.com/workers/configuration/environment-variables/)
