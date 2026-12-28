/* กติกาที่ใช้ร่วมกันทั้งหน้าเว็บและตัวส่ง LINE */
(function (g) {
  const GRACE = 15 * 60000, DIR = { '-1': 'ของลดลง', 0: 'ของในช่องเปลี่ยนไป', 1: 'ของเพิ่มขึ้น' };
  // มีคนลงรายการที่ตรงกับเหตุการณ์แล้วหรือยัง
  const logged = (e, c, items) => { const i = items[c.code]; return !i || (i.log || []).some(l => l.at > e.from - GRACE && l.at < e.at + GRACE && (l.k === 'count' || !c.dir || (c.dir < 0 ? l.k === 'out' : l.k === 'in'))); };
  const open = (e, items) => e.ack ? [] : e.ch.filter(c => !logged(e, c, items));
  const missing = (last, items) => last && last.miss ? Object.values(items).filter(i => last.miss[i.code] && last.miss[i.code].streak >= 2 && !(i.counted > last.at)) : [];
  const lastOk = (w, last) => Math.max(w.since || 0, last && last.auto ? last.at : 0);
  const offline = (w, last, now) => !!(w && w.on) && now - lastOk(w, last) > (w.every * 3 + 5) * 60000;
  /* ความเคลื่อนไหวหน้าชั้น: n = สัดส่วนภาพที่เปลี่ยนจากวินาทีก่อน คืน true ครั้งเดียวเมื่อเคยขยับแล้วนิ่งครบ 3 วินาที */
  const motion = (s, n, t) => { if (n > (s.hot ? .012 : .03)) { s.hot = true; s.at = t; return false; } if (!s.hot || t - s.at < 3000) return false; s.hot = false; return true; };
  const R = { GRACE, DIR, logged, open, missing, offline, lastOk, motion };
  if (typeof module === 'object') module.exports = R; else g.Rules = R;
})(this);
