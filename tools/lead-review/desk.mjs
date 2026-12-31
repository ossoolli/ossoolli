import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {handle} from '../../apps/erp/edge/worker.mjs'
export async function prepare(db){
  await db.query(`create schema auth;
  create table auth.users(id uuid primary key);
  create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,updated_at timestamptz,not_after timestamptz);
  create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
  create table public.preview_accounts(user_id uuid primary key,kind text,scope text);
  create schema ossoolli_preview;`)
  await db.query(read('../../apps/erp/database/014_sessions.sql','utf8').split('create policy active_account')[0]+'commit;')
  await db.query(read('../../apps/erp/database/017_intake_desk.sql','utf8'))
  await db.query('begin;'+read('./desk-rollback.sql','utf8'))
}
export async function checkDesk(db,browser,jwt,base,reference){
  const sub=crypto.randomUUID(),session_id=crypto.randomUUID()
  await db.query('insert into auth.users values($1)',[sub])
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session_id,sub])
  await db.query('insert into ossoolli_public.desk_members values($1,true)',[sub])
  await db.query("insert into ossoolli_public.desk_assignments select reference,$1,now()+interval '1 hour',null from ossoolli_public.requests where reference=$2",[sub,reference])
  const origin='https://desk.invalid'
  const env={REVIEW_DESK:'synthetic-only',SUPABASE_URL:'https://mock.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',PREVIEW_ORIGIN:origin,
    ASSETS:{fetch(req){
      const file=new URL(req.url).pathname
      if(['/tajawal.woff2','/cairo.woff2'].includes(file))return new Response(read('../../apps/erp/dist'+file),{headers:{'Content-Type':'font/woff2'}})
      if(!['/desk.js','/desk.html','/site.css'].includes(file))return new Response(null,{status:404})
      return new Response(read('../../apps/website'+file),{headers:{'Content-Type':file.endsWith('js')?'application/javascript':file.endsWith('css')?'text/css':'text/html; charset=utf-8'}})
    }}}
  const token=jwt('authenticated',{sub,session_id})
  const remote=async(url,init)=>{
    if(url.endsWith('/auth/v1/verify'))return Response.json({access_token:token})
    if(url.endsWith('/auth/v1/logout?scope=global'))return new Response(null,{status:204})
    if(url.endsWith('/auth/v1/user'))return Response.json({id:sub,email:'desk@example.invalid',email_confirmed_at:'now'})
    if(url.endsWith('/auth/v1/token?grant_type=password'))return Response.json({access_token:token,expires_in:3600})
    assert.ok(url.endsWith('/rest/v1/rpc/desk_requests'))
    return fetch(base+'/rpc/desk_requests',init)
  }
  assert.equal((await handle(new Request(origin+'/desk'),{...env,REVIEW_DESK:''},remote)).status,404)
  const page=await browser.newPage({viewport:{width:375,height:850}})
  page.setDefaultTimeout(5000)
  await page.route('**/*',async route=>{
    const r=route.request()
    if(!r.url().startsWith(origin+'/'))return route.abort()
    const h=await r.allHeaders()
    const res=await handle(new Request(r.url(),{method:r.method(),headers:h,body:r.postData()||undefined}),env,remote,"desk@example.invalid")
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    // Playwright route interception only covers the first request in a redirect chain.
    if(res.status===303){
      assert.equal(res.headers.get('location'),r.url().endsWith('/activate')?'/portal':'/desk')
      return route.fulfill({status:200,headers:{'set-cookie':res.headers.get('set-cookie')},body:'OK'})
    }
    await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
  })
  await page.goto(origin+'/portal')
  await page.locator('a[href="/activate"]').click()
  await page.fill('[name=token_hash]',crypto.randomUUID())
  await page.fill('[name=password]',crypto.randomUUID())
  await page.locator('button').click()
  await page.getByText('OK',{exact:true}).waitFor()
  assert.equal((await page.context().cookies()).length,0)
  console.log('Mobile invitation form to Worker and mock Auth PASS')
  await page.goto(origin+'/desk')
  await page.fill('[name=email]','desk@example.invalid')
  await page.fill('[name=password]',crypto.randomUUID())
  await page.locator('button').click()
  await page.waitForURL(origin+'/session')
  await page.goto(origin+'/desk')
  const button=page.locator('#queue button')
  await button.waitFor()
  if(process.env.CAPTURE){
    for(const width of [1440,375]){
      await page.setViewportSize({width,height:900})
      await page.screenshot({path:process.env.CAPTURE+'/staff-'+width+'.png',fullPage:true})
    }
  }
  await page.fill('#find','unmatched')
  assert.equal(await button.isVisible(),false)
  await page.fill('#find',reference.slice(-4))
  await button.waitFor()
  assert.ok((await button.innerText()).includes(reference.slice(-8)))
  assert.equal(await page.locator('#contact').innerText(),'')
  await button.click()
  await page.getByText('+962700000000',{exact:true}).waitFor()
  assert.equal((await db.query('select actor from ossoolli_public.desk_events where reference=$1 and actor=$2',[reference,sub])).rowCount,1)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.click('#close')
  assert.equal(await page.locator('#contact').innerText(),'')
  await page.setViewportSize({width:1440,height:900})
  await db.query('update ossoolli_public.desk_assignments set revoked_at=now() where actor=$1',[sub])
  await button.click()
  await page.getByText(/تعذّر تأكيد/).waitFor()
  assert.equal(await page.locator('#contact').innerText(),'')
  assert.equal(await button.count(),0)
  console.log('Desk Chromium, synthetic login, Worker, PostgREST, reveal, audit, revoke PASS')
  await page.close()
}
