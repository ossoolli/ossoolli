# بوابة الدعوات المعزولة

مرشح للاختبار الداخلي فقط. لا يغيّر تطبيق Access ولا يتضمن ملفات ERP أو صفحات عامة أو أسماء عملاء. يتيح عرض معرّفات أول خمسين عقداً مسموحاً بها فقط، ولا ينفذ معاملات.

## حدود النشر

استخدم حسابات اختبار من example.invalid حصرًا. لا تسجيل ذاتي أو تسجيل عامل عبر الموقع. يلزم تزويد كل مدعو بعامل TOTP موثوق خارج البوابة وتثبيت معرّفه من مسؤول مستقل. اربط ORIGIN بالأصل الدقيق HTTPS وPUBLIC_KEY بمفتاح النشر لمشروع الاختبار وحده. ضع INVITES في مخزن أسرار العامل كمصفوفة سجلات id,email,role,scope,factor,until بمدة محدودة. لا تضع رموز المصادقة أو كلمات السر أو بذور TOTP في الدعوات. لا توجد مفاتيح إدارية. إزالة سجل الدعوة تمنع الطلب التالي. تُراجع العضوية داخل قاعدة البيانات في كل قراءة. حدود المعدل لكل موقع Cloudflare وليست حداً عالمياً.

لا تنشر قبل مراجعة جميع سياسات الجداول والدوال والتخزين ضد دخول AAL1 المباشر. local-only.sql جزء من اختبار مؤقت مع pilot-membership.sql ولا يغطي بقية واجهات المشروع. لا تطبقه على المشروع المشترك. يلزم فحص عضوية نشطة على الخادم مع إلغاء جلسات العضو عند سحب التكليف وتقييد الدعوة بالمحفظة. لا تضف موظفي الاستقبال حتى يُراجع مخطط 016 و017. لا تغيّر DNS أو إعدادات Access.

## الاختبار

Run the workflow's isolated GoTrue, PostgREST and PostgreSQL job. INVITE_TEST=1 selects a separate disposable database. Eight concurrent logins cover two owners, two tenants, finance, legal admin and a separate desk RPC account. Assertions cover cross-origin POST denial, throttling via a denied binding, extra role fields, direct AAL1 REST reads, AAL2 sign-in, lease isolation, invite removal, role mismatch, logout and replay. The original suite runs separately for recovery and desk. No production credentials. Wrangler dry-run validates bindings only.

Before any external test, verify the worker name is unused, account free tier and authorized script write scope. Test with a new synthetic invite and pinned verified factor. Confirm HTTPS, invalid and expired invitation denial, logout replay rejection and direct REST restrictions. Roll back by disabling this separate worker route, removing its invites and revoking test sessions. Keep the public login page unchanged.

019-staging.sql installs only the private desk data dependency, no lead role or submission grant. Empty staging only. Keep public signups disabled. Apply as a single transaction. 019-rollback.sql requires an empty pilot, expires all access by removing the pilot overlay only after cleanup and restores the previous live session check. Keep external routing disabled throughout rollback. Match invite actor, verified factor, scope, role and single workspace in ossoolli_preview.pilot_invites. Expire the database grant as well as removing the Worker invite. No production use.
