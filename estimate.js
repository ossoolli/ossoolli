(() => {
  const paid = document.getElementById('rent-paid');
  const units = document.getElementById('unit-count');
  const result = document.getElementById('net-result');
  const value = document.getElementById('property-value');
  const annual = document.getElementById('year-result');
  const yieldResult = document.getElementById('yield-result');
  const format = new Intl.NumberFormat('ar-JO', { maximumFractionDigits: 3 });
  const normalize = field => field.value.trim().replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace('٫', '.');
  function calculate() {
    const amount = normalize(paid);
    const count = normalize(units);
    const invalidAmount = !/^\d{1,9}(?:\.\d{1,3})?$/.test(amount);
    const invalidCount = !/^\d{1,6}$/.test(count) || Number(count) < 1;
    paid.setAttribute('aria-invalid', String(invalidAmount));
    units.setAttribute('aria-invalid', String(invalidCount));
    annual.textContent = '';
    yieldResult.textContent = '';
    value.removeAttribute('aria-invalid');
    if (!amount) {
      paid.removeAttribute('aria-invalid');
      result.textContent = 'أدخل ما حصّلته هذا الشهر لتظهر العمولة والصافي.';
      if (value.value.trim()) yieldResult.textContent = 'أدخل المحصّل وعدد الوحدات لحساب العائد.';
      return;
    }
    if (invalidAmount || invalidCount) {
      if (value.value.trim()) yieldResult.textContent = 'راجع المحصّل وعدد الوحدات أولًا.';
      const errors = [];
      if (invalidAmount) errors.push('المحصّل للوحدة: أدخل صفرًا أو مبلغًا موجبًا حتى ٩ خانات و٣ منازل عشرية.');
      if (invalidCount) errors.push('عدد الوحدات: أدخل عددًا صحيحًا من ١ إلى ٩٩٩٩٩٩.');
      result.textContent = errors.join(' ');
      return;
    }
    const total = Number(amount) * Number(count);
    const yearly = total * 12;
    const range = (low, high, suffix) => format.format(low) + suffix +
      (low === high ? '' : ' إلى ' + format.format(high) + suffix);
    annual.textContent = 'صافي سنة عند ثبات التحصيل ' +
      range(yearly * 0.88, yearly * 0.92, ' د.أ') + ' قبل المصاريف الأخرى.';
    const asset = normalize(value);
    if (asset) {
      if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(asset) || Number(asset) <= 0) {
        value.setAttribute('aria-invalid', 'true');
        yieldResult.textContent = 'أدخل قيمة موجبة حتى ١٢ خانة وثلاث منازل عشرية أو اتركها فارغة.';
      } else {
        yieldResult.textContent = 'العائد السنوي التقديري بعد عمولة الإدارة ' +
          range(yearly * 88 / Number(asset), yearly * 92 / Number(asset), '٪') + '.';
      }
    }
    const scenario = percent =>
      'عند ' + format.format(percent) + '٪ العمولة ' + format.format(total * percent / 100) +
      ' د.أ والصافي ' + format.format(total * (100 - percent) / 100) + ' د.أ.';
    result.textContent = total === 0 ? 'لا تحصيل هذا الشهر، فلا عمولة والصافي صفر.' :
      'المحصّل شهريًا ' + format.format(total) + ' د.أ. ' + scenario(8) + ' ' + scenario(12);
  }
  [paid, units, value].forEach(field => field.addEventListener('input', calculate));
  if (value.closest('details')) value.closest('details').addEventListener('toggle', event => {
    if (event.target.open) window.ossoolliTrack?.('yield_open');
  });
  calculate();
})();
