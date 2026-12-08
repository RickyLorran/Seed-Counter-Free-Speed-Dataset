// mede contagem e qualidade das caixas contra o gabarito: node avaliar.js [rótulo]
const C = require('/home/claude/seedcounter/src/core.js'), fs = require('fs');
if (process.env.FP) Object.assign(C.fitParams, JSON.parse(process.env.FP)); if (process.env.GP) Object.assign(C.groupParams, JSON.parse(process.env.GP));
const cenas = JSON.parse(fs.readFileSync('/tmp/bench/cenas.json')), tag = process.argv[2] || '';
const iou = (a, b) => { const ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); if (ix <= 0 || iy <= 0) return 0; const I = ix * iy; return I / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - I); };
let T = { gt: 0, n: 0, tp: 0, ious: [], t: 0 }; const rows = [];
for (const [f, w, h, kind] of cenas) {
  const d = new Uint8ClampedArray(fs.readFileSync(f + '.rgba')), gt = JSON.parse(fs.readFileSync(f + '.json'));
  const t0 = Date.now();
  const r = C.segmentSeeds(d, w, h, { polarity: kind === 'preta' ? 'dark' : 'light', flatten: true });
  let M = r.mask;
  if (process.env.SEAM) { const [rf, thr] = process.env.SEAM.split(',').map(Number); M = C.cutSeams(r.mask, C.toGray(d, w, h), w, h, r.L, { rFrac: rf, thr }); }
  const res = C.detectSeeds(M, w, h, [], { minArea: 60, useSize: true, split: true, sens: 0.39, seedLen: r.L });
  const pr = res.filter(b => b.status !== 'rejeitado').map(b => [b.x0, b.y0, b.x1, b.y1]);
  const dt = Date.now() - t0;
  // casamento guloso pelo maior IoU
  const pairs = []; pr.forEach((p, i) => gt.forEach((g, j) => { const u = iou(p, g); if (u >= 0.3) pairs.push([u, i, j]); }));
  pairs.sort((a, b) => b[0] - a[0]); const up = new Set(), ug = new Set(), mi = [];
  for (const [u, i, j] of pairs) { if (up.has(i) || ug.has(j)) continue; up.add(i); ug.add(j); mi.push(u); }
  const tp = mi.filter(u => u >= 0.5).length;
  T.gt += gt.length; T.n += pr.length; T.tp += tp; T.ious.push(...mi.filter(u => u >= 0.5)); T.t += dt;
  rows.push(`${f.split('/').pop().padEnd(20)} real ${gt.length} contou ${String(pr.length).padStart(3)} | acerto caixa (IoU≥0,5) ${(tp / gt.length * 100).toFixed(0)}% | IoU médio ${(mi.filter(u => u >= 0.5).reduce((a, b) => a + b, 0) / Math.max(1, tp)).toFixed(2)} | ${dt} ms`);
  if (process.env.SAVE) fs.writeFileSync(f + '.pred.json', JSON.stringify(pr));
}
if (!process.env.QUIET) console.log(rows.join('\n'));
const P = T.tp / T.n, R = T.tp / T.gt, ge75 = T.ious.filter(u => u >= 0.75).length / T.gt;
console.log(`${tag} TOTAL: real ${T.gt} contou ${T.n} (${((T.n / T.gt - 1) * 100).toFixed(1)}%) | precisão ${(P * 100).toFixed(1)}% recall ${(R * 100).toFixed(1)}% F1 ${(2 * P * R / (P + R) * 100).toFixed(1)}% | IoU médio ${(T.ious.reduce((a, b) => a + b, 0) / T.ious.length).toFixed(3)} | caixas justas (IoU≥0,75) ${(ge75 * 100).toFixed(1)}% | ${(T.t / 1000).toFixed(1)} s`);
