"""Check the owner funnel with only the Python standard library. No network requests."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
import json
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SLUGS = ("apartment", "building", "commercial", "arrears")
ORIGIN = "https://ossoolli.online/"


class Page(HTMLParser):
    def __init__(self, filename):
        super().__init__()
        self.source = (ROOT / filename).read_text(encoding="utf-8")
        self.links = []
        self.canonical = []
        self.options = set()
        self.feed(self.source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical.append(attrs["href"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])
            if attrs.get("target") == "_blank":
                require({"noopener", "noreferrer"} <= set(attrs.get("rel", "").split()), attrs["href"])
        if tag == "option":
            self.options.add(attrs["value"])


def require(condition, detail):
    if not condition:
        raise SystemExit(f"Owner journey check failed: {detail}")


def main():
    home = Page("index.html")
    guide = Page("owner.html")
    sitemap = [item.text for item in ET.parse(ROOT / "sitemap.xml").findall(".//{*}loc")]
    require(len(set(sitemap)) == len(sitemap), "duplicate sitemap URL")
    for slug in SLUGS:
        name = slug + ".html"
        page = Page(name)
        require(name in home.links and name in guide.links, name + " discovery")
        require(page.canonical == [ORIGIN + name] and ORIGIN + name in sitemap, name + " indexing")
        graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', page.source).group(1))
        require(any(node.get("@type") == "WebPage" and node.get("url") == page.canonical[0]
                    for node in graph["@graph"]), name + " structured URL")
        calls = [urlsplit(link) for link in page.links if link.endswith("#contact")]
        require(slug in home.options and any(link.path == "index.html" and
                parse_qs(link.query).get("topic") == [slug] for link in calls), name + " topic")
    require("index.html#payment-example" in guide.links, "statement link")
    require('id="statement-title"' in home.source, "owner statement")
    require('id="rent-protection"' in home.source and "لا تدفع الإيجار" in home.source,
            "legacy rent link and payment limits")
    coverage = home.source.split('id="what-we-cover"', 1)[-1].split("</section>", 1)[0]
    require("سقف مالي" in coverage and "اتفاق مستقل" in coverage, "scope near fee claim")
    for page in (home, Page("about.html"), Page("arrears.html")):
        require(not any(term in page.source.replace("تأمين تعثّر الإيجار غير متاح للاشتراك حالياً، وهو قيد الدراسة إلى حين اعتماد الشروط والوثيقة. لا تُقدَّم أي وعود بالتعويض في هذه المرحلة.", "") for term in ("تأمين تعثّر", "التأمين على التعثّر",
                                                         "خيار التأمين", "صرف التعويض")),
                "unapproved rent insurance")
    require("هذه المسودة" not in Page("legal.html").source, "public draft text")
    require('id="property-value"' not in home.source.split('<form', 1)[1].split('</form>', 1)[0],
            "asset value must stay outside the lead form")
    require("/index.html#contact" in Page("404.html").links, "404 recovery")
    print("OK: owner routes, topics, canonical URLs, contact controls and 404 recovery.")


if __name__ == "__main__":
    main()
