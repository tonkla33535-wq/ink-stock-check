// ประวัติการตรวจของกล้อง: หนึ่งแถวต่อการตรวจหนึ่งครั้งของหนึ่งชั้น ตัวเลขเก็บ 1 ปี รูปเก็บ 30 วันเป็นไฟล์แยกจากฐานข้อมูล
const fs = require('fs'), path = require('path'), { zip } = require('./zip.js'), DAYS = 366, PICS = 30, NAME = /^(\d{12,14})(-\d+)?\.jpg$/, LAST = /^shelf\/last(-\d+)?$/, num = v => Number.isFinite(v) ? v : null;
class Checks {
  constructor(store) {
    this.s = store; this.dir = path.join(store.dir, 'checkpics'); store.db.exec('CREATE TABLE IF NOT EXISTS checks(at INTEGER NOT NULL, view TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(at, view)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS checkpics(at INTEGER NOT NULL, view TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(at, view)) WITHOUT ROWID');
    const p = q => store.db.prepare(q); this.q = { put: p('INSERT INTO checks VALUES(?,?,?) ON CONFLICT(at,view) DO UPDATE SET data=excluded.data'), get: p('SELECT data FROM checks WHERE at=? AND view=?'), list: p('SELECT c.at,c.view,c.data,p.at AS pic FROM checks c LEFT JOIN checkpics p ON p.at=c.at AND p.view=c.view WHERE c.at>=? AND c.at<=? ORDER BY c.at DESC, c.view'), old: p('DELETE FROM checks WHERE at<?'),
      pput: p('INSERT INTO checkpics VALUES(?,?,?) ON CONFLICT(at,view) DO UPDATE SET data=excluded.data'), pget: p('SELECT data FROM checkpics WHERE at=? AND view=?'), pold: p('DELETE FROM checkpics WHERE at<?') };
  }
  file(at, view) { return path.join(this.dir, at + view + '.jpg'); }
  marks(l) { return JSON.stringify(Object.fromEntries(Object.entries(l.rects || {}).map(([c, r]) => [c, { r, p: ((l.seen || {})[c] || {}).pts || [] }]))); } // กรอบและจุดนับ ใช้วาดทับรูป
  // เรียกหลังบันทึกผลตรวจ op=set คือตรวจใหม่ op=update คือคนแก้จำนวนของผลเดิม เก็บเลขที่กล้องนับไว้ใน o
  note(path, op, sharp) { // sharp = รูปคมชัดของรอบนั้น ถ้าไม่มีใช้รูปเล็กที่อยู่ในผลตรวจ
    const m = LAST.exec(path); if (!m) return; const view = m[1] || '', l = this.s.get(path), conf = this.s.get('shelf/config' + view); if (!l || l.v !== 3 || !Number.isFinite(l.at) || !conf || conf.sim) return;
    const r = this.q.get.get(l.at, view), was = r && JSON.parse(r.data); if (op === 'update') { if (!was) return; for (const x of was.L) { const s = (l.seen || {})[x.c]; if (s && num(s.n) !== null && s.n !== x.n) { if (x.o === undefined) x.o = x.n; x.n = s.n; x.by = 'user'; } } this.q.put.run(l.at, view, JSON.stringify(was)); if (this.q.pget.get(l.at, view)) this.q.pput.run(l.at, view, this.marks(l)); return this.s.emit('change', 'checks', 'checks'); }
    const L = Object.keys(l.rects || {}).flatMap(c => { const i = /^[A-Za-z0-9-]{1,60}$/.test(c) && this.s.get('items/' + c); if (!i) return []; const s = (l.seen || {})[c]; return [{ c, n: s ? num(s.n) : null, q: i.qty, ...(s ? { by: String(s.by || '').slice(0, 8) } : {}) }]; }); if (!L.length) return;
    const P = x => /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof x === 'string' ? x : ''), hd = P(sharp), j = hd || P(l.img); this.q.put.run(l.at, view, JSON.stringify({ name: conf.name || 'ชั้น ' + (view ? view.slice(1) : 1), auto: l.auto ? 1 : 0, ...(hd ? { hd: 1 } : {}), L }));
    if (j) try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file(l.at, view), Buffer.from(j[1], 'base64')); this.q.pput.run(l.at, view, this.marks(l)); } catch (e) { console.error('checkpics', e.message); } // ดิสก์เต็มยังเก็บตัวเลขได้
    this.s.emit('change', 'checks', 'checks');
  }
  list(from, to) { return this.q.list.all(Number.isFinite(from) ? from : 0, Number.isFinite(to) ? to : 9e15).map(r => ({ at: r.at, view: r.view, pic: r.pic ? 1 : 0, ...JSON.parse(r.data) })); }
  pic(at, view) { // รูปหนึ่งรอบพร้อมกรอบ
    if (!Number.isInteger(at) || !/^(-\d{1,6})?$/.test(view)) return null; const m = this.q.pget.get(at, view); if (!m) return null;
    try { return { img: 'data:image/jpeg;base64,' + fs.readFileSync(this.file(at, view)).toString('base64'), marks: JSON.parse(m.data) }; } catch { return null; }
  }
  // เลือกรูปที่ต่างกันสำหรับสอน AI: รอบที่คนแก้จำนวนก่อน ตามด้วยรูปคมชัด แล้วกระจายตามชั้น จำนวนที่นับได้ และเวลา
  choose(max) {
    const G = {}; for (const r of this.list().filter(r => r.pic)) { const u = r.L.some(x => x.o !== undefined) ? 0 : r.hd ? 1 : 2; ((G[u] = G[u] || {})[r.view + '|' + r.L.map(x => x.c + x.n)] = G[u][r.view + '|' + r.L.map(x => x.c + x.n)] || []).push(r); }
    const out = []; for (const u of [0, 1, 2]) { const Q = Object.values(G[u] || {}).map(g => g.map((r, i) => [i * .618034 % 1, r]).sort((a, b) => a[0] - b[0]).map(x => x[1])); for (let i = 0; out.length < max && Q.some(g => i < g.length); i++) for (const g of Q) if (i < g.length && out.length < max) out.push(g[i]); } return out;
  }
  async pack({ max = 200, bytes = 25e6 } = {}) { // ไฟล์เดียวมีรูปกับ labels.json ไม่มีชื่อคนหรือรหัสผ่าน
    const F = [], images = []; let size = 0;
    for (const r of this.choose(max)) {
      let d; try { d = await fs.promises.readFile(this.file(r.at, r.view)); } catch { continue; } if (size + d.length > bytes) break; size += d.length;
      const m = JSON.parse((this.q.pget.get(r.at, r.view) || { data: '{}' }).data), t = new Date(r.at), z = v => String(v).padStart(2, '0'), file = `images/${t.getFullYear()}${z(t.getMonth() + 1)}${z(t.getDate())}-${z(t.getHours())}${z(t.getMinutes())}${z(t.getSeconds())}_shelf${r.view ? r.view.slice(1) : 1}_${String(images.length + 1).padStart(3, '0')}.jpg`; F.push([file, d, r.at]);
      images.push({ file, at: r.at, shelf: r.name, auto: !!r.auto, sharp: !!r.hd, slots: r.L.map(x => ({ code: x.c, count: x.n, by: x.by || null, ...(x.o !== undefined ? { first: x.o } : {}), stock: x.q, frame: (m[x.c] || {}).r || null, points: (m[x.c] || {}).p || [] })) });
    }
    if (!images.length) return null; const now = Date.now();
    F.push(['labels.json', Buffer.from(JSON.stringify({ app: 'stock-check', v: 1, note: 'พิกัด 0..1 ของรูป frame = x,y,กว้าง,สูง หรือต่อท้ายด้วยมุมทั้งสี่ points = x,y,x,y,... by=user คือคนยืนยันจำนวน', images }, null, 1)), now]);
    F.push(['อ่านก่อน.txt', Buffer.from('\ufeffรูปชั้นวางจากโปรแกรมคลังพร้อม ใช้สอน AI ให้รู้จักหมึก\r\n\r\n1. เปิดโฟลเดอร์ images ดูรูปก่อนส่ง ถ้ามีคนติดในรูป ให้ลบรูปนั้นออก\r\n2. ไม่ต้องแก้หรือลบ labels.json ถึงลบบางรูปไปแล้วก็ใช้ได้\r\n'), now]);
    return { n: images.length, data: zip(F) };
  }
  purge(now = Date.now()) {
    const all = now === Infinity, cut = all ? 9e15 : now - PICS * 864e5; this.q.old.run(all ? 9e15 : now - DAYS * 864e5); this.q.pold.run(cut);
    let F = []; try { F = fs.readdirSync(this.dir); } catch { } for (const f of F) { const m = NAME.exec(f); if (m && +m[1] < cut) try { fs.unlinkSync(path.join(this.dir, f)); } catch { } }
  }
}
module.exports = { Checks };
