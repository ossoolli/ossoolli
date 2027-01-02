import pg from 'pg'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
const c=new pg.Client()
await c.connect()
try{
 const restoring=process.argv[2]==='verify'
 assert.equal((await c.query('show data_directory')).rows[0].data_directory,process.env.TLS_DIR+(restoring?'/restore':'/data'))
 const hash=createHash('sha256')
 for(const table of ['public.preview_accounts','ossoolli_preview.membership','ossoolli_preview.contracts','ossoolli_preview.ledger','ossoolli_preview.owner_reads','ossoolli_preview.pilot_invites','ossoolli_preview.applications','ossoolli_preview.session_blocks','ossoolli_preview.access_events']){
  const {rows}=await c.query('select to_jsonb(t)::text as item from '+table+' t order by 1')
  assert.ok(rows.length)
  hash.update(JSON.stringify([table,rows]))
 }
 const {rows}=await c.query("select kind,fils::text from ossoolli_preview.ledger order by kind")
 assert.deepEqual(rows,[{kind:'charge',fils:'500000'},{kind:'payment',fils:'200000'}])
 assert.equal((await c.query("select from auth.sessions")).rowCount,0)
 assert.equal((await c.query("select from ossoolli_preview.owner_reads r left join ossoolli_preview.contracts c on r.contract_id=c.id where r.contract_id is not null and c.owner_user is distinct from r.actor")).rowCount,0)
 const file=process.env.TLS_DIR+'/snapshot'
 if(restoring){assert.equal(fs.readFileSync(file,'utf8'),hash.digest('hex'));console.log('PASS restored nine tables, exact amounts, read scope and zero sessions')}
 else fs.writeFileSync(file,hash.digest('hex'))
}finally{await c.end()}
