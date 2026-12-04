# Layout de celular (Android) com toque: carregar foto, detectar, tocar/arrastar/pinçar, painéis.
import sys
from playwright.sync_api import sync_playwright
F = '/home/claude/seedcounter/tests/fixtures/'; O = '/tmp/e2e/mob_'
URL = 'file:///home/claude/seedcounter/dist/seed-counter.html'
idle = '!document.getElementById("busy").classList.contains("show")'
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(**p.devices['Pixel 7'])
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(400)
    pg.screenshot(path=O + '1_inicio.png')
    pg.set_input_files('#inImgs', F + 'IMG_5724.jpg'); pg.wait_for_function(idle); pg.wait_for_timeout(400)
    pg.click('#mnav [data-sheet=right]'); pg.wait_for_timeout(400); pg.screenshot(path=O + '2_painel.png')
    pg.click('#btnDetect'); pg.wait_for_function(idle, timeout=120000); pg.wait_for_timeout(500)
    print('painel fechado após detectar?', not pg.evaluate('document.getElementById("right").classList.contains("open")'))
    n0 = pg.inner_text('#hudCount'); print('detectou:', n0)
    pg.screenshot(path=O + '3_detectado.png')
    cdp = ctx.new_cdp_session(pg)
    def touch(kind, pts): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
    r = pg.evaluate('(()=>{const r=document.getElementById("cv").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()')
    cx, cy = r[0] + r[2] / 2, r[1] + r[3] / 2
    v0 = pg.evaluate('JSON.stringify(window.__dbgView||0)')
    # pinça: afasta os dedos
    touch('touchStart', [(cx - 40, cy), (cx + 40, cy)])
    for k in range(1, 9): touch('touchMove', [(cx - 40 - k * 15, cy), (cx + 40 + k * 15, cy)]); pg.wait_for_timeout(16)
    touch('touchEnd', []); pg.wait_for_timeout(200)
    pg.screenshot(path=O + '4_zoom.png')
    # um dedo em área vazia: arrasta a foto
    touch('touchStart', [(r[0] + 20, r[1] + 20)])
    for k in range(1, 8): touch('touchMove', [(r[0] + 20 + k * 12, r[1] + 20 + k * 8)]); pg.wait_for_timeout(16)
    touch('touchEnd', []); pg.wait_for_timeout(200)
    pg.screenshot(path=O + '5_arrastou.png')
    # ferramenta caixa: desenhar com o dedo
    pg.click('#mnav [data-tool=box]')
    touch('touchStart', [(cx - 30, cy + 150)])
    for k in range(1, 8): touch('touchMove', [(cx - 30 + k * 10, cy + 150 + k * 6)]); pg.wait_for_timeout(16)
    touch('touchEnd', []); pg.wait_for_timeout(300)
    n1 = pg.inner_text('#hudCount'); print('depois de desenhar:', n1, '| barra da caixa visível:', pg.is_visible('#mSel'))
    pg.screenshot(path=O + '6_caixa.png')
    pg.click('#mSelDel'); pg.wait_for_timeout(200); print('depois de apagar:', pg.inner_text('#hudCount'))
    pg.click('#btnMenu'); pg.wait_for_timeout(200); pg.screenshot(path=O + '7_menu.png')
    print('menu aberto:', pg.is_visible('#btnExport'))
    pg.click('#mnav [data-sheet=left]'); pg.wait_for_timeout(400); pg.screenshot(path=O + '8_fotos.png')
    print('erros JS:', errs); b.close()
