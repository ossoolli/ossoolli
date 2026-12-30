import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const db=new PGlite()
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
await db.close()
console.log('Invoices, legal cases and claims RLS PASS')
