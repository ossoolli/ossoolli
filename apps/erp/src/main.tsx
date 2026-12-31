import {RequestForm} from './RequestForm'
import {Register,Profile} from './Account'
import {CaseReview,Approvals,Documents,Decision} from './Portal'
import {createRoot} from 'react-dom/client'
import {useState,useEffect} from 'react'
import {Welcome} from '../../website/Welcome'
import {Policies,HQ,Detail,get,Session,RecordView} from './Workspace'
import type {Contract,Owner} from './types/ossoolli'
import IconHome from './components/Icon/IconHome'

import './theme.css'
import {Board} from './Board'
import './board.css'

const routes:Record<string,string>={
 '/':'ملخص الحساب','/tickets':'تذاكر الدعم','/mandates':'التفويضات','/notices':'الإشعارات','/teams':'الفريق والصلاحيات','/users/profile':'حسابي','/auth/register':'الدعوات','/dashboard':'الإدارة','/owners':'المالك','/properties':'العقار',
 '/operations/smart-lease':'العقد','/tenants':'المستأجر','/finance/invoices':'المالية',
 '/collections':'التحصيل','/legal/ops':'القانون','/insurance':'التأمين',
 '/portal/ledger':'المحاسبة','/portal/dms':'المستندات','/portal/approvals':'الموافقات','/tech':'التقنية','/security':'الأمن',
 '/audit/reports':'التقارير','/hq':'المقر','/policies':'مركز السياسات'
}
const roles:Record<string,string[]>={
 'الإدارة':Object.keys(routes),
 'المالك':['/','/tickets','/notices','/insurance','/portal/approvals','/portal/dms','/owners','/properties','/operations/smart-lease','/portal/ledger'],
 'المستأجر':['/','/tickets','/notices','/portal/dms','/tenants','/operations/smart-lease'],
 'المالية':['/','/finance/invoices','/collections','/portal/ledger'],
 'القانون':['/','/mandates','/legal/ops','/insurance','/policies']
}
const steps=[
 ['/owners','تسجيل طلب إدارة تجريبي'],
 ['/operations/smart-lease','إعداد مسودة عقد'],
 ['/collections','محاكاة تأخر دفعة'],
 ['/legal/ops','تسجيل طلب مراجعة دعوى إخلاء ومطالبة'],
 ['/insurance','تسجيل انتظار فحص وثيقة التأمين']
]
function App(){
 const [session,login]=useState<Session>()
 const [selected,select]=useState('')
 const [record,load]=useState<RecordView>()
 const [error,fail]=useState(false)
 useEffect(()=>{get<Session>('me').then(s=>{login(s);select(s.keys[0])}).catch(()=>fail(true))},[])
 useEffect(()=>{
   if(!selected)return
   let active=true
   get<RecordView>('records/'+selected).then(r=>{if(active)load(r)}).catch(()=>{if(active)fail(true)})
   return ()=>{active=false}
 },[selected])
 if(error)return <section role="alert">تعذّر التحقق من الحساب أو صلاحية الجلسة. <a href="/login">العودة للدخول</a></section>
 if(session&&!session.keys.length)return <>{session.intake&&<RequestForm/>}<p>لا توجد عقود مرتبطة بهذا الحساب حتى الآن.</p></>
 if(!session||!record)return <p role="status">تحميل الحساب…</p>
 return <>{session.intake&&<details><summary>طلب تواصل تجريبي</summary><RequestForm/></details>}{session.keys.length>1&&<label>ملف الاختبار <select value={selected} onChange={e=>{load(undefined);select(e.target.value)}}>
 {session.keys.map(k=><option key={k}>{k}</option>)}</select></label>}
 {session.role==='المالك'&&record.referral!==undefined&&<Referral key={selected} record={record}/>}
 <Workspace key={selected} role={session.role} record={record}/></>
}
function Referral({record}:{record:RecordView}){
 const [state,change]=useState(record.referral||'')
 async function submit(){
   change('saving')
   try{
     const result=await fetch('/api/referral',{method:'POST',body:record.id})
     if(!result.ok)throw Error()
     const updated=await get<RecordView>('records/'+record.id)
     if(!updated.referral)throw Error()
     change(updated.referral)
   }catch{change('error')}
 }
 return <section aria-live="polite"><h2>إحالة تجريبية للوحدة</h2>
 <p>طلب مراجعة فقط. لا يُجرى تقييم ائتماني ولا تُرسل رسائل.</p>
 {!state?<button onClick={submit}>تسجيل طلب مراجعة</button>:
 <p>{state==='saving'?'جارٍ التحقق…':state==='error'?'تعذر تأكيد الحفظ. حدّث الصفحة للتحقق.':state==='pending_consent'?'سُجل الطلب بانتظار الموافقات.':'الطلب مسجل.'}</p>}</section>
}
function Workspace({role,record}:{role:string,record:RecordView}){
 const owner:Pick<Owner,'id'|'full_name'>={id:record.unit,full_name:'مالك تجريبي'}
 const lease:Pick<Contract,'id'|'tenant_id'|'unit_id'|'rent_amount'>={id:record.id,tenant_id:'TEST-T-'+record.unit,unit_id:record.unit,rent_amount:record.rent}
 const [stage,set]=useState(0)
 const [decision,decide]=useState<Decision>('pending')
 const [ready,allow]=useState(true)
 const [path,go]=useState(location.hash==='#/starter'?'/':location.hash.slice(1)||'/')
 useEffect(()=>{
   const sync=()=>go(location.hash==='#/starter'?'/':location.hash.slice(1)||'/')
   window.addEventListener('hashchange',sync)
   return ()=>window.removeEventListener('hashchange',sync)
 },[])
 const allowed=Array.from(new Set([...roles[role],'/users/profile']))
 const next=steps[stage]
 const info:Record<string,string>={
 '/tickets':'لا توجد خدمة تذاكر متصلة بهذا الحساب. لا تُدخل معلومات شخصية.',
 '/notices':'لا يوجد مصدر إشعارات متصل. لا يتم إرسال رسائل.',
 '/mandates':'لا يوجد مصدر تفويضات معتمد. مراجعة القضية لا تمنح وكالة.',
 '/teams':'دليل صلاحيات العرض. عضويات الفريق تُدار على الخادم ولا يمكن تعديلها من هنا.',
 '/owners':owner.full_name+' · '+owner.id,
 '/properties':'وحدة صناعية للاختبار '+lease.unit_id,
 '/tenants':'مستأجر تجريبي '+lease.tenant_id+' · لا عمولة على المستأجر',
 '/operations/smart-lease':'مسودة '+lease.id+' · الوحدة '+lease.unit_id+' · تحتاج مراجعة المحامية',
 '/finance/invoices':'قيمة إيجار افتراضية '+lease.rent_amount+' دينار · لا نسبة افتراضية',
 '/collections':'البنك المرخّص وحده يستلم ويخصم ويودع بعد التعاقد والاعتماد. تسجّل أصولي الالتزامات وتطابق الدفعات وتصدر الكشوفات. لا ربط مصرفي فعلي.',
 '/legal/ops':'الحماية القانونية والعقود والخصوصية ومدد الاحتفاظ تتطلب مراجعة المحامية. لا رفع فعلي.',
 '/insurance':'التأمين قيد الدراسة وغير متاح للاشتراك حالياً. لا وعود بالتعويض قبل اعتماد الشروط والوثيقة.',
 '/tech':'تشغيل محلي دون اتصال بخدمات خارجية.',
 '/security':'يتحقق الخادم من حساب الاختبار ونطاقه محلياً. يلزم التحقق من الهوية وعزل الصفوف قبل الربط.',
 '/hq':'سجل المراجعة · كل السياسات مسودات غير نافذة. الحزم الأصلية محفوظة في المقر.'
 }
 return <div className="frame"><header><strong><IconHome/> أصولي</strong>
 <a href="/">الموقع العام</a><span>حساب الاختبار · {role}</span><a href="#/users/profile">إدارة الجلسة</a></header>
 <nav>{allowed.map(p=><a key={p} aria-current={p===path?'page':undefined} href={'#'+p}>{routes[p]}</a>)}</nav>
 <main>{!allowed.includes(path)?<section>المسار غير متاح لهذا الدور</section>:path==='/'?<><Board role={role} record={record}/><Welcome start={role}/></>:
 <section><h1>{routes[path]}</h1><p>{info[path]}</p>
 {record.tenantReceipts&&path==='/tenants'&&<section><h2>إيصالات مطابقة الإيجار التجريبية</h2>
 <p>تظهر الدفعات المطابقة السارية فقط. لا يمثّل الإيصال إثبات تحويل مصرفي.</p>
 {!record.tenantReceipts.length&&<p>لا توجد دفعات مطابقة.</p>}
 {record.tenantReceipts.map(s=><article key={s.receipt_id}>
 <h3>إيصال <bdi>{s.receipt_id}</bdi></h3>
 <p>استحقاق <bdi>{s.due_on}</bdi><br/>تاريخ القيمة <bdi>{s.value_date}</bdi><br/>المبلغ <bdi>{s.amount_fils}</bdi> فلس</p>
 </article>)}</section>}
 {record.statements&&['/dashboard','/collections','/audit/reports','/portal/ledger'].includes(path)&&<section>
 <h2>كشف المطابقة التجريبي · بالفلس</h2>
 {!record.statements.length&&<p>لم تُسجّل استحقاقات لهذا العقد.</p>}
 {record.statements.map(s=><article key={s.due_on+'-'+s.version}>
 <h3>{s.due_on} · نسخة العقد {s.version}</h3>
 <p>المستحق {s.due_fils} · المطابق {s.paid_fils}</p>
 <p>عمولة المالك المتوقعة {s.fee_fils??'غير محددة'} · الصافي المتوقع {s.expected_net_fils??'غير محدد'}</p>
 <p>تأكيد تجريبي فقط · الخصم {s.mock_confirmed_fee_fils} · الإيداع {s.mock_confirmed_net_fils}</p>
 <p>{s.state==='matched_mock'?'مطابقة اصطناعية فقط':s.state==='awaiting_bank'?'بانتظار تأكيد البنك':'تحتاج مراجعة'}</p>
 </article>)}
 {record.issued?.map(item=><article key={item.id}><h3>كشف مغلق · {item.period}</h3><p>صافي متوقع {item.expected_net_fils} فلس · مرجع {item.id}</p></article>)}
 {record.receipts?.map(item=><p key={item.receipt_id}>إيصال مطابقة تجريبي {item.receipt_id} · استحقاق {item.due_on} · {item.amount_fils} فلس</p>)}
 {record.adjustments?.map(a=><article key={a.origin_period+a.settlement_period+a.version}>
 <h3>تسوية {a.settlement_period} عن استحقاق {a.origin_period}</h3>
 <p>فرق المحصّل {a.receipt_delta_fils} · فرق العمولة {a.fee_delta_fils} · فرق الصافي {a.net_delta_fils}</p>
 </article>)}</section>}
 {path==='/teams'&&Object.entries(roles).map(([name,links])=><details key={name}><summary>{name} · {links.length}</summary>{links.map(x=>routes[x]).join('، ')}</details>)}
 {path==='/policies'&&<Policies/>}
 {path==='/users/profile'&&<Profile role={role} unit={record.unit} links={allowed.map(p=>routes[p])}/>}
 {path==='/auth/register'&&<Register/>}
 {path==='/portal/approvals'&&<Approvals id={record.id} value={decision} decide={decide}/>}
 {path==='/portal/dms'&&<Documents id={record.id}/>}
 {path==='/legal/ops'&&<CaseReview/>}
 {path==='/hq'&&<HQ/>}
 <Detail allow={allow} key={path} record={record} path={path} stage={stage}/>
 {['/audit/reports','/dashboard'].includes(path)&&<><h2>سجل المحاكاة · {stage} من 5</h2>
 <ol>{steps.slice(0,stage).map(([p,s])=><li key={p}>{s}</li>)}</ol>
 <button onClick={()=>set(0)}>تصفير التجربة</button></>}
 {role==='الإدارة'&&([...steps.map(s=>s[0]),'/dashboard'].includes(path))&&
 <article aria-live="polite">{!next?'انتهت المحاكاة دون أي إجراء فعلي':next[0]===path?
 <button disabled={stage===1&&!ready} onClick={()=>set(stage+1)}>{next[1]}</button>:<a href={'#'+next[0]}>التالي · {routes[next[0]]}</a>}</article>}
 </section>}</main></div>
}
if('BroadcastChannel' in window){
 const sessions=new BroadcastChannel('preview-session')
 sessions.onmessage=e=>{if(e.data==='closed')document.body.textContent='انتهت جلسة العرض.'}
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
createRoot(document.getElementById('root')!).render(<App/>)
