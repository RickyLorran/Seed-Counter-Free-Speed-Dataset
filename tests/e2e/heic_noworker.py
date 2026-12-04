# Igual ao claude.ai: Worker a partir de blob: é bloqueado. HEIC tem que funcionar mesmo assim.
import subprocess
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script("window.Worker=function(){throw new DOMException('Failed to construct Worker','SecurityError')}")
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.click('[data-tab=tRefs]'); pg.set_input_files('#inRefs','/tmp/e2e/IMG_5721.HEIC'); pg.wait_for_selector('#refReview.show',timeout=60000); pg.click('#rrAdd')
    for i in range(90):
        pg.wait_for_timeout(500)
        if not pg.evaluate("document.getElementById('busy').classList.contains('show')"): break
    refs=pg.evaluate('window.__anotador.refs.map(r=>Math.round(r.f.area))')
    print('refs',refs,'toast',pg.inner_text('#toast'),'errs',errs); b.close()
    assert not errs, errs
    assert refs and 150000<refs[0]<260000, refs
