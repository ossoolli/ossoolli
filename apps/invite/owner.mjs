const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export const money=n=>(n<0n?'−':'')+((n<0n?-n:n)/1000n)+'.'+String((n<0n?-n:n)%1000n).padStart(3,'0')
export async function owner(path,call,html){
 const [_,route,id]=path.split('/')
 if(id&&!uuid.test(id))return html(404)
 const detail=route==='statement'
 const rows=await call('/rest/v1/owner_cards?select=id,unit,due,paid&order=id&limit='+(detail?'1&id=eq.'+id:'11'+(id?'&id=gt.'+id:'')))
 if(!Array.isArray(rows)||rows.some(r=>!uuid.test(r.id)||!uuid.test(r.unit)||!/^\d+$/.test(r.due)||!/^\d+$/.test(r.paid)))return html(503,'تعذّر تحميل المحفظة')
 if(detail&&!rows.length)return html(404,'الكشف غير متاح')
 const list=rows.slice(0,10),sum=k=>list.reduce((n,r)=>n+BigInt(r[k]),0n)
 const totals=detail?{due:sum('due'),paid:sum('paid'),units:1,leases:1}:(await call('/rest/v1/owner_summary?select=due,paid,units,leases'))[0]
 if(await call("/rest/v1/rpc/owner_read_request",{target:detail?id:null})!==true)return html(503,"تعذّر توثيق الطلب")
 const due=BigInt(totals.due),paid=BigInt(totals.paid)
 return html(200,`<style>
 body{max-width:960px;margin:2vh auto;background:#edf3f2;color:#123c40}main{padding:clamp(16px,4vw,42px)}small{display:block;font-size:14px}
 h1{margin:.6em 0;font-size:clamp(26px,4vw,38px)}section{border-radius:18px;padding:20px;background:#083f43;color:white}
 strong{display:block;font-size:32px;direction:ltr;text-align:right}article{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;border-bottom:1px solid #d7e3e1;padding:16px 0}
 a{color:#006858;font-weight:bold;display:inline-block;padding:10px 0}form{margin-top:22px}button{width:auto;padding:7px 26px}section div{display:flex;gap:16px;flex-wrap:wrap;color:#c2eee2}p{font-size:15px}a:focus-visible{outline:3px solid #bd8015}
 </style><h1>${detail?'كشف الحساب':'محفظتي'}</h1>
 ${detail?'<a href="/portal">العودة للمحفظة</a>':'<p>'+Number(totals.units)+' عقارات · '+Number(totals.leases)+' عقود</p>'}
 <section>الرصيد المتبقي · دينار أردني<strong>${money(due-paid)}</strong><div><span>المستحق <bdi>${money(due)}</bdi></span><span>المطابق <bdi>${money(paid)}</bdi></span></div></section>
 <p>المطابقة محاكاة لكشف البنك. لا تُنفّذ البوابة أي حركة مالية.</p>
 ${list.map(r=>detail?'<article>العقد '+r.id.slice(0,8)+' · العقار '+r.unit.slice(0,8)+'</article><p>إجمالي الفترات المسجلة لهذا العقد. لا يمثل إيصال دفع.</p>':'<article><div>عقار '+r.unit.slice(0,8)+'<br><small>عقد '+r.id.slice(0,8)+' · المتبقي '+money(BigInt(r.due)-BigInt(r.paid))+'</small></div><a href="/statement/'+r.id+'">كشف الحساب ←</a></article>').join('')||'<p>لا توجد عقود في هذه الصفحة.</p>'}
 ${rows.length>10?'<a href="/page/'+list[9].id+'">العقود التالية</a>':''}
 ${route==='page'?'<a href="/portal">العودة للمحفظة</a>':''}
 <form method="post" action="/logout"><button>خروج</button></form>`)
}
