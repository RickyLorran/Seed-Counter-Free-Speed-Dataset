const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/core.js');

function img(w, h, bg, rects, color) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { a[i*4]=bg[0]; a[i*4+1]=bg[1]; a[i*4+2]=bg[2]; a[i*4+3]=255; }
  for (const [x0,y0,x1,y1] of rects) for (let y=y0;y<y1;y++) for (let x=x0;x<x1;x++) {
    const i=(y*w+x)*4; a[i]=color[0]; a[i+1]=color[1]; a[i+2]=color[2]; }
  return a;
}

test('segment+components: escuro em claro e claro em escuro', () => {
  for (const [bg, fg] of [[[255,255,255],[30,30,30]], [[0,0,0],[220,220,220]]]) {
    const a = img(20,20,bg,[[2,2,6,6],[10,10,14,14]],fg);
    const g = C.toGray(a,20,20);
    const blobs = C.components(C.segment(g,20,20,{}),20,20,1);
    assert.strictEqual(blobs.length, 2);
    assert.deepStrictEqual(blobs.map(b=>b.area), [16,16]);
    assert.deepStrictEqual([blobs[0].x0,blobs[0].y0,blobs[0].x1,blobs[0].y1],[2,2,6,6]);
  }
});

test('scaleBoxes', () => {
  assert.deepStrictEqual(C.scaleBoxes([{x0:1,y0:2,x1:3,y1:4,cls:0}],2)[0], {x0:2,y0:4,x1:6,y1:8,cls:0});
});

test('magicWand', () => {
  const a = img(20,20,[255,255,255],[[5,5,10,10]],[200,20,20]);
  assert.strictEqual(C.magicWand(a,20,20,7,7,40).area, 25);
  assert.strictEqual(C.magicWand(a,20,20,0,0,40).area, 375);
  assert.strictEqual(C.magicWand(a,20,20,-1,0,40), null);
});

function blobsOf(w,h,rects){ const a=img(w,h,[255,255,255],rects,[20,20,20]); return C.components(C.segment(C.toGray(a,w,h),w,h,{}),w,h,1); }

test('referências e classificação', () => {
  const W=60;
  const ref = C.buildReference(blobsOf(W,60,[[10,10,14,22]]), W, 'semente');
  assert.strictEqual(ref.views.length, 1);
  const bl = blobsOf(W,60,[[2,2,6,14],[20,20,28,28],[40,30,48,42]]);
  const r = C.classifyBlobs(bl, W, [ref], {minArea:1,maxArea:1e9,useSize:true});
  assert.strictEqual(r[0].status, 'ok');
  assert.notStrictEqual(r[1].status, 'ok');
  assert.strictEqual(r[2].status, 'grupo'); assert.strictEqual(r[2].n, 2);
  const boxes = C.splitBlob(r[2].blob, W, 2);
  assert.strictEqual(boxes.length, 2);
  const ox = Math.min(boxes[0].x1,boxes[1].x1)-Math.max(boxes[0].x0,boxes[1].x0);
  const oy = Math.min(boxes[0].y1,boxes[1].y1)-Math.max(boxes[0].y0,boxes[1].y0);
  assert.ok(ox<=1 || oy<=1);
  const r2 = C.classifyBlobs(bl, W, [], {minArea:40,maxArea:70});
  assert.deepStrictEqual(r2.map(x=>x.status), ['ok','ok','rejeitado']);
});

test('exportação', () => {
  assert.strictEqual(C.buildYoloLabel([{x0:10,y0:20,x1:30,y1:60,cls:0}],100,100), '0 0.200000 0.400000 0.200000 0.400000\n');
  assert.strictEqual(C.buildYoloLabel([],100,100), '');
  assert.strictEqual(C.crc32(new TextEncoder().encode('123456789'))>>>0, 0xCBF43926);
  const name='açaí 1.txt';
  const z = C.makeZip([{name, data:new TextEncoder().encode('oi')}]);
  assert.deepStrictEqual([...z.slice(0,4)],[0x50,0x4b,3,4]);
  assert.ok(Buffer.from(z).includes(Buffer.from(name,'utf8')));
  const e = Buffer.from(z).lastIndexOf(Buffer.from([0x50,0x4b,5,6]));
  assert.strictEqual(Buffer.from(z).readUInt16LE(e+10), 1);
  const csv = C.buildMetadataCsv([{imagem:'a.jpg', obs:'x, y'}],['imagem','obs']);
  assert.ok(csv.includes('"x, y"')); assert.strictEqual(csv.charCodeAt(0), 0xFEFF);
});

test('fillHoles', () => {
  const w=7,h=7,m=new Uint8Array(w*h);
  for(let y=1;y<6;y++)for(let x=1;x<6;x++)m[y*w+x]=1;
  m[3*w+3]=0;
  const f=C.fillHoles(m,w,h);
  assert.strictEqual(f[3*w+3],1); assert.strictEqual(f[0],0);
});

test('polaridade pela borda: semente ocupando >50% do quadro', () => {
  const w=200,h=200,a=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;const inE=((x-100)/95)**2+((y-100)/85)**2<=1;const v=inE?40:230;a[i]=a[i+1]=a[i+2]=v;a[i+3]=255;}
  const m=C.segment(C.toGray(a,w,h),w,h,{});
  const bl=C.components(m,w,h,1).reduce((p,c)=>c.area>p.area?c:p);
  assert.ok(bl.area<0.7*w*h && bl.x0>0, 'semente, não o fundo');
});

test('área máxima vale também com referências', () => {
  const W=60;
  const ref=C.buildReference(blobsOf(W,60,[[10,10,14,22]]),W,'semente');
  const bl=blobsOf(W,60,[[2,2,6,14],[30,30,38,42]]);
  const r=C.classifyBlobs(bl,W,[ref],{minArea:1,maxArea:60,useSize:true});
  assert.deepStrictEqual(r.map(x=>x.status),['ok','rejeitado']);
});

