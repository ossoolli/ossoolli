#!/usr/bin/env python3
"""Enforce the project's static transfer-size budgets."""
from __future__ import annotations

import gzip
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = ["index.html", "about.html", "legal.html", "lawyers.html", "partners.html", "login.html", "404.html", "owner.html", "investors.html", "apartment.html", "building.html", "commercial.html", "arrears.html", "policies.html"]
MAX_PAGE_KIB = 150
MAX_IMAGE_KIB = 120
MAX_FONTS_KIB = 150


class Images(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.sources: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "img":
            src = dict(attrs).get("src")
            if src:
                self.sources.append(src)


def main() -> int:
    errors: list[str] = []
    css = (ROOT / "style.css").read_bytes()
    scripts = [(ROOT / name).read_bytes() for name in ("site-config.js", "script.js")]
    estimator = (ROOT / "estimate.js").read_bytes()
    images: set[Path] = set()
    for name in PAGES:
        page = ROOT / name
        page_bytes = page.read_bytes()
        assets = [page_bytes, css, *scripts]
        if name == "index.html":
            assets.append(estimator)
        transferred = sum(len(gzip.compress(data, mtime=0)) for data in assets)
        print(f"{name}: gzip HTML+CSS+JS {transferred / 1024:.1f} KiB")
        if transferred > MAX_PAGE_KIB * 1024:
            errors.append(f"{name}: compressed HTML+CSS+JS exceeds {MAX_PAGE_KIB} KiB")
        parser = Images()
        parser.feed(page_bytes.decode("utf-8"))
        for src in parser.sources:
            if src.startswith(("data:", "http:", "https:")):
                continue
            image = (page.parent / src.lstrip("/")).resolve() if not src.startswith("/") else (ROOT / src.lstrip("/")).resolve()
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
