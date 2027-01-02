import {finance} from '../../apps/invite/finance.mjs'
import assert from 'node:assert/strict'
const row={contract_id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',version:1,due_on:'2027-01-01',due_fils:'9007199254740993',paid_fils:'2'}
const check=rows=>finance(async path=>{
 assert.ok(path.startsWith('/rest/v1/preview_statements?select=contract_id,version,due_on,due_fils,paid_fils&'))
 return rows
},(status,body)=>({status,body}))
for(const bad of [null,Array(51).fill(row),[row,{...row,paid_fils:'1'}],...[3,'-1','2.00','9007199254740994'].map(paid_fils=>[{...row,paid_fils}])]){
 assert.equal((await check(bad)).status,503)
}
const {status,body}=await check([row,row])
assert.equal(status,200)
assert.ok(body.includes('9007199254740.991')&&body.includes('0.002')&&!body.includes(row.contract_id))
assert.ok((await check([])).body.includes('لا توجد'))
console.log('PASS finance bigint, duplicate, conflicts, invalid, partial list, no exposure and empty')
