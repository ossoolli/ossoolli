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
   if(!member)assert.equal((await c.query(u.kind==='desk'?'update ossoolli_public.desk_members set active=false where actor=$1':'delete from ossoolli_preview.membership where user_id=$1',[u.uid])).rowCount,1)
   await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(jwt)])
   await c.query('set local role authenticated')
   assert.equal((await c.query('select not rolsuper and not rolbypassrls as safe from pg_roles where rolname=current_user')).rows[0].safe,true)
   for(const [index,id] of ids.entries()){
    const reason=jwt.aal!=='aal2'?'aal':!invited?'expired':!member?'membership':u.kind!=='owner'?'role':u.lease!==id?'scope':'allow'
    const n=reason==='allow'?1:0
    const result=await c.query('select id from public.owner_cards where id=$1',[id])
    assert.equal(result.rowCount,n,reason)
    if(member&&invited){
     const response=await send('https://local.supabase.co/rest/v1/owner_cards?select=id&id=eq.'+id,{headers:{Authorization:'Bearer '+token}})
     assert.equal(response.status,200)
     assert.deepEqual(await response.json(),result.rows)
    }
    console.log('owner.read',u.kind,index,jwt.aal,member,invited,reason,n)
    count++;positive+=n
   }
   await c.query('rollback')
  }
  assert.equal(count,8)
  assert.equal(positive,Number(jwt.aal==='aal2'&&u.kind==='owner'))
 }finally{await c.end()}
}
