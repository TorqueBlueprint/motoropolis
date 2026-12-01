import sys,json,http.server,threading,functools
from playwright.sync_api import sync_playwright
R=sys.argv[1];h=functools.partial(http.server.SimpleHTTPRequestHandler,directory=R);h=type('H',(http.server.SimpleHTTPRequestHandler,),{'log_message':lambda *a:None});h=functools.partial(h,directory=R)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),h);threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
  b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);pg=b.new_page()
  pg.on('console',lambda m:print('C',m.text[:200]));pg.on('pageerror',lambda e:print('PE',e))
  pg.goto(f'http://127.0.0.1:{srv.server_port}/conv.html?f='+sys.argv[3]);pg.wait_for_function('window.done',timeout=120000)
  print(json.dumps(pg.evaluate('window.info')));open(sys.argv[2],'wb').write(bytes(pg.evaluate('window.out')));b.close()
