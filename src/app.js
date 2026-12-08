/* Seed Counter — interface. Depende de window.SeedCore (core.js). */
(function () {
  'use strict';
  const C = window.SeedCore;
  const $ = id => document.getElementById(id);
  const MAXSIDE = 1600;            // detecção em resolução reduzida
  const STORE_KEY = 'seed-counter-v1';
  // cores das caixas vêm do tema; valores de reserva iguais aos do CSS
  const cssVar = (n, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d; } catch (e) { return d; } };
  const COLORS = { ok: cssVar('--ok', '#5CC48A'), revisar: cssVar('--rev', '#F0B44C'), grupo: cssVar('--grp', '#F0925E'), manual: cssVar('--man', '#2EA3E3') };
  const SEL = '#EE8CC6', OVLC = '#FF4D4D';

  const VIEW_KEY = 'seed-counter-exibicao';
  let V = { boxes: true, dots: false, overlap: true, tol: 50, dotSize: 4 };
  try { Object.assign(V, JSON.parse(localStorage.getItem(VIEW_KEY) || '{}')); } catch (e) { /* sem armazenamento */ }
  const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(V)); } catch (e) { /* ok */ } };
  let OVL = [];   // caixas acima da tolerância de sobreposição (recalculado a cada desenho)

  const S = {
    images: [],      // {key,name,file,w,h,include,boxes,meta,undo,small}
    cur: -1,
    classes: ['semente'],
    curCls: 0,
    fields: ['especie', 'lote', 'observacoes'],
    refs: [],        // {cls, name, f (features, área em px originais), thumb}
    tool: 'select',
    sel: -1,
    view: { s: 1, x: 0, y: 0 },
    bitmap: null, bitmapKey: null,
    mask: null,
  };

  // ---------- utilidades ----------
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms || 2600); }
  function busy(on, msg) { $('busy').classList.toggle('show', on); if (msg) $('busyMsg').textContent = msg; }
  const tick = () => new Promise(r => setTimeout(r, 0));
  // Fotos de iPhone (HEIC/HEIF): Chrome/Edge no Windows não abrem; convertemos para JPG no navegador.
  const isHeic = f => /\.(heic|heif)$/i.test(f.name || '') || /heic|heif/i.test(f.type || '');
  // Decodificador libheif 1.23 (lê fotos de iPhone com iOS 17/18+). Roda na própria página, sem Worker.
  let heifLib = null;
  function getHeif() {
    if (heifLib) return heifLib;
    const g = window.libheif;
    if (!g) throw new Error('leitor de HEIC indisponível');
    heifLib = typeof g === 'function' && !g.HeifDecoder ? g() : g;
    if (!heifLib || !heifLib.HeifDecoder) throw new Error('leitor de HEIC não iniciou');
    return heifLib;
  }
  async function normalizeFile(f) {
    if (!isHeic(f)) return f;
    busy(true, 'Convertendo foto do iPhone (HEIC) para JPG…'); await tick();
    const lib = getHeif();
    const buf = new Uint8Array(await f.arrayBuffer());
    const dec = new lib.HeifDecoder();
    const imgs = dec.decode(buf);
    if (!imgs || !imgs.length) throw new Error('HEIC não reconhecido');
    const img = imgs[0], w = img.get_width(), h = img.get_height();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx2 = c.getContext('2d'), id = ctx2.createImageData(w, h);
    const out = await new Promise((ok, bad) => img.display(id, d => d ? ok(d) : bad(new Error('falha ao decodificar HEIC'))));
    ctx2.putImageData(out, 0, 0);
    imgs.forEach(x => { try { x.free && x.free(); } catch (e) {} });
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) throw new Error('falha ao gerar JPG');
    return new File([blob], f.name.replace(/\.(heic|heif)$/i, '') + '.jpg', { type: 'image/jpeg' });
  }
  const isImageFile = f => (f.type || '').startsWith('image/') || /\.(jpe?g|png|webp|bmp|gif|tiff?|heic|heif)$/i.test(f.name || '');
  async function bitmapOf(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      try { return await createImageBitmap(file); }
      catch (e2) {   // último recurso: <img> (navegadores antigos / formatos que createImageBitmap não lê)
        const url = URL.createObjectURL(file);
        try {
          const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('formato não suportado')); i.src = url; });
          if (img.decode) await img.decode().catch(() => {});
          return await createImageBitmap(img).catch(() => { img.close = () => {}; return img; });
        } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
      }
    }
  }
  const keyOf = f => f.name + '|' + f.size;
  const cur = () => S.images[S.cur];

  window.addEventListener('pagehide', () => { if (save.t) { clearTimeout(save.t); try { localStorage.setItem(STORE_KEY, JSON.stringify(projectJSON())); } catch (e) { /* cheio */ } } });
  function save() {
    clearTimeout(save.t);
    save.t = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(projectJSON())); save.failed = false; }
      catch (e) { if (!save.failed) toast('⚠ Não consegui salvar no navegador — use "Salvar projeto"'); save.failed = true; }
    }, 400);
  }
  const r2 = v => Math.round(v * 100) / 100;
  let savedImgs = {};   // anotações de fotos que ainda não foram carregadas nesta sessão
  function projectJSON() {
    const loaded = {};
    const imgs = S.images.map(im => {
      loaded[im.key] = 1;
      return { key: im.key, name: im.name, w: im.w, h: im.h, include: im.include, meta: im.meta, roi: im.roi || null,
        boxes: im.boxes.map(b => ({ x0: r2(b.x0), y0: r2(b.y0), x1: r2(b.x1), y1: r2(b.y1), cls: b.cls, status: b.status })) };
    });
    Object.keys(savedImgs).forEach(k => { if (!loaded[k]) imgs.push(savedImgs[k]); });
    return {
      version: 1, classes: S.classes, fields: S.fields,
      refs: S.refs.map(r => ({ cls: r.cls, name: r.name, f: r.f, thumb: r.thumb })),
      images: imgs,
    };
  }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { saved = null; }
  function applyProject(p) {
    if (!p) return;
    if (Array.isArray(p.classes) && p.classes.length) S.classes = p.classes;
    if (Array.isArray(p.fields)) S.fields = p.fields;
    if (Array.isArray(p.refs)) S.refs = p.refs;
    (p.images || []).forEach(i => { if (i && i.key) savedImgs[i.key] = i; });
    S.images.forEach(im => { const o = savedImgs[im.key]; if (o) { im.boxes = o.boxes || []; im.meta = o.meta || {}; im.include = o.include !== false; im.roi = o.roi || null; } });
  }
  if (saved) applyProject(saved);

  // ---------- carregar fotos ----------
  async function loadImages(files) {
    files = [...files].filter(isImageFile);
    if (!files.length) return;
    busy(true, 'Lendo fotos…');
    const prev = savedImgs;
    let restored = 0;
    try {
    for (const f0 of files) {
      const key = keyOf(f0);
      if (S.images.some(i => i.key === key)) continue;
      let w = 0, h = 0, f = f0;
      try { f = await normalizeFile(f0); const bm = await bitmapOf(f); w = bm.width; h = bm.height; bm.close && bm.close(); }
      catch (e) { toast('Não consegui abrir ' + f0.name + ' (' + (e && e.message || e) + ')'); continue; }
      const o = prev[key];
      if (o) restored++;
      busy(true, `Lendo fotos ${S.images.length + 1}…`);
      S.images.push({ key, name: f.name, file: f, w, h, include: o ? o.include !== false : true, boxes: o ? o.boxes || [] : [], meta: o ? o.meta || {} : {}, roi: o && o.roi || null, undo: [], small: null });
    }
    } finally { busy(false); }
    if (S.cur < 0 && S.images.length) await openImage(0); else renderList();
    if (restored) toast(restored + ' foto(s) com anotações recuperadas');
    save();
  }

  const SEED_PX = 80, MAXPIX = 9e6;   // semente com pelo menos ~80 px de comprimento; no máximo ~9 MP de análise
  async function getSmall(im, side) {
    if (im.small && (!side || im.small.side === side)) return im.small;
    const bm = await bitmapOf(im.file);
    const f = Math.min(1, (side || MAXSIDE) / Math.max(bm.width, bm.height));
    const w = Math.max(1, Math.round(bm.width * f)), h = Math.max(1, Math.round(bm.height * f));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bm, 0, 0, w, h);
    bm.close && bm.close();
    im.small = { w, h, f, side: side || MAXSIDE, data: ctx.getImageData(0, 0, w, h).data };
    return im.small;
  }

  async function openImage(i) {
    if (i < 0 || i >= S.images.length) return;
    S.images.forEach((im, j) => { if (j !== i && j !== S.cur) im.small = null; }); // libera memória
    S.cur = i; S.sel = -1; S.mask = null; RD.draft = null; RD.hover = null;
    const im = cur();
    if (S.bitmap && S.bitmap.close) S.bitmap.close();
    S.bitmap = await bitmapOf(im.file); S.bitmapKey = im.key;
    $('empty').classList.add('hidden'); $('hud').style.display = ''; updateRoiUi();
    fit(); renderList(); renderMeta(); updateSel(); draw();
    if ($('showMask').checked) ensureMask();
  }

  // ---------- desenho ----------
  const cv = $('cv'), ctx = cv.getContext('2d');
  function resize() {
    const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    draw();
  }
  function fit() {
    const im = cur(); if (!im) return;
    const r = cv.getBoundingClientRect();
    const s = Math.min(r.width / im.w, r.height / im.h) * 0.95;
    S.view = { s, x: (r.width - im.w * s) / 2, y: (r.height - im.h * s) / 2 };
    draw();
  }
  const toImg = (cx, cy) => [(cx - S.view.x) / S.view.s, (cy - S.view.y) / S.view.s];

  function draw() {
    const d = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const im = cur();
    if (!im || !S.bitmap) return;
    ctx.setTransform(d * S.view.s, 0, 0, d * S.view.s, d * S.view.x, d * S.view.y);
    ctx.imageSmoothingEnabled = S.view.s < 2;
    ctx.drawImage(S.bitmap, 0, 0, im.w, im.h);
    const mc = $('showMask').checked ? maskCanvas(im) : null;
    if (mc) ctx.drawImage(mc, 0, 0, im.w, im.h);
    const lw = 1.6 / S.view.s;
    drawRoi(im, lw);
    ctx.font = `600 ${12 / S.view.s}px Barlow, system-ui, sans-serif`;
    OVL = C.overlapFlags(im.boxes, V.tol / 100);
    im.boxes.forEach((b, i) => {
      const col = COLORS[b.status] || COLORS.manual;
      const flagged = V.overlap && OVL[i];
      if (!V.boxes && i !== S.sel && !flagged) return;      // caixas ocultas (sobrepostas e selecionada continuam visíveis)
      ctx.lineWidth = i === S.sel ? lw * 2.2 : flagged ? lw * 1.6 : lw;
      ctx.strokeStyle = i === S.sel ? SEL : flagged ? OVLC : col;
      if (flagged && i !== S.sel) ctx.setLineDash([5 / S.view.s, 3 / S.view.s]);
      ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      ctx.setLineDash([]);
      if (S.classes.length > 1 || i === S.sel) {
        const label = S.classes[b.cls] || '?';
        const tw = ctx.measureText(label).width + 6 / S.view.s;
        ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(b.x0, b.y0 - 15 / S.view.s, tw, 15 / S.view.s);
        ctx.fillStyle = '#0B0B0B'; ctx.fillText(label, b.x0 + 3 / S.view.s, b.y0 - 4 / S.view.s);
      }
      if (i === S.sel) {
        const hs = 7 / S.view.s; ctx.fillStyle = SEL;
        for (const [hx, hy] of corners(b)) ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      }
    });
    if (V.dots) {   // marcador "alvo" no centro de cada caixa: aro vermelho, anel branco, ponto vermelho (tamanho fixo na tela)
      // medidas em pixels de tela: aro e anel branco com no mínimo 1 px para o desenho não sumir quando pequeno
      const Rp = V.dotSize, ringP = Math.max(1, Math.round(0.14 * Rp)), gapP = Math.max(1, Math.round(0.18 * Rp));
      const R = Rp / S.view.s, ring = ringP / S.view.s, inner = Math.max(1, Rp - ringP - gapP) / S.view.s;
      for (const b of im.boxes) {
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        ctx.beginPath(); ctx.arc(cx, cy, R - ring / 2, 0, 2 * Math.PI); ctx.lineWidth = ring; ctx.strokeStyle = '#F00000'; ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, inner, 0, 2 * Math.PI); ctx.fillStyle = '#F00000'; ctx.fill();
      }
    }
    if (drag && drag.mode === 'draw') {
      ctx.setLineDash([6 / S.view.s, 4 / S.view.s]); ctx.strokeStyle = '#fff'; ctx.lineWidth = lw;
      const [x0, y0, x1, y1] = norm(drag.ox, drag.oy, drag.cx, drag.cy);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
    }
    updateHud();
  }
  // área útil: fora dela fica escurecido; com a ferramenta Área, mostra os pontos para ajustar
  function drawRoi(im, lw) {
    const poly = im.roi, editing = S.tool === 'roi';
    if (poly && poly.length >= 3) {
      ctx.beginPath(); ctx.rect(0, 0, im.w, im.h);
      ctx.moveTo(poly[0][0], poly[0][1]); for (const [x, y] of poly.slice(1)) ctx.lineTo(x, y); ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fill('evenodd');
      ctx.beginPath(); ctx.moveTo(poly[0][0], poly[0][1]); for (const [x, y] of poly.slice(1)) ctx.lineTo(x, y); ctx.closePath();
      ctx.lineWidth = lw * 1.6; ctx.strokeStyle = '#FACC15'; ctx.stroke();
      if (editing && !RD.draft) for (const [x, y] of poly) dot(x, y, 6, '#FACC15');
    }
    if (RD.draft) {
      const d = RD.draft;
      ctx.beginPath(); ctx.moveTo(d[0][0], d[0][1]); for (const [x, y] of d.slice(1)) ctx.lineTo(x, y);
      if (RD.hover) ctx.lineTo(RD.hover[0], RD.hover[1]);
      ctx.lineWidth = lw * 1.6; ctx.strokeStyle = '#FACC15'; ctx.setLineDash([6 / S.view.s, 4 / S.view.s]); ctx.stroke(); ctx.setLineDash([]);
      d.forEach(([x, y], k) => dot(x, y, k === 0 ? 8 : 5, k === 0 ? '#FFFFFF' : '#FACC15'));
    }
  }
  function dot(x, y, rp, fill) {
    ctx.beginPath(); ctx.arc(x, y, rp / S.view.s, 0, 2 * Math.PI); ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 1.5 / S.view.s; ctx.strokeStyle = '#0B0B0B'; ctx.stroke();
  }
  const corners = b => [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]];
  const norm = (a, b, c, d) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];

  function updateHud() {
    const im = cur(); if (!im) return;
    $('hudCount').textContent = im.boxes.length;
    const rev = im.boxes.filter(b => b.status === 'revisar').length;
    const ov = OVL.filter(Boolean).length;
    const est = im.estimate && im.boxes.length && Math.abs(im.estimate - im.boxes.length) / im.estimate > 0.08 ? ` · área sugere ~${im.estimate}` : '';
    $('hudInfo').textContent = `${S.cur + 1}/${S.images.length} · ${im.name}` + (rev ? ` · ${rev} p/ revisar` : '') + (V.overlap && ov ? ` · ${ov} sobrepostas` : '') + est;
    if ($('ovlCount')) $('ovlCount').textContent = ov ? `${ov} caixas nesta foto passam da tolerância.` : 'Nenhuma caixa passa da tolerância nesta foto.';
  }

  // ---------- lista ----------
  function renderList() {
    const L = $('list'); L.innerHTML = '';
    S.images.forEach((im, i) => {
      const d = document.createElement('div');
      d.className = 'item' + (i === S.cur ? ' cur' : '') + (im.include ? '' : ' off');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = im.include; cb.title = 'Incluir no banco';
      cb.onclick = e => { e.stopPropagation(); im.include = cb.checked; renderList(); save(); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = im.name; nm.title = im.name;
      const ct = document.createElement('span'); ct.className = 'ct'; ct.textContent = im.boxes.length;
      d.append(cb, nm, ct); d.onclick = () => openImage(i);
      L.appendChild(d);
    });
    if (!S.images.length) L.innerHTML = '<div class="empty-list">As fotos carregadas aparecem aqui.</div>';
    const inc = S.images.filter(i => i.include);
    $('listSummary').textContent = S.images.length
      ? `${inc.length} de ${S.images.length} incluídas · ${inc.reduce((a, i) => a + i.boxes.length, 0)} sementes anotadas`
      : 'Nenhuma foto carregada.';
    const c = L.querySelector('.cur'); if (c) c.scrollIntoView({ block: 'nearest' });
  }

  // ---------- edição ----------
  function pushUndo() { const im = cur(); if (!im) return; im.undo.push(JSON.stringify(im.boxes)); if (im.undo.length > 60) im.undo.shift(); }
  function undo() { const im = cur(); if (!im || !im.undo.length) return; im.boxes = JSON.parse(im.undo.pop()); S.sel = -1; changed(); }
  function changed() { renderList(); updateSel(); draw(); save(); }
  function hitBox(x, y) {
    const im = cur(); let best = -1, ba = Infinity;
    im.boxes.forEach((b, i) => { if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) { const a = (b.x1 - b.x0) * (b.y1 - b.y0); if (a < ba) { ba = a; best = i; } } });
    return best;
  }
  function hitHandle(x, y, touch) {
    if (S.sel < 0) return -1;
    const b = cur().boxes[S.sel], r = (touch ? 22 : 8) / S.view.s;
    return corners(b).findIndex(([hx, hy]) => Math.abs(hx - x) < r && Math.abs(hy - y) < r);
  }
  function updateSel() {
    const im = cur(), show = im && S.sel >= 0 && im.boxes[S.sel];
    $('selBox').style.display = show ? '' : 'none';
    if (show) { fillClsSelect($('selCls')); $('selCls').value = im.boxes[S.sel].cls; fillClsSelect($('mSelCls')); $('mSelCls').value = im.boxes[S.sel].cls; }
    $('mSel').toggleAttribute('hidden-sel', !show);
  }

  // mouse (PC) e toque (celular) pelo mesmo caminho: eventos de ponteiro.
  // Toque: 1 dedo arrasta a foto (ou move/redimensiona a caixa tocada; na ferramenta Caixa, desenha),
  // toque rápido seleciona / usa a varinha, 2 dedos = pinça para zoom.
  let drag = null, spaceDown = false, pend = null, pinch = null, swallow = false;
  const RD = { draft: null, hover: null };   // desenho da área útil
  function roiVertexAt(x, y, touch) {
    const im = cur(); if (!im || !im.roi) return -1;
    const tol = (touch ? 22 : 10) / S.view.s;
    let best = -1, bd = tol;
    im.roi.forEach(([px, py], k) => { const dd = Math.hypot(px - x, py - y); if (dd <= bd) { bd = dd; best = k; } });
    return best;
  }
  function roiClick(x, y, touch) {
    const im = cur(); if (!im) return;
    x = Math.max(0, Math.min(im.w, x)); y = Math.max(0, Math.min(im.h, y));
    if (RD.draft) {
      const [fx, fy] = RD.draft[0], tol = (touch ? 22 : 12) / S.view.s;
      if (RD.draft.length >= 3 && Math.hypot(fx - x, fy - y) <= tol) return roiClose();
      const last = RD.draft[RD.draft.length - 1];
      if (Math.hypot(last[0] - x, last[1] - y) > 2 / S.view.s) RD.draft.push([x, y]);
    } else RD.draft = [[x, y]];
    draw(); updateRoiUi();
  }
  function roiClose() {
    const im = cur(); if (!im || !RD.draft || RD.draft.length < 3) return toast('A área precisa de pelo menos 3 pontos');
    im.roi = RD.draft.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    RD.draft = null; RD.hover = null; S.mask = null;
    const out = im.boxes.filter(b => !C.pointInPoly((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, im.roi)).length;
    if (out) { pushUndo(); im.boxes = im.boxes.filter(b => C.pointInPoly((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, im.roi)); S.sel = -1; }
    setTool('select'); changed(); updateRoiUi();
    if ($('showMask').checked) ensureMask();
    toast('Área definida — só conta o que está dentro' + (out ? ` · ${out} caixa(s) de fora apagada(s) (Ctrl+Z desfaz)` : ''));
  }
  function roiCancel() { RD.draft = null; RD.hover = null; draw(); updateRoiUi(); }
  function updateRoiUi() {
    const im = cur(), el = $('roiInfo'); if (!el) return;
    el.textContent = RD.draft ? `Desenhando: ${RD.draft.length} ponto(s). Feche clicando no primeiro ponto, com duplo clique ou Enter. Esc cancela.`
      : im && im.roi ? `Área definida (${im.roi.length} pontos). Só conta o que está dentro. Com a ferramenta Área, arraste os pontos para ajustar.`
      : 'Sem área: a foto inteira é analisada.';
    $('btnRoiAll').disabled = !(im && im.roi); $('btnRoiDel').disabled = !(im && im.roi);
  }
  cv.addEventListener('dblclick', e => {
    if (S.tool !== 'roi' || !RD.draft) return;
    // o duplo clique também gerou cliques: tira pontos repetidos no fim
    while (RD.draft.length > 3) { const a = RD.draft[RD.draft.length - 1], b = RD.draft[RD.draft.length - 2]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 8 / S.view.s) RD.draft.pop(); else break; }
    roiClose();
  });
  const ptrs = new Map();
  cv.style.touchAction = 'none';
  cv.addEventListener('contextmenu', e => e.preventDefault());
  const posOf = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const isTouch = e => e.pointerType === 'touch';
  function cancelDrag() {
    const im = cur();
    if (drag && (drag.mode === 'move' || drag.mode === 'resize') && im && im.boxes[S.sel]) { Object.assign(im.boxes[S.sel], drag.b0); im.undo.pop(); }
    drag = null; pend = null; draw();
  }
  function startDrag(x, y, cx, cy, touch) {
    const im = cur();
    if (S.tool === 'box') { drag = { mode: 'draw', ox: x, oy: y, cx: x, cy: y }; return; }
    if (S.tool === 'wand') { if (touch) drag = { mode: 'pan', sx: cx, sy: cy, vx: S.view.x, vy: S.view.y }; return; }
    if (S.tool === 'roi') {
      const k = RD.draft ? -1 : roiVertexAt(x, y, touch);
      drag = k >= 0 ? { mode: 'roiv', k } : { mode: 'pan', sx: cx, sy: cy, vx: S.view.x, vy: S.view.y }; return;
    }
    const h = hitHandle(x, y, touch);
    if (h >= 0) { pushUndo(); drag = { mode: 'resize', h, b0: Object.assign({}, im.boxes[S.sel]) }; return; }
    const i = hitBox(x, y);
    if (i >= 0) { S.sel = i; updateSel(); pushUndo(); drag = { mode: 'move', ox: x, oy: y, b0: Object.assign({}, im.boxes[i]), moved: false }; draw(); return; }
    if (touch) { drag = { mode: 'pan', sx: cx, sy: cy, vx: S.view.x, vy: S.view.y }; return; }
    S.sel = -1; updateSel(); draw();
  }
  cv.addEventListener('pointerdown', async e => {
    const im = cur(); if (!im) return;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* ok */ }
    const [cx, cy] = posOf(e);
    ptrs.set(e.pointerId, [cx, cy]);
    if (ptrs.size === 2) {   // pinça: cancela o que o primeiro dedo começou
      cancelDrag();
      const [a, b] = [...ptrs.values()];
      pinch = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, s0: S.view.s, m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], vx: S.view.x, vy: S.view.y };
      swallow = true; return;
    }
    if (ptrs.size > 2 || swallow) return;
    const [x, y] = toImg(cx, cy);
    if (e.button === 2 || e.button === 1 || spaceDown) { drag = { mode: 'pan', sx: cx, sy: cy, vx: S.view.x, vy: S.view.y }; return; }
    if (isTouch(e)) {
      // alça de caixa selecionada responde na hora; o resto espera para saber se é toque ou arrasto
      if (S.tool === 'select' && hitHandle(x, y, true) >= 0) { startDrag(x, y, cx, cy, true); return; }
      if (S.tool === 'roi' && !RD.draft && roiVertexAt(x, y, true) >= 0) { startDrag(x, y, cx, cy, true); return; }
      pend = { x, y, cx, cy }; return;
    }
    if (S.tool === 'roi') {
      const k = RD.draft ? -1 : roiVertexAt(x, y, false);
      if (k >= 0) drag = { mode: 'roiv', k }; else roiClick(x, y, false);
      return;
    }
    if (S.tool === 'wand') { await wandAt(x, y); return; }
    if (S.tool === 'box') { drag = { mode: 'draw', ox: x, oy: y, cx: x, cy: y }; return; }
    const h = hitHandle(x, y);
    if (h >= 0) { pushUndo(); drag = { mode: 'resize', h, b0: Object.assign({}, im.boxes[S.sel]) }; return; }
    const i = hitBox(x, y);
    S.sel = i; updateSel(); draw();
    if (i >= 0) { pushUndo(); const b = im.boxes[i]; drag = { mode: 'move', ox: x, oy: y, b0: Object.assign({}, b), moved: false }; }
  });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const [cx, cy] = posOf(e); ptrs.set(e.pointerId, [cx, cy]);
    if (pinch) {
      if (ptrs.size < 2) return;
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const s = Math.min(40, Math.max(0.02, pinch.s0 * d / pinch.d0)), k = s / pinch.s0;
      S.view.s = s; S.view.x = m[0] - (pinch.m0[0] - pinch.vx) * k; S.view.y = m[1] - (pinch.m0[1] - pinch.vy) * k;
      draw(); return;
    }
    if (S.tool === 'roi' && RD.draft && !drag) { RD.hover = toImg(cx, cy); if (!pend) { draw(); return; } }
    if (pend) {
      if (Math.hypot(cx - pend.cx, cy - pend.cy) < 9) return;
      const p0 = pend; pend = null; startDrag(p0.x, p0.y, p0.cx, p0.cy, true);
    }
    if (!drag) return;
    const [x, y] = toImg(cx, cy), im = cur();
    if (drag.mode === 'pan') { S.view.x = drag.vx + cx - drag.sx; S.view.y = drag.vy + cy - drag.sy; }
    else if (drag.mode === 'roiv') { im.roi[drag.k] = [Math.max(0, Math.min(im.w, x)), Math.max(0, Math.min(im.h, y))]; }
    else if (drag.mode === 'draw') { drag.cx = x; drag.cy = y; }
    else if (drag.mode === 'move') {
      const b = im.boxes[S.sel], dx = x - drag.ox, dy = y - drag.oy;
      b.x0 = drag.b0.x0 + dx; b.x1 = drag.b0.x1 + dx; b.y0 = drag.b0.y0 + dy; b.y1 = drag.b0.y1 + dy; drag.moved = true;
    } else if (drag.mode === 'resize') {
      const b = im.boxes[S.sel];
      if (drag.h === 0 || drag.h === 2) b.x0 = x; else b.x1 = x;
      if (drag.h === 0 || drag.h === 1) b.y0 = y; else b.y1 = y;
    }
    draw();
  });
  async function pointerEnd(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pinch || swallow) { if (ptrs.size < 2) pinch = null; if (!ptrs.size) swallow = false; return; }
    const im = cur();
    if (pend) {   // toque rápido
      const p0 = pend; pend = null;
      if (e.type === 'pointercancel' || !im) return;
      if (S.tool === 'wand') { await wandAt(p0.x, p0.y); return; }
      if (S.tool === 'roi') { roiClick(p0.x, p0.y, true); return; }
      if (S.tool === 'select') { S.sel = hitBox(p0.x, p0.y); updateSel(); draw(); }
      return;
    }
    if (!drag) return;
    const d = drag; drag = null;
    if (d.mode === 'roiv') { save(); draw(); return; }
    if (d.mode === 'draw') {
      const [x0, y0, x1, y1] = norm(d.ox, d.oy, d.cx, d.cy);
      if (x1 - x0 > 2 && y1 - y0 > 2) { pushUndo(); im.boxes.push(clampBox({ x0, y0, x1, y1, cls: S.curCls, status: 'manual' }, im)); S.sel = im.boxes.length - 1; updateSel(); }
      changed();
    } else if (d.mode === 'resize' || d.mode === 'move') {
      const b = im.boxes[S.sel];
      const [x0, y0, x1, y1] = norm(b.x0, b.y0, b.x1, b.y1);
      Object.assign(b, clampBox({ x0, y0, x1, y1 }, im));
      if (d.mode === 'move' && !d.moved) im.undo.pop();
      else if (b.status === 'revisar') b.status = 'ok';
      changed();
    } else draw();
  }
  cv.addEventListener('pointerup', pointerEnd);
  cv.addEventListener('pointercancel', pointerEnd);
  cv.addEventListener('wheel', e => {
    e.preventDefault(); if (!cur()) return;
    const r = cv.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
    const k = Math.exp(-e.deltaY * 0.0015), s = Math.min(40, Math.max(0.02, S.view.s * k)), kk = s / S.view.s;
    S.view.x = cx - (cx - S.view.x) * kk; S.view.y = cy - (cy - S.view.y) * kk; S.view.s = s; draw();
  }, { passive: false });
  function clampBox(b, im) {
    b.x0 = Math.max(0, Math.min(im.w, b.x0)); b.x1 = Math.max(0, Math.min(im.w, b.x1));
    b.y0 = Math.max(0, Math.min(im.h, b.y0)); b.y1 = Math.max(0, Math.min(im.h, b.y1));
    return b;
  }

  // ---------- varinha ----------
  async function wandAt(x, y) {
    const im = cur(), sm = await getSmall(im);
    const blob = C.magicWand(sm.data, sm.w, sm.h, x * sm.f, y * sm.f, +$('wandTol').value);
    if (!blob) return;
    if (blob.area > sm.w * sm.h * 0.4) { toast('A seleção pegou o fundo — diminua a tolerância ou clique na semente'); return; }
    const inv = 1 / sm.f;
    pushUndo();
    im.boxes.push({ x0: blob.x0 * inv, y0: blob.y0 * inv, x1: blob.x1 * inv, y1: blob.y1 * inv, cls: S.curCls, status: 'manual' });
    S.sel = im.boxes.length - 1; changed();
  }

  // ---------- detecção ----------
  function scaledRefs(f) {
    const byCls = {};
    S.refs.forEach(r => { (byCls[r.cls] = byCls[r.cls] || { label: r.cls, views: [] }).views.push(Object.assign({}, r.f, { area: r.f.area * f * f })); });
    return Object.values(byCls);
  }
  function segmentSmall(sm, fillAll) {
    const opts = { flatten: $('flatten').checked, polarity: $('polarity').value === 'auto' ? 'auto' : $('polarity').value, fillAll };
    // com área útil: o fundo é a cor da bandeja medida na borda de dentro (vale mesmo com a bandeja quase cheia)
    if (opts.polarity === 'auto' && sm.trayColor) {
      const [r, g, b] = sm.trayColor, Y = (r * 299 + g * 587 + b * 114) / 1000;
      opts.polarity = Y < 110 ? 'dark' : 'light';
    }
    if (!$('thrAuto').checked) opts.threshold = +$('thr').value;
    const r = C.segmentSeeds(sm.data, sm.w, sm.h, opts);
    if ($('thrAuto').checked) $('thrV').textContent = 'auto (' + Math.round(r.thr) + ')';
    sm.seedLen = r.L; sm.colored = r.colored;
    return r.mask;
  }

  // ---------- modelo YOLO treinado (ONNX Runtime Web embutido) ----------
  const MODEL = { session: null, cfg: null, name: '' };
  async function getOrt() {
    if (!window.ort) await new Promise((ok, bad) => {
      const t = setTimeout(() => bad(new Error('motor do YOLO não carregou')), 15000);
      window.addEventListener('ort-pronto', () => { clearTimeout(t); ok(); }, { once: true });
    });
    const ort = window.ort;
    if (!ort.env.wasm.wasmBinary) {
      // binário WebAssembly vem comprimido dentro do arquivo: descomprime só agora
      const b64 = window.__ORT_WASM_GZ, bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const buf = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      ort.env.wasm.wasmBinary = buf; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
    }
    return ort;
  }
  async function loadModelFiles(files) {
    files = [...files];
    const onnx = files.find(f => /\.onnx$/i.test(f.name)), js = files.find(f => /\.json$/i.test(f.name));
    const msg = $('modelMsg'); msg.style.display = 'none';
    if (!onnx) {
      const pt = files.find(f => /\.pt$/i.test(f.name));
      msg.innerHTML = pt
        ? '<b>Esse é o arquivo .pt</b>, o formato do Python — ele não roda no navegador. Na mesma pasta do Drive (<b>Treinos_YOLO/&lt;projeto&gt;</b>) está a versão universal: escolha <b>modelo_sementes.onnx</b>.'
        : 'Escolha o arquivo <b>.onnx</b> do modelo.';
      msg.style.display = ''; return;
    }
    busy(true, 'Carregando o modelo treinado…'); await tick();
    try {
      const ort = await getOrt();
      // configuração vem de DENTRO do .onnx (metadados padrão); um .json antigo, se vier junto, ainda é aceito
      const bytes = new Uint8Array(await onnx.arrayBuffer());
      const cfg = Object.assign({}, C.modelConfigFromMeta(C.onnxMetadata(bytes)), js ? JSON.parse(await js.text()) : {});
      const { session, ep } = await createSession(ort, bytes);
      MODEL.ep = ep;
      let sz = +cfg.imgsz || 0;
      try { const md = session.inputMetadata && session.inputMetadata[0]; if (!sz && md && md.shape) sz = +md.shape[2] || 0; } catch (e) { /* sem metadados */ }
      cfg.imgsz = sz || 640; cfg.conf = cfg.conf != null ? +cfg.conf : 0.25; cfg.max_det = +cfg.max_det || 1000;
      cfg.classes = Array.isArray(cfg.classes) && cfg.classes.length ? cfg.classes : ['semente'];
      MODEL.session = session; MODEL.cfg = cfg; MODEL.name = onnx.name;
      cfg.classes.forEach(c => { if (!S.classes.includes(c)) S.classes.push(c); });
      renderClasses();
      $('modelConf').value = Math.round(cfg.conf * 100); $('modelConfV').textContent = Math.round(cfg.conf * 100) + '%';
      $('modelOn').style.display = 'flex';
      $('modelInfo').innerHTML = '';
      const b = document.createElement('b'); b.textContent = onnx.name;
      $('modelInfo').append('✅ ', b, ` · ${cfg.tile ? `recortes de ${cfg.tile}px na resolução original` : cfg.imgsz + 'px'} · ${ep === 'webgpu' ? 'placa de vídeo' : 'processador'} · classes: ${cfg.classes.join(', ')}` + (cfg.modelo_base ? ` · base ${cfg.modelo_base}` : '') + (cfg.conf != null && (js || cfg.conf !== 0.25) ? ` · certeza calibrada ${Math.round(cfg.conf * 100)}%` : ''));
      toast('Modelo carregado — use o botão roxo SELECIONAR COM MODELO');
    } catch (e) { toast('Não consegui carregar o modelo: ' + (e && e.message || e)); }
    finally { busy(false); }
  }
  // placa de vídeo (WebGPU) quando o computador tem; senão, processador. Um teste rápido confirma antes de usar.
  async function createSession(ort, bytes) {
    if (navigator.gpu) {
      try {
        const ad = await navigator.gpu.requestAdapter();
        if (ad) {
          const s = await ort.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
          const md = s.inputMetadata && s.inputMetadata[0], sh = md && md.shape, n = (sh && +sh[2] > 0) ? +sh[2] : 640;
          await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * n * n), [1, 3, n, n]) });
          return { session: s, ep: 'webgpu' };
        }
      } catch (e) { console.warn('WebGPU indisponível, usando o processador:', e); }
    }
    return { session: await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }), ep: 'wasm' };
  }
  // roda o modelo numa imagem RGBA (foto ou quadro da câmera) → caixas em pixels da imagem
  let modelBusy = Promise.resolve();
  async function runOnce(rgba, w, h, conf) {
    const cfg = MODEL.cfg, Sz = cfg.imgsz;
    const L = C.letterboxImage(rgba, w, h, Sz);   // redução igual à do OpenCV (a mesma do treino)
    const input = new window.ort.Tensor('float32', C.toCHW(L.data, Sz), [1, 3, Sz, Sz]);
    const out = await MODEL.session.run({ [MODEL.session.inputNames[0]]: input });
    const o = out[MODEL.session.outputNames[0]];
    // supressão de caixas sobrepostas: o valor do treino (gravado no .onnx pelo caderno); modelos antigos: 0,7
    return C.decodeYolo(o.data, o.dims, { conf, iou: cfg.iou || 0.7, lb: L.lb, maxDet: cfg.max_det });
  }
  // modelo treinado em recortes: a foto é analisada em pedaços na resolução ORIGINAL (mesma regra do Colab)
  async function runTiled(rgba, w, h, conf, bounds, onTile) {
    const cfg = MODEL.cfg, T = cfg.tile, dets = [];
    const b = bounds || { X0: 0, Y0: 0, X1: w, Y1: h };
    const plan = C.tilePlan(b, T, cfg.overlap || Math.round(T * 0.2));
    for (let k = 0; k < plan.length; k++) {
      const t = plan[k];
      if (onTile) await onTile(k, plan.length);
      for (const d of await runOnce(C.cropRGBA(rgba, w, t.x, t.y, t.w, t.h), t.w, t.h, conf)) {
        const g = { x0: d.x0 + t.x, y0: d.y0 + t.y, x1: d.x1 + t.x, y1: d.y1 + t.y, score: d.score, cls: d.cls };
        g.edge = C.tileEdge(g, t, b); dets.push(g);
      }
    }
    return C.mergeTiles(dets);
  }
  function runModel(rgba, w, h, conf, opts) {
    opts = opts || {};
    const job = modelBusy.then(() => MODEL.cfg.tile ? runTiled(rgba, w, h, conf, opts.bounds, opts.onTile) : runOnce(rgba, w, h, conf));
    modelBusy = job.catch(() => {});   // uma execução por vez
    return job;
  }
  function boxesFromDets(dets, im, conf) {
    const cfg = MODEL.cfg;
    return dets.map(d => {
      const name = cfg.classes[d.cls] || cfg.classes[0], cls = Math.max(0, S.classes.indexOf(name));
      return clampBox({ x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1, cls, status: d.score >= conf + 0.15 ? 'ok' : 'revisar', score: +d.score.toFixed(3) }, im);
    });
  }
  async function detectWithModel(im) {
    // foto em resolução original
    const bm = await bitmapOf(im.file);
    const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(bm, 0, 0);
    const full = cx.getImageData(0, 0, bm.width, bm.height).data; bm.close && bm.close();
    const w = c.width, h = c.height; c.width = c.height = 1;   // libera memória
    const conf = +$('modelConf').value / 100;
    // com área útil, só os recortes que cobrem o retângulo dela
    let bounds = null;
    if (im.roi && im.roi.length >= 3) {
      const xs = im.roi.map(p => p[0]), ys = im.roi.map(p => p[1]);
      bounds = { X0: Math.max(0, Math.floor(Math.min(...xs))), Y0: Math.max(0, Math.floor(Math.min(...ys))), X1: Math.min(w, Math.ceil(Math.max(...xs))), Y1: Math.min(h, Math.ceil(Math.max(...ys))) };
      if (bounds.X1 - bounds.X0 < 8 || bounds.Y1 - bounds.Y0 < 8) bounds = null;   // área fora da foto: usa a foto inteira
    }
    const onTile = MODEL.cfg.tile ? async (k, n) => { busy(true, `Modelo em recortes na resolução original: ${k + 1} de ${n}…`); await tick(); } : null;
    const dets = await runModel(full, w, h, conf, { bounds, onTile });
    const boxes = boxesFromDets(dets, im, conf).filter(b => inRoi(im, b));
    im.boxes = im.boxes.filter(b => b.status === 'manual').concat(boxes);
    im.estimate = 0;
    const sr = C.scaleRatio(dets, w, h, MODEL.cfg);
    im.scaleWarn = sr && (sr < 0.65 || sr > 1.55) ? sr : null;
    return { n: boxes.length, rej: 0, scale: im.scaleWarn };
  }
  // ---------- contagem ao vivo pela webcam ----------
  const LV = { on: false, paused: false, stream: null, last: null, hist: [], frame: null, ms: 0 };
  const liveMsg = t => { const m = $('liveMsg'); m.innerHTML = t || ''; m.style.display = t ? '' : 'none'; };
  async function liveStart(deviceId) {
    if (LV.stream) LV.stream.getTracks().forEach(t => t.stop());
    LV.stream = null; LV.last = null; LV.hist = []; drawLive();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return liveMsg('Este navegador não deu acesso à câmera. Abra o <b>arquivo seed-counter.html</b> no Chrome ou Edge.');
    }
    liveMsg('Abrindo a câmera… se o navegador perguntar, clique em <b>Permitir</b>.');
    try {
      LV.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: Object.assign({ width: { ideal: 1920 }, height: { ideal: 1080 } }, deviceId ? { deviceId: { exact: deviceId } } : (matchMedia('(pointer:coarse)').matches ? { facingMode: { ideal: 'environment' } } : {})) });
    } catch (e) {
      const n = e && e.name;
      const emb = window.top !== window;
      liveMsg((n === 'NotFoundError' || n === 'OverconstrainedError' ? 'Nenhuma câmera encontrada. Confira se a webcam está conectada.'
        : n === 'NotReadableError' ? 'A câmera está sendo usada por outro programa (Teams, Zoom…). Feche-o e tente de novo.'
        : (emb ? 'A câmera foi bloqueada nesta página. Use o <b>arquivo seed-counter.html</b> baixado (abra no Chrome ou Edge) — nele a câmera funciona.'
               : 'A câmera foi bloqueada. Clique no ícone de câmera na barra de endereço, escolha <b>Permitir</b> e clique em <b>Tentar de novo</b>.'))
        + `<br><button class="btn ghost" id="liveRetry">Tentar de novo</button>`);
      $('liveRetry').onclick = () => liveStart($('liveCam').value);
      return;
    }
    const v = $('liveVideo'); v.srcObject = LV.stream; await v.play().catch(() => {});
    liveMsg('');
    try {   // lista de câmeras (os nomes só aparecem depois da permissão)
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const cur = LV.stream.getVideoTracks()[0].getSettings().deviceId, sel = $('liveCam'); sel.innerHTML = '';
      cams.forEach((d, i) => { const o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || 'Câmera ' + (i + 1); o.selected = d.deviceId === cur; sel.append(o); });
      sel.style.display = cams.length > 1 ? '' : 'none';
    } catch (e) { /* sem lista */ }
    if (!LV.loop) LV.loop = liveLoop().finally(() => { LV.loop = null; });
  }
  function grabFrame() {
    const v = $('liveVideo'), w = v.videoWidth, h = v.videoHeight;
    if (!w || !h) return null;
    const c = LV.canvas || (LV.canvas = document.createElement('canvas'));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(v, 0, 0, w, h);
    return { w, h, data: cx.getImageData(0, 0, w, h).data };
  }
  async function analyzeLive() {
    const f = grabFrame(); if (!f) return null;
    const conf = +$('modelConf').value / 100, t = performance.now();
    const dets = await runModel(f.data, f.w, f.h, conf);
    LV.ms = performance.now() - t; LV.frame = f;
    const sr = C.scaleRatio(dets, f.w, f.h, MODEL.cfg); LV.scale = sr && (sr < 0.65 || sr > 1.55) ? sr : null;
    LV.last = { dets, w: f.w, h: f.h, conf };
    LV.hist.push(dets.length); if (LV.hist.length > 5) LV.hist.shift();
    drawLive(); return LV.last;
  }
  async function liveLoop() {
    while (LV.on) {
      const v = $('liveVideo');
      if (LV.paused || !LV.stream || v.readyState < 2) { await new Promise(r => setTimeout(r, 120)); continue; }
      try { await analyzeLive(); } catch (e) { liveMsg('Erro ao analisar: ' + (e && e.message || e)); LV.paused = true; }
      // no processador o quadro trava a tela enquanto roda: uma pausa curta deixa os botões responderem
      await new Promise(r => setTimeout(r, MODEL.ep === 'webgpu' ? 0 : 350));
    }
  }
  function drawLive() {
    const cv = $('liveOver'), st = cv.parentElement, W = st.clientWidth, H = st.clientHeight, dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const cx = cv.getContext('2d'); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    const r = LV.last;
    $('liveN').textContent = r ? r.dets.length : '–';
    const avg = LV.hist.length ? Math.round(LV.hist.reduce((a, b) => a + b, 0) / LV.hist.length) : null;
    $('liveAvg').textContent = avg != null && LV.hist.length > 1 ? `média dos últimos ${LV.hist.length} quadros: ${avg}` : '';
    $('liveSpeed').textContent = r ? `${(LV.ms / 1000).toFixed(LV.ms < 1000 ? 2 : 1).replace('.', ',')} s por quadro · ${MODEL.ep === 'webgpu' ? 'placa de vídeo' : 'processador'}${MODEL.cfg.tile ? ' · recortes' : ''}` + (LV.scale ? ` · ⚠️ sementes ${LV.scale > 1 ? 'maiores' : 'menores'} que no treino: ajuste a distância da câmera` : '') : '';
    if (!r) return;
    // vídeo em "contain": mesma conta para posicionar as caixas
    const s = Math.min(W / r.w, H / r.h), ox = (W - r.w * s) / 2, oy = (H - r.h * s) / 2;
    const showBox = V.boxes !== false;
    for (const d of r.dets) {
      const x0 = ox + d.x0 * s, y0 = oy + d.y0 * s, x1 = ox + d.x1 * s, y1 = oy + d.y1 * s;
      const sure = d.score >= r.conf + 0.15;
      if (showBox) { cx.lineWidth = 2; cx.strokeStyle = sure ? '#22c55e' : '#f59e0b'; cx.strokeRect(x0, y0, x1 - x0, y1 - y0); }
      const R = Math.max(3, Math.min(9, Math.min(x1 - x0, y1 - y0) * 0.18)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      cx.beginPath(); cx.arc(mx, my, R, 0, 7); cx.fillStyle = '#E11D2E'; cx.fill();
      cx.beginPath(); cx.arc(mx, my, R * 0.66, 0, 7); cx.fillStyle = '#fff'; cx.fill();
      cx.beginPath(); cx.arc(mx, my, R * 0.33, 0, 7); cx.fillStyle = '#E11D2E'; cx.fill();
    }
  }
  async function liveOpen() {
    if (!MODEL.session) return toast('Insira o modelo treinado primeiro');
    LV.on = true; LV.paused = false; setLivePaused(false);
    $('live').classList.add('show'); $('liveConf').value = $('modelConf').value; $('liveConfV').textContent = $('modelConf').value + '%';
    await liveStart();
  }
  function liveClose() {
    LV.on = false; $('live').classList.remove('show');
    if (LV.stream) LV.stream.getTracks().forEach(t => t.stop());
    LV.stream = null; $('liveVideo').srcObject = null; LV.last = null; LV.hist = [];
  }
  function setLivePaused(p) {
    LV.paused = p; const v = $('liveVideo');
    if (p) v.pause(); else v.play().catch(() => {});
    $('livePause').innerHTML = p ? '▶ Continuar' : '❚❚ Congelar';
    $('live').classList.toggle('paused', p);
  }
  async function liveSnap() {
    if (!LV.stream) return;
    const wasPaused = LV.paused; setLivePaused(true);
    await modelBusy;
    const r = await analyzeLive();   // analisa exatamente o quadro congelado
    if (!r) { if (!wasPaused) setLivePaused(false); return; }
    const blob = await new Promise(ok => LV.canvas.toBlob(ok, 'image/jpeg', 0.95));
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const name = `webcam_${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}.jpg`;
    const file = new File([blob], name, { type: 'image/jpeg', lastModified: d.getTime() });
    await loadImages([file]);
    const im = S.images.find(i => i.name === name);
    if (im) {
      im.boxes = boxesFromDets(r.dets, im, r.conf); save(); renderList();
      if (S.images[S.cur] === im) draw();
    }
    toast(`Foto adicionada à lista com ${r.dets.length} caixas — revise depois para treinar de novo`);
    if (!wasPaused) setLivePaused(false);
  }
  $('btnLive').onclick = liveOpen;
  $('liveClose').onclick = liveClose;
  $('livePause').onclick = () => setLivePaused(!LV.paused);
  $('liveSnap').onclick = () => liveSnap().catch(e => toast('Não consegui capturar: ' + (e && e.message || e)));
  $('liveCam').onchange = () => liveStart($('liveCam').value);
  $('liveConf').oninput = () => {
    $('modelConf').value = $('liveConf').value; $('modelConfV').textContent = $('liveConfV').textContent = $('liveConf').value + '%';
    if (LV.paused && LV.stream && LV.frame) analyzeLive();
  };
  window.addEventListener('resize', () => { if (LV.on) drawLive(); });
  document.addEventListener('keydown', e => {
    if (!LV.on) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); liveClose(); }
    else if (e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); setLivePaused(!LV.paused); }
  }, true);

  let useModelNow = false;   // ligado só enquanto o botão roxo está rodando
  const usingModel = () => MODEL.session && useModelNow;
  async function selectWithModel(all) {
    if (!MODEL.session) return toast('Insira o modelo treinado primeiro');
    useModelNow = true;
    try { if (all) await detectAll(); else await detectCurrent(); } finally { useModelNow = false; }
  }

  // área útil na escala da análise: fora vira cor da bandeja e a máscara é cortada nela
  function roiSmall(im, sm) {
    if (!im.roi || im.roi.length < 3) return { sm, inside: null };
    const inside = C.polygonMask(im.roi.map(([x, y]) => [x * sm.f, y * sm.f]), sm.w, sm.h);
    const data = C.fillOutside(sm.data, sm.w, sm.h, inside);
    return { sm: Object.assign({}, sm, { data, trayColor: data.trayColor }), inside };
  }
  function segmentInRoi(im, sm0) {
    const { sm, inside } = roiSmall(im, sm0);
    const mask = segmentSmall(sm);
    sm0.seedLen = sm.seedLen; sm0.colored = sm.colored;
    if (inside) for (let i = 0; i < mask.length; i++) mask[i] &= inside[i];
    return mask;
  }
  const inRoi = (im, b) => !im.roi || im.roi.length < 3 || C.pointInPoly((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, im.roi);
  async function detect(im) {
    if (usingModel()) return detectWithModel(im);
    let sm = await getSmall(im);
    let mask = segmentInRoi(im, sm);
    let seedLen = sm.seedLen;
    // sementes pequenas na foto: refaz em resolução maior (até a original) para enxergar as frestas entre elas
    const big = Math.max(im.w, im.h);
    if (sm.seedLen > 6 && sm.seedLen < SEED_PX && sm.f < 1) {
      const want = Math.min(big, Math.round(sm.side * SEED_PX / sm.seedLen), Math.floor(Math.sqrt(MAXPIX * big / Math.min(im.w, im.h))));
      if (want > sm.side * 1.15) {
        busy(true, 'Sementes pequenas: analisando em resolução maior…'); await tick();
        const L0 = sm.seedLen, f0 = sm.f;   // comprimento medido na 1ª análise (mais confiável)
        sm = await getSmall(im, want); mask = segmentInRoi(im, sm);
        seedLen = L0 * sm.f / f0;           // … levado para a nova escala
      }
    }
    const f2 = sm.f * sm.f;
    const minA = Math.max(1, (+$('minArea').value || 0) * f2);
    const maxA = $('maxArea').value ? +$('maxArea').value * f2 : Infinity;
    const refs = $('useRefs').checked ? scaledRefs(sm.f) : [];
    const res = C.detectSeeds(mask, sm.w, sm.h, refs, {
      minArea: minA, maxArea: maxA, useSize: $('useSize').checked, tol: +$('rigor').value / 10,
      split: $('splitOn').checked, sens: 0.75 - 0.006 * +$('splitSens').value,   // mais força = proeminência menor exigida
      seedLen,   // comprimento estimado da semente: confere o tamanho típico em pilhas densas
    });
    const inv = 1 / sm.f, out = [];
    let rej = 0;
    res.forEach((r, ri) => {
      if (r.status === 'rejeitado') { rej++; return; }
      const cls = r.label != null && S.classes.indexOf(r.label) >= 0 ? S.classes.indexOf(r.label) : S.curCls;
      const b = { x0: r.x0 * inv, y0: r.y0 * inv, x1: r.x1 * inv, y1: r.y1 * inv, cls, status: r.status };
      // de qual pedaço da detecção veio (não vai para o arquivo): a máscara mostra a divisão real
      Object.defineProperty(b, 'mid', { value: ri, enumerable: false, writable: true });
      if (inRoi(im, b)) out.push(b);
    });
    im.estimate = res.estimate;
    if (im === cur()) buildMaskOverlay(mask, sm, res.owner);
    im.boxes = im.boxes.filter(b => b.status === 'manual').concat(out);
    // sem área útil e "semente" do tamanho de meia foto: a bandeja/mesa está confundindo a análise
    // (close-up com sementes grandes de verdade não entra: poucas caixas, quase nenhuma de "grupo")
    const nGrupo = out.filter(b => b.status === 'grupo').length;
    const noRoiHint = (!im.roi || im.roi.length < 3) && seedLen > 0.15 * Math.min(sm.w, sm.h) && out.length > 50 && nGrupo > 0.5 * out.length;
    return { n: out.length, rej, hint: noRoiHint };
  }
  // máscara de conferência: guardada crua; pintada por caixa na hora de desenhar (acompanha as correções)
  const MASK_COLORS = [[29, 78, 216], [244, 114, 182], [126, 34, 206], [253, 224, 71], [22, 163, 74], [220, 38, 38]];   // azul, rosa, roxo, amarelo, verde, vermelho (bem separadas entre si)
  function buildMaskOverlay(mask, sm, owner) {
    S.mask = { mask: mask.slice(), owner: owner || null, w: sm.w, h: sm.h, f: sm.f, key: cur() && cur().key, sig: null, canvas: null, t: 0 };
  }
  function maskCanvas(im) {
    const M = S.mask; if (!M || M.key !== im.key) return null;
    const sig = $('maskAlpha').value + '|' + im.boxes.length + ':' + im.boxes.reduce((a, b) => a + b.x0 * 3 + b.y0 * 5 + b.x1 * 7 + b.y1 * 11, 0).toFixed(1);
    if (M.sig === sig && M.canvas) return M.canvas;
    const now = performance.now();
    if (M.canvas && now - M.t < 120) { clearTimeout(M.timer); M.timer = setTimeout(draw, 130); return M.canvas; }   // arrastando: sem travar
    const f = M.f, boxes = im.boxes.map(b => ({ x0: b.x0 * f, y0: b.y0 * f, x1: b.x1 * f, y1: b.y1 * f, mid: b.mid }));
    const r = C.colorMaskByBoxes(M.mask, M.w, M.h, boxes, MASK_COLORS, Math.round(2.55 * +$('maskAlpha').value), { owner: M.owner });
    const c = M.canvas || document.createElement('canvas'); c.width = M.w; c.height = M.h;
    const cx = c.getContext('2d'), id = cx.createImageData(M.w, M.h); id.data.set(r.rgba); cx.putImageData(id, 0, 0);
    // manchas sem caixa do tamanho de uma semente (ou mais): provavelmente sementes que não foram contadas
    const areas = boxes.map(b => (b.x1 - b.x0) * (b.y1 - b.y0)).sort((a, b) => a - b);
    const minA = areas.length ? Math.max(6, 0.2 * areas[areas.length >> 1]) : 30;
    const miss = C.components(r.unassigned, M.w, M.h, minA).length;
    Object.assign(M, { canvas: c, sig, t: now, miss });
    $('maskInfo').innerHTML = `Cada cor = 1 caixa contada (vizinhas com cores diferentes); <b>linha preta</b> = onde uma caixa encontra a outra. <b>Cinza listrado</b> = mancha sem caixa` +
      (miss ? ` — <b>${miss}</b> do tamanho de semente: provavelmente <b>não contadas</b>.` : ' — nenhuma do tamanho de semente.') +
      ` Duas cores num grão = contado em dobro; um grão com dois tons dentro da mesma cor = dois grãos numa caixa só.`;
    return c;
  }
  async function ensureMask() {
    const im = cur(); if (!im || (S.mask && S.mask.key === im.key)) return draw();
    busy(true, 'Calculando a máscara…'); await tick();
    try { const sm = await getSmall(im); const m = segmentInRoi(im, sm); buildMaskOverlay(m, sm); }
    catch (e) { toast('Não consegui calcular a máscara: ' + (e && e.message || e)); }
    finally { busy(false); draw(); }
  }
  // aviso de escala: a semente na foto está bem maior/menor que nas fotos do treino do modelo
  const scaleMsg = r => `⚠️ as sementes desta foto estão ~${r > 1 ? r.toFixed(1).replace('.', ',') + '× maiores' : (1 / r).toFixed(1).replace('.', ',') + '× menores'} que nas fotos do treino — a contagem pode errar. Fotografe na mesma distância do treino, ou treine com fotos assim.`;
  async function detectCurrent() {
    const im = cur(); if (!im) return toast('Carregue uma foto primeiro');
    pushUndo(); busy(true, 'Detectando…'); await tick();
    let r;
    try { r = await detect(im); } catch (e) { toast('Erro na detecção: ' + (e && e.message || e)); return; } finally { busy(false); } S.sel = -1; changed();
    toast(`${r.n} sementes detectadas` + (r.rej ? ` · ${r.rej} manchas descartadas` : '') + (r.scale ? ' · ' + scaleMsg(r.scale) : '')
      + (r.hint ? ' · ⚠️ a bandeja e o que está em volta estão confundindo a contagem: desenhe a ÁREA ÚTIL (tecla P) e detecte de novo' : ''), r.scale || r.hint ? 9000 : undefined);
  }
  async function detectAll() {
    const list = S.images.filter(i => i.include);
    if (!list.length) return toast('Nenhuma foto incluída');
    let tot = 0, warn = 0, hint = 0;
    try {
    for (let k = 0; k < list.length; k++) {
      busy(true, `Detectando ${k + 1}/${list.length}…`); await tick();
      list[k].undo.push(JSON.stringify(list[k].boxes));
      const r = await detect(list[k]); tot += r.n; if (r.scale) warn++; if (r.hint) hint++;
      if (list[k] !== cur()) list[k].small = null;
    }
    } catch (e) { toast('Erro na detecção: ' + (e && e.message || e)); } finally { busy(false); } S.sel = -1; changed(); toast(`${tot} sementes em ${list.length} fotos` + (warn ? ` · ⚠️ em ${warn} foto(s) as sementes estão num tamanho bem diferente do treino — confira` : '') + (hint ? ` · ⚠️ em ${hint} foto(s) a bandeja está confundindo a contagem: desenhe a área útil` : ''), warn || hint ? 9000 : undefined);
  }

  // ---------- referências ----------
  function largestBlobFeatures(sm, rect) {
    // rect em px da imagem reduzida (opcional): recorta a área antes de segmentar
    let data = sm.data, w = sm.w, h = sm.h, ox = 0, oy = 0;
    if (rect) {
      const x0 = Math.max(0, Math.floor(rect.x0)), y0 = Math.max(0, Math.floor(rect.y0));
      const x1 = Math.min(sm.w, Math.ceil(rect.x1)), y1 = Math.min(sm.h, Math.ceil(rect.y1));
      // margem para o fundo aparecer
      const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.15);
      ox = Math.max(0, x0 - m); oy = Math.max(0, y0 - m);
      const ex = Math.min(sm.w, x1 + m), ey = Math.min(sm.h, y1 + m);
      w = ex - ox; h = ey - oy; data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) data.set(sm.data.subarray(((y + oy) * sm.w + ox) * 4, ((y + oy) * sm.w + ox + w) * 4), y * w * 4);
    }
    const mask = segmentSmall({ data, w, h }, true);
    const b = C.pickReferenceBlob(C.components(mask, w, h, 5), w, h);
    if (!b) return null;
    const f = C.shapeFeatures(b, w);
    f.area = f.area / (sm.f * sm.f);   // guarda em px da foto original
    return { f, blob: b, w, h, data, ox, oy };
  }
  function thumbOf(res) {
    const c = document.createElement('canvas'), pad = 4;
    const bw = res.blob.x1 - res.blob.x0 + pad * 2, bh = res.blob.y1 - res.blob.y0 + pad * 2;
    const k = Math.min(1, 160 / Math.max(bw, bh));
    c.width = Math.max(1, Math.round(bw * k)); c.height = Math.max(1, Math.round(bh * k));
    const src = document.createElement('canvas'); src.width = res.w; src.height = res.h;
    const sx = src.getContext('2d'), id = sx.createImageData(res.w, res.h);
    id.data.set(res.data); sx.putImageData(id, 0, 0);
    // contorno da semente encontrada
    sx.fillStyle = 'rgba(214,36,110,.35)';
    for (const p of res.blob.pixels) sx.fillRect(p % res.w, (p / res.w) | 0, 1, 1);
    c.getContext('2d').drawImage(src, res.blob.x0 - pad, res.blob.y0 - pad, bw, bh, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
  // Fotos de referência podem ter várias sementes: cada uma é avaliada e só as boas vêm marcadas.
  function refCandidatesFor(sm, fileName) {
    const mask = segmentSmall(sm, true);
    // semente colorida (milho…): contraste e nitidez medidos pela diferença de cor+brilho do fundo
    const raw = sm.colored ? C.colorDistance(sm.data, sm.w, sm.h) : C.toGray(sm.data, sm.w, sm.h);
    const pol = $('polarity').value;
    const dark = sm.colored ? true : pol === 'auto' ? C.darkSeeds(C.flattenIllumination(raw, sm.w, sm.h), sm.w, sm.h) : pol === 'light';
    let cs = C.referenceCandidates(raw, mask, sm.w, sm.h, { dark, edgeSearch: sm.colored ? Math.max(2, Math.round(sm.w / 300)) : 0 });
    const maxA = Math.max(0, ...cs.map(c => c.blob.area));
    cs = cs.filter(c => c.blob.area >= 0.1 * maxA).slice(0, 60);   // ignora farelos/ruído na lista
    return cs.map(c => {
      const f = Object.assign({}, c.f, { area: c.f.area / (sm.f * sm.f), a: c.f.a / sm.f, b: c.f.b / sm.f });   // px da foto original
      return { ok: c.ok, reason: c.reason, f, sharp: c.sharp, contrast: c.contrast, file: fileName,
        thumb: thumbOf({ blob: c.blob, w: sm.w, h: sm.h, data: sm.data }) };
    });
  }
  async function addRefFiles(files) {
    const cls = $('refCls').value || S.classes[0];
    busy(true, 'Avaliando as sementes das fotos…');
    const all = [];
    try {
      for (const file0 of files) {
        const file = await normalizeFile(file0);
        busy(true, 'Avaliando ' + file0.name + '…'); await tick();
        const sm = await getSmall({ file, small: null });
        const cs = refCandidatesFor(sm, file0.name);
        if (!cs.length) toast('Não achei semente em ' + file0.name);
        all.push(...cs);
      }
    } catch (e) { toast('Erro ao ler a referência: ' + (e && e.message || e)); }
    finally { busy(false); }
    if (all.length) openRefReview(all, cls);
  }
  function openRefReview(cands, cls) {
    const box = $('rrList'); box.innerHTML = '';
    cands.forEach((c, i) => {
      const d = document.createElement('label'); d.className = 'rr' + (c.ok ? '' : ' bad');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = c.ok; cb.dataset.i = i;
      const img = document.createElement('img'); img.src = c.thumb; img.alt = '';
      const t = document.createElement('div'); t.className = 'rr-t';
      t.textContent = c.ok ? 'Boa para referência' : c.reason.charAt(0).toUpperCase() + c.reason.slice(1);
      d.title = `${c.file} · nitidez ${c.sharp.toFixed(2)} · contraste ${Math.round(c.contrast)} · proporção ${c.f.aspect.toFixed(2)}`;
      cb.onchange = () => { d.classList.toggle('off', !cb.checked); upd(); };
      d.classList.toggle('off', !c.ok);
      d.append(cb, img, t); box.appendChild(d);
    });
    const upd = () => { const n = box.querySelectorAll('input:checked').length; $('rrAdd').textContent = n ? `Adicionar ${n} referência${n > 1 ? 's' : ''}` : 'Nenhuma marcada'; $('rrAdd').disabled = !n; };
    const nOk = cands.filter(c => c.ok).length;
    $('rrSum').textContent = `${cands.length} semente${cands.length > 1 ? 's' : ''} encontrada${cands.length > 1 ? 's' : ''} · ${nOk} boa${nOk !== 1 ? 's' : ''} para referência · classe "${cls}"`;
    upd();
    $('rrAdd').onclick = () => {
      let n = 0;
      box.querySelectorAll('input:checked').forEach(cb => {
        const c = cands[+cb.dataset.i], k = S.refs.filter(r => r.cls === cls).length + 1;
        S.refs.push({ cls, name: 'vista ' + k, f: c.f, thumb: c.thumb }); n++;
      });
      $('refReview').classList.remove('show'); renderRefs(); save();
      toast(n + ' referência(s) adicionada(s)');
    };
    $('rrCancel').onclick = () => $('refReview').classList.remove('show');
    $('refReview').classList.add('show');
  }
  async function refFromSelection() {
    const im = cur(); if (!im || S.sel < 0) return toast('Selecione uma caixa na foto (ferramenta Selecionar)');
    const sm = await getSmall(im), b = im.boxes[S.sel];
    const res = largestBlobFeatures(sm, { x0: b.x0 * sm.f, y0: b.y0 * sm.f, x1: b.x1 * sm.f, y1: b.y1 * sm.f });
    if (!res) return toast('Não consegui separar a semente do fundo nessa caixa');
    const cls = S.classes[b.cls] || S.classes[0];
    const n = S.refs.filter(r => r.cls === cls).length + 1;
    S.refs.push({ cls, name: 'vista ' + n, f: res.f, thumb: thumbOf(res) });
    renderRefs(); save(); toast('Referência adicionada a "' + cls + '"');
  }
  function renderRefs() {
    const L = $('refList'); L.innerHTML = '';
    $('refEmpty').style.display = S.refs.length ? 'none' : '';
    // vistas fora do padrão, por classe
    const bad = new Set();
    [...new Set(S.refs.map(r => r.cls))].forEach(c => {
      const idx = S.refs.map((r, i) => r.cls === c ? i : -1).filter(i => i >= 0);
      C.referenceOutliers(idx.map(i => S.refs[i].f)).forEach(k => bad.add(idx[k]));
    });
    S.refs.forEach((r, i) => {
      const d = document.createElement('div'); d.className = 'ref' + (bad.has(i) ? ' out' : '');
      if (bad.has(i)) { const t = document.createElement('div'); t.className = 'out-tag'; t.textContent = 'Fora do padrão — confira o recorte'; d.appendChild(t); }
      const img = document.createElement('img'); img.src = r.thumb; img.style.cssText = 'width:100%;height:90px;object-fit:contain;background:#eee;border-radius:4px;display:block';
      const inp = document.createElement('input'); inp.value = r.name; inp.title = 'Nome da vista (lado, cima, costas…)';
      inp.onchange = () => { r.name = inp.value; save(); };
      const m = document.createElement('div'); m.className = 'meta';
      const sp = document.createElement('span'); sp.textContent = r.cls + ' · ' + Math.round(r.f.area) + ' px';
      sp.title = `proporção ${r.f.aspect.toFixed(2)} · solidez ${r.f.solidity.toFixed(2)} · circularidade ${r.f.circularity.toFixed(2)}`;
      const del = document.createElement('button'); del.textContent = '✕'; del.title = 'Remover';
      del.onclick = () => { S.refs.splice(i, 1); renderRefs(); save(); };
      m.append(sp, del); d.append(img, inp, m); L.appendChild(d);
    });
  }

  // ---------- classes ----------
  function fillClsSelect(sel) {
    const v = sel.value; sel.innerHTML = '';
    S.classes.forEach((c, i) => { const o = document.createElement('option'); o.value = sel.id === 'refCls' ? c : i; o.textContent = c; sel.appendChild(o); });
    if (v !== '' && [...sel.options].some(o => o.value === v)) sel.value = v;
  }
  function renderClasses() {
    const L = $('clsList'); L.innerHTML = '';
    S.classes.forEach((c, i) => {
      const ch = document.createElement('span'); ch.className = 'chip' + (i === S.curCls ? ' cur' : '');
      ch.textContent = (i < 9 ? (i + 1) + '. ' : '') + c; ch.style.cursor = 'pointer';
      ch.onclick = () => { S.curCls = i; renderClasses(); };
      if (S.classes.length > 1) {
        const x = document.createElement('button'); x.textContent = '✕'; x.title = 'Remover classe';
        x.onclick = e => {
          e.stopPropagation();
          const used = S.images.some(im => im.boxes.some(b => b.cls === i));
          if (used) return toast('Essa classe tem caixas — mude-as antes de remover');
          S.classes.splice(i, 1);
          S.images.forEach(im => { im.undo = []; });   // instantâneos antigos teriam índices de classe errados
          S.images.forEach(im => im.boxes.forEach(b => { if (b.cls > i) b.cls--; }));
          S.curCls = Math.min(S.curCls, S.classes.length - 1); renderClasses(); save();
        };
        ch.appendChild(x);
      }
      L.appendChild(ch);
    });
    fillClsSelect($('refCls')); updateSel();
  }

  // ---------- ficha ----------
  function renderMeta() {
    const F = $('metaForm'); F.innerHTML = '';
    const im = cur();
    if (!im) { F.innerHTML = '<div class="hint">Abra uma foto.</div>'; return; }
    S.fields.forEach(k => {
      const r = document.createElement('div'); r.className = 'row';
      const l = document.createElement('label'); l.textContent = k;
      const inp = document.createElement('input'); inp.type = 'text'; inp.value = im.meta[k] || ''; inp.style.width = '170px';
      inp.oninput = () => { im.meta[k] = inp.value; save(); };
      r.append(l, inp); F.appendChild(r);
    });
  }

  // ---------- exportação ----------
  // Dentro do claude.ai o download passa pela permissão "downloads"; aberto como arquivo, usa <a download>.
  let dlNs;
  const dlReady = (window.claude && typeof window.claude.use === 'function')
    ? window.claude.use('downloads').then(n => { dlNs = n; }, () => { dlNs = null; }) : Promise.resolve();
  async function download(name, bytes, type) {
    await dlReady;
    if (dlNs) {
      try { await dlNs.save({ filename: name, data: bytes instanceof Blob ? bytes : new Blob([bytes], { type }) }); }
      catch (e) {
        if (e && e.code === 'declined') toast('Download cancelado');
        else if (e && e.code === 'rate_limited') toast('Aguarde um instante e tente de novo');
        else toast('Não deu para baixar aqui — abra o arquivo .html no seu computador');
      }
      return;
    }
    const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  async function exportZip() {
    const list = S.images.filter(i => i.include);
    if (!list.length) return toast('Nenhuma foto incluída para exportar');
    const files = [], enc = new TextEncoder(), used = {}, rows = [];
    for (let k = 0; k < list.length; k++) {
      busy(true, `Empacotando ${k + 1}/${list.length}…`); await tick();
      const im = list[k];
      let base = im.name.replace(/\.[^.]+$/, ''), ext = (im.name.match(/\.[^.]+$/) || ['.jpg'])[0].toLowerCase();
      base = base.replace(/[\\/:*?"<>|]/g, '_');
      let nm = base, n = 2; while (used[nm]) nm = base + '_' + n++; used[nm] = 1;
      files.push({ name: 'images/' + nm + ext, data: new Uint8Array(await im.file.arrayBuffer()) });
      files.push({ name: 'labels/' + nm + '.txt', data: enc.encode(C.buildYoloLabel(im.boxes, im.w, im.h)) });
      const row = { imagem: nm + ext, largura: im.w, altura: im.h, n_sementes: im.boxes.length };
      S.classes.forEach((c, i) => { if (S.classes.length > 1) row['n_' + c] = im.boxes.filter(b => b.cls === i).length; });
      S.fields.forEach(f => { row[f] = im.meta[f] || ''; });
      rows.push(row);
    }
    const fields = ['imagem', 'largura', 'altura', 'n_sementes'].concat(S.classes.length > 1 ? S.classes.map(c => 'n_' + c) : [], S.fields);
    files.push({ name: 'classes.txt', data: enc.encode(S.classes.join('\n') + '\n') });
    files.push({ name: 'metadata.csv', data: enc.encode(C.buildMetadataCsv(rows, fields)) });
    files.push({ name: 'projeto.json', data: enc.encode(JSON.stringify(projectJSON())) });
    busy(true, 'Gerando ZIP…'); await tick();
    const zip = new Blob(C.makeZipParts(files), { type: 'application/zip' }); busy(false);
    const tot = list.reduce((a, i) => a + i.boxes.length, 0);
    download('dataset_sementes.zip', zip, 'application/zip');
    toast(`ZIP com ${list.length} fotos e ${tot} sementes`);
  }

  // ---------- eventos ----------
  $('inImgs').onchange = e => { loadImages(e.target.files); e.target.value = ''; };
  $('inRefs').onchange = e => { addRefFiles([...e.target.files]); e.target.value = ''; };
  $('inModel').onchange = e => { loadModelFiles(e.target.files); e.target.value = ''; };
  $('btnModelSel').onclick = () => selectWithModel(false);
  $('btnModelAll').onclick = () => selectWithModel(true);
  const drop = $('modelDrop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => loadModelFiles(e.dataTransfer.files));
  $('modelConf').oninput = () => { $('modelConfV').textContent = $('modelConf').value + '%'; };
  $('inProj').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { applyProject(JSON.parse(await f.text())); renderAll(); toast('Projeto aberto — carregue as fotos para ver as caixas'); save(); }
    catch (err) { toast('Arquivo de projeto inválido'); }
  };
  $('btnSaveProj').onclick = () => download('projeto_sementes.json', new TextEncoder().encode(JSON.stringify(projectJSON())), 'application/json');
  $('btnExport').onclick = exportZip;
  $('btnPrev').onclick = () => openImage(S.cur - 1);
  $('btnNext').onclick = () => openImage(S.cur + 1);
  $('btnUndo').onclick = undo;
  $('btnFit').onclick = fit;
  $('btnAllOn').onclick = () => { S.images.forEach(i => { i.include = true; }); renderList(); save(); };
  $('btnAllOff').onclick = () => { S.images.forEach(i => { i.include = false; }); renderList(); save(); };
  $('btnDetect').onclick = detectCurrent;
  $('btnDetectAll').onclick = detectAll;
  $('btnRefFromSel').onclick = refFromSelection;
  function delSel() { const im = cur(); if (!im || S.sel < 0) return; pushUndo(); im.boxes.splice(S.sel, 1); S.sel = -1; changed(); }
  $('btnDel').onclick = delSel;
  $('btnAcceptRev').onclick = () => { const im = cur(); if (!im) return; pushUndo(); im.boxes.forEach(b => { if (b.status === 'revisar') b.status = 'ok'; }); changed(); };
  $('btnDropRev').onclick = () => { const im = cur(); if (!im) return; pushUndo(); im.boxes = im.boxes.filter(b => b.status !== 'revisar'); S.sel = -1; changed(); };
  $('btnClear').onclick = () => { const im = cur(); if (!im) return; pushUndo(); im.boxes = []; S.sel = -1; changed(); };
  $('selCls').onchange = () => { const im = cur(); if (im && S.sel >= 0) { pushUndo(); im.boxes[S.sel].cls = +$('selCls').value; changed(); } };
  $('btnAddCls').onclick = () => {
    const v = $('newCls').value.trim(); if (!v) return;
    if (S.classes.includes(v)) return toast('Essa classe já existe');
    S.classes.push(v); S.curCls = S.classes.length - 1; $('newCls').value = ''; renderClasses(); save();
  };
  $('btnAddField').onclick = () => {
    const v = $('newField').value.trim().replace(/\s+/g, '_'); if (!v) return;
    if (!S.fields.includes(v)) S.fields.push(v); $('newField').value = ''; renderMeta(); save();
  };
  $('btnCopyMeta').onclick = () => { const im = cur(); if (!im) return; S.images.forEach(o => { o.meta = Object.assign({}, im.meta); }); save(); toast('Ficha copiada para ' + S.images.length + ' fotos'); };
  $('wandTol').oninput = () => { $('wandTolV').textContent = $('wandTol').value; };
  $('splitSens').oninput = () => { $('splitSensV').textContent = $('splitSens').value + '%'; };
  $('rigor').oninput = () => { $('rigorV').textContent = (+$('rigor').value / 10).toFixed(1).replace('.', ','); };
  $('thrAuto').onchange = () => { $('thr').disabled = $('thrAuto').checked; $('thrV').textContent = $('thrAuto').checked ? 'auto' : $('thr').value; };
  $('thr').oninput = () => { $('thrV').textContent = $('thr').value; };
  $('showMask').onchange = () => { const on = $('showMask').checked; $('maskInfo').style.display = $('maskAlphaRow').style.display = on ? '' : 'none'; if (on) ensureMask(); else draw(); };
  $('maskAlpha').oninput = () => { $('maskAlphaV').textContent = $('maskAlpha').value + '%'; if (S.mask) S.mask.t = 0; draw(); };
  // aba Config.: visualização e sobreposição
  $('optBoxes').checked = V.boxes; $('optDots').checked = V.dots; $('optOverlap').checked = V.overlap;
  $('ovlTol').value = V.tol; $('ovlTolV').textContent = V.tol + '%';
  $('optBoxes').onchange = () => { V.boxes = $('optBoxes').checked; saveView(); draw(); };
  $('optDots').onchange = () => { V.dots = $('optDots').checked; saveView(); draw(); };
  $('dotSize').value = V.dotSize; $('dotSizeV').textContent = V.dotSize * 2 + ' px';
  $('dotSize').oninput = () => { V.dotSize = +$('dotSize').value; $('dotSizeV').textContent = V.dotSize * 2 + ' px'; if (!V.dots) { V.dots = true; $('optDots').checked = true; } saveView(); draw(); };
  $('optOverlap').onchange = () => { V.overlap = $('optOverlap').checked; saveView(); draw(); };
  $('ovlTol').oninput = () => { V.tol = +$('ovlTol').value; $('ovlTolV').textContent = V.tol + '%'; saveView(); draw(); };
  $('btnDedupe').onclick = () => {
    const im = cur(); if (!im) return toast('Abra uma foto primeiro');
    const kept = C.dedupeBoxes(im.boxes, V.tol / 100), n = im.boxes.length - kept.length;
    if (!n) return toast('Nenhuma duplicada acima da tolerância');
    pushUndo(); im.boxes = kept; S.sel = -1; changed(); toast(n + ' caixa(s) duplicada(s) apagada(s) — Ctrl+Z desfaz');
  };
  $('useRefs').onchange = () => { if ($('useRefs').checked && !S.refs.length) toast('Sem referências ainda — aba Referências'); };
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  function setTool(t) {
    if (t !== 'roi' && RD.draft) { RD.draft = null; RD.hover = null; }
    S.tool = t;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
    cv.style.cursor = t === 'select' ? 'default' : 'crosshair';
    updateRoiUi(); draw();
    if (t === 'roi' && !(cur() && cur().roi)) toast('Clique nos cantos da bandeja; feche no primeiro ponto, com duplo clique ou Enter');
  }
  $('btnRoiDel').onclick = () => { const im = cur(); if (!im) return; im.roi = null; RD.draft = null; S.mask = null; save(); draw(); updateRoiUi(); if ($('showMask').checked) ensureMask(); toast('Área removida: a foto inteira volta a ser analisada'); };
  $('btnRoiAll').onclick = () => {
    const im = cur(); if (!im || !im.roi) return;
    let n = 0;
    S.images.forEach(o => { if (o === im) return; o.roi = im.roi.map(([x, y]) => [x * o.w / im.w, y * o.h / im.h]); n++; });
    save(); toast(n ? `Mesma área aplicada em ${n} outra(s) foto(s)` : 'Não há outras fotos carregadas');
  };
  // ---------- celular: painéis que sobem de baixo, menu ⋮ e barra da caixa selecionada ----------
  const mobile = () => matchMedia('(max-width:900px)').matches;
  function openSheet(id) {
    ['left', 'right'].forEach(k => $(k).classList.toggle('open', k === id && !$(k).classList.contains('open')));
    document.querySelectorAll('#mnav [data-sheet]').forEach(b => b.classList.toggle('active', $(b.dataset.sheet).classList.contains('open')));
  }
  const closeSheets = () => { if ($('left').classList.contains('open') || $('right').classList.contains('open')) openSheet(null); };
  ['left', 'right'].forEach(k => {
    const g = document.createElement('button'); g.className = 'sheet-grab'; g.textContent = 'Fechar'; g.onclick = () => openSheet(null);
    $(k).prepend(g);
  });
  document.querySelectorAll('#mnav [data-sheet]').forEach(b => b.onclick = () => openSheet(b.dataset.sheet));
  document.querySelectorAll('#mnav [data-tool]').forEach(b => b.addEventListener('click', closeSheets));
  cv.addEventListener('pointerdown', closeSheets);
  $('btnMenu').onclick = e => { e.stopPropagation(); const o = $('hmenu').classList.toggle('open'); $('btnMenu').setAttribute('aria-expanded', o); };
  document.addEventListener('click', e => { if (!e.target.closest('#hmenu')) $('hmenu').classList.remove('open'); });
  $('hmenu').addEventListener('click', e => { if (e.target.closest('.hbtn')) setTimeout(() => $('hmenu').classList.remove('open'), 0); });
  ['btnDetect', 'btnDetectAll', 'btnModelSel', 'btnModelAll', 'btnLive', 'btnAcceptRev', 'btnDropRev', 'btnClear'].forEach(id => $(id).addEventListener('click', () => { if (mobile()) openSheet(null); }));
  $('mSelDel').onclick = () => delSel();
  $('mSelCls').onchange = () => { $('selCls').value = $('mSelCls').value; $('selCls').dispatchEvent(new Event('change')); };
  $('list').addEventListener('click', e => { if (mobile() && e.target.closest('#list > *') && !e.target.closest('input')) setTimeout(() => openSheet(null), 150); });
  window.addEventListener('resize', () => { if (!mobile()) { $('left').classList.remove('open'); $('right').classList.remove('open'); } });

  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('show', x.id === b.dataset.tab));
  });
  window.addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.code === 'Space') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    const k = e.key.toLowerCase();
    if (S.tool === 'roi' && RD.draft) {
      if (k === 'enter') { e.preventDefault(); return roiClose(); }
      if (k === 'escape') { e.preventDefault(); return roiCancel(); }
      if (k === 'backspace' || k === 'delete') { e.preventDefault(); RD.draft.pop(); if (!RD.draft.length) RD.draft = null; draw(); updateRoiUi(); return; }
    }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); delSel(); }
    else if (k === 'a') openImage(S.cur - 1);
    else if (k === 'd') openImage(S.cur + 1);
    else if (k === 'v') setTool('select');
    else if (k === 'b') setTool('box');
    else if (k === 'w') setTool('wand');
    else if (k === 'p') setTool('roi');
    else if (k === 'f') fit();
    else if (k === 'escape') { S.sel = -1; updateSel(); draw(); }
    else if (/^[1-9]$/.test(k) && +k <= S.classes.length) { S.curCls = +k - 1; renderClasses(); }
  });
  window.addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; setTool(S.tool); } });
  const stage = $('stage');
  stage.addEventListener('dragover', e => { e.preventDefault(); });
  stage.addEventListener('drop', e => { e.preventDefault(); loadImages(e.dataTransfer.files); });
  window.addEventListener('resize', resize);

  function renderAll() { renderList(); renderRefs(); renderClasses(); renderMeta(); draw(); }
  renderAll(); resize();
  if (saved && saved.images && saved.images.length) toast('Projeto anterior encontrado — carregue as mesmas fotos para continuar');

  window.__anotador = S; // para testes
  window.__anotadorModelo = { runOnce: (d, w, h, c) => runOnce(d, w, h, c), cfg: () => MODEL.cfg };   // para testes
})();
