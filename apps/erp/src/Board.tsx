import {useState} from 'react'
import type {RecordView} from './Workspace'
export type Entry={group:string,title:string,status:string,detail:string,amount?:string}
export function money(fils:bigint){
 const n=fils<0n?-fils:fils
 return (fils<0n?'−':'')+(n/1000n).toLocaleString('en-US')+'.'+String(n%1000n).padStart(3,'0')
}
export function entries(role:string,record:RecordView):Entry[]{
 const data:Entry[]=[]
 const add=(group:string,title:string,status:string,detail:string,amount?:string)=>data.push({group,title,status,detail,amount})
 if(role==='القانون'){
   add('الملفات',record.id,'مرجع فقط','لا توجد صلاحية لتنفيذ إجراء أو قراءة وثيقة من هذا المرجع.')
   return data
 }
 if(role==='المالك'||role==='الإدارة')add('الوحدات',record.unit,'مرتبطة',record.id)
 add('العقود',record.id,'مسودة','الوحدة '+record.unit+' · الأجرة التعاقدية، وليست رصيداً مستحقاً',String(record.rent))
 if(role==='المستأجر'){
   for(const r of record.tenantReceipts??[])add('الإيصالات',r.receipt_id,'مطابق','استحقاق '+r.due_on+' · تاريخ القيمة '+r.value_date,money(BigInt(r.amount_fils)))
   return data
 }
 for(const s of record.statements??[]){
   add('الاستحقاقات',s.due_on,s.state==='matched_mock'?'مطابق':'للمراجعة','نسخة '+s.version+' · المطابق '+money(BigInt(s.paid_fils))+' د.أ',money(BigInt(s.due_fils)))
 }
 for(const s of record.issued??[])add('الكشوف',s.period,'مغلق','صافي تقديري · '+s.id,money(BigInt(s.expected_net_fils)))
 for(const r of record.receipts??[])add('المطابقة',r.receipt_id,'مطابق',r.due_on,money(BigInt(r.amount_fils)))
 for(const a of record.adjustments??[])add('التسويات',a.settlement_period,'تصحيح','الفترة الأصلية '+a.origin_period,money(BigInt(a.net_delta_fils)))
 return data
}
export function Board({role,record,extra=[],initial='الكل'}:{role:string,record?:RecordView,extra?:Entry[],initial?:string}){
 const rows=[...(record?entries(role,record):[]),...extra]
 const [group,pick]=useState(initial),[q,search]=useState(''),[status,filter]=useState(''),[asc,sort]=useState(true)
 const [selected,open]=useState<number|null>(null)
 const shown=rows.map((r,i)=>({...r,i})).filter(r=>(group==='الكل'||group===r.group)&&(!status||status===r.status)&&[r.title,r.group,r.detail].join(' ').toLowerCase().includes(q.trim().toLowerCase())).sort((a,b)=>a.title.localeCompare(b.title,'ar',{numeric:true})*(asc?1:-1))
 const current=shown.find(r=>r.i===selected)
 const statements=record?.statements||[]
 const total=(key:'paid_fils'|'due_fils'|'expected_net_fils')=>statements.reduce((sum,s)=>sum+BigInt(s[key]??'0'),0n)
 const metrics=role==='المستأجر'&&record?
   [['الأجرة التعاقدية',String(record.rent)],['إيصالات المطابقة',String(record.tenantReceipts?.length??0)],['إجمالي الإيصالات',money((record.tenantReceipts??[]).reduce((s,v)=>s+BigInt(v.amount_fils),0n))]]:
   ['المالك','المالية','الإدارة'].includes(role)&&record?
   [['المستحق',statements.length?money(total('due_fils')):'—'],['المطابق',statements.length?money(total('paid_fils')):'—'],['فرق الرصيد',statements.length?money(total('due_fils')-total('paid_fils')):'—'],['صافي تقديري',statements.length&&statements.every(s=>s.expected_net_fils!=null)?money(total('expected_net_fils')):'—']]:
   [['السجلات',rows.length],['للمراجعة',rows.filter(r=>r.status==='للمراجعة').length],['التصنيفات',new Set(rows.map(r=>r.group)).size]]
 return <div className="board">
 <div className="summaryBand"><div><small>أصولي • {role}</small><h1>بوابة {role}</h1><span>{record?.unit??'متابعة العمل'} · بيانات توضيحية فقط</span></div><div className="stamp">عرض تجريبي</div></div>
 <div className="metrics">{metrics.map(([k,v])=><div key={k}>{k}<strong dir="ltr">{v}</strong></div>)}</div>
 <p className="caption">المبالغ بالدينار الأردني. الشرطة تعني عدم توافر بيانات. لا إثبات لتحويل مصرفي.</p>
 <div className="sheet">
 <h2>سجلات {role} · {shown.length}</h2>
 <div className="filters"><input type="search" aria-label="بحث في السجلات" placeholder="بحث بالمرجع أو الوصف" value={q} onChange={e=>{search(e.target.value);open(null)}}/>
 <select aria-label="التصنيف" value={group} onChange={e=>{pick(e.target.value);filter('');open(null)}}>{Array.from(new Set(['الكل',...rows.map(r=>r.group)])).map(g=><option key={g}>{g}</option>)}</select>
 <select aria-label="الحالة" value={status} onChange={e=>{filter(e.target.value);open(null)}}><option value="">كل الحالات</option>{Array.from(new Set(rows.map(r=>r.status))).map(s=><option key={s}>{s}</option>)}</select></div>
 <table><thead><tr><th aria-sort={asc?'ascending':'descending'}><button onClick={()=>sort(!asc)}>المرجع {asc?'↑':'↓'}</button></th><th>الحالة</th><th>المبلغ</th></tr></thead>
 <tbody>{shown.map(r=><tr key={r.i}><td><button aria-expanded={r.i===selected} onClick={()=>open(r.i===selected?null:r.i)}>{r.title}</button><small>{r.group}</small></td><td><span>{r.status}</span></td><td dir="ltr">{r.amount??'—'}</td></tr>)}</tbody></table>
 {!shown.length&&<p role="status">لا توجد سجلات مطابقة.</p>}
 {current&&<div className="rowDetail" role="region" aria-label="تفاصيل السجل"><strong>{current.group} · {current.title}</strong><p>{current.detail}</p><button onClick={()=>open(null)}>إغلاق التفاصيل</button></div>}
 </div></div>
}
