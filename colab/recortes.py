# Detecção em recortes na resolução original — MESMA regra do Seed Counter (src/core.js: tileStarts,
# tilePlan, tileEdge, boxOverlap, mergeTiles). Mantenha os dois iguais: tests/recortes_paridade.py confere.

def tile_starts(a0, a1, T, ov):
    L = a1 - a0
    if L <= T:
        return [a0]
    step = max(1, T - ov)
    out, p = [], a0
    while p + T < a1:
        out.append(p); p += step
    last = a1 - T
    if not out or out[-1] < last:
        out.append(last)
    return out


def tile_plan(bounds, T, ov):
    X0, Y0, X1, Y1 = bounds
    return [(x, y, min(T, X1 - x), min(T, Y1 - y))
            for y in tile_starts(Y0, Y1, T, ov) for x in tile_starts(X0, X1, T, ov)]


def tile_edge(d, t, bounds, m=2):
    X0, Y0, X1, Y1 = bounds
    x, y, w, h = t
    return ((x > X0 and d["x0"] <= x + m) or (y > Y0 and d["y0"] <= y + m) or
            (x + w < X1 and d["x1"] >= x + w - m) or (y + h < Y1 and d["y1"] >= y + h - m))


def box_overlap(a, b):
    ix = min(a["x1"], b["x1"]) - max(a["x0"], b["x0"])
    iy = min(a["y1"], b["y1"]) - max(a["y0"], b["y0"])
    if ix <= 0 or iy <= 0:
        return 0.0, 0.0
    I = ix * iy
    A = (a["x1"] - a["x0"]) * (a["y1"] - a["y0"])
    B = (b["x1"] - b["x0"]) * (b["y1"] - b["y0"])
    return I / (A + B - I), I / min(A, B)


def merge_tiles(dets, iou=0.5, ios=0.8, cover=0.3):
    L = [dict(d, i=i) for i, d in enumerate(dets)]
    key = lambda d: (-d["score"], d["i"])
    inner = sorted([d for d in L if not d["edge"]], key=key)
    edge = sorted([d for d in L if d["edge"]], key=key)
    kept = []

    def clash(d, t1, t2):
        for k in kept:
            if k["cls"] != d["cls"]:
                continue
            o_iou, o_ios = box_overlap(k, d)
            if o_iou > t1 or o_ios > t2:
                return True
        return False

    for d in inner:
        if not clash(d, iou, ios):
            kept.append(d)
    for d in edge:
        if not clash(d, iou, min(ios, cover)):
            kept.append(d)
    kept.sort(key=key)
    return [{k: v for k, v in d.items() if k not in ("i", "edge")} for d in kept]


def detectar_em_recortes(modelo, imagem, T, ov, conf, max_det=1000, bounds=None):
    """imagem: caminho ou array BGR (cv2). Devolve lista de caixas {x0,y0,x1,y1,score,cls} na foto inteira."""
    import cv2
    im = cv2.imread(imagem) if isinstance(imagem, str) else imagem
    H, W = im.shape[:2]
    bounds = bounds or (0, 0, W, H)
    dets = []
    for (x, y, w, h) in tile_plan(bounds, T, ov):
        r = modelo.predict(im[y:y + h, x:x + w], imgsz=T, conf=conf, max_det=max_det, verbose=False)[0]
        xyxy = r.boxes.xyxy.cpu().numpy(); sc = r.boxes.conf.cpu().numpy(); cl = r.boxes.cls.cpu().numpy()
        for (a, b, c, e), s, k in zip(xyxy, sc, cl):
            d = {"x0": float(a) + x, "y0": float(b) + y, "x1": float(c) + x, "y1": float(e) + y, "score": float(s), "cls": int(k)}
            d["edge"] = tile_edge(d, (x, y, w, h), bounds)
            dets.append(d)
    return merge_tiles(dets)
