import {finance} from './finance.mjs'
import {cases} from './cases.mjs'
import {tenant} from "./tenant.mjs"
import {enroll} from "./enroll.mjs"
import {owner} from "./owner.mjs"
// Independent synthetic pilot. No assets, no registration, no ERP imports.
const host='https://jawqhosoexluaclyzcew.supabase.co'
const names={owner:'المالك',tenant:'المستأجر',legal:'الشؤون القانونية',admin:'الإدارة',finance:'المالية'}
const headers={'Content-Type':'text/html;charset=utf-8','Cache-Control':'private,no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow'}
const html=(status,body='',extra={})=>new Response(`<!doctype html><html lang="ar" dir="rtl"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>أصولي | دخول الطيار</title><style>body{font:18px/1.8 system-ui;background:#eff6f5;color:#123445;margin:5vw auto;padding:16px;max-width:32rem}main{background:white;padding:7%;border-top:5px solid #008673;border-radius:16px}input,button{box-sizing:border-box;display:block;width:100%;font:inherit;margin:5px 0 18px;padding:8px;border:1px solid #799;border-radius:8px}button{background:#064f55;color:white}small{color:#79531a}code{overflow-wrap:anywhere}</style><main><b>أصولي · الطيار الخاص</b><br><small>حسابات مدعوّة وبيانات اصطناعية فقط. لا تدخل بيانات حقيقية.</small>${body}</main></html>`,{status,headers:{...headers,...extra}})
const login='<h1>دخول البوابة</h1><form method=post action="/session"><label>بريد الاختبار<input required type=email name=email autocomplete=username></label><label>كلمة المرور<input type=password required name=password autocomplete=current-password></label><label>رمز تطبيق المصادقة<input required name=otp inputmode=numeric autocomplete=one-time-code pattern="[0-9]{6}"></label><button>دخول</button></form>'
const cookie=t=>'__Host-pilot='+t+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(t?600:0)
const deny=()=>html(401,'<p>تعذّر تأكيد الدخول أو العضوية.</p><a href="/">العودة</a>',{'Set-Cookie':cookie('')})
const requireOK=x=>{if(!x)throw Error('denied')}
async function run(req,e,send){
 const {origin,pathname:p,search}=new URL(req.url)
 if(origin!==e.ORIGIN||!origin.startsWith('https://')||search)return html(404)
 if(p==='/'&&req.method==='GET')return html(200,login+(e.ENROLLMENTS?'<a href="/activate">تفعيل الدعوة</a>':''))
 if(e.ENROLLMENTS&&['/activate','/confirm'].includes(p))return enroll(req,e,send,html)
 const post=req.method==='POST'
 if(post?(!['/session','/logout','/sessions/end-others','/access/review'].includes(p)||req.headers.get('origin')!==origin||!/^application\/x-www-form-urlencoded(;|$)/i.test(req.headers.get('content-type')||'')):(req.method!=='GET'||p!=='/portal'&&!/^\/(statement|receipt|receipt-file|case-proof|page)\/[a-f0-9-]{36}$/.test(p)))return html(403)
 const ip=req.headers.get('CF-Connecting-IP')
 if(!ip||!e.PUBLIC_KEY?.startsWith('sb_publishable_'))return html(503)
 let token=(req.headers.get('Cookie')||'').match(/(?:^|; *)__Host-pilot=([\w.-]+)(?:;|$)/)?.[1]
 const call=async(path,body,auth=token)=>{
   const r=await send(host+path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{apikey:e.PUBLIC_KEY,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},redirect:'error',cache:'no-store'})
   requireOK(r.ok)
   return r.status===204?null:r.json()
 }
 const logout=()=>call('/auth/v1/logout?scope=local',{})
 if(p==='/logout'){
   let ok=false
   try{if(token){await logout();ok=true}}catch{}
   return html(ok?200:503,ok?'<a href="/">انتهت الجلسة</a>':'تعذّر تأكيد الإبطال. أُزيلت الجلسة المحلية.',{'Set-Cookie':cookie('')})
 }
 if(!(await e.IP.limit({key:ip+':'+p.split('/')[1]})).success)return html(429)
 const invites=JSON.parse(e.INVITES)
 const identify=async()=>{
   const u=await call('/auth/v1/user')
   const a=invites.find(x=>x.id===u.id&&x.email===u.email&&Date.parse(x.until)>Date.now())
   requireOK(u.email_confirmed_at&&a&&Object.hasOwn(names,a.role)&&u.factors?.some(f=>f.factor_type==='totp'&&f.status==='verified'&&f.id===a.factor))
   return a
 }
 let keep=false
 try{
   if(p==='/session'){
     token=null
     const bytes=[]
     for await(const chunk of req.body){requireOK(bytes.length+chunk.length<=1024);bytes.push(...chunk)}
     const d=new URLSearchParams(new TextDecoder().decode(Uint8Array.from(bytes)))
     const email=d.get('email')?.trim().toLowerCase(),password=d.get('password'),code=d.get('otp')
     requireOK(d.size===3&&email?.endsWith('@example.invalid')&&password&&/^\d{6}$/.test(code||''))
     const a=invites.find(x=>x.email===email&&Date.parse(x.until)>Date.now())
     requireOK(a)
     if(!(await e.ACCOUNT.limit({key:a.id})).success)return html(429)
     token=(await call('/auth/v1/token?grant_type=password',{email,password})).access_token
     requireOK(token&&await identify()===a)
     const path='/auth/v1/factors/'+encodeURIComponent(a.factor)
     const challenge=await call(path+'/challenge',{})
     requireOK(challenge.id)
     token=(await call(path+'/verify',{challenge_id:challenge.id,code})).access_token
   }
   requireOK(token)
   const a=await identify() // Auth verifies token before any claims are used
   const jwt=JSON.parse(atob(token.split('.')[1].replaceAll('-','+').replaceAll('_','/')))
   const now=Date.now()/1000
   requireOK(jwt.sub===a.id&&jwt.aal==='aal2'&&jwt.exp>now&&jwt.iat<=now+5&&jwt.iat>now-600&&jwt.session_id&&jwt.amr?.some(m=>m.method==='totp'&&m.timestamp>now-600))
   const rows=await call('/rest/v1/preview_accounts?select=kind,scope&user_id=eq.'+encodeURIComponent(a.id))
   requireOK(rows.length===1&&rows[0].kind===a.role&&rows[0].scope===a.scope)
   if(p==='/session'){requireOK(await call('/rest/v1/rpc/register_pilot',{})===true);keep=true;return html(303,'',{Location:'/portal','Set-Cookie':cookie(token)})}
   if(p==='/sessions/end-others'){
     const n=await call('/rest/v1/rpc/end_other_sessions',{})
     requireOK(Number.isSafeInteger(n)&&n>=0)
     return html(200,'تم إبطال الوصول من الجلسات الأخرى المسجلة. العدد: '+n+'<a href="/portal">العودة</a>')
   }
   if(p==='/access/review'){
     const bytes=[]
     for await(const chunk of req.body){
       if(bytes.length+chunk.length>256)return html(400)
       bytes.push(...chunk)
     }
     const fields=new URLSearchParams(new TextDecoder().decode(Uint8Array.from(bytes)))
     const ticket=fields.get('ticket'),expected=fields.get('expected'),decision=fields.get('decision')
     if(fields.size!==3||!/^[-a-f0-9]{36}$/.test(ticket)||!['pending','active'].includes(expected)||!['active','revoked','suspended'].includes(decision))return html(400)
     try{
       const result=await call('/rest/v1/rpc/review_tenant_access',{ticket,expected,decision})
       requireOK(result===decision)
       return html(200,'تم تسجيل القرار')
     }catch{
       // Separate HTTP transaction after rejection. No ticket, payload, IP or token.
       try{await call('/rest/v1/rpc/register_review_denial',{})}catch{return html(503)}
       return html(403,'تعذر اعتماد القرار')
     }
   }
   if(p.startsWith('/case-proof/')){
     if(e.CASE_LAB!=='synthetic'||origin!=='https://invite.invalid'||a.role!=='legal')return html(404)
     const doc=await call('/rest/v1/rpc/lab_file',{grant_id:p.split('/')[2]})
     if(!/^MOCK:[0-9a-f-]{36}$/.test(doc))return html(404)
     return new Response(doc,{headers:{...headers,'Content-Type':'text/plain','Content-Disposition':'attachment; filename="synthetic.txt"','Referrer-Policy':'no-referrer'}})
   }
   if(a.role==='tenant')return await tenant(p,call,html)
   if(p.startsWith('/receipt/')||p.startsWith('/receipt-file/'))return html(404)
   if(a.role==='owner')return await owner(p,call,html)
   if(p!=='/portal')return html(404)
   if(e.CASE_LAB==='synthetic'&&origin==='https://invite.invalid'&&['legal','admin'].includes(a.role))return await cases(a.role,call,html)
   if(['legal','admin'].includes(a.role))return html(200,'<h1>بوابة '+names[a.role]+'</h1><p>الوصول إلى السجلات مغلق في هذه التجربة.</p><form method=post action="/logout"><button>خروج</button></form>')
   if(e.CASE_LAB==='synthetic'&&origin==='https://invite.invalid'&&a.role==='finance')return await finance(call,html)
   const leases=await call('/rest/v1/preview_leases?select=id&order=id&limit=50')
   requireOK(Array.isArray(leases)&&leases.every(x=>/^[a-f0-9-]{36}$/.test(x.id)))
   return html(200,'<h1>بوابة '+names[a.role]+'</h1><h2>العقود المتاحة · أول ٥٠</h2>'+ (leases.map(x=>'<p><code>'+x.id+'</code></p>').join('')||'<p>لا توجد عقود متاحة.</p>')+'<form method=post action="/logout"><button>خروج</button></form>')
 }catch{return deny()}finally{if(p==='/session'&&token&&!keep)await logout().catch(()=>{})}
}
export default {async fetch(req,env){try{return await run(req,env,fetch)}catch{return html(503)}}}
export {run}

