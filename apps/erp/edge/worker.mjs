import {activate,form,admit} from './admission.mjs'
import {desk} from './desk.mjs'
import {intake} from './intake.mjs'
import {accessStatus} from './access.mjs'
import counts from '../../../docs/hq/counts.json' with {type:'json'}

const roles={admin:'الإدارة',finance:'المالية',legal:'القانون',owner:'المالك',tenant:'المستأجر'}
const secure={
 'Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
}
function json(value,status=200){return Response.json(value,{status,headers:secure})}
const login='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/site.css"><title>أصولي</title><a href="/">العودة إلى الموقع</a><h1>أصولي · حساب الاختبار</h1><form method="post" action="/session"><label>البريد <input name="email" type="email" required></label><label>كلمة المرور <input type="password" name="password" required></label><button>دخول</button></form></html>'
export async function handle(request,env,send=fetch,identity=null){
 const {origin,pathname:path}=new URL(request.url)
 if(!env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')||
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)||
    !origin.startsWith('https://')||origin!==env.PREVIEW_ORIGIN)return json(null,503)
 if(['/session','/activate'].includes(path)&&new URL(request.url).search)return json(null,400)
 if(path==='/activate'&&!identity)return json(null,403)
 if(path==='/activate'&&request.method==='GET')return new Response(form,{headers:{...secure,'Content-Type':'text/html; charset=utf-8'}})
 const auth=request.headers.get('Cookie')?.match(/(?:^|; *)__Host-preview=([^;]+)/)?.[1]
 const remote=(route,init={})=>send(env.SUPABASE_URL+route,{...init,cache:'no-store',redirect:'error',headers:{
    'Cache-Control':'no-cache, no-store',Pragma:'no-cache',
    apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',
    ...(auth&&route!='/auth/v1/token?grant_type=password'?{Authorization:'Bearer '+auth}:{})}})
 const redirect=(session,age,destination='/portal')=>new Response(null,{status:303,headers:{...secure,Location:destination,
   'Set-Cookie':'__Host-preview='+session+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age}})
 const deskPath=['/desk','/desk.js','/api/desk','/api/desk/contact'].includes(path)
 if(deskPath && env.REVIEW_DESK!=='synthetic-only')return json(null,404)
 const referral=path==='/api/referral'&&request.method==='POST'
 const lead=path==='/api/requests'&&request.method==='POST'
 if((lead||referral)&&request.headers.get('Origin')!==origin)return json(null,403)
 if(request.method==='POST'&&!referral&&!lead&&!deskPath){
    if(request.headers.get('Origin')!==origin)return json(null,403)
    if(path==='/logout'){
       const revoked=!auth||await remote('/auth/v1/logout?scope=local',{method:'POST'}).then(r=>r.ok).catch(()=>false)
       const headers=redirect('',0).headers
       headers.delete('Location')
       headers.set('Clear-Site-Data','"cache"')
       return new Response(null,{status:revoked?204:503,headers})
    }
    if(!['/session','/activate'].includes(path))return json(null,400)
    return admit(request,env,send,secure,redirect,roles,identity)
 }
 if(request.method!=='GET'&&!referral&&!lead&&!deskPath)return json(null,405)
 const pages=new Map([['/','/home.html'],['/login','/login.html'],...['/brand.png','/site.css','/cairo.woff2','/tajawal.woff2'].map(p=>[p,p])])
 async function serve(file){
    const asset=await env.ASSETS.fetch(new Request(new URL(file,origin)))
    const result=new Response(asset.body,asset)
    for(const [key,value] of Object.entries(secure))result.headers.set(key,value)
    return result
 }
 if(path==='/login'&&env.REVIEW_DESK==='synthetic-only'){
   const page=await serve('/login.html')
   return new Response((await page.text()).replace('</main>','<a class="button" href="/desk">موظف الاستقبال · التكليفات</a></main>'),{headers:{...secure,'Content-Type':'text/html; charset=utf-8'}})
 }
 if(pages.has(path))return serve(pages.get(path))
 const denied=()=>path==='/portal'?new Response(identity?login.replace('</html>',activate+'</html>'):login,{headers:{...secure,'Content-Type':'text/html; charset=utf-8'}}):json(null,401)
 if(!auth && path==='/desk' && request.method==='GET')
    return new Response(login.replace('<button>', '<input type="hidden" name="destination" value="desk"><button>'),{headers:{...secure,'Content-Type':'text/html; charset=utf-8'}})
 if(!auth)return denied()
 const user=await remote('/auth/v1/user')
 if(!user.ok)return denied()
 const {id,email,email_confirmed_at}=await user.json()
 if(identity&&(!email_confirmed_at||email?.toLowerCase()!==identity))return denied()
 if(!id)return denied()
 if(deskPath)return desk(request,remote,json,serve)
 const access=await remote('/rest/v1/preview_accounts?select=kind,scope&user_id=eq.'+encodeURIComponent(id))
 if(!access.ok)return json(null,403)
 const rows=await access.json()
 if(rows.length!==1)return json(null,403)
 const {kind,scope}=rows[0]
 if(!Object.hasOwn(roles,kind))return json(null,403)
 if(['owner','tenant'].includes(kind)&&!['A','B'].includes(scope))return json(null,403)
 if(lead)return intake(request,remote,json)
 if(referral||path==='/api/me'||path.startsWith('/api/records/')){
    if(referral&&kind!=='owner')return json(null,403)
    const leases=await remote('/rest/v1/preview_leases?select=id,unit,rent,referral&order=id')
    if(!leases.ok)return json(null,503)
    const list=await leases.json()
    if(!Array.isArray(list))return json(null,503)
    if(path==='/api/me')return json({intake:true,role:roles[kind],keys:list.map(row=>row.id)})
    const id=referral?await request.text():path.slice('/api/records/'.length)
    const row=list.find(item=>item.id===id)
    if(!row)return json({code:'NOT_FOUND'},404)
    if(!referral){
       if(kind==='tenant'){
         const result=await remote('/rest/v1/rpc/tenant_receipts',{method:'POST',body:JSON.stringify({p_contract:row.id})})
         if(!result.ok)return json(null,503)
         const slips=await result.json()
         if(!Array.isArray(slips))return json(null,503)
         const tenantReceipts=slips.map(({receipt_id,due_on,amount_fils,value_date})=>({receipt_id,due_on,amount_fils,value_date}))
         return json({id:row.id,unit:row.unit,rent:row.rent,tenantReceipts})
       }
       if(!['owner','admin','finance'].includes(kind))return json(row)
       const statement=await remote('/rest/v1/preview_statements?contract_id=eq.'+encodeURIComponent(row.id)+'&order=due_on.desc')
       if(!statement.ok)return json(null,503)
       const adjustments=await remote('/rest/v1/preview_adjustments?contract_id=eq.'+encodeURIComponent(row.id)+'&order=settlement_period.desc')
       if(!adjustments.ok)return json(null,503)
       const [issued,receipts]=await Promise.all([
         remote('/rest/v1/preview_issued?contract_id=eq.'+encodeURIComponent(row.id)+'&order=period.desc'),
         remote('/rest/v1/preview_receipts?contract_id=eq.'+encodeURIComponent(row.id)+'&order=due_on.desc')
       ])
       if(!issued.ok||!receipts.ok)return json(null,503)
       return json({...row,statements:await statement.json(),adjustments:await adjustments.json(),
        issued:await issued.json(),receipts:await receipts.json()})
    }
    const result=await remote('/rest/v1/preview_referrals',{method:'POST',body:JSON.stringify({property_id:row.unit})})
    return result.ok?json({saved:true},201):json(null,result.status===409?409:503)
 }
 if(path==='/api/hq')return kind==='admin'?json(counts):json(null,403)
 if(path==='/api/policies'){
    if(!['admin','legal'].includes(kind))return json(null,403)
    const object=await remote('/storage/v1/object/authenticated/ossoolli-preview/drafts.json?read='+crypto.randomUUID())
    if(!object.ok)return json(null,503)
    const drafts=await object.json()
    if(!Array.isArray(drafts)||drafts.length!==48||!drafts.every(d=>typeof d.title==='string'&&typeof d.body==='string'))return json(null,503)
    return json(drafts.map(({title,body})=>({title,body})))
 }
 if(path!=='/portal'&&!/^\/assets\/[\w.-]+$/.test(path))return json(null,404)
 return serve(path==='/portal'?'/index.html':path)
}
export default {async fetch(request,env){
 try{
   let identity
   const status=await accessStatus(request,env,undefined,email=>{identity=email})
   if(status!==200)return json(null,status)
   if(!identity)return json(null,403)
   if(request.method==='POST'&&['/session','/activate'].includes(new URL(request.url).pathname)){
     if(!env.AUTH_LIMIT)return json(null,503)
     const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity)))).join('-')
     if(!(await env.AUTH_LIMIT.limit({key})).success)return json(null,429)
   }
   return await handle(request,env,fetch,identity)
 }catch{return json(null,503)}
}}
