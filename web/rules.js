/* กติกาที่ใช้ร่วมกันทั้งหน้าเว็บและตัวส่ง LINE */
(function (g) {
  const GRACE = 15 * 60000, DIR = { '-1': 'ของลดลง', 0: 'ของในช่องเปลี่ยนไป', 1: 'ของเพิ่มขึ้น' };
  // มีคนลงรายการที่ตรงกับเหตุการณ์แล้วหรือยัง
  const logged = (e, c, items) => { const i = items[c.code]; return !i || (i.log || []).some(l => l.at > e.from - GRACE && l.at < e.at + GRACE && (l.k === 'count' || !c.dir || (c.dir < 0 ? l.k === 'out' : l.k === 'in'))); };
  const open = (e, items) => e.ack ? [] : e.ch.filter(c => !logged(e, c, items));
  // รายการเบิกหรือรับเข้าที่ลงใกล้เวลาในภาพ เรียงจากใกล้ที่สุด
  const near = (v, items) => Object.entries(items).flatMap(([code, i]) => (i.log || []).filter(l => l.k !== 'count' && Math.abs(l.at - v.at) <= GRACE).map(l => ({ ...l, code, name: i.name }))).sort((a, b) => Math.abs(a.at - v.at) - Math.abs(b.at - v.at));
  const missing = (last, items) => last && last.miss ? Object.values(items).filter(i => last.miss[i.code] && last.miss[i.code].streak >= 2 && !(i.counted > last.at)) : [];
  // ok = เวลาที่ตัวเฝ้าตรวจสำเร็จล่าสุด เก็บแยกไว้เพราะการกดตรวจเองจะเขียนทับผลล่าสุด
  const autoAt = last => last ? last.ok || (last.auto ? last.at : 0) : 0, lastOk = (w, last) => Math.max(w.since || 0, autoAt(last));
  /* จำนวนจากการตรวจนับของคนหลังผลตรวจล่าสุด คืน null ถ้าไม่มี moved = ของในช่องเปลี่ยนหลังผลตรวจนั้น จึงรวมรายการที่ลงต่อจากการนับด้วย */
  const counted = (i, last, moved) => { if (!last || !(i.counted > last.at)) return null; const c = (i.log || []).findLast(l => l.k === 'count'); return !c ? null : moved ? i.qty : c.b; };
  const offline = (w, last, now) => !!(w && w.on) && now - lastOk(w, last) > (w.every * 3 + 5) * 60000;
  /* ความเคลื่อนไหวหน้าชั้น: n = สัดส่วนภาพที่เปลี่ยนจากวินาทีก่อน คืน true ครั้งเดียวเมื่อเคยขยับแล้วนิ่งครบ 3 วินาที */
  const motion = (s, n, t) => { if (n > (s.hot ? .012 : .03)) { s.hot = true; s.at = t; return false; } if (!s.hot || t - s.at < 3000) return false; s.hot = false; return true; };
  /* คาดการณ์จากรายการเบิกย้อนหลังไม่เกิน 90 วัน ต้องมีประวัติอย่างน้อย 28 วันและเบิก 3 ครั้ง
     lead = วันรอของหลังสั่ง, cover = สั่งครั้งหนึ่งให้พอใช้กี่วัน */
  const DAY = 864e5, PLAN = { lead: 14, cover: 60, minDays: 28, minOuts: 3 };
  const forecast = (i, now, p) => {
    const { lead, cover, minDays, minOuts } = { ...PLAN, ...p }, log = i.log || [], low = i.qty <= i.min, from = Math.max(now - 90 * DAY, log.length ? log[0].at : now), span = (now - from) / DAY, outs = log.filter(l => l.k === 'out' && l.at >= from && l.at <= now);
    if (span < minDays || outs.length < minOuts) return { low, need: low, order: 0 };
    const rate = outs.reduce((t, l) => t - l.d, 0) / span, days = Math.floor(i.qty / rate), need = low || days <= lead; return { low, need, days, month: +(rate * 30).toFixed(1), order: need ? Math.max(1, Math.ceil(rate * (lead + cover) + i.min - i.qty)) : 0 };
  };
  const runsOut = f => f.days == null ? '' : f.days < 1 ? 'น่าจะหมดภายในวันนี้' : f.days > 180 ? 'น่าจะพอใช้เกิน 6 เดือน' : `น่าจะหมดในอีกราว ${f.days} วัน`, advice = (f, qty) => [qty ? runsOut(f) : f.days == null ? '' : 'หมดแล้ว', f.order ? `ควรสั่ง ${f.order} กล่อง` : ''].filter(Boolean).join(' ');
  /* สรุปการเบิกรายแผนก คิดเงินจากราคาปัจจุบันของรุ่น ชื่อที่ต่างกันแค่คำว่าแผนกหรือช่องว่างนับเป็นแผนกเดียวกัน */
  const deptName = s => String(s || '').replace(/\s+/g, ' ').trim().replace(/^แผนก\s*(?=.)/, '') || 'ไม่ระบุ';
  const depts = (rows, items) => {
    const D = new Map(); for (const m of rows) if (m.k === 'out') { const name = deptName(m.dp), k = name.toLowerCase(), d = D.get(k) || { name, times: 0, n: 0, cost: 0, blank: 0, items: {} }, i = items[m.code], price = i && i.price > 0 ? i.price : 0, x = d.items[m.code] = d.items[m.code] || { code: m.code, name: i ? i.name : m.name || m.code, n: 0, price }; D.set(k, d); d.times++; d.n -= m.d; x.n -= m.d; d.cost -= m.d * price; if (!price) d.blank -= m.d; }
    return [...D.values()].map(d => ({ ...d, items: Object.values(d.items).sort((a, b) => b.n - a.n) })).sort((a, b) => b.cost - a.cost || b.n - a.n);
  };
  /* กล้องตัวเดียวดูได้หลายชั้น แต่ละชั้นมีเอกสารชุดของตัวเอง ชั้นแรกใช้ชื่อเดิม (config last base) ชั้นถัดไปต่อท้าย -2 -3 */
  const viewOf = i => i.view || '', views = shelf => { const V = Object.keys(shelf).map(k => /^config(-\d+)?$/.exec(k)).filter(Boolean).map(m => ({ id: m[1] || '', no: m[1] ? +m[1].slice(1) : 1 })).sort((a, b) => a.no - b.no); return (V.length ? V : [{ id: '', no: 1 }]).map(v => { const conf = shelf['config' + v.id] || null; return { ...v, conf, last: shelf['last' + v.id] || null, name: conf && conf.name || `ชั้น ${v.no}` }; }); };
  const ready = (v, items) => !!(v.conf && v.conf.ref && !v.conf.sim) && Object.values(items).some(i => i.rect && viewOf(i) === v.id);
  // จุดพักกล้อง: ชั้นแรกที่ตั้งตำแหน่งแล้วแต่ไม่มีช่องหมึก และมีชั้นอื่นให้ตรวจ
  const rest = (shelf, items) => { const [v, ...o] = views(shelf); return v.conf && v.conf.ref && !v.conf.sim && v.conf.pos && !ready(v, items) && o.some(x => ready(x, items)) ? v : null; };
  // รวมผลตรวจของทุกชั้นเป็นผลเดียว ok ใช้ชั้นที่ตรวจไว้นานที่สุด ชั้นไหนตรวจไม่ได้จะได้รู้
  const sum = (shelf, items) => {
    const V = views(shelf); if (V.length < 2) return V[0].last; const L = V.filter(v => v.last && v.last.v === 3), R_ = V.filter(v => ready(v, items)); if (!L.length) return null; const seen = {}, miss = {};
    for (const v of L) for (const i of Object.values(items)) if (viewOf(i) === v.id) { if (v.last.seen[i.code]) seen[i.code] = v.last.seen[i.code]; if (v.last.miss[i.code] && !(i.counted > v.last.at)) miss[i.code] = v.last.miss[i.code]; }
    const n = Object.values(miss).filter(m => m.streak >= 2).length; return { v: 3, at: Math.max(...L.map(v => v.last.at)), ok: R_.length ? Math.min(...R_.map(v => autoAt(v.last))) : 0, seen, miss, msg: n ? `พบยอดไม่ตรง ${n} รุ่น` : 'ภาพตรงกับยอดในระบบ' };
  };
  const R = { viewOf, views, ready, rest, sum, DAY, PLAN, forecast, runsOut, advice, deptName, depts, GRACE, DIR, logged, open, near, missing, offline, autoAt, lastOk, counted, motion };
  if (typeof module === 'object') module.exports = R; else g.Rules = R;
})(this);
