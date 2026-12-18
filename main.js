const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require('electron');
const path = require('path');
const https = require('https');
const pkg = require('./package.json');
const fs = require('fs');

let win;
let manual = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1000, minHeight: 650,
    backgroundColor: '#1c2430', title: 'Model Maker Dental',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  const file = path.join(__dirname, 'app', 'ModelMaker-Dental.html');
  if (!fs.existsSync(file)) {
    dialog.showErrorBox('Falta un archivo del programa', 'No se encontró app/ModelMaker-Dental.html dentro de la aplicación.\nSubí ese archivo a la carpeta "app" del repositorio y publicá una versión nueva.\n\nRuta buscada: ' + file);
  }
  win.loadFile(file).catch(err => dialog.showErrorBox('No se pudo abrir el programa', String(err && err.message || err)));
  win.webContents.on('did-fail-load', (e, code, desc) => dialog.showErrorBox('Error al cargar', desc + ' (' + code + ')'));
  win.webContents.on('render-process-gone', (e, d) => dialog.showErrorBox('El programa se cerró', 'Motivo: ' + d.reason));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
  win.on('page-title-updated', e => e.preventDefault());
  win.setTitle('Model Maker Dental  v' + pkg.version);
}

// ---------- actualizaciones ----------
const info = (message, detail) => dialog.showMessageBox(win, { type: 'info', message, detail, buttons: ['Aceptar'] });
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; };

function setupWindowsUpdater() {
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.on('update-available', i => { if (manual) info('Hay una versión nueva (' + i.version + ')', 'Se está descargando. Te aviso cuando esté lista.'); });
  autoUpdater.on('update-not-available', () => { if (manual) info('Tenés la última versión', 'Versión instalada: ' + pkg.version); manual = false; });
  autoUpdater.on('error', e => { if (manual) info('No se pudo buscar actualizaciones', String(e && e.message || e)); manual = false; });
  autoUpdater.on('update-downloaded', async i => {
    const r = await dialog.showMessageBox(win, { type: 'question', message: 'Versión ' + i.version + ' lista para instalar',
      detail: 'Se instala al reiniciar la aplicación. Guardá tu trabajo antes.', buttons: ['Reiniciar e instalar', 'Más tarde'], defaultId: 0, cancelId: 1 });
    if (r.response === 0) autoUpdater.quitAndInstall();
  });
  return () => autoUpdater.checkForUpdates().catch(() => {});
}

// Mac sin firma de Apple: no puede instalarse sola, así que avisa y abre la descarga
function setupNotifyUpdater() {
  return () => {
    const m = /github\.com[/:]([^/]+)\/([^/.]+)/.exec((pkg.repository && pkg.repository.url) || '');
    if (!m) return;
    https.get({ host: 'api.github.com', path: `/repos/${m[1]}/${m[2]}/releases/latest`, headers: { 'User-Agent': 'modelmaker-dental' } }, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', async () => {
        try {
          const rel = JSON.parse(d), v = String(rel.tag_name || '').replace(/^v/, '');
          if (v && newer(v, pkg.version)) {
            const r = await dialog.showMessageBox(win, { type: 'question', message: 'Hay una versión nueva (' + v + ')',
              detail: 'Descargá el instalador y abrilo para actualizar.', buttons: ['Ir a la descarga', 'Más tarde'], defaultId: 0, cancelId: 1 });
            if (r.response === 0) shell.openExternal(rel.html_url);
          } else if (manual) info('Tenés la última versión', 'Versión instalada: ' + pkg.version);
        } catch (e) { if (manual) info('No se pudo buscar actualizaciones', 'Revisá la conexión a internet.'); }
        manual = false;
      });
    }).on('error', () => { if (manual) info('No se pudo buscar actualizaciones', 'Revisá la conexión a internet.'); manual = false; });
  };
}

let check = () => {};
function buildMenu() {
  const mac = process.platform === 'darwin';
  const t = [
    ...(mac ? [{ label: app.name, submenu: [{ role: 'about', label: 'Acerca de' }, { type: 'separator' }, { role: 'hide', label: 'Ocultar' }, { role: 'quit', label: 'Salir' }] }] : []),
    { label: 'Archivo', submenu: [mac ? { role: 'close', label: 'Cerrar' } : { role: 'quit', label: 'Salir' }] },
    { label: 'Editar', submenu: [{ role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { role: 'selectAll', label: 'Seleccionar todo' }] },
    { label: 'Ver', submenu: [{ role: 'toggleDevTools', label: 'Herramientas de desarrollo' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Pantalla completa' }, { role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' }, { role: 'resetZoom', label: 'Tamaño normal' }] },
    { label: 'Ayuda', submenu: [
      { label: 'Buscar actualizaciones…', click: () => { manual = true; app.isPackaged ? check() : info('Modo desarrollo', 'Las actualizaciones solo funcionan en la app instalada.'); } },
      { label: 'Versión ' + pkg.version, enabled: false }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

app.whenReady().then(() => {
  createWindow(); buildMenu();
  if (app.isPackaged) {
    check = process.platform === 'darwin' ? setupNotifyUpdater() : setupWindowsUpdater();
    setTimeout(check, 4000);
  }
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
