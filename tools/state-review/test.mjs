import pg from 'pg'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
if(process.env.REVIEW_ONLY!=='isolated'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='56418')throw Error('local only')
const db=new pg.Client();await db.connect()
assert.equal((await db.query('show data_directory')).rows[0].data_directory,process.env.REVIEW_DATA)
import {regression} from '../../apps/erp/database/test.mjs'
db.exec=sql=>db.query(sql)
const credit=await regression(db)
await db.query('reset search_path;create role service_role;create role authenticator')
for(const file of ['016_public_leads.sql','017_intake_desk.sql'])
 await db.query(readFileSync('../../apps/erp/database/'+file,'utf8'))
await db.query(readFileSync('018_review.sql','utf8'))
const roleNames=['mock_bank','mock_owner','mock_ops','mock_legal','observer']
for(const role of roleNames)await db.query("create role "+role+" login password '"+id()+"'")
const clients=[]
for(const role of [...roleNames,'mock_ops']){
 const password=id()
 await db.query("alter role "+role+" password '"+password+"'")
 const cl=new pg.Client({user:role,password});await cl.connect();clients.push(cl)
 await db.query('grant usage on schema sm to '+role+'; grant select on all tables in schema sm to '+role)
 if(role!=='observer')await db.query('grant execute on function sm.apply to '+role)
}
const [bank,owner,ops,legal,viewer,other]=clients
const contract='00000000-0000-0000-0000-000000000021',c=id(),second=id()
for(const key of [c,second])await db.query('insert into sm.cycle(id,contract_id,version,due_on,due,fee) values($1,$2,1,current_date-2,500000,50000)',[key,contract])
const call=async(cl,op,n=0,ref=id(),cn=null,k=id(),cycle=c)=>(await cl.query('select sm.apply($1,$2,$3,$4,$5,$6) as result',[k,cycle,op,n,ref,cn])).rows[0].result
const deny=(p,code='P0001')=>assert.rejects(p,{code})
const state=async()=> (await db.query('select * from sm.cycle where id=$1',[c])).rows[0]
await deny(call(viewer,'late'),'42501')
await deny(call(ops,'late'))
await call(owner,'credit')
const hold=id()
await call(bank,'hold',500000,hold)
await deny(call(ops,'late'));await deny(call(ops,'invoiced'))
assert.equal((await state()).paid,'0')
await call(bank,'release',500000,hold)
const deposit=id()
await call(bank,'hold',200000,deposit)
const no=await call(ops,'late')
await call(bank,'confirm',200000,deposit)
await call(bank,'reverse',1,deposit);assert.equal((await state()).allocation,'partial')
await call(bank,'reverse',199999,deposit);assert.equal((await state()).allocation,'open')
const pay=async(n,key=c)=>{const ref=id();for(const op of ['hold','confirm'])await call(bank,op,n,ref,null,id(),key);return ref}
await pay(200000)
await call(bank,'activate');await call(ops,'invoiced')
const a=id(),b=id()
const race=await Promise.allSettled([call(ops,'attempt',50000,a),call(other,'attempt',50000,b)])
assert.equal(race.filter(x=>x.status==='fulfilled').length,1)
const winner=race[0].status==='fulfilled'?a:b
await call(bank,'reply',0,winner)
const next=id()
await call(ops,'attempt',50000,next);await call(bank,'reply',20000,next)
await deny(call(ops,'attempt',30001))
const last=id(),event=id()
await call(ops,'attempt',30000,last);await call(owner,'revoke')
await deny(call(bank,'reply',30000,id()))
for(let i=0;i<2;i++)await call(bank,'reply',30000,last,null,event)
await deny(call(bank,'reply',1,last,null,event))
assert.equal((await state()).collected,'50000')
await deny(call(ops,'attempt',1))
const step=(cl,op)=>call(cl,op,0,id(),no)
await deny(step(legal,'lawsuit_filed'))
await step(ops,'follow_up');await step(ops,'settlement_proposed')
await deny(step(owner,'formal_notice'));await step(legal,'expired');await step(owner,'formal_notice')
await deny(step(owner,'lawsuit_approved'));await step(legal,'served');await deny(step(ops,'lawsuit_approved'))
await step(owner,'lawsuit_approved');await step(legal,'lawsuit_filed')
await pay(300000);await deny(step(legal,'recovered'));await step(legal,'statement');await step(legal,'recovered')
await deny(step(ops,'current'),'P0002')
const cmd=(cl,op)=>call(cl,op,0,id(),null,id(),second)
await cmd(owner,'credit');const fresh=await cmd(ops,'late')
assert.notEqual(no,fresh)
assert.equal((await db.query('select count(*) from sm.audit_events where case_no=$1',[fresh])).rows[0].count,'1')
const ref=await pay(500000,second)
await call(bank,'activate',0,id(),null,id(),second);await cmd(ops,'invoiced');await cmd(owner,'revoke');await deny(call(ops,'attempt',100,id(),null,id(),second));assert.equal((await db.query('select count(*) from sm.attempts where cycle_id=$1',[second])).rows[0].count,'0')
await deny(call(ops,'follow_up',0,id(),fresh,id(),second))
await call(ops,'current',0,id(),fresh,id(),second)
await call(bank,'reverse',100,ref,null,id(),second)
assert.equal((await db.query('select allocation from sm.cycle where id=$1',[second])).rows[0].allocation,'partial')
for(const table of ['audit_events','cycle','attempts','default_cases']){
 assert.equal((await viewer.query('select * from sm.'+table)).rowCount,0)
 await deny(ops.query('delete from sm.'+table),'42501')
}
console.log('PASS isolated PG: RLS, parallel attempts, replay, revocation, reversals, approvals, terminal case',no,'successor',fresh)
// Integrated evidence checks follow
const third=id()
await db.query('insert into sm.cycle(id,contract_id,version,due_on,due,fee) values($1,$2,1,current_date-2,500000,50000)',[third,contract])
// Privileged fixture, not a user command. Confirm a blocked command cannot leave a stage change.
const fixture=(await db.query("insert into sm.default_cases(cycle_id,contract_id,stage) values($1,$2,'formal_notice') returning number",[third,contract])).rows[0].number
await call(legal,"served",0,id(),fixture,id(),third)
await db.query(readFileSync('binding.sql','utf8'))
const mandate=(await db.query("select id from ossoolli_preview.decision_log where purpose='mandate'")).rows[0].id
const uuid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0')
async function check(user,session,kind,ref,version=1,key=contract){
 await db.query('begin')
 try{
 await db.query('set local role authenticated')
 await db.query("select set_config('test.subject',$1,true),set_config('test.session',$2,true)",[uuid(user),uuid(session)])
 assert.equal((await db.query("select rolbypassrls or rolsuper as elevated from pg_roles where rolname=current_user")).rows[0].elevated,false)
 return (await db.query('select sm.my_decision($1,$2,$3,$4) ok',[key,version,kind,ref])).rows[0].ok
 }finally{await db.query('rollback')}
}
assert(await check(1,81,'mandate',mandate))
assert(await check(2,80,'credit',credit))
for(const args of [[1,81,'credit',credit],[2,80,'mandate',mandate],[1,80,'mandate',mandate],[1,81,'mandate',mandate,2],[1,81,'mandate',mandate,1,uuid(22)],[1,81,'lawsuit',mandate],[1,81,'mandate',id()]])assert.equal(await check(...args),false)
await deny(ops.query('select sm.my_decision($1,1,$2,$3)',[contract,'mandate',mandate]),'42501')
const invoke=(who,op,ref)=>call(who,op,0,ref,null,id(),third)
await deny(invoke(owner,'credit',mandate),'42501')
await invoke(owner,'credit',credit)
await deny(invoke(bank,'activate',mandate),'42501')
await deny(invoke(ops,'late',id()),'23505')
assert.equal((await db.query('select count(*) from sm.default_cases where cycle_id=$1',[third])).rows[0].count,'1')
await deny(call(owner,'lawsuit_approved',0,mandate,fixture,id(),third),'42501')
assert.equal((await db.query('select stage from sm.default_cases where number=$1',[fixture])).rows[0].stage,'formal_notice')
await db.query('begin')
try {
 const doc=id(),approval=id()
 await db.query("insert into ossoolli_preview.documents values($1,$2,'case')",[doc,contract])
 await db.query("insert into ossoolli_preview.approvals values($1,$2,1,'lawsuit',now(),$3)",[approval,contract,uuid(1)])
 assert.equal((await db.query("select sm.recorded($1,1,'lawsuit',$2) ok",[contract,approval])).rows[0].ok,false)
 await db.query("delete from ossoolli_preview.membership where user_id=$1",[uuid(1)])
 assert.equal((await db.query("select sm.recorded($1,1,'mandate',$2) ok",[contract,mandate])).rows[0].ok,false)
 await db.query('set constraints all immediate')
}finally{await db.query('rollback')}
console.log('PASS 001-018: authenticated decision binding, revoked membership, document gap, ops denied, no automatic escalation')
await Promise.all([...clients,db].map(c=>c.end()))
