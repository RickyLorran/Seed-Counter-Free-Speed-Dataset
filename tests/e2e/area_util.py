# Área útil: desenha um polígono na bandeja com cliques do mouse e confere que nada fora dele é contado.
import sys, json
from playwright.sync_api import sync_playwright
F='/home/claude/seedcounter/tests/fixtures/milho/'
idle='!document.getElementById("busy").classList.contains("show")'
TRAYS={'bandeja_branca.jpg':[[640,25],[2040,25],[2070,1420],[610,1420]], 'bandeja_preta.jpg':[[600,25],[1835,25],[1840,1335],[600,1335]]}
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(400)
    import os
    if os.environ.get('REFS'):
        pg.set_input_files('#inRefs',[F+'vista1.jpg',F+'vista2.webp',F+'vista3.jpg',F+'vista4.jpg']); pg.wait_for_function(idle,timeout=120000); pg.wait_for_timeout(400)
        pg.locator('#refReview .btn.primary, #rrOk').first.click(); pg.wait_for_timeout(400)
    pg.set_input_files('#inImgs',[F+k for k in TRAYS]); pg.wait_for_function(idle); pg.wait_for_timeout(500)
    res={}
    for idx,(name,poly) in enumerate(TRAYS.items()):
        pg.evaluate(f'document.querySelectorAll("#list .item")[{idx}].click()'); pg.wait_for_timeout(600)
        import time as _t; t0=_t.time()
        pg.click('#btnDetect'); pg.wait_for_function(idle,timeout=180000); pg.wait_for_timeout(300)
        sem=int(pg.inner_text('#hudCount')); dt=_t.time()-t0
        assert dt < 120, f'sem área útil demorou {dt:.0f}s (não pode travar)'; pg.screenshot(path=f'/tmp/milho/area_sem_{idx}.png')
        # desenha o polígono clicando na tela (converte coordenadas da foto para a tela)
        pg.keyboard.press('p')
        pts=pg.evaluate('''(poly)=>{const S=window.__anotador, r=document.getElementById("cv").getBoundingClientRect();
            return poly.map(([x,y])=>[r.left+S.view.x+x*S.view.s, r.top+S.view.y+y*S.view.s]);}''', poly)
        for x,y in pts: pg.mouse.click(x,y); pg.wait_for_timeout(60)
        pg.mouse.click(*pts[0]); pg.wait_for_timeout(300)                       # fecha no primeiro ponto
        roi=pg.evaluate('window.__anotador.images[window.__anotador.cur].roi')
        pg.click('#btnDetect'); pg.wait_for_function(idle,timeout=180000); pg.wait_for_timeout(300)
        com=int(pg.inner_text('#hudCount'))
        fora=pg.evaluate('''()=>{const S=window.__anotador, im=S.images[S.cur], P=im.roi;
            const inP=(x,y)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const[xi,yi]=P[i],[xj,yj]=P[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;};
            return im.boxes.filter(b=>!inP((b.x0+b.x1)/2,(b.y0+b.y1)/2)).length;}''')
        pg.screenshot(path=f'/tmp/milho/area_com_{idx}.png')
        res[name]={'sem_area':sem,'com_area':com,'pontos':len(roi or []),'caixas_fora':fora}
        print(name, res[name])
    # salva e reabre: a área volta junto
    pg.reload(); pg.wait_for_timeout(500); pg.set_input_files('#inImgs',[F+k for k in TRAYS]); pg.wait_for_function(idle); pg.wait_for_timeout(500)
    print('área lembrada após recarregar:', pg.evaluate('window.__anotador.images.map(i=>i.roi&&i.roi.length)'), '| erros', errs)
    b.close()