test('makeZipParts concatenado = makeZip', () => {
  const fs=[{name:'a.txt',data:new Uint8Array([1,2,3])},{name:'b/c.txt',data:new Uint8Array(0)}];
  const parts=C.makeZipParts(fs); const tot=parts.reduce((s,p)=>s+p.length,0);
  const z=C.makeZip(fs); assert.strictEqual(tot,z.length);
  assert.deepStrictEqual(Buffer.concat(parts.map(p=>Buffer.from(p))), Buffer.from(z));
});

test('iluminação desigual: corrige fundo e escolhe a semente central', () => {
  const w=300,h=200,g=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let v = 90 + Math.min(1,x/120)*120;                 // faixa escura à esquerda (vinheta)
    if(((x-170)/50)**2+((y-100)/20)**2<=1) v=35;        // semente
    g[y*w+x]=v;
  }
  const raw=C.components(C.segment(g,w,h,{}),w,h,1);
  const rawPick=C.pickReferenceBlob(raw,w,h);
  const flat=C.flattenIllumination(g,w,h);
  const bl=C.components(C.fillHoles(C.segment(flat,w,h,{}),w,h),w,h,1);
  const pick=C.pickReferenceBlob(bl,w,h);
  assert.ok(pick && pick.x0>110 && pick.x1<230 && pick.y0>70 && pick.y1<130, JSON.stringify(pick&&[pick.x0,pick.y0,pick.x1,pick.y1]));
  assert.ok(Math.abs(pick.area-Math.PI*50*20)/(Math.PI*50*20)<0.15, 'área '+pick.area);
});

function maskEllipses(w,h,els){ // els: [cx,cy,a,b,angDeg]
  const m=new Uint8Array(w*h);
  for(const [cx,cy,a,b,ang] of els){const t=ang*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=x-cx,dy=y-cy,u=dx*c+dy*s,v=-dx*s+dy*c; if((u/a)**2+(v/b)**2<=1)m[y*w+x]=1;}}
  return m;
}
const nParts=(m,w,h)=>C.components(m,w,h,1).reduce((n,b)=>n+C.splitTouching(b,w,{}).length,0);

test('separa sementes encostadas (ponta com ponta, lado a lado, grupo)', () => {
  assert.strictEqual(nParts(maskEllipses(200,120,[[100,60,40,14,0]]),200,120), 1, 'uma semente');
  assert.strictEqual(nParts(maskEllipses(240,120,[[70,60,40,14,0],[148,60,40,14,0]]),240,120), 2, 'ponta com ponta');
  assert.strictEqual(nParts(maskEllipses(200,140,[[100,50,40,14,0],[100,76,40,14,0]]),200,140), 2, 'lado a lado');
  // 3 lado a lado + 3 ponta com ponta encostadas nelas (contato real, sem sobreposição grande)
  const g6=[[60,40,40,14,0],[60,67,40,14,0],[60,94,40,14,0],[139,40,40,14,0],[139,67,40,14,0],[139,94,40,14,0]];
  assert.strictEqual(nParts(maskEllipses(200,130,g6),200,130), 6, 'grupo de 6');
  // grupo irregular: ângulos variados encostando
  const g4=[[60,60,40,14,20],[135,60,40,14,-20],[70,94,40,14,-10],[148,98,40,14,15]]; // sobreposição < 5%
  assert.strictEqual(nParts(maskEllipses(240,200,g4),240,200), 4, 'grupo irregular de 4');
});

test('detectSeeds: referência em outra escala não atrapalha (tamanho típico vem da foto)', () => {
  const w=300,h=200;
  const refMask=maskEllipses(400,300,[[200,150,120,42,0]]);   // referência 3x maior
  const ref=C.buildReference(C.components(refMask,400,300,1),400,'semente');
  const m=maskEllipses(w,h,[[60,50,40,14,0],[160,50,40,14,30],[60,140,40,14,90],[180,140,40,14,0],[258,140,40,14,0],[250,40,4,4,0]]);
  const r=C.detectSeeds(m,w,h,[ref],{minArea:20,useSize:true,maxDist:0.35});
  const ok=r.filter(x=>x.status!=='rejeitado'&&x.status!=='revisar');
  assert.strictEqual(ok.length, 5, JSON.stringify(r.map(x=>x.status)));
});

test('detectSeeds: pedaço pequeno cortado de uma semente volta para ela', () => {
  const w=260,h=120;
  // semente com "bico" (entalhe) + 3 sementes normais para o tamanho típico
  const m=maskEllipses(w,h,[[50,40,40,14,0],[150,40,40,14,0],[50,90,40,14,0],[150,90,34,13,0],[190,90,7,6,0]]);
  const r=C.detectSeeds(m,w,h,[],{minArea:20,useSize:true,sens:0.2});
  assert.strictEqual(r.length, 4, JSON.stringify(r.map(x=>[x.status,x.area])));
});

test('detectSeeds: sujeira/sombra muito menor que a semente típica é descartada', () => {
  const w=260,h=140;
  const m=maskEllipses(w,h,[[50,40,40,14,0],[150,40,40,14,0],[50,95,40,14,0],[150,95,40,14,0],[230,40,5,6,0]]);
  for(let x=100;x<190;x++) m[128*w+x]=1, m[129*w+x]=1;   // risco fino (sombra)
  const r=C.detectSeeds(m,w,h,[],{minArea:10,useSize:true});
  const kept=r.filter(x=>x.status!=='rejeitado');
  assert.strictEqual(kept.length, 4, JSON.stringify(r.map(x=>[x.status,x.area])));
});

test('fitEllipses: sementes paralelas encostadas pelo comprimento (2 e 3)', () => {
  const w=240,h=160;
  const two=maskEllipses(w,h,[[120,66,40,14,0],[120,93,40,14,0]]);
  const b2=C.components(two,w,h,1); assert.strictEqual(b2.length,1);
  assert.strictEqual(C.fitEllipses(b2[0],w,40,14,4).length, 2);
  const three=maskEllipses(w,h,[[110,50,40,14,10],[115,77,40,14,10],[120,104,40,14,10]]);
  const b3=C.components(three,w,h,1); assert.strictEqual(b3.length,1);
  assert.strictEqual(C.fitEllipses(b3[0],w,40,14,5).length, 3);
});

