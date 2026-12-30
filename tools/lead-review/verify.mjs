import {prepare,checkDesk} from './desk.mjs'
import pg from 'pg'
import {readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {createHmac,randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import {publicIntake} from '../../apps/erp/edge/public-intake.mjs'
assert.equal(process.env.REVIEW_ONLY,'isolated')
assert.equal(process.env.PGHOST,'127.0.0.1')
const db=new pg.Client({host:'127.0.0.1',port:5432,database:'postgres',user:process.env.PGUSER,password:process.env.PGPASSWORD})
await db.connect()
assert.equal((await db.query("select current_setting('data_directory') as dir")).rows[0].dir,process.env.REVIEW_DATA)
const secret=randomBytes(32).toString('hex'),pass=randomBytes(24).toString('hex')
await db.query("create role anon;create role authenticated; create role service_role; create role authenticator login noinherit password '"+pass+"'; grant anon,authenticated to authenticator")
await db.query(readFileSync('../../apps/erp/database/016_public_leads.sql','utf8'))
await prepare(db)
const server=spawn('./postgrest',[],{env:{PGRST_DB_URI:'postgres://authenticator:'+pass+'@127.0.0.1:5432/postgres',PGRST_JWT_SECRET:secret,PGRST_DB_ANON_ROLE:'anon',PGRST_SERVER_HOST:'127.0.0.1',PGRST_LOG_LEVEL:'crit'},stdio:'ignore'})
const jwt=(role,identity={})=>{
 const data=[{alg:'HS256',typ:'JWT'},{...identity,role,exp:Math.floor(Date.now()/1000)+90}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')
 return data+'.'+createHmac('sha256',secret).update(data).digest('base64url')
}
const base='http://127.0.0.1:3000'
try{
 for(let i=0;i<50;i++){if((await fetch(base).catch(()=>null))?.ok)break;await new Promise(r=>setTimeout(r,100))}
 const origin='https://review.invalid'
 const submit=(key,name='تجربة')=>publicIntake(new Request(origin+'/api/leads',{method:'POST',headers:{origin,'content-type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({name,key,phone:'0700000000',notice:'public-v1',consent:true,turnstileToken:crypto.randomUUID()})}),
 {SUPABASE_URL:'https://mock.supabase.co',LEAD_JWT:jwt('lead_submit'),PUBLISHABLE_KEY:'mock',ALLOWED_ORIGINS:origin,TURNSTILE_SECRET:'mock',LEAD_LIMIT:{limit:()=>({success:true})}},
 (url,init)=>url.includes('turnstile')?Response.json({success:true,hostname:'review.invalid',action:'lead'}):fetch(base+new URL(url).pathname.slice(8),init))
 const direct={p_key:crypto.randomUUID(),p_name:'تجربة',p_phone:'+962700000000',p_need:null,p_consent:true,p_notice:'public-v1'}
 for(const patch of [{p_key:null},{p_key:direct.p_key.replaceAll('-','')},{p_key:'00000000-0000-1000-8000-000000000000'},
    {p_name:'<x>'},{p_name:'٧٧'},{p_name:'  '},{p_name:'--'},{p_need:'invalid'},{p_notice:null},{p_phone:'0700000000'},{p_consent:null}]){
   const r=await fetch(base+'/rpc/submit_public_lead',{method:'POST',headers:{Authorization:'Bearer '+jwt('lead_submit'),
    'Content-Type':'application/json'},body:JSON.stringify({...direct,...patch})})
   assert.equal(r.status,400)
   assert.equal((await r.json()).code,'22023')
 }
 console.log('Direct PostgREST malformed key, notice, consent and fields PASS')
 const key=crypto.randomUUID()
 const results=await Promise.all(Array.from({length:8},()=>submit(key)))
 assert.ok(results.every(r=>r.status===201),results.map(x=>x.status).join(','))
 const refs=await Promise.all(results.map(r=>r.json().then(o=>o.reference)))
 assert.equal(new Set(refs).size,1)
 assert.equal((await submit(key,'مختلف')).status,409)
 assert.equal((await submit(crypto.randomUUID())).status,201)
 for(const role of ['anon','authenticated','lead_submit']){
  const headers={Authorization:'Bearer '+jwt(role),'Content-Type':'application/json'}
  const path=base+'/rpc/submit_public_lead'
  const r=await fetch(path,{method:'POST',headers,body:JSON.stringify({p_key:crypto.randomUUID(),p_name:'اختبار',p_phone:'+962700000000',p_need:null,p_consent:role!=='lead_submit',p_notice:'public-v1'})})
  assert.ok(role==='lead_submit'?r.status===400:[401,403].includes(r.status),r.status)
  await db.query('set role '+role)
  for(const stmt of ['select * from ossoolli_public.requests','select * from ossoolli_public.audit',
   'update ossoolli_public.requests set need=null where false','delete from ossoolli_public.requests where false'])
     await assert.rejects(db.query(stmt),{code:'42501'})
  await db.query('reset role')
 }
 for(const table of ['requests','audit'])assert.equal((await db.query('select * from ossoolli_public.'+table)).rowCount,2)
 console.log('PostgREST concurrent 8:1, key conflict, phone reuse, roles, consent, audit PASS')
 const {createServer}=await import('node:http')
 const {chromium}=await import('playwright-core')
 const files=new Map([['/','intake-local.html'],['/public-form-snippet.js','public-form-snippet.js']])
 const seen=[]
 let hits=0
 const app=createServer(async(req,res)=>{
   if(files.has(req.url)){
     res.setHeader('Content-Type',req.url==='/'?'text/html; charset=utf-8':'text/javascript')
     return res.end(readFileSync('../../docs/integration/'+files.get(req.url)))
   }
   if(req.url!=='/api/leads'||req.method!=='POST'){res.writeHead(404);return res.end()}
   const chunks=[]
   for await(const chunk of req)chunks.push(chunk)
   const payload=Buffer.concat(chunks)
   seen.push(JSON.parse(payload))
   const reply=await publicIntake(new Request(origin+'/api/leads',{method:'POST',headers:{
    origin:req.headers.origin===local?origin:'', 'content-type':req.headers['content-type'],'CF-Connecting-IP':'192.0.2.1'},body:payload}),
    {SUPABASE_URL:'https://mock.supabase.co',LEAD_JWT:jwt('lead_submit'),PUBLISHABLE_KEY:'mock',ALLOWED_ORIGINS:origin,TURNSTILE_SECRET:'mock',LEAD_LIMIT:{limit:()=>({success:++hits<=5})}},
    (url,init)=>url.includes('turnstile')?Response.json({success:true,hostname:'review.invalid',action:'lead'}):fetch(base+new URL(url).pathname.slice(8),init))
   if(hits===1){res.writeHead(503);return res.end()}
   if(hits===3)await new Promise(r=>setTimeout(r,400))
   if(hits===4){res.writeHead(201);return res.end('{}')}
   res.writeHead(reply.status,{'content-type':'application/json'})
   res.end(await reply.text())
 })
 await new Promise(r=>app.listen(0,'127.0.0.1',r))
 const local='http://127.0.0.1:'+app.address().port
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM}).catch(e=>{app.close();throw e})
 try{
  const page=await browser.newPage({viewport:{width:375,height:850}})
  await page.route('**/*',r=>r.request().url().startsWith(local+'/')?r.continue():r.abort())
  page.setDefaultTimeout(4000)
  await page.goto(local)
  const button=page.locator('button'),consent=page.locator('[name=consent]'),name=page.locator('[name=name]')
  await name.fill('تجربة محلية')
  await page.locator('[name=phone]').fill('0700000000')
  assert.ok(await button.isDisabled())
  await consent.check()
  await button.click()
  await page.locator('a').waitFor()
  assert.ok(!(await page.locator('a').getAttribute('href')).includes('?'))
  await button.click()
  await page.getByText('حُفظ الطلب التجريبي').waitFor()
  assert.equal(seen[0].key,seen[1].key)
  assert.notEqual(seen[0].turnstileToken,seen[1].turnstileToken)
  assert.equal((await db.query('select reference from ossoolli_public.requests where request_key=$1',[seen[0].key])).rows[0].reference,(await page.locator('[role=status]').innerText()).split(' ').at(-1))
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await name.fill('طلب تجريبي')
  const sent=page.waitForRequest(local+'/api/leads')
  await button.click()
  await sent
  await name.fill('تعديل تجريبي')
  await page.getByText('التعديلات لم تُرسل').waitFor()
  assert.equal(await name.inputValue(),'تعديل تجريبي')
  await page.setViewportSize({width:1440,height:900})
  await button.click()
  await page.locator('a').waitFor()
  await consent.uncheck()
  assert.ok(await button.isDisabled()&&await page.locator('a').isHidden())
  await consent.check()
  await button.click()
  await page.getByText('حُفظ الطلب التجريبي').waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await name.fill('حد المعدل')
  const limited=page.waitForResponse(local+'/api/leads')
  await button.click()
  assert.equal((await limited).status(),429)
  await page.locator('a').waitFor()
  assert.equal((await db.query('select * from ossoolli_public.audit')).rowCount,5)
  console.log('375/1440 browser to PostgreSQL, lost reply, fresh challenge, edit, malformed 201, withdrawal, 429 PASS')
  const {checkPublic}=await import('./rc-flow.mjs')
  const reference=await checkPublic(db,browser,submitFromPage)
  await checkDesk(db,browser,jwt,base,reference)
 }finally{await browser.close();app.close()}
 async function submitFromPage(request){
   return publicIntake(request,
     {SUPABASE_URL:'https://mock.supabase.co',LEAD_JWT:jwt('lead_submit'),PUBLISHABLE_KEY:'mock',ALLOWED_ORIGINS:origin,TURNSTILE_SECRET:'mock',LEAD_LIMIT:{limit:()=>({success:true})}},
     (url,init)=>url.includes('turnstile')?Response.json({success:true,hostname:'review.invalid',action:'lead'}):fetch(base+new URL(url).pathname.slice(8),init))
 }
}finally{server.kill();await db.end()}
