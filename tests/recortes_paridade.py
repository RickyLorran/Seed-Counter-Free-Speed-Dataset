# Paridade JS × Python da junção de recortes: mesmas entradas aleatórias → exatamente as mesmas caixas.
import json, random, subprocess, sys
sys.path.insert(0, '/home/claude/seedcounter/colab'); import recortes as R
random.seed(7); casos = []
for c in range(40):
    W, H = random.choice([(2560, 1440), (1920, 1080), (900, 700)]); T, ov = random.choice([(640, 128), (960, 192)])
    b = (0, 0, W, H) if c % 3 else (100, 50, W - 80, H - 40)
    dets = []
    for t in R.tile_plan(b, T, ov):
        for _ in range(random.randint(0, 25)):
            x0 = t[0] + random.uniform(-10, t[2]); y0 = t[1] + random.uniform(-10, t[3]); w = random.uniform(20, 120); h = random.uniform(15, 80)
            d = {"x0": round(x0, 2), "y0": round(y0, 2), "x1": round(min(x0 + w, t[0] + t[2]), 2), "y1": round(min(y0 + h, t[1] + t[3]), 2),
                 "score": round(random.uniform(0.1, 1), 3), "cls": random.randint(0, 1)}
            if d["x1"] <= d["x0"] or d["y1"] <= d["y0"]: continue
            d["edge"] = R.tile_edge(d, t, b); dets.append(d)
    casos.append({"W": W, "H": H, "T": T, "ov": ov, "b": b, "dets": dets, "plan": R.tile_plan(b, T, ov), "py": R.merge_tiles(dets)})
js = r'''const C=require('/home/claude/seedcounter/src/core.js'); const cs=JSON.parse(require('fs').readFileSync(0,'utf8'));
console.log(JSON.stringify(cs.map(c=>({plan:C.tilePlan({X0:c.b[0],Y0:c.b[1],X1:c.b[2],Y1:c.b[3]},c.T,c.ov).map(t=>[t.x,t.y,t.w,t.h]),
  edge:c.dets.map(d=>d.edge), m:C.mergeTiles(c.dets)}))));'''
out = json.loads(subprocess.run(['node', '-e', js], input=json.dumps(casos), capture_output=True, text=True, check=True).stdout)
ruins = 0
for c, o in zip(casos, out):
    if [list(t) for t in c["plan"]] != o["plan"]: ruins += 1; print('plano diferente', c["W"], c["H"], c["T"])
    if c["py"] != o["m"]: ruins += 1; print('junção diferente', len(c["py"]), len(o["m"]))
print(f'paridade JS×Python: {len(casos)} casos, {sum(len(c["dets"]) for c in casos)} caixas, diferenças: {ruins}')
sys.exit(1 if ruins else 0)