test('detectSeeds: aglomerado com sementes paralelas usa moldes (contagem certa)', () => {
  const w=420,h=260;
  const els=[[60,40,40,14,0],[300,40,40,14,90],[360,200,40,14,30],   // soltas (tamanho típico)
    [130,120,40,14,0],[130,147,40,14,0],[130,174,40,14,0],           // trio paralelo
    [260,120,40,14,60],[237,134,40,14,60]];                         // par paralelo inclinado (encostado)
  const m=maskEllipses(w,h,els);
  const r=C.detectSeeds(m,w,h,[],{minArea:30,useSize:true}).filter(x=>x.status!=='rejeitado');
  assert.strictEqual(r.length, els.length, JSON.stringify(r.map(x=>[x.status,x.area])));
});

test('fillHoles com limite: preenche reflexo pequeno, não o papel cercado por sementes', () => {
  const w=60,h=60,m=new Uint8Array(w*h).fill(0);
  for(let y=5;y<55;y++)for(let x=5;x<55;x++)m[y*w+x]=1;        // anel de "sementes"
  for(let y=15;y<45;y++)for(let x=15;x<45;x++)m[y*w+x]=0;      // papel cercado (900 px)
  m[8*w+8]=0;                                                   // reflexo de 1 px
  const f=C.fillHoles(m,w,h,100);
  assert.strictEqual(f[8*w+8],1,'reflexo preenchido'); assert.strictEqual(f[30*w+30],0,'papel cercado mantido');
  assert.strictEqual(C.fillHoles(m,w,h)[30*w+30],1,'sem limite continua preenchendo tudo');
});

test('detectSeeds: semente maior que a média (mas com formato de semente) não é cortada', () => {
  const w=420,h=200;
  const els=[[60,40,40,14,0],[160,40,40,14,0],[260,40,40,14,0],[360,40,38,13,0],[60,120,36,13,0],[200,130,52,18,0]]; // última = 1,7x maior
  const r=C.detectSeeds(maskEllipses(w,h,els),w,h,[],{minArea:30,useSize:true}).filter(x=>x.status!=='rejeitado');
  assert.strictEqual(r.length, els.length, JSON.stringify(r.map(x=>[x.status,x.area])));
});

test('semente com estrias (borda serrilhada) não é cortada', () => {
  const w=200,h=120,m=maskEllipses(w,h,[[100,60,60,20,0]]);
  // entalhes estreitos e fundos vindos das estrias claras
  for(const x of [60,75,90,105,120,135]) for(let d=0;d<9;d++){ m[(40+d)*w+x]=0; m[(40+d)*w+x+1]=0; m[(80-d)*w+x+5]=0; }
  const sm=C.smoothMask(m,w,h,2);
  const r=C.detectSeeds(sm,w,h,[],{minArea:30,useSize:true});
  assert.strictEqual(r.filter(x=>x.status!=='rejeitado').length, 1, JSON.stringify(r.map(x=>[x.status,x.area])));
  const raw=C.components(m,w,h,1).reduce((n,b)=>n+C.splitTouching(b,w,{}).length,0);
  assert.strictEqual(raw, 1, 'mesmo sem suavizar, o corte côncavo não deve aceitar pedaços tortos');
});

test('poucas sementes sobre manchas cinzas: limiar não engole a sombra', () => {
  const w=1000,h=1000,g=new Uint8Array(w*h);
  const seeds=[[250,250],[700,260],[260,720],[720,700],[480,480],[150,850]];
  const smudges=[[258,256],[708,266],[480,490],[600,150],[850,450]];   // 3 sob sementes, 2 soltas
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let v=205;
    for(const [cx,cy] of smudges) v-=60*Math.exp(-((x-cx)**2+(y-cy)**2)/(2*55*55));
    for(const [cx,cy] of seeds) v-=70*Math.exp(-((x-cx)**2/(24*24)+(y-cy)**2/(11*11))/6);     // sombra macia da semente
    for(const [cx,cy] of seeds) if(((x-cx)/24)**2+((y-cy)/11)**2<=1) v=50;
    g[y*w+x]=Math.max(0,Math.min(255,Math.round(v)));
  }
  let f=C.flattenIllumination(g,w,h);
  const dark=C.darkSeeds(f,w,h); assert.ok(dark);
  const L=C.estimateSeedLength(f,w,h,dark); assert.ok(L>35&&L<75,'comprimento estimado '+L);
  f=C.flattenLocal(f,w,h,L*0.75,dark);
  const bl=C.components(C.refineByEdges(f,C.segment(f,w,h,{}),w,h,dark),w,h,20);
  assert.strictEqual(bl.length, seeds.length, 'manchas viraram objeto: '+bl.length+' '+JSON.stringify(bl.map(b=>b.area)));
  for(const b of bl) assert.ok(b.area < 1.6*Math.PI*24*11, 'mancha inchada: '+b.area);
});

test('anel fino (contorno/sombra em volta) não vira semente nem é dividido', () => {
  const w=300,h=200,m=maskEllipses(w,h,[[80,100,40,14,0],[200,60,40,14,0],[220,140,40,14,0]]);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const r=((x-80)/52)**2+((y-100)/26)**2; if(r<=1&&r>=0.82)m[y*w+x]=1;}   // anel em volta da 1ª
  const r=C.detectSeeds(m,w,h,[],{minArea:20,useSize:true}).filter(x=>x.status!=='rejeitado');
  assert.strictEqual(r.length, 3, JSON.stringify(r.map(x=>[x.status,x.area])));
});

