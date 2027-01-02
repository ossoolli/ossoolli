import {createHash} from 'node:crypto'
import {run} from '../../apps/invite/worker.mjs'
import {createServer} from 'node:https'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
export async function setup(c,lease){
 await c.query(readFileSync('../../apps/invite/020-owner.sql','utf8'))
 await c.query(readFileSync('../../apps/invite/021-allocated.sql','utf8'))
 await c.query(readFileSync('../../apps/invite/022-audit.sql','utf8'))
 await c.query(readFileSync('../../apps/invite/023-access.sql','utf8'))
 await c.query("grant usage on schema storage to authenticated;grant select on storage.objects to authenticated;insert into storage.objects values('ossoolli-preview','drafts.json')")
 await c.query("set search_path=ossoolli_preview,public")
 for(const sql of [
 "insert into properties select gen_random_uuid(),workspace_id,owner_user from contracts where id=$1",
 "insert into contracts select gen_random_uuid(),c.workspace_id,c.owner_user,c.tenant_user,0,p.id from contracts c join properties p using(workspace_id) where c.id=$1",
 "insert into accounting_periods select id,'2027-01-01' from contracts where id=$1",
 "insert into units select property_id,property_id from contracts where id=$1",
 "insert into contract_versions select id,1,property_id,property_id,'2019-01-01' from contracts where id=$1",
 "insert into approvals select id,id,1,'mandate',now(),owner_user from contracts where id=$1",
 "insert into bank_mandates(contract_id,version,approval,basis_points,cap_fils,valid_from,valid_until,status,owner_user) select id,1,id,1000,null,'2019-01-01','2027-12-31','mock_active',owner_user from contracts where id=$1",
 "insert into bank_lines select 'MOCK-in',id,1,owner_user,'credit',200000,now(),'2027-01-01' from contracts where id=$1",
 "insert into ledger(contract_id,version,due_on,kind,fils,source_ref) values($1,1,'2027-01-01','charge',500000,'MOCK-charge')",
 "insert into ledger(contract_id,version,due_on,kind,fils,source_ref,bank_ref) values($1,1,'2027-01-01','payment',200000,'MOCK-pay','MOCK-in')"
 ])await c.query(sql,[lease])
 await c.query("reset search_path; notify pgrst,'reload schema'")
}
export async function browser(go,data,own,other,check,send){
 const {server,origin,replayCookie}=await loopback(go)
 const savedCookie=replayCookie
 const b=await chromium.launch({executablePath:process.env.CHROMIUM})
 try{
 const p=await b.newPage({ignoreHTTPSErrors:true,viewport:{width:360,height:800}})
 p.on('response',r=>console.log(new URL(r.url()).pathname.split('/')[1],r.status()))
 await p.goto(origin)
 for(const [key,v] of Object.entries(data))await p.locator('[name='+key+']').fill(v)
 await p.getByRole('button',{name:'دخول'}).click()
 await p.waitForURL('**/portal',{timeout:6000})
 const saved=savedCookie()
 await check(saved.split("=")[1])
 assert.equal((await go('/statement/'+other,saved)).status,404)
 assert.equal((await go('/statement/'+own)).status,401)
 for(const [width,height] of [[360,800],[390,844],[1440,900]]){
   await p.setViewportSize({width,height})
   await p.reload()
   for(const path of ['portal','statement']){
     if(path==='statement')await p.locator('a[href="/statement/'+own+'"]').click()
     await p.locator('main').waitFor()
     const t=await p.innerText('body')
     for(const value of ['500.000','200.000','300.000'])assert.ok(t.includes(value),path+value)
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
     await p.screenshot({path:'owner-'+path+'-'+width+'.png',fullPage:true})
   }
   await p.getByText('العودة للمحفظة').click()
 }
 await p.getByRole('button',{name:'خروج'}).click()
 await p.getByText('انتهت الجلسة').waitFor()
 assert.equal((await go('/portal',saved)).status,401)
 const replay=await send('https://local.supabase.co/rest/v1/owner_cards?select=id',{headers:{Authorization:'Bearer '+saved.split('=')[1]}})
 assert.equal(replay.status,200)
 assert.deepEqual(await replay.json(),[])
 console.log('PASS owner browser, statement, cross account, replay')
 }finally{await b.close();server.close()}
}

export async function loopback(go){
 let saved
 const tls=name=>readFileSync(process.env.TLS_DIR+'/'+name)
 const server=createServer({key:tls('key'),cert:tls('cert')},async(req,res)=>{
   let body=''
   for await(const chunk of req)body+=chunk
   const from=req.headers.origin===origin?'https://invite.invalid':req.headers.origin||'null'
   const response=await go(req.url,req.headers.cookie||'',req.method==='POST'?Object.fromEntries(new URLSearchParams(body)):undefined,from)
   if(response.status===303)saved=response.headers.get('set-cookie').split(';')[0]
   res.writeHead(response.status,Object.fromEntries(response.headers))
   res.end(await response.text())
 })
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const origin='https://127.0.0.1:'+server.address().port
 return {server,origin,replayCookie:()=>saved}
}

