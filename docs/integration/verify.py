"""Pass the two pinned no-checkout repositories as positional arguments."""
import json, subprocess, sys
from pathlib import Path
def git(base,*args):
    return subprocess.check_output(['git','-C',base,*args]).decode()
website,erp,hq=json.loads(Path('docs/integration/source-inventory.json').read_text())['sources']
for src,base in zip([website,erp,hq],['.',sys.argv[1],sys.argv[2]]):
    rev='HEAD' if base=='.' else src['commit']
    tree={line.split('\t')[1]:line.split()[2] for line in git(base,'ls-tree','-r',rev).splitlines()}
    assert base=='.' or len(tree)==len(src['files'])
    for f in src['files']:
        path=f['path']
        if base=='.' and path=='.github/workflows/checks.yml' and tree[path]!=f['sha']:
            path='docs/integration/original-checks.yml.txt'
        assert tree[path]==f['sha'],path
        if f['disposition'].startswith('imported'):
            assert git('.','hash-object','docs/hq/'+f['path']).strip()==f['sha']
        if src is erp and f['path'] in ('tsconfig.json','tsconfig.node.json','vite.config.ts','src/types/ossoolli.ts','src/types/database.types.ts','src/components/Icon/IconHome.tsx'):
            assert git('.','hash-object','apps/erp/'+f['path']).strip()==f['sha']
    print(src['repo'],len(src['files']))
import hashlib
checks=Path('docs/hq/SHA256SUMS')
assert checks.read_text()==git(sys.argv[2],'show',hq['commit']+':SHA256SUMS')
for line in checks.read_text().splitlines():
    digest,path=line.split('  ',1)
    data=subprocess.check_output(['git','-C',sys.argv[2],'show',hq['commit']+':'+path])
    assert hashlib.sha256(data).hexdigest()==digest,path
print('HQ SHA-256',len(checks.read_text().splitlines()))
