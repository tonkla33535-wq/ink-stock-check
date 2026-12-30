const Rules = require('../web/rules.js');
// รายงาน A4 แบบทางการ ใช้หน้าเดียวกันทั้งดูตัวอย่างและแปลงเป็น PDF
const KD = { in: 'รับเข้า', out: 'เบิก', count: 'ตรวจนับ' }, esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const day = t => new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }), short = t => new Date(t).toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' }), time = t => new Date(t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
const baht = n => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sign = n => (n > 0 ? '+' : '') + n;
// from/to เป็น YYYY-MM-DD ตามเวลาเครื่อง รวมวันสุดท้ายทั้งวัน
function range(from, to) {
  const p = (s, add) => { if (!s) return null; const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s), d = m && new Date(+m[1], m[2] - 1, +m[3] + add); if (!d || isNaN(d)) throw Object.assign(new Error('range'), { code: 'invalid_argument', th: 'วันที่ไม่ถูกต้อง', status: 400 }); return +d; };
  const a = p(from, 0), b = p(to, 1); if (a && b && a >= b) throw Object.assign(new Error('range'), { code: 'invalid_argument', th: 'วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด', status: 400 }); return [a ?? -Infinity, b ?? Infinity];
}
function rows(items, archive) { // รวมประวัติปัจจุบันกับที่ย้ายเข้าคลัง ตัดรายการซ้ำ เรียงตามเวลา
  const m = new Map(), add = (code, l) => (l || []).forEach(x => m.set(code + '/' + x.id, { ...x, code, name: items[code] ? items[code].name : code }));
  for (const a of Object.values(archive)) add(a.code, a.log); for (const [c, i] of Object.entries(items)) add(c, i.log); return [...m.values()].sort((a, b) => a.at - b.at);
}
function summary(items, R, [a, b]) {
  const codes = [...new Set([...Object.keys(items), ...R.map(r => r.code)])].sort((x, y) => x.localeCompare(y, 'th', { numeric: true }));
  return codes.map(code => {
    const L = R.filter(r => r.code === code), before = L.filter(r => r.at < a), inn = L.filter(r => r.at >= a && r.at < b), after = L.filter(r => r.at >= b), sum = (k, s) => inn.filter(r => r.k === k).reduce((t, r) => t + r.d * s, 0), now = items[code] ? items[code].qty : 0;
    const start = inn.length ? inn[0].b - inn[0].d : before.length ? before.at(-1).b : after.length ? after[0].b - after[0].d : now, end = inn.length ? inn.at(-1).b : start;
    return { code, name: items[code] ? items[code].name : code, start, in: sum('in', 1), out: sum('out', -1), adj: sum('count', 1), end, gone: !items[code], any: inn.length };
  }).filter(r => !r.gone || r.any);
}
const CSS = `@font-face{font-family:P;font-weight:400;src:url(/fonts/ibm-plex-sans-thai-thai-400-normal.woff2);unicode-range:U+0E01-0E5B,U+200C-200D,U+25CC}@font-face{font-family:P;font-weight:400;src:url(/fonts/ibm-plex-sans-thai-latin-400-normal.woff2);unicode-range:U+0000-00FF,U+2000-206F}@font-face{font-family:P;font-weight:600;src:url(/fonts/ibm-plex-sans-thai-thai-600-normal.woff2);unicode-range:U+0E01-0E5B,U+200C-200D,U+25CC}@font-face{font-family:P;font-weight:600;src:url(/fonts/ibm-plex-sans-thai-latin-600-normal.woff2);unicode-range:U+0000-00FF,U+2000-206F}
*{box-sizing:border-box}body{font:10.5pt/1.5 P,"Leelawadee UI",sans-serif;color:#111;background:#fff;margin:0}h1{font-size:17pt;font-weight:600;margin:0;line-height:1.35}h2{font-size:12pt;font-weight:600;margin:16pt 0 5pt;break-after:avoid}p{margin:0}
.top{border-bottom:1.5pt solid #0b6e74;padding-bottom:8pt;margin-bottom:8pt}.org{font-weight:600;color:#0b6e74}.meta{display:flex;justify-content:space-between;gap:12pt}
table{width:100%;border-collapse:collapse}th{background:#e3f0f0;font-weight:600;text-align:left}th,td{border:.5pt solid #8a94a0;padding:3.5pt 6pt;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.w{white-space:nowrap}thead{display:table-header-group}tr{break-inside:avoid}.low{font-weight:600;color:#a3123a}tfoot{display:table-row-group}tfoot td{font-weight:600;background:#f3f8f8}
.sg{display:flex;justify-content:space-around;gap:30pt;margin-top:38pt;break-inside:avoid;text-align:center}.sg div{width:200pt}.sg i{display:block;border-bottom:.75pt dotted #111;height:20pt;margin-bottom:4pt}.sg p{white-space:nowrap}.nt{color:#444;font-size:9.5pt;margin-top:6pt}
@media screen{body{max-width:210mm;margin:0 auto;padding:12mm}}`;
const table = (heads, body, foot = '') => `<table><thead><tr>${heads.map(([t, n]) => `<th${n ? ' class="n"' : ''}>${t}</th>`).join('')}</tr></thead><tbody>${body}</tbody>${foot}</table>`, td = (v, c) => `<td${c ? ` class="${c}"` : ''}>${esc(v)}</td>`;
function html({ kind, items, archive = {}, from = '', to = '', org = '', now = Date.now(), plan = {} }) {
  let title, sub, main, note = ''; const L = Object.entries(items).map(([code, i]) => ({ ...i, code })).sort((a, b) => a.code.localeCompare(b.code, 'th', { numeric: true }));
  if (kind === 'stock') {
    title = 'รายงานยอดหมึกพิมพ์คงเหลือ'; sub = 'ยอด ณ วันที่ ' + day(now) + ' เวลา ' + time(now) + ' น.';
    const F = L.map(i => Rules.forecast(i, now, plan)), cost = L.map((i, n) => F[n].order && i.price > 0 ? F[n].order * i.price : 0), sum = cost.reduce((a, b) => a + b, 0), p = { ...Rules.PLAN, ...plan }, blank = L.some((i, n) => F[n].order && !(i.price > 0));
    main = table([['รหัส'], ['รายการ'], ['คงเหลือ', 1], ['ขั้นต่ำ', 1], ['ใช้ต่อเดือน', 1], ['พอใช้อีก (วัน)', 1], ['ควรสั่ง', 1], ...(sum ? [['ประมาณ (บาท)', 1]] : []), ['สถานะ']], L.map((i, n) => { const f = F[n]; return `<tr>${td(i.code, 'w')}${td(i.name)}${td(i.qty, 'n')}${td(i.min, 'n')}${td(f.month ?? '-', 'n')}${td(f.days == null ? '-' : f.days > 180 ? 'เกิน 180' : f.days, 'n')}${td(f.order || '-', 'n')}${sum ? td(cost[n] ? baht(cost[n]) : '-', 'n') : ''}${f.need ? td(i.qty ? 'ควรสั่งซื้อ' : 'หมด ควรสั่งซื้อ', 'low') : td('ปกติ')}</tr>`; }).join('') || '<tr><td colspan="8">ยังไม่มีรุ่นหมึก</td></tr>', sum ? `<tfoot><tr><td colspan="7">รวมประมาณการสั่งซื้อ</td>${td(baht(sum), 'n')}<td></td></tr></tfoot>` : '');
    note = `คาดการณ์จากการเบิกย้อนหลังไม่เกิน 90 วัน จำนวนที่ควรสั่งคิดให้พอใช้ระหว่างรอของ ${p.lead} วัน และหลังของมาถึงอีก ${p.cover} วัน โดยยังเหลือเท่าขั้นต่ำ เครื่องหมาย - คือประวัติยังไม่พอ (ต้องมีอย่างน้อย ${p.minDays} วันและเบิก ${p.minOuts} ครั้ง) หรือยังไม่ต้องสั่ง` + (sum && blank ? ' ยอดเงินไม่รวมรุ่นที่ยังไม่ได้ใส่ราคา' : '');
  } else if (kind === 'dept') {
    const r = range(from, to), all = rows(items, archive), R = all.filter(x => x.at >= r[0] && x.at < r[1]), G = Rules.depts(R, items), T = k => G.reduce((t, x) => t + x[k], 0), a = r[0] === -Infinity ? (R[0] ? R[0].at : now) : r[0], b = r[1] === Infinity ? now : r[1] - 1, money = (n, blank) => n ? baht(n) + (blank ? '*' : '') : blank ? 'ไม่มีราคา' : '-';
    title = 'รายงานการใช้หมึกพิมพ์รายแผนก'; sub = 'ช่วงวันที่ ' + (day(a) === day(b) ? day(a) : day(a) + ' ถึง ' + day(b)); const total = T('cost');
    main = !G.length ? '<p>ไม่มีการเบิกในช่วงนี้</p>' : '<h2>สรุปรายแผนก</h2>' + table([['ลำดับ', 1], ['แผนก'], ['จำนวนครั้ง', 1], ['จำนวนกล่อง', 1], ['ค่าใช้จ่าย (บาท)', 1], ['ร้อยละ', 1]], G.map((d, n) => `<tr>${td(n + 1, 'n')}${td(d.name)}${td(d.times, 'n')}${td(d.n, 'n')}${td(money(d.cost, d.blank), 'n')}${td(total ? (d.cost * 100 / total).toFixed(1) : '-', 'n')}</tr>`).join(''), `<tfoot><tr><td colspan="2">รวม</td>${td(T('times'), 'n')}${td(T('n'), 'n')}${td(money(total, T('blank')), 'n')}${td(total ? '100.0' : '-', 'n')}</tr></tfoot>`)
      + '<h2>แยกตามรุ่น</h2>' + table([['แผนก'], ['รหัส'], ['รายการ'], ['จำนวนกล่อง', 1], ['ราคาต่อกล่อง', 1], ['รวม (บาท)', 1]], G.flatMap(d => d.items.map(x => `<tr>${td(d.name)}${td(x.code, 'w')}${td(x.name)}${td(x.n, 'n')}${td(x.price ? baht(x.price) : 'ไม่มีราคา', 'n')}${td(x.price ? baht(x.price * x.n) : '-', 'n')}</tr>`)).join(''));
    note = 'คิดจากรายการเบิก ใช้ราคาต่อกล่องที่ตั้งไว้ ณ วันที่จัดทำ ไม่รวมยอดที่ปรับจากการตรวจนับ' + (T('blank') ? ` * ไม่รวมหมึก ${T('blank')} กล่องที่ยังไม่ได้ใส่ราคา` : '');
  } else {
    const r = range(from, to), all = rows(items, archive), R = all.filter(x => x.at >= r[0] && x.at < r[1]), S = summary(items, all, r), T = k => S.reduce((t, x) => t + x[k], 0), a = r[0] === -Infinity ? (R[0] ? R[0].at : now) : r[0], b = r[1] === Infinity ? now : r[1] - 1;
    title = 'รายงานการรับเข้าและเบิกหมึกพิมพ์'; sub = 'ช่วงวันที่ ' + (day(a) === day(b) ? day(a) : day(a) + ' ถึง ' + day(b));
    main = '<h2>สรุปตามรุ่น</h2>' + table([['รหัส'], ['รายการ'], ['ยอดยกมา', 1], ['รับเข้า', 1], ['เบิก', 1], ['ปรับจากตรวจนับ', 1], ['คงเหลือสิ้นช่วง', 1]], S.map(s => `<tr>${td(s.code, 'w')}${td(s.name)}${td(s.start, 'n')}${td(s.in, 'n')}${td(s.out, 'n')}${td(s.adj ? sign(s.adj) : 0, 'n')}${td(s.end, 'n')}</tr>`).join('') || '<tr><td colspan="7">ยังไม่มีรุ่นหมึก</td></tr>', S.length ? `<tfoot><tr><td colspan="2">รวม</td>${td(T('start'), 'n')}${td(T('in'), 'n')}${td(T('out'), 'n')}${td(T('adj') ? sign(T('adj')) : 0, 'n')}${td(T('end'), 'n')}</tr></tfoot>` : '')
      + `<h2>รายการทั้งหมด ${R.length} รายการ</h2>` + (R.length ? table([['ลำดับ', 1], ['วันที่'], ['เวลา'], ['รายการ'], ['ประเภท'], ['จำนวน', 1], ['คงเหลือ', 1], ['ผู้ทำรายการ'], ['แผนก']], R.map((m, n) => `<tr>${td(n + 1, 'n')}${td(short(m.at), 'w')}${td(time(m.at), 'w')}${td(m.name)}${td(KD[m.k] || m.k, 'w')}${td(sign(m.d), 'n')}${td(m.b, 'n')}${td(m.p)}${td(m.dp || '')}</tr>`).join('')) : '<p>ไม่มีรายการในช่วงนี้</p>');
  }
  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${CSS}</style></head><body><div class="top">${org ? `<p class="org">${esc(org)}</p>` : ''}<h1>${title}</h1><div class="meta"><p>${sub}</p><p>จัดทำเมื่อ ${short(now)} ${time(now)} น.</p></div></div>${main}<p class="nt">หน่วยนับ: กล่อง ข้อมูลจากโปรแกรมคลังพร้อม (StockReady)${note ? '<br>' + note : ''}</p><div class="sg">${['ผู้จัดทำ', 'ผู้ตรวจสอบ'].map(t => `<div><i></i><p>(${'&nbsp;'.repeat(44)})</p><p>${t}</p><p>วันที่ ........ / ........ / ............</p></div>`).join('')}</div></body></html>`;
}
module.exports = { html, rows, summary, range };
