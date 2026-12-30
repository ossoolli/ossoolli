import {test} from 'node:test'
import assert from 'node:assert/strict'
import {handle} from './worker.mjs'

const origin='https://demo.invalid'
const env={SUPABASE_URL:'https://mock.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_mock',PREVIEW_ORIGIN:origin,
 ASSETS:{fetch:()=>new Response('asset')}}
function run(path,kind='owner',scope='A',valid=true){
 const request=new Request(origin+path,{headers:{Cookie:'__Host-preview=synthetic'}})
 return handle(request,env,async url=>{
    const p=new URL(url).pathname
    if(p==='/auth/v1/user')return Response.json({id:'test',user_metadata:{role:'admin'}},{status:valid?200:401})
    if(p==='/rest/v1/preview_accounts')return Response.json([{kind,scope}])
    if(p==='/storage/v1/object/authenticated/ossoolli-preview/drafts.json')return Response.json(Array.from({length:48},()=>({title:'test',body:'test'})))
    throw Error('unexpected route')
 })
}
test('closed without configuration or session',async()=>{
 assert.equal((await handle(new Request(origin),{})).status,503)
 assert.equal((await handle(new Request(origin+'/api/me'),env)).status,401)
 assert.equal((await run('/api/me','admin',null,false)).status,401)
 assert.equal((await run('/api/me','tenant',null)).status,403)
 assert.equal((await run('/api/me','unknown')).status,403)
 assert.equal((await handle(new Request(origin+'/session',{method:'POST'}),env)).status,403)
})
test('ignore metadata, enforce scope before serving assets or API',async()=>{
 for(const kind of ['owner','tenant']){
   assert.equal((await run('/api/records/A',kind)).status,200)
   assert.equal((await run('/api/records/B',kind)).status,403)
   assert.equal((await run('/api/hq',kind)).status,403)
   assert.equal((await run('/api/policies',kind)).status,403)
 }
 assert.equal((await run('/api/policies','finance')).status,403)
 assert.equal((await run('/api/policies','legal')).status,200)
 assert.equal((await run('/api/hq','admin')).status,200)
 assert.equal((await run('/docs/hq/counts.json')).status,404)
 assert.equal((await run('/assets/main.js')).headers.get('cache-control'),'private, no-store')
})
test('sign-in cookie is short lived and not readable by scripts',async()=>{
 const r=await handle(new Request(origin+'/session',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({email:'demo@example.invalid',password:'synthetic'})}),env,
 async()=>Response.json({access_token:'synthetic',expires_in:3600}))
 assert.equal(r.status,303)
 assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=900/)
})
test('logout removes the session cookie only on same-origin POST',async()=>{
 const close=from=>handle(new Request(origin+'/logout',{method:'POST',headers:{Origin:from}}),env)
 assert.equal((await close('https://other.invalid')).status,403)
 const result=await close(origin)
 assert.equal(result.status,204)
 assert.match(result.headers.get('set-cookie'),/^__Host-preview=;.*Max-Age=0$/)
})
test('home and login are public, portal and draft reads require sign-in',async()=>{
 const paths=[]
 const config={...env,ASSETS:{fetch:req=>{paths.push(new URL(req.url).pathname);return new Response('safe')}}}
 for(const p of ['/','/login','/portal','/api/me','/api/hq','/api/policies','/index.html']){
   const r=await handle(new Request(origin+p),config)
   if(p==='/portal')assert.match(await r.text(),/action="\/session"/)
   else assert.equal(r.status,['/','/login'].includes(p)?200:401)
 }
 assert.deepEqual(paths,['/home.html','/login.html'])
})
