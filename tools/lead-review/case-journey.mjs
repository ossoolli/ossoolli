import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import pg from 'pg'
import {chromium} from 'playwright-core'
import {loopback} from './owner-test.mjs'
export async function caseJourney(c,list,login,ops,owner,go,rpc){
 const lawyer=await login(list[3]),foreign=await login(list[6])
 const key=list[0].lease,k=id(),fresh=id(),uid=list[0].uid,l=list[3].uid
 const queue=t=>rpc(t,'lab_queue',{})
 const proof=async(purpose,{ticket=k,issuer=uid,lawyer=l,amount=300000,expired=false,held=0}={})=>{
  const ref=id(),doc=id()
  await c.query("insert into ossoolli_preview.documents values($1,$2,'case')",[doc,key])
  await c.query(`insert into ossoolli_preview.lab_inputs(ref,contract_id,case_id,purpose,document_id,issuer,lawyer,amount,held,valid_to,digest)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()+$10::interval,sha256(convert_to('MOCK:'||$5::uuid::text,'UTF8')))`,
    [ref,key,purpose==='overdue'?null:ticket,purpose,doc,issuer,lawyer,amount,held,expired?'-1 hour':'1 hour'])
  return ref
 }
 let v=0
 const step=async(t,op,ref=null,reason=null,ticket=k,expected=v)=>{
  const status=reason==='CASE_DENIED'?403:reason?400:200
  const result=await rpc(t,'lab_step',{k:ticket,op,expected,proof:ref},status)
  if(reason){assert.equal(result.message,reason);assert.equal(result.code,status===403?'42501':'P0001')}
  else {assert.equal(result,op==='late'?0:expected+1);v=result}
 }
 const stages=['late','follow_up','settlement_proposed','formal_notice','lawsuit_approved','lawsuit_filed','recovered']
 for(const [i,src] of stages.entries())for(const [j,dst] of stages.entries()){
  const result=await c.query('select ossoolli_preview.lab_edge($1,$2) ok',[src,dst])
  assert.equal(result.rows[0].ok,j===i+1)
 }
 await step(ops,'late',await proof('overdue',{held:300000}),'LATE_BLOCKED')
 await step(ops,'late',await proof('overdue'))
 await step(ops,'lawsuit_approved',null,'INVALID_EDGE')
 await step(ops,'assign',null,'CONSENT_REQUIRED')
 const revoked=await proof('assignment')
 await step(foreign,'assignment',revoked,'CASE_DENIED')
 await step(owner,'assignment',await proof('assignment',{issuer:list[6].uid}),'CONSENT_DENIED')
 await step(owner,'assignment',await proof('assignment',{lawyer:list[2].uid}),'CONSENT_DENIED')
 await step(owner,'assignment',await proof('assignment',{expired:true}),'PROOF_SCOPE')
 await step(owner,'assignment',revoked)
 // Revocation takes the lock first. A stale activation waits and cannot survive it.
 const a=new pg.Client(),b=new pg.Client()
 await a.connect();await b.connect()
 try{
  for(const [conn,cookie] of [[a,owner],[b,ops]]){
   await conn.query("begin;set local statement_timeout='8s';set local role authenticated")
   await conn.query("select set_config('request.jwt.claims',$1,true)",[Buffer.from(cookie.split('.')[1],'base64url').toString()])
  }
  await a.query("select public.lab_step($1,'revoke',$2,$3)",[k,v,revoked])
  const race=b.query("select public.lab_step($1,'assign',$2,$3)",[k,v,revoked]).then(()=>null,e=>e)
  for(let n=0;n<120;n++){
   if((await c.query('select $1=any(pg_blocking_pids($2)) blocked',[a.processID,b.processID])).rows[0].blocked)break
   if(n===119)throw Error('case lock not observed')
   await new Promise(r=>setTimeout(r,15))
  }
  await a.query('commit');v++
  const err=await race
  assert.equal(err?.code,'P0001');assert.equal(err.message,'STALE_CASE')
  await b.query('rollback')
 }finally{await a.end();await b.end()}
 await step(ops,'assign',revoked,'CONSENT_REQUIRED')
 await step(ops,'follow_up')
 const assignment=await proof('assignment')
 await step(owner,'assignment',assignment)
 await step(ops,'assign',assignment)
 assert.equal((await queue(lawyer)).length,1)
 const download=async(cookie,grant,status)=>{
   const res=await go('/case-proof/'+grant,cookie,undefined,undefined,{CASE_LAB:'synthetic'})
   assert.equal(res.status,status)
   assert.match(res.headers.get('cache-control'),/no-store/)
   assert.equal(res.headers.get('location'),null)
   const bytes=await res.text()
   if(status===200)assert.match(bytes,/^MOCK:[a-f0-9-]{36}$/)
   else assert.ok(!bytes.includes('MOCK:'))
 }
 await download(lawyer,assignment,200)
 await download(ops,assignment,404)
 await download(lawyer,id(),404)
 await step(owner,'revoke',assignment)
 await download(lawyer,assignment,404)
 assert.deepEqual(await queue(lawyer),[])
 const accepted=await proof('assignment')
 await step(owner,'assignment',accepted)
 await step(ops,'assign',accepted)
 await download(lawyer,assignment,404)
 await download(lawyer,accepted,200)
 // Second AAL2 actor with a same-workspace legal membership but no assignment.
 // Change fixture records in a rolled-back transaction only, never Auth tables.
 await c.query('begin')
 try{
  const uid2=list[6].uid
  await c.query("insert into ossoolli_preview.membership select $1,workspace_id,'legal' from ossoolli_preview.contracts where id=$2",[uid2,key])
  await c.query("update public.preview_accounts set kind='legal',scope=null where user_id=$1",[uid2])
  await c.query("update ossoolli_preview.pilot_invites set role_name='legal',scope=null,workspace=(select workspace_id from ossoolli_preview.contracts where id=$2) where actor=$1",[uid2,key])
  await c.query("select set_config('request.jwt.claims',$1,true)",[Buffer.from(foreign.split('.')[1],'base64url').toString()])
  await c.query('set local role authenticated')
  assert.equal((await c.query("select kind from public.preview_accounts where user_id=$1",[uid2])).rows[0]?.kind,'legal')
  assert.equal((await c.query("select from public.lab_queue()")).rowCount,0)
  assert.equal((await c.query("select public.lab_file($1) denied",[accepted])).rows[0].denied,null)
  await assert.rejects(c.query("select public.lab_step($1,'lawsuit_filed',$2)",[k,v]),e=>e.code==='42501'&&e.message==='CASE_DENIED')
 }finally{await c.query('rollback')}
 console.log('PASS other legal member, same workspace: no row, no file, 42501 CASE_DENIED')
 await step(ops,'settlement_proposed')
 await step(ops,'formal_notice',null,'EXPIRY_REQUIRED')
 await step(ops,'expired',await proof('expired'))
 await step(ops,'formal_notice')
 await step(ops,'served',await proof('served'))
 await step(lawyer,'lawsuit_approved',null,'LAWSUIT_CONSENT_REQUIRED')
 for(const t of [lawyer,ops]){
   const rows=await queue(t)
   assert.deepEqual(rows,[{ticket:k,phase:'formal_notice',revision:v,assigned:true}])
 }
 await screenshots(go,ops,lawyer)
 await step(owner,'lawsuit',await proof('lawsuit'))
 await step(lawyer,'lawsuit_approved')
 await step(lawyer,'lawsuit_filed')
 for(const op of ['judgment','eviction'])await step(ops,op,null,'INVALID_EDGE')
 await step(ops,'recovered',null,'ACCOUNTANT_SIGNOFF_UNAVAILABLE')
 assert.equal((await queue(lawyer)).length,1)
 await step(ops,'recovery',await proof('recovery'))
 await step(ops,'recovered',null,'ACCOUNTANT_SIGNOFF_UNAVAILABLE')
 await step(ops,'closing',await proof('closing'),'PROOF_DENIED')
 await step(ops,'closing',await proof('closing',{issuer:list[2].uid,amount:1}))
 await step(ops,'recovered',null,'ACCOUNTANT_SIGNOFF_UNAVAILABLE')
 assert.equal((await queue(lawyer)).length,1)
 await step(ops,'closing',await proof('closing',{issuer:list[2].uid}))
 await step(ops,'recovered')
 assert.deepEqual(await queue(lawyer),[])
 await download(lawyer,accepted,404)
 await step(ops,'follow_up',null,'CASE_FINAL')
 await step(ops,'assign',accepted,'CASE_FINAL')
 await step(ops,'late',await proof('overdue'),null,fresh,0)
 await step(ops,'assign',accepted,'PROOF_SCOPE',fresh,0)
 assert.deepEqual(await queue(lawyer),[])
 assert.equal((await c.query("select from ossoolli_preview.lab_history where subject=$1 and op='assignment_ended'",[k])).rowCount,1)
 for(const t of [lawyer,foreign])assert.equal((await go('/logout',t,{})).status,200)
 await download(lawyer,accepted,401)
 console.log('PASS case file: no-store, revoked, re-assigned, closed and logged out')
 console.log('PASS R4/R7: 49 edges, revoked race, owner evidence, assignment termination and independent successor')
}
async function screenshots(go,ops,lawyer){
 const {server,origin}=await loopback((path,cookie,data,from)=>go(path,cookie,data,from,{CASE_LAB:'synthetic'}))
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM})
 try{
 for(const [name,cookie] of [['operations',ops],['lawyer',lawyer]]){
  const p=await browser.newPage({ignoreHTTPSErrors:true})
  await p.context().addCookies([{name:'__Host-pilot',value:cookie.slice(cookie.indexOf('=')+1),url:origin+'/',httpOnly:true,secure:true,sameSite:'Strict'}])
  for(const [width,height] of [[390,844],[1440,900]]){
   await p.setViewportSize({width,height})
   const response=await p.goto(origin+'/portal')
   assert.equal(response.status(),200)
   const text=await p.innerText('main')
   assert.ok(text.includes('إنذار رسمي')&&!/عمولة|500\.000|200\.000|@example|وحدة|كشف الحساب/.test(text))
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
   await p.screenshot({path:name+'-'+width+'.png',fullPage:true})
  }
  await p.close()
 }
 }finally{await browser.close();server.close()}
}