test('filtro de máximo/mínimo confere com a versão lenta', () => {
  const w=37,h=23,a=new Float64Array(w*h);let s=7;for(let i=0;i<a.length;i++){s=(s*1103515245+12345)%2147483648;a[i]=s%251;}
  for (const r of [1,3,5,12]) for (const isMax of [true,false]) {
    const f=C._filter2d(a,w,h,r,isMax);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=isMax?-Infinity:Infinity;
      for(let yy=Math.max(0,y-r);yy<=Math.min(h-1,y+r);yy++)for(let xx=Math.max(0,x-r);xx<=Math.min(w-1,x+r);xx++)v=isMax?Math.max(v,a[yy*w+xx]):Math.min(v,a[yy*w+xx]);
      assert.strictEqual(f[y*w+x],v,`r=${r} max=${isMax} em ${x},${y}`);}
  }
});

test('fio/risco comprido não vira semente', () => {
  const w=300,h=200,m=maskEllipses(w,h,[[60,60,40,14,0],[160,60,40,14,0],[260,60,30,14,0]]);
  for(let x=20;x<280;x++)for(let y=170;y<176;y++)m[y*w+x]=1;
  const r=C.detectSeeds(m,w,h,[],{minArea:20,useSize:true}).filter(x=>x.status!=='rejeitado');
  assert.strictEqual(r.length,3,JSON.stringify(r.map(x=>[x.status,x.area])));
});

function refFromEllipse(a,b){const w=200,h=200;const m=maskEllipses(w,h,[[100,100,a,b,0]]);return C.shapeFeatures(C.components(m,w,h,1)[0],w);}
function blobFeat(a,b,ang){const w=220,h=220;const m=maskEllipses(w,h,[[110,110,a,b,ang||0]]);return C.shapeFeatures(C.components(m,w,h,1)[0],w);}

test('modelo de forma: faixa aprendida das referências', () => {
  const views=[[40,12],[40,14],[38,16],[42,13],[36,15],[40,17]].map(([a,b])=>refFromEllipse(a,b));   // proporção 0,30–0,43
  const model=C.buildShapeModel([{label:'girassol',views}]);
  assert.ok(C.modelDistance(blobFeat(40,16,30),model).d <= 2.5, 'dentro da faixa');
  assert.ok(C.modelDistance(blobFeat(40,28,0),model).d > 2.5, 'formato de proporção 0,7 fica fora do "ok"');
  // com 1 referência só, a faixa usa uma margem mínima: parecida passa, muito diferente não
  const one=C.buildShapeModel([{label:'g',views:[refFromEllipse(40,14)]}]);
  assert.ok(C.modelDistance(blobFeat(40,15),one).d <= 2.5);
  assert.ok(C.modelDistance(blobFeat(40,24),one).d > 2.5);
});

test('referência fora do padrão é apontada', () => {
  const views=[[40,13],[40,14],[38,15],[42,13],[39,14],[40,38]].map(([a,b])=>refFromEllipse(a,b));   // última = quase redonda (recorte errado)
  assert.deepStrictEqual(C.referenceOutliers(views), [5]);
  assert.deepStrictEqual(C.referenceOutliers(views.slice(0,2)), [], 'com menos de 3 não dá para julgar');
});

test('moldes usam a proporção das referências quando quase não há sementes soltas', () => {
  const w=420,h=200;
  // 2 trios paralelos e 1 semente solta: poucas soltas para aprender o formato
  const els=[[100,60,40,14,0],[100,87,40,14,0],[100,114,40,14,0],[260,60,40,14,0],[260,87,40,14,0],[260,114,40,14,0],[370,160,40,14,90]];
  const views=[[40,14],[40,13],[39,15]].map(([a,b])=>refFromEllipse(a*2,b*2));   // referência em outra escala
  const r=C.detectSeeds(maskEllipses(w,h,els),w,h,[{label:'s',views}],{minArea:30,useSize:true}).filter(x=>x.status!=='rejeitado');
  assert.strictEqual(r.length, els.length, JSON.stringify(r.map(x=>[x.status,x.area])));
});

test('referência fora do padrão não entra na faixa', () => {
  const good=[[40,13],[40,14],[38,15],[42,13],[39,14]].map(([a,b])=>refFromEllipse(a,b));
  const withBad=C.buildShapeModel([{label:'g',views:good.concat([refFromEllipse(40,38)])}]);
  const clean=C.buildShapeModel([{label:'g',views:good}]);
  const f=blobFeat(40,26);
  assert.ok(Math.abs(C.modelDistance(f,withBad).d - C.modelDistance(f,clean).d) < 1e-9);
});

test('sobreposição: fração coberta da menor caixa, marcação e remoção de duplicadas', () => {
  const A={x0:0,y0:0,x1:100,y1:100}, B={x0:10,y0:10,x1:50,y1:50}, D={x0:90,y0:0,x1:150,y1:100}, E={x0:300,y0:300,x1:320,y1:320};
  assert.strictEqual(C.overlapRatio(A,B), 1);             // B inteira dentro de A
  assert.ok(Math.abs(C.overlapRatio(A,D) - 1000/6000) < 1e-9);
  assert.strictEqual(C.overlapRatio(A,E), 0);
  assert.deepStrictEqual(C.overlapFlags([A,B,D,E], 0.5), [true,true,false,false]);
  assert.deepStrictEqual(C.overlapFlags([A,B,D,E], 0.1), [true,true,true,false]);
  const kept=C.dedupeBoxes([A,B,D,E], 0.5);
  assert.deepStrictEqual(kept, [A,D,E]);                  // fica a maior de cada par acima da tolerância
});

