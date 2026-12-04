import threading, http.server, functools, sys
from playwright.sync_api import sync_playwright
policy = sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy', policy); super().end_headers()
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(H, directory='/home/claude/seedcounter/dist'))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://127.0.0.1:8765/seed-counter.html')
    pg.click('[data-tab=tRefs]'); pg.set_input_files('#inRefs','/tmp/e2e/IMG_5721.HEIC'); pg.wait_for_selector('#refReview.show',timeout=60000); pg.click('#rrAdd')
    for i in range(60):
        pg.wait_for_timeout(500)
        if not pg.evaluate("document.getElementById('busy').classList.contains('show')"): break
    print(policy[:60], '->', pg.evaluate('window.__anotador.refs.map(r=>Math.round(r.f.area))'), pg.inner_text('#toast'), errs[:2])
    b.close()
srv.shutdown()
