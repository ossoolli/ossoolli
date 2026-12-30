"""Build a clean public tree without bundling the repository, server or review assets."""
from pathlib import Path
import shutil, re
root=Path(__file__).resolve().parents[1]
out=root/'dist'/'public'
pages='index about legal lawyers partners login 404 owner investors apartment building commercial arrears'.split()
names=[p+'.html' for p in pages]+'''script.js estimate.js style.css site-config.js favicon.png logo-footer.png logo-nav.png Osoolli-Investor.pdf Osoolli-Owner.pdf robots.txt sitemap.xml google87c8e2ed448b8ea7.html'''.split()
for path in (root/'assets').rglob('*'):
    if path.is_file() and path.suffix in {'.png','.svg','.jpg','.ico','.webp','.webmanifest','.woff2','.txt'}:
        names.append(str(path.relative_to(root)))
migrations=sorted((root/'apps/erp/database').glob('*.sql'))
assert [p.name[:4] for p in migrations]==[f'{n:03}_' for n in range(1,18)]
assert (root/'tools/lead-review/desk-rollback.sql').is_file()
assert re.search(r'intake:\s*false', (root/'site-config.js').read_text())
assert not (out.exists() or out.is_symlink()),'Select a clean build directory'
assert not out.parent.is_symlink()
for name in names:
    path=root/name
    assert path.resolve()==path and path.is_file() and not any(p.startswith('.') for p in path.parts)
    dest=out/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(path,dest)
print('Public allowlist',len(names),'files,',len(pages),'pages. Intake disabled.')
