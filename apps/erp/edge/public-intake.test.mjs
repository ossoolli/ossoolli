import {test} from 'node:test'
import assert from 'node:assert/strict'
import {publicIntake} from './public-intake.mjs'
const origin='https://review.invalid'
const env={SUPABASE_URL:'https://mock.supabase.co',LEAD_JWT:'test',PUBLISHABLE_KEY:'test-only',
 TURNSTILE_SECRET:'test',ALLOWED_ORIGINS:origin,LEAD_LIMIT:{limit:async()=>({success:true})}}
const body={key:crypto.randomUUID(),name:'تجربة',phone:'٠٧٠٠٠٠٠٠٠٠',consent:true,notice:'public-v1',turnstileToken:'test-response'}
const headers={Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'}
const challenge={success:true,hostname:'review.invalid',action:'lead'}
const submit=(data={},send=()=>{throw Error('unexpected')},settings={},extra={})=>publicIntake(
 new Request(origin+'/api/leads',{method:'POST',headers:{...headers,...extra},body:JSON.stringify({...body,...data})}),{...env,...settings},send)
test('reject consent, honeypot, extra fields, invalid shape, origin, oversized bodies and rate exhaustion',async()=>{
 for(const row of [{consent:false},{consent:'true'},{notice:'old'},{name:'a'},{name:'123'},{key:'x'},{website:'bot'},
  {phone:[]},{phone:'abc'},{need:[]},{notes:'x'},{utm_source:'x'},{turnstileToken:''}])
   assert.equal((await submit(row)).status,422)
 assert.equal((await submit({name:'ت'.repeat(2100)})).status,413)
 assert.equal((await submit({},undefined,{}, {Origin:'https://other.invalid'})).status,403)
 assert.equal((await submit({},undefined,{}, {'Content-Type':'application/jsonp'})).status,415)
 assert.equal((await submit({},undefined,{LEAD_LIMIT:null})).status,503)
 assert.equal((await submit({},undefined,{LEAD_LIMIT:{limit:async({key})=>({success:key!=='192.0.2.1'})}})).status,429)
})
test('verify action, host and explicit success before RPC',async()=>{
 for(const bad of [{action:'x'},{hostname:'elsewhere.invalid'},{success:false}]){
   let calls=0
   assert.equal((await submit({},()=>{calls++;return Response.json({...challenge,...bad})})).status,422)
   assert.equal(calls,1)
 }
})
test('RPC response must be a confirmed UUID, never reflect upstream errors',async()=>{
 const reference=crypto.randomUUID()
 for(const [code,value,want] of [[200,reference,201],[200,{},503],[500,reference,503],[409,null,409],[202,reference,503]]){
  const r=await submit({},(url,init)=>{
   if(url.startsWith('https://challenges.cloudflare.com/'))return Response.json(challenge)
   assert.equal(init.headers['Content-Profile'],'public')
   assert.equal(JSON.parse(init.body).p_phone,'+962700000000')
   return Response.json(value,{status:code})
  })
  assert.equal(r.status,want)
  assert.deepEqual(await r.json(),want===201?{reference}:null)
 }
 assert.equal((await submit()).status,503)
})
test('no fail-open on limiter outage, challenge timeout, malformed response or rejection',async()=>{
 let calls=0
 for(const limit of [()=>{throw Error()},()=>null,()=>({success:false})]){
   const r=await submit({},()=>calls++,{LEAD_LIMIT:{limit}})
   assert.ok([429,503].includes(r.status))
 }
 assert.equal(calls,0)
 for(const [answer,status] of [[()=>{throw Error('timeout')},503],[()=>new Response('bad'),422],[()=>new Response(null,{status:502}),422]]){
   let n=0
   const r=await submit({},(url,init)=>{
     n++
     assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify')
     assert.equal(init.redirect,'error')
     assert.ok(init.signal)
     return answer()
   })
   assert.equal(n,1)
   assert.equal(r.status,status)
 }
})
