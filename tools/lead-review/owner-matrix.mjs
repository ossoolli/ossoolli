import {writeFileSync} from 'node:fs'
const coverage=new Map()
function record(u,target,aal,member,invited,approval,op,expected,reason){
 const key=[u.kind,u.area,target,aal,member,invited,approval,op].join(':')
 assert.ok(!coverage.has(key),'duplicate '+key)
 coverage.set(key,{expected,reason})
}
export function verifyCoverage(){
 assert.equal(coverage.size,896)
 const ordered=Object.fromEntries([...coverage].sort(([a],[b])=>a.localeCompare(b)))
 const allowed=[...coverage.values()].filter(x=>x.expected).length
 assert.equal(allowed,14)
 writeFileSync('matrix.json',JSON.stringify({keys:'role:fixture:target:aal:member:invited:approval:operation',allowed,denied:coverage.size-allowed,cases:ordered},null,2))
 console.log('PASS matrix unique',coverage.size,'positive',allowed,'negative',coverage.size-allowed)
}
import pg from 'pg'
import assert from 'node:assert/strict'

// Local fixture only. Real Auth tokens decoded solely for SET LOCAL under the test role.
// The separate REST tests exercise signature validation and the Worker cookie path.
export async function matrix(u,token,ids,send){
 const jwt=JSON.parse(Buffer.from(token.split('.')[1],'base64url'))
 assert.equal(jwt.sub,u.uid)
 const c=new pg.Client()
 await c.connect()
 try{
  assert.equal((await c.query('show data_directory')).rows[0].data_directory,process.env.REVIEW_DATA)
  let count=0,positive=0
  for(const invited of [true,false])for(const member of [true,false]){
   await c.query('begin')
   if(!invited)assert.equal((await c.query('update ossoolli_preview.pilot_invites set expires_at=now() where actor=$1',[u.uid])).rowCount,1)
   if(!member)assert.equal((await c.query(u.kind==='desk'?'update ossoolli_public.desk_members set active=false where actor=$1':'delete from ossoolli_preview.membership where user_id=$1 and workspace_id=(select workspace from ossoolli_preview.pilot_invites where actor=$1)',[u.uid])).rowCount,1)
   // Test all lifecycle states for the supported tenant grant type.
   if(u.kind==='tenant')for(const state of ['pending','active','suspended','revoked']){
    await c.query('savepoint application_state')
    await c.query(`insert into ossoolli_preview.applications(id,holder,workspace,requested_by,kind,state,reviewer)
     select gen_random_uuid(),actor,workspace,actor,'tenant',$2,case when $2='pending' then null else gen_random_uuid() end
     from ossoolli_preview.pilot_invites where actor=$1`,[u.uid,state])
    await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(jwt)])
    await c.query('set local role authenticated')
    for(const [index,id] of ids.entries()){
     const ok=jwt.aal==='aal2'&&member&&invited&&state==='active'&&u.area===index
     const result=await c.query(`select public.tenant_due($1) is not null as due,
       exists(select from public.preview_leases where id=$1) as lease,
       exists(select from public.tenant_receipts($1)) as receipt,
       exists(select from public.owner_cards where id=$1) as owner`,[id])
     assert.deepEqual(result.rows[0],{due:ok,lease:ok,receipt:ok&&index===0,owner:false})
     const cause=jwt.aal!=='aal2'?'aal':!invited?'expired':!member?'membership':state!=='active'?state:u.area!==index?'scope':'allow'
     for(const [op,value] of Object.entries(result.rows[0]))record(u,index,jwt.aal,member,invited,state,op,value,op==='owner'?'role':cause==='allow'&&!value?'empty':cause)
     console.log('tenant.access',u.area,index,state,member,invited,jwt.aal,ok)
    }
    await c.query('rollback to application_state')
   }
   await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(jwt)])
   await c.query('set local role authenticated')
   assert.equal((await c.query('select not rolsuper and not rolbypassrls as safe from pg_roles where rolname=current_user')).rows[0].safe,true)
   assert.equal((await c.query('select name from storage.objects')).rowCount,0)
   await c.query('savepoint audit_access')
   await assert.rejects(c.query('select actor from ossoolli_preview.owner_reads'),{code:'42501'})
   await c.query('rollback to audit_access')
   for(const [index,id] of ids.entries()){
    const reason=jwt.aal!=='aal2'?'aal':!invited?'expired':!member?'membership':u.kind!=='owner'?'role':u.lease!==id?'scope':'allow'
    const n=reason==='allow'?1:0
    const result=await c.query('select id from public.owner_cards where id=$1',[id])
    assert.equal(result.rowCount,n,reason)
    const allowedLease=member&&invited&&jwt.aal==='aal2'&&
      ((['owner','tenant'].includes(u.kind)&&u.area===index)||(u.kind==='finance'&&index===0))
    const leases=await c.query('select id from public.preview_leases where id=$1',[id])
    assert.equal(leases.rowCount,Number(allowedLease),u.kind+' scoped leases')
    await c.query('savepoint read_call')
    const read=c.query('select public.owner_read_request($1)',[id])
    if(n)assert.equal((await read).rows[0].owner_read_request,true)
    else await assert.rejects(read,{code:'42501',message:'new row violates row-level security policy for table "owner_reads"'})
    await c.query('rollback to read_call')
    if(member&&invited){
     const response=await send('https://local.supabase.co/rest/v1/owner_cards?select=id&id=eq.'+id,{headers:{Authorization:'Bearer '+token}})
     assert.equal(response.status,200)
     assert.deepEqual(await response.json(),result.rows)
    }
    record(u,index,jwt.aal,member,invited,'baseline','card',!!n,reason)
    record(u,index,jwt.aal,member,invited,'baseline','audit',!!n,reason)
    record(u,index,jwt.aal,member,invited,'baseline','lease',allowedLease,allowedLease?'allow':jwt.aal!=='aal2'?'aal':!invited?'expired':!member?'membership':['desk','admin','legal'].includes(u.kind)?'role':'scope')
    console.log('owner.read',u.kind,u.area,index,jwt.aal,member,invited,reason,n)
    count++;positive+=n
   }
   await c.query('rollback')
  }
  assert.equal(count,8)
  assert.equal(positive,Number(jwt.aal==='aal2'&&u.kind==='owner'))
 }finally{await c.end()}
}
