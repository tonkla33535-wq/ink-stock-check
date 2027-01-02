// โปรแกรมหลัก: เปิดเซิร์ฟเวอร์ หน้าต่าง ไอคอนมุมจอ ตัวเฝ้ากล้อง และการอัปเดต
const { app, BrowserWindow, Tray, Menu, dialog, safeStorage, powerSaveBlocker, session, shell } = require('electron'), path = require('path'), fs = require('fs');
const { Store } = require('./store.js'), { Camera } = require('./camera.js'), { createServer } = require('./server.js'), { Place } = require('./place.js'), { Drive, findRoot } = require('./drive.js');
const PORT = +process.env.STOCK_PORT || 8321, hidden = process.argv.includes('--hidden'), ICON = path.join(__dirname, '..', 'web', 'icon.png');
// โฟลเดอร์ข้อมูลใช้ชื่อเดิมของโปรแกรม (productName ใน package.json) ห้ามเปลี่ยน ไม่งั้นข้อมูลเดิมจะหาไม่เจอ
if (process.env.STOCK_DATA) app.setPath('userData', process.env.STOCK_DATA);
if (!app.requestSingleInstanceLock()) { app.quit(); return; }
let win, watcher, tray, S, store, drive, quitting = false, url = `http://localhost:${PORT}/`;
const ffmpeg = () => require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

function page(show, q = '') {
  const w = new BrowserWindow({ width: 1180, height: 860, show, icon: ICON, autoHideMenuBar: true, title: 'คลังพร้อม', backgroundColor: '#ffffff', webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: !q } });
  w.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { action: 'deny' }; }); w.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url)) e.preventDefault(); });
  w.loadURL(url + q).catch(e => console.error('page', e.message)); return w;
}
// แปลงหน้ารายงานเป็น PDF ทีละงาน ใช้ได้ทั้งจากคอมและมือถือ
let line = Promise.resolve(); const FOOT = '<div style="width:100%;font-size:11px;text-align:center;color:#444">หน้า <span class="pageNumber"></span> จาก <span class="totalPages"></span></div>';
const pdf = q => line = line.catch(() => { }).then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } }); let t;
  try { return await Promise.race([(async () => { await w.loadURL(url + q); await w.webContents.executeJavaScript('document.fonts.ready.then(() => 1)'); return w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: FOOT, margins: { top: .55, bottom: .65, left: .55, right: .55 } }); })(), new Promise((_, no) => t = setTimeout(no, 45000, new Error('timeout')))]); } finally { clearTimeout(t); w.destroy(); }
});
function open() { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; } win = page(true); win.webContents.on('render-process-gone', () => setTimeout(() => win && win.webContents.reload(), 1000)); win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } }); win.on('closed', () => win = null); }
// ตัวเฝ้ากล้องเป็นหน้าต่างซ่อน เปิดปิดตามการตั้งค่า shelf/watch
let sig = ''; function syncWatch() {
  const w = store.get('shelf/watch'), s = w && w.on ? JSON.stringify([w.since, w.every, w.who, w.src]) : ''; if (s === sig) return; sig = s; if (watcher) { watcher.destroy(); watcher = null; } if (!s) return;
  const me = watcher = page(false, '?watch=1'); me.webContents.on('render-process-gone', () => { if (watcher !== me) return; me.destroy(); watcher = null; sig = ''; setTimeout(syncWatch, 5000); });
}

function updates() {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return null;
  const { autoUpdater: u } = require('electron-updater'), idle = +process.env.STOCK_IDLE_MS || undefined;
  const install = () => { if (quitting) return true; try { store.backup('before-update'); } catch (e) { console.error(e.message); return false; } quitting = true; u.quitAndInstall(true, true); return true; };
  const m = require('./update.js')({ u, on: () => S.cfg().autoUpdate !== false, lastUse: () => S.state.lastUse, install, idle });
  setTimeout(m.auto, 15000); setInterval(m.auto, 4 * 36e5); setInterval(m.tick, Math.min(30000, idle || 30000)); return m;
}

