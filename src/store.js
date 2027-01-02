// ที่เก็บข้อมูล SQLite: หนึ่งเอกสารต่อหนึ่งแถว
const { DatabaseSync } = require('node:sqlite'), fs = require('fs'), path = require('path'), { EventEmitter } = require('events');
const PATH = /^(items|archive|examples|events|eventpics|shelf|visits|pics)\/[A-Za-z0-9-]{1,60}$/;
const fail = (code, th, status = 400) => Object.assign(new Error(code), { code, th, status });

class Store extends EventEmitter {
  constructor(dir) {
    super(); this.setMaxListeners(0); this.dir = dir; fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
    this.db = new DatabaseSync(path.join(dir, 'stock.db'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID');
    const p = s => this.db.prepare(s); this.q = { get: p('SELECT data FROM docs WHERE path=?'), put: p('INSERT INTO docs VALUES(?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data'), del: p('DELETE FROM docs WHERE path=?'), col: p('SELECT path,data FROM docs WHERE path>=? AND path<? ORDER BY path'), kg: p('SELECT v FROM kv WHERE k=?'), kp: p('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v') };
    this.leases = new Map();
  }
  check(p) { if (!PATH.test(p)) throw fail('invalid_argument', 'รหัสใช้ได้เฉพาะ A-Z 0-9 และขีด'); return p; }
  get(p) { const r = this.q.get.get(this.check(p)); return r ? JSON.parse(r.data) : null; }
  set(p, d) { this.check(p); if (!d || typeof d !== 'object' || Array.isArray(d)) throw fail('invalid_argument', 'ข้อมูลไม่ถูกต้อง'); if (p.startsWith('items/')) this.item(d); if (p.startsWith('pics/')) this.photo(d); this.q.put.run(p, JSON.stringify(d)); this.told(p); }
  told(p) { const c = p.split('/')[0]; this.emit('change', c === 'pics' ? 'items' : c, p); }
  // รูปด้านหน้าของรุ่น ย่อจากหน้าเว็บแล้ว
  photo(d) { if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(d.img) || d.img.length > 4e5 || !Number.isFinite(d.at)) throw fail('invalid_argument', 'รูปไม่ถูกต้อง'); }
  photos() { return Object.fromEntries(this.db.prepare("SELECT path, json_extract(data,'$.at') at FROM docs WHERE path>='pics/' AND path<'pics0'").all().map(r => [r.path.slice(5), r.at])); }
  // strict ตรวจถึงข้างในประวัติ ใช้ตอนนำเข้าและสร้างใหม่ ไม่ใช้ตอนเบิก เพื่อไม่ให้ข้อมูลเดิมที่แปลกไปขวางการทำงาน
  item(d, strict) { if (typeof d.name !== 'string' || !d.name.trim() || !Number.isInteger(d.qty) || d.qty < 0 || !Array.isArray(d.log) || (d.price != null && !(Number.isFinite(d.price) && d.price >= 0 && d.price <= 1e7)) || (strict && ([d.min, d.cap].some(v => v != null && !(Number.isFinite(v) && v >= 0)) || !d.log.every(l => l && typeof l.id === 'string' && Number.isFinite(l.at) && ['in', 'out', 'count'].includes(l.k) && Number.isInteger(l.d) && Number.isInteger(l.b))))) throw fail('invalid_argument', 'ข้อมูลรุ่นไม่ถูกต้อง'); }
  update(p, d) { const o = this.get(p); if (!o) throw fail('not_found', 'ไม่พบข้อมูลนี้ อาจถูกลบไปแล้ว', 404); this.set(p, { ...o, ...d }); }
  delete(p) { this.q.del.run(this.check(p)); if (p.startsWith('items/')) this.q.del.run('pics/' + p.slice(6)); if (p.startsWith('items/')) for (const [k, a] of Object.entries(this.col('archive'))) if ('items/' + a.code === p) this.q.del.run('archive/' + k); /* ไม่ให้ประวัติเก่าไปโผล่ในรุ่นใหม่ที่ใช้รหัสเดิม */ this.told(p); }
  col(c) { return Object.fromEntries(this.q.col.all(c + '/', c + '0').map(r => [r.path.slice(c.length + 1), JSON.parse(r.data)])); }
  // เบิก รับเข้า ตรวจนับ: อ่านและเขียนในจังหวะเดียว จึงไม่มียอดทับกัน id ซ้ำคืนผลเดิม
  move({ code, k, n, p, dp, id }) {
    const T = v => typeof v === 'string' ? v.trim().slice(0, 60) : ''; p = T(p); dp = k === 'out' ? T(dp) : ''; if (!['in', 'out', 'count'].includes(k) || typeof id !== 'string' || !/^[a-z0-9]{6,40}$/.test(id)) throw fail('invalid_argument'); if (!Number.isInteger(n) || n < (k === 'count' ? 0 : 1) || n > 9999) throw fail('invalid_argument', 'จำนวนไม่ถูกต้อง'); if (!p) throw fail('invalid_argument', 'กรุณาใส่ชื่อ'); if (k === 'out' && !dp) throw fail('invalid_argument', 'กรุณาใส่แผนก');
    const it = this.get('items/' + code); if (!it) throw fail('not_found', 'ไม่พบหมึกรุ่นนี้', 404); let log = it.log; const old = log.find(x => x.id === id); if (old) { if (old.k !== k || (k === 'count' ? old.b : Math.abs(old.d)) !== n) throw fail('dup', `รายการก่อนหน้าบันทึกไปแล้ว ${k === 'count' ? 'นับได้ ' + old.b : Math.abs(old.d)} กล่อง ดูยอดล่าสุดก่อนทำรายการใหม่`, 409); return old.b; }
    const d = k === 'in' ? n : k === 'out' ? -n : n - it.qty, b = it.qty + d, at = Date.now(); if (b < 0) throw fail('short', `ในระบบเหลือ ${it.qty} กล่อง เบิก ${n} ไม่ได้ ถ้าของจริงมีมากกว่านี้ให้ตรวจนับก่อน`, 409);
    if (log.length >= 400) { this.set('archive/' + code + '-' + log[0].id, { code, log: log.slice(0, 200) }); log = log.slice(200); }
    this.update('items/' + code, { qty: b, log: [...log, { id, at, k, d, b, p, dp }], ...(k === 'count' ? { counted: at } : {}) }); return b;
  }
  acquire(p, holder, ttl) { const n = Date.now(), l = this.leases.get(p); if (l && l.holder !== holder && l.until > n) return false; this.leases.set(p, { holder, until: n + Math.min(10000, Math.max(0, +ttl || 0)) }); return true; }
  kv(k, v) { if (v === undefined) { const r = this.q.kg.get(k); return r ? JSON.parse(r.v) : null; } this.q.kp.run(k, JSON.stringify(v)); }
  dump() { return { app: 'stock-check', v: 1, at: new Date().toISOString(), docs: Object.fromEntries(this.db.prepare("SELECT path,data FROM docs WHERE path NOT LIKE 'visits/%'").all().map(r => [r.path, JSON.parse(r.data)])) }; }
  // keep(path) = ข้อมูลของเครื่องนี้ที่ไม่ถูกแทนที่
  load(f, { tag = 'before-import', keep = p => p.startsWith('visits/') } = {}) {
    const D = f && f.app === 'stock-check' && f.docs; if (!D || typeof D !== 'object') throw fail('invalid_argument', 'ไฟล์นี้ไม่ใช่ไฟล์สำรองของโปรแกรม');
    for (const [p, d] of Object.entries(D)) { this.check(p); if (!d || typeof d !== 'object') throw fail('invalid_argument', 'ไฟล์สำรองเสียหาย'); if (p.startsWith('items/')) this.item(d, true); if (p.startsWith('pics/')) this.photo(d); if (p.startsWith('archive/')) this.item({ name: '-', qty: 0, log: d.log }, true); }
    this.backup(tag); this.db.exec('BEGIN IMMEDIATE'); try { for (const { path: p } of this.db.prepare('SELECT path FROM docs').all()) if (!keep(p)) this.q.del.run(p); for (const [p, d] of Object.entries(D)) if (!keep(p)) this.q.put.run(p, JSON.stringify(d)); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    for (const c of ['items', 'events', 'shelf']) this.emit('change', c, c); return Object.keys(D).filter(p => p.startsWith('items/')).length;
  }
  backup(tag) { // เก็บ 14 ไฟล์ล่าสุดของแต่ละแบบ
    const dir = path.join(this.dir, 'backups'), kind = tag || 'daily', f = path.join(dir, `${kind}_${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    this.db.prepare('VACUUM INTO ?').run(f); fs.readdirSync(dir).filter(x => x.startsWith(kind + '_') && x.endsWith('.db')).sort().slice(0, -14).forEach(x => fs.unlinkSync(path.join(dir, x))); return f;
  }
  close() { this.db.close(); }
}
module.exports = { Store, fail };
