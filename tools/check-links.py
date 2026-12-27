#!/usr/bin/env python3
"""Validate local links, anchors, basic metadata, JSON-LD and CSP hashes."""
from __future__ import annotations

import base64
import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PAGES = ["index.html", "about.html", "legal.html", "lawyers.html", "partners.html", "login.html", "404.html", "owner.html", "investors.html", "apartment.html", "building.html", "commercial.html", "arrears.html"]
SITE_HOSTS = {"ossoolli.online", "www.ossoolli.online"}


class Document(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: set[str] = set()
        self.duplicate_ids: list[str] = []
        self.links: list[str] = []
        self.h1_count = 0
        self.root_attrs: dict[str, str] = {}
        self.meta: dict[str, list[str]] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = {key: value or "" for key, value in attrs}
        if tag == "html":
            self.root_attrs = attrs_dict
        if tag == "h1":
            self.h1_count += 1
        if "id" in attrs_dict:
            value = attrs_dict["id"]
            if value in self.ids:
                self.duplicate_ids.append(value)
            self.ids.add(value)
        for key in ("href", "src", "action"):
            if attrs_dict.get(key):
                self.links.append(attrs_dict[key])
        if attrs_dict.get("srcset"):
            for candidate in attrs_dict["srcset"].split(","):
                url = candidate.strip().split()[0] if candidate.strip() else ""
                if url:
                    self.links.append(url)
        if tag == "meta":
            name = attrs_dict.get("name") or attrs_dict.get("property") or attrs_dict.get("http-equiv")
            if name:
                self.meta.setdefault(name.lower(), []).append(attrs_dict.get("content", ""))
        if tag == "link" and attrs_dict.get("rel", "").lower() == "canonical":
            self.meta.setdefault("canonical", []).append(attrs_dict.get("href", ""))


def target_file(page: Path, value: str) -> tuple[Path | None, str]:
    parsed = urlsplit(value)
    if parsed.scheme in {"mailto", "tel", "sms", "javascript", "data"}:
        return None, ""
    if parsed.netloc and parsed.hostname not in SITE_HOSTS:
        return None, ""
    raw_path = unquote(parsed.path)
    if parsed.netloc and parsed.hostname in SITE_HOSTS:
        candidate = ROOT / raw_path.lstrip("/")
    elif raw_path.startswith("/"):
        candidate = ROOT / raw_path.lstrip("/")
    elif raw_path:
        candidate = page.parent / raw_path
    else:
        candidate = page
    candidate = candidate.resolve()
    if candidate.is_dir():
        candidate = candidate / "index.html"
    return candidate, unquote(parsed.fragment)


def main() -> int:
    errors: list[str] = []
    docs: dict[Path, Document] = {}
    origin = "https://ossoolli.online/"
    expected_urls = set()
    for name in PAGES:
        page = ROOT / name
        if not page.is_file():
            errors.append(f"Missing page: {name}")
            continue
        parser = Document()
        parser.feed(page.read_text(encoding="utf-8"))
        docs[page.resolve()] = parser
        if parser.root_attrs.get("lang") != "ar" or parser.root_attrs.get("dir") != "rtl":
            errors.append(f"{name}: root must keep lang=ar and dir=rtl")
        if parser.h1_count != 1:
            errors.append(f"{name}: expected exactly one h1, found {parser.h1_count}")
        if len(parser.meta.get("description", [])) != 1:
            errors.append(f"{name}: expected one meta description")
        if len(parser.meta.get("canonical", [])) != 1:
            errors.append(f"{name}: expected one canonical link")
        elif name != "404.html":
            canonical = origin if name == "index.html" else origin + name
            expected_urls.add(canonical)
            if parser.meta["canonical"] != [canonical]:
                errors.append(f"{name}: expected canonical {canonical}")
        if parser.duplicate_ids:
            errors.append(f"{name}: duplicate id(s): {', '.join(parser.duplicate_ids)}")
        csp_values = parser.meta.get("content-security-policy", [])
        if len(csp_values) != 1:
            errors.append(f"{name}: expected one CSP meta policy")
        elif "unsafe-inline" in csp_values[0]:
            errors.append(f"{name}: CSP must not permit unsafe-inline")
        raw = page.read_text(encoding="utf-8")
        for match in re.finditer(r'<script\s+type="application/ld\+json">(.*?)</script>', raw, re.S | re.I):
            try:
                json.loads(match.group(1))
            except json.JSONDecodeError as exc:
                errors.append(f"{name}: malformed JSON-LD: {exc}")
            digest = base64.b64encode(hashlib.sha256(match.group(1).encode("utf-8")).digest()).decode("ascii")
            if len(csp_values) == 1 and f"'sha256-{digest}'" not in csp_values[0]:
                errors.append(f"{name}: JSON-LD CSP hash does not match inline data")
            if "aggregateRating" in match.group(1) or "ratingValue" in match.group(1):
                errors.append(f"{name}: prohibited rating schema found")

    for page_path, parser in docs.items():
        for value in parser.links:
            target, fragment = target_file(page_path, value)
            if target is None:
                continue
            if not target.exists():
                errors.append(f"{page_path.name}: broken local path {value!r}")
            elif fragment and target.suffix.lower() in {".html", ".htm"}:
                target_parser = docs.get(target.resolve())
                if target_parser is None:
                    target_parser = Document()
                    target_parser.feed(target.read_text(encoding="utf-8"))
                if fragment not in target_parser.ids:
                    errors.append(f"{page_path.name}: broken fragment {value!r}")

    css = ROOT / "style.css"
    for match in re.finditer(r"url\((?:\"|')?([^\"')]+)(?:\"|')?\)", css.read_text(encoding="utf-8"), re.I):
        value = match.group(1).strip()
        if value.startswith(("data:", "http:", "https:", "#")):
            continue
        candidate = (css.parent / unquote(value)).resolve()
        if not candidate.exists():
            errors.append(f"style.css: broken asset path {value!r}")

    try:
        sitemap = ET.parse(ROOT / "sitemap.xml").getroot()
        urls = [loc.text for loc in sitemap.findall("{*}url/{*}loc")]
        if len(urls) != len(set(urls)):
            errors.append("sitemap.xml: duplicate URL")
        for value in set(urls) - expected_urls:
            errors.append(f"sitemap.xml: unexpected URL {value!r}")
        for value in expected_urls - set(urls):
            errors.append(f"sitemap.xml: missing canonical URL {value!r}")
        robots = (ROOT / "robots.txt").read_text(encoding="utf-8").splitlines()
        if f"Sitemap: {origin}sitemap.xml" not in robots:
            errors.append("robots.txt: expected the published sitemap URL")
    except (ET.ParseError, OSError) as exc:
        errors.append(f"sitemap.xml or robots.txt: {exc}")

    if errors:
        print("Link/metadata checks failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"OK: {len(PAGES)} pages, local paths/fragments, metadata, JSON-LD and CSP hashes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
