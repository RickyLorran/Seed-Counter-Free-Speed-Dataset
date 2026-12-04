// Gera dist/seed-counter.html com tudo embutido (um único arquivo, sem rede, sem Web Worker).
// Inclui libheif-js 1.23 (LGPL-3.0, ver src/vendor/libheif.LICENSE) para ler fotos HEIC de iPhone,
// as fontes Barlow / Barlow Condensed / IBM Plex Mono (SIL OFL 1.1) e o símbolo do Seed Counter (src/brand/logo.svg).
const fs = require('fs'), path = require('path');
const src = p => fs.readFileSync(path.join(__dirname, 'src', p), 'utf8');
const b64 = p => fs.readFileSync(path.join(__dirname, 'src', p)).toString('base64');

const fonts = [
  ['Barlow', 400, 'barlow-latin-400-normal'], ['Barlow', 500, 'barlow-latin-500-normal'],
  ['Barlow', 600, 'barlow-latin-600-normal'], ['Barlow', 700, 'barlow-latin-700-normal'],
  ['Barlow Condensed', 600, 'barlow-condensed-latin-600-normal'], ['Barlow Condensed', 700, 'barlow-condensed-latin-700-normal'],
  ['IBM Plex Mono', 500, 'ibm-plex-mono-latin-500-normal'], ['IBM Plex Mono', 600, 'ibm-plex-mono-latin-600-normal'],
].map(([fam, wt, f]) => `@font-face{font-family:"${fam}";font-style:normal;font-weight:${wt};font-display:swap;src:url(data:font/woff2;base64,${b64('brand/' + f + '.woff2')}) format("woff2")}`).join('\n');

let html = src('app.html')
  .replace('/*__FONTS__*/', () => fonts)
  .split('__LOGO__').join('data:image/svg+xml;base64,' + b64('brand/logo.svg'));
// motor do YOLO no navegador (ONNX Runtime Web, MIT): módulo ES embutido + binário WebAssembly comprimido (gzip, base64).
// O binário só é descomprimido quando a pessoa carrega um modelo — o anotador continua abrindo rápido.
{
  const tag = '<script type="module" src="vendor/ort.webgpu.bundle.min.mjs"></script>';
  if (!html.includes(tag)) throw new Error('faltou ' + tag);
  let mod = src('vendor/ort.webgpu.bundle.min.mjs');
  const m = mod.match(/export\{([^}]*)\}\s*;?\s*(\/\/# sourceMappingURL=.*)?\s*$/);
  if (!m) throw new Error('ORT: export não encontrado');
  const pairs = m[1].split(',').map(x => x.trim().split(/\s+as\s+/));
  const obj = pairs.map(([local, name]) => `${name || local}:${local}`).join(',');
  mod = mod.slice(0, m.index) + `;window.ort={${obj}};window.dispatchEvent(new Event('ort-pronto'));`;
  mod = mod.replace(/<\/script/gi, '<\\/script');
  const gz = fs.readFileSync(path.join(__dirname, 'src', 'vendor', 'ort-wasm-simd-threaded.asyncify.wasm.gz')).toString('base64');
  html = html.replace(tag, () => `<script>window.__ORT_WASM_GZ="${gz}";</script>\n<script type="module">\n${mod}\n</script>`);
}
for (const f of ['vendor/libheif-bundle.js', 'core.js', 'app.js']) {
  const code = src(f).replace(/<\/script/gi, '<\\/script');
  const tag = `<script src="${f}"></script>`;
  if (!html.includes(tag)) throw new Error('faltou ' + tag);
  html = html.replace(tag, () => `<script>\n${code}\n</script>`);
}
if (html.includes('__LOGO__') || html.includes('__FONTS__')) throw new Error('placeholder sobrando');
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'seed-counter.html'), html);
console.log('ok', html.length, 'bytes');
