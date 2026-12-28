// ภาพคนที่มาหยิบหมึก: เก็บเป็นไฟล์แยกจากฐานข้อมูล ลบเองเมื่อครบกำหนดหรือเมื่อพบว่าไม่ได้มาหยิบ
const fs = require('fs'), path = require('path'), { randomBytes } = require('crypto'), { fail } = require('./store.js'), Rules = require('../web/rules.js');
const DAYS = [30, 90, 180, 365], MAX = 3000, okId = id => typeof id === 'string' && /^[a-z0-9]{6,30}$/.test(id);
const dirOf = s => path.join(s.dir, 'photos'), file = (s, id) => { if (!okId(id)) throw fail('invalid_argument'); return path.join(dirOf(s), id + '.jpg'); };
const days = s => { const w = s.get('shelf/watch'); return w && DAYS.includes(w.days) ? w.days : 90; };
function save(s, { id, at, ch, img }, now = Date.now()) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof img === 'string' ? img : ''); if (!m || img.length > 4e6 || !Number.isFinite(at) || at > now + 60000 || !Array.isArray(ch) || !ch.every(c => c && typeof c.code === 'string' && [-1, 0, 1].includes(c.dir))) throw fail('invalid_argument');
  if (id === undefined) id = now.toString(36) + randomBytes(4).toString('hex'); const f = file(s, id); fs.mkdirSync(dirOf(s), { recursive: true }); fs.writeFileSync(f, Buffer.from(m[1], 'base64')); s.set('visits/' + id, { at, ch: ch.slice(0, 50).map(({ code, dir }) => ({ code, dir })) }); return { id };
}
function purge(s, now = Date.now()) {
  const V = Object.entries(s.col('visits')).sort((a, b) => b[1].at - a[1].at), old = now - days(s) * Rules.DAY, items = V.some(([, v]) => !v.ok) ? s.col('items') : {}, keep = new Set();
  V.forEach(([id, v], n) => { const hit = v.ok || v.ch.length > 0 || Rules.near(v, items).length > 0; if (v.at < old || n >= MAX || (!hit && now > v.at + Rules.GRACE)) return s.delete('visits/' + id); keep.add(id + '.jpg'); if (hit && !v.ok) s.update('visits/' + id, { ok: true }); });
  let L = []; try { L = fs.readdirSync(dirOf(s)); } catch { } for (const f of L) if (!keep.has(f)) try { fs.unlinkSync(path.join(dirOf(s), f)); } catch { } // ไฟล์ที่ไม่มีข้อมูลคู่กันแล้ว
}
module.exports = { save, purge, file };
