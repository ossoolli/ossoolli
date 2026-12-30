import {accessStatus} from './access.mjs'
import counts from '../../../docs/hq/counts.json' with {type:'json'}

const roles={admin:'الإدارة',finance:'المالية',legal:'القانون',owner:'المالك',tenant:'المستأجر'}
const records={A:{id:'TEST-C-A',unit:'TEST-U-A',rent:300},B:{id:'TEST-C-B',unit:'TEST-U-B',rent:450}}
const secure={
 'Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
}
function json(value,status=200){return Response.json(value,{status,headers:secure})}
const login='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/site.css"><title>أصولي</title><a href="/">العودة إلى الموقع</a><h1>أصولي · حساب الاختبار</h1><form method="post" action="/session"><label>البريد <input name="email" type="email" required></label><label>كلمة المرور <input type="password" name="password" required></label><button>دخول</button></form></html>'
export async function handle(request,env,send=fetch){
 const {origin,pathname:path}=new URL(request.url)
 if(!env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')||
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)||
    !origin.startsWith('https://')||origin!==env.PREVIEW_ORIGIN)return json(null,503)
 const auth=request.headers.get('Cookie')?.match(/(?:^|; *)__Host-preview=([^;]+)/)?.[1]
 const remote=(route,init={})=>send(env.SUPABASE_URL+route,{...init,redirect:'error',headers:{
    apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',
    ...(auth&&route!='/auth/v1/token?grant_type=password'?{Authorization:'Bearer '+auth}:{})}})
 const redirect=(session,age)=>new Response(null,{status:303,headers:{...secure,Location:'/portal',
   'Set-Cookie':'__Host-preview='+session+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age}})
 if(request.method==='POST'){
    if(request.headers.get('Origin')!==origin)return json(null,403)
    if(path==='/logout'){
       const headers=redirect('',0).headers
       headers.delete('Location')
       return new Response(null,{status:204,headers})
    }
    if(path!=='/session'||!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))return json(null,400)
    const data=await request.formData()
    const response=await remote('/auth/v1/token?grant_type=password',{method:'POST',
      body:JSON.stringify({email:data.get('email'),password:data.get('password')})})
    if(!response.ok)return json(null,401)
    const result=await response.json()
    if(!result.access_token)return json(null,401)
    return redirect(result.access_token,Math.min(900,result.expires_in||900))
 }
 if(request.method!=='GET')return json(null,405)
 const pages=new Map([['/','/home.html'],['/login','/login.html'],...['/brand.png','/site.css','/cairo.woff2','/tajawal.woff2'].map(p=>[p,p])])
 async function serve(file){
    const asset=await env.ASSETS.fetch(new Request(new URL(file,origin)))
    const result=new Response(asset.body,asset)
    for(const [key,value] of Object.entries(secure))result.headers.set(key,value)
    return result
 }
 if(pages.has(path))return serve(pages.get(path))
 const denied=()=>path==='/portal'?new Response(login,{headers:{...secure,'Content-Type':'text/html; charset=utf-8'}}):json(null,401)
 if(!auth)return denied()
 const user=await remote('/auth/v1/user')
 if(!user.ok)return denied()
 const {id}=await user.json()
 if(!id)return denied()
 const access=await remote('/rest/v1/preview_accounts?select=kind,scope&user_id=eq.'+encodeURIComponent(id))
 if(!access.ok)return json(null,403)
 const rows=await access.json()
 if(rows.length!==1)return json(null,403)
 const {kind,scope}=rows[0]
 if(!Object.hasOwn(roles,kind))return json(null,403)
 const personal=['owner','tenant'].includes(kind)
 if(personal&&!Object.hasOwn(records,scope))return json(null,403)
 const keys=personal?[scope]:['A','B']
 if(path==='/api/me')return json({role:roles[kind],keys})
 if(path.startsWith('/api/records/')){
    const key=path.slice('/api/records/'.length)
    return keys.includes(key)?json(records[key]):json(null,403)
 }
 if(path==='/api/hq')return kind==='admin'?json(counts):json(null,403)
 if(path==='/api/policies'){
    if(!['admin','legal'].includes(kind))return json(null,403)
    const object=await remote('/storage/v1/object/authenticated/ossoolli-preview/drafts.json')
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
   const status=await accessStatus(request,env)
   if(status!==200)return json(null,status)
   return await handle(request,env)
 }catch{return json(null,503)}
}}
