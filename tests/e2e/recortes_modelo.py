# Modelo treinado em recortes: o navegador (Seed Counter) conta igual ao Python (colab/recortes.py)?
# uso: recortes_modelo.py modelo.onnx modelo.pt   (fotos de milho reais em tests/fixtures/milho/real)
import sys, json, subprocess
from playwright.sync_api import sync_playwright
onnx, pt = sys.argv[1], sys.argv[2]
D = '/home/claude/seedcounter/tests/fixtures/milho/real/'
FOTOS = ['m09', 'm01', 'm08']
py = subprocess.run(['/tmp/venv_nb/bin/python', '-c', f'''
import sys, json, onnx as ox; sys.path.insert(0, "/home/claude/seedcounter/colab"); import recortes as R
from ultralytics import YOLO
meta = {{p.key: p.value for p in ox.load({onnx!r}).metadata_props}}
T, OV, conf = int(meta["anotador_tile"]), int(meta["anotador_overlap"]), float(meta["anotador_conf"])
m = YOLO({pt!r}); out = {{}}
for n in {FOTOS!r}: out[n] = len(R.detectar_em_recortes(m, "{D}" + n + ".jpg", T, OV, conf, int(meta["anotador_max_det"])))
print("JSON" + json.dumps(out))'''], capture_output=True, text=True)
ref = json.loads(py.stdout.split('JSON')[-1]) if 'JSON' in py.stdout else None
assert ref, py.stderr[-800:]
idle = '!document.getElementById("busy").classList.contains("show")'
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/seedcounter/dist/seed-counter.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(400)
    pg.set_input_files('#inModel', onnx); pg.wait_for_function(idle, timeout=300000); pg.wait_for_timeout(300)
    info = pg.inner_text('#modelInfo'); print('modelo:', info); assert 'recortes' in info
    pg.set_input_files('#inImgs', [D + n + '.jpg' for n in FOTOS]); pg.wait_for_function(idle, timeout=120000); pg.wait_for_timeout(400)
    res = {}
    for i, n in enumerate(FOTOS):
        pg.evaluate(f'document.querySelectorAll("#list .item")[{i}].click()'); pg.wait_for_timeout(300)
        pg.click('#btnModelSel'); pg.wait_for_function(idle, timeout=600000); pg.wait_for_timeout(300)
        res[n] = pg.evaluate(f'window.__anotador.images[{i}].boxes.length')
    # com área útil: menos recortes, e nada fora dela
    A = json.load(open(D + 'areas.json'))['m09']; poly = [[x * 4, y * 4] for x, y in A]
    pg.evaluate('(poly)=>{window.__anotador.images[0].roi=poly;}', poly)
    pg.evaluate('document.querySelectorAll("#list .item")[0].click()'); pg.wait_for_timeout(300)
    pg.click('#btnModelSel'); pg.wait_for_function(idle, timeout=600000); pg.wait_for_timeout(300)
    fora = pg.evaluate('''()=>{const im=window.__anotador.images[0],P=im.roi;const inP=(x,y)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const[xi,yi]=P[i],[xj,yj]=P[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;};
        return [im.boxes.length, im.boxes.filter(b=>!inP((b.x0+b.x1)/2,(b.y0+b.y1)/2)).length];}''')
    b.close()
for n in FOTOS:
    d = abs(res[n] - ref[n]) / max(1, ref[n]) * 100
    print(f'{n}: navegador {res[n]} | Python {ref[n]} | diferença {d:.1f}%')
print('m09 com área útil:', fora[0], 'caixas,', fora[1], 'fora da área | erros JS:', errs)
assert all(abs(res[n] - ref[n]) <= max(3, 0.03 * ref[n]) for n in FOTOS) and fora[1] == 0 and not errs
print('OK')
