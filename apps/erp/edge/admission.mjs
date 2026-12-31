// Only mounted behind verified Access. No signup, invite generation or metadata roles.
export const activate='<a href="/activate">تفعيل دعوة أو إعادة تعيين كلمة المرور</a>'
export const form='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تفعيل الحساب</title><link rel="stylesheet" href="/site.css"><main><h1>تفعيل حساب مدعوّ</h1><p>لا يمنح التفعيل صلاحيات. استخدم رمزًا أرسله المسؤول عبر القناة المعتمدة فقط.</p><form method="post" action="/activate"><label>نوع الرمز<select name="type"><option value="invite">دعوة</option><option value="recovery">استرداد</option></select></label><label>رمز التحقق<input name="token_hash" autocomplete="one-time-code" required></label><label>كلمة مرور جديدة<input type="password" name="password" minlength="14" maxlength="128" autocomplete="new-password" required></label><button>حفظ وإنهاء الجلسات</button></form><a href="/portal">العودة للدخول</a></main></html>'

export async function admit(request,env,send,secure,redirect,roles,identity){
 const activation=new URL(request.url).pathname==='/activate'
 const message=(status,text)=>new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>أصولي</title><link rel="stylesheet" href="/site.css"><main><p role="alert">'+text+'</p><a href="/portal">العودة للدخول</a></main></html>',{status,headers:{...secure,'Content-Type':'text/html; charset=utf-8'}})
 const fail=()=>message(401,'تعذّر تأكيد الحساب والصلاحية. راجع بيانات الدخول أو مسؤول الدعوة.')
 if(!request.body || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type')||''))return fail()
 const chunks=[]
 for await(const chunk of request.body){
   if(chunks.length+chunk.length>4096)return message(413,'الطلب كبير جدًا.')
   chunks.push(...chunk)
 }
 const data=new URLSearchParams(new TextDecoder().decode(Uint8Array.from(chunks)))
 const fields=activation?['type','token_hash','password']:['email','password','destination']
 for(const key of data.keys())if(!fields.includes(key)||data.getAll(key).length!==1)return fail()
 const password=data.get('password'),email=data.get('email')?.trim().toLowerCase()
 const desk=data.get('destination')==='desk'
 if(!password||password.length>128||desk&&env.REVIEW_DESK!=='synthetic-only')return fail()
 const type=data.get('type'),token_hash=data.get('token_hash')
 if(activation?(!['invite','recovery'].includes(type)||!/^\w[\w-]{31,255}$/.test(token_hash)||password.length<14):
 (!email||email.length>254||!email.includes('@')||identity&&identity!==email))return fail()
 const call=(route,method,body,token)=>send(env.SUPABASE_URL+route,{redirect:'error',cache:'no-store',method,
  headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
 const response=activation?await call('/auth/v1/verify','POST',{type,token_hash}):await call('/auth/v1/token?grant_type=password','POST',{email,password})
 if(response.status===429)return message(429,'محاولات كثيرة. حاول لاحقاً.')
 if(!response.ok)return fail()
 const {access_token:token,expires_in:ttl}=await response.json()
 if(typeof token!=='string'||!/^[-\w.]+$/.test(token))return fail()
 let issued=false,changed=false,revoked=false
 try{
   const verified=await call('/auth/v1/user','GET',undefined,token)
   if(!verified.ok)return fail()
   const user=await verified.json()
   if(!user.id||!user.email_confirmed_at||!user.email||user.email.toLowerCase()!==(identity||email))return fail()
   if(activation){
     const result=await call('/auth/v1/user','PUT',{password},token)
     changed=result.ok&&(await result.json()).id===user.id
   }else{
     if(!Number.isInteger(ttl)||ttl<1)return fail()
     const res=desk?await call('/rest/v1/rpc/desk_requests','POST',{p_reference:null},token):
       await call('/rest/v1/preview_accounts?select=kind,scope&user_id=eq.'+encodeURIComponent(user.id),'GET',undefined,token)
     if(!res.ok)return fail()
     const rows=await res.json()
     if(!Array.isArray(rows))return fail()
     if(!desk){
       if(rows.length!==1||!Object.hasOwn(roles,rows[0].kind))return fail()
       if(['owner','tenant'].includes(rows[0].kind)?!['A','B'].includes(rows[0].scope):rows[0].scope!==null)return fail()
     }
     const cookie=redirect(token,Math.min(900,ttl),desk?'/desk':'/portal')
     issued=true
     return cookie
   }
 }finally{
   if(!issued)revoked=await call('/auth/v1/logout?scope='+(changed?'global':'local'),'POST',undefined,token).then(r=>r.ok).catch(()=>false)
 }
 if(!changed)return fail()
 if(!revoked)return message(503,'تغيّرت كلمة المرور وتعذّر تأكيد إنهاء الجلسات. راجع المسؤول.')
 return redirect('',0,'/portal')
}
