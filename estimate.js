(() => {
  const paid = document.getElementById('rent-paid');
  const units = document.getElementById('unit-count');
  const result = document.getElementById('net-result');
  const format = new Intl.NumberFormat('ar-JO', { maximumFractionDigits: 3 });
  const normalize = field => field.value.trim().replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace('٫', '.');
  function calculate() {
    const amount = normalize(paid);
    const count = normalize(units);
    if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(amount) || !/^\d+$/.test(count) || Number(count) < 1) {
      result.textContent = 'أدخل مبلغًا من صفر إلى ٩ خانات صحيحة وحتى ٣ منازل عشرية، وعدد وحدات صحيحًا يبدأ من ١.';
      return;
    }
    const total = Number(amount) * Number(count);
    const net = percent => format.format(total * (100 - percent) / 100);
    result.textContent = total === 0 ? 'لا تحصيل هذا الشهر، فلا عمولة والصافي صفر.' :
      'عند ٨٪ يبقى لك ' + net(8) + ' د.أ، وعند ١٢٪ يبقى لك ' + net(12) + ' د.أ شهريًا.';
  }
  [paid, units].forEach(field => field.addEventListener('input', calculate));
  calculate();
})();
