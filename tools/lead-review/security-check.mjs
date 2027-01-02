import {caseJourney} from './case-journey.mjs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
export async function security(c,list,login,reviewer,first,go,rpc){
 const owner=await login(list[0])
 await caseJourney(c,list,login,reviewer,owner,go,rpc)
 const claim=x=>JSON.parse(Buffer.from(x.split('.')[1],'base64url'))
 const target=claim(owner).session_id
 const block=(cookie,id)=>rpc(cookie,'block_pilot_session',{target:id})
 assert.equal(await block(reviewer,target),false)
 assert.equal(await block(reviewer,randomUUID()),false)
 assert.equal(await block(first,target),false)
 assert.equal((await go('/portal',owner)).status,200)
 await c.query("insert into ossoolli_preview.revocation_delegates select user_id,workspace_id,now()+interval '2 minutes',null from ossoolli_preview.membership where user_id=$1",[list[4].uid])
 assert.equal(await block(reviewer,claim(first).session_id),false)
 assert.equal(await block(reviewer,target),true)
 assert.equal(await block(reviewer,target),false)
 assert.equal((await go('/portal',owner)).status,401)
 assert.equal((await go('/portal',reviewer)).status,200)
 assert.equal((await go('/logout',owner,{})).status,200)
 for(const role of ['authenticated','pilot_security']){
  await c.query('begin')
  await c.query("select set_config('request.jwt.claims',$1,true),set_config('app.role','admin',true),set_config('app.identity_id',$2,true)",[JSON.stringify(claim(reviewer)),list[0].uid])
  await c.query('set local role '+role)
  if(role==='pilot_security'){
   const r=await c.query('select event_id,allowed,recorded_at from ossoolli_preview.session_decisions')
   assert.equal(r.rowCount,6)
   assert.equal(r.rows.filter(x=>x.allowed).length,1)
  }else{
   assert.equal((await c.query('select * from public.owner_cards')).rowCount,0)
   assert.equal((await c.query('select * from public.preview_leases')).rowCount,0)
   assert.equal((await rpc(reviewer,'desk_requests',{},403)).code,'42501')
  }
  for(const q of ['select * from ossoolli_preview.session_decisions','select body from ossoolli_preview.private_payloads',
    'select display_name,phone from ossoolli_preview.requests',
    "select reference from ossoolli_preview.requests where display_name='TEST-SYNTHETIC'",
    'select row_to_json(r) from ossoolli_preview.requests r',
    'select r.phone from ossoolli_preview.requests r join ossoolli_preview.access_events e on e.actor=r.actor',
    'select email from auth.users','select contact_name from ossoolli_public.requests']){
   await c.query('savepoint denied')
   await assert.rejects(c.query(q),{code:'42501'})
   await c.query('rollback to denied')
  }
  await c.query('rollback')
 }
 console.log('PASS scoped revocation, same opaque false, six committed outcomes, metadata-only security, manager PII isolation')
}
