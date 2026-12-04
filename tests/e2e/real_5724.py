# Foto real do usuário (IMG_5724, 10 sementes de girassol, um par encostado).
# Detecção: 10. Referências: 8 boas + par recusado. Cópia borrada: nenhuma aprovada.
import cv2, sys
from playwright.sync_api import sync_playwright
F='/home/claude/seedcounter/tests/fixtures/IMG_5724.jpg'
cv2.imwrite('/tmp/IMG_5724_borrada.jpg', cv2.GaussianBlur(cv2.imread(F),(0,0),5))
ok=True
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inImgs',F); pg.wait_for_timeout(1000)
    pg.uncheck('#useRefs'); pg.click('#btnDetect'); pg.wait_for_function('!document.getElementById("busy").classList.contains("show")'); pg.wait_for_timeout(300)
    n=pg.inner_text('#hudCount'); print('detecção', n); ok &= n=='10'
    pg.click('[data-tab=tRefs]'); pg.set_input_files('#inRefs',F); pg.wait_for_selector('#refReview.show',timeout=60000)
    good=pg.locator('.rr:not(.bad)').count(); print('referências boas', good); ok &= good==8
    pg.click('#rrCancel')
    pg.set_input_files('#inRefs','/tmp/IMG_5724_borrada.jpg'); pg.wait_for_selector('#refReview.show',timeout=60000)
    gb=pg.locator('.rr:not(.bad)').count(); print('boas na borrada', gb); ok &= gb==0
    print('erros', errs); ok &= not errs
    b.close()
sys.exit(0 if ok else 1)
