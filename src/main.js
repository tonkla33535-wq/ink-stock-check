// โปรแกรมหลัก: เปิดเซิร์ฟเวอร์ หน้าต่าง ไอคอนมุมจอ ตัวเฝ้ากล้อง และการอัปเดต
const { app, BrowserWindow, Tray, Menu, dialog, safeStorage, powerSaveBlocker, session, shell } = require('electron'), path = require('path'), fs = require('fs');
const { Store } = require('./store.js'), { Camera } = require('./camera.js'), { createServer } = require('./server.js');
const PORT = +process.env.STOCK_PORT || 8321, hidden = process.argv.includes('--hidden'), ICON = path.join(__dirname, '..', 'web', 'icon.png');
if (process.env.STOCK_DATA) app.setPath('userData', process.env.STOCK_DATA);
if (!app.requestSingleInstanceLock()) { app.quit(); return; }
let win, watcher, tray, S, store, quitting = false, url = `http://localhost:${PORT}/`;
const ffmpeg = () => require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

function page(show, q = '') {
  const w = new BrowserWindow({ width: 1180, height: 860, show, icon: ICON, autoHideMenuBar: true, title: 'Stock Check', backgroundColor: '#ffffff', webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: !q } });
  w.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { action: 'deny' }; }); w.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url)) e.preventDefault(); });
  w.loadURL(url + q); return w;
}
// แปลงหน้ารายงานเป็น PDF ทีละงาน ใช้ได้ทั้งจากคอมและมือถือ
let line = Promise.resolve(); const FOOT = '<div style="width:100%;font-size:11px;text-align:center;color:#444">หน้า <span class="pageNumber"></span> จาก <span class="totalPages"></span></div>';
const pdf = q => line = line.catch(() => { }).then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } }); let t;
  try { return await Promise.race([(async () => { await w.loadURL(url + q); await w.webContents.executeJavaScript('document.fonts.ready.then(() => 1)'); return w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: FOOT, margins: { top: .55, bottom: .65, left: .55, right: .55 } }); })(), new Promise((_, no) => t = setTimeout(no, 45000, new Error('timeout')))]); } finally { clearTimeout(t); w.destroy(); }
});
function open() { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; } win = page(true); win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } }); win.on('closed', () => win = null); }
// ตัวเฝ้ากล้องเป็นหน้าต่างซ่อน เปิดปิดตามการตั้งค่า shelf/watch
let sig = ''; function syncWatch() {
  const w = store.get('shelf/watch'), s = w && w.on ? JSON.stringify([w.since, w.every, w.who, w.src]) : ''; if (s === sig) return; sig = s; if (watcher) { watcher.destroy(); watcher = null; } if (!s) return;
  const me = watcher = page(false, '?watch=1'); me.webContents.on('render-process-gone', () => { if (watcher !== me) return; me.destroy(); watcher = null; sig = ''; setTimeout(syncWatch, 5000); });
}

function updates() {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return null;
  const { autoUpdater: u } = require('electron-updater'); u.autoDownload = true; u.autoInstallOnAppQuit = false; u.logger = null; let msg = '', ready = null, manual = false; const idle = +process.env.STOCK_IDLE_MS || 5 * 60000;
  u.on('update-not-available', () => msg = 'เป็นเวอร์ชันล่าสุดแล้ว'); u.on('update-available', i => msg = `กำลังดาวน์โหลดเวอร์ชัน ${i.version}`); u.on('error', e => { console.error('update', e.message); msg = 'ตรวจอัปเดตไม่สำเร็จ จะลองใหม่ภายหลัง'; }); u.on('update-downloaded', i => { ready = i.version; msg = `เวอร์ชัน ${i.version} พร้อมแล้ว จะติดตั้งเองเมื่อไม่มีคนใช้งาน 5 นาที`; });
  const on = () => S.cfg().autoUpdate !== false, check = async force => { if (!force && !on()) return; if (ready) return; manual = !!force; msg = 'กำลังตรวจอัปเดต'; try { await u.checkForUpdates(); } catch { } };
  setTimeout(check, 15000); setInterval(check, 4 * 36e5);
  setInterval(() => { if (!ready || !(on() || manual) || quitting || Date.now() - S.state.lastUse < idle) return; try { store.backup('before-update'); } catch (e) { console.error(e.message); return; } quitting = true; u.quitAndInstall(true, true); }, Math.min(30000, idle));
  return { check: () => check(true), state: () => ({ msg }) };
}

app.on('second-instance', open); app.on('window-all-closed', () => { });
app.on('before-quit', () => { quitting = true; }); app.on('will-quit', () => { if (S) S.close(); if (store) store.close(); store = S = null; });
app.whenReady().then(async () => {
  const dir = path.join(app.getPath('userData'), 'data'); fs.mkdirSync(dir, { recursive: true }); store = new Store(dir);
  const can = safeStorage.isEncryptionAvailable(), seal = v => can ? 'e:' + safeStorage.encryptString(v).toString('base64') : 'p:' + v, unseal = v => v.startsWith('e:') ? safeStorage.decryptString(Buffer.from(v.slice(2), 'base64')) : v.slice(2);
  const lic = path.join(__dirname, '..', 'LICENSE'), upd = { check: () => { }, state: () => null }; S = createServer({ store, camera: new Camera(ffmpeg()), port: PORT, version: app.getVersion(), seal, unseal, updater: upd, pdf, license: fs.readFileSync(lic, 'utf8') + '\n\n' + fs.readFileSync(path.join(__dirname, '..', 'THIRD-PARTY-NOTICES.md'), 'utf8') });
  try { await S.listen(); } catch (e) { dialog.showErrorBox('Stock Check', e.code === 'EADDRINUSE' ? `มีโปรแกรมอื่นใช้พอร์ต ${PORT} อยู่ ปิดโปรแกรมนั้นแล้วเปิดใหม่` : 'เปิดโปรแกรมไม่ได้: ' + e.message); app.exit(1); return; }
  Object.assign(upd, updates());
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb((p === 'media' || p === 'clipboard-sanitized-write') && wc.getURL().startsWith(url))); session.defaultSession.setPermissionCheckHandler((wc, p, origin) => (p === 'media' || p === 'clipboard-sanitized-write') && url.startsWith(origin));
  session.defaultSession.on('will-download', (e, d) => d.once('done', (_, s) => { if (s === 'completed' && /\.pdf$/i.test(d.getSavePath())) shell.openPath(d.getSavePath()); }));
  if (app.isPackaged && !process.env.STOCK_DATA) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  powerSaveBlocker.start('prevent-app-suspension');
  const daily = () => { try { const d = new Date().toDateString(); if (store && store.kv('backupDay') !== d) { store.backup(); store.kv('backupDay', d); } } catch (e) { console.error('backup', e.message); } }; daily(); setInterval(daily, 36e5);
  tray = new Tray(ICON); tray.setToolTip('Stock Check'); tray.on('click', open); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'เปิดโปรแกรม', click: open }, { label: 'ปิดโปรแกรม (หยุดเฝ้ากล้องและมือถือใช้ไม่ได้)', click: () => { quitting = true; app.quit(); } }]));
  store.on('change', (c, p) => { if (c === 'shelf' && (p === 'shelf/watch' || p === 'shelf')) syncWatch(); }); syncWatch(); if (!hidden) open();
});
