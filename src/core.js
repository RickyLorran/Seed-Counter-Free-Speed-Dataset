// Núcleo do Seed Counter: funções puras (sem DOM), testáveis em Node.
(function (root) {
  'use strict';
  const C = {};

  // ---------- Task 1: segmentação ----------
  C.toGray = function (rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) {
      g[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
    }
    return g;
  };

  C.otsu = function (gray) {
    const hist = new Float64Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const total = gray.length;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = 0, thr = 127;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
    return thr;
  };

  // 1 = semente. invert 'auto': a classe minoritária é o primeiro plano.
  C.segment = function (gray, w, h, opts) {
    opts = opts || {};
    const thr = opts.threshold != null ? opts.threshold : C.otsu(gray);
    const mask = new Uint8Array(w * h);
    let dark = 0;
    for (let i = 0; i < mask.length; i++) if (gray[i] <= thr) dark++;
    let fgDark;
    if (opts.invert === true) fgDark = false;
    else if (opts.invert === false) fgDark = true;
    else {
      // automático: a borda da foto é fundo; a semente é o oposto da maioria da borda
      let bd = 0, bn = 0;
      const B = (i) => { bn++; if (gray[i] <= thr) bd++; };
      for (let x = 0; x < w; x++) { B(x); B((h - 1) * w + x); }
      for (let y = 1; y < h - 1; y++) { B(y * w); B(y * w + w - 1); }
      fgDark = bd * 2 < bn || (bd * 2 === bn && dark <= mask.length - dark);
    }
    // Limiar robusto: Otsu sozinho falha com poucas sementes (divide o próprio fundo em claro/sombra).
    // Corte no meio entre o tom do fundo (moda) e o tom da semente (0,3% mais extremos), nunca mais frouxo que Otsu.
    let t = thr;
    if (opts.threshold == null && opts.robust !== false) {
      const hist = new Float64Array(256);
      for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
      let mode = 0, best = -1;
      const lo = fgDark ? Math.min(253, thr + 1) : 2, hi = fgDark ? 254 : Math.max(3, thr);   // moda só do lado do fundo
      for (let v = lo; v < hi; v++) { const s5 = hist[v - 2] + hist[v - 1] + hist[v] + hist[v + 1] + hist[v + 2]; if (s5 > best) { best = s5; mode = v; } }
      const q = Math.max(1, Math.round(gray.length * 0.003));
      let acc = 0, ext = fgDark ? 0 : 255;
      if (fgDark) { for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= q) { ext = v; break; } } }
      else { for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= q) { ext = v; break; } } }
      const mid = ext + (opts.bias != null ? opts.bias : 0.6) * (mode - ext);
      t = fgDark ? Math.min(thr, mid) : Math.max(thr, mid);
    }
    C.lastThreshold = t;
    for (let i = 0; i < mask.length; i++) mask[i] = (gray[i] <= t) === fgDark ? 1 : 0;
    return mask;
  };

  // Componentes 4-conexos. Bbox com x1/y1 exclusivos.
  C.components = function (mask, w, h, minArea) {
    minArea = minArea || 1;
    const labels = new Int32Array(w * h);
    const blobs = [];
    const queue = new Int32Array(w * h);
    let id = 0;
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || labels[s]) continue;
      id++;
      let qh = 0, qt = 0;
      queue[qt++] = s; labels[s] = id;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      while (qh < qt) {
        const p = queue[qh++];
        const x = p % w, y = (p / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] && !labels[p - 1]) { labels[p - 1] = id; queue[qt++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !labels[p + 1]) { labels[p + 1] = id; queue[qt++] = p + 1; }
        if (y > 0 && mask[p - w] && !labels[p - w]) { labels[p - w] = id; queue[qt++] = p - w; }
        if (y < h - 1 && mask[p + w] && !labels[p + w]) { labels[p + w] = id; queue[qt++] = p + w; }
      }
      if (qt >= minArea) {
        blobs.push({ id, area: qt, x0, y0, x1: x1 + 1, y1: y1 + 1, pixels: queue.slice(0, qt) });
      }
    }
    return blobs;
  };

  // Preenche buracos (reflexos/brilho dentro da semente)
  C.fillHoles = function (mask, w, h, maxHole) {
    const out = mask.slice(), bg = new Uint8Array(w * h), st = [];
    for (let x = 0; x < w; x++) { st.push(x, (h - 1) * w + x); }
    for (let y = 0; y < h; y++) { st.push(y * w, y * w + w - 1); }
    while (st.length) {
      const p = st.pop();
      if (bg[p] || mask[p]) continue;
      bg[p] = 1;
      const x = p % w, y = (p / w) | 0;
      if (x > 0) st.push(p - 1); if (x < w - 1) st.push(p + 1);
      if (y > 0) st.push(p - w); if (y < h - 1) st.push(p + w);
    }
    if (!maxHole) { for (let i = 0; i < out.length; i++) if (!bg[i]) out[i] = 1; return out; }
    // só buracos pequenos (reflexos); papel cercado por sementes continua sendo fundo
    const holes = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) holes[i] = !bg[i] && !mask[i] ? 1 : 0;
    for (const hb of C.components(holes, w, h, 1)) if (hb.area <= maxHole) for (const p of hb.pixels) out[p] = 1;
    return out;
  };

  // Corrige iluminação desigual: divide cada pixel pelo fundo estimado (média em janela grande).
  // Resultado: fundo ≈ 128; objetos escuros < 128, claros > 128.
  C.flattenIllumination = function (gray, w, h, radius) {
    const r = Math.max(4, Math.round(radius || Math.max(w, h) / 8));
    const W = w + 1, I = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
    }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
        const bg = Math.max(1, s / ((x1 - x0) * (y1 - y0)));
        out[y * w + x] = Math.min(255, Math.round(gray[y * w + x] / bg * 128));
      }
    }
    return out;
  };

  // Filtro de máximo/mínimo 1D em janela 2r+1 (van Herk / Gil-Werman, O(n)).
  function runFilter(src, dst, n, stride, off, r, isMax) {
    const k = 2 * r + 1, g = new Float64Array(n + 2 * r), hBuf = new Float64Array(n + 2 * r), f = new Float64Array(n + 2 * r);
    const pad = isMax ? -Infinity : Infinity, op = isMax ? Math.max : Math.min;
    for (let i = 0; i < n + 2 * r; i++) { const j = i - r; f[i] = j >= 0 && j < n ? src[off + j * stride] : pad; }
    const N = f.length;
    for (let i = 0; i < N; i++) g[i] = i % k === 0 ? f[i] : op(g[i - 1], f[i]);
    for (let i = N - 1; i >= 0; i--) hBuf[i] = (i % k === k - 1 || i === N - 1) ? f[i] : op(hBuf[i + 1], f[i]);
    for (let j = 0; j < n; j++) { const i = j + r; dst[off + j * stride] = op(hBuf[i - r], g[Math.min(N - 1, i + r)]); }
  }
  function filter2d(a, w, h, r, isMax) {
    const t = new Float64Array(w * h), o = new Float64Array(w * h);
    for (let y = 0; y < h; y++) runFilter(a, t, w, 1, y * w, r, isMax);
    for (let x = 0; x < w; x++) runFilter(t, o, h, w, x, r, isMax);
    return o;
  }

  // Fundo na escala da semente: "apaga" as sementes (fechamento morfológico p/ sementes escuras, abertura p/ claras),
  // suaviza, e divide. Manchas e sombras maiores que a semente somem; a semente fica bem destacada (fundo ≈ 128).
  C._filter2d = filter2d;
  // Frestas entre sementes encostadas: linhas FINAS e mais escuras que os dois lados (sombra entre os grãos).
  // "Black top-hat" com raio pequeno: fechamento − imagem. Regiões largas (corpo do grão) não aparecem; só linhas finas.
  C.seamStrength = function (gray, w, h, r) {
    const g = Float64Array.from(gray), cl = filter2d(filter2d(g, w, h, r, true), w, h, r, false), out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(cl[i] - g[i])));
    return out;
  };
  // corta a máscara nas frestas (devolve cópia). thr: contraste mínimo da fresta em níveis de cinza
  C.cutSeams = function (mask, gray, w, h, seedLen, opts) {
    opts = opts || {};
    const r = Math.max(1, Math.round((opts.rFrac || 0.06) * seedLen)), th = C.seamStrength(gray, w, h, r), thr = opts.thr || 18;
    const m = mask.slice();
    for (let i = 0; i < m.length; i++) if (m[i] && th[i] > thr) m[i] = 0;
    return m;
  };
  C.flattenLocal = function (gray, w, h, r, fgDark) {
    r = Math.max(2, Math.round(r));
    const g = Float64Array.from(gray);
    const bg = fgDark ? filter2d(filter2d(g, w, h, r, true), w, h, r, false) : filter2d(filter2d(g, w, h, r, false), w, h, r, true);
    // suaviza o fundo (média em janela r)
    const W = w + 1, I = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += bg[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
    const out = new Uint8Array(w * h), q = Math.max(1, r >> 1);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - q), y1 = Math.min(h, y + q + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - q), x1 = Math.min(w, x + q + 1);
        const b = Math.max(1, (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0)));
        out[y * w + x] = Math.max(0, Math.min(255, Math.round(128 + 0.5 * (gray[y * w + x] - b))));   // subtração (meia escala, sem saturar): estável com fundo escuro
      }
    }
    return out;
  };

  // Refina cada mancha pela borda mais nítida: a semente tem borda abrupta, a sombra/mancha some aos poucos.
  // Para cada componente, testa limiares entre o tom da semente e o corte atual e fica com o de maior gradiente médio no contorno.
  C.refineByEdges = function (gray, mask, w, h, fgDark) {
    const out = mask.slice();
    const G = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1];
      const gy = gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1];
      G[i] = Math.hypot(gx, gy);
    }
    const sgn = fgDark ? 1 : -1;                    // trabalha como se a semente fosse escura
    const val = i => sgn > 0 ? gray[i] : 255 - gray[i];
    for (const b of C.components(mask, w, h, 1)) {
      const px = b.pixels;
      if (px.length < 12) continue;
      let lo = 255, hi = 0;
      for (const p of px) { const v = val(p); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo < 12) continue;
      // só mexe se a mancha tem "halo": muitos pixels em tom intermediário (sombra/mancha em volta).
      // Semente com estrias é quase toda escura, com estrias finas — fica como está.
      let midN = 0; const midT = lo + 0.45 * (hi - lo);
      for (const p of px) if (val(p) > midT) midN++;
      if (midN < 0.35 * px.length) continue;
      let bestT = hi, bestScore = -1;
      const steps = 16;
      for (let k = 1; k <= steps; k++) {
        const t = lo + (hi - lo) * (0.25 + 0.75 * k / steps);
        let sum = 0, n = 0, inside = 0;
        for (const p of px) {
          if (val(p) > t) continue;
          inside++;
          const x = p % w, y = (p / w) | 0;
          const edge = (x > 0 && (!mask[p - 1] || val(p - 1) > t)) || (x < w - 1 && (!mask[p + 1] || val(p + 1) > t)) ||
                       (y > 0 && (!mask[p - w] || val(p - w) > t)) || (y < h - 1 && (!mask[p + w] || val(p + w) > t));
          if (edge) { sum += G[p]; n++; }
        }
        if (inside < 0.08 * px.length || !n) continue;
        const score = sum / n;
        if (score > bestScore * 1.02) { bestScore = score; bestT = t; }
      }
      for (const p of px) if (val(p) > bestT) out[p] = 0;
    }
    return out;
  };

  // Estima o tamanho da semente pelos núcleos bem escuros (ou claros): comprimento típico em pixels.
  C.estimateSeedLength = function (gray, w, h, fgDark) {
    const hist = new Float64Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const q = Math.max(1, Math.round(gray.length * 0.003));
    let acc = 0, ext = fgDark ? 0 : 255;
    if (fgDark) { for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= q) { ext = v; break; } } }
    else { for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= q) { ext = v; break; } } }
    const t = C.otsu(gray), core = ext + (t - ext) * 0.5;
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = fgDark ? (gray[i] <= core ? 1 : 0) : (gray[i] >= core ? 1 : 0);
    const bl = C.components(m, w, h, 6);
    if (!bl.length) return 0;
    // mediana ponderada pela área: pedaços grandes contam mais que farelos (estrias quebram o núcleo)
    const L = bl.map(b => [Math.hypot(b.x1 - b.x0, b.y1 - b.y0), b.area]).sort((a, b) => a[0] - b[0]);
    const tot = L.reduce((s2, x) => s2 + x[1], 0);
    let acc2 = 0;
    for (const [len, ar] of L) { acc2 += ar; if (acc2 >= tot / 2) return len; }
    return L[L.length - 1][0];
  };

  // Decide a polaridade pela borda (semente escura em fundo claro?) sem segmentar.
  C.darkSeeds = function (gray, w, h) {
    const thr = C.otsu(gray); let bd = 0, bn = 0;
    const B = i => { bn++; if (gray[i] <= thr) bd++; };
    for (let x = 0; x < w; x++) { B(x); B((h - 1) * w + x); }
    for (let y = 1; y < h - 1; y++) { B(y * w); B(y * w + w - 1); }
    return bd * 2 < bn;
  };

  // Sequência completa de segmentação (usada pelo app e pelos testes): RGBA → máscara de sementes.
  // opts: flatten (padrão true), polarity 'auto'|'light'|'dark', threshold (manual), fillAll (fotos de referência).
  // Cor: diferença de CROMA (matiz/saturação) em relação à cor do fundo, medida na borda da foto.
  // Sementes de duas cores (milho: corpo amarelo + germe quase branco) têm partes com o mesmo
  // brilho do fundo branco, mas ainda "coloridas" — o brilho sozinho corta a semente.
  // Sombras e reflexos são cinzentos (sem croma), então continuam fora. Devolve null quando a cor
  // não ajuda (fundo muito colorido/desigual, ou objetos sem cor, como sementes pretas).
  C.chromaParams = { low: 12, lowMin: 20, reach: 0.06, cap: 40, minColorFrac: 0.3, nearFrac: 0.003 };
  C.chromaMask = function (rgba, w, h) {
    const n = w * h, A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
      A[i] = r - g; B[i] = (r + g) / 2 - b;          // eixos vermelho–verde e amarelo–azul
    }
    const bw = Math.max(2, Math.round(Math.min(w, h) * 0.03)), ba = [], bb = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x >= bw && x < w - bw && y >= bw && y < h - bw) continue;
      const i = y * w + x; ba.push(A[i]); bb.push(B[i]);
    }
    const med = v => { const t = Float32Array.from(v).sort(); return t[t.length >> 1]; };
    const a0 = med(ba), b0 = med(bb);
    const d = new Uint8Array(n);
    for (let i = 0; i < n; i++) d[i] = Math.min(255, Math.hypot(A[i] - a0, B[i] - b0) * 2);
    // ruído de cor do fundo (na borda): o limiar fica acima dele
    const bd = []; for (let k = 0; k < ba.length; k++) bd.push(Math.min(255, Math.hypot(ba[k] - a0, bb[k] - b0) * 2));
    bd.sort((x, y) => x - y);
    const noise = bd[Math.floor(bd.length * 0.75)];   // 75%: um pedaço colorido na beirada (borda da bandeja) não estraga a medida
    if (noise > 40) return null;                         // fundo colorido/desigual: cor não é confiável
    // limiar 'bem colorido': Otsu, mas no máximo C.chromaParams.cap (germe creme é pouco saturado, mas é semente)
    const t = Math.max(Math.min(C.otsu(d), C.chromaParams.cap), noise + 18, 24);
    const m = new Uint8Array(n); let cnt = 0;
    for (let i = 0; i < n; i++) if (d[i] > t) { m[i] = 1; cnt++; }
    const frac = cnt / n;
    if (frac < 0.002 || frac > 0.85) return null;
    m.A = A; m.B = B; m.a0 = a0; m.b0 = b0; m.D = d;   // cor de cada pixel e força da cor (para comparar manchas)
    // histerese: a partir da parte bem colorida, cresce para vizinhos levemente coloridos
    // (ombros esbranquiçados, ponta da semente) — sem pular para o fundo, que fica abaixo do limiar baixo
    // limite de alcance: no máximo uma faixa estreita além da parte bem colorida (sombras e reflexos
    // coloridos ficam fora mesmo com um pouco de cor)
    const tl = Math.max(noise + C.chromaParams.low, C.chromaParams.lowMin), reach = Math.max(3, Math.round(Math.min(w, h) * C.chromaParams.reach));
    let front = []; for (let i = 0; i < n; i++) if (m[i]) front.push(i);
    for (let step = 0; step < reach && front.length; step++) {
      const nx = [];
      for (const i of front) {
        const x = i % w;
        const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
        for (const j of nb) if (j >= 0 && j < n && !m[j] && d[j] > tl) { m[j] = 1; nx.push(j); }
      }
      front = nx;
    }
    return m;
  };

  // Junta à máscara as partes coloridas — só quando as sementes são coloridas (milho, feijão…),
  // e só as partes que encostam numa semente já achada ou são grandes como uma semente.
  // Sementes pretas/cinzas (girassol) ficam como estavam: manchas amareladas no papel não entram.
  // Imagem de "diferença do fundo" (brilho + cor): fundo ≈ 255, semente escura. Usada para medir
  // contraste e nitidez de referências coloridas, onde só o brilho engana (borda clara do milho).
  C.colorDistance = function (rgba, w, h) {
    const n = w * h, Y = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
      Y[i] = (r * 299 + g * 587 + b * 114) / 1000; A[i] = r - g; B[i] = (r + g) / 2 - b;
    }
    const bw = Math.max(2, Math.round(Math.min(w, h) * 0.03)), by = [], ba = [], bb = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x >= bw && x < w - bw && y >= bw && y < h - bw) continue;
      const i = y * w + x; by.push(Y[i]); ba.push(A[i]); bb.push(B[i]);
    }
    const med = v => { const t = Float32Array.from(v).sort(); return t[t.length >> 1]; };
    const y0 = med(by), a0 = med(ba), b0 = med(bb), out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = 255 - Math.min(255, Math.hypot(Y[i] - y0, 2 * (A[i] - a0), 2 * (B[i] - b0)));
    return out;
  };

  // Sementes coloridas: descarta manchas quase sem cor (parede, sombra) e manchas de tom OPOSTO ao das
  // sementes (borda azul da bandeja num lote de milho amarelo). Tons parecidos (amarelo/laranja/vermelho) ficam.
  // dilatação quadrada de raio r (soma acumulada): 1 onde houver algum pixel ligado a até r px
  C.boxDilate = function (mask, w, h, r) {
    const W = w + 1, I = new Int32Array(W * (h + 1)), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += mask[y * w + x] ? 1 : 0; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        out[y * w + x] = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0] > 0 ? 1 : 0;
      }
    }
    return out;
  };
  C.dropGrayBlobs = function (m, cm, w, h, minFrac, col) {
    col = col || cm;   // col: imagem com a cor (A/B) de cada pixel
    const blobs = C.components(m, w, h, 1), info = [];
    for (const b of blobs) {
      let c = 0, sa = 0, sb = 0;
      for (const p of b.pixels) if (cm[p]) { c++; if (col.A) { sa += col.A[p] - col.a0; sb += col.B[p] - col.b0; } }
      info.push({ b, frac: c / b.area, ang: Math.atan2(sb, sa) });
    }
    let typ = null;
    const colored = info.filter(i => i.frac >= minFrac);
    if (col.A && colored.length) {   // tom típico: média circular ponderada pela área
      let x = 0, y = 0; for (const i of colored) { x += Math.cos(i.ang) * i.b.area; y += Math.sin(i.ang) * i.b.area; }
      typ = Math.atan2(y, x);
    }
    let n = 0;
    for (const i of info) {
      const off = typ != null && i.frac >= minFrac && Math.cos(i.ang - typ) < 0;
      if (i.frac < minFrac || off) { for (const p of i.b.pixels) m[p] = 0; n++; }
    }
    return n;
  };
  C.mergeColorParts = function (m, cm, w, h) {
    // coloridas = a mancha TÍPICA (mediana) é colorida; uma parede/sombra grande e cinza não muda a decisão
    const comps = C.components(m, w, h, 20);
    if (!comps.length) return false;
    const fr = comps.map(b => { let c = 0; for (const p of b.pixels) c += cm[p]; return c / b.area; }).sort((x, y) => x - y);
    if (fr[fr.length >> 1] < 0.5) return false;   // menos da metade das manchas é colorida: sementes não são coloridas
    const gb = comps.map(b => b.area).sort((x, y) => x - y);
    const typ = gb.length ? gb[gb.length >> 1] : 0;
    for (const b of C.components(cm, w, h, 1)) {
      let touch = b.area >= 0.3 * typ;
      if (!touch) for (const p of b.pixels) if (m[p]) { touch = true; break; }
      if (touch) for (const p of b.pixels) m[p] = 1;
    }
    return true;
  };

  C.segmentSeeds = function (rgba, w, h, opts) {
    opts = opts || {};
    const raw = C.toGray(rgba, w, h), flat = opts.flatten !== false;
    let g = flat ? C.flattenIllumination(raw, w, h) : raw;
    const pol = opts.polarity || 'auto';
    const dark = pol === 'auto' ? C.darkSeeds(g, w, h) : pol === 'light';
    const L = C.estimateSeedLength(g, w, h, dark);
    if (flat && !opts.fillAll && L > 6) g = C.flattenLocal(raw, w, h, L * 0.75, dark);   // fundo na escala da semente
    const so = { invert: !dark };
    if (opts.threshold != null) so.threshold = opts.threshold;
    let m = C.segment(g, w, h, so);
    const thr = C.lastThreshold;
    if (!opts.fillAll) m = C.refineByEdges(g, m, w, h, dark);   // corta na borda nítida, não na sombra
    // partes da semente com o brilho do fundo, mas com cor (germe do milho, ponta clara): também são semente
    const cm = opts.color === false ? null : C.chromaMask(rgba, w, h);
    const colored = cm ? C.mergeColorParts(m, cm, w, h) : false;
    // sementes coloridas: mancha quase sem cor (parede da bandeja, sombra, borda) não é semente
    if (colored && !opts.fillAll) {
      // âncora = cor FORTE, típica das sementes (milho amarelo). Reflexo amarelado em parede/sombra tem cor fraca.
      // Fica na máscara só o que estiver colado (raio pequeno, fixo pela foto) a uma parte de cor forte:
      // parede/sombra grudada numa semente sai; germe e ponta clara da própria semente ficam.
      const D = cm.D, vals = [];
      for (let i = 0; i < D.length; i += 7) if (cm[i]) vals.push(D[i]);
      vals.sort((x, y) => x - y);
      const strongT = Math.max(24, 0.4 * (vals.length ? vals[vals.length >> 1] : 0));
      const strong = new Uint8Array(D.length);
      for (let i = 0; i < D.length; i++) strong[i] = D[i] > strongT ? 1 : 0;
      const near = C.boxDilate(strong, w, h, Math.max(2, Math.round(Math.max(w, h) * C.chromaParams.nearFrac)));
      for (let i = 0; i < m.length; i++) if (!near[i]) m[i] = 0;
      C.dropGrayBlobs(m, strong, w, h, C.chromaParams.minColorFrac, cm);
    }
    // referência (uma semente grande na foto): contorno mais suave, senão dentes da ponta (milho) parecem duas sementes
    const sr = Math.max(1, Math.round(Math.max(w, h) / 600));
    m = C.smoothMask(m, w, h, opts.fillAll && colored && L > 30 ? Math.max(sr, Math.round(L * 0.03)) : sr);
    // furos: só os pequenos em relação à SEMENTE (reflexos). Papel entre sementes continua fundo.
    const maxHole = opts.fillAll ? 0 : (L > 6 ? Math.max(12, Math.round(0.025 * L * L)) : Math.round(0.0004 * w * h));
    m = C.fillHoles(m, w, h, maxHole);
    return { mask: m, gray: g, dark, L, thr, colored };
  };

  // Semente de referência: a maior mancha que não encosta na borda (vinheta/sombra costumam encostar).
  C.pickReferenceBlob = function (blobs, w, h) {
    if (!blobs.length) return null;
    const inner = blobs.filter(b => b.x0 > 0 && b.y0 > 0 && b.x1 < w && b.y1 < h);
    const pool = inner.length ? inner : blobs;
    return pool.reduce((a, c) => c.area > a.area ? c : a);
  };

  // Suaviza a borda da máscara (voto da maioria numa janela (2r+1)²): tira entalhes das estrias claras.
  C.smoothMask = function (mask, w, h, r) {
    r = r || 2;
    const W = w + 1, I = new Int32Array(W * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += mask[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
        out[y * w + x] = 2 * s > (x1 - x0) * (y1 - y0) ? 1 : 0;
      }
    }
    return out;
  };

  C.scaleBoxes = function (boxes, f) {
    return boxes.map(b => Object.assign({}, b, { x0: b.x0 * f, y0: b.y0 * f, x1: b.x1 * f, y1: b.y1 * f }));
  };

  // ---------- Task 2: varinha mágica ----------
  C.magicWand = function (rgba, w, h, x, y, tol) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return null;
    const s = y * w + x;
    const r0 = rgba[s * 4], g0 = rgba[s * 4 + 1], b0 = rgba[s * 4 + 2];
    const t2 = tol * tol;
    const mask = new Uint8Array(w * h);
    const seen = new Uint8Array(w * h);
    const stack = [s]; seen[s] = 1;
    while (stack.length) {
      const p = stack.pop();
      const dr = rgba[p * 4] - r0, dg = rgba[p * 4 + 1] - g0, db = rgba[p * 4 + 2] - b0;
      if (dr * dr + dg * dg + db * db > t2) continue;
      mask[p] = 1;
      const px = p % w, py = (p / w) | 0;
      if (px > 0 && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
      if (px < w - 1 && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
      if (py > 0 && !seen[p - w]) { seen[p - w] = 1; stack.push(p - w); }
      if (py < h - 1 && !seen[p + w]) { seen[p + w] = 1; stack.push(p + w); }
    }
    const blobs = C.components(mask, w, h, 1);
    return blobs.find(b => b.pixels.indexOf(s) !== -1) || null;
  };

  // ---------- Task 3: forma, referências, classificação, divisão ----------
  function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
  function hullArea(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const hull = lo.slice(0, -1).concat(up.slice(0, -1));
    let a = 0;
    for (let i = 0; i < hull.length; i++) { const p = hull[i], q = hull[(i + 1) % hull.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a) / 2;
  }

  C.shapeFeatures = function (blob, w) {
    const px = blob.pixels, A = blob.area;
    const set = new Set(px);
    let sx = 0, sy = 0;
    for (let i = 0; i < A; i++) { sx += px[i] % w; sy += (px[i] / w) | 0; }
    const cx = sx / A, cy = sy / A;
    let m20 = 0, m02 = 0, m11 = 0, m30 = 0, m03 = 0, m21 = 0, m12 = 0, P = 0;
    const corners = [];
    for (let i = 0; i < A; i++) {
      const p = px[i], x = p % w, y = (p / w) | 0, dx = x - cx, dy = y - cy;
      m20 += dx * dx; m02 += dy * dy; m11 += dx * dy;
      m30 += dx * dx * dx; m03 += dy * dy * dy; m21 += dx * dx * dy; m12 += dx * dy * dy;
      const l = x === 0 || !set.has(p - 1), r = !set.has(p + 1) || x === w - 1;
      const t = !set.has(p - w), b = !set.has(p + w);
      const edges = (l ? 1 : 0) + (r ? 1 : 0) + (t ? 1 : 0) + (b ? 1 : 0);
      if (edges) { P += edges; corners.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]); }
    }
    // variância de pixel unitário (1/12) evita aspect 0 em linhas finas
    const a = m20 / A + 1 / 12, c = m02 / A + 1 / 12, bb = m11 / A;
    const d = Math.sqrt((a - c) * (a - c) + 4 * bb * bb);
    const l1 = (a + c + d) / 2, l2 = (a + c - d) / 2;
    const n = (m, pq) => m / Math.pow(A, 1 + pq / 2);
    const e20 = n(m20, 2), e02 = n(m02, 2), e11 = n(m11, 2);
    const e30 = n(m30, 3), e03 = n(m03, 3), e21 = n(m21, 3), e12 = n(m12, 3);
    const hu = [
      e20 + e02,
      (e20 - e02) ** 2 + 4 * e11 * e11,
      (e30 - 3 * e12) ** 2 + (3 * e21 - e03) ** 2,
    ];
    return {
      area: A,
      a: 2 * Math.sqrt(l1), b: 2 * Math.sqrt(Math.max(l2, 0)),   // semi-eixos da elipse equivalente
      aspect: Math.sqrt(Math.max(l2, 0) / l1),
      solidity: Math.min(1, A / Math.max(hullArea(corners), 1)),
      circularity: Math.min(1, 4 * Math.PI * A / (P * P)),
      hu,
    };
  };

  C.buildReference = function (blobs, w, label) {
    return { label, views: blobs.map(b => C.shapeFeatures(b, w)) };
  };

  const rel = (x, y) => Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y), 1e-9);
  const lg = v => Math.log10(Math.abs(v) + 1e-12);

  C.shapeDistance = function (f, v, useSize) {
    const dHu = Math.min(1, Math.abs(lg(f.hu[0]) - lg(v.hu[0])));
    let d = (2 * rel(f.aspect, v.aspect) + rel(f.solidity, v.solidity) + rel(f.circularity, v.circularity) + dHu) / 5;
    if (useSize) d += 0.5 * Math.abs(Math.log(f.area / v.area));
    return d;
  };

  // ---------- Referências como faixa de formato ----------
  // Cada classe vira um "modelo": mediana e espalhamento (MAD) de proporção, solidez, circularidade e momento de Hu.
  // Com poucas referências usa uma margem mínima; com muitas, a faixa fica do tamanho da variação real.
  const FEATS = [
    ['aspect', f => f.aspect, (m) => Math.max(0.1 * m, 0.02), 2],
    ['solidity', f => f.solidity, () => 0.03, 1],
    ['circularity', f => f.circularity, () => 0.06, 1],
    ['hu', f => Math.log10(Math.abs(f.hu[0]) + 1e-12), () => 0.06, 1],
  ];
  function med(xs) { const s2 = xs.slice().sort((a, b) => a - b), n = s2.length; return n % 2 ? s2[n >> 1] : (s2[n / 2 - 1] + s2[n / 2]) / 2; }
  function viewsModel(views) {
    return FEATS.map(([name, get, floor]) => {
      const v = views.map(get), m = med(v), mad = 1.4826 * med(v.map(x => Math.abs(x - m)));
      return { name, m, s: Math.max(mad, floor(Math.abs(m))) };
    });
  }
  function zDist(f, fm) {
    let sum = 0, wsum = 0;
    FEATS.forEach(([, get, , wt], k) => { const z = (get(f) - fm[k].m) / fm[k].s; sum += wt * z * z; wsum += wt; });
    return Math.sqrt(sum / wsum);
  }
  C.buildShapeModel = function (refs) {
    return (refs || []).filter(r => r.views && r.views.length).map(r => {
      const bad = new Set(C.referenceOutliers(r.views));              // vista fora do padrão não entra na faixa
      const views = r.views.filter((_, i) => !bad.has(i));
      return { label: r.label, fm: viewsModel(views), n: views.length };
    });
  };
  // distância em "desvios": até ~2,5 é formato normal da classe
  C.modelDistance = function (f, model) {
    let d = Infinity, label = null;
    for (const c of model) { const x = zDist(f, c.fm); if (x < d) { d = x; label = c.label; } }
    return { d, label };
  };
  // vistas muito diferentes das demais da mesma classe (precisa de 3+ para julgar)
  C.referenceOutliers = function (views, limit) {
    limit = limit || 4;
    if (!views || views.length < 3) return [];
    const out = [];
    views.forEach((v, i) => { const others = views.filter((_, j) => j !== i); if (zDist(v, viewsModel(others)) > limit) out.push(i); });
    return out;
  };

  function median(xs) { const s = xs.slice().sort((a, b) => a - b); return s[(s.length - 1) >> 1]; }

  C.classifyBlobs = function (blobs, w, refs, opts) {
    opts = opts || {};
    const minArea = opts.minArea || 1, maxArea = opts.maxArea || Infinity;
    const maxDist = opts.maxDist || 0.35, useSize = !!opts.useSize;
    refs = (refs || []).filter(r => r.views && r.views.length);
    return blobs.map(blob => {
      if (!refs.length) {
        const ok = blob.area >= minArea && blob.area <= maxArea;
        return { blob, status: ok ? 'ok' : 'rejeitado', n: 1, label: null, dist: 0 };
      }
      if (blob.area < minArea || blob.area > maxArea) return { blob, status: 'rejeitado', n: 1, label: null, dist: Infinity };
      const f = C.shapeFeatures(blob, w);
      // grupo de sementes grudadas: área ≈ N× a referência
      if (useSize) {
        let bestRef = null, bestN = 1, bestErr = Infinity;
        for (const r of refs) {
          const ra = median(r.views.map(v => v.area));
          const n = Math.round(f.area / ra);
          const err = Math.abs(f.area / ra - n);
          if (n >= 2 && err < bestErr) { bestErr = err; bestN = n; bestRef = r; }
        }
        if (bestRef && bestN <= 20 && bestErr <= 0.35) {
          return { blob, status: 'grupo', n: bestN, label: bestRef.label, dist: 0 };
        }
      }
      let best = Infinity, label = null;
      for (const r of refs) for (const v of r.views) {
        const d = C.shapeDistance(f, v, useSize);
        if (d < best) { best = d; label = r.label; }
      }
      const status = best <= maxDist ? 'ok' : best <= 2 * maxDist ? 'revisar' : 'rejeitado';
      return { blob, status, n: 1, label, dist: best };
    });
  };

  C.splitBlob = function (blob, w, n) {
    const A = blob.area, px = blob.pixels;
    const xs = new Float64Array(A), ys = new Float64Array(A);
    let mx = 0, my = 0;
    for (let i = 0; i < A; i++) { xs[i] = px[i] % w; ys[i] = (px[i] / w) | 0; mx += xs[i]; my += ys[i]; }
    mx /= A; my /= A;
    // inicialização determinística por ponto mais distante
    const cxs = [], cys = [];
    const dmin = new Float64Array(A).fill(Infinity);
    let ref = [mx, my];
    for (let k = 0; k < n; k++) {
      let bi = 0, bd = -1;
      for (let i = 0; i < A; i++) {
        const d = (xs[i] - ref[0]) ** 2 + (ys[i] - ref[1]) ** 2;
        if (k > 0 && d < dmin[i]) dmin[i] = d;
        const score = k === 0 ? d : dmin[i];
        if (score > bd) { bd = score; bi = i; }
      }
      cxs.push(xs[bi]); cys.push(ys[bi]); ref = [xs[bi], ys[bi]];
      for (let i = 0; i < A; i++) { const d = (xs[i] - ref[0]) ** 2 + (ys[i] - ref[1]) ** 2; if (d < dmin[i]) dmin[i] = d; }
    }
    const asg = new Int32Array(A);
    for (let it = 0; it < 10; it++) {
      for (let i = 0; i < A; i++) {
        let bk = 0, bd = Infinity;
        for (let k = 0; k < n; k++) { const d = (xs[i] - cxs[k]) ** 2 + (ys[i] - cys[k]) ** 2; if (d < bd) { bd = d; bk = k; } }
        asg[i] = bk;
      }
      const sx = new Float64Array(n), sy = new Float64Array(n), cnt = new Float64Array(n);
      for (let i = 0; i < A; i++) { sx[asg[i]] += xs[i]; sy[asg[i]] += ys[i]; cnt[asg[i]]++; }
      for (let k = 0; k < n; k++) if (cnt[k]) { cxs[k] = sx[k] / cnt[k]; cys[k] = sy[k] / cnt[k]; }
    }
    const boxes = [];
    for (let k = 0; k < n; k++) boxes.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, cls: 0 });
    for (let i = 0; i < A; i++) {
      const b = boxes[asg[i]];
      if (xs[i] < b.x0) b.x0 = xs[i]; if (ys[i] < b.y0) b.y0 = ys[i];
      if (xs[i] + 1 > b.x1) b.x1 = xs[i] + 1; if (ys[i] + 1 > b.y1) b.y1 = ys[i] + 1;
    }
    return boxes.filter(b => b.x1 > b.x0);
  };

  // ---------- Sementes encostadas: watershed + corte entre pontos côncavos ----------

  // Transformada de distância chanfrada (3-4), em pixels. Fora da máscara = 0.
  C.distanceTransform = function (mask, w, h) {
    const INF = 1e9, d = new Float64Array(w * h);
    for (let i = 0; i < d.length; i++) d[i] = mask[i] ? INF : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!d[i]) continue;
      let v = d[i];
      v = Math.min(v, x > 0 ? d[i - 1] + 3 : 3, y > 0 ? d[i - w] + 3 : 3,
        x > 0 && y > 0 ? d[i - w - 1] + 4 : 4, x < w - 1 && y > 0 ? d[i - w + 1] + 4 : 4);
      d[i] = v;
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x; if (!d[i]) continue;
      let v = d[i];
      v = Math.min(v, x < w - 1 ? d[i + 1] + 3 : 3, y < h - 1 ? d[i + w] + 3 : 3,
        x < w - 1 && y < h - 1 ? d[i + w + 1] + 4 : 4, x > 0 && y < h - 1 ? d[i + w - 1] + 4 : 4);
      d[i] = v;
    }
    for (let i = 0; i < d.length; i++) d[i] /= 3;
    return d;
  };

  const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

  function localMask(blob, w, pad) {
    const bw = blob.x1 - blob.x0 + 2 * pad, bh = blob.y1 - blob.y0 + 2 * pad;
    const m = new Uint8Array(bw * bh);
    for (const p of blob.pixels) m[((p / w | 0) - blob.y0 + pad) * bw + (p % w) - blob.x0 + pad] = 1;
    return { m, bw, bh, ox: blob.x0 - pad, oy: blob.y0 - pad };
  }
  // Refino de moldes (estilo k-médias) dentro de uma máscara local m (bw×bh):
  // cada pixel vai para o molde em cuja elipse está "mais dentro"; cada molde vai para o centro dos SEUS pixels
  // e gira/ajusta o tamanho (limitado perto do típico a×b); repete. Moldes que ficam com pedaço pequeno demais
  // (opts.minFrac × área típica) saem e seus pixels vão para os vizinhos. Devolve o rótulo de cada pixel.
  function refineMolds(m, bw, bh, molds, a, b, opts) {
    opts = opts || {};
    let K = molds.length;
    const MX = new Float64Array(K), MY = new Float64Array(K), MC = new Float64Array(K), MS = new Float64Array(K), MA = new Float64Array(K), MB = new Float64Array(K), alive = new Uint8Array(K).fill(1);
    molds.forEach((p, k) => { MX[k] = p.x; MY[k] = p.y; MC[k] = p.c; MS[k] = p.s; MA[k] = p.a || a; MB[k] = p.b || b; });
    const G = Math.max(4, Math.ceil(1.5 * a)), gw = Math.ceil(bw / G) + 1, gh = Math.ceil(bh / G) + 1;
    const lab = new Int32Array(m.length), rmax = opts.rmax || 2.5;
    const assign = () => {
      const cells = Array.from({ length: gw * gh }, () => []);
      for (let k = 0; k < K; k++) {
        if (!alive[k]) continue;
        const gx = Math.min(gw - 1, Math.max(0, Math.floor(MX[k] / G))), gy = Math.min(gh - 1, Math.max(0, Math.floor(MY[k] / G)));
        cells[gy * gw + gx].push(k);
      }
      lab.fill(-1);
      for (let i = 0; i < m.length; i++) {
        if (!m[i]) continue;
        const x = i % bw, y = i / bw | 0, gx = Math.floor(x / G), gy = Math.floor(y / G);
        let bk = -1, br = Infinity;
        for (let yy = Math.max(0, gy - 2); yy <= Math.min(gh - 1, gy + 2); yy++) for (let xx = Math.max(0, gx - 2); xx <= Math.min(gw - 1, gx + 2); xx++) {
          for (const k of cells[yy * gw + xx]) {
            const dx = x - MX[k], dy = y - MY[k], u = dx * MC[k] + dy * MS[k], v = -dx * MS[k] + dy * MC[k];
            const r = (u / MA[k]) ** 2 + (v / MB[k]) ** 2;
            if (r < br) { br = r; bk = k; }
          }
        }
        if (br <= rmax) lab[i] = bk;
      }
    };
    assign();
    const ITER = opts.iter != null ? opts.iter : 4, minA = (opts.minFrac || 0) * Math.PI * a * b;
    for (let it = 0; it < ITER; it++) {
      const n = new Float64Array(K), sx = new Float64Array(K), sy = new Float64Array(K), sxx = new Float64Array(K), syy = new Float64Array(K), sxy = new Float64Array(K);
      for (let i = 0; i < m.length; i++) { const k = lab[i]; if (k < 0) continue; const x = i % bw, y = i / bw | 0; n[k]++; sx[k] += x; sy[k] += y; sxx[k] += x * x; syy[k] += y * y; sxy[k] += x * y; }
      let moved = 0, dropped = 0;
      // o menor pedaço pequeno demais sai (um por rodada: o vizinho pode crescer e resolver os outros)
      if (minA > 0) {
        let kk = -1, nn = Infinity;
        for (let k = 0; k < K; k++) if (alive[k] && n[k] < minA && n[k] < nn) { nn = n[k]; kk = k; }
        if (kk >= 0) { alive[kk] = 0; dropped = 1; }
      }
      for (let k = 0; k < K; k++) {
        if (!alive[k] || n[k] < 0.25 * Math.PI * a * b) continue;
        const mx = sx[k] / n[k], my = sy[k] / n[k];
        const cxx = sxx[k] / n[k] - mx * mx, cyy = syy[k] / n[k] - my * my, cxy = sxy[k] / n[k] - mx * my;
        const tr = cxx + cyy, det = cxx * cyy - cxy * cxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
        const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc), th = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        moved += Math.hypot(mx - MX[k], my - MY[k]);
        MX[k] = mx; MY[k] = my; MC[k] = Math.cos(th); MS[k] = Math.sin(th);
        MA[k] = Math.min(1.3 * a, Math.max(0.75 * a, 2 * Math.sqrt(l1)));   // elipse cheia: semieixo = 2·√variância
        MB[k] = Math.min(1.3 * b, Math.max(0.75 * b, 2 * Math.sqrt(l2)));
      }
      assign();
      if (!dropped && moved / K < 0.3) break;
      if (dropped) it = Math.min(it, ITER - 2);   // depois de tirar um, ainda refina
    }
    // rótulos compactos 0..n-1 (só moldes vivos com pixels)
    return lab;
  }

  function partsFromLabels(lab, n, L, w) {
    const parts = [];
    for (let k = 0; k < n; k++) parts.push({ px: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    for (let i = 0; i < lab.length; i++) {
      const k = lab[i]; if (k < 0) continue;
      const x = i % L.bw + L.ox, y = (i / L.bw | 0) + L.oy, P = parts[k];
      P.px.push(y * w + x);
      if (x < P.x0) P.x0 = x; if (y < P.y0) P.y0 = y; if (x + 1 > P.x1) P.x1 = x + 1; if (y + 1 > P.y1) P.y1 = y + 1;
    }
    return parts.filter(P => P.px.length).map(P => ({ area: P.px.length, x0: P.x0, y0: P.y0, x1: P.x1, y1: P.y1, pixels: Int32Array.from(P.px) }));
  }

  // Watershed na distância: cada "morro" com proeminência suficiente vira uma semente.
  function watershedSplit(blob, w, sens) {
    const L = localMask(blob, w, 1), { m, bw, bh } = L;
    const D = C.distanceTransform(m, bw, bh);
    const idx = [];
    for (let i = 0; i < m.length; i++) if (m[i]) idx.push(i);
    idx.sort((a, b) => D[b] - D[a]);
    const parent = new Int32Array(m.length).fill(-1), peak = new Float64Array(m.length), peakPix = new Int32Array(m.length);
    const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const markers = [];
    for (const p of idx) {
      const x = p % bw, y = p / bw | 0, roots = [];
      for (const [dx, dy] of N8) {
        const q = (y + dy) * bw + x + dx;
        if (parent[q] >= 0) { const r = find(q); if (roots.indexOf(r) < 0) roots.push(r); }
      }
      if (!roots.length) { parent[p] = p; peak[p] = D[p]; peakPix[p] = p; continue; }
      roots.sort((a, b) => peak[b] - peak[a]);
      const main = roots[0]; parent[p] = main;
      for (let k = 1; k < roots.length; k++) {
        const r = roots[k], prom = peak[r] - D[p];
        if (prom >= Math.max(1.5, sens * peak[r])) markers.push(peakPix[r]);
        parent[r] = main;
      }
    }
    if (!markers.length) return [blob];
    markers.push(peakPix[find(idx[0])]);
    // inundação a partir dos marcadores, do miolo para a borda
    const lab = new Int32Array(m.length).fill(-1);
    const heap = []; // [prioridade, pixel]
    const push = (pr, p) => { heap.push([pr, p]); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] >= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let b = i; if (l < heap.length && heap[l][0] > heap[b][0]) b = l; if (r < heap.length && heap[r][0] > heap[b][0]) b = r; if (b === i) break; [heap[i], heap[b]] = [heap[b], heap[i]]; i = b; } } return top; };
    markers.forEach((p, k) => { lab[p] = k; push(D[p], p); });
    while (heap.length) {
      const [, p] = pop(), x = p % bw, y = p / bw | 0;
      for (const [dx, dy] of N8) {
        const q = (y + dy) * bw + x + dx;
        if (m[q] && lab[q] < 0) { lab[q] = lab[p]; push(D[q], q); }
      }
    }
    return partsFromLabels(lab, markers.length, L, w);
  }

  // Corte entre dois pontos côncavos ("entalhes"): resolve sementes lado a lado.
  function convexHullPts(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function concaveCut(blob, w, minPartArea) {
    const L = localMask(blob, w, 2), { m, bw, bh } = L;
    // casco convexo (centros dos pixels de borda) rasterizado
    const pts = [];
    for (let i = 0; i < m.length; i++) if (m[i]) {
      const x = i % bw, y = i / bw | 0;
      if (!m[i - 1] || !m[i + 1] || !m[i - bw] || !m[i + bw]) pts.push([x, y]);
    }
    const hull = convexHullPts(pts);
    if (hull.length < 3) return null;
    const hm = new Uint8Array(m.length);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let inside = true;
      for (let k = 0; k < hull.length && inside; k++) { const a = hull[k], b = hull[(k + 1) % hull.length]; if (cross(a, b, [x, y]) < -0.5) inside = false; }
      if (inside) hm[y * bw + x] = 1;
    }
    const DH = C.distanceTransform(hm, bw, bh);
    const DB = C.distanceTransform(m, bw, bh);
    let maxDB = 0; for (let i = 0; i < DB.length; i++) if (DB[i] > maxDB) maxDB = DB[i];
    // baías = casco − mancha; ponto côncavo = pixel da mancha vizinho ao ponto mais fundo de cada baía
    const bay = new Uint8Array(m.length);
    for (let i = 0; i < m.length; i++) bay[i] = hm[i] && !m[i] ? 1 : 0;
    const bays = C.components(bay, bw, bh, 1);
    const cps = [];
    for (const b of bays) {
      let best = -1, bd = 0;
      for (const p of b.pixels) {
        if (DH[p] <= bd) continue;
        const x = p % bw, y = p / bw | 0;
        if (N8.some(([dx, dy]) => m[(y + dy) * bw + x + dx])) { bd = DH[p]; best = p; }
      }
      if (best >= 0 && bd >= Math.max(2, 0.25 * maxDB)) {
        const x = best % bw, y = best / bw | 0;
        let q = best, qd = Infinity; // pixel da mancha mais próximo
        for (const [dx, dy] of N8) { const r = (y + dy) * bw + x + dx; if (m[r]) { const dd = dx * dx + dy * dy; if (dd < qd) { qd = dd; q = r; } } }
        cps.push({ p: q, depth: bd });
      }
    }
    if (cps.length < 2) return null;
    const cands = [];
    for (let i = 0; i < cps.length; i++) for (let j = i + 1; j < cps.length; j++) {
      const a = cps[i].p, b = cps[j].p, ax = a % bw, ay = a / bw | 0, bx = b % bw, by = b / bw | 0;
      const line = bresenham(ax, ay, bx, by);
      let inside = 0; for (const [x, y] of line) if (m[y * bw + x]) inside++;
      if (inside < 0.85 * line.length) continue;
      const score = Math.hypot(bx - ax, by - ay) / (cps[i].depth + cps[j].depth);
      if (score <= 3) cands.push({ score, line });
    }
    cands.sort((p, q) => p.score - q.score);
    for (const c of cands.slice(0, 12)) {
      const cut = m.slice();
      for (const [x, y] of c.line) cut[y * bw + x] = 0;
      const big = C.components(cut, bw, bh, 1).filter(k => k.area >= minPartArea);
      if (big.length < 2) continue;
      // só aceita se os pedaços parecem sementes inteiras (convexos e não minúsculos)
      const solParent = C.shapeFeatures(blob, w).solidity;
      if (big.some(k => C.shapeFeatures(k, bw).solidity < Math.min(0.9, solParent + 0.02))) continue;
      // devolve os pixels do corte à parte vizinha (área fica certa)
      const lab = new Int32Array(m.length).fill(-1);
      big.forEach((k, n) => { for (const p of k.pixels) lab[p] = n; });
      for (const [x, y] of c.line) {
        const i = y * bw + x; if (!m[i]) continue;
        for (const [dx, dy] of N8) { const q = (y + dy) * bw + x + dx; if (lab[q] >= 0) { lab[i] = lab[q]; break; } }
      }
      return partsFromLabels(lab, big.length, L, w);
    }
    return null;
  }
  function bresenham(x0, y0, x1, y1) {
    const out = [], dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) { out.push([x0, y0]); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    return out;
  }

  // Divide uma mancha em sementes. opts.sens: 0.2 (separa mais) … 0.7 (separa menos); opts.solidity: abaixo disso tenta corte côncavo.
  C.splitTouching = function (blob, w, opts) {
    opts = opts || {};
    const sens = opts.sens != null ? opts.sens : 0.4, solMin = opts.solidity || 0.9;
    const out = [], stack = watershedSplit(blob, w, sens).map(b => [b, 0]);
    const minPart = Math.max(4, (opts.minArea || 0));
    while (stack.length) {
      const [b, depth] = stack.pop();
      if (depth < 8 && b.area >= 2 * minPart && C.shapeFeatures(b, w).solidity < solMin) {
        const parts = concaveCut(b, w, Math.max(minPart, b.area * 0.15));
        if (parts) { parts.forEach(p => stack.push([p, depth + 1])); continue; }
      }
      out.push(b);
    }
    return out;
  };

  // Encaixa "moldes" elípticos do tamanho típico (semi-eixos a, b) num aglomerado, um de cada vez.
  // Resolve sementes paralelas encostadas pelo comprimento, onde watershed e corte côncavo falham.
  C.fitParams = { refine: 4, minPiece: 0.4, global: true, minNew: 0.45, maxOut: 0.35 };   // calibrado na IMG_5620 (bandeja densa)
  C.fitEllipses = function (blob, w, a, b, nMax) {
    const MIN_NEW = C.fitParams.minNew, MAX_OUT = C.fitParams.maxOut;
    const L = localMask(blob, w, 0), { m, bw, bh } = L;
    const D = C.distanceTransform(m, bw, bh);
    const st = Math.max(1, Math.round(b / 5));          // passo da amostragem dentro do molde
    const cs = Math.max(1, Math.round(b / 3));          // passo dos centros candidatos
    const NA = 16, shapes = [];
    for (let k = 0; k < NA; k++) {
      const t = k * Math.PI / NA, c = Math.cos(t), s = Math.sin(t), offs = [], ring = [];
      const R = Math.ceil(a * 1.3);
      for (let dy = -R; dy <= R; dy += st) for (let dx = -R; dx <= R; dx += st) {
        const u = dx * c + dy * s, v = -dx * s + dy * c, r = (u / a) ** 2 + (v / b) ** 2;
        if (r <= 1) offs.push(dx, dy);
        else if ((u / (a + 0.25 * b)) ** 2 + (v / (1.3 * b)) ** 2 <= 1) ring.push(dx, dy);   // anel logo fora do molde
      }
      shapes.push({ t, c, s, offs, ring });
    }
    const E = shapes[0].offs.length / 2;
    const cov = new Uint8Array(m.length), placed = [];
    // candidatos fixos (centro bem dentro da mancha); pontuação guardada e recalculada só perto de cada molde novo
    const cx = [], cy = [];
    for (let y = 0; y < bh; y += cs) for (let x = 0; x < bw; x += cs) { const i = y * bw + x; if (m[i] && D[i] >= 0.5 * b) { cx.push(x); cy.push(y); } }
    const NC = cx.length, sc = new Float64Array(NC * NA), inNew = new Float64Array(NC * NA), outN = new Float64Array(NC * NA);
    const score = (ci, k) => {
      const x = cx[ci], y = cy[ci], sh = shapes[k], o = sh.offs;
      let s = 0, nin = 0, nout = 0;
      for (let j = 0; j < o.length; j += 2) {
        const xx = x + o[j], yy = y + o[j + 1];
        if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) { s -= 1; nout++; continue; }
        const q = yy * bw + xx;
        if (!m[q]) { s -= 1; nout++; } else if (cov[q]) s -= 0.6; else { s += 1; nin++; }
      }
      // contorno do molde deve coincidir com a borda da mancha: anel dentro da mancha (livre) é penalizado
      const rg = sh.ring; let rin = 0;
      for (let j = 0; j < rg.length; j += 2) {
        const xx = x + rg[j], yy = y + rg[j + 1];
        if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && m[yy * bw + xx] && !cov[yy * bw + xx]) rin++;
      }
      s -= 0.6 * E * rin / Math.max(1, rg.length / 2);
      const id = ci * NA + k; sc[id] = s; inNew[id] = nin; outN[id] = nout;
    };
    for (let ci = 0; ci < NC; ci++) for (let k = 0; k < NA; k++) score(ci, k);
    const alive = new Uint8Array(NC).fill(1);
    const reach = Math.ceil(2.7 * a);
    for (let it = 0; it < nMax; it++) {
      let bi = -1, bs = -Infinity;
      for (let id = 0; id < NC * NA; id++) {
        if (!alive[(id / NA) | 0]) continue;
        // a decisão de continuar é por área livre (molde cobre ≥ 60% de área nova e quase nada de fora);
        // o anel só ajuda a escolher ONDE colocar — em aglomerado denso ele sempre penaliza
        if (inNew[id] < MIN_NEW * E || outN[id] > MAX_OUT * E) continue;
        if (sc[id] > bs) { bs = sc[id]; bi = id; }
      }
      if (bi < 0) break;
      const ci = (bi / NA) | 0, sh = shapes[bi % NA], px = cx[ci], py = cy[ci];
      placed.push({ x: px, y: py, sh });
      const R = Math.ceil(a);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const xx = px + dx, yy = py + dy; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
        const u = dx * sh.c + dy * sh.s, v = -dx * sh.s + dy * sh.c;
        if ((u / a) ** 2 + (v / b) ** 2 <= 1.05) cov[yy * bw + xx] = 1;
      }
      for (let cj = 0; cj < NC; cj++) {
        if (!alive[cj]) continue;
        if (cov[cy[cj] * bw + cx[cj]]) { alive[cj] = 0; continue; }
        if (Math.abs(cx[cj] - px) > reach || Math.abs(cy[cj] - py) > reach) continue;
        for (let k = 0; k < NA; k++) score(cj, k);
      }
    }
    if (placed.length < 2) return [blob];
    const lab = refineMolds(m, bw, bh, placed.map(p => ({ x: p.x, y: p.y, c: p.sh.c, s: p.sh.s, a, b })), a, b, { iter: C.fitParams.refine });
    return partsFromLabels(lab, placed.length, L, w);
  };

  // Refino final por monte: todas as caixas que saíram de um mesmo monte (por cintura, watershed ou moldes)
  // viram moldes iniciais; os pixels do monte INTEIRO são redistribuídos e os moldes acompanham os grãos.
  // Resultado: a divisa cai na fresta, a caixa abraça o grão (pontas incluídas) e pedaço de grão some.
  function refineGroups(out, blobs, pxOf, gidOf, w, tA, tB, typical) {
    const byG = new Map();
    out.forEach((o, i) => { if (o.status === 'rejeitado') return; const g = gidOf.get(o); if (g == null) return; (byG.get(g) || byG.set(g, []).get(g)).push(i); });
    const drop = new Set();
    for (const [g, idx] of byG) {
      if (idx.length < 2) continue;
      const L = localMask(blobs[g], w, 0), { m, bw, bh } = L;
      const molds = idx.map(i => {
        let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        const px = pxOf.get(out[i]), o = out[i];
        if (!px || !px.length) {   // pedaço sem pixels guardados: molde pela caixa
          const wd = o.x1 - o.x0, ht = o.y1 - o.y0;
          return { x: (o.x0 + o.x1) / 2 - L.ox, y: (o.y0 + o.y1) / 2 - L.oy, c: wd >= ht ? 1 : 0, s: wd >= ht ? 0 : 1, a: tA, b: tB };
        }
        for (const p of px) { const x = p % w - L.ox, y = (p / w | 0) - L.oy; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }
        const mx = sx / n, my = sy / n, cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
        const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        return { x: mx, y: my, c: Math.cos(th), s: Math.sin(th), a: tA, b: tB };
      });
      const lab = refineMolds(m, bw, bh, molds, tA, tB, { iter: 6, minFrac: C.fitParams.minPiece, rmax: C.fitParams.rmaxGlobal || 2.5 });
      const parts = new Map();
      for (let i = 0; i < lab.length; i++) {
        const k = lab[i]; if (k < 0) continue;
        const x = i % bw + L.ox, y = (i / bw | 0) + L.oy;
        let P = parts.get(k); if (!P) parts.set(k, P = { px: [], x0: x, y0: y, x1: x + 1, y1: y + 1 });
        P.px.push(y * w + x); if (x < P.x0) P.x0 = x; if (y < P.y0) P.y0 = y; if (x + 1 > P.x1) P.x1 = x + 1; if (y + 1 > P.y1) P.y1 = y + 1;
      }
      idx.forEach((i, k) => {
        const P = parts.get(k);
        if (!P) { drop.add(i); return; }
        Object.assign(out[i], { x0: P.x0, y0: P.y0, x1: P.x1, y1: P.y1, area: P.px.length });
        pxOf.set(out[i], P.px);
      });
    }
    if (drop.size) { const keep = out.filter((o, i) => !drop.has(i)); out.length = 0; out.push(...keep); }
  }

  // Pipeline completo: máscara → manchas → sementes separadas → classificação.
  // Tamanho típico = mediana das sementes desta foto (independe da altura da câmera).
  // aglomerado = tamanho de 2+ sementes (big), ou grande e com formato que não é de semente (odd)
  C.groupParams = { big: 1.85, odd: 1.45, oddSol: 0.88 };
  C.detectSeeds = function (mask, w, h, refs, opts) {
    opts = opts || {};
    const minArea = opts.minArea || 1, maxArea = opts.maxArea || Infinity;
    // tolerância em "desvios" do modelo de forma (2,5 = normal); maxDist antigo (0,35) equivale a 2,5
    const tol = opts.tol != null ? opts.tol : opts.maxDist != null ? opts.maxDist / 0.14 : 2.5;
    const maxDist = tol;
    refs = (refs || []).filter(r => r.views && r.views.length);
    const model = C.buildShapeModel(refs);
    // anéis e fiapos (contorno, sombra em volta, fio) não são semente: descarta antes de tentar dividir
    const blobs = C.components(mask, w, h, Math.max(1, Math.floor(minArea))).filter(b => { const f = C.shapeFeatures(b, w); return f.solidity >= 0.35 && f.aspect >= 0.1; });
    let parts = [];
    blobs.forEach((b, gid) => {
      const ps = opts.split === false ? [b] : C.splitTouching(b, w, { sens: opts.sens, minArea });
      ps.forEach(p => parts.push({ blob: p, split: ps.length > 1, gid }));
    });
    // pedaços pequenos que saíram de uma divisão voltam para a vizinha mais próxima do mesmo grupo
    const firstTypical = median(parts.map(p => p.blob.area)) || 1;
    const merged = [];
    const byG = {};
    parts.forEach(p => { (byG[p.gid] = byG[p.gid] || []).push(p); });
    for (const g of Object.values(byG)) {
      const big = g.filter(p => g.length === 1 || p.blob.area >= 0.35 * firstTypical);
      const small = g.filter(p => big.indexOf(p) < 0);
      if (!big.length) { merged.push(...g); continue; }
      for (const sp of small) {
        const sb = sp.blob, cx = (sb.x0 + sb.x1) / 2, cy = (sb.y0 + sb.y1) / 2;
        let t = big[0], td = Infinity;
        for (const bp of big) { const b = bp.blob, dx = Math.max(b.x0 - cx, 0, cx - b.x1), dy = Math.max(b.y0 - cy, 0, cy - b.y1), d = dx * dx + dy * dy; if (d < td) { td = d; t = bp; } }
        const b = t.blob, px = new Int32Array(b.pixels.length + sb.pixels.length);
        px.set(b.pixels); px.set(sb.pixels, b.pixels.length);
        t.blob = { area: b.area + sb.area, x0: Math.min(b.x0, sb.x0), y0: Math.min(b.y0, sb.y0), x1: Math.max(b.x1, sb.x1), y1: Math.max(b.y1, sb.y1), pixels: px };
      }
      big.forEach(p => { p.split = big.length > 1; merged.push(p); });
    }
    parts = merged.filter(p => p.blob.area >= minArea && p.blob.area <= maxArea);
    // distância de forma (sem tamanho) para cada parte
    for (const p of parts) {
      p.f = C.shapeFeatures(p.blob, w); p.dist = 0; p.label = null;
      if (refs.length) { const md = C.modelDistance(p.f, model); p.dist = md.d; p.label = md.label; }
    }
    // semente "típica" desta foto: com referências, as que batem no formato; sem, as convexas e mais alongadas
    let singles = parts.filter(p => refs.length ? p.dist <= maxDist : p.f.solidity >= 0.92);
    if (!refs.length && singles.length >= 3) {
      const asp = median(singles.map(p => p.f.aspect));
      singles = singles.filter(p => p.f.aspect <= asp * 1.1);
    }
    let typical, tA, tB;
    if (singles.length >= 3) {
      typical = median(singles.map(p => p.blob.area)) || 1;
      tA = median(singles.map(p => p.f.a)) || 1; tB = median(singles.map(p => p.f.b)) || 1;
    } else {
      // quase nenhuma semente solta (pilha densa): tamanho pelas menores manchas, proporção pelas referências
      const areas = parts.map(p => p.blob.area).sort((x, y) => x - y);
      typical = areas[Math.floor(areas.length * 0.25)] || 1;
      const asp = model.length ? med(model.map(c => c.fm[0].m)) : median(parts.map(p => p.f.aspect)) || 0.5;
      tA = Math.sqrt(typical / (Math.PI * asp)); tB = tA * asp;
    }
    // conferência com o comprimento estimado da semente (opts.seedLen): numa pilha densa quase sem semente
    // solta, as "soltas" são grupos e o tamanho típico sai várias vezes maior. Se o comprimento estimado é
    // plausível (menor que 15% da foto) e o típico passou de 2,5× o tamanho que ele indica, vale o do comprimento.
    if (opts.seedLen > 3 && opts.seedLen < 0.15 * Math.min(w, h)) {
      const asp = singles.length >= 3 ? tB / tA : model.length ? med(model.map(c => c.fm[0].m)) : 0.6;
      const aL = opts.seedLen / 2, bL = aL * Math.min(1, Math.max(0.3, asp)), typL = Math.PI * aL * bL;
      if (singles.length < 3 ? typical > 1.6 * typL : typical > 2.5 * typL) { typical = typL; tA = aL; tB = bL; }
    }
    const out = [], pxOf = new Map(), gidOf = new Map();
    out.typical = typical;
    const pushPart = (blob, status, label, gid) => { const o = { x0: blob.x0, y0: blob.y0, x1: blob.x1, y1: blob.y1, status, label, area: blob.area }; pxOf.set(o, blob.pixels); gidOf.set(o, gid); out.push(o); };
    for (const p of parts) {
      const ratio = p.blob.area / typical;
      // aglomerado que não separou: encaixa moldes do tamanho típico; último recurso, k-means por área
      // só é aglomerado se o tamanho for de 2+ sementes, ou se for grande E o formato não for de semente
      const tAsp = tB / tA;
      const G = C.groupParams;
      const oddShape = p.f.solidity < G.oddSol || Math.abs(p.f.aspect - tAsp) / tAsp > 0.3;
      if (opts.useSize && opts.split !== false && (ratio >= G.big || (ratio >= G.odd && oddShape))) {
        // bandeja cheia pode ser um único monte de centenas de sementes (até ~1200); acima disso não é monte
        // de sementes (mesa, madeira, foto sem área útil): limite antigo, para não travar
        const n = ratio <= 1200 ? Math.min(3000, Math.round(ratio * 1.25) + 2) : 400;
        const fit = C.fitEllipses(p.blob, w, tA, tB, n);
        if (fit.length >= 2) { fit.forEach(b => pushPart(b, 'grupo', p.label, p.gid)); continue; }
        if (ratio >= 1.6 && (!refs.length || p.dist > maxDist * 0.6)) {
          C.splitBlob(p.blob, w, Math.min(20, Math.round(ratio))).forEach(b => pushPart(b, 'grupo', p.label, p.gid));
          continue;
        }
      }
      let status = !refs.length ? 'ok' : p.dist <= maxDist ? 'ok' : p.dist <= 2 * maxDist ? 'revisar' : 'rejeitado';
      if (opts.useSize && status !== 'rejeitado') {
        const thin = Math.min(p.blob.x1 - p.blob.x0, p.blob.y1 - p.blob.y0) <= Math.max(3, 0.15 * Math.sqrt(typical));
        if (ratio < 0.15 || thin) status = 'rejeitado';        // poeira, sombra, risco
        else if (ratio < 0.4) status = 'revisar';              // pedaço de semente? confira
      }
      // peça que saiu de uma separação mas tem tamanho e formato de semente: fica verde (laranja = estimado por moldes)
      if (status === 'ok' && p.split && !(ratio >= 0.6 && ratio <= 1.45 && p.f.solidity >= 0.88)) status = 'grupo';
      pushPart(p.blob, status, p.label, p.gid);
    }
    if (C.fitParams.global !== false && opts.useSize && opts.split !== false) refineGroups(out, blobs, pxOf, gidOf, w, tA, tB, typical);
    // dono de cada pixel (índice da caixa em out): a máscara de conferência mostra a divisão REAL feita aqui
    const owner = new Int32Array(w * h).fill(-1);
    out.forEach((o, i) => { const px = pxOf.get(o); if (px) for (const p of px) owner[p] = i; });
    out.owner = owner;
    out.typical = typical;
    // estimativa independente pela área total de semente ÷ semente típica (serve de alerta em pilhas densas)
    let ma = 0; for (let i = 0; i < mask.length; i++) ma += mask[i];
    out.maskArea = ma; out.estimate = Math.round(ma / Math.max(1, typical));
    return out;
  };

  // ---------- Referências a partir de fotos com várias sementes ----------
  // Para cada mancha diz se serve como referência e, se não, por quê.
  // Critérios: inteira (não encosta na borda), sozinha (não grudada), contraste, nitidez da borda,
  // contorno regular, tamanho suficiente e formato coerente com as demais da mesma foto.
  C.referenceCandidates = function (gray, mask, w, h, opts) {
    opts = opts || {};
    // nitidez calibrada na IMG_5724: fotos nítidas 0,38–0,55; leve desfoque 0,26–0,35; desfoque visível ≈ 0,2
    const minSharp = opts.minSharp != null ? opts.minSharp : 0.25, minContrast = opts.minContrast || 35;
    const blobs = C.components(mask, w, h, opts.minArea || 20);
    const sob = p => {
      const x = p % w, y = (p / w) | 0;
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return 0;
      const gx = gray[p - w + 1] + 2 * gray[p + 1] + gray[p + w + 1] - gray[p - w - 1] - 2 * gray[p - 1] - gray[p + w - 1];
      const gy = gray[p + w - 1] + 2 * gray[p + w] + gray[p + w + 1] - gray[p - w - 1] - 2 * gray[p - w] - gray[p - w + 1];
      return Math.hypot(gx, gy);
    };
    const out = blobs.map(blob => {
      const c = { blob, ok: true, reason: '' };
      const fail = r => { if (c.ok) { c.ok = false; c.reason = r; } };
      c.f = C.shapeFeatures(blob, w);
      if (blob.x0 <= 0 || blob.y0 <= 0 || blob.x1 >= w || blob.y1 >= h) fail('encosta na borda da foto (pode estar cortada)');
      // contraste: dentro da mancha × faixa de fundo logo em volta
      let fs = 0; for (const p of blob.pixels) fs += gray[p];
      const fm = fs / blob.area;
      const pad = Math.max(4, Math.round(0.15 * Math.sqrt(blob.area)));
      let bs = 0, bn = 0;
      for (let y = Math.max(0, blob.y0 - pad); y < Math.min(h, blob.y1 + pad); y++)
        for (let x = Math.max(0, blob.x0 - pad); x < Math.min(w, blob.x1 + pad); x++) { const p = y * w + x; if (!mask[p]) { bs += gray[p]; bn++; } }
      const contrast = bn ? Math.abs(bs / bn - fm) : 0;
      c.contrast = contrast;
      // nitidez: gradiente médio na borda ÷ gradiente de um degrau perfeito (4 × contraste no Sobel)
      // (semente colorida: a borda da máscara cai na transição suave; vale o ponto mais nítido a até `er` px)
      let gs = 0, gn = 0; const er = opts.edgeSearch || 0;
      for (const p of blob.pixels) {
        const x = p % w;
        if ((x > 0 && !mask[p - 1]) || (x < w - 1 && !mask[p + 1]) || !mask[p - w] || !mask[p + w]) {
          let g = sob(p);
          for (let dy = -er; dy <= er; dy++) for (let dx = -er; dx <= er; dx++) {
            const q = p + dy * w + dx; if (q >= 0 && q < w * h) g = Math.max(g, sob(q));
          }
          gs += g; gn++;
        }
      }
      c.sharp = gn && contrast ? gs / gn / (4 * contrast) : 0;
      if (C.splitTouching(blob, w, {}).length > 1) fail('encostada em outra semente');
      if (contrast < minContrast) fail('pouco contraste com o fundo');
      if (c.sharp < minSharp) fail('desfocada (borda borrada)');
      if (c.f.solidity < 0.85) fail('contorno irregular (casca quebrada ou recorte ruim)');
      return c;
    });
    // tamanho: comparado com as boas da mesma foto
    const goodAreas = out.filter(c => c.ok).map(c => c.blob.area);
    const medA = goodAreas.length ? median(goodAreas) : 0;
    for (const c of out) if (c.ok && (c.blob.area < 0.4 * medA || c.blob.area < (opts.minPixels || 300))) { c.ok = false; c.reason = 'pequena demais (poucos pixels)'; }
    for (const c of out) if (!c.ok && !c.reason) c.reason = 'reprovada';
    // formato coerente com as demais aprovadas
    const okIdx = out.map((c, i) => c.ok ? i : -1).filter(i => i >= 0);
    C.referenceOutliers(okIdx.map(i => out[i].f)).forEach(k => { out[okIdx[k]].ok = false; out[okIdx[k]].reason = 'formato fora do padrão das outras'; });
    return out.sort((a, b) => (a.blob.y0 - b.blob.y0) || (a.blob.x0 - b.blob.x0));
  };

  // ---------- Modelo YOLO treinado (rodando no navegador) ----------
  // Letterbox igual ao da Ultralytics: escala mantendo proporção e centraliza com faixas cinza (114).
  C.letterboxParams = function (w, h, S) {
    const r = Math.min(S / w, S / h), nw = Math.round(w * r), nh = Math.round(h * r);
    return { r, nw, nh, px: Math.max(0, Math.round((S - nw) / 2 - 0.1)), py: Math.max(0, Math.round((S - nh) / 2 - 0.1)), S };
  };
  // Redimensiona como o OpenCV INTER_LINEAR (o mesmo que a Ultralytics usa) — centros de pixel em +0,5.
  // Importante: o navegador suaviza ao reduzir e isso muda as notas do modelo.
  C.resizeLinear = function (src, w, h, nw, nh) {
    const out = new Uint8ClampedArray(nw * nh * 4), sx = w / nw, sy = h / nh;
    const x0s = new Int32Array(nw), x1s = new Int32Array(nw), fxs = new Float32Array(nw);
    for (let x = 0; x < nw; x++) {
      let fx = (x + 0.5) * sx - 0.5, ix = Math.floor(fx); fx -= ix;
      if (ix < 0) { ix = 0; fx = 0; } if (ix >= w - 1) { ix = w - 1; fx = 0; }
      x0s[x] = ix; x1s[x] = Math.min(w - 1, ix + 1); fxs[x] = fx;
    }
    for (let y = 0; y < nh; y++) {
      let fy = (y + 0.5) * sy - 0.5, iy = Math.floor(fy); fy -= iy;
      if (iy < 0) { iy = 0; fy = 0; } if (iy >= h - 1) { iy = h - 1; fy = 0; }
      const iy1 = Math.min(h - 1, iy + 1), r0 = iy * w * 4, r1 = iy1 * w * 4;
      for (let x = 0; x < nw; x++) {
        const a = r0 + x0s[x] * 4, b = r0 + x1s[x] * 4, c = r1 + x0s[x] * 4, d = r1 + x1s[x] * 4, fx = fxs[x], o = (y * nw + x) * 4;
        for (let k = 0; k < 3; k++) {
          const top = src[a + k] + (src[b + k] - src[a + k]) * fx, bot = src[c + k] + (src[d + k] - src[c + k]) * fx;
          out[o + k] = Math.round(top + (bot - top) * fy);
        }
        out[o + 3] = 255;
      }
    }
    return out;
  };
  // Monta a imagem do modelo: letterbox S×S com cinza 114 e a foto reduzida (INTER_LINEAR) no meio
  C.letterboxImage = function (rgba, w, h, S) {
    const lb = C.letterboxParams(w, h, S), small = C.resizeLinear(rgba, w, h, lb.nw, lb.nh);
    const out = new Uint8ClampedArray(S * S * 4);
    for (let i = 0; i < S * S; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 114; out[i * 4 + 3] = 255; }
    for (let y = 0; y < lb.nh; y++) out.set(small.subarray(y * lb.nw * 4, (y + 1) * lb.nw * 4), ((y + lb.py) * S + lb.px) * 4);
    return { data: out, lb };
  };
  // RGBA (S×S, já com letterbox) → tensor CHW float32 normalizado 0–1, ordem RGB
  C.toCHW = function (rgba, S) {
    const n = S * S, out = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { out[i] = rgba[i * 4] / 255; out[n + i] = rgba[i * 4 + 1] / 255; out[2 * n + i] = rgba[i * 4 + 2] / 255; }
    return out;
  };
  // Saída do YOLO → caixas na foto original. Aceita:
  //  • bruta [1, 4+nc, N] (cx, cy, w, h, notas por classe) — YOLOv8/11/26 exportados sem NMS → aplica NMS aqui;
  //  • end2end [1, N, 6] (x1, y1, x2, y2, nota, classe) — já sem repetições.
  // ---------- Detecção em recortes (resolução original) ----------
  // Mesma regra no Colab (colab/recortes.py): treino, calibração, relatório e app contam igual.
  // Recortes T×T com sobreposição ov px dentro de bounds {X0,Y0,X1,Y1} (foto inteira ou retângulo da área útil).
  C.tileStarts = function (a0, a1, T, ov) {
    const L = a1 - a0;
    if (L <= T) return [a0];
    const step = Math.max(1, T - ov), out = [];
    for (let p = a0; p + T < a1; p += step) out.push(p);
    const last = a1 - T;
    if (!out.length || out[out.length - 1] < last) out.push(last);
    return out;
  };
  C.tilePlan = function (bounds, T, ov) {
    const { X0, Y0, X1, Y1 } = bounds, out = [];
    for (const y of C.tileStarts(Y0, Y1, T, ov)) for (const x of C.tileStarts(X0, X1, T, ov))
      out.push({ x, y, w: Math.min(T, X1 - x), h: Math.min(T, Y1 - y) });
    return out;
  };
  // caixa (já em coordenadas da foto) encostada numa borda INTERNA do recorte: o vizinho a vê inteira
  C.tileEdge = function (d, t, bounds, m) {
    m = m == null ? 2 : m;
    return (t.x > bounds.X0 && d.x0 <= t.x + m) || (t.y > bounds.Y0 && d.y0 <= t.y + m) ||
           (t.x + t.w < bounds.X1 && d.x1 >= t.x + t.w - m) || (t.y + t.h < bounds.Y1 && d.y1 >= t.y + t.h - m);
  };
  C.cropRGBA = function (rgba, W, x, y, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) out.set(rgba.subarray(((y + r) * W + x) * 4, ((y + r) * W + x + w) * 4), r * w * 4);
    return out;
  };
  // semente da foto x semente do treino: >1 = maiores na foto. null se não dá para comparar
  C.scaleRatio = function (dets, W, H, cfg) {
    if (!dets || dets.length < 5) return null;
    const L = dets.map(d => Math.max(d.x1 - d.x0, d.y1 - d.y0)).sort((a, b) => a - b), med = L[L.length >> 1];
    const exp = cfg.tile ? cfg.seed_px : cfg.seed_rel ? cfg.seed_rel * Math.max(W, H) : null;
    return exp ? med / exp : null;
  };
  C.boxOverlap = function (a, b) {
    const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ix <= 0 || iy <= 0) return { iou: 0, ios: 0 };
    const I = ix * iy, A = (a.x1 - a.x0) * (a.y1 - a.y0), B = (b.x1 - b.x0) * (b.y1 - b.y0);
    return { iou: I / (A + B - I), ios: I / Math.min(A, B) };
  };
  // junta as caixas de todos os recortes: 1) as do miolo, com NMS (IoU ou "uma dentro da outra");
  // 2) as de borda só entram onde nenhuma do miolo já cobre (semente maior que a sobreposição não se perde)
  C.mergeTiles = function (dets, opts) {
    opts = opts || {};
    const iou = opts.iou != null ? opts.iou : 0.5, ios = opts.ios != null ? opts.ios : 0.8, cover = opts.cover != null ? opts.cover : 0.3;
    const ord = (a, b) => b.score - a.score || a.i - b.i;
    const L = dets.map((d, i) => Object.assign({ i }, d));
    const inner = L.filter(d => !d.edge).sort(ord), edge = L.filter(d => d.edge).sort(ord), kept = [];
    const clash = (d, th1, th2) => kept.some(k => { if (k.cls !== d.cls) return false; const o = C.boxOverlap(k, d); return o.iou > th1 || o.ios > th2; });
    for (const d of inner) if (!clash(d, iou, ios)) kept.push(d);
    for (const d of edge) if (!clash(d, iou, Math.min(ios, cover))) kept.push(d);
    return kept.sort(ord).map(d => { const o = Object.assign({}, d); delete o.i; delete o.edge; return o; });
  };

  C.decodeYolo = function (data, dims, opts) {
    const conf = opts.conf != null ? opts.conf : 0.25, iou = opts.iou != null ? opts.iou : 0.5, lb = opts.lb;
    const back = (x, y) => [(x - lb.px) / lb.r, (y - lb.py) / lb.r];
    let cand = [];
    if (dims.length === 3 && dims[2] === 6 && dims[1] !== 6) {               // end2end
      const N = dims[1];
      for (let i = 0; i < N; i++) {
        const s = data[i * 6 + 4]; if (s < conf) continue;
        const [x0, y0] = back(data[i * 6], data[i * 6 + 1]), [x1, y1] = back(data[i * 6 + 2], data[i * 6 + 3]);
        cand.push({ x0, y0, x1, y1, score: s, cls: data[i * 6 + 5] | 0 });
      }
      return cand.sort((a, b) => b.score - a.score).slice(0, opts.maxDet || 1000);
    }
    const Cn = dims[1], N = dims[2], nc = Cn - 4;
    for (let i = 0; i < N; i++) {
      let best = -1, bs = conf;
      for (let k = 0; k < nc; k++) { const v = data[(4 + k) * N + i]; if (v >= bs) { bs = v; best = k; } }
      if (best < 0) continue;
      const cx = data[i], cy = data[N + i], w = data[2 * N + i], h = data[3 * N + i];
      const [x0, y0] = back(cx - w / 2, cy - h / 2), [x1, y1] = back(cx + w / 2, cy + h / 2);
      cand.push({ x0, y0, x1, y1, score: bs, cls: best });
    }
    cand.sort((a, b) => b.score - a.score);
    // NMS por classe (grade espacial para não ficar lento com milhares de candidatos)
    const kept = [], cell = Math.max(8, median(cand.map(c => Math.max(c.x1 - c.x0, c.y1 - c.y0))) || 32), grid = new Map();
    const key = (gx, gy) => gx * 100003 + gy;
    const iouOf = (a, b) => {
      const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ix <= 0 || iy <= 0) return 0;
      const I = ix * iy; return I / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - I);
    };
    for (const c of cand) {
      const gx0 = Math.floor(c.x0 / cell) - 1, gx1 = Math.floor(c.x1 / cell) + 1, gy0 = Math.floor(c.y0 / cell) - 1, gy1 = Math.floor(c.y1 / cell) + 1;
      let sup = false;
      for (let gx = gx0; gx <= gx1 && !sup; gx++) for (let gy = gy0; gy <= gy1 && !sup; gy++) {
        const L = grid.get(key(gx, gy)); if (!L) continue;
        for (const k of L) if (k.cls === c.cls && iouOf(k, c) > iou) { sup = true; break; }
      }
      if (sup) continue;
      kept.push(c);
      const gx = Math.floor((c.x0 + c.x1) / 2 / cell), gy = Math.floor((c.y0 + c.y1) / 2 / cell);
      const k = key(gx, gy); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
      if (kept.length >= (opts.maxDet || 1000)) break;
    }
    return kept;
  };

  // Metadados gravados dentro do .onnx (ModelProto.metadata_props, campo 14 do protobuf).
  // A Ultralytics grava 'imgsz' e 'names'; o caderno do Colab grava também 'anotador_conf' e 'anotador_max_det'.
  C.onnxMetadata = function (buf) {
    const td = new TextDecoder(), out = {};
    let i = 0;
    const varint = () => { let r = 0, mul = 1, b; do { b = buf[i++]; r += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80 && i < buf.length); return r; };
    const readKV = (end) => {
      let k = '', v = '';
      while (i < end) {
        const tag = varint(), f = Math.floor(tag / 8), wt = tag & 7;
        if (wt === 2) { const len = varint(), s = td.decode(buf.subarray(i, i + len)); i += len; if (f === 1) k = s; else if (f === 2) v = s; }
        else if (wt === 0) varint(); else if (wt === 5) i += 4; else if (wt === 1) i += 8; else break;
      }
      if (k) out[k] = v;
    };
    while (i < buf.length) {
      const tag = varint(), f = Math.floor(tag / 8), wt = tag & 7;
      if (wt === 0) varint();
      else if (wt === 1) i += 8;
      else if (wt === 5) i += 4;
      else if (wt === 2) { const len = varint(), end = i + len; if (f === 14) readKV(end); i = end; }   // o grafo (campo 7) é pulado inteiro
      else break;
    }
    return out;
  };
  C.modelConfigFromMeta = function (m) {
    const cfg = {};
    const sz = (m.imgsz || '').match(/\d+/); if (sz) cfg.imgsz = +sz[0];
    if (m.names) {
      const names = [], re = /(\d+)\s*:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g; let x;
      while ((x = re.exec(m.names))) names[+x[1]] = (x[2] != null ? x[2] : x[3]).replace(/\\(.)/g, '$1');
      if (names.length) cfg.classes = names;
    }
    if (m.anotador_conf != null && !isNaN(+m.anotador_conf)) cfg.conf = +m.anotador_conf;
    if (m.anotador_max_det != null && !isNaN(+m.anotador_max_det)) cfg.max_det = +m.anotador_max_det;
    // treino em recortes na resolução original (0 = foto inteira) e tamanho da semente no treino (aviso de escala)
    for (const [k, f] of [['anotador_tile', 'tile'], ['anotador_overlap', 'overlap'], ['anotador_seed_px', 'seed_px'], ['anotador_seed_rel', 'seed_rel'], ['anotador_iou', 'iou']])
      if (m[k] != null && !isNaN(+m[k])) cfg[f] = +m[k];
    return cfg;
  };

  // ---------- Área útil (polígono desenhado na bandeja) ----------
  C.pointInPoly = function (x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  // máscara 1 = dentro do polígono (coordenadas já na escala da imagem w×h); varredura por linha
  C.polygonMask = function (poly, w, h) {
    const m = new Uint8Array(w * h);
    if (!poly || poly.length < 3) { m.fill(1); return m; }
    for (let y = 0; y < h; y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > yc) !== (yj > yc)) xs.push(xi + (yc - yi) * (xj - xi) / (yj - yi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = a; x <= b; x++) m[y * w + x] = 1;
      }
    }
    return m;
  };
  // Pinta o que está FORA da área com a cor da bandeja (mediana de uma faixa logo por dentro da borda),
  // para que madeira, borda azul, caderno etc. não virem "sementes" nem atrapalhem a medida do fundo.
  C.fillOutside = function (rgba, w, h, inside) {
    const n = w * h, r = Math.max(2, Math.round(Math.min(w, h) * 0.015));
    const W = w + 1, I = new Int32Array(W * (h + 1));   // soma acumulada de "fora"
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += inside[y * w + x] ? 0 : 1; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
    // faixa logo por dentro da borda da área, dividida em 16 setores ao redor do centro;
    // em cada setor vale a cor mais comum, e a bandeja é a cor que vence em mais setores
    // (sementes encostadas na parede dominam só alguns setores)
    let cx = 0, cy = 0, cn = 0;
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) if (inside[y * w + x]) { cx += x; cy += y; cn++; }
    cx /= cn || 1; cy /= cn || 1;
    const NS = 16, segBins = Array.from({ length: NS }, () => new Map()), sums = new Map();
    const binOf = (r, g, b) => ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const i = y * w + x; if (!inside[i]) continue;
      const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
      const out = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
      if (!out) continue;
      const rr = rgba[i * 4], gg = rgba[i * 4 + 1], bb = rgba[i * 4 + 2], k = binOf(rr, gg, bb);
      const sg = Math.min(NS - 1, Math.floor((Math.atan2(y - cy, x - cx) + Math.PI) / (2 * Math.PI) * NS));
      segBins[sg].set(k, (segBins[sg].get(k) || 0) + 1);
      const t = sums.get(k) || [0, 0, 0, 0]; t[0] += rr; t[1] += gg; t[2] += bb; t[3]++; sums.set(k, t);
    }
    const votes = new Map();
    for (const m of segBins) { let bk = -1, bc = 0; for (const [k, c] of m) if (c > bc) { bc = c; bk = k; } if (bk >= 0) votes.set(bk, (votes.get(bk) || 0) + 1); }
    let win = -1, wv = -1;
    for (const [k, v] of votes) { const tot = sums.get(k)[3]; if (v > wv || (v === wv && tot > sums.get(win)[3])) { wv = v; win = k; } }
    const t = win >= 0 ? sums.get(win) : [255, 255, 255, 1];
    const c = [Math.round(t[0] / t[3]), Math.round(t[1] / t[3]), Math.round(t[2] / t[3])], o = new Uint8ClampedArray(rgba);
    for (let i = 0; i < n; i++) if (!inside[i]) { o[i * 4] = c[0]; o[i * 4 + 1] = c[1]; o[i * 4 + 2] = c[2]; o[i * 4 + 3] = 255; }
    o.trayColor = c;   // cor da bandeja: diz se o fundo é claro ou escuro mesmo com a bandeja quase cheia
    return o;
  };

  // ---------- Máscara colorida por caixa (conferência visual) ----------
  // Cores das caixas: vizinhas (caixas que se tocam ou quase) nunca têm a mesma cor (coloração gulosa).
  C.colorBoxes = function (boxes, ncol) {
    const n = boxes.length, nb = Array.from({ length: n }, () => []);
    const g = boxes.map(b => { const m = 0.15 * Math.max(b.x1 - b.x0, b.y1 - b.y0); return { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m }; });
    // grade para achar vizinhos rápido
    const cell = Math.max(1, ...g.map(b => Math.max(b.x1 - b.x0, b.y1 - b.y0))), grid = new Map();
    g.forEach((b, i) => { for (let gy = Math.floor(b.y0 / cell); gy <= Math.floor(b.y1 / cell); gy++) for (let gx = Math.floor(b.x0 / cell); gx <= Math.floor(b.x1 / cell); gx++) { const k = gx + ',' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(i); } });
    for (const list of grid.values()) for (let a = 0; a < list.length; a++) for (let c = a + 1; c < list.length; c++) {
      const i = list[a], j = list[c], A = g[i], B = g[j];
      if (A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1 && !nb[i].includes(j)) { nb[i].push(j); nb[j].push(i); }
    }
    const order = [...Array(n).keys()].sort((a, b) => nb[b].length - nb[a].length || a - b), col = new Int8Array(n).fill(-1), used = new Int32Array(ncol);
    for (const i of order) {
      const taken = new Set(nb[i].map(j => col[j]));
      let c = -1, best = 1e9;
      for (let k = 0; k < ncol; k++) if (!taken.has(k) && used[k] < best) { best = used[k]; c = k; }   // livre e menos usada
      if (c < 0) c = (i % ncol);
      col[i] = c; used[c]++;
    }
    return col;
  };
  // Pinta cada pixel da máscara com a cor da caixa que o contém (se mais de uma, a de centro mais próximo).
  // Pixel de máscara fora de qualquer caixa = semente/mancha NÃO contada: cinza listrado.
  // boxes em coordenadas da máscara. Devolve { rgba, colors, unassigned (Uint8Array) }.
  // opts.owner: mapa (pixel → id) da detecção; boxes[i].mid = id que a caixa i tinha. Pixel com dono que ainda
  // existe (e dentro da caixa dele) fica com ele; o resto, regra do centro mais próximo.
  C.colorMaskByBoxes = function (mask, w, h, boxes, palette, alpha, opts) {
    alpha = alpha == null ? 235 : alpha;   // quase sólido: por cima do grão amarelo, cor transparente mistura (vermelho ≈ rosa)
    opts = opts || {};
    const best = new Float32Array(w * h).fill(Infinity), owner = new Int32Array(w * h).fill(-1);
    if (opts.owner) {
      const byMid = new Map(); boxes.forEach((b, i) => { if (b.mid != null) byMid.set(b.mid, i); });
      const O = opts.owner;
      for (let p = 0; p < w * h; p++) {
        if (!mask[p] || O[p] < 0) continue;
        const k = byMid.get(O[p]); if (k == null) continue;
        const b = boxes[k], x = p % w, y = (p / w) | 0;
        if (x >= b.x0 - 1 && x <= b.x1 + 1 && y >= b.y0 - 1 && y <= b.y1 + 1) { owner[p] = k; best[p] = -1; }
      }
    }
    boxes.forEach((b, i) => {
      const x0 = Math.max(0, Math.floor(b.x0)), y0 = Math.max(0, Math.floor(b.y0)), x1 = Math.min(w - 1, Math.ceil(b.x1)), y1 = Math.min(h - 1, Math.ceil(b.y1));
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, hw = Math.max(1, (b.x1 - b.x0) / 2), hh = Math.max(1, (b.y1 - b.y0) / 2);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const p = y * w + x; if (!mask[p]) continue;
        const dx = (x + 0.5 - cx) / hw, dy = (y + 0.5 - cy) / hh, d = dx * dx + dy * dy;
        if (d < best[p]) { best[p] = d; owner[p] = i; }
      }
    });
    const colors = C.colorBoxes(boxes, palette.length), rgba = new Uint8ClampedArray(w * h * 4), un = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) {
      if (!mask[p]) continue;
      const o = owner[p], q = p * 4;
      if (o >= 0) {
        // divisa entre duas caixas: linha escura (mostra exatamente onde o grão foi cortado)
        const x = p % w, edge = (x > 0 && owner[p - 1] >= 0 && owner[p - 1] !== o) || (x < w - 1 && owner[p + 1] >= 0 && owner[p + 1] !== o) ||
          (p >= w && owner[p - w] >= 0 && owner[p - w] !== o) || (p + w < w * h && owner[p + w] >= 0 && owner[p + w] !== o);
        if (edge) { rgba[q] = rgba[q + 1] = rgba[q + 2] = 15; rgba[q + 3] = 255; }
        else { const c = palette[colors[o]]; rgba[q] = c[0]; rgba[q + 1] = c[1]; rgba[q + 2] = c[2]; rgba[q + 3] = alpha; }
      }
      else { un[p] = 1; const x = p % w, y = (p / w) | 0, s = ((x + y) >> 2) & 1; rgba[q] = rgba[q + 1] = rgba[q + 2] = s ? 70 : 200; rgba[q + 3] = 200; }
    }
    return { rgba, colors, unassigned: un };
  };

  // ---------- Sobreposição de caixas ----------
  // Fração da MENOR caixa que fica coberta pela outra (0 = separadas, 1 = uma dentro da outra).
  const boxArea = b => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
  C.overlapRatio = function (a, b) {
    const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ix <= 0 || iy <= 0) return 0;
    return ix * iy / Math.max(1e-9, Math.min(boxArea(a), boxArea(b)));
  };
  // true para cada caixa que se sobrepõe a alguma outra acima da tolerância
  C.overlapFlags = function (boxes, tol) {
    const f = boxes.map(() => false);
    const idx = boxes.map((b, i) => i).sort((i, j) => boxes[i].x0 - boxes[j].x0);
    for (let a = 0; a < idx.length; a++) {
      const A = boxes[idx[a]];
      for (let b = a + 1; b < idx.length; b++) {
        const B = boxes[idx[b]];
        if (B.x0 >= A.x1) break;                      // ordenadas por x0: as próximas não encostam mais
        if (C.overlapRatio(A, B) > tol) { f[idx[a]] = true; f[idx[b]] = true; }
      }
    }
    return f;
  };
  // remove a menor de cada par acima da tolerância (maiores primeiro); mantém a ordem original
  C.dedupeBoxes = function (boxes, tol) {
    const order = boxes.map((b, i) => i).sort((i, j) => boxArea(boxes[j]) - boxArea(boxes[i]));
    const kept = [];
    for (const i of order) if (!kept.some(k => C.overlapRatio(boxes[k], boxes[i]) > tol)) kept.push(i);
    return kept.sort((i, j) => i - j).map(i => boxes[i]);
  };

  // ---------- Task 4: exportação ----------
  C.buildYoloLabel = function (boxes, W, H) {
    const f = v => Math.min(1, Math.max(0, v)).toFixed(6);
    return boxes.map(b => {
      const x0 = Math.max(0, Math.min(b.x0, b.x1)), x1 = Math.min(W, Math.max(b.x0, b.x1));
      const y0 = Math.max(0, Math.min(b.y0, b.y1)), y1 = Math.min(H, Math.max(b.y0, b.y1));
      return `${b.cls | 0} ${f((x0 + x1) / 2 / W)} ${f((y0 + y1) / 2 / H)} ${f((x1 - x0) / W)} ${f((y1 - y0) / H)}\n`;
    }).join('');
  };

  C.buildMetadataCsv = function (rows, fields) {
    const esc = v => {
      v = v == null ? '' : String(v);
      return /[",;\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    const lines = [fields.map(esc).join(',')];
    for (const r of rows) lines.push(fields.map(k => esc(r[k])).join(','));
    return '﻿' + lines.join('\r\n') + '\r\n';
  };

  let CRC_T = null;
  C.crc32 = function (bytes) {
    if (!CRC_T) {
      CRC_T = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };

  C.makeZip = function (files) {
    const all = C.makeZipParts(files);
    let total = 0; for (const a of all) total += a.length;
    const out = new Uint8Array(total);
    let o = 0; for (const a of all) { out.set(a, o); o += a.length; }
    return out;
  };

  // Partes do ZIP sem concatenar (para new Blob(partes) sem copiar as fotos de novo)
  C.makeZipParts = function (files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data, crc = C.crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    let cdSize = 0; for (const c of central) cdSize += c.length;
    const eo = new DataView(new ArrayBuffer(22));
    eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, files.length, true); eo.setUint16(10, files.length, true);
    eo.setUint32(12, cdSize, true); eo.setUint32(16, offset, true);
    return parts.concat(central, [new Uint8Array(eo.buffer)]);
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.SeedCore = C;
})(typeof window !== 'undefined' ? window : globalThis);