test('referências de foto com várias sementes: só as de boa qualidade passam', () => {
  const w=700,h=420,g=new Uint8Array(w*h).fill(205);
  const draw=(cx,cy,a,b,ang)=>{const t=ang*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=x-cx,dy=y-cy,u=dx*c+dy*s,v=-dx*s+dy*c;if((u/a)**2+(v/b)**2<=1)g[y*w+x]=40;}};
  draw(100,90,42,15,10); draw(250,90,40,14,-20); draw(400,95,41,15,5);        // 3 boas
  draw(18,300,40,14,0);                                                        // encosta na borda
  draw(200,300,40,14,90); draw(229,300,40,14,90);                              // par encostado
  draw(330,300,7,3,0);                                                         // farelo
  draw(560,300,40,14,30);                                                      // vai ser desfocada
  // desfoque forte só em volta da última
  const src=g.slice(), R=9;
  for(let y=230;y<370;y++)for(let x=490;x<630;x++){let s=0,n=0;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){s+=src[(y+dy)*w+x+dx];n++;}g[y*w+x]=Math.round(s/n);}
  const mask=C.fillHoles(C.segment(g,w,h,{}),w,h);
  const cands=C.referenceCandidates(g,mask,w,h,{dark:true});
  const ok=cands.filter(c=>c.ok);
  assert.strictEqual(ok.length,3,JSON.stringify(cands.map(c=>[c.ok,c.reason,c.blob.x0,c.blob.y0,c.sharp&&c.sharp.toFixed(2)])));
  const reasons=cands.filter(c=>!c.ok).map(c=>c.reason).sort();
  for (const r of ['borda','encostada','desfocada']) assert.ok(reasons.some(x=>x.includes(r)), 'faltou motivo '+r+': '+reasons);
});

test('bandeja densa: papel entre sementes pequenas não é tapado (furos relativos ao tamanho da semente)', () => {
  // grade apertada de sementes pequenas (~25x10) com bolsões de papel menores que 0,04% da foto
  const w=900,h=700,rgba=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++){rgba[i*4]=rgba[i*4+1]=rgba[i*4+2]=210;rgba[i*4+3]=255;}
  const seeds=[];
  for(let r=0;r<12;r++)for(let c=0;c<16;c++){const cx=120+c*42+(r%2)*21, cy=110+r*40; seeds.push([cx,cy,24,10,(r*37+c*53)%180]);}
  for(const [cx,cy,a,b,ang] of seeds){const t=ang*Math.PI/180,co=Math.cos(t),si=Math.sin(t);
    for(let y=cy-a;y<=cy+a;y++)for(let x=cx-a;x<=cx+a;x++){const dx=x-cx,dy=y-cy,u=dx*co+dy*si,v=-dx*si+dy*co;if((u/a)**2+(v/b)**2<=1){const i=(y*w+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=45;}}}
  const seg=C.segmentSeeds(rgba,w,h,{});
  const bl=C.components(seg.mask,w,h,30);
  const biggest=Math.max(...bl.map(b=>b.area));
  assert.ok(biggest < 6*Math.PI*24*10, 'virou um aglomerado gigante: '+biggest+' (L='+seg.L.toFixed(1)+')');
});

test('moldes em aglomerado grande e denso (40 sementes encostadas) — conta perto do certo e rápido', () => {
  const w=520,h=420,els=[];
  for(let r=0;r<8;r++)for(let c=0;c<5;c++)els.push([62+c*77+(r%2)*14, 40+r*28, 40,14, (r%2)?6:-6]);   // fileiras paralelas encostadas (ponta com ponta e lado a lado)
  const m=maskEllipses(w,h,els);
  const bl=C.components(m,w,h,1); assert.ok(bl.length<=3,'deveria ser um aglomerado só: '+bl.length);
  const t=Date.now();
  const n=bl.reduce((s,b)=>s+C.fitEllipses(b,w,40,14,200).length,0);
  const ms=Date.now()-t;
  assert.ok(Math.abs(n-els.length)<=2, 'moldes: '+n+' de '+els.length);
  assert.ok(ms<4000, 'lento: '+ms+' ms');
});

test('cores: peça separada que é claramente uma semente fica verde; laranja só para moldes estimados', () => {
  const w=420,h=200, els=[[60,40,40,14,0],[300,40,40,14,90],[360,160,40,14,30],[150,120,40,14,0],[228,120,40,14,0]];   // par ponta com ponta (watershed separa)
  const all=C.detectSeeds(maskEllipses(w,h,els),w,h,[],{minArea:30,useSize:true}), r=all.filter(x=>x.status!=='rejeitado');
  assert.strictEqual(r.length,5);
  assert.strictEqual(r.filter(x=>x.status==='grupo').length,0,JSON.stringify(r.map(x=>x.status)));
  assert.ok(all.maskArea>0 && Math.abs(all.estimate-5)<=1, 'estimativa por área: '+all.estimate);
});

test('YOLO no navegador: letterbox e decodificação (saída bruta com NMS e saída end2end)', () => {
  // foto 1000x500 → modelo 640: escala 0,64 → 640x320, faixa cinza de 160 px em cima e embaixo
  const lb=C.letterboxParams(1000,500,640);
  assert.ok(Math.abs(lb.r-0.64)<1e-9); assert.strictEqual(lb.px,0); assert.strictEqual(lb.py,160);
  // saída bruta [1, 4+nc, N]: 3 candidatos, 2 quase iguais (NMS deve juntar), 1 abaixo da certeza
  const N=3, nc=1, C2=4+nc, d=new Float32Array(C2*N);
  const put=(i,cx,cy,w,h,s)=>{d[0*N+i]=cx;d[1*N+i]=cy;d[2*N+i]=w;d[3*N+i]=h;d[4*N+i]=s;};
  put(0, 320,240, 64,32, 0.9);  put(1, 322,241, 64,32, 0.8);  put(2, 100,300, 40,40, 0.1);
  const r=C.decodeYolo(d,[1,C2,N],{conf:0.25,iou:0.5,lb,maxDet:1000});
  assert.strictEqual(r.length,1);
  const b=r[0];  // centro 320,240 no modelo → (320-0)/0,64=500, (240-160)/0,64=125 na foto
  assert.ok(Math.abs((b.x0+b.x1)/2-500)<1e-6 && Math.abs((b.y0+b.y1)/2-125)<1e-6, JSON.stringify(b));
  assert.ok(Math.abs((b.x1-b.x0)-100)<1e-6 && Math.abs((b.y1-b.y0)-50)<1e-6);
  // end2end [1, N, 6]: x1,y1,x2,y2,score,cls
  const e=new Float32Array([288,224,352,256,0.9,0,  0,0,10,10,0.05,0]);
  const r2=C.decodeYolo(e,[1,2,6],{conf:0.25,iou:0.5,lb,maxDet:1000});
  assert.strictEqual(r2.length,1); assert.ok(Math.abs(r2[0].x0-450)<1e-6 && Math.abs(r2[0].y0-100)<1e-6);
});

