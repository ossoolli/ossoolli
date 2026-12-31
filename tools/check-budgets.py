#!/usr/bin/env python3
"""Enforce the project's static transfer-size budgets."""
from __future__ import annotations

import gzip
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = ['404.html', 'about.html', 'apartment.html', 'arrears.html', 'billing.html', 'building.html', 'collection.html', 'commercial.html', 'companies.html', 'compare.html', 'contact.html', 'contracts.html', 'expenses.html', 'faq.html', 'fees.html', 'follow-up.html', 'index.html', 'insurance.html', 'investors.html', 'lawyers.html', 'legal.html', 'login.html', 'management.html', 'owner.html', 'partners.html', 'policies.html', 'reports.html', 'request.html', 'screening.html', 'security.html', 'services.html', 'settlements.html', 'support.html', 'teams.html', 'tenant.html']
MAX_PAGE_KIB = 150
MAX_IMAGE_KIB = 120
MAX_FONTS_KIB = 150


class PageAssets(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.images: list[str] = []
        self.scripts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "img":
            src = attrs_dict.get("src")
            if src:
                self.images.append(src)
        elif tag == "script":
            src = attrs_dict.get("src")
            if src:
                self.scripts.append(src)


def resolve_local(page: Path, src: str) -> Path | None:
    if src.startswith(("data:", "http:", "https:", "//")):
        return None
    clean = src.split("?", 1)[0].split("#", 1)[0]
    return (ROOT / clean.lstrip("/")).resolve() if clean.startswith("/") else (page.parent / clean).resolve()


def main() -> int:
    errors: list[str] = []
    css = (ROOT / "style.css").read_bytes()
    images: set[Path] = set()
    for name in PAGES:
        page = ROOT / name
        page_bytes = page.read_bytes()
        parser = PageAssets()
        parser.feed(page_bytes.decode("utf-8"))
        assets = [page_bytes, css]
        seen_scripts: set[Path] = set()
        for src in parser.scripts:
            script_path = resolve_local(page, src)
            if script_path is None or script_path in seen_scripts:
                continue
            seen_scripts.add(script_path)
            if not script_path.is_file():
                errors.append(f"{name}: referenced script is missing: {src}")
            else:
                assets.append(script_path.read_bytes())
        transferred = sum(len(gzip.compress(data, mtime=0)) for data in assets)
        print(f"{name}: gzip HTML+CSS+JS {transferred / 1024:.1f} KiB")
        if transferred > MAX_PAGE_KIB * 1024:
            errors.append(f"{name}: compressed HTML+CSS+JS exceeds {MAX_PAGE_KIB} KiB")
        for src in parser.images:
            image = resolve_local(page, src)
            if image is not None:
                images.add(image)
    for image in sorted(images):
        if not image.is_file():
            errors.append(f"Referenced image is missing: {image.relative_to(ROOT)}")
        elif image.stat().st_size > MAX_IMAGE_KIB * 1024:
            errors.append(f"Image exceeds {MAX_IMAGE_KIB} KiB: {image.relative_to(ROOT)} ({image.stat().st_size / 1024:.1f} KiB)")
    font_files = list((ROOT / "assets/fonts").glob("*.woff2"))
    font_size = sum(font.stat().st_size for font in font_files)
    print(f"Fonts: {font_size / 1024:.1f} KiB ({len(font_files)} WOFF2 files)")
    if font_size > MAX_FONTS_KIB * 1024:
        errors.append(f"Combined fonts exceed {MAX_FONTS_KIB} KiB")
    if errors:
        print("Budget checks failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print("OK: page, image and font budgets are within limits.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
