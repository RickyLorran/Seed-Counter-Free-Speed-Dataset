# Milho (semente de duas cores): referências inteiras e contagem numa mesa com par encostado.
# Fotos em tests/fixtures/milho/ (não publicadas): vista1..4 = referências, mesa_milho2.jpg = 8 sementes.
from playwright.sync_api import sync_playwright
F='/home/claude/seedcounter/tests/fixtures/milho/'
idle='!document.getElementById("busy").classList.contains("show")'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(400)
    pg.set_input_files('#inRefs',[F+'vista1.jpg',F+'vista2.webp',F+'vista3.jpg',F+'vista4.jpg']); pg.wait_for_function(idle,timeout=120000); pg.wait_for_timeout(500)
    boas=pg.locator('.rr:not(.bad)').count(); print('referências boas', boas, '(esperado 4)')
    pg.locator('#refReview .btn.primary, #rrOk').first.click(); pg.wait_for_timeout(500)
    pg.set_input_files('#inImgs',F+'mesa_milho2.jpg'); pg.wait_for_function(idle); pg.click('#btnDetect'); pg.wait_for_function(idle,timeout=120000); pg.wait_for_timeout(400)
    n=int(pg.inner_text('#hudCount')); print('contagem', n, '(esperado 8)', '| erros', errs)
    assert boas==4 and n==8 and not errs
    b.close()