test('redimensionamento igual ao OpenCV INTER_LINEAR (mesmo pré-processamento do treino)', () => {
  const fx=JSON.parse(require('fs').readFileSync(__dirname+'/fixtures/cv2_linear.json'));
  const h=fx.src.length,w=fx.src[0].length, rgba=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;rgba[i]=fx.src[y][x][0];rgba[i+1]=fx.src[y][x][1];rgba[i+2]=fx.src[y][x][2];rgba[i+3]=255;}
  for(const k of Object.keys(fx.out)){const [nw,nh]=k.split('x').map(Number);const r=C.resizeLinear(rgba,w,h,nw,nh);let maxd=0;
    for(let y=0;y<nh;y++)for(let x=0;x<nw;x++)for(let c=0;c<3;c++)maxd=Math.max(maxd,Math.abs(r[(y*nw+x)*4+c]-fx.out[k][y][x][c]));
    assert.ok(maxd<=1,'diferença máxima '+maxd+' em '+k);}
});

test('lê os metadados de dentro do .onnx (classes, resolução e certeza calibrada) — sem precisar de .json', { skip: !require('fs').existsSync(__dirname + '/fixtures/modelo/modelo_sementes_meta.onnx') && 'modelo de exemplo não incluído no repositório (veja tests/fixtures/LEIA-ME.md)' }, () => {
  const fs=require('fs'), F=__dirname+'/fixtures/modelo/';
  const m=C.onnxMetadata(new Uint8Array(fs.readFileSync(F+'modelo_sementes_meta.onnx')));
  assert.strictEqual(m.imgsz, '[640, 640]'); assert.strictEqual(m.names, "{0: 'semente'}");
  assert.strictEqual(m.anotador_conf, '0.4'); assert.strictEqual(m.anotador_max_det, '582');
  const cfg=C.modelConfigFromMeta(m);
  assert.deepStrictEqual(cfg, {imgsz:640, classes:['semente'], conf:0.4, max_det:582});
  const sem=C.modelConfigFromMeta(C.onnxMetadata(new Uint8Array(fs.readFileSync(F+'modelo_sementes.onnx'))));   // .onnx antigo, sem certeza gravada
  assert.strictEqual(sem.imgsz,640); assert.deepStrictEqual(sem.classes,['semente']); assert.strictEqual(sem.conf,undefined);
  assert.deepStrictEqual(C.modelConfigFromMeta({names:"{0: 'girassol', 1: \"milho d'água\", 2: 'soja'}"}).classes, ['girassol',"milho d'água",'soja']);
});

// ---------- sementes coloridas (milho): cor + brilho ----------
function corn(w, h) {   // fundo branco; semente laranja com germe creme que encosta na ponta
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, ex = (x - w / 2) / (w * 0.28), ey = (y - h / 2) / (h * 0.4);
    let c = [250, 250, 249];
    if (ex * ex + ey * ey <= 1) {
      c = [240, 150, 30];                                              // corpo laranja
      const gx = (x - w / 2) / (w * 0.12), gy = (y - h * 0.38) / (h * 0.3);
      if (gx * gx + gy * gy <= 1 || y < h * 0.2) c = [246, 238, 214];   // germe + ponta creme (brilho ≈ fundo)
    }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
}
test('milho: o germe claro (mesmo brilho do fundo) continua dentro da semente', () => {
  const w = 200, h = 260, d = corn(w, h);
  const off = C.segmentSeeds(d, w, h, { fillAll: true, color: false });
  const on = C.segmentSeeds(d, w, h, { fillAll: true });
  const area = m => m.reduce((a, v) => a + v, 0);
  const real = Math.PI * (w * 0.28) * (h * 0.4);
  assert.ok(area(off.mask) < 0.8 * real, 'sem cor a semente sai cortada (confirma o defeito)');
  assert.ok(on.colored, 'reconhece semente colorida');
  const blobs = C.components(on.mask, w, h, 50);
  assert.equal(blobs.length, 1, 'uma semente só');
  assert.ok(Math.abs(blobs[0].area - real) / real < 0.1, 'área ≈ semente inteira: ' + blobs[0].area + ' × ' + Math.round(real));
});
test('girassol em papel com manchas amareladas: a cor NÃO entra (semente preta)', () => {
  const w = 240, h = 200, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let c = [228, 228, 222];
    if (Math.hypot(x - 180, y - 50) < 22) c = [222, 205, 150];                       // mancha amarelada no papel
    const ex = (x - 90) / 50, ey = (y - 110) / 18;
    if (ex * ex + ey * ey <= 1) c = [30, 30, 32];                                    // semente preta
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  const r = C.segmentSeeds(d, w, h, {});
  assert.ok(!r.colored, 'semente preta: cor desligada');
  const blobs = C.components(r.mask, w, h, 30);
  assert.equal(blobs.length, 1, 'só a semente, sem a mancha');
});

