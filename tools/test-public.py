"""Run from repository root with Python Playwright and system Chromium. No network."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import shutil, os

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'))
    for width in (375, 1440):
        page = browser.new_page(viewport={'width':width,'height':900})
        for mode in ('empty','offline',400,500,201):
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
            page.fill('#name','تجربة اصطناعية')
            page.fill('#phone','0790000000')
            page.check('#privacy-consent')
            page.click('#form-submit')
            page.locator('#form-submit:enabled').wait_for(timeout=3000)
            msg=page.inner_text('#form-status')
            print(width,mode,requests,msg,flush=True)
            assert requests == ([] if mode=='empty' else ['POST'])
            assert ('بنجاح' in msg)==(mode==201)
            assert page.is_visible('#whatsapp-fallback')==(mode!=201)
            page.unroute('**/*',intercept)
        page.close()
    browser.close()
