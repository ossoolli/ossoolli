(() => {
  'use strict';

  const config = window.OSOOLLI_CONFIG || {};
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
      window.addEventListener('resize', () => { if (window.innerWidth > 820) close(); });
    }

    const dropdownButton = document.getElementById('login-menu-toggle');
    const dropdown = document.getElementById('login-menu');
    if (dropdownButton && dropdown) {
      const closeDropdown = () => {
        dropdown.hidden = true;
        dropdownButton.setAttribute('aria-expanded', 'false');
      };
      dropdownButton.addEventListener('click', () => {
        const open = dropdown.hidden;
        dropdown.hidden = !open;
        dropdownButton.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('keydown', event => { if (event.key === 'Escape') closeDropdown(); });
      document.addEventListener('click', event => {
        if (!dropdown.contains(event.target) && !dropdownButton.contains(event.target)) closeDropdown();
      });
    }
  }

  function initScrollEffects() {
    const header = document.querySelector('.site-header');
    const topButton = document.getElementById('back-to-top');
    let queued = false;
    const update = () => {
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 12);
      if (topButton) topButton.classList.toggle('is-visible', window.scrollY > 500);
      queued = false;
    };
    window.addEventListener('scroll', () => {
      if (!queued) {
        queued = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
    update();

    if (topButton) topButton.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    });

    const elements = document.querySelectorAll('.reveal');
    if (reducedMotion || !('IntersectionObserver' in window)) {
      elements.forEach(element => element.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver((entries, activeObserver) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          activeObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });
    elements.forEach(element => observer.observe(element));
  }

  function initFAQ() {
    document.querySelectorAll('.faq-question').forEach(button => {
      const answer = document.getElementById(button.getAttribute('aria-controls'));
      if (!answer) return;
      button.addEventListener('click', () => {
        const expanded = button.getAttribute('aria-expanded') === 'true';
        button.setAttribute('aria-expanded', String(!expanded));
        answer.hidden = expanded;
      });
    });
  }

  function track(eventName) {
    const analytics = config.analytics || {};
    if (!analytics.provider || !analytics.id) return;
    const provider = String(analytics.provider).toLowerCase();
    if (provider === 'plausible' && typeof window.plausible === 'function') {
      window.plausible(eventName);
    } else if (provider === 'goatcounter' && window.goatcounter && typeof window.goatcounter.count === 'function') {
      window.goatcounter.count({ path: `${location.pathname}#${eventName}`, title: eventName, event: true });
    }
  }
  window.ossoolliTrack = track;

  function initAnalytics() {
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
    const startedInput = form.querySelector('input,textarea');
    let submitting = false;
    let lastAttempt = 0;
    let startTracked = false;

    if (startedInput) startedInput.addEventListener('focus', () => {
      if (!startTracked) { startTracked = true; track('form_start'); }
    }, { once: true });

    const getFormData = () => {
      const data = new FormData(form);
      const params = new URLSearchParams(window.location.search);
      return {
        name: String(data.get('name') || '').trim(),
        phone: String(data.get('phone') || '').trim(),
        units: String(data.get('units') || '').trim(),
        location: String(data.get('location') || '').trim(),
        notes: String(data.get('notes') || '').trim(),
        privacy_consent: data.get('privacy-consent') === 'on',
        utm_source: params.get('utm_source') || '',
        utm_medium: params.get('utm_medium') || '',
        utm_campaign: params.get('utm_campaign') || ''
      };
    };

    const showFallback = (data, message = 'سنحوّلك إلى واتساب لإتمام طلبك') => {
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
        fallback.hidden = false;
      }
      window.setTimeout(() => { window.location.assign(url); }, 250);
    };

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submitting || Date.now() - lastAttempt < 5000) {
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
      if (!data.privacy_consent) {
        consentField.focus();
        setStatus(status, 'يرجى الموافقة على سياسة الخصوصية للمتابعة.', 'error');
        return;
      }
      if (!form.reportValidity()) return;

      const now = Date.now();
      lastAttempt = now;
      submitting = true;
      if (button) button.disabled = true;
      if (fallback) fallback.hidden = true;
      setStatus(status, 'جارٍ تجهيز طلبك…');

      const supabase = config.supabase || {};
      const configured = typeof supabase.url === 'string' && /^https:\/\//.test(supabase.url) &&
        typeof supabase.anonKey === 'string' && supabase.anonKey.length > 20 &&
        !/YOUR_URL|YOUR_KEY|placeholder/i.test(`${supabase.url} ${supabase.anonKey}`);

      if (!configured) {
        showFallback(data);
        submitting = false;
        if (button) button.disabled = false;
        return;
      }

      try {
        const endpoint = `${supabase.url.replace(/\/$/, '')}/rest/v1/leads`;
        const payload = {
          name: data.name,
          phone: data.phone,
          units: data.units || null,
          location: data.location || null,
          notes: data.notes || null,
          privacy_consent: data.privacy_consent,
          utm_source: data.utm_source || null,
          utm_medium: data.utm_medium || null,
          utm_campaign: data.utm_campaign || null
        };
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            apikey: supabase.anonKey,
            Authorization: `Bearer ${supabase.anonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal'
          },
          body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(`Lead insert failed (${response.status})`);
        setStatus(status, 'تم حفظ طلبك بنجاح، وسنتواصل معك.', 'success');
        form.reset();
        setFieldError('name', '');
        setFieldError('phone', '');
        startTracked = false;
        track('lead_success');
      } catch (_) {
        showFallback(data);
      } finally {
        submitting = false;
        if (button) button.disabled = false;
      }
    });

    form.querySelectorAll('input,textarea').forEach(field => {
      field.addEventListener('input', () => {
        if (field.id === 'name' || field.id === 'phone') setFieldError(field.id, '');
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

  function init() {
    initTheme();
    initNavigation();
    initScrollEffects();
    initFAQ();
    initContactForm();
    initWhatsAppTracking();
    initConfiguredSections();
    initAnalytics();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
