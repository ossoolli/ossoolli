// Full public bundle in Chromium, synthetic challenge only. No socket to a hosted service.
import assert from 'node:assert/strict'
import {resolve,sep} from 'node:path'
export async function checkPublic(db,browser,submit){
 const page=await browser.newPage({viewport:{width:375,height:850}})
 const root=resolve('../../dist/public'), origin='https://review.invalid'
 const attempts=[]
 let active=false
 page.setDefaultTimeout(5000)
 await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url())
   if(url.origin!==origin)return route.abort()
   if(url.pathname==='/api/leads'){
     const h=await req.allHeaders()
     assert.equal(h.origin,origin)
     assert.equal(req.method(),'POST')
     attempts.push(req.postDataJSON())
     const response=await submit(new Request(req.url(),{method:req.method(),headers:{...h,'cf-connecting-ip':'192.0.2.1'},body:req.postData()}))
     assert.equal(response.status,201)
     if(attempts.length===1)return route.abort()
     return route.fulfill({status:response.status,json:await response.json()})
   }
   if(active && url.pathname==='/site-config.js')return route.fulfill({contentType:'application/javascript',body:"window.OSOOLLI_CONFIG={intake:true};window.freshLeadChallenge=async()=>crypto.randomUUID()"})
   const path=resolve(root,'.'+url.pathname)
   assert.ok(path.startsWith(root+sep))
   return route.fulfill({path})
 })
 for(const enabled of [false,true]){
   active=enabled
   await page.goto(origin+'/index.html')
   assert.equal(await page.locator('html').getAttribute('dir'),'rtl')
   await page.fill('#name','تجربة موحدة')
   await page.fill('#phone','0700000000')
   await page.selectOption('#request-kind','building')
   await page.fill('#notes','تفصيل محلي')
   assert.ok(await page.isDisabled('#form-submit'))
   await page.check('#privacy-consent')
   await page.click('#form-submit')
   await page.locator('#whatsapp-fallback').waitFor()
   assert.equal(attempts.length,enabled?1:0)
   assert.ok(!(await page.innerText('#form-status')).includes('بنجاح'))
 }
 await page.click('#form-submit')
 await page.getByText(/بنجاح/).waitFor()
 assert.equal(attempts.length,2)
 assert.equal(attempts[0].key,attempts[1].key)
 assert.notEqual(attempts[0].turnstileToken,attempts[1].turnstileToken)
 assert.ok(!('notes' in attempts[0]))
 const result=await db.query('select reference,need from ossoolli_public.requests join ossoolli_public.audit using(reference) where request_key=$1',[attempts[0].key])
 assert.equal(result.rowCount,1)
 const {reference,need}=result.rows[0]
 assert.equal(need,'building')
 assert.ok((await page.innerText('#form-status')).includes(reference))
 await page.close()
 console.log('RC public bundle, disabled mode, lost response, replay and one saved reference PASS')
 return reference
}
