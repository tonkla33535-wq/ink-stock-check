// ประวัติการตรวจของกล้อง: หนึ่งแถวต่อการตรวจหนึ่งครั้งของหนึ่งชั้น เก็บเฉพาะตัวเลข ไม่เก็บรูป
const DAYS = 366, LAST = /^shelf\/last(-\d+)?$/, num = v => Number.isFinite(v) ? v : null;
class Checks {
  constructor(store) {
    this.s = store; store.db.exec('CREATE TABLE IF NOT EXISTS checks(at INTEGER NOT NULL, view TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(at, view)) WITHOUT ROWID');
    const p = q => store.db.prepare(q); this.q = { put: p('INSERT INTO checks VALUES(?,?,?) ON CONFLICT(at,view) DO UPDATE SET data=excluded.data'), get: p('SELECT data FROM checks WHERE at=? AND view=?'), list: p('SELECT at,view,data FROM checks WHERE at>=? AND at<=? ORDER BY at DESC, view'), old: p('DELETE FROM checks WHERE at<?') };
  }
  // เรียกหลังบันทึกผลตรวจ op=set คือตรวจใหม่ op=update คือคนแก้จำนวนของผลเดิม เก็บเลขที่กล้องนับไว้ใน o
  note(path, op) {
    const m = LAST.exec(path); if (!m) return; const view = m[1] || '', l = this.s.get(path), conf = this.s.get('shelf/config' + view); if (!l || l.v !== 3 || !Number.isFinite(l.at) || !conf || conf.sim) return;
    const r = this.q.get.get(l.at, view), was = r && JSON.parse(r.data); if (op === 'update') { if (!was) return; for (const x of was.L) { const s = (l.seen || {})[x.c]; if (s && num(s.n) !== null && s.n !== x.n) { if (x.o === undefined) x.o = x.n; x.n = s.n; x.by = 'user'; } } this.q.put.run(l.at, view, JSON.stringify(was)); return this.s.emit('change', 'checks', 'checks'); }
    const L = Object.keys(l.rects || {}).flatMap(c => { const i = /^[A-Za-z0-9-]{1,60}$/.test(c) && this.s.get('items/' + c); if (!i) return []; const s = (l.seen || {})[c]; return [{ c, n: s ? num(s.n) : null, q: i.qty, ...(s ? { by: String(s.by || '').slice(0, 8) } : {}) }]; }); if (!L.length) return;
    this.q.put.run(l.at, view, JSON.stringify({ name: conf.name || 'ชั้น ' + (view ? view.slice(1) : 1), auto: l.auto ? 1 : 0, L })); this.s.emit('change', 'checks', 'checks');
  }
  list(from, to) { return this.q.list.all(Number.isFinite(from) ? from : 0, Number.isFinite(to) ? to : 9e15).map(r => ({ at: r.at, view: r.view, ...JSON.parse(r.data) })); }
  purge(now = Date.now()) { this.q.old.run(now === Infinity ? 9e15 : now - DAYS * 864e5); }
}
module.exports = { Checks };
