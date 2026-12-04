# Foto real IMG_5620: bandeja com centenas de sementes de girassol, muitas encostadas.
import json, sys, time
from playwright.sync_api import sync_playwright
F=sys.argv[1] if len(sys.argv)>1 else '/home/claude/seedcounter/tests/fixtures/IMG_5620.jpg'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inImgs',F); pg.wait_for_timeout(1500)
    pg.uncheck('#useRefs'); t=time.time(); pg.click('#btnDetect'); pg.wait_for_function('!document.getElementById("busy").classList.contains("show")',timeout=300000); pg.wait_for_timeout(300)
    st=pg.evaluate('(()=>{const s={};window.__anotador.images[0].boxes.forEach(b=>s[b.status]=(s[b.status]||0)+1);return s})()')
    print('contagem', pg.inner_text('#hudCount'), st, 'tempo %.1fs'%(time.time()-t), 'escala', pg.evaluate('window.__anotador.images[0].small && [window.__anotador.images[0].small.w, window.__anotador.images[0].small.h, Math.round(window.__anotador.images[0].small.seedLen)]'), errs)
    json.dump(pg.evaluate('window.__anotador.images[0].boxes'), open('/tmp/e2e/real/5620_boxes.json','w'))
    b.close()
n=int(json.load(open('/tmp/e2e/real/5620_boxes.json')).__len__())
print('mínimo exigido 560 (versão anterior: 508 com regiões vazias)')
sys.exit(0 if n>=560 else 1)
