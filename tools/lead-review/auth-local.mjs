import pg from 'pg'
import {readFileSync} from 'node:fs'
import {createHmac,randomUUID as id} from 'node:crypto'
import assert from 'node:assert/strict'
import {handle} from '../../apps/erp/edge/worker.mjs'
const c=new pg.Client();await c.connect()
assert.equal((await c.query('show data_directory')).rows[0].data_directory,process.env.REVIEW_DATA)
const root='http://127.0.0.1:56432'
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const payload=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',exp:Math.floor(Date.now()/1000)+300})
const admin=payload+'.'+createHmac('sha256',process.env.GOTRUE_JWT_SECRET).update(payload).digest('base64url')
async function provision(email,type){
 const r=await fetch(root+'/admin/generate_link',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({email,type})})
 const data=await r.json()
 assert.equal(r.status,200,data.error_code)
 return data
}
await c.query(`grant usage on schema auth to authenticated;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean);
create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;`)
const {readdirSync}=await import('node:fs')
for(const f of readdirSync('../../apps/erp/database').filter(f=>/^0\d\d.*sql$/.test(f)).sort()){
 await c.query(readFileSync('../../apps/erp/database/'+f,'utf8'))
}
await c.query(readFileSync('pilot-membership.sql','utf8'))
await c.query("notify pgrst, 'reload schema'")
const origin='https://pilot.invalid',env={PREVIEW_ORIGIN:origin,SUPABASE_URL:'https://local.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local',REVIEW_DESK:'synthetic-only'}
const send=async(url,init)=>{const result=await fetch(url.replace(env.SUPABASE_URL+'/auth/v1',root).replace(env.SUPABASE_URL+'/rest/v1','http://127.0.0.1:56433'),init);return result}
const api=(email,path,cookie='',data)=>handle(new Request(origin+path,{method:data?'POST':'GET',headers:{origin,cookie},body:data?new URLSearchParams(data):undefined}),env,send,email)
const users=[]
const signup=await fetch(root+'/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:id()+'@example.invalid',password:id()})})
assert.equal(signup.status,422)
for(const kind of ['owner','tenant','finance','legal','admin','desk','owner','tenant']){
 const email=id()+'@example.invalid',password=id(),a=await provision(email,'invite')
 let first
 if(process.env.INVITE_TEST==='1'&&['owner','tenant'].includes(kind)){
   const {activate}=await import('./owner-test.mjs')
   const {otp}=await import('./invite-test.mjs')
   first=await activate(a,password,send,otp,users.length>=6?1440:390)
 }else{
 const activation=await api(email,'/activate','',{password,type:'invite',token_hash:a.hashed_token})
 assert.equal(activation.status,303,'activation')
 }
 const login=()=>api(email,'/session','',{email,password,...(kind==='desk'?{destination:'desk'}:{})})
 if(!users.length)assert.equal((await login()).status,401)
 if(kind==='desk')await c.query('insert into ossoolli_public.desk_members values($1,true)',[a.id])
 else await c.query('insert into public.preview_accounts(user_id,kind,scope) values($1,$2,$3)',[a.id,kind,['owner','tenant'].includes(kind)?users.length<6?'A':'B':null])
 users.push({email,password,login,uid:a.id,kind,...first})
}
for(const i of [0,6]){
 const w=id(),p=id(),lease=id()
 for(const u of users.slice(i,i===0?5:8))await c.query('insert into ossoolli_preview.membership values($1,$2,$3)',[u.uid,w,u.kind==='admin'?'manager':u.kind])
 await c.query('insert into ossoolli_preview.properties values($1,$2,$3)',[p,w,users[i].uid])
 await c.query('insert into ossoolli_preview.contracts values($1,$2,$3,$4,500,$5)',[lease,w,users[i].uid,users[i+1].uid,p])
 users[i].lease=lease
}
if(process.env.INVITE_TEST==="1"){
 await c.query(readFileSync("../../apps/invite/local-only.sql","utf8"))
 await (await import("./invite-test.mjs")).pilot(users,send,c)
 await c.end()
}else{
for(const [i,u] of users.entries()){
 const res=await u.login()
 assert.equal(res.status,303,u.kind)
 const cookie=res.headers.get('set-cookie').split(';')[0],path=u.kind==='desk'?'/api/desk':'/api/me'
 const me=await api(u.email,path,cookie)
 assert.equal(me.status,200,u.kind)
 if(u.kind!=='desk'){
   assert.deepEqual((await me.json()).keys,[users[i<6?0:6].lease])
   assert.equal((await api(u.email,'/api/records/'+users[i<6?6:0].lease,cookie)).status,404)
   assert.equal((await api(u.email,'/api/records/'+users[i<6?0:6].lease,cookie)).status,200)
 }else assert.equal((await api(u.email,'/api/me',cookie)).status,403)
 if(u.kind==='desk')await c.query('update ossoolli_public.desk_members set active=false where actor=$1',[u.uid])
 else if(i!==0)await c.query('delete from ossoolli_preview.membership where user_id=$1',[u.uid])
 if(i!==0)assert.equal((await api(u.email,path,cookie)).status,403)
 assert.equal((await api(u.email,'/logout',cookie,{})).status,204)
 assert.ok([401,403].includes((await api(u.email,path,cookie)).status))
 console.log('PASS',i,u.kind)
}
const u=users[0],r=await provision(u.email,'recovery'),password=id()
assert.equal((await api(u.email,'/activate','',{password,type:'recovery',token_hash:r.hashed_token})).status,303)
assert.equal((await u.login()).status,401)
const final=await api(u.email,'/session','',{email:u.email,password})
assert.equal(final.status,303)
const oldCookie=final.headers.get('set-cookie').split(';')[0]
assert.equal((await api(u.email,'/logout',oldCookie,{})).status,204)
assert.ok([401,403].includes((await api(u.email,'/api/me',oldCookie)).status))
assert.equal((await api(u.email,'/activate','',{password:id(),type:'recovery',token_hash:r.hashed_token})).status,401)
console.log('PASS recovery')
await c.end()
}
