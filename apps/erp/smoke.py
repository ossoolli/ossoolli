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
    assert api.get(url).status==200
    assert api.get(url+'login').status==200
    for private in ['portal','api/me','api/policies','api/hq','api/records/A','index.html','docs/hq/counts.json']:
        assert api.get(url+private).status==401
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
        page.on('request',lambda req:errors.append(req.url) if not req.url.startswith(url) or req.method!='GET' else None)
        page.goto(url)
        assert page.locator('html').get_attribute('dir')=='rtl'
        assert page.locator('form,input,script').count()==0
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        for link in page.locator('a').all():
            href=link.get_attribute('href')
            assert href=='/login' or (href.startswith('#') and page.locator(href).count()==1)
        page.get_by_text('جرّب طلب عرض الإدارة',exact=True).first.click()
        page.locator('#offer summary').first.click()
        page.get_by_text('لم يُرسل أي طلب',exact=False).first.wait_for()
        page.locator('#offer a').first.click()
        page.get_by_text('فتح بوابتي').click()
        page.locator('.shortcuts a').first.click()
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
        page.goto(url+'portal#/portal/approvals')
        page.get_by_text('إعادة للتعديل').click()
        page.get_by_text('أُعيدت للتعديل').wait_for()
        page.goto(url+'portal#/properties')
        page.locator('article select').select_option('occupied')
        page.get_by_text('لا يمكن إنشاء عقد مزدوج',exact=False).wait_for()
        page.locator('header').wait_for()
        page=browser.new_page(http_credentials=dict(username='tenant-a',password=passwords['tenant-a']))
        page.goto(url+'portal#/dashboard')
        page.get_by_text('المسار غير متاح',exact=False).wait_for()
        assert 'TEST-O' not in page.locator('body').inner_text()
        assert not errors,errors
        print(width,theme,'PASS')
    for user,(role,key) in accounts.items():
        page=browser.new_page(http_credentials=dict(username=user,password=passwords[user]),viewport={'width':360,'height':820})
        page.set_default_timeout(5000)
        page.goto(url+'portal#/starter')
        page.get_by_text('بوابة '+role,exact=True).wait_for()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if os.getenv("CAPTURE"):
            for size in (375,1440):
                page.set_viewport_size(dict(width=size,height=900))
                page.screenshot(path=f"{os.environ['CAPTURE']}/{user}-{size}.png",full_page=True)
            page.set_viewport_size(dict(width=360,height=820))
        page.locator('.board tbody button').first.click()
        page.locator('.rowDetail button').click()
        page.locator('.filters input').fill('NO_MATCH_TEST')
        assert page.locator('.board tbody button').count()==0
        page.locator('.filters input').fill('')
        page.locator('.board thead button').click()
        page.locator('.shortcuts a').first.click()
        page.locator('main h1').wait_for()
        if user.startswith('tenant-'):
            page.goto(url+'portal#/tenants')
            page.get_by_text('إيصالات مطابقة الإيجار التجريبية',exact=True).wait_for()
            if user=='tenant-a':
                page.get_by_text('P-24',exact=True).wait_for()
                page.get_by_text('A-11',exact=True).wait_for()
                assert page.get_by_text('250000',exact=True).count()==2
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if os.environ.get('CAPTURE_RECEIPT'):
                    page.get_by_text('إيصالات مطابقة الإيجار التجريبية',exact=True).locator('..').screenshot(path=os.environ['CAPTURE_RECEIPT'])
            else:
                page.get_by_text('لا توجد دفعات مطابقة.',exact=True).wait_for()
                assert 'P-24' not in page.locator('body').inner_text()
            print(user,'receipt UI PASS')
        page.goto(url+'portal#/auth/register')
        if user=='admin':
            page.locator('article select').select_option(label='المستأجر')
            page.get_by_text('معاينة دعوة').click()
            page.get_by_text('مسودة دعوة إلى بوابة المستأجر',exact=False).wait_for()
            assert page.locator('input,form').count()==0
            page.get_by_text('إلغاء المسودة').click()
            assert page.locator('aside').count()==0
            page.goto(url+'portal#/hq')
            page.get_by_text('أرشيف المقر العام',exact=False).wait_for()
            page.goto(url+'portal#/owners')
            page.locator('article button').click()
            page.locator('body > div > label select').select_option('B')
            page.get_by_text('TEST-U-B',exact=False).first.wait_for()
            assert 'TEST-U-A' not in page.locator('body').inner_text()
            page.locator('article button').wait_for()
        else:
            page.get_by_text('المسار غير متاح',exact=False).wait_for()
        page.goto(url+'portal#/users/profile')
        page.locator('details summary').click()
        assert ('الدعوات' in page.locator('details').inner_text())==(user=='admin')
        if key: assert 'TEST-U-'+key in page.locator('main').inner_text()
        assert api.post(url+'logout').status==403
        page.get_by_text('إنهاء الجلسة').click()
        page.get_by_text('انتهت جلسة العرض',exact=False).wait_for()
        assert request(user,'api/me').status==401
        page.close()
    print('Role home, invitations, profile, logout and account switching PASS')
    browser.close()
server.shutdown()
