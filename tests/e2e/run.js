// uso: node run.js img.rgb W H [opcoes-json] → JSON de caixas (mesmo pipeline do app)
const C=require('/home/claude/anotador/src/core.js');const fs=require('fs');
const [,,file,W,H,o]=process.argv;const w=+W,h=+H;const opts=Object.assign({sens:0.4,useSize:true,minArea:30,flatten:true},o?JSON.parse(o):{});
const rgb=fs.readFileSync(file);const rgba=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){rgba[i*4]=rgb[i*3];rgba[i*4+1]=rgb[i*3+1];rgba[i*4+2]=rgb[i*3+2];rgba[i*4+3]=255;}
const raw=C.toGray(rgba,w,h);let g=opts.flatten?C.flattenIllumination(raw,w,h):raw;
const dark=C.darkSeeds(g,w,h);
if(opts.flatten&&opts.local!==false){const L=C.estimateSeedLength(g,w,h,dark);if(L>6)g=C.flattenLocal(raw,w,h,L*0.75,dark);}
const so={invert:!dark};if(opts.thr!=null)so.threshold=opts.thr;
let m=C.segment(g,w,h,so);if(opts.edges!==false)m=C.refineByEdges(g,m,w,h,dark);
m=C.fillHoles(C.smoothMask(m,w,h,Math.max(1,Math.round(Math.max(w,h)/600))),w,h,Math.round(0.0004*w*h));
const r=C.detectSeeds(m,w,h,[],opts).filter(x=>x.status!=='rejeitado');
console.log(JSON.stringify({otsu:Math.round(C.lastThreshold),n:r.length,boxes:r.map(b=>[b.x0,b.y0,b.x1,b.y1,b.status])}));
