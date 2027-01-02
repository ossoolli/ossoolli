import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {readFileSync} from 'node:fs'
export async function legal(c,list){
 const contract=list[0].lease,owner=list[0].uid,lawyer=list[3].uid
 const open=id(),closed=id(),other=id()
 await c.query('begin;set local search_path=ossoolli_preview,public')
 await c.query("insert into cases values($1,$4,'formal_notice'),($2,$4,'recovered'),($3,$4,'formal_notice')",[open,closed,other,contract])
 const ddl=readFileSync('../../apps/invite/024-case-gate.sql','utf8')
 await c.query(ddl.replace(/^begin;|^commit;/gm,''))
 const evidence=async(k,p,expired=false)=>{
  const doc=id()
  await c.query("insert into documents values($1,$2,'case')",[doc,contract])
  return c.query("insert into case_evidence values(gen_random_uuid(),$1,$2,$3,$4,$5,$6,now()-interval '2 hours',now()+$7::interval,null)",[k,contract,owner,lawyer,doc,p,expired?'-1 hour':'1 hour'])
 }
 const deny=async(fn,message)=>{
   await c.query('savepoint negative')
   await assert.rejects(fn(),{code:'P0001',message})
   await c.query('rollback to negative')
 }
 const result=async(k,l=lawyer)=>(await c.query("select case_preflight($1,$2,'lawsuit') as status",[k,l])).rows[0].status
 await deny(()=>evidence(closed,'assignment'),'CASE_OR_DOCUMENT_INELIGIBLE')
 await deny(()=>c.query("update cases set stage='late' where id=$1",[closed]),'CASE_FINAL')
 await deny(()=>c.query("update cases set stage='recovered' where id=$1",[open]),'ACCOUNTANT_SIGNOFF_UNAVAILABLE')
 await evidence(open,'assignment',true)
 assert.equal(await result(open),'NO_ACTIVE_ASSIGNMENT')
 await evidence(open,'assignment')
 assert.equal(await result(other),'NO_ACTIVE_ASSIGNMENT')
 assert.equal(await result(open,list[2].uid),'NO_ACTIVE_ASSIGNMENT')
 assert.equal(await result(open),'SEPARATE_CONSENT_REQUIRED')
 await evidence(open,'lawsuit')
 assert.equal(await result(open),'SIGNATURE_REVIEW_REQUIRED')
 await c.query("update case_evidence set revoked_at=now() where purpose='assignment'")
 assert.equal(await result(open),'NO_ACTIVE_ASSIGNMENT')
 await c.query('rollback')
 await c.query(ddl)
 console.log('PASS case linkage, expiry, revocation, closed case, separate consent, accountant gate')
}
