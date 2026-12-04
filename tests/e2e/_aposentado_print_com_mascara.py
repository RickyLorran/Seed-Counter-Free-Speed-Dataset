# APOSENTADO: a imagem é um print com a máscara rosa pintada por cima (o contorno escuro vira o objeto mais escuro). Não representa foto real.
# Recorte do print do usuário (11 sementes, um par encostado). Espera 10 (recontado: 1+2+1+2+4).
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860})
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inImgs','/tmp/e2e/print_lote.jpg'); pg.wait_for_timeout(800)
    pg.uncheck('#useRefs'); pg.click('#btnDetect'); pg.wait_for_timeout(1500)
    n=pg.inner_text('#hudCount'); st=pg.evaluate("(()=>{const s={};window.__anotador.images[0].boxes.forEach(b=>s[b.status]=(s[b.status]||0)+1);return s})()")
    pg.screenshot(path='/tmp/e2e/print_result.png'); print('contagem',n,st); b.close()
    assert n=='10', n
