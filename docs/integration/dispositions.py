"""Resolve source-inventory.json in its original order without republishing HQ filenames."""
from collections import Counter
from pathlib import Path
import json,hashlib,sys
base=Path(__file__).parent
sources=json.loads((base/'source-inventory.json').read_text())['sources']

updates=json.loads((base/'rc-website.json').read_text())

def classify(i,f):
    p=f['path']
    dest=[p,'apps/erp/'+p,'docs/hq/'+p][i]
    if i==1 and p.startswith('public/locales/'): dest='packages/'+p[7:]
    if Path(dest).is_file():
        data=Path(dest).read_bytes()
        blob=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
        if blob==f['sha']: return 'exact',dest
    if i==0 and p=='.github/workflows/checks.yml':
        data=Path('docs/integration/original-checks.yml.txt').read_bytes()
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==f['sha']
        return 'adapted','integration checks; original in docs/integration/original-checks.yml.txt'
    if i==0:
        if p not in updates or not Path(dest).is_file() or updates[p]!=blob: raise ValueError('Untracked website change: '+p)
        return 'adapted',p+' (release candidate; original retained in pinned website commit)'
    if i==2:
        if p=='manifest.json': return 'adapted','docs/hq/counts.json (aggregates only)'
        if p.startswith('files/'): return 'deferred','archive retained upstream; publication clearance unverified'
        return 'deferred','operational or review material; needs confidentiality review'
    if p=='.env':return 'excluded','credential configuration; blank .env.example only'
    if p.startswith('src/lib/') or p=='seed_auth.mjs': return 'excluded','remote service or account seeding'
    if p.startswith('public/'): return 'excluded','unused template media or branding; provenance not cleared'
    if p.startswith('src/engines/'): return 'integrated',dest+' (types or leasing rules only; no seed or remote writes)'
    if p=='supabase/schema.sql':return 'integrated','apps/erp/schema-reference.sql.txt (lines 1-255 only)'
    if p in ('src/pages/Portal/Approvals.tsx','src/pages/Portal/DMS.tsx'):return 'integrated','apps/erp/src/Portal.tsx (interfaces and synthetic workflow)' 
    if p=='src/pages/Portal/Ledger.tsx':return 'integrated','apps/erp/src/Ledger.tsx (interfaces and synthetic journal)'
    if p in ('src/contexts/AuthContext.tsx','src/pages/Authentication/Login.tsx'):return 'adapted','apps/erp/preview.py (local authentication only)'
    if p in ('package.json','package-lock.json','index.html','src/main.tsx','.gitignore'): return 'adapted',dest+' (isolated build)'
    if p in ('src/App.tsx','src/router/index.tsx','src/router/routes.tsx'):return 'adapted','apps/erp/src/main.tsx (selected routes)'
    if p=='src/pages/Index.tsx':return 'adapted','apps/website/Welcome.tsx (role-specific home)'
    if p in ('src/pages/Authentication/Register.tsx','src/pages/Users/Profile.tsx'):return 'adapted','apps/erp/src/Account.tsx (invitation simulation and session controls)'
    if p.startswith('src/pages/'):
        if p.split('/')[2] in ('Audit','Dashboard.tsx','Finance','Legal','Operations','Owners','Properties','Tenants'):
            return 'adapted','apps/erp/src/main.tsx + Workspace.tsx (limited simulation only)'
        return 'deferred','unimplemented workflow; requires separate access and data review'
    return 'excluded','unused template tooling, state, UI or deployment configuration'

rows=[]
for i,s in enumerate(sources):
    for n,f in enumerate(s['files'],1):
        status,note=classify(i,f)
        rows.append([s['repo'],n,status,note])
        if '--paths' in sys.argv:print(s['repo'],n,f['path'],status,note)
assert len(rows)==674
out=base/'dispositions.json'
content='[\n'+',\n'.join(json.dumps(row,ensure_ascii=False) for row in rows)+'\n]\n'
if '--write' in sys.argv: out.write_text(content)
else: assert out.read_text()==content
print(Counter(row[2] for row in rows))
