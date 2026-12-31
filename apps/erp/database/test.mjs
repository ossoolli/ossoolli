import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const {PGlite}=await import('@electric-sql/pglite')
 const db=new PGlite()
 await regression(db)
 await db.close()
}
export async function regression(db){
await db.exec(`
create role anon;
create role authenticated;
create schema auth;
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('test.subject',true),'')::uuid $$;
`)
await db.exec(readFileSync(new URL('./001_preview.sql',import.meta.url),'utf8'))
const id=n=>"'00000000-0000-0000-0000-"+String(n).padStart(12,'0')+"'"
await db.exec(`
set search_path=ossoolli_preview,public;
insert into membership values (${id(1)},${id(10)},'owner'),(${id(2)},${id(10)},'tenant'),
(${id(3)},${id(10)},'manager'),(${id(4)},${id(10)},'owner');
insert into contracts values (${id(21)},${id(10)},${id(1)},${id(2)},300),
(${id(22)},${id(10)},${id(4)},${id(5)},450),(${id(23)},${id(11)},${id(1)},${id(2)},600);
set role anon;`)
await assert.rejects(db.query('select * from ossoolli_preview.contracts'),{code:'42501'})
await db.exec('reset role; set role authenticated')
for(const [n,expected] of [[1,[300]],[2,[300]],[3,[300,450]],[4,[450]],[5,[]]]){
 await db.exec('set test.subject='+id(n))
 const rows=(await db.query('select rent from contracts order by rent')).rows
 assert.deepEqual(rows.map(r=>Number(r.rent)),expected)
 await assert.rejects(db.query("update membership set kind='manager'"),{code:'42501'})
 await assert.rejects(db.query('delete from contracts'),{code:'42501'})
}
console.log('RLS PASS')
await db.exec(`
reset role;
create table auth.users(id uuid primary key);
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select on storage.objects to authenticated;
`)
await db.exec(readFileSync(new URL('./002_storage.sql',import.meta.url),'utf8'))
await db.exec(`
insert into auth.users values (${id(1)}),(${id(2)});
insert into public.preview_accounts values (${id(1)},'owner','A'),(${id(2)},'legal',null);
insert into storage.objects values ('ossoolli-preview','drafts.json'),('ossoolli-preview','other'),('other','drafts.json');
set role authenticated;`)
for(const [n,expected] of [[1,0],[2,1],[3,0]]){
 await db.exec('set test.subject='+id(n))
 assert.equal((await db.query('select * from storage.objects')).rows.length,expected)
 await assert.rejects(db.query("update public.preview_accounts set kind='admin'"),{code:'42501'})
}
console.log('Private storage policy PASS (mock storage schema)')
await db.exec('reset role')
await db.exec(readFileSync(new URL('./003_records.sql',import.meta.url),'utf8'))
await db.exec(`insert into membership values (${id(6)},${id(10)},'finance'),(${id(7)},${id(10)},'legal'),(${id(8)},${id(11)},'legal');
 insert into invoices select id,id,rent from contracts;
 insert into cases select id,id,'draft' from contracts;
 insert into claims select id,id,'unverified' from cases;
 set role anon;`)
const tables=['invoices','cases','claims']
for(const table of tables){
 await assert.rejects(db.query('select * from ossoolli_preview.'+table),{code:'42501'})
}
await db.exec('reset role; set role authenticated')
for(const [n,bills,legal] of [[1,[21],[]],[2,[21],[]],[3,[21,22],[21,22]],[4,[22],[]],[5,[],[]],[6,[21,22],[]],[7,[],[21,22]],[8,[],[23]]]){
 await db.exec('set test.subject='+id(n))
 for(const table of tables){
   const {rows}=await db.query('select id from '+table+' order by id')
   assert.deepEqual(rows.map(r=>Number(r.id.slice(-2))),table==='invoices'?bills:legal)
   await assert.rejects(db.query('delete from '+table),{code:'42501'})
 }
}
console.log('Invoices, legal cases and claims RLS PASS')
await db.exec('reset role')
for(const file of ['004_workflow','005_gateway'])
 await db.exec(readFileSync(new URL('./'+file+'.sql',import.meta.url),'utf8'))
await db.exec(`
 insert into properties select id,workspace_id,owner_user from contracts;
 update contracts set property_id=id;
 insert into collections(id,invoice_id,proposed_amount) select id,id,amount from invoices;
 insert into arrears select id,id,current_date from invoices;
 insert into documents select id,id,'contract' from contracts;
 insert into audit_events(id,workspace_id,event_type) select id,workspace_id,'review' from contracts;
 update preview_accounts set kind='tenant',scope='A' where user_id=${id(2)};
 set role anon;`)
for(const table of ['preview_leases','preview_referrals'])
 await assert.rejects(db.query('select * from public.'+table),{code:'42501'})
await db.exec('reset role;set role authenticated')
for(const [n,props,bills,docs,audit,total] of [
 [1,1,1,1,0,300],[2,0,1,1,0,300],[3,2,2,2,2,750],[4,1,1,1,0,450],
 [5,0,0,0,0,0],[6,0,2,2,0,750],[7,0,0,2,0,0],[8,0,0,1,0,0]
]){
 await db.exec('set test.subject='+id(n))
 for(const [table,count] of Object.entries({properties:props,collections:bills,arrears:bills,documents:docs,audit_events:audit,preview_leases:n<=2?1:0})){
  assert.equal((await db.query('select * from '+table)).rows.length,count,table+' '+n)
  if(table!=='preview_leases') await assert.rejects(db.query('delete from '+table),{code:'42501'})
 }
 assert.deepEqual((await db.query('select invoiced from invoice_report')).rows.map(r=>Number(r.invoiced)),total?[total]:[])
 await assert.rejects(db.query('insert into preview_referrals(property_id) values ('+id(22)+')'),{code:'42501'})
 if(n===1){
  await db.exec('insert into preview_referrals(property_id) values ('+id(21)+')')
  assert.equal((await db.query('select referral from preview_leases')).rows[0].referral,'pending_consent')
 }
 if(n===2)assert.equal((await db.query('select referral from preview_leases')).rows[0].referral,null)
}
console.log('Properties, collection drafts, arrears, documents, audit, reporting and referral isolation PASS')
await db.exec('reset role')
await db.exec('reset role')
await db.exec(readFileSync(new URL('./006_ledger.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./007_reviews.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./008_periods.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./009_adjustments.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./010_booking.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./011_requests.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./012_issue.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('./013_split.sql',import.meta.url),'utf8'))
await db.exec(`insert into accounting_periods select c.id,d::date from contracts c cross join
 unnest(array['2020-01-01','2020-02-01','2020-03-01','2027-01-01','2027-02-01','2027-03-01']) d`)
await db.exec(`
 insert into units select id,id from properties;
 insert into contract_versions select id,1,id,id,'2019-01-01' from contracts where id<>${id(22)};
 insert into approvals select id,id,1,'mandate',now(),owner_user from contracts where id<>${id(22)};
 insert into bank_mandates(contract_id,version,approval,basis_points,cap_fils,valid_from,valid_until,status,owner_user)
 select id,1,id,1000,null,'2019-01-01','2027-12-31','mock_active',owner_user from contracts where id<>${id(22)};
 insert into bank_lines select 'MOCK-credit',id,1,owner_user,'credit',500000,now(),'2027-01-01' from contracts where id=${id(21)};
`)
const entry=(kind,fils,ref,reverse=null)=>db.query(`
 insert into ledger(contract_id,version,due_on,kind,fils,source_ref,reverses,bank_ref)
 values (${id(21)},1,'2027-01-01',$1,$2,$3,$4,$5)
 on conflict do nothing returning id`,[kind,fils,'MOCK-'+ref,reverse,kind==='payment'?'MOCK-credit':null])
async function check(expected){
 const {rows}=await db.query('select paid::text,fee::text,expected_net::text,state from owner_statement')
 assert.deepEqual(rows.map(Object.values),[expected])
}
await entry('charge',500000,'month')
assert.equal((await entry('charge',500000,'month2')).rows.length,0)
await check(['0','0','0','review'])
const first=(await entry('payment',100005,'line1')).rows[0].id
await assert.rejects(entry('payment',400000,'over'),/ALLOCATION_EXCEEDS_TRANSACTION/)
await check(['100005','10001','90004','review'])
await entry('reversal',100005,'reverse',first)
await entry('payment',500000,'line2')
assert.equal((await entry('payment',500000,'line2')).rows.length,0)
await check(['500000','50000','450000','awaiting_bank'])
await entry('bank_fee',50000,'fee')
await entry('bank_net',450000,'net')
await check(['500000','50000','450000','matched_mock'])
assert.equal((await db.query("select id from postings group by id having count(*)<>2 or sum(case when side='debit' then fils else -fils end)<>0")).rows.length,0)
await assert.rejects(entry('payment',1,'line2'),/conflicting replay/)
await assert.rejects(db.exec('truncate ledger,adjustments'),/append only/)
await assert.rejects(db.exec('delete from ledger'),/append only/)
await assert.rejects(db.exec('update ledger set fils=1'),/append only/)
await db.exec('set role authenticated')
for(const n of [1,2,3,4,5,6,7,8]){
 await db.exec('set test.subject='+id(n))
 assert.equal((await db.query('select * from owner_statement')).rows.length,[1,3,6].includes(n)?1:0)
 await assert.rejects(entry('payment',1,'blocked'),{code:'42501'})
}
console.log('Ledger: partial, rounding, reversal, duplicate payment, bank confirmation and RLS PASS')
await db.exec('reset role')
await db.exec(`insert into ledger(contract_id,version,due_on,kind,fils,source_ref)
 values(${id(21)},1,'2020-01-01','charge',500000,'MOCK-overdue')`)
const advance=n=>db.exec(`insert into case_steps(contract_id,version,step) values(${id(21)},1,${n})`)
await assert.rejects(advance(2),/invalid transition/)
for(let n=1;n<=4;n++)await advance(n)
await assert.rejects(advance(5),{code:'23514'})
await assert.rejects(advance(6),/invalid transition/)
const hold=()=>db.exec(`insert into deduction_reviews values(${id(21)},1,'2027-01-01','pending')`)
await hold()
await assert.rejects(hold(),{code:'23505'})
console.log('Overdue review, step order, missing lawsuit approval and duplicate hold PASS')
await db.exec(`
 insert into contract_versions values(${id(22)},2,${id(22)},${id(22)},'2027-02-12'),
 (${id(22)},3,${id(22)},${id(22)},'2027-02-19');
 insert into ledger(contract_id,version,due_on,kind,fils,source_ref)
 values(${id(22)},2,'2027-02-12','charge',123,'MOCK-month'),
 (${id(22)},3,'2027-03-01','charge',456,'MOCK-next');
`)
await assert.rejects(db.exec(`insert into ledger(contract_id,version,due_on,kind,fils,source_ref)
 values(${id(22)},3,'2027-02-20','charge',789,'MOCK-bad')`),/VERSION_MISMATCH/)
await db.exec(`insert into period_closures(contract_id,version,period) values(${id(22)},2,'2027-02-01')`).then(
 ()=>assert.fail('missing mandate'),err=>assert.match(err.message,/PERIOD_NOT_READY/))
console.log('First partial month and version selection PASS')
await db.exec("insert into period_closures(contract_id,version,period) values("+id(21)+",1,'2027-01-01')")
await assert.rejects(entry("payment",1,"late"),/PERIOD_CLOSED/)

await db.exec(`insert into period_closures(contract_id,version,period) values(${id(21)},1,'2020-01-01')`)
await db.exec(`insert into bank_lines select 'MOCK-late-'||k,id,1,owner_user,'credit',5,'2020-02-05','2020-01-20'
 from contracts cross join unnest(array['a','b','c']) k where id=${id(21)}`)
const adjust=(amount,key)=>db.query(`insert into adjustments(original_id,source_ref,receipt_delta,reason,bank_ref)
 select id,$1,$2,'late_credit',$3 from ledger where source_ref='MOCK-overdue' returning fee_delta`,['MOCK-'+key,amount,'MOCK-late-'+key])
for(const [key,delta] of [['a',1],['b',0],['c',1]]){
 assert.equal(Number((await adjust(5,key)).rows[0].fee_delta),delta)
}
assert.equal((await adjust(5,'a')).rows.length,0)
await assert.rejects(adjust(4,'a'),/IDEMPOTENCY_CONFLICT/)
await db.exec(`insert into adjustments(original_id,source_ref,receipt_delta,reason,reversal_of,received_at)
 select original_id,'MOCK-reverse-a',-5,'correction',id,'2020-03-05' from adjustments where source_ref='MOCK-a'`)
await assert.rejects(db.exec('truncate adjustments'),/append only/)
await assert.rejects(db.exec("update period_closures set closed_at=now()"),/append only/)
await assert.rejects(db.exec("insert into ledger(contract_id,version,due_on,kind,fils,source_ref) values("+id(21)+",1,'2024-02-01','charge',1,'MOCK-missing')"),/MISSING_PERIOD/)
await assert.rejects(db.exec('delete from adjustments'),/append only/)
assert.equal((await db.query('select id from adjustment_postings group by id,kind having sum((2*debit-1)*fils)<>0')).rows.length,0)
assert.equal(Number((await db.query("select paid from owner_statement where due_on='2020-01-01'")).rows[0].paid),0)
await db.exec('set role authenticated')
for(const n of [1,2,4]){
 await db.exec('set test.subject='+id(n))
 const {rows}=await db.query("select receipt_delta_fils,fee_delta_fils,net_delta_fils from preview_adjustments order by settlement_period")
 assert.deepEqual(rows.map(Object.values),n===1?[['15','2','13'],['-5','-1','-4']]:[])
 await assert.rejects(db.query('select source_ref from adjustments'),{code:'42501'})
}
console.log('T-ADJ 01-05: sequential deltas, reversal, closed original, scope, replay PASS')
await db.exec('reset role')
for(const [amount,rate,fee] of [
 ['500000',1000,'50000'],['15',1000,'2'],['14',1000,'1'],['5',1000,'1'],
 ['1',1200,'0'],['333333',1000,'33333'],['0',1000,'0'],['500000',0,'0'],
 ['9007199254740991',1200,'1080863910568919'],['9007199254740993',1200,'1080863910568919']
]){
 const result=await db.query('select round($1::numeric*$2::numeric/10000)::text as fee',[amount,rate])
 assert.equal(result.rows[0].fee,fee)
 assert.equal(((BigInt(amount)*BigInt(rate)+5000n)/10000n).toString(),fee)
}
console.log('T-CALC 01–06,08–10 and above MAX_SAFE_INTEGER PASS. 07 pending decision')
await db.exec('reset role')
const submit=(n,consent=true,name='TEST-ONLY')=>db.query("select public.preview_request("+id(n)+",$1,'0000000001',null,$2,'preview-v2') as ref",[name,consent])
await db.exec('set role anon')
await assert.rejects(submit(41),{code:'42501'})
await db.exec('reset role;set role authenticated;set test.subject='+id(1))
await assert.rejects(submit(41,false),/NO_CONSENT/)
const receipt=(await submit(41)).rows[0].ref
assert.equal((await submit(41)).rows[0].ref,receipt)
await assert.rejects(submit(41,true,'TEST-B'),/KEY_CONFLICT/)
await assert.rejects(submit(42),/DUPLICATE_REQUEST/)
await submit(43,true,'TEST-B')
await submit(44,true,'TEST-C')
await assert.rejects(submit(45,true,'TEST-D'),/SLOW_DOWN/)
await db.exec('set test.subject='+id(2))
assert.equal((await db.query('select * from requests')).rows.length,0)
await assert.rejects(db.exec('delete from requests'),{code:'42501'})
await db.exec('reset role; insert into request_staff values('+id(2)+');set role authenticated')
assert.equal((await db.query('select * from requests')).rows.length,3)
assert.equal((await db.query('select * from request_audit')).rows.length,3)
console.log('Intake: consent, idempotency, duplicates, throttling, assigned staff and audit PASS')
await db.exec('reset role;set constraints all immediate')
assert.equal((await db.query('select count(*)::int as n from issued_statements')).rows[0].n,2)
await assert.rejects(db.exec('delete from issued_statements'),/append only/)
await db.exec(`
 insert into bank_lines values('MOCK-split',${id(21)},1,${id(1)},'credit',100,'2020-02-06','2020-01-25');
 insert into ledger(contract_id,version,due_on,kind,fils,source_ref)
 values(${id(21)},1,'2020-02-01','charge',1000,'MOCK-feb');
`)
const split=(x,y,k=71)=>db.query(`select allocate_mock(${id(21)},'MOCK-split',${id(k)},jsonb_build_array(
 jsonb_build_object('charge',(select id::text from ledger where source_ref='MOCK-overdue'),'fils',$1::text),
 jsonb_build_object('charge',(select id::text from ledger where source_ref='MOCK-feb'),'fils',$2::text)))`,[x,y])
await assert.rejects(split('60','41'),/ALLOCATION_EXCEEDS_TRANSACTION/)
const remaining=async()=>Number((await db.query("select remaining_credit('MOCK-split') as n")).rows[0].n)
assert.equal(await remaining(),100)
await split('60','40')
await split('60','40')
assert.equal(await remaining(),0)
await assert.rejects(split('10','90'),/IDEMPOTENCY_CONFLICT/)
await assert.rejects(split('60','40',72),/ALLOCATION_EXCEEDS_TRANSACTION/)
await db.exec('set role authenticated;set test.subject='+id(2))
const slips=await db.query('select * from public.tenant_receipts('+id(21)+')')
assert.equal(slips.rows.length,5)
assert.deepEqual(Object.keys(slips.rows[0]),['receipt_id','due_on','amount_fils','value_date'])
assert.equal((await db.query('select * from public.tenant_receipts('+id(22)+')')).rows.length,0)
await assert.rejects(split('60','40'),{code:'42501'})
await db.exec('set test.subject='+id(1))
assert.equal((await db.query('select * from public.tenant_receipts('+id(21)+')')).rows.length,0)
await db.exec('reset role')
console.log('Mixed closed/open split, atomic undo, retry and scoped tenant receipts PASS')
await db.exec(`
 create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create function auth.jwt() returns jsonb language sql stable as $$
 select jsonb_build_object('session_id',current_setting('test.session',true)) $$;
 insert into auth.sessions values(${id(80)},${id(2)},now()+interval '5 minutes');
`)
await db.exec(readFileSync(new URL('./014_sessions.sql',import.meta.url),'utf8'))
await db.exec('set role authenticated;set test.subject='+id(2)+';set test.session='+id(80))
const accountsVisible=async()=> (await db.query('select * from preview_accounts')).rows.length
assert.equal(await accountsVisible(),1)
assert.equal((await db.query('select * from public.tenant_receipts('+id(21)+')')).rows.length,5)
await db.exec('set test.subject='+id(1))
assert.equal(await accountsVisible(),0)
await db.exec("reset role;update auth.sessions set not_after=now()-interval '1 second';set role authenticated;set test.subject="+id(2))
assert.equal(await accountsVisible(),0)
await db.exec('reset role;delete from auth.sessions;set role authenticated')
assert.equal(await accountsVisible(),0)
await assert.rejects(db.query('select * from public.tenant_receipts('+id(21)+')'),{code:'42501'})
await assert.rejects(submit(99),{code:'42501'})
console.log('Session binding, expiry, revoked reads and writes PASS')
await db.exec('reset role')
await db.exec(readFileSync(new URL('./015_empty.sql',import.meta.url),'utf8'))
await db.exec(`
 insert into accounting_periods values(${id(21)},'2020-04-01');
 insert into period_closures(contract_id,version,period) values(${id(21)},1,'2020-04-01'),(${id(21)},1,'2020-03-01');
 insert into auth.sessions values(${id(80)},${id(2)},null),(${id(81)},${id(1)},null);
`)
assert.deepEqual((await db.query("select expected_net::text net from issued_statements where period in ('2020-03-01','2020-04-01') order by period")).rows,[{net:'-4'},{net:'0'}])
await assert.rejects(db.exec(`insert into approvals values(${id(82)},${id(21)},1,'mandate',now(),${id(2)})`),/INVALID_APPROVER/)
await db.exec('set role authenticated')
const decision=async(kind,ok=true)=> (await db.query("select public.preview_decision("+id(21)+",1,$1,'sandbox-1',$2) ref",[kind,ok])).rows[0].ref
await assert.rejects(decision('mandate'),{code:'42501'})
await assert.rejects(decision('credit',false),{code:'42501'})
const credit=await decision('credit')
assert.equal(await decision('credit'),credit)
await db.exec('set test.subject='+id(1)+';set test.session='+id(81))
await assert.rejects(decision('credit'),{code:'42501'})
assert.notEqual(await decision('mandate'),credit)
await db.exec('reset role')
assert.equal((await db.query('select * from decision_log')).rows.length,2)
console.log('Zero rent month, adjustment-only statement and scoped decisions PASS')
return credit
}
