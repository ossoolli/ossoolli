// Local pilot. Only administrator-issued synthetic identities can enroll.
// First-factor credentials never become a pilot session.
const setup=(token='',factor='')=>({'Set-Cookie':'__Host-setup='+token+'~'+factor+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?300:0)})
export async function enroll(req,e,send,html){
 const path=new URL(req.url).pathname
 const denied=()=>html(401,'تعذر تفعيل الدعوة. راجع المسؤول.',setup())
 if(req.method==='GET'&&path==='/activate')return html(200,`<h1>تفعيل الدعوة</h1>
 <form method=post action="/activate"><label>رمز الدعوة<input name=invite required type=password autocomplete=off></label>
 <label>كلمة مرور جديدة<input name=password type=password required minlength=14 maxlength=128 autocomplete=new-password></label>
 <button>إعداد المصادقة</button></form>`)
 if(req.method!=='POST'||req.headers.get('origin')!==e.ORIGIN||!/^application\/x-www-form-urlencoded(;|$)/i.test(req.headers.get('content-type')||''))return html(403)
 const ip=req.headers.get('CF-Connecting-IP')
 if(!ip||!(await e.IP.limit({key:ip+':setup'})).success)return html(429)
 let token='',retain=false
 async function auth(endpoint,body,method='POST'){
  const r=await send('https://jawqhosoexluaclyzcew.supabase.co/auth/v1'+endpoint,{method,redirect:'error',cache:'no-store',
   headers:{apikey:e.PUBLIC_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
  if(!r.ok)throw Error('auth')
  return r.status===204?null:r.json()
 }
 try{
  const bytes=[]
  for await(const chunk of req.body){if(bytes.length+chunk.length>2048)return denied();bytes.push(...chunk)}
  const d=new URLSearchParams(new TextDecoder().decode(Uint8Array.from(bytes)))
  const pending=JSON.parse(e.ENROLLMENTS).filter(x=>Date.parse(x.until)>Date.now()&&x.email.endsWith('@example.invalid'))
  if(path==='/activate'){
   const hash=d.get('invite'),password=d.get('password')
   if(d.size!==2||!password||password.length<14||password.length>128||!/^[-\w]{32,256}$/.test(hash))return denied()
   const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(hash))),x=>x.toString(16).padStart(2,'0')).join('')
   const a=pending.find(x=>x.fingerprint===fingerprint)
   if(!a||!(await e.ACCOUNT.limit({key:a.id})).success)return denied()
   const v=await auth('/verify',{type:'invite',token_hash:hash})
   token=v.access_token
   if(!token||v.user.id!==a.id||v.user.email!==a.email||!v.user.email_confirmed_at)return denied()
   if((await auth('/user',{password},'PUT')).id!==a.id)return denied()
   const f=await auth('/factors',{factor_type:'totp',issuer:'Ossoolli'})
   if(!/^[A-Z2-7]+=*$/.test(f.totp.secret)||!/^[-a-f0-9]{36}$/.test(f.id))return denied()
   retain=true
   return html(200,`<h1>ربط تطبيق المصادقة</h1><p>أدخل هذا المفتاح يدويًا في تطبيقك. لا تشاركه مع أحد.</p><code dir=ltr>${f.totp.secret}</code><form method=post action="/confirm"><label>رمز التحقق<input required inputmode=numeric name=otp pattern="[0-9]{6}"></label><button>تأكيد الربط</button></form>`,setup(token,f.id))
  }
  const match=(req.headers.get('cookie')||'').match(/(?:^|; *)__Host-setup=([\w.-]+)~([a-f0-9-]{36})(?:;|$)/)
  if(!match||d.size!==1||!/^\d{6}$/.test(d.get('otp')))return denied()
  token=match[1]
  const user=await auth('/user',undefined,'GET')
  const claims=JSON.parse(atob(token.split('.')[1].replaceAll('-','+').replaceAll('_','/')))
  if(claims.aal!=='aal1'||!(claims.iat>Date.now()/1000-300)||!pending.some(x=>x.id===user.id&&x.email===user.email)||!user.factors?.some(f=>f.id===match[2]&&f.status==='unverified'&&f.factor_type==='totp'))return denied()
  if(!(await e.ACCOUNT.limit({key:user.id})).success)return denied()
  const base='/factors/'+match[2]
  const challenge=await auth(base+'/challenge',{})
  const v=await auth(base+'/verify',{challenge_id:challenge.id,code:d.get('otp')})
  if(!v.access_token)return denied()
  token=v.access_token
  await auth('/logout?scope=local',{})
  token=''
  return html(200,'<h1>تم ربط التطبيق</h1><p>الدخول متاح بعد اعتماد العضوية وعامل التحقق من المسؤول.</p><a href="/">العودة للدخول</a>',setup())
 }catch{return denied()}finally{if(token&&!retain)await auth('/logout?scope=local',{}).catch(()=>{})}
}