export async function activate(a,password,send,otp,width){
 const base='https://invite.invalid'
 const limit={limit:async()=>({success:true})}
 const entry={email:a.email,id:a.id,fingerprint:createHash('sha256').update(a.hashed_token).digest('hex'),until:new Date(Date.now()+120000).toISOString()}
 const env={ORIGIN:base,IP:limit,ACCOUNT:limit,PUBLIC_KEY:'sb_publishable_local',ENROLLMENTS:JSON.stringify([entry]),INVITES:'[]'}
 const go=(path,cookie='',data,from=base,opts={})=>run(new Request(base+path,{method:data?'POST':'GET',headers:{origin:from,cookie,'CF-Connecting-IP':'192.0.2.1'},body:data?new URLSearchParams(data):undefined}),{...env,...opts},(url,init)=>send(url.replace('https://jawqhosoexluaclyzcew.supabase.co','https://local.supabase.co'),init))
 const form={invite:a.hashed_token,password}
 assert.equal((await go('/activate','',{...form,invite:'x'.repeat(64)})).status,401)
 assert.equal((await go('/activate','',form,base,{ENROLLMENTS:JSON.stringify([{...entry,until:'2000-01-01'}])})).status,401)
 const {server,origin}=await loopback(go)
 const b=await chromium.launch({executablePath:process.env.CHROMIUM})
 try{
  const p=await b.newPage({ignoreHTTPSErrors:true,viewport:{width,height:width===390?844:900}})
  p.setDefaultTimeout(5000)
  const logs=[]
  p.on('console',m=>logs.push(m.text()))
  p.on('request',r=>logs.push(r.url()))
  await p.goto(origin)
  await p.locator('a[href="/activate"]').click()
  await p.locator('[name=invite]').fill(form.invite)
  await p.locator('[name=password]').fill(password)
  await p.locator('button').click()
  const secret=await p.locator('code').innerText()
  const setup=(await p.context().cookies()).find(x=>x.name==='__Host-setup')
  assert.ok(setup?.httpOnly&&setup.secure)
  const [token,enrolled]=setup.value.split('~')
  assert.equal((await go('/portal','__Host-pilot='+token)).status,401)
  await p.locator('[name=otp]').fill(otp(secret))
  await p.locator('button').click()
  await p.getByText('تم ربط التطبيق').waitFor()
  assert.equal((await go('/activate','',form)).status,401)
  assert.ok(!(await p.context().cookies()).some(x=>x.name.startsWith('__Host-')))
  for(const value of [a.email,password,secret,token,a.hashed_token])assert.ok(!logs.join(' ').includes(value))
  console.log('PASS invitation browser, expiry, replay, setup denied, console and URL privacy',width)
  return {secret,enrolled}
 }finally{await b.close();server.close()}
}

export async function tenantBrowser(go,data,own,other,check,send){
 let fault=false
 const {server,origin,replayCookie}=await loopback((path,...args)=>{
   if(fault&&path==='/receipt/'+own){
    fault=false
    return go(path,...args,{INJECT_TEST_FAILURE:true})
   }
   return go(path,...args)
 })
 const b=await chromium.launch({executablePath:process.env.CHROMIUM})
 try{
  const p=await b.newPage({ignoreHTTPSErrors:true,viewport:{width:390,height:844}})
  p.setDefaultTimeout(6500)
  await p.goto(origin)
  for(const [k,v] of Object.entries(data))await p.locator('[name='+k+']').fill(v)
  await p.locator('button').click()
  await p.waitForURL('**/portal')
  const cookie=replayCookie()
  await check(cookie.split('=')[1])
  for(const path of ['/statement/'+own,'/receipt/'+other,'/receipt-file/'+other])assert.equal((await go(path,cookie)).status,404)
  for(const [width,height] of [[390,844],[1440,900]]){
   await p.setViewportSize({width,height})
   await p.reload()
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
   await p.screenshot({path:'tenant-portal-'+width+'.png',fullPage:true})
   fault=true
   await p.locator('a[href="/receipt/'+own+'"]').click()
   await p.getByText('إعادة المحاولة').click()
   const t=await p.innerText('main')
   assert.ok(t.includes('500.000')&&t.includes('200.000')&&!/عمولة|fee|bank_ref|مالك|@example/.test(t))
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
   await p.screenshot({path:'tenant-receipt-'+width+'.png',fullPage:true})
   const [file]=await Promise.all([p.waitForEvent('download'),p.getByText('تنزيل الإيصالات التجريبية').click()])
   const contents=readFileSync(await file.path(),'utf8')
   assert.ok(contents.includes('200.000')&&!/مالك|عمولة|fee|@|bank_ref/.test(contents))
   await file.delete()
   const result=await p.request.get(origin+'/receipt-file/'+own)
   assert.equal(result.status(),200)
   assert.match(result.headers()['cache-control'],/private, no-store/)
   assert.equal(result.headers()['cdn-cache-control'],'no-store')
   assert.equal(result.headers()['vary'],'Cookie')
   await p.getByText('العودة للعقود').click()
  }
  await p.getByRole('button',{name:'خروج'}).click()
  await p.getByText('انتهت الجلسة').waitFor()
  assert.equal((await go('/receipt/'+own,cookie)).status,401)
  const replay=await p.request.get(origin+'/receipt-file/'+own,{headers:{cookie}})
  assert.equal(replay.status(),401)
  assert.ok(!(await replay.text()).includes('200.000'))
  console.log('PASS authenticated synthetic download, no-store, cross-scope, logged out replay')
  console.log('PASS tenant browser receipt + retry + isolation + replay')
 }finally{await b.close();server.close()}
}
