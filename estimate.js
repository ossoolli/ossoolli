(() => {
  const paid = document.getElementById('rent-paid');
  const units = document.getElementById('unit-count');
  const result = document.getElementById('net-result');
  const format = new Intl.NumberFormat('ar-JO', { maximumFractionDigits: 3 });
  const normalize = field => field.value.trim().replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace('٫', '.');
  function calculate() {
    const amount = normalize(paid);
    const count = normalize(units);
    const invalidAmount = !/^\d{1,9}(?:\.\d{1,3})?$/.test(amount);
    const invalidCount = !/^\d+$/.test(count) || Number(count) < 1;
    paid.setAttribute('aria-invalid', String(invalidAmount));
    units.setAttribute('aria-invalid', String(invalidCount));
    if (invalidAmount || invalidCount) {
      const errors = [];
      if (invalidAmount) errors.push('المحصّل للوحدة: أدخل صفرًا أو مبلغًا موجبًا حتى ٩ خانات و٣ منازل عشرية، مثل ٢٠٠٫٥.');
      if (invalidCount) errors.push('عدد الوحدات: أدخل عددًا صحيحًا من ١ إلى ٩٩٩٩٩٩.');
      result.textContent = errors.join(' ');
      return;
    }
    const total = Number(amount) * Number(count);
    const scenario = percent =>
      'عند ' + format.format(percent) + '٪ العمولة ' + format.format(total * percent / 100) +
      ' د.أ والصافي ' + format.format(total * (100 - percent) / 100) + ' د.أ.';
    result.textContent = total === 0 ? 'لا تحصيل هذا الشهر، فلا عمولة والصافي صفر.' :
      'المحصّل شهريًا ' + format.format(total) + ' د.أ. ' + scenario(8) + ' ' + scenario(12);
  }
  [paid, units].forEach(field => field.addEventListener('input', calculate));
  calculate();
})();
