// Seed Counter para Windows: o mesmo anotador (app/index.html) numa janela própria.
// Fotos e modelos continuam só no computador; nada é enviado para a internet.
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('app.seedcounter.desktop');
Menu.setApplicationMenu(null);

let win = null;
function criarJanela() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 680, show: false,
    title: 'Seed Counter', backgroundColor: '#F2F6FA',
    icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // links externos abrem no navegador; nada navega para fora do app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  // F11 tela cheia, F12 ferramentas (suporte), Ctrl+ / Ctrl- zoom da interface
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (i.key === 'F12') { win.webContents.toggleDevTools(); e.preventDefault(); }
    else if (i.control && (i.key === '=' || i.key === '+')) { win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); e.preventDefault(); }
    else if (i.control && i.key === '-') { win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); e.preventDefault(); }
    else if (i.control && i.key === '0') { win.webContents.setZoomLevel(0); e.preventDefault(); }
  });
}

app.whenReady().then(() => {
  // câmera (contagem ao vivo) liberada só para o próprio app; o resto, negado
  const ok = new Set(['media', 'mediaKeySystem', 'fullscreen', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, det) => cb(ok.has(perm) && (!det || !det.requestingUrl || det.requestingUrl.startsWith('file:'))));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ok.has(perm));
  // (testes automáticos) salva downloads direto numa pasta, sem a janela "Salvar como"
  if (process.env.ANOTADOR_DOWNLOAD_DIR) session.defaultSession.on('will-download', (e, item) => item.setSavePath(path.join(process.env.ANOTADOR_DOWNLOAD_DIR, item.getFilename())));
  criarJanela();
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
