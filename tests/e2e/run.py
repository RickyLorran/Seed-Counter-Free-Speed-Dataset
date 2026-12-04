import zipfile, io, sys
from playwright.sync_api import sync_playwright
url='file:///home/claude/seedcounter/dist/seed-counter.html'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':860}, accept_downloads=True)
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(url)
    pg.set_input_files('#inImgs','/tmp/e2e/lote.jpg'); pg.wait_for_timeout(800)
    # sem referências
    pg.uncheck('#useRefs'); pg.click('#btnDetect'); pg.wait_for_timeout(800)
    print('sem refs:', pg.inner_text('#hudCount'))
    # com referência
    pg.click('[data-tab=tRefs]'); pg.set_input_files('#inRefs','/tmp/e2e/ref.jpg'); pg.wait_for_selector('#refReview.show',timeout=60000); pg.click('#rrAdd'); pg.wait_for_timeout(800)
    print('refs:', pg.evaluate('window.__anotador.refs.map(r=>[r.cls,Math.round(r.f.area),r.f.aspect.toFixed(2)])'))
    pg.click('[data-tab=tTools]'); pg.check('#useRefs'); pg.click('#btnDetect'); pg.wait_for_timeout(800)
    print('com refs:', pg.inner_text('#hudCount'), pg.evaluate("(()=>{const s={};window.__anotador.images[0].boxes.forEach(b=>s[b.status]=(s[b.status]||0)+1);return s})()"))
    pg.screenshot(path='/tmp/e2e/shot.png')
    # varinha
    pg.click('[data-tool=wand]'); 
    n0=int(pg.inner_text('#hudCount'))
    pg.click('#btnClear'); pg.click('[data-tool=wand]')
    v=pg.evaluate('window.__anotador.view'); x=v['x']+120*v['s']+pg.locator('#cv').bounding_box()['x']; y=v['y']+120*v['s']+pg.locator('#cv').bounding_box()['y']
    pg.mouse.click(x,y); pg.wait_for_timeout(300)
    print('varinha caixa:', pg.evaluate('window.__anotador.images[0].boxes.map(b=>[b.x0,b.y0,b.x1,b.y1].map(Math.round))'))
    pg.keyboard.press('Control+z'); print('após desfazer:', pg.inner_text('#hudCount'))
    pg.click('#btnDetect'); pg.wait_for_timeout(600)
    with pg.expect_download() as d: pg.click('#btnExport')
    data=open(d.value.path(),'rb').read(); z=zipfile.ZipFile(io.BytesIO(data))
    print(z.namelist()); lab=z.read('labels/lote.txt').decode().strip().splitlines(); print('linhas label:', len(lab), lab[0])
    print(z.read('metadata.csv').decode('utf-8-sig'))
    # recarregar: progresso salvo
    pg.reload(); pg.set_input_files('#inImgs','/tmp/e2e/lote.jpg'); pg.wait_for_timeout(800)
    print('após recarregar:', pg.inner_text('#hudCount'), 'refs', pg.evaluate('window.__anotador.refs.length'))
    print('erros JS:', errs)
    b.close()
