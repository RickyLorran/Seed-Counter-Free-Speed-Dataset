import time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.click('[data-tab=tRefs]'); t=time.time(); pg.set_input_files('#inRefs','/tmp/e2e/girassol.jpg'); pg.wait_for_selector('#refReview.show',timeout=60000); pg.click('#rrAdd')
    for i in range(30):
        pg.wait_for_timeout(500)
        if not pg.evaluate("document.getElementById('busy').classList.contains('show')"): break
    print('tempo', round(time.time()-t,1), 'busy', pg.evaluate("document.getElementById('busy').classList.contains('show')"))
    print('refs', pg.evaluate('window.__anotador.refs.map(r=>[Math.round(r.f.area),r.f.aspect.toFixed(2),r.f.solidity.toFixed(2)])'))
    print(errs); pg.screenshot(path='/tmp/e2e/ref_shot.png'); b.close()
