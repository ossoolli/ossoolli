import os,secrets,base64
from preview import server as make_server,accounts,policies
from threading import Thread
from playwright.sync_api import sync_playwright
passwords={u:secrets.token_urlsafe(24) for u in accounts}
server=make_server(passwords)
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as pw:
    api=pw.request.new_context()
    assert api.get(url).status==401
    def request(user,path):
        auth=base64.b64encode((user+':'+passwords[user]).encode()).decode()
        return api.get(url+path,headers={'Authorization':'Basic '+auth})
    for user,(role,key) in accounts.items():
        assert request(user,'api/me').json()['role']==role
        for k in 'AB':
            assert request(user,'api/records/'+k).status==(200 if not key or k==key else 403)
        assert request(user,'api/policies').status==(200 if user in ('admin','legal') else 403)
        assert request(user,'api/hq').status==(200 if user=='admin' else 403)
    assert request('admin','api/policies').json()==policies()
    assert request('admin','docs/hq/manifest.json').status==404
    print('API isolation PASS')
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    for width,theme in [(360,'dark'),(1280,'light')]:
        page=browser.new_page(http_credentials=dict(username="admin",password=passwords["admin"]),viewport={'width':width,'height':850},color_scheme=theme)
        page.set_default_timeout(3000)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.on('request',lambda req:errors.append(req.url) if not req.url.startswith(url) else None)
        page.goto(url)
        assert page.locator('html').get_attribute('dir')=='rtl'
        page.locator('main a').first.click()
        for i in range(5):
            if i==1:
                page.locator('article select').select_option('maintenance')
                assert page.locator('article button').is_disabled()
                page.locator('article select').select_option('vacant')
            page.locator('article button').click()
            if i<4: page.locator('article a').click()
        page.get_by_text('انتهت المحاكاة',exact=False).wait_for()
        for link in page.locator('nav a').all():
            link.click()
            page.locator('nav a[aria-current]').filter(has_text=link.inner_text()).wait_for()
            page.locator('main h1').wait_for()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.locator('li').nth(47).wait_for()
        assert page.locator('li').count()==48
        page.locator('li summary').first.click()
        assert page.locator('.draft').all_text_contents()==[d['body'] for d in policies()]
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.locator('input').fill('الخصوصية')
        assert 0<page.locator('li').count()<48
        page.goto(url+'#/portal/approvals')
        page.get_by_text('إعادة للتعديل').click()
        page.get_by_text('أُعيدت للتعديل').wait_for()
        page.goto(url+'#/properties')
        page.locator('article select').select_option('occupied')
        page.get_by_text('لا يمكن إنشاء عقد مزدوج',exact=False).wait_for()
        page.locator('header').wait_for()
        page=browser.new_page(http_credentials=dict(username='tenant-a',password=passwords['tenant-a']))
        page.goto(url+'#/dashboard')
        page.get_by_text('المسار غير متاح',exact=False).wait_for()
        assert 'TEST-O' not in page.locator('body').inner_text()
        assert not errors,errors
        print(width,theme,'PASS')
    browser.close()
server.shutdown()