app.on('second-instance', open); app.on('window-all-closed', () => { });
app.on('before-quit', () => { quitting = true; }); app.on('will-quit', () => { if (drive) drive.stop(); if (S) S.close(); if (store) store.close(); store = S = null; });
app.whenReady().then(async () => {
  const spot = new Place(app.getPath('userData'), app.isPackaged ? path.dirname(process.execPath) : null);
  // ตอนเปิดเครื่อง ไดรฟ์อื่นอาจพร้อมช้ากว่าโปรแกรม
  const gone = () => { try { return spot.lost; } catch { return true; } }; for (let i = 0; i < 20 && gone(); i++) await new Promise(r => setTimeout(r, 1000));
  while (gone()) {
    let d = ''; try { d = spot.dir; } catch { } const { response: r } = await dialog.showMessageBox({ type: 'warning', title: 'คลังพร้อม', message: 'ไม่พบที่เก็บข้อมูล', detail: `${d}\n\nตรวจว่าไดรฟ์นี้ต่ออยู่กับคอม แล้วกดลองใหม่\n\nถ้าไดรฟ์เสีย กดใช้ข้อมูลสำรองในเครื่อง ข้อมูลจะย้อนไปถึงการสำรองรายวันล่าสุด และไม่มีภาพคน`, buttons: ['ลองใหม่', 'ใช้ข้อมูลสำรองในเครื่อง', 'ปิดโปรแกรม'], defaultId: 0, cancelId: 2, noLink: true });
    if (r === 2) { app.exit(0); return; } if (r === 1) spot.reset();
  }
  while (spot.broken) {
    const b = spot.latest(), { response: r } = await dialog.showMessageBox({ type: 'warning', title: 'คลังพร้อม', message: 'เปิดไฟล์ข้อมูลไม่ได้', detail: 'ไฟล์ข้อมูลอาจเสียจากไฟดับหรือดิสก์มีปัญหา ไฟล์เดิมจะเก็บไว้ ไม่ลบ\n\n' + (b ? `มีไฟล์สำรองเมื่อ ${new Date(b.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })} รายการหลังจากนั้นจะหายไป ควรตรวจนับของจริงหลังกู้` : 'ไม่พบไฟล์สำรองที่ใช้ได้ในเครื่องนี้ ถ้ามีไฟล์สำรองที่บันทึกไว้เอง ให้เริ่มใหม่แล้วนำเข้าไฟล์นั้นในหน้าตั้งค่า'), buttons: [b ? 'ใช้ไฟล์สำรองนี้' : 'เริ่มใหม่แบบว่าง', 'ลองใหม่', 'ปิดโปรแกรม'], defaultId: 1, cancelId: 2, noLink: true });
    if (r === 2) { app.exit(0); return; } if (r === 0) try { spot.restore(b); } catch (e) { dialog.showErrorBox('คลังพร้อม', 'กู้ข้อมูลไม่สำเร็จ: ' + e.message); }
  }
  const dir = spot.dir; fs.mkdirSync(dir, { recursive: true }); store = new Store(dir);
  const again = () => setTimeout(() => { quitting = true; app.relaunch({ args: process.argv.slice(1).filter(a => a !== '--hidden') }); app.quit(); }, 600);
  const place = { info: () => spot.info(), check: d => spot.check(d), drop: () => spot.drop(store), move: async (d, o) => { const to = await spot.move(store, d, o); again(); return to; }, pick: async () => { open(); const r = await dialog.showOpenDialog(win, { title: 'เลือกที่เก็บข้อมูล', buttonLabel: 'เลือกโฟลเดอร์นี้', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; } };
  drive = new Drive(store, { app: app.isPackaged ? path.dirname(process.execPath) : null });
  drive.pick = async () => { open(); const at = findRoot(), r = await dialog.showOpenDialog(win, { title: 'เลือกโฟลเดอร์ใน Google Drive', buttonLabel: 'ใช้โฟลเดอร์นี้', ...(at ? { defaultPath: at } : {}), properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; };
  const can = safeStorage.isEncryptionAvailable(), seal = v => can ? 'e:' + safeStorage.encryptString(v).toString('base64') : 'p:' + v, unseal = v => v.startsWith('e:') ? safeStorage.decryptString(Buffer.from(v.slice(2), 'base64')) : v.slice(2);
  const lic = path.join(__dirname, '..', 'LICENSE'), upd = { check: () => { }, now: () => { }, state: () => null }; S = createServer({ store, camera: new Camera(ffmpeg()), port: PORT, version: app.getVersion(), seal, unseal, updater: upd, place, drive, pdf, license: fs.readFileSync(lic, 'utf8') + '\n\n' + fs.readFileSync(path.join(__dirname, '..', 'THIRD-PARTY-NOTICES.md'), 'utf8') });
  try { await S.listen(); } catch (e) { dialog.showErrorBox('คลังพร้อม', e.code === 'EADDRINUSE' ? `มีโปรแกรมอื่นใช้พอร์ต ${PORT} อยู่ ปิดโปรแกรมนั้นแล้วเปิดใหม่` : 'เปิดโปรแกรมไม่ได้: ' + e.message); app.exit(1); return; }
  Object.assign(upd, updates()); drive.start();
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb((p === 'media' || p === 'clipboard-sanitized-write') && wc.getURL().startsWith(url))); session.defaultSession.setPermissionCheckHandler((wc, p, origin) => (p === 'media' || p === 'clipboard-sanitized-write') && url.startsWith(origin));
  session.defaultSession.on('will-download', (e, d) => d.once('done', (_, s) => { if (s === 'completed' && /\.pdf$/i.test(d.getSavePath())) shell.openPath(d.getSavePath()); }));
  if (app.isPackaged && !process.env.STOCK_DATA) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  powerSaveBlocker.start('prevent-app-suspension');
  const daily = () => { try { const d = new Date().toDateString(); if (store && store.kv('backupDay') !== d) { const f = store.backup(); store.kv('backupDay', d); spot.keep(f); } } catch (e) { console.error('backup', e.message); } }; daily(); setInterval(daily, 36e5);
  tray = new Tray(ICON); tray.setToolTip('คลังพร้อม'); tray.on('click', open); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'เปิดโปรแกรม', click: open }, { label: 'ปิดโปรแกรม (หยุดเฝ้ากล้องและมือถือใช้ไม่ได้)', click: () => { quitting = true; app.quit(); } }]));
  store.on('change', (c, p) => { if (c === 'shelf' && (p === 'shelf/watch' || p === 'shelf')) syncWatch(); }); syncWatch(); if (!hidden) open();
});
