(() => {
  'use strict';

  const config = window.OSOOLLI_CONFIG || {};


  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const button = document.getElementById('theme-toggle');
    if (button) {
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      button.setAttribute('aria-label', theme === 'dark' ? 'التبديل إلى المظهر الفاتح' : 'التبديل إلى المظهر الداكن');
    }
  }

  function initTheme() {
    let saved = '';
    try { saved = localStorage.getItem('ossoolli-theme') || ''; } catch (_) { /* Storage may be disabled. */ }
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setTheme(saved === 'dark' || (!saved && systemDark) ? 'dark' : 'light');
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    button.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      setTheme(next);
      try { localStorage.setItem('ossoolli-theme', next); } catch (_) { /* Preference is optional. */ }
    });
  }

  function initNavigation() {
    const toggle = document.getElementById('menu-toggle');
    const nav = document.getElementById('primary-nav');
    if (toggle && nav) {
      const close = () => {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'فتح القائمة');
      };
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        nav.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
      });
      nav.querySelectorAll('a').forEach(link => link.addEventListener('click', close));
      document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
      window.addEventListener('resize', () => { if (window.innerWidth > 950) close(); });
    }

  }

  // Only fixed event labels may cross the optional analytics boundary.
  const events = new Set([
    'owner_path', 'yield_open', 'form_start', 'draft_ready',
    'draft_whatsapp_click', 'whatsapp_click', 'lead_success'
  ]);

  function track(eventName) {
    const analytics = config.analytics || {};
    if (!analytics.provider || !analytics.id || !events.has(eventName)) return;
    const provider = String(analytics.provider).toLowerCase();
    try {
      let result;
      if (provider === 'plausible' && typeof window.plausible === 'function') {
        result = window.plausible(eventName);
      } else if (provider === 'goatcounter') {
        // An arbitrary URL (including a missing page) may contain private text.
        result = window.goatcounter?.count?.({ path: '/events/' + eventName, title: eventName, event: true });
      }
      result?.catch?.(() => {});
    } catch {
      // Analytics failures must never change the outcome of a lead submission.
    }
  }
  window.ossoolliTrack = track;

  function initAnalytics() {
    if (document.querySelector('link[rel="canonical"]')?.href.endsWith('/404.html')) return;
    const analytics = config.analytics || {};
    if (!analytics.provider || !analytics.id) return;
    const provider = String(analytics.provider).toLowerCase();
    if (provider === 'plausible') {
      window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments); };
      const script = document.createElement('script');
      script.src = 'https://plausible.io/js/script.js';
      script.defer = true;
      script.dataset.domain = String(analytics.id);
      script.integrity = 'sha384-FngXdXMeW7jjgrbvNvz+lmofNEZZfDp84WJqbn9kw3wjicw+Trz4SzAs48AlZE/x';
      script.crossOrigin = 'anonymous';
      script.onerror = () => console.warn('Plausible analytics could not be loaded.');
      document.head.appendChild(script);
    } else if (provider === 'goatcounter') {
      const script = document.createElement('script');
      script.src = 'https://gc.zgo.at/count.v5.js';
      script.async = true;
      script.dataset.goatcounter = `https://${encodeURIComponent(String(analytics.id))}.goatcounter.com/count`;
      script.integrity = 'sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ';
      script.crossOrigin = 'anonymous';
      script.onerror = () => console.warn('GoatCounter analytics could not be loaded.');
      document.head.appendChild(script);
    }
  }

  function toWesternDigits(value) {
    return value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) >= 0x06f0 ? digit.charCodeAt(0) - 0x06f0 : digit.charCodeAt(0) - 0x0660));
  }

  function validJordanPhone(value) {
    const normalized = toWesternDigits(value).replace(/[\s()-]/g, '');
    return /^(07\d{8}|\+9627\d{8})$/.test(normalized);
  }

  function setStatus(status, message, type = '') {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('is-error', type === 'error');
    status.classList.toggle('is-success', type === 'success');
  }

  function setFieldError(id, message) {
    const field = document.getElementById(id);
    const error = document.getElementById(`${id}-error`);
    if (field) {
      field.setCustomValidity(message);
      if (message) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
    if (error) error.textContent = message;
  }

  function initContactForm() {
    const form = document.getElementById('contact-form');
    if (!form) return;
    const button = document.getElementById('form-submit');

    const status = document.getElementById('form-status');
    const fallback = document.getElementById('whatsapp-fallback');
    const kind = form.elements.namedItem('request-kind');
    const callWindow = document.getElementById('call-window');
    const callTime = document.getElementById('call-time');
    const syncCall = () => {
      const requested = kind?.value === 'call';
      if (callWindow) callWindow.hidden = !requested;
      if (callTime) callTime.disabled = !requested;
    };
    kind?.addEventListener('input', syncCall);
    window.addEventListener('pageshow', syncCall);

    syncCall();
    const chooseTopic = topic => {
      if (!kind || !topic || !Array.from(kind.options).some(option => option.value === topic)) return;
      kind.value = topic;
      kind.dispatchEvent(new Event('input', { bubbles: true }));
    };
    if (kind && !kind.value) chooseTopic(new URLSearchParams(location.search).get('topic'));
    document.querySelectorAll('[data-topic]').forEach(link => {
      link.addEventListener('click', () => chooseTopic(link.dataset.topic));
    });

    let submitting = false;
    let revision = 0;
    let requestKey;
    let startTracked = false;
    const consent = form.elements.namedItem('privacy-consent');
    const syncButton = () => { button.disabled = submitting || !consent.checked; };
    const clearDraft = () => {
      fallback.hidden = true;
      fallback.removeAttribute('href');
    };
    const enabled = config.intake === true && typeof window.freshLeadChallenge === 'function';
    if (enabled) {
      button.textContent = 'حفظ طلب التواصل';
      document.getElementById('contact-mode').textContent = 'يُحفظ الاسم والهاتف ونوع الطلب فقط. التفاصيل الإضافية مخصصة لخيار واتساب اليدوي.';
    }
    syncButton();
    form.addEventListener('input', event => {
      if (!startTracked && event.isTrusted && event.target.name !== 'website') {
        startTracked = true;
        track('form_start');
      }
    });
    form.addEventListener('reset', () => {
      revision++;
      requestKey = null;
      startTracked = false;
      clearDraft();
      if (!submitting) setStatus(status, '');
      queueMicrotask(() => { syncCall(); syncButton(); });
    });

    const getFormData = () => {
      const data = new FormData(form);

      return {
        name: String(data.get('name') || '').trim(),
        phone: String(data.get('phone') || '').trim(),
        units: toWesternDigits(String(data.get('units') || '').trim()),
        location: String(data.get('location') || '').trim(),
        notes: [
          kind?.value ? kind.selectedOptions[0].textContent : '',
          kind?.value === 'call' && callTime?.value ? callTime.selectedOptions[0].textContent + ' بتوقيت الأردن' : '',
          String(data.get('notes') || '').trim()
        ].filter(Boolean).join(' — '),
        privacy_consent: data.get('privacy-consent') === 'on',
      };
    };

    const showFallback = (data, message = 'طلبك جاهز ولم يُرسل بعد. افتح واتساب لمراجعة التفاصيل وإرسالها.') => {
      const lines = [
        'مرحبًا، أرغب بالاستفسار عن خدمة أصولي.',
        `الاسم: ${data.name}`,
        `رقم الهاتف: ${data.phone}`,
        `عدد الوحدات: ${data.units || 'غير محدد'}`,
        `موقع العقار: ${data.location || 'غير محدد'}`,
        `ملاحظات: ${data.notes || 'لا توجد'}`
      ];
      const url = `https://wa.me/962780719787?text=${encodeURIComponent(lines.join('\n'))}`;
      setStatus(status, message);
      if (fallback) {
        fallback.href = url;
        fallback.target = "_blank"; fallback.rel = "noopener noreferrer";
        fallback.hidden = false;
      }
      fallback?.focus();
      track('draft_ready');
    };

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submitting) {
        setStatus(status, 'يرجى الانتظار لحظات قبل إعادة المحاولة.', 'error');
        return;
      }
      const data = getFormData();
      const honeypot = form.querySelector('[name="website"]');
      if (honeypot && honeypot.value.trim()) return;

      const nameField = form.elements.namedItem('name');
      const phoneField = form.elements.namedItem('phone');
      const consentField = form.elements.namedItem('privacy-consent');
      if (!data.name) {
        setFieldError('name', 'يرجى إدخال الاسم.');
        nameField.reportValidity();
        nameField.focus();
        setStatus(status, 'يرجى إدخال الاسم.', 'error');
        return;
      }
      setFieldError('name', '');
      if (!validJordanPhone(data.phone)) {
        setFieldError('phone', 'أدخل رقمًا أردنيًا بصيغة 07XXXXXXXX أو +9627XXXXXXXX.');
        phoneField.reportValidity();
        phoneField.focus();
        setStatus(status, 'أدخل رقمًا أردنيًا بصيغة 07XXXXXXXX أو +9627XXXXXXXX.', 'error');
        return;
      }
      setFieldError('phone', '');
      if (data.units && (!/^[0-9]+$/.test(data.units) || !Number.isSafeInteger(Number(data.units)) || Number(data.units) < 1)) {
        const unitsField = form.elements.namedItem('units');
        setFieldError('units', 'أدخل عددًا صحيحًا أكبر من صفر، مثل ٣، أو اترك الحقل فارغًا.');
        unitsField.reportValidity();
        unitsField.focus();
        setStatus(status, 'أدخل عددًا صحيحًا أكبر من صفر، مثل ٣، أو اترك الحقل فارغًا.', 'error');
        return;
      }
      setFieldError('units', '');
      if (!data.privacy_consent) {
        setFieldError('privacy-consent', 'للمتابعة، حدّد مربع الموافقة بعد الاطلاع على سياسة الخصوصية.');
        consentField.reportValidity();
        consentField.focus();
        setStatus(status, 'للمتابعة، حدّد مربع الموافقة بعد الاطلاع على سياسة الخصوصية.', 'error');
        return;
      }
      if (!form.reportValidity()) return;

      clearDraft();
      if (!enabled) {
        showFallback(data);
        return;
      }
      const sentRevision = revision;
      const need = ['apartment','building','commercial','call'].includes(kind.value) ? kind.value : kind.value ? 'other' : '';
      submitting = true;
      syncButton();
      setStatus(status, 'جارٍ التحقق من الطلب…');
      try {
        requestKey ||= crypto.randomUUID();
        const turnstileToken = await window.freshLeadChallenge('lead');
        if (sentRevision !== revision || !consent.checked) {
          setStatus(status, 'تغيّرت البيانات قبل الإرسال. لم يُرسل الطلب.');
          return;
        }
        if (!turnstileToken) throw new Error();
        const response = await fetch('/api/leads', {
          method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(15000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key:requestKey, name:data.name, phone:data.phone, need,
            website:'', consent:data.privacy_consent, notice:'public-v1', turnstileToken })
        });
        if (response.status !== 201) throw new Error();
        const { reference } = await response.json();
        if (typeof reference !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(reference)) throw new Error();
        if (sentRevision !== revision) {
          setStatus(status, 'حُفظ الطلب السابق. لم تُرسل التعديلات الجديدة. المرجع ' + reference);
          track('lead_success');
          return;
        }
        setStatus(status, 'تم حفظ طلبك بنجاح. المرجع ' + reference, 'success');
        form.reset();
        setFieldError('name', '');
        setFieldError('phone', '');
        startTracked = false;
        track('lead_success');
      } catch (_) {
        if (sentRevision === revision) showFallback(data, 'لم نتمكن من تأكيد حفظ الطلب. راجع التفاصيل قبل التواصل عبر واتساب.');
        else setStatus(status, 'لم يتأكد حفظ الطلب السابق. راجع التعديلات قبل المحاولة مجددًا.', 'error');
      } finally {
        submitting = false;
        syncButton();
      }
    });

    form.querySelectorAll('input,textarea,select').forEach(field => {
      field.addEventListener('input', () => {
        revision += 1;
        clearDraft();
        if (['name','phone','request-kind'].includes(field.name)) requestKey = null;
        syncButton();
        if (!submitting) setStatus(status, '');
        if (field.id === 'name' || field.id === 'phone' || field.id === 'units' || field.id === 'privacy-consent') setFieldError(field.id, '');
        else field.setCustomValidity('');
      });
    });
  }

  function initWhatsAppTracking() {
    document.querySelectorAll('[data-track="whatsapp"]').forEach(link => {
      link.addEventListener('click', () => track('whatsapp_click'));
    });
  }

  function initConfiguredSections() {
    document.querySelectorAll('[data-config-section="lawyer-partners"]').forEach(section => {
      const partners = Array.isArray(config.lawyerPartners) ? config.lawyerPartners : [];
      if (!partners.length) { section.hidden = true; return; }
      const list = section.querySelector('[data-lawyer-partners]');
      if (list) {
        list.replaceChildren(...partners.filter(item => item && item.name).map(item => {
          const li = document.createElement('li');
          li.textContent = item.name;
          return li;
        }));
      }
    });
  }

  function initReadiness() {
    const list = document.querySelector('#readiness .review-list');
    if (!list) return;
    const checks = Array.from(list.querySelectorAll('input'));
    const steps = [
      'ابدأ بحصر الوحدات وحالة كل عقد.',
      'طابق آخر دفعة مع المستحق وحدّد الرصيد السابق.',
      'حدّد ما تفوّضه وما يحتاج إلى موافقتك قبل التنفيذ.'
    ];
    const feedback = document.getElementById('next-step');
    const update = () => {
      const missing = checks.findIndex(field => !field.checked);
      feedback.textContent = missing < 0 ?
        'لديك ما يكفي لمناقشة نطاق الإدارة والعمولة. يمكنك الآن طلب عرض مجاني.' :
        steps[missing] + ' يمكنك طلب التقييم في أي وقت.';
    };
    list.addEventListener('change', update);
    window.addEventListener('pageshow', update);
    update();
  }

  function init() {
    initTheme();
    initNavigation();


    initReadiness();
    initContactForm();
    initWhatsAppTracking();
    initConfiguredSections();
    initAnalytics();
    document.querySelectorAll('.paths a').forEach(link => {
      link.addEventListener('click', () => track('owner_path'));
    });
    document.getElementById('whatsapp-fallback')?.addEventListener('click', () => track('whatsapp_click'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

// Preserve previously distributed links without retaining duplicate sections.
(() => {
 const legacy = {"the-problem": "services", "what-we-offer": "services", "how-it-works": "services", "late-rent": "follow-up", "payment-example": "follow-up", "payment-title": "follow-up", "rent-protection": "follow-up", "what-we-cover": "expenses", "pricing": "fees", "estimate": "teams", "compare": "compare", "faq": "faq", "contact": "request", "contact-form": "request", "statement-title": "reports"};
 const fragment=location.hash.slice(1);
 if (/\/(index\.html)?$/.test(location.pathname) && Object.hasOwn(legacy,fragment)) {
   const topic=new URLSearchParams(location.search).get('topic');
   location.replace(legacy[fragment]+'.html'+(fragment==='contact'&&['apartment','building','commercial','arrears','call','scope'].includes(topic)?'?topic='+topic:''));
 }
 const nav=document.getElementById('primary-nav');
 if(!nav)return;
 const menus=[...nav.querySelectorAll('details')];
 function close(except){for(const d of menus)if(d!==except)d.open=false;}
 for(const d of menus)d.addEventListener('toggle',()=>{if(d.open)close(d);});
 document.addEventListener('click',e=>{if(!nav.contains(e.target))close();});
 document.addEventListener('focusin',e=>{if(!nav.contains(e.target))close();});
 document.addEventListener('keydown',e=>{
   if(e.key!=='Escape')return;
   const opened=menus.find(d=>d.open);
   close();
   if(matchMedia('(max-width:950px)').matches)document.getElementById('menu-toggle').focus();
   else opened?.querySelector('summary').focus();
 });
})();
