// Offline fixture renderer only. Never import session, network or storage adapters here.
import {createRoot} from 'react-dom/client'
import {Board,Entry} from '../src/Board'
import type {RecordView} from '../src/Workspace'
const roles:Record<string,string>={owner:'المالك',tenant:'المستأجر',staff:'موظف الاستقبال',legal:'القانون',finance:'المالية',admin:'الإدارة'}
const e=(group:string,title:string,status:string,detail:string,amount?:string):Entry=>({group,title,status,detail,amount})
const tickets=[e('التذاكر','صيانة المصعد','للمراجعة','التحقق من بند الصيانة في عقد الوحدة قبل الإسناد.'),e('التذاكر','استفسار عن دفعة','مغلق','تمت مطابقة المرجع التوضيحي مع فاتورة آذار.')]
const cases=[e('القضايا','ملف ألف','للمراجعة','مراجعة الرصيد وإثباتات السداد قبل اقتراح إجراء.'),e('القضايا','ملف باء','بانتظار موافقة','اقتراح تسوية غير موقّع. لا دعوى قائمة.'),e('التفويضات','حدود التمثيل','للمراجعة','تدقيق نطاق التفويض قبل أي إجراء.'),e('المستندات','محضر التسليم','مسودة','فهرس توضيحي فقط. لا ملف مرفق أو بيانات شخصية.'),e('المستندات','تسلسل الإشعارات','مسودة','لم يُرسل إنذار. يلزم التحقق من صفة المبلّغ وآلية التبليغ.')]
const visits=[e('التكليفات','طلب شقة','للمراجعة','استفسار تجريبي عن إدارة شقة. لا توجد تفاصيل اتصال.'),e('التكليفات','طلب محفظة','قيد المتابعة','تحديد عدد الوحدات ونطاق التقرير المطلوب.'),e('التكليفات','طلب عمارة','مكتمل','توضيح نطاق العرض دون إرسال رسالة.'),e('المتابعة','مراجعة نطاق الخدمة','للمراجعة','التحقق من وجود عقد قائم دون جمع وثائق.')]
const internal=[e('المطابقة','حركة غير مخصصة','للمراجعة','لم تتحدد الوحدة بعد. خارج إجمالي المطابق.'),e('الدفتر','قيد استحقاق','متوازن','مثال تعليمي على قيد مدين ودائن متساويين. لا حركة أموال.','500.000'),e('الدفتر','قيد مطابقة','متوازن','مجموع الدفعتين المطابقتين.','300.000'),e('التسويات','فرق فترة سابقة','للمراجعة','يُسجّل الفرق في فترة مفتوحة مع مرجع الأصل بعد المراجعة.')]
const extras:Record<string,Entry[]>={
 owner:[...tickets,e('المستأجرون','شاغل الوحدة أ','مسودة','مرجع العقد فقط دون بيانات هوية.'),e('الإشعارات','رصيد آذار','للمراجعة','بقي ٢٠٠ دينار دون مطابقة. لا يعني ذلك ثبوت التعثّر.'),e('المطالبات','تغطية الإيجار','غير مفعّلة','لا وثيقة معتمدة أو مطالبة قائمة.')],
 tenant:[...tickets,e('الفواتير','أجرة آذار','مطابقة جزئية','طُوبق ٣٠٠ من ٥٠٠، والمتبقي ٢٠٠ دينار. لا عمولة على المستأجر.','500.000')],
 staff:visits,legal:cases,finance:internal,
 admin:[...internal,...visits,...cases,e('الصلاحيات','فريق الاستقبال','مقيّد','طلب مسند فقط دون تصدير جماعي.'),e('الصلاحيات','فريق الحسابات','مقيّد','المطابقة والكشوف دون صلاحية تحويل.'),e('التدقيق','فتح طلب اصطناعي','مسجّل','مثال لسجل بلا معلومات اتصال.'),e('التقارير','تقرير آذار','مسودة','مستحق واحد ودفعتان مطابقـتان.')]
}
const slips=[{receipt_id:'مطابقة أ',due_on:'آذار',amount_fils:'180000',value_date:'٨ آذار'},{receipt_id:'مطابقة ب',due_on:'آذار',amount_fils:'120000',value_date:'١٧ آذار'}]
const base={id:'عقد الساحة',unit:'وحدة أ',rent:500}
const finance:RecordView={...base,statements:[{version:1,due_on:'آذار',due_fils:'500000',paid_fils:'300000',fee_fils:null,expected_net_fils:null,mock_confirmed_fee_fils:'0',mock_confirmed_net_fils:'0',state:'review'}],receipts:slips}
const key=document.body.dataset.role!
const record=key==='tenant'?{...base,tenantReceipts:slips}:['admin','owner','finance'].includes(key)?finance:undefined
const rows=extras[key]
const labels=Array.from(new Set([...rows.map(r=>r.group),...(record?key==='tenant'?['العقود','الإيصالات']:['العقود','الاستحقاقات','المطابقة']:[])]))
const group=Number(new URLSearchParams(location.search).get('view')||0)
const current=labels[group-1]||'الكل'
createRoot(document.getElementById('root')!).render(<div className="frame">
 <header><strong>أصولي · جولة</strong><a href="index.html">الموقع</a><a href="login.html">تبديل البوابة</a></header>
 <nav aria-label="مساحات العمل">{['الكل',...labels].map((label,i)=><a key={label} href={'?view='+i} aria-current={label===current?'page':undefined}>{label}</a>)}</nav>
 <main><Board role={roles[key]} record={record} extra={rows} initial={current}/>
 <p>محاكاة فقط. لا حسابات أو حفظ أو تحويل أموال. لم تُعتمد أي تسوية أو مطالبة تأمين.</p></main></div>)
