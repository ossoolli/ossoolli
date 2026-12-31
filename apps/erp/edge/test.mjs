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
    if(p==='/rest/v1/preview_issued'||p==='/rest/v1/preview_receipts'||p==='/rest/v1/preview_adjustments'||p==='/rest/v1/preview_statements')return Response.json([])
    if(p==='/rest/v1/preview_leases')return Response.json(scope==='A'?[{id:'A',unit:'u',rent:300}]:[])
    if(p==='/rest/v1/rpc/tenant_receipts')return Response.json([{receipt_id:'A-1',due_on:'2020-01-01',amount_fils:'500',value_date:'2020-02-01',fee:'private'}])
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
   assert.equal((await run('/api/records/B',kind)).status,404)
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
 async url=>Response.json(url.includes('/token?')?{access_token:'synthetic',expires_in:3600}:url.endsWith('/user')?{id:'test',email:'demo@example.invalid',email_confirmed_at:'now'}:[{kind:'owner',scope:'A'}]))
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
test('after Access, the landing page precedes Supabase sign-in and protected drafts',async()=>{
 const paths=[]
 const config={...env,ASSETS:{fetch:req=>{paths.push(new URL(req.url).pathname);return new Response('safe')}}}
 for(const p of ['/','/login','/portal','/api/me','/api/hq','/api/policies','/index.html']){
   const r=await handle(new Request(origin+p),config)
   if(p==='/portal')assert.match(await r.text(),/action="\/session"/)
   else assert.equal(r.status,['/','/login'].includes(p)?200:401)
 }
 assert.deepEqual(paths,['/home.html','/login.html'])
})

