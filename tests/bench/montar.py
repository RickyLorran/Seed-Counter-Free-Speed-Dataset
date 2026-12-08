# Montes sintéticos com grãos REAIS das fotos esparsas → imagem + gabarito exato (caixas).
import numpy as np, json, random, sys
from PIL import Image
from scipy import ndimage as ndi
R = '/home/claude/seedcounter/tests/fixtures/milho/real/'
A = json.load(open(R + 'areas.json'))
def load(n):
    im = np.asarray(Image.open(R + n + '.jpg').convert('RGB').resize((1600, 900))).astype(np.float32)
    return im
def grains(n, tray_dark):
    im = load(n); r, g, b = im[..., 0], im[..., 1], im[..., 2]
    A_ = r - g; B_ = (r + g) / 2 - b; chroma = np.hypot(A_, B_)
    m = chroma > 45 if tray_dark else (chroma > 40)
    from PIL import ImageDraw
    roi = Image.new('L', (1600, 900), 0); ImageDraw.Draw(roi).polygon([(x * 2.5, y * 2.5) for x, y in A[n]], fill=1)
    roi = ndi.binary_erosion(np.asarray(roi).astype(bool), iterations=25)      # longe das paredes
    hue_ok = (A_ > -5) & (B_ > 10)                                               # amarelo/laranja (tira o azul)
    m &= roi & hue_ok
    m = ndi.binary_opening(m, iterations=1); m = ndi.binary_fill_holes(m)
    # germe claro: cresce um pouco para pegar a ponta branca (perto da parte colorida e mais clara que o fundo)
    Y = 0.299 * r + 0.587 * g + 0.114 * b
    light = (Y > 105) if tray_dark else (chroma > 14)
    grow = ndi.binary_dilation(m, iterations=10) & light & roi
    m = ndi.binary_fill_holes(m | grow)
    lab, k = ndi.label(m); out = []
    sl = ndi.find_objects(lab)
    for i, s in enumerate(sl, 1):
        mm = lab[s] == i; a = mm.sum()
        if a < 1000 or a > 2400: continue
        hull_fill = mm.sum() / ((s[0].stop - s[0].start) * (s[1].stop - s[1].start))
        if hull_fill < 0.55: continue
        pad = 3; y0, y1, x0, x1 = s[0].start - pad, s[0].stop + pad, s[1].start - pad, s[1].stop + pad
        if y0 < 0 or x0 < 0 or y1 > 900 or x1 > 1600: continue
        crop = im[y0:y1, x0:x1]; mk = (lab[y0:y1, x0:x1] == i)
        out.append((crop, mk))
    return out
def scene(lib, bg_color, W, H, n_target, max_ov, seed):
    rnd = random.Random(seed); npr = np.random.default_rng(seed)
    canvas = np.ones((H, W, 3), np.float32) * np.array(bg_color, np.float32)
    canvas += npr.normal(0, 3, canvas.shape)
    owner = np.zeros((H, W), np.int32); boxes = []; tries = 0
    while len(boxes) < n_target and tries < n_target * 60:
        tries += 1
        crop, mk = lib[rnd.randrange(len(lib))]
        ang = rnd.uniform(0, 360)
        ci = Image.fromarray(crop.clip(0, 255).astype(np.uint8)).rotate(ang, expand=True, resample=Image.BILINEAR)
        mi = Image.fromarray((mk * 255).astype(np.uint8)).rotate(ang, expand=True, resample=Image.BILINEAR)
        c = np.asarray(ci).astype(np.float32); a = np.asarray(mi).astype(np.float32) / 255
        h, w = a.shape
        if boxes and rnd.random() < 0.97:
            bx = boxes[rnd.randrange(len(boxes))]; ang2 = rnd.uniform(0, 6.283); d = rnd.uniform(0.55, 0.95) * max(w, h)
            x = int((bx[0] + bx[2]) / 2 + d * np.cos(ang2) - w / 2); y = int((bx[1] + bx[3]) / 2 + d * np.sin(ang2) - h / 2)
            if x < 0 or y < 0 or x + w > W or y + h > H: continue
        else:
            x = rnd.randrange(0, W - w); y = rnd.randrange(0, H - h)
        sol = a > 0.5; area = sol.sum()
        ov = (owner[y:y + h, x:x + w][sol] > 0).sum() / area
        if ov > max_ov: continue
        # tem que encostar em alguém (monte), exceto o primeiro
        if boxes:
            near = ndi.binary_dilation(sol, iterations=4) & (owner[y:y + h, x:x + w] > 0)
            if not near.any() and rnd.random() < 0.85: continue
        canvas[y:y + h, x:x + w] = canvas[y:y + h, x:x + w] * (1 - a[..., None]) + c * a[..., None]
        owner[y:y + h, x:x + w][sol] = len(boxes) + 1
        ys, xs = np.where(sol); boxes.append([x + xs.min(), y + ys.min(), x + xs.max() + 1, y + ys.max() + 1])
    # caixa final = parte VISÍVEL (quem ficou por baixo perde o que foi coberto), como uma pessoa anotaria
    vis = []
    for k in range(1, len(boxes) + 1):
        ys, xs = np.where(owner == k)
        if len(xs) < 200: continue
        vis.append([int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1])
    return canvas.clip(0, 255).astype(np.uint8), vis
libs = {'preta': grains('m08', True) + grains('m09', True), 'branca': grains('m03', False) + grains('m06', False)}
print({k: len(v) for k, v in libs.items()})
cfg = [('preta', (38, 38, 40), 0.06, 'denso'), ('preta', (38, 38, 40), 0.12, 'apertado'),
       ('branca', (238, 238, 236), 0.06, 'denso'), ('branca', (238, 238, 236), 0.12, 'apertado')]
meta = []
for i, (k, bg, ov, nome) in enumerate(cfg):
    for s in range(2):
        img, gt = scene(libs[k], bg, 900, 650, 230, ov, 100 * i + s)
        f = f'/tmp/bench/c_{k}_{nome}_{s}'
        Image.fromarray(img).save(f + '.png'); Image.fromarray(img).convert('RGBA').save(f + '.rgba.png')
        open(f + '.rgba', 'wb').write(np.asarray(Image.fromarray(img).convert('RGBA')).tobytes())
        json.dump(gt, open(f + '.json', 'w')); meta.append([f, 900, 650, k]); print(f, len(gt), 'grãos')
json.dump(meta, open('/tmp/bench/cenas.json', 'w'))
