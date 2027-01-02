const id=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
function money(n){
 if(!/^\d+$/.test(n))throw Error('invalid amount')
 return BigInt(n)/1000n+'.'+String(BigInt(n)%1000n).padStart(3,'0')
}
export async function tenant(path,call,html){
 const [,route,key]=path.split('/')
 if(key&&!id.test(key)||!['portal','receipt','receipt-file','page'].includes(route))return html(404)
 const footer='<form method=post action="/sessions/end-others"><button>إنهاء الجلسات الأخرى</button></form><form method=post action="/logout"><button>خروج</button></form>'
 const css='<style>h1{font-size:27px}section{padding:18px;border-radius:16px;background:#083f43;color:white}strong{font-size:26px;display:block}a{display:block;padding:12px 0;color:#075d50;font-weight:bold}article{padding:12px 0;border-bottom:1px solid #cee}body{margin:auto}bdi{direction:ltr}</style>'
 try{
  if(route==='receipt'||route==='receipt-file'){
   const due=await call('/rest/v1/rpc/tenant_due',{target:key})
   if(due===null)return html(404,'الكشف غير متاح')
   const rows=await call('/rest/v1/rpc/tenant_receipts',{p_contract:key})
   if(!Array.isArray(rows)||rows.length>=1000)throw Error('receipt range')
   const receipts=rows.map(r=>{
    if(!/^[PA]-\d+$/.test(r.receipt_id)||!/^\d{4}-\d{2}-\d{2}$/.test(r.value_date))throw Error('invalid receipt')
    return '<article>إيصال تجريبي <bdi>'+r.receipt_id+'</bdi><br>تاريخ القيد <bdi>'+r.value_date+'</bdi><br>المبلغ <bdi>'+money(r.amount_fils)+'</bdi> د.أ</article>'
   })
   if(route==='receipt-file'){
    if(!rows.length)return html(404,'لا توجد إيصالات')
    const file=['أصولي · إيصالات تجريبية فقط',...rows.map(r=>[r.receipt_id,r.value_date,money(r.amount_fils),'د.أ'].join(' | '))].join('\n')
    return new Response(file,{headers:{
     'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="synthetic-receipts.txt"',
     'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Vary':'Cookie',
     'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox",
     'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'
    }})
   }
   const download=receipts.length?'<a href="/receipt-file/'+key+'">تنزيل الإيصالات التجريبية</a>':''
   return html(200,css+'<h1>مستحقاتي وإيصالاتي</h1><section>إجمالي المستحق المسجّل<strong><bdi>'+money(due)+'</bdi> د.أ</strong></section><p>مطابقات اصطناعية لأغراض التجربة فقط.</p>'+(receipts.join('')||'لا توجد إيصالات')+download+'<a href="/portal">العودة للعقود</a>'+footer)
  }
  const rows=await call('/rest/v1/preview_leases?select=id,unit&order=id&limit=11'+(key?'&id=gt.'+key:''))
  if(!rows.every(r=>id.test(r.id)&&id.test(r.unit)))throw Error('invalid lease')
  return html(200,css+'<h1>عقودي</h1><section>بوابة المستأجر · الأردن</section>'+
   (rows.slice(0,10).map(r=>'<article>العقار '+r.unit.slice(0,8)+'<a href="/receipt/'+r.id+'">كشف العقد '+r.id.slice(0,8)+' ←</a></article>').join('')||'لا توجد عقود')+
   (rows.length>10?'<a href="/page/'+rows[9].id+'">التالي</a>':'')+footer)
 }catch{return html(503,'<p role=alert>تعذّر تحميل البيانات.</p><a href="'+path+'">إعادة المحاولة</a>'+footer)}
}
