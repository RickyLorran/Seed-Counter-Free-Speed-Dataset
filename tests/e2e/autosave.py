# Reproduz achado #1: autosave não pode apagar anotações de fotos que não estão carregadas.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860})
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inImgs','/tmp/e2e/lote.jpg'); pg.wait_for_timeout(600)
    pg.uncheck("#useRefs"); pg.click("#btnDetect"); pg.wait_for_function("!document.getElementById(\"busy\").classList.contains(\"show\")"); pg.wait_for_timeout(900)
    pg.reload()  # dia 2: abre outra foto e cria uma classe
    pg.set_input_files('#inImgs','/tmp/e2e/lote_escuro.jpg'); pg.wait_for_timeout(600)
    pg.click('[data-tab=tClasses]'); pg.fill('#newCls','milho'); pg.click('#btnAddCls'); pg.wait_for_timeout(900)
    pg.reload()
    pg.set_input_files('#inImgs','/tmp/e2e/lote.jpg'); pg.wait_for_timeout(600)
    n=pg.inner_text('#hudCount'); print('RESULT', n); b.close()
    assert n=='31', 'anotações perdidas: '+n
