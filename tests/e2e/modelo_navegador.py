# Carrega um modelo ONNX (+json) no anotador e compara a contagem com a referência do Python.
import sys, time
from playwright.sync_api import sync_playwright
onnx, js, foto, esperado = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
tol = int(sys.argv[5]) if len(sys.argv) > 5 else 0
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append('console: '+m.text) if m.type=='error' else None)
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inImgs',foto); pg.wait_for_timeout(1500)
    t=time.time(); pg.set_input_files('#inModel',[onnx] if js=='-' else [onnx,js])
    pg.wait_for_function('!document.getElementById("busy").classList.contains("show")',timeout=120000); pg.wait_for_timeout(300)
    print('carregou em %.1fs |'%(time.time()-t), pg.inner_text('#modelInfo'))
    t=time.time(); pg.click('#btnModelSel'); pg.wait_for_function('!document.getElementById("busy").classList.contains("show")',timeout=300000); pg.wait_for_timeout(300)
    n=int(pg.inner_text('#hudCount')); st=pg.evaluate('(()=>{const s={};window.__anotador.images[0].boxes.forEach(b=>s[b.status]=(s[b.status]||0)+1);return s})()')
    print('navegador conta', n, st, 'em %.1fs'%(time.time()-t), '| Python', esperado, '| erros', errs[:3])
    pg.screenshot(path='/tmp/e2e/modelo_nav.png'); b.close()
sys.exit(0 if abs(n-esperado)<=tol and not errs else 1)
