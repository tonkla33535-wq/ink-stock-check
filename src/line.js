// แจ้งเตือนผ่าน LINE Official Account (Messaging API)
const { randomUUID } = require('crypto'), Rules = require('../web/rules.js');
const API = process.env.STOCK_LINE_API || 'https://api.line.me';
const when = t => new Date(t).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// เรื่องที่เลือกให้แจ้งได้ ค่าเริ่มต้นคือเฉพาะตอนหมึกเปลี่ยน
const ON = { move: true, low: true, ev: true, miss: false, off: false }, KD = { in: 'รับเข้า', out: 'เบิก', count: 'ตรวจนับ' };
/* ตัดสินว่ามีเรื่องใหม่อะไรต้องแจ้ง done = เรื่องที่แจ้งไปแล้ว เรื่องที่จบแล้วถูกถอดออกเพื่อให้แจ้งใหม่ได้เมื่อเกิดซ้ำ */
function decide(done, { items, events, shelf }, now = Date.now(), on = ON, since = now, plan = {}) {
  const cur = {}, last = Rules.sum(shelf, items); if (on.move) for (const [code, i] of Object.entries(items)) for (const m of i.log || []) if (m.at > since && now - m.at < 2 * 864e5) cur[`mv:${code}/${m.id}`] = `${i.name} ${KD[m.k] || m.k} ${m.k === 'count' ? 'ได้ ' + m.b : Math.abs(m.d) + ' เหลือ ' + m.b} กล่อง โดย ${m.p}${m.dp ? ' แผนก' + m.dp.replace(/^แผนก/, '') : ''}`;
  if (on.low) for (const i of Object.values(items)) { // เหลือถึงขั้นต่ำ หรือคาดว่าจะหมดก่อนของที่สั่งมาถึง เรื่องหลังมีช่วงเผื่อกันแจ้งซ้ำเมื่อตัวเลขแกว่ง
    const f = Rules.forecast(i, now, plan), k = 'run:' + i.code, lead = plan.lead || Rules.PLAN.lead;
    if (f.low) cur['low:' + i.code] = `${i.name} เหลือ ${i.qty} (ขั้นต่ำ ${i.min}) ` + (f.order ? Rules.advice(f, i.qty) : 'ควรสั่งซื้อ');
    else if (f.need || (f.days <= lead * 1.3 && (done || []).includes(k))) cur[k] = `${i.name} เหลือ ${i.qty} ${Rules.advice(f, i.qty)}`;
  }
  if (on.ev) for (const [id, e] of Object.entries(events)) if (Array.isArray(e.ch) && now > e.at + Rules.GRACE && now - e.at < 2 * 864e5) { const o = Rules.open(e, items); if (o.length) cur['ev:' + id] = `${o.map(c => (items[c.code] ? items[c.code].name : c.code) + ' ' + Rules.DIR[c.dir]).join(', ')} เมื่อ ${when(e.at)} แต่ไม่พบรายการเบิกหรือรับเข้า`; }
  if (on.miss) for (const i of Rules.missing(last, items)) cur['miss:' + i.code] = `${i.name} ยอดไม่ตรง ระบบมี ${last.miss[i.code].qty} กล้องเห็น ${last.miss[i.code].n}`;
  if (on.off && Rules.offline(shelf.watch, last, now)) cur.off = `กล้องไม่ได้ตรวจชั้นตั้งแต่ ${when(Rules.lastOk(shelf.watch, last))}`;
  const keep = (done || []).filter(k => k in cur), fresh = []; let size = 0; for (const k of Object.keys(cur)) if (!keep.includes(k)) { size += cur[k].length + 3; if (fresh.length && size > 4500) break; fresh.push(k); } // LINE รับข้อความยาวจำกัด ที่เหลือส่งรอบถัดไป
  return { keep, fresh, text: fresh.map(k => '• ' + cur[k]).join('\n') };
}
async function send(token, to, text, key = randomUUID()) {
  let r; try { r = await fetch(API + '/v2/bot/message/' + (to ? 'push' : 'broadcast'), { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, 'x-line-retry-key': key }, body: JSON.stringify({ ...(to ? { to } : {}), messages: [{ type: 'text', text: text.slice(0, 4900) }] }) }); } catch { throw new Error('ต่อ LINE ไม่ได้ ตรวจอินเทอร์เน็ตของคอม'); }
  if (r.ok || r.status === 409) return; const m = r.status === 401 ? 'Channel access token ไม่ถูกต้องหรือหมดอายุ' : r.status === 429 ? 'ส่งครบโควตาข้อความของเดือนนี้แล้ว หรือส่งถี่เกินไป' : r.status === 400 ? 'LINE ไม่รับข้อความ ตรวจ User ID หรือ Group ID หรือเว้นว่างไว้' : 'LINE ตอบกลับผิดพลาด ' + r.status; throw new Error(m);
}
async function botInfo(token) { // ชื่อและไอดีของ OA ใช้ยืนยันว่าโทเคนถูกบัญชี
  let r; try { r = await fetch(API + '/v2/bot/info', { signal: AbortSignal.timeout(15000), headers: { authorization: 'Bearer ' + token } }); } catch { throw new Error('ต่อ LINE ไม่ได้ ตรวจอินเทอร์เน็ตของคอม'); }
  if (!r.ok) throw new Error(r.status === 401 ? 'Channel access token ไม่ถูกต้อง คัดลอกใหม่ทั้งบรรทัด และดูว่าไม่ใช่ Channel secret' : 'LINE ตอบกลับผิดพลาด ' + r.status); const j = await r.json(); return { name: String(j.displayName || ''), id: String(j.basicId || '') };
}
class Notifier {
  constructor(store, cfg) { this.store = store; this.cfg = cfg; this.wait = 0; }
  start(ms = 60000) { const f = () => this.tick().catch(e => console.error('line', e.message)); this.t = setInterval(f, ms); this.store.on('change', () => { clearTimeout(this.d); this.d = setTimeout(f, 3000); }); f(); }
  stop() { clearInterval(this.t); clearTimeout(this.d); }
  async tick(now = Date.now()) {
    const { line, lineTo, notify, plan } = this.cfg(); if (!line || this.busy || now < this.wait) return; this.busy = true;
    try {
      const s = this.store; let since = s.kv('moveSince'); if (!since) s.kv('moveSince', since = now); const d = decide(s.kv('notified'), { items: s.col('items'), events: s.col('events'), shelf: s.col('shelf') }, now, { ...ON, ...notify }, since, plan); if (!d.fresh.length) { s.kv('notified', d.keep); return; }
      const k = d.fresh.join(); if (!this.key || this.key.k !== k) this.key = { k, id: randomUUID() };
      try { await send(line, lineTo, 'แจ้งเตือนสต็อก\n' + d.text, this.key.id); s.kv('notified', [...d.keep, ...d.fresh]); s.kv('lineLast', { at: now, ok: true, msg: 'ส่งสำเร็จ' }); } catch (e) { this.wait = now + 5 * 60000; s.kv('lineLast', { at: now, ok: false, msg: e.message }); }
    } finally { this.busy = false; }
  }
}
module.exports = { decide, send, botInfo, Notifier, ON };
