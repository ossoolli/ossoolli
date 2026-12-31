import {run} from '../../apps/invite/worker.mjs'
import {createHmac} from 'node:crypto'
import assert from 'node:assert/strict'
export async function pilot(users,send,c){
 const list=users.filter(u=>u.kind!=='desk'),origin='https://invite.invalid'
 const auth=async(path,body,token)=>{
   const r=await send('https://local.supabase.co/auth/v1'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
   const data=r.status===204?{}:await r.json()
   assert.ok(r.ok,path+' '+r.status+' '+data.error_code)
   return data
 }
 function otp(secret){
   const bits=[...secret.replace(/=+$/,'')].map(l=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(l).toString(2).padStart(5,'0')).join('')
   const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)))
   const h=createHmac('sha1',Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2)))).update(b).digest()
   return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
 }
 const pass={limit:async()=>({success:true})}
 const env={ORIGIN:origin,IP:pass,ACCOUNT:pass,PUBLIC_KEY:'sb_publishable_local'}
 const go=(path,cookie='',data,from=origin,opts={})=>run(new Request(origin+path,{method:data?'POST':'GET',headers:{cookie,origin:from,'CF-Connecting-IP':'192.0.2.1'},body:data?new URLSearchParams(data):undefined}),{...env,...opts},(url,init)=>send(url.replace('https://jawqhosoexluaclyzcew.supabase.co','https://local.supabase.co'),init))
 const invites=[]
 for(const [i,u] of list.entries()){
   const {email,password}=u
   const t=(await auth('/token?grant_type=password',{email,password})).access_token
   const f=await auth('/factors',{factor_type:'totp',issuer:'review'},t)
   const p='/factors/'+f.id
   const challenge=await auth(p+'/challenge',{},t)
   u.secret=f.totp.secret
   const verified=await auth(p+'/verify',{challenge_id:challenge.id,code:otp(u.secret)},t)
   await auth('/logout?scope=local',{},verified.access_token)
   invites.push({id:u.uid,email,role:u.kind,factor:f.id,scope:['owner','tenant'].includes(u.kind)?i>=5?'B':'A':null,until:new Date(Date.now()+120000).toISOString()})
 }
 env.INVITES=JSON.stringify(invites)
 assert.equal((await go('/session','',{},'https://other.invalid')).status,403)
 assert.equal((await go('/session','',{},origin,{IP:{limit:async()=>({success:false})}})).status,429)
 await new Promise(r=>setTimeout(r,31000-Date.now()%30000))
 await Promise.all(list.map(async(u,i)=>{
   const {email,password}=u
   const t=(await auth('/token?grant_type=password',{email,password})).access_token
   assert.equal((await go('/portal','__Host-pilot='+t)).status,401)
   for(const relation of ['preview_accounts','preview_leases']){
     const denied=await send('https://local.supabase.co/rest/v1/'+relation,{headers:{Authorization:'Bearer '+t}})
     assert.equal(denied.status,200)
     assert.deepEqual(await denied.json(),[])
   }
   await auth('/logout?scope=local',{},t)
   const data={email,password,otp:otp(u.secret)}
   assert.equal((await go('/session','',{...data,role:'admin'})).status,401)
   const r=await go('/session','',data)
   assert.equal(r.status,303,u.kind+' MFA '+r.status)
   const cookie=r.headers.get('set-cookie').split(';')[0]
   const view=await go('/portal',cookie)
   assert.equal(view.status,200)
   const page=await view.text()
   assert.ok(page.includes(list[i>=5?5:0].lease)&&!page.includes(list[i>=5?0:5].lease))
   const wrong={...invites[i],role:u.kind==='admin'?'owner':'admin'}
   assert.equal((await go('/portal',cookie,null,origin,{INVITES:JSON.stringify([wrong])})).status,401)
   assert.equal((await go('/portal',cookie,null,origin,{INVITES:'[]'})).status,401)
   assert.equal((await go('/logout',cookie,{})).status,200)
   assert.equal((await go('/portal',cookie)).status,401)
   console.log('PASS isolated TOTP, AAL1 rejection, cross workspace, revoked invite, logout',u.kind)
 }))
}