import worker from './worker.mjs'
import {accessStatus} from './access.mjs'
import {generateKeyPair, SignJWT} from 'jose'
const protectedEnv={...env,ACCESS_ISSUER:'https://example.cloudflareaccess.com',ACCESS_AUD:'test-app'}
test('the deployed handler protects all pages, credentials and APIs before any fetch',async()=>{
 for(const p of ['/','/login','/portal','/assets/test.js','/api/me','/api/hq','/api/policies','/session','/logout']){
   const req=new Request(origin+p,{method:['/session','/logout'].includes(p)?'POST':'GET'})
   assert.equal((await worker.fetch(req,env)).status,503)
   assert.equal((await worker.fetch(req,protectedEnv)).status,403)
 }
})
test('Access binds a signed user identity to the right issuer, audience and lifetime',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256')
 const other=await generateKeyPair('RS256')
 const check=async(overrides={},key=publicKey)=>{
   const assertion=await new SignJWT({type:'app',email:'test@example.invalid',sub:'synthetic',
     iss:protectedEnv.ACCESS_ISSUER,aud:[protectedEnv.ACCESS_AUD],exp:Math.floor(Date.now()/1000)+120,...overrides})
     .setProtectedHeader({alg:'RS256'}).sign(privateKey)
   return accessStatus(new Request(origin,{headers:{'Cf-Access-Jwt-Assertion':assertion}}),protectedEnv,()=>key)
 }
 assert.equal(await check(),200)
 for(const claims of [{iss:'https://invalid.example'},{aud:['other-app']},{exp:1},{email:''},{type:'org'}]){
   assert.equal(await check(claims),403)
 }
 assert.equal(await check({},other.publicKey),403)
})
test('owner referral requires origin, visible lease and confirmed database response',async()=>{
 for(const [kind,key,site,dbStatus,expected] of [
  ['owner','A',origin,201,201],['owner','B',origin,201,404],
  ['owner','A','https://other.invalid',201,403],['tenant','A',origin,201,403],
  ['owner','A',origin,409,409],['owner','A',origin,500,503]
 ]){
  let writes=0
  const request=new Request(origin+'/api/referral',{method:'POST',body:key,
   headers:{Cookie:'__Host-preview=synthetic',Origin:site}})
  const response=await handle(request,env,async(url,init)=>{
   assert.equal(init.headers.Authorization,'Bearer synthetic')
   switch(new URL(url).pathname){
    case '/auth/v1/user':return Response.json({id:'test'})
    case '/rest/v1/preview_accounts':return Response.json([{kind,scope:'A'}])
    case '/rest/v1/preview_leases':return Response.json([{id:'A',unit:'unit-A'}])
    case '/rest/v1/preview_referrals':
     writes++
     assert.deepEqual(JSON.parse(init.body),{property_id:'unit-A'})
     return new Response(null,{status:dbStatus})
    default:throw Error('unexpected request')
   }
  })
  assert.equal(response.status,expected)
  assert.equal(writes,[403,404].includes(expected)?0:1)
 }
})
test('owner-only statements, no transfer commands and scoped logout',async()=>{
 for(const role of ['owner','tenant','admin','finance','legal']){
  const response=await run('/api/records/A',role)
  assert.equal(response.status,200)
  const record=await response.json()
  for(const field of ['statements','adjustments','issued','receipts'])
   assert.equal(Object.hasOwn(record,field),['owner','finance','admin'].includes(role))
 }
 let revoked=false
 const logout=await handle(new Request(origin+'/logout',{method:'POST',headers:{Origin:origin,Cookie:'__Host-preview=synthetic'}}),env,async(url,init)=>{
   assert.equal(new URL(url).search,'?scope=local')
   assert.equal(init.headers.Authorization,'Bearer synthetic')
   revoked=true
   return new Response(null,{status:204})
 })
 assert.equal(revoked,true)
 assert.equal(logout.status,204)
 for(const path of ['/api/deductions','/api/reconciliation','/api/transfers']){
   const response=await handle(new Request(origin+path,{method:'POST',headers:{Origin:origin}}),env,()=>assert.fail('unexpected upstream'))
   assert.ok(response.status>=400)
 }
})
test('form posts require same-origin browser headers and an authenticated synthetic account',async()=>{
 const portal=await handle(new Request(origin+'/portal'),env)
 assert.equal(portal.headers.get('Referrer-Policy'),'same-origin')
 const key=crypto.randomUUID()
 const payload={key,phone:'0000000000',name:'TEST-ONLY',need:'',notice:'preview-v2',consent:true,website:''}
 const invoke=(changes,reply,site=origin)=>handle(new Request(origin+'/api/requests',{
  method:'POST',headers:{Cookie:'__Host-preview=synthetic',Origin:site,'Content-Type':'application/json'},
  body:JSON.stringify({...payload,...changes})
 }),env,async(url,opts)=>{
  switch(new URL(url).pathname){
   case '/auth/v1/user':return Response.json({id:'test'})
   case '/rest/v1/preview_accounts':return Response.json([{kind:'owner',scope:'A'}])
   case '/rest/v1/rpc/preview_request':
    assert.equal(new URL(url).search,'')
    assert.equal(JSON.parse(opts.body).p_key,key)
    return reply()
  }
  throw Error('unexpected request')
 })
 for(const invalid of [{consent:false},{notice:'old'},{website:'spam'},{actor:'test'},{name:'TEST123'},{phone:'invalid'}])
  assert.equal((await invoke(invalid)).status,422)
 assert.equal((await invoke({},null,'https://other.invalid')).status,403)
 for(const [reply,status] of [
  [()=>Response.json(key),201],[()=>Response.json('invalid'),503],
  [()=>Response.json({message:'DUPLICATE_REQUEST'},{status:400}),409],
  [()=>Response.json({message:'SLOW_DOWN'},{status:400}),429],
  [()=>new Response(null,{status:500}),503],[()=>{throw Error('offline')},503]
 ]){
  const result=await invoke({},reply)
  assert.equal(result.status,status)
  const data=await result.json()
  if(status===201)assert.equal(data.reference,key)
  else assert.equal(data,null)
 }
})
test('tenant receives only scoped receipt fields, never bank or owner metadata',async()=>{
 const row=await (await run('/api/records/A','tenant')).json()
 assert.deepEqual(row.tenantReceipts,[{receipt_id:'A-1',due_on:'2020-01-01',amount_fils:'500',value_date:'2020-02-01'}])
 assert.deepEqual(Object.keys(row).sort(),['id','rent','tenantReceipts','unit'])
 assert.equal((await run('/api/records/B','tenant')).status,404)
})

