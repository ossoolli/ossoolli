"""Loopback-free browser tests. All routing is synthetic and local."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os, shutil, json
ref='00000000-0000-4000-8000-000000000001'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'))
    for width in (320,375,1440):
        page=browser.new_page(viewport={'width':width,'height':900})
        page.set_default_timeout(4000)
        calls,errors=[],[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        mode='empty'
        def intercept(route):
            url=route.request.url
            if url.startswith('https://site.invalid/'):
                path=Path(url.split('/',3)[3].split('?')[0]).resolve()
                if path.name=='site-config.js' and mode!='empty':
                    return route.fulfill(content_type='application/javascript',body="window.OSOOLLI_CONFIG={intake:true};window.freshLeadChallenge=async()=>crypto.randomUUID()")
                if url.endswith('/api/leads'):
                    calls.append(route.request.post_data_json)
                    if mode=='offline': return route.abort()
                    if mode=='edit': page.fill('#name','اسم معدل')
                    if mode=='withdraw': page.uncheck('#privacy-consent')
                    code=mode if isinstance(mode,int) else 201
                    return route.fulfill(status=code,json={'reference':'invalid' if mode=='invalid' else ref})
                if path.is_relative_to(Path.cwd()) and path.is_file(): return route.fulfill(path=path)
            route.abort()
        page.route('**/*',intercept)
        for p in sorted(Path('.').glob('*.html')):
            if p.name.startswith('google'):continue
            page.goto('https://site.invalid/'+p.name)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),p
            assert page.locator('meta[name=referrer]').count(),p
            if p.name=='login.html':
                assert "chatgpt" not in page.content()
            if p.name=='legal.html':
                assert 'ولا يحفظه حاليًا' in page.inner_text('#privacy')
            assert not page.locator('#primary-nav a[href*="#"]').count()
            assert page.locator('#contact-form').count()==int(p.name=='request.html')
        page.goto('https://site.invalid/index.html')
        page.locator('main a[href="settlements.html"]').click()
        page.locator('main a[href="management.html#protection"]').click()
        diagram=page.locator('#protection img')
        diagram.scroll_into_view_if_needed()
        diagram.evaluate('im=>im.decode()')
        assert diagram.evaluate('im=>im.naturalWidth===1200 && im.naturalHeight===1500 && im.clientWidth<=innerWidth')
        assert ('Simple' in diagram.evaluate('im=>im.currentSrc'))==(width<=600)
        assert 'مسودة للمراجعة القانونية والمحاسبية' in page.inner_text('#protection')
        page.goto('https://site.invalid/index.html')
        if width<950: page.click('#menu-toggle')
        menu=page.locator('#primary-nav summary').first
        menu.focus()
        page.keyboard.press('Enter')
        page.locator('#primary-nav a[href="screening.html"]').click()
        assert page.url.endswith('/screening.html')
        page.goto('https://site.invalid/index.html?topic=building#contact')
        page.wait_for_url('**/request.html?topic=building')
        assert page.input_value('#request-kind')=='building'
        for mode in ('empty','offline',400,500,200,202,'invalid','edit','withdraw',201):
            calls.clear()
            page.goto('https://site.invalid/request.html')
            page.fill('#name','تجربة اصطناعية')
            page.fill('#phone','0700000000')
            assert page.is_disabled('#form-submit')
            page.check('#privacy-consent')
            page.click('#form-submit')
            expect(page.locator("#form-status")).not_to_contain_text("جارٍ")
            msg=page.inner_text('#form-status')
            assert ('بنجاح' in msg)==(mode==201),(mode,msg)
            assert len(calls)==(0 if mode=='empty' else 1)
            if mode=='edit': assert page.input_value('#name')=='اسم معدل' and ref in msg
            if mode in ('withdraw',201):assert page.is_disabled('#form-submit')
            if mode==201: assert ref in msg
            if mode not in (201,'edit','withdraw'):
                assert page.is_visible('#whatsapp-fallback')
                page.uncheck('#privacy-consent')
                assert not page.get_attribute('#whatsapp-fallback','href')
                page.check('#privacy-consent')
                if mode==500:
                    mode=201
                    page.click('#form-submit')
                    page.get_by_text(ref,exact=False).wait_for()
                    assert calls[0]['key']==calls[1]['key'] and calls[0]['turnstileToken']!=calls[1]['turnstileToken']
                    assert not {'notes','location','utm_source'} & calls[0].keys()
            else: assert not page.is_visible('#whatsapp-fallback')
        assert not errors,errors
        print(width,'PASS')
    browser.close()
