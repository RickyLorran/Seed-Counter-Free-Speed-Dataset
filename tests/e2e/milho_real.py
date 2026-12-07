# 14 fotos reais de milho (bandeja branca e preta): contagem, estimativa por área e tipos de caixa.
# uso: milho_real.py [refs] [saida.json]
import sys, json, time
from playwright.sync_api import sync_playwright
D='/home/claude/seedcounter/tests/fixtures/milho/'
AREAS={k:[[x*4,y*4] for x,y in v] for k,v in json.load(open(D+'real/areas.json')).items()}
refs='refs' in sys.argv; out=sys.argv[-1] if sys.argv[-1].endswith('.json') else None
idle='!document.getElementById("busy").classList.contains("show")'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(400)
    if refs:
        pg.set_input_files('#inRefs',[D+'vista1.jpg',D+'vista2.webp',D+'vista3.jpg',D+'vista4.jpg']); pg.wait_for_function(idle,timeout=120000); pg.wait_for_timeout(400)
        pg.locator('#refReview .btn.primary, #rrOk').first.click(); pg.wait_for_timeout(400)
    names=sorted(AREAS); pg.set_input_files('#inImgs',[D+'real/'+n+'.jpg' for n in names]); pg.wait_for_function(idle,timeout=120000); pg.wait_for_timeout(500)
    res={}
    for i,n in enumerate(names):
        pg.evaluate('([i,poly])=>{window.__anotador.images[i].roi=poly;}', [i,AREAS[n]])
        pg.evaluate(f'document.querySelectorAll("#list .item")[{i}].click()'); pg.wait_for_timeout(300)
        t=time.time(); pg.click('#btnDetect'); pg.wait_for_function(idle,timeout=300000); pg.wait_for_timeout(200)
        r=pg.evaluate('''(i)=>{const im=window.__anotador.images[i]; const st={}; im.boxes.forEach(b=>st[b.status]=(st[b.status]||0)+1);
            return {n:im.boxes.length, est:im.estimate||null, st, boxes:im.boxes.map(b=>[b.x0,b.y0,b.x1,b.y1,b.status].map(v=>typeof v==='number'?Math.round(v):v))};}''', i)
        r['t']=round(time.time()-t,1); res[n]=r
        print(n, r['n'], 'estimativa', r['est'], r['st'], f"{r['t']}s")
    if out: json.dump(res,open(out,'w'))
    print('erros', errs); b.close()
    # mínimos conferidos à mão (trechos contados) — evitam voltar aos defeitos: monte gigante (teto de 400)
    # e tamanho típico errado em pilha densa (m01 dava 3)
    MIN={'m01':420,'m02':480,'m03':290,'m08':195,'m09':195,'m13':320}
    bad={k:res[k]['n'] for k,v in MIN.items() if res[k]['n']<v}
    assert not bad and not errs, (bad, errs)
    print('OK: mínimos atendidos')
