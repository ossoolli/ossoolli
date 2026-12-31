"""Loopback-only, read-only demo. No public hosting or production credentials."""
import base64, getpass, hashlib, hmac, json, os, re, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from collections import deque

root=Path(__file__).resolve().parent
hq=root.parents[1]/'docs/hq'
accounts={'admin':('الإدارة',None),'legal':('القانون',None),'finance':('المالية',None),
          'owner-a':('المالك','A'),'owner-b':('المالك','B'),
          'tenant-a':('المستأجر','A'),'tenant-b':('المستأجر','B')}
records={key:dict(id='TEST-C-'+key,unit='TEST-U-'+key,rent=rent)
         for key,rent in [('A',300),('B',450)]}

def policies():
    result=[]
    for file in sorted((hq/'pages/legal').glob('policies-0?.md')):
        raw=file.read_text()
        for entry in re.split(r'<a name="policy-\d+"></a>',raw)[1:]:
            heading,body=entry.strip().split('\n',1)
            number,title=heading.removeprefix('## سياسة ').split(' | ',1)
            assert int(number)==len(result)+1 and body.strip()
            result.append(dict(title=title,body=body.strip()))
    assert len(result)==48
    return result

def digest(password,salt):
    return hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1,maxmem=67108864)

def server(passwords,port=0):
    salt=os.urandom(16)
    hashes={name:digest(password,salt) for name,password in passwords.items()}
    drafts=policies()
    manifest=json.loads((hq/'counts.json').read_text())
    failures=deque(maxlen=10)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def respond(self,status,value=None,mime='application/json'):
            body=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False).encode()
            self.send_response(status)
            if status==401: self.send_header('WWW-Authenticate','Basic realm="Ossoolli local"')
            self.send_header('Content-Type',mime)
            self.send_header('Content-Length',str(len(body)))
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Cross-Origin-Resource-Policy','same-origin')
            self.send_header('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(body)
        def do_POST(self):
            if self.path!='/logout' or self.headers.get('Origin')!='http://127.0.0.1:'+str(self.server.server_port):
                return self.respond(403)
            self.do_GET()
        def do_GET(self):
            if self.headers.get('Host')!='127.0.0.1:'+str(self.server.server_port): return self.respond(403)
            if self.headers.get('Sec-Fetch-Site')=='cross-site': return self.respond(403)
            public={'/':('home.html','text/html; charset=utf-8'),'/login':('login.html','text/html; charset=utf-8'),
                    '/site.css':('site.css','text/css'),'/brand.png':('brand.png','image/png'),
                    '/cairo.woff2':('cairo.woff2','font/woff2'),'/tajawal.woff2':('tajawal.woff2','font/woff2')}
            if self.command=='GET' and self.path in public:
                filename,mime=public[self.path]
                return self.respond(200,(root/'dist'/filename).read_bytes(),mime)
            if len(failures)==10 and time.monotonic()-failures[0]<60: return self.respond(429)
            try:
                scheme,data=self.headers.get('Authorization','').split(' ',1)
                if scheme.lower()!='basic': raise ValueError
                user,password=base64.b64decode(data,validate=True).decode().split(':',1)
            except ValueError: return self.respond(401)
            if not hmac.compare_digest(digest(password,salt),hashes.get(user,b'')):
                failures.append(time.monotonic())
                return self.respond(401)
            if self.command=='POST':
                hashes.pop(user,None)
                return self.respond(204,b'')
            role,scope=accounts[user]
            if self.path=='/api/me':
                return self.respond(200,dict(role=role,keys=[scope] if scope else list(records)))
            if self.path.startswith('/api/records/'):
                key=self.path.removeprefix('/api/records/')
                if key not in records or scope and key!=scope: return self.respond(403)
                data=dict(records[key])
                if role in ('المالك','الإدارة','المالية'):
                    due=data['rent']*1000
                    paid=due if key=='B' else due//2
                    data['statements']=[dict(version=1,due_on='2026-03-01',due_fils=str(due),paid_fils=str(paid),
                        fee_fils=None,expected_net_fils=None,mock_confirmed_fee_fils='0',mock_confirmed_net_fils='0',state='matched_mock' if paid==due else 'review')]
                # Synthetic snapshot of rolled-back staging receipt rows.
                if user.startswith('tenant-'):
                    data['tenantReceipts']=[
                        dict(due_on='2020-02-01',receipt_id='P-24',value_date='2020-01-20',amount_fils='250000'),
                        dict(due_on='2020-01-01',receipt_id='A-11',value_date='2020-01-20',amount_fils='250000')
                    ] if key=='A' else []
                return self.respond(200,data)
            if self.path=='/api/policies':
                if user not in ('admin','legal'): return self.respond(403)
                return self.respond(200,drafts)
            if self.path=='/api/hq':
                if user!='admin': return self.respond(403)
                return self.respond(200,manifest)
            if self.path=='/portal': return self.respond(200,(root/'dist/index.html').read_bytes(),'text/html; charset=utf-8')
            match=re.fullmatch(r'/assets/[\w-]+\.(js|css|woff2|png)',self.path)
            if match:
                file=root/'dist'/self.path[1:]
                if file.is_file():
                    return self.respond(200,file.read_bytes(),{'js':'text/javascript','css':'text/css','woff2':'font/woff2','png':'image/png'}[match[1]])
            return self.respond(404)
    return ThreadingHTTPServer(('127.0.0.1',port),Handler)

if __name__=='__main__':
    name=sys.argv[1] if len(sys.argv)>1 else 'admin'
    if name not in accounts or not sys.stdin.isatty(): sys.exit('Use an interactive terminal and a demo account')
    password=getpass.getpass('Temporary demo password (16+ characters): ')
    if len(password)<16: sys.exit('Password too short')
    app=server({name:password},4173)
    del password
    print('http://127.0.0.1:4173/',name)
    app.serve_forever()
