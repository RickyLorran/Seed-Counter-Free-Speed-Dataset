// copia o anotador já montado (dist/seed-counter.html) para dentro do programa
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'dist', 'seed-counter.html');
if (!fs.existsSync(src)) throw new Error('rode "node build.js" na pasta do anotador antes');
fs.mkdirSync(path.join(__dirname, 'app'), { recursive: true });
fs.copyFileSync(src, path.join(__dirname, 'app', 'index.html'));
fs.copyFileSync(path.join(__dirname, 'build', 'icon.png'), path.join(__dirname, 'app', 'icon.png'));
console.log('app/index.html pronto');
