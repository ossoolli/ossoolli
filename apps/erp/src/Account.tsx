import {useState} from 'react'
import IconUser from './components/Icon/IconUser'
import IconUsers from './components/Icon/IconUsers'

export function Register(){
 const [target,choose]=useState('المالك')
 const [show,display]=useState(false)
 return <article><IconUsers/> التسجيل العام مغلق. لا تدخل بيانات شخصية.
 <p>جرّب صياغة دعوة لحساب صناعي. لن يُنشأ حساب أو رابط دخول ولن تُرسل رسالة.</p>
 <label>الدور المقترح <select value={target} onChange={e=>{choose(e.target.value);display(false)}}>
 {['المالك','المستأجر','المالية','القانون'].map(role=><option key={role}>{role}</option>)}</select></label>
 <p><button onClick={()=>display(!show)}>{show?'إلغاء المسودة':'معاينة دعوة'}</button></p>
 {show&&<aside role="status">مسودة دعوة إلى بوابة {target} · الدخول بحساب تجريبي يفعّله المسؤول فقط.</aside>}
 </article>
}

export function Profile({role,unit,links}:{role:string,unit:string,links:string[]}){
 const [state,set]=useState('idle')
 async function end(){
    set('busy')
    try {
      const response=await fetch('/logout',{method:'POST',credentials:'same-origin',redirect:'error'})
      if(response.status!==204) throw Error()
      if('BroadcastChannel' in window)new BroadcastChannel('preview-session').postMessage('closed')
      document.body.textContent='انتهت جلسة العرض. أغلق النافذة الخاصة. للتجربة المحلية من جديد أعد تشغيل الخادم.'
    }catch{set('failed')}
 }
 return <article><IconUser/> حساب تجريبي · {role}
 <p>الوحدة المعروضة <bdi>{unit}</bdi></p>
 <details><summary>المسارات المتاحة لهذا الحساب</summary><ul>{links.map(label=><li key={label}>{label}</li>)}</ul></details>
 <p>لا يمكن تغيير الصلاحيات من الملف الشخصي. ينهي الخروج العرض على هذا المتصفح، ويعطّل الحساب المحلي حتى إعادة تشغيل الخادم.</p>
 <button disabled={state==='busy'} onClick={end}>إنهاء الجلسة</button>
 {state==='failed'&&<p role="alert">تعذر تأكيد الخروج. أغلق النافذة الخاصة وأوقف خادم المعاينة المحلي.</p>}
 </article>
}
