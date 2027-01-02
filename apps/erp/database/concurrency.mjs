// Local disposable Postgres only. Loopback only.
import {createRequire} from 'node:module'
const pg=createRequire(new URL('../../../tools/lead-review/package.json',import.meta.url))('pg')
import fs from 'node:fs'
import assert from 'node:assert/strict'
const root=process.env.REVIEW_DATA
assert.equal(process.env.REVIEW_ONLY,'isolated')
assert.ok(fs.existsSync(root+'/PG_VERSION'))
assert.ok(process.env.PGPASSWORD)
const open=async()=>{const c=new pg.Client({host:'127.0.0.1',port:56435,database:'postgres',user:process.env.USER||'agent'});await c.connect();return c}
const a=await open(),b=await open()
try{
 assert.equal((await a.query('show data_directory')).rows[0].data_directory,root)
 await a.query(`create role authenticator;create role service_role;create role anon;create role authenticated;create schema auth; create table auth.users(id uuid primary key);
 create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);create function auth.jwt() returns jsonb language sql as $$select null::jsonb$$;
 create function auth.uid() returns uuid language sql as $$select null::uuid$$;
 create schema storage;create table storage.objects(bucket_id text,name text);create table storage.buckets(id text primary key,name text,public boolean);`)
 for(const name of fs.readdirSync('database').filter(n=>/^\d+.*sql$/.test(n)).sort())await a.query(fs.readFileSync('database/'+name,'utf8'))
 await a.query(fs.readFileSync('../invite/021-allocated.sql','utf8'))
 const c=crypto.randomUUID()
 await a.query(`set search_path=ossoolli_preview,public;
 insert into properties values('${c}','${c}','${c}');
 insert into contracts values('${c}','${c}','${c}',gen_random_uuid(),500,'${c}');
 insert into units values('${c}','${c}');
 insert into contract_versions values('${c}',1,'${c}','${c}','2019-01-01');
 insert into approvals values('${c}','${c}',1,'mandate',now(),'${c}');
 insert into bank_mandates values('${c}',1,'${c}','mandate',1000,null,'2019-01-01','2027-01-01','mock_active','${c}');
 insert into accounting_periods values('${c}','2020-01-01'),('${c}','2020-02-01');
 insert into bank_lines select 'MOCK-'||i,'${c}',1,'${c}','credit',500000,now(),'2020-01-15' from generate_series(1,3)i;
 insert into ledger(contract_id,version,due_on,kind,fils,source_ref) values('${c}',1,'2020-01-01','charge',500000,'MOCK-due');`)
 await b.query("set search_path=ossoolli_preview,public;set statement_timeout='5s'")
 const pay=n=>"insert into ledger(contract_id,version,due_on,kind,fils,source_ref,bank_ref) values('"+c+"',1,'2020-01-01','payment',300000,'MOCK-event-"+n+"','MOCK-"+n+"')"
 // Separate roll-back fixture. A charge cannot disappear beneath a payment.
 await a.query('begin')
 let prior=0n
 for(const n of [1,2]){
  await a.query(pay(n).replace('300000,','5,'))
  const {rows:[row]}=await a.query('select fee,paid from owner_statement')
  assert.equal(BigInt(row.paid),5n*BigInt(n))
  assert.equal(BigInt(row.fee)-prior,n===1?1n:0n)
  prior=BigInt(row.fee)
 }
 const undo=`insert into ledger(contract_id,version,due_on,kind,fils,source_ref,reverses)
   select contract_id,version,due_on,'reversal',fils,'MOCK-undo',id from ledger where kind='charge'`
 await assert.rejects(a.query(undo),{code:'P0001',message:'REVERSE_ALLOCATIONS_FIRST'})
 await a.query('rollback')
 await a.query('begin');assert.equal((await a.query(undo)).rowCount,1);await a.query('rollback')
 console.log('Cumulative 5 + 5, fee increments 1 + 0, allocated reversal rejected PASS')
 for(const n of [2,3]){
  await a.query('begin')
  if(n===2)await a.query(pay(1))
  else await a.query("insert into period_closures(contract_id,version,period) values('"+c+"',1,'2020-01-01')")
  const contender=b.query(pay(n)).then(()=>'',e=>e.code+':'+e.message)
  for(let i=0;i<40;i++){
   const result=await a.query('select cardinality(pg_blocking_pids($1)) as blocked',[b.processID])
   if(result.rows[0].blocked>0)break
   if(i===39)throw Error('no lock contention')
   await new Promise(r=>setTimeout(r,10))
  }
  await a.query('set constraints all immediate;commit')
  assert.match(await contender,n===2?/^P0001:allocation exceeds balance/:/^P0001:PERIOD_CLOSED/)
 }
 const row=(await a.query('select received,fee,expected_net from issued_statements')).rows
 assert.deepEqual(row,[{received:'300000',fee:'30000',expected_net:'270000'}])
 console.log('Concurrent allocation and concurrent closing serialized, one immutable statement PASS')
 await a.query(`insert into ledger(contract_id,version,due_on,kind,fils,source_ref)
 values('${c}',1,'2020-02-01','charge',500000,'MOCK-next')`)
 const split=(db,k)=>db.query(`select allocate_mock($1,'MOCK-2',$2,jsonb_build_array(
 jsonb_build_object('charge',(select id::text from ledger where source_ref='MOCK-due'),'fils','50000'),
 jsonb_build_object('charge',(select id::text from ledger where source_ref='MOCK-next'),'fils','250000')))`,[c,k])
 await a.query('begin')
 const first=crypto.randomUUID()
 await split(a,first)
 const late=split(b,crypto.randomUUID()).then(()=>'',e=>e.code+':'+e.message)
 for(let n=0;n<50;n++){
  const {rows}=await a.query('select cardinality(pg_blocking_pids($1)) as blocked',[b.processID])
  if(rows[0].blocked>0)break
  if(n===49)throw Error('expected competing split to wait')
  await new Promise(r=>setTimeout(r,10))
 }
 await a.query('set constraints all immediate;commit')
 assert.match(await late,/^P0001:ALLOCATION_EXCEEDS_TRANSACTION/)
 await split(b,first)
 assert.equal((await a.query("select remaining_credit('MOCK-2') as n")).rows[0].n,'200000')
 assert.equal((await a.query("select count(*) from adjustments")).rows[0].count,'1')
 assert.equal((await a.query("select expected_net from issued_statements")).rows[0].expected_net,'270000')
 console.log('Competing split rolled back entirely, stable closed statement PASS')
}finally{await a.end();await b.end()}
