# Foto HEIC de iPhone precisa virar referência e também abrir como foto do lote.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.click('[data-tab=tRefs]'); pg.set_input_files('#inRefs','/tmp/e2e/IMG_5721.HEIC'); pg.wait_for_selector('#refReview.show',timeout=60000); pg.click('#rrAdd')
    for i in range(60):
        pg.wait_for_timeout(500)
        if not pg.evaluate("document.getElementById('busy').classList.contains('show')"): break
    refs=pg.evaluate('window.__anotador.refs.map(r=>Math.round(r.f.area))'); toast=pg.inner_text('#toast')
    pg.set_input_files('#inImgs','/tmp/e2e/IMG_5721.HEIC')
    for i in range(60):
        pg.wait_for_timeout(500)
        if not pg.evaluate("document.getElementById('busy').classList.contains('show')"): break
    imgs=pg.evaluate('window.__anotador.images.map(i=>[i.name,i.w,i.h])')
    print('refs',refs,'toast',toast,'imgs',imgs,'errs',errs); b.close()
    assert refs and 150000<refs[0]<260000, refs
    assert imgs and imgs[0][1]>1000, imgs
