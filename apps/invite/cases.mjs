const titles={late:'متأخر',follow_up:'متابعة',settlement_proposed:'اقتراح تسوية',formal_notice:'إنذار رسمي',lawsuit_approved:'موافقة الدعوى',lawsuit_filed:'تسجيل الدعوى',recovered:'استرداد موثّق',current:'منتظم'}
export async function cases(role,call,html){
 const rows=await call('/rest/v1/rpc/lab_queue',{})
 if(!Array.isArray(rows)||rows.some(x=>!/^[a-f0-9-]{36}$/.test(x.ticket)||!Object.hasOwn(titles,x.phase)||!Number.isInteger(x.revision)))return html(503)
 const active=rows.filter(x=>!['current','recovered'].includes(x.phase))
 return html(200,`<style>body{max-width:960px;margin:1em auto}main{padding:5%}h1{font-size:28px}section{background:#093e43;color:white;padding:20px;border-radius:15px;display:flex;gap:25px}strong{font-size:30px;display:block}article{border:1px solid #bed3ce;padding:15px;border-radius:12px;margin:1rem 0}summary{cursor:pointer}small{display:block}mark{background:#fff0cf;padding:4px}</style>
 <h1>${role==='legal'?'ملفاتي المكلّف بها':'متابعة التعثّر'}</h1>
 <section><div>ملفات مفتوحة<strong>${active.length}</strong></div><div>بتكليف سارٍ<strong>${active.filter(x=>x.assigned).length}</strong></div></section>
 <p>أحدث عرض للملفات المتاحة · حتى ٢٥ ملفًا</p>
 ${rows.map(x=>'<article><details open><summary>ملف <bdi>'+x.ticket.slice(0,8)+'</bdi> · <mark>'+titles[x.phase]+'</mark></summary><small>نسخة '+x.revision+' · '+(x.assigned?'تكليف سارٍ':'دون تكليف سارٍ')+'</small></details></article>').join('')||'لا توجد ملفات متاحة'}
 <p>محاكاة داخلية. لا تُرسل إنذارات ولا تُرفع دعاوى.</p>
 <a href="/portal">تحديث الملفات</a><form method=post action="/logout"><button>خروج</button></form>`)
}