// ---------- área útil (polígono) ----------
test('polígono: ponto dentro/fora e máscara com a área certa', () => {
  const poly = [[10, 10], [90, 10], [90, 60], [10, 60]];
  assert.ok(C.pointInPoly(50, 30, poly)); assert.ok(!C.pointInPoly(5, 30, poly)); assert.ok(!C.pointInPoly(50, 70, poly));
  const m = C.polygonMask(poly, 100, 80);
  const a = m.reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(a - 80 * 50) <= 100, 'área ' + a);
  const tri = C.polygonMask([[0, 0], [100, 0], [0, 80]], 100, 80).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(tri - 4000) < 120, 'triângulo ' + tri);
});
test('fora da área vira cor da bandeja: objetos fora não são detectados', () => {
  const w = 200, h = 160, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let c = [150, 100, 60];                             // madeira (fora)
    if (x >= 30 && x < 170 && y >= 20 && y < 140) c = [245, 245, 245];             // bandeja branca
    if (Math.hypot(x - 80, y - 80) < 12 || Math.hypot(x - 120, y - 60) < 12) c = [30, 30, 30];   // 2 sementes dentro
    if (Math.hypot(x - 12, y - 12) < 8) c = [20, 20, 20];                          // "semente" na madeira
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  const poly = [[32, 22], [168, 22], [168, 138], [32, 138]];
  const inside = C.polygonMask(poly, w, h), dd = C.fillOutside(d, w, h, inside);
  const r = C.segmentSeeds(dd, w, h, {});
  for (let i = 0; i < r.mask.length; i++) r.mask[i] &= inside[i];
  assert.equal(C.components(r.mask, w, h, 30).length, 2);
});
test('sementes coloridas: faixa cinza (parede/sombra da bandeja) não vira semente', () => {
  const w = 240, h = 180, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let c = [245, 245, 243];
    if (y < 22) c = [150, 152, 155];                                                  // parede cinza no topo
    for (const [cx, cy] of [[60, 90], [120, 100], [180, 80]]) {
      const ex = (x - cx) / 22, ey = (y - cy) / 14; if (ex * ex + ey * ey <= 1) c = [240, 160, 40];   // milho
    }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  const r = C.segmentSeeds(d, w, h, {});
  assert.ok(r.colored);
  assert.equal(C.components(r.mask, w, h, 30).length, 3, 'só os 3 milhos');
});
test('sementes amarelas: borda azul da bandeja (tom oposto) não vira semente', () => {
  const w = 240, h = 180, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let c = [245, 245, 243];
    if (x > 215 && y > 40 && y < 140) c = [40, 110, 190];                             // borda azul
    for (const [cx, cy] of [[60, 90], [120, 100], [170, 70]]) {
      const ex = (x - cx) / 22, ey = (y - cy) / 14; if (ex * ex + ey * ey <= 1) c = [240, 160, 40];
    }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  const r = C.segmentSeeds(d, w, h, {});
  assert.equal(C.components(r.mask, w, h, 30).length, 3, 'só os 3 milhos');
});
test('milho encostado na parede cinza: a parede grudada sai, a semente fica', () => {
  const w = 240, h = 180, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let c = [245, 245, 243];
    if (x > 200) c = [150, 152, 155];                                                  // parede cinza à direita
    const ex = (x - 180) / 22, ey = (y - 90) / 14; if (ex * ex + ey * ey <= 1) c = [240, 160, 40];   // milho encostado
    const fx = (x - 80) / 22, fy = (y - 90) / 14; if (fx * fx + fy * fy <= 1) c = [240, 160, 40];
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  const r = C.segmentSeeds(d, w, h, {});
  const bl = C.components(r.mask, w, h, 30);
  assert.equal(bl.length, 2, 'duas sementes');
  const big = Math.max(...bl.map(b => b.area)), seed = Math.PI * 22 * 14;
  assert.ok(big < seed * 1.4, 'a semente encostada não leva a parede junto: ' + big + ' × ' + Math.round(seed));
});

// ---------- recortes ----------
test('plano de recortes: cobre tudo, sobreposição mínima e último recorte encostado na borda', () => {
  assert.deepEqual(C.tileStarts(0, 500, 640, 128), [0]);
  assert.deepEqual(C.tileStarts(0, 2560, 960, 192), [0, 768, 1536, 1600]);
  const plan = C.tilePlan({ X0: 0, Y0: 0, X1: 2560, Y1: 1440 }, 960, 192);
  assert.equal(plan.length, 4 * 2);
  for (const t of plan) { assert.ok(t.w === 960 && t.h === 960); assert.ok(t.x + t.w <= 2560 && t.y + t.h <= 1440); }
  // cobertura: todo pixel em algum recorte
  for (const [x, y] of [[0, 0], [2559, 1439], [1280, 720], [959, 500], [1599, 1000]])
    assert.ok(plan.some(t => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h), `${x},${y}`);
  // retângulo da área útil
  const r = C.tilePlan({ X0: 500, Y0: 40, X1: 1900, Y1: 1400 }, 960, 192);
  assert.ok(r.every(t => t.x >= 500 && t.y >= 40 && t.x + t.w <= 1900 && t.y + t.h <= 1400));
});
test('junção dos recortes: semente na sobreposição conta 1 vez; pedaço cortado na borda não conta', () => {
  const b = { X0: 0, Y0: 0, X1: 2000, Y1: 1000 };
  const tA = { x: 0, y: 0, w: 1000, h: 1000 }, tB = { x: 800, y: 0, w: 1000, h: 1000 };
  const seedFullA = { x0: 850, y0: 100, x1: 930, y1: 150, score: 0.9, cls: 0 };       // dentro dos dois recortes
  const seedFullB = { x0: 851, y0: 101, x1: 931, y1: 151, score: 0.85, cls: 0 };
  const partialA = { x0: 960, y0: 500, x1: 999, y1: 550, score: 0.7, cls: 0 };         // cortada na borda de A
  const wholeB = { x0: 960, y0: 500, x1: 1040, y1: 550, score: 0.88, cls: 0 };
  const dets = [[seedFullA, tA], [seedFullB, tB], [partialA, tA], [wholeB, tB]].map(([d, t]) => Object.assign({}, d, { edge: C.tileEdge(d, t, b) }));
  assert.ok(dets[2].edge && !dets[3].edge && !dets[0].edge);
  const m = C.mergeTiles(dets);
  assert.equal(m.length, 2);
  assert.ok(m.some(d => d.x1 === 1040), 'fica a semente inteira');
  // semente grande demais: encosta na borda nos dois recortes → não pode sumir
  const big = [{ x0: 790, y0: 10, x1: 1010, y1: 60, score: 0.8, cls: 0 }, { x0: 792, y0: 12, x1: 1012, y1: 62, score: 0.75, cls: 0 }];
  const bd = [Object.assign({}, big[0], { edge: C.tileEdge(big[0], tA, b) }), Object.assign({}, big[1], { edge: C.tileEdge(big[1], tB, b) })];
  assert.ok(bd[0].edge && bd[1].edge);
  assert.equal(C.mergeTiles(bd).length, 1);
});
test('recorte RGBA e aviso de escala', () => {
  const W = 4, H = 3, d = new Uint8ClampedArray(W * H * 4).map((_, i) => i % 256);
  const c = C.cropRGBA(d, W, 1, 1, 2, 2);
  assert.deepEqual(Array.from(c.slice(0, 4)), Array.from(d.slice((1 * W + 1) * 4, (1 * W + 1) * 4 + 4)));
  assert.deepEqual(Array.from(c.slice(8, 12)), Array.from(d.slice((2 * W + 1) * 4, (2 * W + 1) * 4 + 4)));
  const dets = Array.from({ length: 9 }, (_, i) => ({ x0: 0, y0: 0, x1: 160, y1: 100 }));
  assert.equal(C.scaleRatio(dets, 2560, 1440, { tile: 640, seed_px: 80 }), 2);
  assert.equal(C.scaleRatio(dets, 2560, 1440, { tile: 0, seed_rel: 0.0625 }), 1);
  assert.equal(C.scaleRatio(dets.slice(0, 3), 2560, 1440, { tile: 640, seed_px: 80 }), null);
  assert.equal(C.scaleRatio(dets, 2560, 1440, {}), null);   // modelo antigo, sem a informação
  const cfg = C.modelConfigFromMeta({ imgsz: '[640, 640]', anotador_tile: '640', anotador_overlap: '139', anotador_seed_px: '80.0', anotador_seed_rel: '0.03125', anotador_iou: '0.5' });
  assert.equal(cfg.iou, 0.5);
  assert.deepEqual([cfg.tile, cfg.overlap, cfg.seed_px, cfg.seed_rel], [640, 139, 80, 0.03125]);
});

