// ที่เก็บข้อมูล: จำว่าอยู่โฟลเดอร์ไหน ย้ายไปไดรฟ์อื่น และกู้คืนเมื่อไดรฟ์หาย
// หลักการ: คัดลอกและตรวจให้ครบก่อนจึงเปลี่ยนที่ ข้อมูลชุดเดิมลบเมื่อผู้ใช้สั่งเท่านั้น
const fs = require('fs'), path = require('path'), { execFile } = require('child_process'), { DatabaseSync } = require('node:sqlite'), { fail } = require('./store.js');
const NAME = 'Stock Check Data', DB = 'stock.db', DIRS = ['photos', 'checkpics', 'backups'], OWN = [DB, DB + '-wal', DB + '-shm', DB + '.part', ...DIRS], MB = 1048576;
const norm = p => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; }, same = (a, b) => norm(a) === norm(b), inside = (p, d) => same(p, d) || norm(p).startsWith(norm(d).replace(/[\\/]+$/, '') + path.sep);
const has = d => fs.existsSync(path.join(d, DB)), ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
const size = d => ls(d).reduce((n, f) => { const p = path.join(d, f); try { const s = fs.lstatSync(p); return n + (s.isDirectory() ? size(p) : s.size); } catch { return n; } }, 0);
const free = d => { for (let p = path.resolve(d); ; p = path.dirname(p)) { try { const s = fs.statfsSync(p); return s.bavail * s.bsize; } catch { if (p === path.dirname(p)) return null; } } };
// 2 ถอดได้ 3 ในเครื่อง 4 เครือข่าย 5 ซีดี
const driveType = d => new Promise(ok => { const m = /^([A-Za-z]):/.exec(d); if (process.platform !== 'win32' || !m) return ok(null); execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${m[1]}:'").DriveType`], { timeout: 15000, windowsHide: true }, (e, o) => ok(e ? null : parseInt(o, 10) || null)); });

class Place {
  constructor(home, app = null) { this.home = home; this.app = app; this.std = path.join(home, 'data'); this.file = path.join(home, 'place.json'); this.safe = path.join(home, 'safe.db'); this.busy = false; }
  read() { let s; try { s = fs.readFileSync(this.file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; }
  write(o) { const t = this.file + '.tmp', f = fs.openSync(t, 'w'); try { fs.writeSync(f, JSON.stringify(o)); fs.fsyncSync(f); } finally { fs.closeSync(f); } fs.renameSync(t, this.file); }
  get dir() { return this.read().dir || this.std; }
  // ย้ายไปที่อื่นแล้วแต่หาไม่เจอ ต้องไม่เปิดเป็นข้อมูลว่าง
  get lost() { const d = this.read().dir; return !!d && !has(d); }
  get moved() { return !same(this.dir, this.std); }
  // สำเนาฐานข้อมูลในไดรฟ์หลัก เผื่อไดรฟ์ที่เลือกเสีย
  keep(f) { if (!this.moved) return; fs.copyFileSync(f, this.safe + '.tmp'); fs.renameSync(this.safe + '.tmp', this.safe); }
  reset() {
    fs.mkdirSync(this.std, { recursive: true }); if (fs.existsSync(this.safe)) { const t = Date.now(); for (const x of ['', '-wal', '-shm']) { const p = path.join(this.std, DB + x); if (fs.existsSync(p)) fs.renameSync(p, path.join(this.std, `before-reset-${t}.db${x}`)); } fs.copyFileSync(this.safe, path.join(this.std, DB)); }
    this.write({});
  }
  info() { const d = this.dir, o = this.read().old; return { dir: d, size: size(d), free: free(d), old: o && !same(o, d) && has(o) ? { dir: o, size: size(o) } : null }; }
  async check(root) {
    if (typeof root !== 'string' || !path.isAbsolute(root) || root.length > 180) throw fail('invalid_argument', 'เลือกโฟลเดอร์ไม่ถูกต้อง'); root = path.resolve(root); const to = path.basename(root) === NAME ? root : path.join(root, NAME), cur = this.dir, no = t => { throw fail('place', t); };
    if (/^[\\/]{2}/.test(root)) no('ใช้โฟลเดอร์ในเครือข่ายไม่ได้ เพราะข้อมูลอาจเสียเมื่อเน็ตหลุด เลือกไดรฟ์ในเครื่องนี้'); if (/(^|[\\/])(onedrive|dropbox|google drive|my drive|ไดรฟ์ของฉัน|icloud)/i.test(to)) no('ใช้โฟลเดอร์ที่ซิงก์ขึ้นคลาวด์เป็นที่เก็บหลักไม่ได้ เพราะข้อมูลอาจเสีย ถ้าต้องการใช้ต่อที่เครื่องอื่น ให้เชื่อมที่หัวข้อ Google Drive');
    if (same(to, cur)) no('ข้อมูลอยู่ที่นี่อยู่แล้ว'); if (inside(to, cur) || inside(cur, to)) no('เลือกโฟลเดอร์ที่ซ้อนกับที่เก็บปัจจุบันไม่ได้'); if (this.app && inside(to, this.app)) no('เลือกโฟลเดอร์ของตัวโปรแกรมไม่ได้ เพราะจะถูกลบตอนอัปเดต');
    let st; try { st = fs.statSync(root); } catch { } if (!st || !st.isDirectory()) no('ไม่พบโฟลเดอร์นี้'); const t = await driveType(root); if (t === 4) no('ใช้ไดรฟ์เครือข่ายไม่ได้ เพราะข้อมูลอาจเสียเมื่อเน็ตหลุด เลือกไดรฟ์ในเครื่องนี้'); if (t === 2 || t === 5) no('ใช้แฟลชไดรฟ์หรือแผ่นซีดีไม่ได้ เลือกไดรฟ์ที่อยู่ในเครื่องตลอด');
    const p = path.join(root, `.stock-check-${process.pid}.tmp`); try { fs.writeFileSync(p, 'x'); fs.unlinkSync(p); } catch { no('โปรแกรมเขียนไฟล์ในโฟลเดอร์นี้ไม่ได้ สร้างโฟลเดอร์ใหม่แล้วเลือกโฟลเดอร์นั้น'); }
    if (has(to)) return { dir: to, root, has: true, at: fs.statSync(path.join(to, DB)).mtimeMs }; if (ls(to).some(x => !OWN.includes(x))) no(`มีไฟล์อื่นอยู่ใน ${to} เลือกโฟลเดอร์อื่น`);
    const need = size(cur), f = free(root); if (f !== null && f < need * 1.1 + 200 * MB) no(`พื้นที่ไม่พอ ต้องใช้อย่างน้อย ${Math.ceil(need * 1.1 / MB) + 200} MB แต่เหลือ ${Math.floor(f / MB)} MB`); return { dir: to, root, has: false, need, free: f };
  }
  async move(store, root, { use = false } = {}) {
    if (this.busy) throw fail('busy', 'กำลังย้ายข้อมูลอยู่', 409); this.busy = true; let lock = false;
    try {
      const c = await this.check(root), cur = store.dir, to = c.dir; if (c.has !== use) throw fail('place', c.has ? 'โฟลเดอร์นี้มีข้อมูลของโปรแกรมอยู่แล้ว' : 'ไม่พบข้อมูลของโปรแกรมในโฟลเดอร์นี้');
      if (use) { this.verify(path.join(to, DB)); store.backup('before-switch'); this.write({ dir: to }); this.keep(path.join(to, DB)); return to; }
      if (this.info().old) throw fail('place', 'ลบข้อมูลชุดเก่าก่อน แล้วค่อยย้ายอีกครั้ง');
      const files = () => DIRS.flatMap(d => ls(path.join(cur, d)).map(f => path.join(d, f))), stat = p => { try { return fs.statSync(p); } catch { return null; } }; for (const d of DIRS) fs.mkdirSync(path.join(to, d), { recursive: true });
      for (const f of files()) try { await fs.promises.copyFile(path.join(cur, f), path.join(to, f)); } catch (e) { if (e.code !== 'ENOENT') throw e; } // ไฟล์ที่หมดอายุระหว่างย้าย
      // จากตรงนี้ทำรวดเดียวและห้ามเขียนชุดเดิม จึงไม่มีรายการตกหล่น
      store.db.exec('PRAGMA query_only=ON'); lock = true; const part = path.join(to, DB + '.part'); fs.rmSync(part, { force: true }); store.db.exec('PRAGMA query_only=OFF'); store.db.prepare('VACUUM INTO ?').run(part); store.db.exec('PRAGMA query_only=ON');
      const n = this.verify(part), m = this.count(store.db); if (n.join() !== m.join()) throw Error('count ' + n + ' ' + m);
      for (const f of files()) { const a = stat(path.join(cur, f)), b = stat(path.join(to, f)); if (a && a.isFile() && (!b || b.size !== a.size)) { fs.copyFileSync(path.join(cur, f), path.join(to, f)); if (fs.statSync(path.join(to, f)).size !== a.size) throw Error('copy ' + f); } }
      fs.renameSync(part, path.join(to, DB)); try { this.write(same(to, this.std) ? { old: cur } : { dir: to, old: cur }); } catch (e) { fs.rmSync(path.join(to, DB), { force: true }); throw e; } lock = false; try { this.keep(path.join(to, DB)); } catch (e) { console.error('safe', e.message); } return to;
    } catch (e) { if (lock) store.db.exec('PRAGMA query_only=OFF'); if (e.status) throw e; console.error('place', e.message); throw fail('place', e.code === 'ENOSPC' ? 'พื้นที่ไม่พอ ข้อมูลยังอยู่ที่เดิม' : 'ย้ายไม่สำเร็จ ข้อมูลยังอยู่ที่เดิมและใช้ต่อได้', 500); } finally { this.busy = false; }
  }
  count(db) { return ['docs', 'kv'].map(t => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n); }
  verify(f) { const d = new DatabaseSync(f); try { if (Object.values(d.prepare('PRAGMA integrity_check').get())[0] !== 'ok') throw Error('integrity'); return this.count(d); } finally { d.close(); } }
  // ไฟล์ข้อมูลเสียหรือหายไปทั้งที่เคยมี (มีไฟล์สำรองอยู่) ต้องบอกผู้ใช้ ไม่เปิดเป็นข้อมูลว่าง
  get broken() { const f = path.join(this.dir, DB); if (!fs.existsSync(f)) return !!this.latest(); let d; try { d = new DatabaseSync(f); return Object.values(d.prepare('PRAGMA quick_check').get())[0] !== 'ok'; } catch { return true; } finally { try { d.close(); } catch { } } }
  // ไฟล์สำรองใหม่ที่สุดที่ยังเปิดได้
  latest() { const b = path.join(this.dir, 'backups'), L = [...ls(b).filter(f => f.endsWith('.db')).map(f => path.join(b, f)), this.safe].flatMap(f => { try { return [{ f, at: fs.statSync(f).mtimeMs }]; } catch { return []; } }).sort((x, y) => y.at - x.at); return L.find(x => { try { return this.verify(x.f).length > 0; } catch { return false; } }) || null; }
  // เปิดจากไฟล์สำรอง หรือเริ่มใหม่ถ้าไม่มี ไฟล์ที่เสียเก็บไว้ ไม่ลบ
  restore(b) { const t = Date.now(), d = this.dir, part = path.join(d, DB + '.part'); if (b) fs.copyFileSync(b.f, part); for (const x of ['-wal', '-shm', '']) { const p = path.join(d, DB + x); if (fs.existsSync(p)) fs.renameSync(p, path.join(d, `damaged-${t}.db${x}`)); } if (b) fs.renameSync(part, path.join(d, DB)); }
  // ลบเฉพาะไฟล์ของโปรแกรมในชุดเก่า และเฉพาะเมื่อชุดปัจจุบันใช้ได้
  drop(store) { const o = this.info().old; if (!o) throw fail('not_found', 'ไม่มีข้อมูลชุดเก่าแล้ว', 404); if (same(o.dir, store.dir) || inside(store.dir, o.dir) || !has(store.dir)) throw fail('place', 'ลบไม่ได้ เพราะยังใช้ข้อมูลชุดนี้อยู่'); for (const x of OWN) fs.rmSync(path.join(o.dir, x), { recursive: true, force: true }); try { fs.rmdirSync(o.dir); } catch { } const c = this.read(); delete c.old; this.write(c); }
}
module.exports = { Place, NAME };
