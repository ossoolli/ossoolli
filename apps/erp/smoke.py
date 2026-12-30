import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='dist'))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    for width,theme in [(360,'dark'),(1280,'light')]:
        page=browser.new_page(viewport={'width':width,'height':850},color_scheme=theme)
        page.set_default_timeout(3000)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.on('request',lambda req:errors.append(req.url) if not req.url.startswith(url) else None)
        page.goto(url)
        assert page.locator('html').get_attribute('dir')=='rtl'
        page.locator('main a').first.click()
        for i in range(5):
            page.locator('article button').click()
            if i<4: page.locator('article a').click()
        page.get_by_text('انتهت المحاكاة',exact=False).wait_for()
        for link in page.locator('nav a').all():
            link.click()
            page.locator('nav a[aria-current]').filter(has_text=link.inner_text()).wait_for()
            page.locator('main h1').wait_for()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.locator('li').count()==48
        page.locator('input').fill('الخصوصية')
        assert 0<page.locator('li').count()<48
        page.locator('select').select_option(label='المستأجر')
        page.goto(url+'#/dashboard')
        page.get_by_text('المسار غير متاح',exact=False).wait_for()
        assert 'TEST-O' not in page.locator('body').inner_text()
        assert not errors,errors
        print(width,theme,'PASS')
    browser.close()
server.shutdown()
