# Modelo treinado sob política de segurança estrita (sem Worker, sem eval) — como na página do claude.ai.
import threading, http.server, functools, sys
from playwright.sync_api import sync_playwright
policy = "script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'none'; font-src data:; img-src data: blob:"
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self): self.send_header('Content-Security-Policy', policy); super().end_headers()
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), functools.partial(H, directory='/home/claude/seedcounter/dist'))
threading.Thread(target=srv.serve_forever, daemon=True).start()
F='/home/claude/seedcounter/tests/fixtures'
def espera(pg, ms=120000):   # sem eval (a política estrita bloqueia o wait_for_function do Playwright)
    import time; t=time.time(); pg.wait_for_timeout(300)
    while 'show' in (pg.locator('#busy').get_attribute('class') or '') and (time.time()-t)*1000<ms: pg.wait_for_timeout(200)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://127.0.0.1:8766/seed-counter.html')
    pg.set_input_files('#inImgs',F+'/IMG_5724.jpg'); pg.wait_for_timeout(1200)
    pg.set_input_files('#inModel',F+'/modelo/modelo_sementes_meta.onnx')
    espera(pg)
    pg.click('#btnModelSel'); espera(pg); pg.wait_for_timeout(300)
    n=pg.inner_text('#hudCount'); print('CSP estrita: modelo', pg.inner_text('#modelInfo')[:40], '| contagem', n, '| erros', errs[:2]); b.close()
srv.shutdown(); sys.exit(0 if n in ('7','8') and not errs else 1)
