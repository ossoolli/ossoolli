"""Run from repository root with Python Playwright and system Chromium. No network."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import shutil, os

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'))
    for width in (375, 1440):
        page = browser.new_page(viewport={'width':width,'height':900})
        for mode in ('empty',500):
            requests = []
            def intercept(route):
                url = route.request.url
                if url.startswith('https://site.invalid/'):
                    path = Path(url.split('/',3)[3].split('?')[0]).resolve()
                    if path.name == 'site-config.js' and mode != 'empty':
                        return route.fulfill(content_type='application/javascript',body="window.OSOOLLI_CONFIG={supabase:{url:'https://mock.supabase.co',anonKey:'synthetic-test-configuration'}}")
                    if path.is_relative_to(Path.cwd()) and path.is_file():
                        return route.fulfill(path=path)
                if url == 'https://mock.supabase.co/rest/v1/leads':
                    requests.append(route.request.method)
                    if mode != 'offline':
                        return route.fulfill(status=mode,headers={'Access-Control-Allow-Origin':'*'})
                route.abort()
            page.route('**/*',intercept)
            page.goto('https://site.invalid/index.html')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert page.locator('.service-grid article').count()==6
            consent=page.locator('#privacy-consent')
            button=page.locator('#form-submit')
            link=page.locator('#whatsapp-fallback')
            assert not consent.is_checked() and button.is_disabled() and not link.is_visible()
            page.fill('#name','تجربة اصطناعية')
            page.fill('#phone','0790000000')
            page.check('#privacy-consent')
            page.click('#form-submit')
            assert button.is_enabled() and link.is_visible()
            assert 'لم يُرسل' in page.inner_text('#form-status')
            assert link.get_attribute('href').startswith('https://wa.me/')
            import os
            if mode==500 and os.getenv('CAPTURE'):
                link.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
                page.screenshot(path=f'../Consent-{width}.png',mask=[page.locator('#phone'),page.locator('#name')])
            page.fill('#notes','تعديل')
            assert not link.is_visible() and not link.get_attribute('href')
            button.click()
            assert link.is_visible()
            consent.uncheck()
            assert button.is_disabled() and not link.is_visible() and not link.get_attribute('href')
            page.locator('#contact-form').evaluate('el=>el.requestSubmit()')
            assert not link.is_visible() and requests==[] and 'بنجاح' not in page.inner_text('#form-status')
            print(width,mode,'consent, revoke, edit, no POST PASS')
            page.unroute('**/*',intercept)
        page.close()
    browser.close()
