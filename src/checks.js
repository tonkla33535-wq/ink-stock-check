// ประวัติการตรวจของกล้อง: หนึ่งแถวต่อการตรวจหนึ่งครั้งของหนึ่งชั้น ตัวเลขเก็บ 1 ปี รูปเก็บ 30 วันเป็นไฟล์แยกจากฐานข้อมูล
const fs = require('fs'), path = require('path'), DAYS = 366, PICS = 30, NAME = /^(\d{12,14})(-\d+)?\.jpg$/, LAST = /^shelf\/last(-\d+)?$/, num = v => Number.isFinite(v) ? v : null;
class Checks {
  constructor(store) {
    this.s = store; this.dir = path.join(store.dir, 'checkpics'); store.db.exec('CREATE TABLE IF NOT EXISTS checks(at INTEGER NOT NULL, view TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(at, view)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS checkpics(at INTEGER NOT NULL, view TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(at, view)) WITHOUT ROWID');
    const p = q => store.db.prepare(q); this.q = { put: p('INSERT INTO checks VALUES(?,?,?) ON CONFLICT(at,view) DO UPDATE SET data=excluded.data'), get: p('SELECT data FROM checks WHERE at=? AND view=?'), list: p('SELECT c.at,c.view,c.data,p.at AS pic FROM checks c LEFT JOIN checkpics p ON p.at=c.at AND p.view=c.view WHERE c.at>=? AND c.at<=? ORDER BY c.at DESC, c.view'), old: p('DELETE FROM checks WHERE at<?'),
      pput: p('INSERT INTO checkpics VALUES(?,?,?) ON CONFLICT(at,view) DO UPDATE SET data=excluded.data'), pget: p('SELECT data FROM checkpics WHERE at=? AND view=?'), pold: p('DELETE FROM checkpics WHERE at<?') };
  }
  file(at, view) { return path.join(this.dir, at + view + '.jpg'); }
  marks(l) { return JSON.stringify(Object.fromEntries(Object.entries(l.rects || {}).map(([c, r]) => [c, { r, p: ((l.seen || {})[c] || {}).pts || [] }]))); } // กรอบและจุดนับ ใช้วาดทับรูป
  // เรียกหลังบันทึกผลตรวจ op=set คือตรวจใหม่ op=update คือคนแก้จำนวนของผลเดิม เก็บเลขที่กล้องนับไว้ใน o
  note(path, op) {
    const m = LAST.exec(path); if (!m) return; const view = m[1] || '', l = this.s.get(path), conf = this.s.get('shelf/config' + view); if (!l || l.v !== 3 || !Number.isFinite(l.at) || !conf || conf.sim) return;
    const r = this.q.get.get(l.at, view), was = r && JSON.parse(r.data); if (op === 'update') { if (!was) return; for (const x of was.L) { const s = (l.seen || {})[x.c]; if (s && num(s.n) !== null && s.n !== x.n) { if (x.o === undefined) x.o = x.n; x.n = s.n; x.by = 'user'; } } this.q.put.run(l.at, view, JSON.stringify(was)); if (this.q.pget.get(l.at, view)) this.q.pput.run(l.at, view, this.marks(l)); return this.s.emit('change', 'checks', 'checks'); }
    const L = Object.keys(l.rects || {}).flatMap(c => { const i = /^[A-Za-z0-9-]{1,60}$/.test(c) && this.s.get('items/' + c); if (!i) return []; const s = (l.seen || {})[c]; return [{ c, n: s ? num(s.n) : null, q: i.qty, ...(s ? { by: String(s.by || '').slice(0, 8) } : {}) }]; }); if (!L.length) return;
    this.q.put.run(l.at, view, JSON.stringify({ name: conf.name || 'ชั้น ' + (view ? view.slice(1) : 1), auto: l.auto ? 1 : 0, L }));
    const j = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(l.img || ''); if (j) try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file(l.at, view), Buffer.from(j[1], 'base64')); this.q.pput.run(l.at, view, this.marks(l)); } catch (e) { console.error('checkpics', e.message); } // ดิสก์เต็มยังเก็บตัวเลขได้
    this.s.emit('change', 'checks', 'checks');
  }
  list(from, to) { return this.q.list.all(Number.isFinite(from) ? from : 0, Number.isFinite(to) ? to : 9e15).map(r => ({ at: r.at, view: r.view, pic: r.pic ? 1 : 0, ...JSON.parse(r.data) })); }
  pic(at, view) { // รูปหนึ่งรอบพร้อมกรอบ
    if (!Number.isInteger(at) || !/^(-\d{1,6})?$/.test(view)) return null; const m = this.q.pget.get(at, view); if (!m) return null;
    try { return { img: 'data:image/jpeg;base64,' + fs.readFileSync(this.file(at, view)).toString('base64'), marks: JSON.parse(m.data) }; } catch { return null; }
  }
  purge(now = Date.now()) {
    const all = now === Infinity, cut = all ? 9e15 : now - PICS * 864e5; this.q.old.run(all ? 9e15 : now - DAYS * 864e5); this.q.pold.run(cut);
    let F = []; try { F = fs.readdirSync(this.dir); } catch { } for (const f of F) { const m = NAME.exec(f); if (m && +m[1] < cut) try { fs.unlinkSync(path.join(this.dir, f)); } catch { } }
  }
}
module.exports = { Checks };
