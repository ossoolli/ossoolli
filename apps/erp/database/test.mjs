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
await db.close()
console.log('RLS PASS')
