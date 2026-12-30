import {createRoot} from 'react-dom/client'
import {useState,useEffect} from 'react'
import {Welcome} from '../../website/Welcome'
import {Ledger} from './Ledger'
import type {Contract,Owner} from './types/ossoolli'
import IconHome from './components/Icon/IconHome'
import titles from './policies.json'
import './theme.css'

const routes:Record<string,string>={
 '/':'الرئيسية','/dashboard':'الإدارة','/owners':'المالك','/properties':'العقار',
 '/operations/smart-lease':'العقد','/tenants':'المستأجر','/finance/invoices':'المالية',
 '/collections':'التحصيل','/legal/ops':'القانون','/insurance':'التأمين',
 '/portal/ledger':'المحاسبة','/tech':'التقنية','/security':'الأمن',
 '/audit/reports':'التقارير','/hq':'المقر','/policies':'مركز السياسات'
}
const roles:Record<string,string[]>={
 'الإدارة':Object.keys(routes),
 'المالك':['/','/owners','/properties','/operations/smart-lease','/portal/ledger'],
 'المستأجر':['/','/tenants','/operations/smart-lease'],
 'المالية':['/','/finance/invoices','/collections','/portal/ledger'],
 'القانون':['/','/legal/ops','/insurance','/policies']
}
const owner:Pick<Owner,'id'|'full_name'>={id:'TEST-O',full_name:'مالك تجريبي أ'}
const lease:Pick<Contract,'id'|'tenant_id'|'unit_id'|'rent_amount'>={
 id:'TEST-C',tenant_id:'TEST-T',unit_id:'TEST-U',rent_amount:300}
const steps=[
 ['/owners','تسجيل طلب إدارة تجريبي'],
 ['/operations/smart-lease','إعداد مسودة عقد'],
 ['/collections','محاكاة تأخر دفعة'],
 ['/legal/ops','تسجيل طلب مراجعة دعوى إخلاء ومطالبة'],
 ['/insurance','تسجيل انتظار فحص وثيقة التأمين']
]
function Policies(){
 const [query,set]=useState('')
 return <><label>ابحث في 48 مسودة <input type="search" value={query} onChange={e=>set(e.target.value)}/></label>
 <ol>{titles.map((title,i)=>title.includes(query)&&<li key={i} value={i+1}>{title} · غير نافذة</li>)}</ol></>
}
function App(){
 const [role,change]=useState('الإدارة')
 const [stage,set]=useState(0)
 const [path,go]=useState(location.hash.slice(1)||'/')
 useEffect(()=>{
   const sync=()=>go(location.hash.slice(1)||'/')
   window.addEventListener('hashchange',sync)
   return ()=>window.removeEventListener('hashchange',sync)
 },[])
 const allowed=roles[role]
 const next=steps[stage]
 const info:Record<string,string>={
 '/owners':owner.full_name+' · '+owner.id,
 '/properties':'وحدة صناعية للاختبار '+lease.unit_id,
 '/tenants':'مستأجر تجريبي '+lease.tenant_id+' · لا عمولة على المستأجر',
 '/operations/smart-lease':'مسودة '+lease.id+' · الوحدة '+lease.unit_id+' · تحتاج مراجعة المحامية',
 '/finance/invoices':'قيمة إيجار افتراضية '+lease.rent_amount+' دينار · لا نسبة افتراضية',
 '/collections':'القبض والتفويض والخصم مسودات متعارضة تحتاج اعتماداً. لا تحويل أموال.',
 '/legal/ops':'الحماية القانونية والعقود والخصوصية ومدد الاحتفاظ تتطلب مراجعة المحامية. لا رفع فعلي.',
 '/insurance':'بحث التعويض عند الموافقة على رفع دعوى إخلاء ومطالبة مشروط بالوثيقة الموقعة غير المفحوصة. لا نفاذ ولا ضمان لموعد.',
 '/tech':'تشغيل محلي دون اتصال بخدمات خارجية.',
 '/security':'الأدوار محاكاة للعرض فقط. يلزم التحقق من الهوية وعزل الصفوف قبل الربط.',
 '/hq':'سجل المراجعة · كل السياسات مسودات غير نافذة. الحزم الأصلية محفوظة في المقر.'
 }
 return <><header><strong><IconHome/> أصولي · بيانات صناعية فقط</strong>
 <label>محاكاة الدور <select value={role} onChange={e=>{change(e.target.value);location.hash='/'}}>
 {Object.keys(roles).map(r=><option key={r}>{r}</option>)}</select></label></header>
 <nav>{allowed.map(p=><a key={p} aria-current={p===path?'page':undefined} href={'#'+p}>{routes[p]}</a>)}</nav>
 <main>{!allowed.includes(path)?<section>المسار غير متاح لهذا الدور</section>:path==='/'?<Welcome start={role}/>:
 <section><h1>{routes[path]}</h1><p>{info[path]}</p>
 {path==='/policies'&&<Policies/>}
 {path==='/hq'&&<a href="#/policies">فهرس السياسات الـ48</a>}
 {path==='/portal/ledger'&&<Ledger amount={lease.rent_amount}/>}
 {['/audit/reports','/dashboard'].includes(path)&&<><h2>سجل المحاكاة · {stage} من 5</h2>
 <ol>{steps.slice(0,stage).map(([p,s])=><li key={p}>{s}</li>)}</ol>
 <button onClick={()=>set(0)}>تصفير التجربة</button></>}
 {role==='الإدارة'&&([...steps.map(s=>s[0]),'/dashboard'].includes(path))&&
 <article aria-live="polite">{!next?'انتهت المحاكاة دون أي إجراء فعلي':next[0]===path?
 <button onClick={()=>set(stage+1)}>{next[1]}</button>:<a href={'#'+next[0]}>التالي · {routes[next[0]]}</a>}</article>}
 </section>}</main></>
}
createRoot(document.getElementById('root')!).render(<App/>)
