"""Synthetic browser checks. Serve project files in memory and block all outgoing requests."""
import argparse
import os
from pathlib import Path
from urllib.parse import urlsplit, unquote

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "http://localhost/"
DRAFT = "#whatsapp-fallback"


def check(browser, width, mode, trace_dir):
    context = browser.new_context(viewport={"width": width, "height": 820}, reduced_motion="reduce",
                                  service_workers="block", color_scheme="dark" if width == 360 else "light")
    if trace_dir:
        context.tracing.start(screenshots=False, snapshots=True, sources=False)
    errors = []

    def intercept(route):
        url = route.request.url
        if not url.startswith(ORIGIN) or route.request.method != "GET":
            errors.append("Unexpected network request")
            route.abort()
            return
        path = (ROOT / urlsplit(url).path.lstrip("/")).resolve()
        if ROOT not in path.parents or not path.is_file():
            errors.append("Unknown local asset")
            route.abort()
            return
        route.fulfill(path=path)

    context.route("**/*", intercept)
    page = context.new_page()
    page.set_default_timeout(6000)
    page.on("pageerror", lambda error: errors.append(error.name))
    # Bind only synthetic functions. Never fetch a vendor script, contact WhatsApp or save a lead.
    page.add_init_script("""
        window.eventsSeen = [];
        window.metrics = [];
        new PerformanceObserver(list => {
          for (const item of list.getEntries()) metrics.push(Math.round(item.duration));
        }).observe({type: 'measure'});
        document.addEventListener('click', event => {
          if (event.target.closest('a')) event.preventDefault();
        }, true);
    """)
    try:
        page.goto(ORIGIN + "index.html?topic=call#contact")
        assert page.input_value("#request-kind") == "call"
        assert page.is_visible("#call-window")
        assert not page.evaluate("OSOOLLI_CONFIG.analytics.provider || OSOOLLI_CONFIG.supabase.url")
        if mode != "default":
            page.evaluate("""mode => {
              OSOOLLI_CONFIG.analytics = {provider:'plausible', id:'example.test'};
              window.plausible = event => {
                eventsSeen.push(event);
                if (mode === 'throw') throw Error('simulated outage');
              };
              if (mode === 'save') {
                OSOOLLI_CONFIG.supabase = {url:'https://example.invalid', anonKey:'local-simulation-only-000'};
                window.saves = 0;
                window.fetch = async () => { ++saves; return {ok:true}; };
              }
            }""", mode)
        page.focus("#name")
        assert page.evaluate("eventsSeen.length") == 0
        page.fill("#name", "اختبار محلي")
        page.fill("#phone", "٠٧٩٠٠٠٠٠٠٠")
        page.select_option("#call-time", "morning")
        page.click("#form-submit")
        assert page.is_hidden(DRAFT) and page.is_visible("#privacy-consent-error")
        page.check("#privacy-consent")
        page.evaluate("""() => {
          const form = document.querySelector('#contact-form');
          form.addEventListener('submit', () => performance.mark('submit'), {capture:true, once:true});
          new MutationObserver((_, observer) => {
            if (performance.getEntriesByName('submit').length && !document.querySelector('#form-submit').disabled) {
              performance.measure('request-ui', 'submit');
              observer.disconnect();
            }
          }).observe(document.querySelector('#form-status'), {childList:true});
        }""")
        page.click("#form-submit")
        page.wait_for_function("metrics.length === 1")
        assert page.is_enabled("#form-submit")
        if mode == "save":
            assert page.is_hidden(DRAFT) and "بنجاح" in page.inner_text("#form-status")
            page.fill("#name", "طلب آخر")
            page.fill("#phone", "٠٧٩٠٠٠٠٠٠٠")
            page.check("#privacy-consent")
            page.click("#form-submit")
            assert page.evaluate("saves") == 1
            expected = ["form_start", "lead_success", "form_start"]
        else:
            assert page.is_visible(DRAFT) and "لم يُرسل" in page.inner_text("#form-status")
            page.click("#form-submit")
            page.fill("#notes", "تعديل محلي")
            assert page.is_hidden(DRAFT) and not page.get_attribute(DRAFT, "href")
            page.click("#form-submit")
            assert page.is_visible(DRAFT)
            assert "تعديل محلي" in unquote(page.get_attribute(DRAFT, "href"))
            page.click(DRAFT)
            page.locator('[data-track="whatsapp"]').first.click()
            page.locator(".paths a").first.click()
            page.locator("details").filter(has=page.locator("#property-value")).locator("summary").click()
            page.fill("#property-value", "180000")
            page.evaluate("document.getElementById('contact-form').reset()")
            assert page.is_hidden(DRAFT) and not page.get_attribute(DRAFT, "href")
            expected = ["form_start", "draft_ready", "draft_ready", "draft_whatsapp_click",
                        "whatsapp_click", "owner_path", "yield_open"] if mode != "default" else []
        assert page.evaluate("eventsSeen") == expected
        assert not errors, errors
        print(width, mode, "OK, local submit to UI (ms)", page.evaluate("metrics[0]"))
    finally:
        if trace_dir:
            context.tracing.stop(path=trace_dir / f"{width}-{mode}.zip")
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--trace-dir", type=Path, help="Optional local directory outside the project")
    args = parser.parse_args()
    if args.trace_dir:
        directory = args.trace_dir.resolve()
        if directory == ROOT or ROOT in directory.parents:
            parser.error("Keep test traces outside the repository")
        directory.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=os.getenv("CHROME_PATH") or None)
        for size in (360, 1366):
            for scenario in ("default", "record", "throw", "save"):
                check(chromium, size, scenario, args.trace_dir)
        chromium.close()
