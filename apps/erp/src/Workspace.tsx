import {useState,useEffect} from 'react'
import {ValidationEngine} from './engines/OssoolliERP'
import IconBook from './components/Icon/IconBook'
import IconFile from './components/Icon/IconFile'
import IconUsers from './components/Icon/IconUsers'
import type {SimUnit} from './engines/DomainSimulator'
import {Ledger} from './Ledger'

export type Session={intake?:boolean,role:string,keys:string[]}
export type RecordView={id:string,rent:number,unit:string,referral?:string|null,tenantReceipts?:Array<{receipt_id:string,due_on:string,amount_fils:string,value_date:string}>,issued?:Array<{id:string,period:string,expected_net_fils:string}>,receipts?:Array<{receipt_id:string,due_on:string,amount_fils:string}>,adjustments?:Array<{version:number,origin_period:string,settlement_period:string,receipt_delta_fils:string,fee_delta_fils:string,net_delta_fils:string}>,statements?:Array<{version:number,due_on:string,due_fils:string,paid_fils:string,fee_fils:string|null,expected_net_fils:string|null,mock_confirmed_fee_fils:string,mock_confirmed_net_fils:string,state:string}>}
export async function get<T>(path:string):Promise<T>{
 const response=await fetch('/api/'+path,{cache:'no-store'})
 if(!response.ok) throw Error('No access')
 return response.json()
}

type Draft={title:string,body:string}
export function Policies(){
 const [query,set]=useState('')
 const [drafts,load]=useState<Draft[]>([])
 const [error,fail]=useState(false)
 useEffect(()=>{get<Draft[]>('policies').then(load).catch(()=>fail(true))},[])
 if(error) return <p>تعذر فتح المسودات.</p>
 if(!drafts.length)return <p>تحميل المسودات…</p>
 return <><p><IconBook/> مسودات غير نافذة. تُقرأ النصوص التاريخية 17–20 مع البديل في السياسة 47. لا اعتماد للقبض المباشر.</p>
 <label>بحث في العناوين <input type="search" value={query} onChange={e=>set(e.target.value)}/></label>
 <ol>{drafts.map(({title,body},i)=>title.includes(query)&&<li key={i} value={i+1}><details>
 <summary>{title} · مسودة</summary><div className="draft">{body}</div>
 </details></li>)}</ol></>
}
export function HQ(){
 const [data,load]=useState<{pages:number,attachments:number,packages:number[]}>()
 useEffect(()=>{get<NonNullable<typeof data>>('hq').then(load).catch(()=>load(undefined))},[])
 return <><IconFile/> {data&&<p>{data.pages} صفحة · {data.attachments} مرفقاً · {data.packages.length} حزم محفوظة في المصدر</p>}
 <a href="#/policies">قراءة المسودات الـ48 وسجلاتها</a><p><a target="_blank" rel="noopener noreferrer" href="https://github.com/ossoolli/ossoolli-admin-hq">أرشيف المقر العام على GitHub</a></p></>
}
export function Detail({record:r,path,stage,allow}:{allow:(v:boolean)=>void,record:RecordView,path:string,stage:number}){
 const [status,set]=useState<SimUnit['status']>('vacant')
 const [reviewed,mark]=useState(false)
 const decision=ValidationEngine.validateLeasing({unit:{unit_number:r.unit,status},legalCases:[],activeContract:status==='occupied'?{id:r.id,stage:'active'}:undefined})
 useEffect(()=>{if(path==='/operations/smart-lease')allow(decision.isValid)},[path,allow,decision.isValid])
 const balance=stage>=3?'متأخرة في المحاكاة':'قيد المراجعة'
 if(path==='/portal/ledger')return <Ledger amount={r.rent}/>
 if(path==='/properties'||path==='/operations/smart-lease')return <article>
 <h2>اختبار أهلية التأجير · {r.unit}</h2>
 <label>حالة الوحدة <select value={status} onChange={e=>set(e.target.value as typeof status)}>
 <option value="vacant">شاغرة</option><option value="occupied">مؤجرة</option>
 <option value="maintenance">صيانة</option><option value="reserved">محجوزة</option>
 <option value="legal_hold">حجز قانوني</option></select></label>
 <p role="status">{decision.message}</p>
 {decision.isValid&&<details><summary>معاينة العقد {r.id}</summary>إيجار تجريبي {r.rent} دينار · لا توقيع أو تجديد تلقائي</details>}
 </article>
 if(['/finance/invoices','/tenants','/owners','/collections'].includes(path))return <article>
 <h2><IconUsers/> كشف {r.id}</h2><p>الوحدة {r.unit} · فاتورة {r.rent} دينار · {balance}</p>
 <details><summary>تفصيل الفاتورة</summary>الإيجار {r.rent} دينار · عمولة المستأجر صفر · لا خصم أو قبض</details></article>
 if(['/legal/ops','/insurance'].includes(path))return <article><h2>ملف {r.id}</h2>
 <p>{stage>=4?'طلب مراجعة مسجل في المحاكاة':'لم تُسجل إحالة'} · المطالبة معلقة</p>
 <label><input type="checkbox" checked={reviewed} onChange={e=>mark(e.target.checked)}/> قرأت متطلبات المراجعة</label>
 {reviewed&&<p>يلزم تفويض ومراجعة قانونية ووثيقة موقعة. لا يُنشأ طلب خارجي.</p>}</article>
 if(['/dashboard','/audit/reports'].includes(path))return <p>{r.id} · قيمة الفاتورة {r.rent} دينار · {balance} · المحصّل صفر</p>
 return null
}
