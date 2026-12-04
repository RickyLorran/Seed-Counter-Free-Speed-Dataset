// Monta a versão online (GitHub Pages) em docs/: o mesmo app + manifesto e cache para instalar como app e usar offline.
// uso: node build.js && node pages.js
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'docs');
fs.mkdirSync(out, { recursive: true });
let html = fs.readFileSync(path.join(__dirname, 'dist', 'seed-counter.html'), 'utf8');
const head = `<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-192.png">
<script>if('serviceWorker' in navigator&&location.protocol==='https:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));</script>
</head>`;
if (!html.includes('</head>')) throw new Error('</head> não encontrado');
html = html.replace('</head>', head);
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'Seed Counter · Free Speed Dataset', short_name: 'Seed Counter',
  description: 'Anote sementes, treine YOLO e conte sementes — offline, as fotos não saem do aparelho.',
  start_url: './', scope: './', display: 'standalone', background_color: '#0B0B0B', theme_color: '#0B0B0B', lang: 'pt-BR',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
}, null, 1));
const ver = Date.now().toString(36);
fs.writeFileSync(path.join(out, 'sw.js'), `// cache para funcionar sem internet; sempre tenta a versão nova primeiro
const C='seed-counter-${ver}', FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r;}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));});
`);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('docs/ pronto (' + (html.length / 1e6).toFixed(1) + ' MB)');
