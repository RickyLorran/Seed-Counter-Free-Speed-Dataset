# Contagem ao vivo com webcam simulada (Chromium --use-file-for-fake-video-capture).
# uso: webcam.py modelo.onnx video.y4m foto_ref.jpg [gpu]
import sys, time, re
from playwright.sync_api import sync_playwright
onnx, y4m, ref = sys.argv[1:4]; gpu = len(sys.argv) > 4 and sys.argv[4] == 'gpu'
ARGS = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m]
if gpu: ARGS += ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist']
URL = 'file:///home/claude/seedcounter/dist/seed-counter.html'
idle = '!document.getElementById("busy").classList.contains("show")'
with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate('localStorage.clear()'); pg.reload()
    pg.set_input_files('#inModel', onnx); pg.wait_for_function(idle, timeout=300000); pg.wait_for_timeout(300)
    info = pg.inner_text('#modelInfo'); print('modelo:', info)
    if gpu: assert 'placa de vídeo' in info, info
    # referência: a mesma imagem como foto
    pg.set_input_files('#inImgs', ref)
    pg.wait_for_function(idle, timeout=60000); pg.wait_for_timeout(300)
    pg.click('#btnModelSel'); pg.wait_for_function(idle, timeout=300000); pg.wait_for_timeout(300)
    LS = '() => { const k = Object.keys(localStorage).find(k => /projeto|anotador/i.test(k) && !/exibicao/.test(k)); const s = JSON.parse(localStorage.getItem(k) || "{}"); return (s.images||[]).map(i=>[i.name,(i.boxes||[]).length]); }'
    print('foto (mesma imagem):', pg.evaluate(LS))
    pg.click('#btnLive')
    t = time.time(); counts = []
    while time.time() - t < 240 and len(counts) < 3:
        n = pg.inner_text('#liveN')
        if n.strip().isdigit() and (not counts or pg.inner_text('#liveSpeed') != counts[-1][1]): counts.append((int(n), pg.inner_text('#liveSpeed')))
        msg = pg.inner_text('#liveMsg') if pg.is_visible('#liveMsg') else ''
        if msg and 'Abrindo' not in msg: print('MSG:', msg); break
        pg.wait_for_timeout(200)
    print('ao vivo:', counts, '| média:', pg.inner_text('#liveAvg'))
    pg.screenshot(path='/tmp/e2e/webcam_' + ('gpu' if gpu else 'cpu') + '.png')
    pg.click('#liveSnap'); pg.wait_for_timeout(500); pg.wait_for_function(idle, timeout=120000); pg.wait_for_timeout(800)
    nlive = int(pg.inner_text('#liveN'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    print('fechou:', not pg.is_visible('#live'))
    imgs = pg.evaluate(LS)
    print('fotos salvas:', imgs, '| ao vivo no quadro capturado:', nlive, '| erros JS:', errs)
    b.close()
