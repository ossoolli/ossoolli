/**
 * Proposed contact-form changes for script.js (review only).
 * Do NOT enable against the live site until privacy notice + storage region are approved.
 * Keep WhatsApp as the only path when intake URL is empty or the request fails.
 *
 * Requires:
 *   window.OSOOLLI_CONFIG.intake = { url: 'https://…/api/leads', turnstileSiteKey: '…' }
 * Turnstile widget must set window.__ossoolliTurnstileToken before submit (or read from widget).
 */

// --- helpers (align with public-intake.mjs) ---
function toWesternDigits(value) {
  return String(value || '').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit =>
    String(digit.charCodeAt(0) >= 0x06f0 ? digit.charCodeAt(0) - 0x06f0 : digit.charCodeAt(0) - 0x0660)
  )
}

function validJordanPhone(value) {
  const normalized = toWesternDigits(value).replace(/[\s()-]/g, '')
  return /^(07\d{8}|\+9627\d{8})$/.test(normalized)
}

// Inside initContactForm(), replace the Supabase REST block with:
/*
  let requestKey = crypto.randomUUID()

  // Renew key when the user edits core fields so a changed payload never reuses an old key.
  form.querySelectorAll('input,textarea,select').forEach(field => {
    field.addEventListener('input', () => {
      requestKey = crypto.randomUUID()
      // … existing revision / status clearing …
    })
  })

  // On submit, after local validation + privacy consent checked:
  const intake = (window.OSOOLLI_CONFIG || {}).intake || {}
  const endpoint = typeof intake.url === 'string' ? intake.url : ''

  if (!endpoint) {
    showFallback(data) // WhatsApp only — no success claim
    submitting = false
    if (button) button.disabled = false
    return
  }

  const turnstileToken =
    window.__ossoolliTurnstileToken ||
    document.querySelector('[name="cf-turnstile-response"]')?.value ||
    ''

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: requestKey,
        name: data.name,
        phone: data.phone,
        units: data.units || null,
        location: data.location || null,
        notes: data.notes || null,
        need: kind?.value || null,
        consent: data.privacy_consent === true, // actual user checkbox
        notice: 'public-v1',
        website: '',
        turnstileToken,
        utm_source: data.utm_source || null,
        utm_medium: data.utm_medium || null,
        utm_campaign: data.utm_campaign || null
      })
    })

    if (response.status === 201) {
      const payload = await response.json().catch(() => null)
      const reference = payload && payload.reference
      if (reference) {
        setStatus(status, 'تم حفظ طلبك بنجاح. الرقم المرجعي: ' + reference, 'success')
        form.reset()
        requestKey = crypto.randomUUID()
        track('lead_success')
        return
      }
    }

    if (response.status === 429) {
      setStatus(status, 'يرجى الانتظار دقيقة قبل إعادة المحاولة.', 'error')
      return
    }
    if (response.status === 409) {
      setStatus(status, 'تعذّر تأكيد طلب جديد بهذه البيانات. يمكنك استخدام واتساب.', 'error')
      showFallback(data, 'افتح واتساب لمراجعة التفاصيل وإرسالها إن رغبت.')
      return
    }

    // Any other failure → WhatsApp fallback, never claim save
    showFallback(data)
  } catch (_) {
    showFallback(data)
  } finally {
    submitting = false
    if (button) button.disabled = false
  }
*/
