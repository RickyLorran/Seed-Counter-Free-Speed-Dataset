# PC (mouse): desenhar, selecionar, mover, redimensionar, zoom com roda, arrastar com botão direito.
from playwright.sync_api import sync_playwright
URL='file:///home/claude/seedcounter/dist/seed-counter.html'; idle='!document.getElementById("busy").classList.contains("show")'
LS='()=>JSON.parse(localStorage.getItem("seed-counter-v1")).images[0].boxes.map(b=>[b.x0,b.y0,b.x1,b.y1].map(Math.round))'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(URL); pg.evaluate('localStorage.clear()'); pg.reload()
    print('barra de celular escondida no PC:', not pg.is_visible('#mnav'), not pg.is_visible('#btnMenu'), pg.is_visible('#btnExport'))
    pg.set_input_files('#inImgs','/home/claude/seedcounter/tests/fixtures/IMG_5724.jpg'); pg.wait_for_function(idle); pg.wait_for_timeout(400)
    r=pg.evaluate('(()=>{const r=document.getElementById("cv").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()'); cx,cy=r[0]+r[2]/2,r[1]+r[3]/2
    pg.keyboard.press('b'); pg.mouse.move(cx-100,cy-60); pg.mouse.down(); pg.mouse.move(cx,cy,steps=5); pg.mouse.up(); pg.wait_for_timeout(700)
    bx=pg.evaluate(LS); print('desenhou:', bx)
    pg.keyboard.press('v'); pg.mouse.move(cx-50,cy-30); pg.mouse.down(); pg.mouse.move(cx-20,cy-10,steps=5); pg.mouse.up(); pg.wait_for_timeout(700)
    print('moveu:', pg.evaluate(LS))
    pg.mouse.move(cx,cy); pg.mouse.down(); pg.mouse.move(cx+40,cy+30,steps=5); pg.mouse.up(); pg.wait_for_timeout(700)
    print('redimensionou:', pg.evaluate(LS))
    pg.mouse.move(cx+300,cy+200); pg.mouse.down(); pg.mouse.up(); print('clique vazio desmarca:', not pg.is_visible('#selBox'))
    pg.mouse.wheel(0,-300); pg.mouse.move(cx,cy); pg.mouse.down(button='right'); pg.mouse.move(cx+80,cy+40,steps=4); pg.mouse.up(button='right'); pg.wait_for_timeout(200)
    print('caixas após zoom/arrasto (não muda):', pg.evaluate(LS), '| erros:', errs); b.close()
