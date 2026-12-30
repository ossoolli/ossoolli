// Local review module only. Never add to the marketing site without the privacy gate.
export function bindLead(form, freshChallenge, send = fetch) {
  const field = name => form.elements.namedItem(name)
  const status = form.querySelector('[role=status]')
  const fallback = form.querySelector('a')
  const submit = form.querySelector('button')
  const referencePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
  let busy = false, revision = 0, saved = false
  let key = crypto.randomUUID()
  const sync = () => { submit.disabled = busy || saved || !field('consent').checked }
  form.addEventListener('input', event => {
    revision++
    saved = false
    if (event.target !== field('consent')) key = crypto.randomUUID()
    fallback.hidden = true
    if (!busy) status.textContent = ''
    sync()
  })
  sync()
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (busy || saved || !field('consent').checked || !form.reportValidity()) return
    const start = revision
    const payload = {key, name:field('name').value, phone:field('phone').value,
      need:field('need').value, website:field('website').value,
      consent:field('consent').checked, notice:'public-v1'}
    busy = true
    sync()
    fallback.hidden = true
    status.textContent = 'جارٍ التحقق من الطلب…'
    try {
      const turnstileToken = await freshChallenge('lead')
      if (start !== revision) {
        status.textContent = 'تغيّر النموذج قبل الإرسال. راجع البيانات.'
        return
      }
      if (!turnstileToken) throw Error()
      const r = await send('/api/leads',{method:'POST',headers:{'Content-Type':'application/json'},
        credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
        body:JSON.stringify({...payload,turnstileToken})})
      if (r.status !== 201) throw Error()
      const {reference} = await r.json()
      if (typeof reference !== 'string' || !referencePattern.test(reference)) throw Error()
      saved = start === revision
      status.textContent = (saved ? 'حُفظ الطلب التجريبي. مرجعه ' :
        'حُفظت النسخة السابقة فقط. التعديلات لم تُرسل. مرجع النسخة السابقة ') + reference
    } catch {
      status.textContent = 'لم نتأكد من الحفظ. يمكنك إعادة المحاولة.'
      fallback.hidden = start !== revision || !field('consent').checked
    } finally {
      busy = false
      sync()
    }
  })
}
