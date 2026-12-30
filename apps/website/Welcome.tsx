import logo from '../../logo-nav.png'
const actions:Record<string,string[][]>={
 'الإدارة':[['/owners','ابدأ بطلب إدارة عقار'],['/dashboard','تابع مراحل الطلب'],['/hq','استعرض المقر والسياسات'],['/auth/register','جرّب دعوة مستخدم']],
 'المالك':[['/properties','تحقق من أهلية التأجير'],['/portal/approvals','راجع الطلبات'],['/portal/ledger','افتح دفتر الحساب']],
 'المستأجر':[['/tenants','راجع فاتورتك'],['/operations/smart-lease','عاين العقد'],['/portal/dms','استعرض المستندات']],
 'المالية':[['/finance/invoices','راجع الفاتورة'],['/collections','تابع الاستحقاق'],['/portal/ledger','افحص القيد']],
 'القانون':[['/legal/ops','استعرض مراحل القضية'],['/insurance','راجع شروط المطالبة'],['/policies','اقرأ مسودات السياسات']]
}
export function Welcome({start}:{start:string}){
 return <section><img src={logo} alt="أصولي" width="130"/>
 <h1>بوابة {start}</h1>
 <p>يختار المالك المستأجر بنفسه. لا عمولة على المستأجر ولا نسبة افتراضية للمالك.</p>
 <div className="shortcuts">{actions[start].map(([path,title])=><a key={path} href={'#'+path}>{title}</a>)}</div>
 <p>هذه تجربة بملفات صناعية. تُمسح خطوات المحاكاة المحلية عند تحديث الصفحة. تبقى الطلبات التي يؤكد الخادم حفظها في قاعدة الاختبار.</p>
 <a href="#/users/profile">الصلاحيات وإنهاء الجلسة</a></section>
}