// ---------- máscara colorida por caixa ----------
test('máscara colorida: cada caixa uma cor, vizinhas diferentes, sem caixa = cinza', () => {
  const w = 120, h = 40, mask = new Uint8Array(w * h);
  const disk = (cx, cy, r) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) mask[y * w + x] = 1; };
  disk(15, 20, 8); disk(32, 20, 8); disk(90, 20, 8);                 // 2 encostadas + 1 sem caixa
  const boxes = [{ x0: 7, y0: 12, x1: 23, y1: 28 }, { x0: 24, y0: 12, x1: 40, y1: 28 }];
  const pal = [[37, 99, 235], [236, 72, 153], [124, 58, 237], [250, 204, 21], [34, 197, 94], [239, 68, 68]];
  const r = C.colorMaskByBoxes(mask, w, h, boxes, pal);
  assert.notEqual(r.colors[0], r.colors[1], 'vizinhas com cores diferentes');
  const at = (x, y) => Array.from(r.rgba.slice((y * w + x) * 4, (y * w + x) * 4 + 3));
  assert.deepEqual(at(15, 20), pal[r.colors[0]]); assert.deepEqual(at(32, 20), pal[r.colors[1]]);
  assert.ok(r.unassigned[20 * w + 90] === 1 && r.unassigned[20 * w + 15] === 0, 'semente sem caixa marcada como não contada');
  assert.equal(r.rgba[(5 * w + 60) * 4 + 3], 0, 'fundo transparente');
  // muitas caixas em fileira: nenhuma vizinha igual
  const row = Array.from({ length: 30 }, (_, i) => ({ x0: i * 10, y0: 0, x1: i * 10 + 10, y1: 10 }));
  const c = C.colorBoxes(row, 6);
  for (let i = 1; i < 30; i++) assert.notEqual(c[i], c[i - 1]);
});
test('máscara usa a divisão real da detecção (não corta reto onde as caixas se sobrepõem)', () => {
  const w = 60, h = 30, mask = new Uint8Array(w * h).fill(0), owner = new Int32Array(w * h).fill(-1);
  for (let y = 5; y < 25; y++) for (let x = 5; x < 55; x++) { mask[y * w + x] = 1; owner[y * w + x] = x < 20 + (y - 5) ? 7 : 9; }   // divisa diagonal
  const boxes = [{ x0: 5, y0: 5, x1: 45, y1: 25, mid: 7 }, { x0: 20, y0: 5, x1: 55, y1: 25, mid: 9 }];
  const r = C.colorMaskByBoxes(mask, w, h, boxes, [[255, 0, 0], [0, 0, 255], [0, 255, 0]], 255, { owner });
  const col = (x, y) => Array.from(r.rgba.slice((y * w + x) * 4, (y * w + x) * 4 + 3)).join();
  // (30,20): x < 20+15 → dono 7 = caixa 0; (40,8): x >= 23 → dono 9 = caixa 1 (mesmo estando dentro das duas caixas)
  const c0 = [[255, 0, 0], [0, 0, 255], [0, 255, 0]][r.colors[0]].join(), c1 = [[255, 0, 0], [0, 0, 255], [0, 255, 0]][r.colors[1]].join();
  assert.equal(col(30, 20), c0); assert.equal(col(40, 8), c1);
  // sem o mapa: regra do centro (comportamento antigo)
  const r2 = C.colorMaskByBoxes(mask, w, h, boxes, [[255, 0, 0], [0, 0, 255], [0, 255, 0]], 255);
  assert.ok(r2.unassigned.every(v => v === 0));
});
test('detecção devolve o dono de cada pixel', () => {
  const w = 80, h = 40, mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x - 20) / 12) ** 2 + ((y - 20) / 8) ** 2 <= 1 || ((x - 44) / 12) ** 2 + ((y - 20) / 8) ** 2 <= 1) mask[y * w + x] = 1;
  const res = C.detectSeeds(mask, w, h, [], { useSize: true, split: true, sens: 0.39 });
  assert.ok(res.owner && res.owner.length === w * h);
  const a = res.owner[20 * w + 18], b = res.owner[20 * w + 46];
  assert.ok(a >= 0 && b >= 0 && a !== b, 'as duas sementes têm donos diferentes');
});
