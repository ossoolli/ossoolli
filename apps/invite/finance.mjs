// Only test-origin financial summaries. No writes, client-selected account or commission rate.
import {money} from './owner.mjs'
export async function finance(call,html){
 const rows=await call('/rest/v1/preview_statements?select=contract_id,version,due_on,due_fils,paid_fils&order=due_on.desc,contract_id,version&limit=51')
 if(!Array.isArray(rows)||rows.length>50)return html(503,'لا يمكن عرض إجمالي غير مكتمل')
 const items=new Map()
 for(const row of rows){
   if(!/^[a-f0-9-]{36}$/.test(row.contract_id)||!Number.isSafeInteger(row.version)||!/^\d{4}-\d\d-\d\d$/.test(row.due_on)||
     ![row.paid_fils,row.due_fils].every(x=>typeof x==='string'&&/^\d+$/.test(x))||BigInt(row.paid_fils)>BigInt(row.due_fils))
     return html(503,'تحتاج الأرصدة إلى مراجعة')
   const key=[row.contract_id,row.version,row.due_on].join('/')
   const old=items.get(key)
   if(old&&(old.due_fils!==row.due_fils||old.paid_fils!==row.paid_fils))return html(503,'تعارض في الكشف')
   items.set(key,row)
 }
 const sum=k=>Array.from(items.values()).reduce((n,r)=>n+BigInt(r[k]),0n)
 const due=sum('due_fils'),paid=sum('paid_fils')
 return html(200,`<h1>المطابقة المالية</h1><p>بيانات اصطناعية للقراءة فقط · لا تحويلات مصرفية</p>
 ${items.size?'<h2>الأرصدة بالدينار الأردني</h2>'+[['المستحق',due],['المطابق',paid],['المتبقي',due-paid]].map(([k,v])=>'<p>'+k+' · <bdi>'+money(v)+'</bdi></p>').join(''):'<p>لا توجد مستحقات مرئية.</p>'}
 <form method=post action="/logout"><button>خروج</button></form>`)
}
