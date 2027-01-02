import {run05} from './run05.mjs'
import {security} from './security-check.mjs'
import pg from 'pg'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function lifecycle(c,list,go,otp,send){
 const login=async u=>{
  const r=await go('/session','',{email:u.email,password:u.password,otp:otp(u.secret)})
  assert.equal(r.status,303,'lifecycle MFA')
  return r.headers.get('set-cookie').split(';')[0]
 }
 const tenant=list[7],admin=list[4]
 const [first,reviewer]=await Promise.all([login(tenant),login(admin)])
 const token=x=>x.split('=')[1]
 const claims=x=>Buffer.from(token(x).split('.')[1],'base64url').toString()
 async function rpc(cookie,name,args,status=200){
  const r=await send('https://local.supabase.co/rest/v1/rpc/'+name,{method:'POST',headers:{Authorization:'Bearer '+token(cookie),'Content-Type':'application/json'},body:JSON.stringify(args)})
  const result=await r.json()
  assert.equal(r.status,status,name+' '+(result?.code||''))
  return result
 }
 await security(c,list,login,reviewer,first,go,rpc)
 const linked=randomUUID()
 await c.query('insert into ossoolli_preview.contracts select $1,workspace_id,owner_user,$2,0,property_id from ossoolli_preview.contracts where id=$3',[linked,tenant.uid,list[0].lease])
 const ticket=await rpc(first,'request_tenant_access',{contract:linked})
 const review=(key,decision,status)=>rpc(key,'review_tenant_access',{ticket,decision},status)
 const error=await review(first,'active',403)
 assert.equal(error.code,'42501')
 assert.equal(error.message,'REVIEWER_REQUIRED')
 assert.equal((await go('/access/review',first,{ticket,expected:'pending',decision:'active'})).status,403)
 assert.equal((await c.query("select from ossoolli_preview.access_events where action='reported_review_failure' and resource is null and actor=$1",[tenant.uid])).rowCount,1)
 const a=new pg.Client(),b=new pg.Client()
 await a.connect();await b.connect()
 const start=async(conn,cookie)=>{
  await conn.query('begin')
  await conn.query("select set_config('request.jwt.claims',$1,true)",[claims(cookie)])
  await conn.query('set local role authenticated')
  assert.ok((await conn.query('select not rolsuper and not rolbypassrls ok from pg_roles where rolname=current_user')).rows[0].ok)
 }
 try{
  await start(a,first)
  await assert.rejects(a.query('select id from auth.sessions'),{code:'42501'})
  await a.query('rollback')
  await start(a,first)
  await assert.rejects(a.query("update ossoolli_preview.applications set holder=auth.uid()"),{code:'42501'})
  await a.query('rollback')
  await start(a,reviewer);await start(b,reviewer)
  const decide=(client,state)=>client.query('select public.review_tenant_access($1,$2)',[ticket,state])
  await decide(a,'active')
  const competing=decide(b,'revoked').then(()=>null,e=>e)
  for(let i=0;i<80;i++){
   if((await c.query('select $1=any(pg_blocking_pids($2)) as blocked',[a.processID,b.processID])).rows[0].blocked)break
   if(i===79)throw Error('no membership contention observed')
   await new Promise(r=>setTimeout(r,10))
  }
  await a.query('set constraints all immediate;commit')
  const result=await competing
  // Active to revoked is valid in a separate request, never as a stale pending decision.
  assert.equal(result?.code,'P0001')
  assert.equal(result.message,'STALE_DECISION')
  await b.query('rollback')
  assert.equal((await c.query('select count(*) from ossoolli_preview.membership where user_id=$1',[tenant.uid])).rows[0].count,'2')
  assert.equal((await go('/receipt/'+linked,first)).status,404)
  assert.equal((await go('/receipt/'+list[6].lease,first)).status,200)
  await start(a,first)
  assert.equal((await a.query('select count(*) from ossoolli_preview.membership')).rows[0].count,'1')
  await a.query('commit')
  await a.query('begin;set local role authenticated')
  assert.equal((await a.query("select nullif(current_setting('request.jwt.claims',true),'') is null as clean")).rows[0].clean,true)
  await a.query('rollback')
  await new Promise(r=>setTimeout(r,31000-Date.now()%30000))
  const second=await login(tenant)
  assert.equal(await rpc(second,'end_other_sessions',{}),1)
  assert.equal(await rpc(second,'end_other_sessions',{}),0)
  assert.equal((await go('/portal',first)).status,401)
  assert.equal((await go('/portal',second)).status,200)
  assert.equal((await rpc(first,'end_other_sessions',{},403)).message,'SESSION_REQUIRED')
  assert.equal(await rpc(reviewer,'review_tenant_access',{ticket,decision:'suspended',expected:'active'}),'suspended')
  assert.equal((await review(reviewer,'active',400)).message,'STALE_DECISION')
  const fresh=await rpc(second,'request_tenant_access',{contract:linked})
  assert.notEqual(fresh,ticket)
  await run05(c,JSON.parse(claims(reviewer)),fresh,tenant.uid)
  assert.equal(await rpc(reviewer,'review_tenant_access',{ticket:fresh,decision:'revoked',expected:'active'}),'revoked')
  for(const cookie of [first,second,reviewer])assert.equal((await go('/logout',cookie,{})).status,200)
  console.log('PASS two actors, immutable request, simultaneous decisions, scoped dual membership, revoked other session 1 then 0, pool reset')
 }finally{await a.end();await b.end()}
}
