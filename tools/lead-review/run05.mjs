// Two independent psql processes on the disposable local cluster only.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
export async function run05(c,claims,ticket,holder){
 const {sub,session_id,aal}=claims
 for(const value of [sub,session_id,ticket])assert.match(value,/^[0-9a-f-]{36}$/)
 assert.equal(aal,'aal2')
 assert.equal(process.env.PGHOST,'127.0.0.1')
 assert.equal(process.env.REVIEW_ONLY,'isolated')
 const version=(await c.query('show server_version_num')).rows[0].server_version_num
 assert.equal(version.slice(0,2),'17')
 const env=Object.fromEntries(['PATH','PGUSER','PGHOST','PGDATABASE','PGPORT','PGPASSWORD'].map(k=>[k,process.env[k]]))
 const start=name=>{
  const p=spawn('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'],{env:{...env,PGAPPNAME:name}})
  const r={p,out:'',err:'',done:once(p,'close')}
  p.stderr.on('data',x=>r.err+=x)
  p.stdout.on('data',x=>r.out+=x)
  return r
 }
 const command=`begin; set local statement_timeout='12s'; set local role authenticated;
 set local request.jwt.claims='${JSON.stringify({sub,session_id,aal})}';
 select public.review_tenant_access('${ticket}','active','pending');\n`
 const a=start('approval_first'),b=start('approval_second')
 const wait=async f=>{for(let n=0;n<200;n++){if(await f())return;await sleep(25)}throw Error('RUN05 synchronization missing')}
 try{
  a.p.stdin.write(command)
  await wait(()=>a.out.trim()==='active')
  b.p.stdin.end(command+'commit;\n')
  await wait(async()=> (await c.query("select from pg_stat_activity a, pg_stat_activity b where a.application_name='approval_first' and b.application_name='approval_second' and a.pid=any(pg_blocking_pids(b.pid))")).rowCount===1)
  a.p.stdin.end('set constraints all immediate;commit;\n')
  assert.equal((await a.done)[0],0)
  assert.equal((await b.done)[0],3)
  assert.ok(/P0001:\s+STALE_DECISION/.test(b.err),'expected stale decision')
  const result=await c.query(`select from ossoolli_preview.applications a
    join ossoolli_preview.membership m on m.user_id=a.holder and m.workspace_id=a.workspace
    join ossoolli_preview.access_events e on e.resource=a.id and e.action='active'
    where a.id=$1 and a.state='active' and a.reviewer=$2 and e.actor=$2 and a.holder=$3`,[ticket,sub,holder])
  assert.equal(result.rowCount,1)
  writeFileSync('RUN-05.json',JSON.stringify({workflow:process.env.GITHUB_SHA||'local',pilot:process.env.PILOT_SHA||'local',version,psqlProcesses:2,lockWaitObserved:true,commits:1,matchingReviewer:true,decisions:1,rejection:'P0001 STALE_DECISION'},null,2))
  console.log('PASS RUN-05 two psql, blocked, 1 decision and 1 stale rejection')
 }finally{for(const {p} of [a,b])if(p.exitCode===null)p.kill()}
}