test('no shared document URL or cached authorization after revocation',async()=>{
 let live=true
 const reads=new Set()
 const request=()=>handle(new Request(origin+'/api/policies',{headers:{Cookie:'__Host-preview=synthetic'}}),env,async(url,init)=>{
   assert.equal(init.cache,'no-store')
   assert.equal(init.headers['Cache-Control'],'no-cache, no-store')
   assert.equal(init.redirect,'error')
   const {pathname,search}=new URL(url)
   if(pathname==='/auth/v1/user')return Response.json({id:'synthetic'})
   if(pathname==='/rest/v1/preview_accounts')return Response.json(live?[{kind:'legal'}]:[])
   assert.equal(pathname,'/storage/v1/object/authenticated/ossoolli-preview/drafts.json')
   assert.ok(live && search && !reads.has(search))
   reads.add(search)
   return Response.json(Array(48).fill({title:'test',body:'text',signedUrl:'forbidden'}))
 })
 for(let n=0;n<2;n++){
   const r=await request()
   assert.equal(r.status,200)
   assert.equal(r.headers.get('cache-control'),'private, no-store')
   assert.doesNotMatch(await r.text(),/forbidden/)
 }
 live=false
 assert.equal((await request()).status,403)
 assert.equal(reads.size,2)
 const failed=await handle(new Request(origin+'/logout',{method:'POST',headers:{Origin:origin,Cookie:'__Host-preview=synthetic'}}),env,async()=>new Response(null,{status:500}))
 assert.equal(failed.status,503)
 assert.match(failed.headers.get('set-cookie'),/Max-Age=0/)
})

test('activation binds verified email, rotates password and requires confirmed global logout',async()=>{
 const email='test@example.invalid',password=crypto.randomUUID()
 async function run(type,change=true,end=true,identity=email){
   const calls=[]
   const r=await handle(new Request(origin+'/activate',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({type,token_hash:crypto.randomUUID(),password})}),env,async(url,opts)=>{
    calls.push(opts.method+' '+url.split('/auth/v1/')[1])
    if(url.endsWith('/verify'))return Response.json({access_token:'temporary'})
    assert.equal(opts.headers.Authorization,'Bearer temporary')
    if(url.includes('/logout'))return new Response(null,{status:end?204:500})
    if(opts.method==='PUT'){
      assert.deepEqual(JSON.parse(opts.body),{password})
      return Response.json({id:'abc'},{status:change?200:400})
    }
    return Response.json({id:'abc',email,email_confirmed_at:'today'})
   },identity)
   assert.doesNotMatch(r.headers.get('set-cookie')||'',/temporary/)
   return [r.status,calls.at(-1)]
 }
 for(const type of ['invite','recovery'])assert.deepEqual(await run(type),[303,'POST logout?scope=global'])
 assert.deepEqual(await run('invite',false),[401,'POST logout?scope=local'])
 assert.deepEqual(await run('invite',true,false),[503,'POST logout?scope=global'])
 assert.deepEqual(await run('invite',true,true,'other@example.invalid'),[401,'POST logout?scope=local'])
 assert.deepEqual(await run('signup'),[401,undefined])
})
test('deny unassigned, ambiguous, unconfirmed and forged role logins before issuing cookie',async()=>{
 const email='pilot@example.invalid'
 for(const [rows,confirmed,extra] of [[[],true,{}],[[{kind:'owner',scope:'A'}],false,{}],[[{kind:'admin',scope:null}],true,{role:'admin'}],[[{kind:'admin'},{kind:'owner'}],true,{}],[[{kind:'tenant',scope:null}],true,{}]]){
   const r=await handle(new Request(origin+'/session',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({email,password:'test',...extra})}),env,async url=>{
    if(url.includes('/token?'))return Response.json({access_token:'test',expires_in:300})
    if(url.endsWith('/user'))return Response.json({id:'a',email,email_confirmed_at:confirmed?'today':null,user_metadata:{role:'admin'}})
    if(url.includes('/logout'))return new Response(null,{status:204})
    return Response.json(rows)
   },email)
   assert.equal(r.status,401)
   assert.equal(r.headers.has('set-cookie'),false)
 }
})
