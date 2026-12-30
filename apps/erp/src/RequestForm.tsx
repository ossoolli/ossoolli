import {useState} from 'react'
export function RequestForm(){
 const [key,renew]=useState(()=>crypto.randomUUID())
 const [approved,approve]=useState(false)
 const [busy,wait]=useState(false)
 const [status,report]=useState('')
 const [saved,done]=useState(false)
 return <details><summary>طلب إدارة تجريبي</summary>
 <p>يحفظ هذا الاختبار بيانات اصطناعية فقط في قاعدة أصولي التجريبية في أيرلندا. لا تكتب بيانات شخصية أو معلومات عن مستأجرين. لا يرسل النموذج رسالة واتساب.</p>
 <form onChange={()=>{report('');renew(crypto.randomUUID())}} onSubmit={async e=>{
  e.preventDefault()
  if(!approved||busy||saved)return
  const data=Object.fromEntries(new FormData(e.currentTarget))
  wait(true)
  try{
   const res=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...data,consent:approved,notice:'preview-v2',key})})
   if(res.status===409){report('يوجد طلب مماثل. لم نؤكد إنشاء طلب جديد.');return}
   if(res.status===429){report('انتظر دقيقة قبل إعادة المحاولة.');return}
   if(res.status!==201)throw Error()
   const {reference}=await res.json()
   if(!reference)throw Error()
   report('تم حفظ الطلب التجريبي. المرجع '+reference);done(true)
  }catch{report('تعذّر تأكيد الحفظ. أعد المحاولة بنفس البيانات.')}
  finally{wait(false)}
 }}>
 <fieldset disabled={busy||saved}>
 <label>الاسم الاختباري <input name="name" defaultValue="TEST-DEMO" required pattern="TEST-[A-Z]{1,12}"/></label>
 <label>الهاتف الاختباري <input name="phone" defaultValue="0000000000" required pattern="0000[0-9]{6}"/></label>
 <label>نوع العقار (اختياري)<select name="need"><option value="">غير محدد</option><option value="apartment">شقة</option><option value="commercial">محل</option><option value="building">عمارة</option></select></label>
 <input name="website" hidden defaultValue=""/>
 <label><input type="checkbox" required checked={approved} onChange={e=>approve(e.target.checked)}/>أوافق على حفظ بيانات الاختبار وفق إشعار التجربة ٢.</label>
 <button disabled={!approved||busy||saved}>حفظ الطلب التجريبي</button>
 </fieldset><p role="status">{status}</p></form></details>
}
