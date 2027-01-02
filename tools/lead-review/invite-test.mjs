import "./finance-test.mjs"
import {legal} from './legal-check.mjs'
import {lifecycle} from './lifecycle.mjs'
import {matrix,verifyCoverage} from "./owner-matrix.mjs"
import {setup,browser,tenantBrowser} from "./owner-test.mjs"
import {run} from '../../apps/invite/worker.mjs'
import {createHmac} from 'node:crypto'
import assert from 'node:assert/strict'
export async function pilot(users,send,c){
 const list=users,origin='https://invite.invalid'
 await setup(c,users[0].lease)
 await legal(c,list)
 await c.query((await import('node:fs')).readFileSync('../../apps/invite/025-session-security.sql','utf8'))
 await c.query((await import("node:fs")).readFileSync("cases-local.sql","utf8"))
 await c.query("notify pgrst, 'reload schema'")
 const auth=async(path,body,token)=>{
   const r=await send('https://local.supabase.co/auth/v1'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
   const data=r.status===204?{}:await r.json()
   assert.ok(r.ok,path+' '+r.status+' '+data.error_code)
   return data
 }
 const pass={limit:async()=>({success:true})}
 const env={ORIGIN:origin,IP:pass,ACCOUNT:pass,PUBLIC_KEY:'sb_publishable_local'}
 const go=(path,cookie='',data,from=origin,opts={})=>run(new Request(origin+path,{method:data?'POST':'GET',headers:{cookie,origin:from,'CF-Connecting-IP':'192.0.2.1'},body:data?new URLSearchParams(data):undefined}),{...env,...opts},(url,init)=>opts.INJECT_TEST_FAILURE&&url.endsWith('/tenant_due')?new Response(null,{status:503}):send(url.replace('https://jawqhosoexluaclyzcew.supabase.co','https://local.supabase.co'),init))
 const invites=[]
 for(const [i,u] of list.entries()){
   const {email,password}=u
   if(u.enrolled){
     invites.push({id:u.uid,email,role:u.kind,factor:u.enrolled,scope:i<6?'A':'B',until:new Date(Date.now()+540000).toISOString()})
     continue
   }
   const t=(await auth('/token?grant_type=password',{email,password})).access_token
   const f=await auth('/factors',{factor_type:'totp',issuer:'review'},t)
   const p='/factors/'+f.id
   const challenge=await auth(p+'/challenge',{},t)
   u.secret=f.totp.secret
   const verified=await auth(p+'/verify',{challenge_id:challenge.id,code:otp(u.secret)},t)
   await auth('/logout?scope=local',{},verified.access_token)
   invites.push({id:u.uid,email,role:u.kind,factor:f.id,scope:['owner','tenant'].includes(u.kind)?i>=6?'B':'A':null,until:new Date(Date.now()+540000).toISOString()})
 }
 for(const a of invites)await c.query("insert into ossoolli_preview.pilot_invites(actor,factor,role_name,workspace,scope,expires_at) values($1,$2,$3,(select workspace_id from ossoolli_preview.membership where user_id=$1),$4,$5)",[a.id,a.factor,a.role,a.scope,a.until])
 env.INVITES=JSON.stringify(invites)
 assert.equal((await go('/session','',{},'https://other.invalid')).status,403)
 assert.equal((await go('/session','',{},origin,{IP:{limit:async()=>({success:false})}})).status,429)
 await new Promise(r=>setTimeout(r,31000-Date.now()%30000))
 await lifecycle(c,list,go,otp,send)
 await new Promise(r=>setTimeout(r,31000-Date.now()%30000))
 await Promise.all(list.map(async(u,i)=>{
   const {email,password}=u
   const t=(await auth('/token?grant_type=password',{email,password})).access_token
   const check=t=>matrix({...u,area:i>=6?1:0},t,[list[0].lease,list[6].lease],send)
   await check(t)
   assert.equal((await go('/portal','__Host-pilot='+t)).status,401)
   for(const relation of ['preview_accounts','preview_leases']){
     const denied=await send('https://local.supabase.co/rest/v1/'+relation,{headers:{Authorization:'Bearer '+t}})
     assert.equal(denied.status,200)
     assert.deepEqual(await denied.json(),[])
   }
   await auth('/logout?scope=local',{},t)
   const data={email,password,otp:otp(u.secret)}
   if(u.kind==='desk'){
     const token=(await auth('/token?grant_type=password',{email,password})).access_token
     const rpc=t=>send('https://local.supabase.co/rest/v1/rpc/desk_requests',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:'{}'})
     assert.equal((await rpc(token)).status,403)
     const path='/factors/'+invites[i].factor
     const challenge=await auth(path+'/challenge',{},token)
     const verified=await auth(path+'/verify',{challenge_id:challenge.id,code:data.otp},token)
     const t2=verified.access_token
     await check(t2)
     assert.equal((await rpc(t2)).status,200)
     await c.query("update ossoolli_public.desk_members set active=false where actor=$1",[u.uid])
     assert.equal((await rpc(t2)).status,403)
     await auth('/logout?scope=local',{},t2)
     console.log("PASS desk MFA RPC and deactivation")
     return
   }
   assert.equal((await go('/session','',{...data,role:'admin'})).status,401)
   if(i===0)return browser(go,data,list[0].lease,list[6].lease,check,send)
   if(i===1)return tenantBrowser(go,data,list[0].lease,list[6].lease,check,send)
   const r=await go('/session','',data)
   assert.equal(r.status,303,u.kind+' MFA '+r.status)
   const cookie=r.headers.get('set-cookie').split(';')[0]
   await check(cookie.split("=")[1])
   const view=await go('/portal',cookie)
   assert.equal(view.status,200)
   const page=await view.text()
   if(['admin','legal'].includes(u.kind)){
     const token=cookie.split('=')[1]
     assert.ok(!page.includes(list[0].lease))
     for(const view of ['preview_leases','preview_statements','preview_adjustments','preview_receipts','preview_issued']){
       const res=await send('https://local.supabase.co/rest/v1/'+view,{headers:{Authorization:'Bearer '+token}})
       assert.equal(res.status,200)
       assert.deepEqual(await res.json(),[])
     }
   }else assert.ok(page.includes(list[i>=6?6:0].lease)&&!page.includes(list[i>=6?0:6].lease))
   if(['finance','admin','legal'].includes(u.kind)){
     const trial=await go('/portal',cookie,undefined,origin,{CASE_LAB:'synthetic'})
     assert.equal(trial.status,200)
     const summary=await trial.text()
     for(const value of ['المطابقة المالية','500.000','200.000','300.000'])assert.equal(summary.includes(value),u.kind==='finance',u.kind+' '+value)
     assert.ok(!summary.includes(list[0].lease)&&!summary.includes(list[6].lease))
     if(u.kind==='finance')console.log('PASS local finance summary from scoped PostgREST, no identifiers')
   }
   const wrong={...invites[i],role:u.kind==='admin'?'owner':'admin'}
   assert.equal((await go('/portal',cookie,null,origin,{INVITES:JSON.stringify([wrong])})).status,401)
   assert.equal((await go('/portal',cookie,null,origin,{INVITES:'[]'})).status,401)
   await c.query("update ossoolli_preview.pilot_invites set expires_at=now() where actor=$1",[u.uid])
   assert.equal((await go('/portal',cookie)).status,401)
   if(u.kind==='tenant')assert.equal((await go('/receipt-file/'+list[6].lease,cookie)).status,401)
   assert.equal((await go('/logout',cookie,{})).status,200)
   assert.equal((await go('/portal',cookie)).status,401)
   console.log('PASS isolated TOTP, AAL1 rejection, cross workspace, revoked invite, logout',u.kind)
 }))
 verifyCoverage()
} export function otp(secret){
   const bits=[...secret.replace(/=+$/,'')].map(l=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(l).toString(2).padStart(5,'0')).join('')
   const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)))
   const h=createHmac('sha1',Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2)))).update(b).digest()
   return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
 }
