from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html')
    pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inImgs','/tmp/e2e/lote_escuro.jpg'); pg.wait_for_timeout(700)
    pg.click('#btnDetect'); pg.wait_for_timeout(600); print('fundo escuro sem refs:', pg.inner_text('#hudCount'), errs)
    b.close()
