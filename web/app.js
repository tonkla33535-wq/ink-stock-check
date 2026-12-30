{
const $ = i => document.getElementById(i), view = $('view');
const el = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, v] of Object.entries(p)) a in e && a !== 'list' && a !== 'style' ? e[a] = v : e.setAttribute(a, v); e.append(...k.filter(x => x != null)); return e; };
const ST = { has: 'มี', low: 'เหลือน้อย', empty: 'หมด' }, SC = { has: '#0089bd', low: '#ffd21f', empty: '#cf0a68' }, KD = { in: 'รับเข้า', out: 'เบิก', count: 'ตรวจนับ' };
const SAMPLE = [['A', 'หมึกรุ่น A', '#0089bd', 2], ['B', 'หมึกรุ่น B', '#cf0a68', 1], ['C', 'หมึกรุ่น C', '#ffd21f', 2], ['D', 'หมึกรุ่น D', '#17181c', 3]];
const SR = { A: [.08, .1, .38, .32], B: [.54, .1, .38, .32], C: [.08, .56, .38, .32], D: [.54, .56, .38, .32] };
let db, items = null, shelf = {}, vw = '', conf = null, last = null, draft = {}, cur = '', off = [];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8), sleep = t => new Promise(r => setTimeout(r, t));
const ls = (k, v) => { try { return v === undefined ? localStorage.getItem('ink-' + k) || '' : localStorage.setItem('ink-' + k, v); } catch { return ''; } };
const when = t => new Date(t).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
let mt; const say = (t, bad) => { clearTimeout(mt); $('msg').replaceChildren(el('p', { className: bad ? 'bad' : '', textContent: t })); mt = setTimeout(() => $('msg').replaceChildren(), bad ? 12000 : 6000); };
const why = e => (e && e.th) || 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง';
const E = th => Object.assign(new Error(th), { th });
const guard = (b, f) => async ev => { ev && ev.preventDefault && ev.preventDefault(); if (b.disabled) return; b.disabled = true; try { await f(ev); } catch (e) { console.warn(e && (e.code || e.message)); say(why(e), 1); } finally { b.disabled = false; } };
const list = () => Object.values(items || {}).sort((a, b) => a.code.localeCompare(b.code, 'th', { numeric: true }));
const missing = () => { const m = new Set(Rules.missing(sum(), items || {})); return list().filter(i => m.has(i)); };
// ผลที่กล้องเห็นต่อรุ่น: { n, s สถานะ, f ความกว้าง, a พื้นที่, by: ai|user|area, pts, sure }
/* เหตุการณ์จากกล้องวงจรปิด: { at, from, ch: [{ code, dir: -1 ลดลง | 1 เพิ่มขึ้น | 0 เปลี่ยน }], ack } ภาพแยกไว้ใน eventpics */
let events = [], base0 = null, wat = null; const { GRACE, DIR } = Rules, admin = () => Local.info.admin;
const logged = (e, c) => Rules.logged(e, c, items), open_ = e => Rules.open(e, items), alerts = () => events.filter(e => Date.now() > e.at + GRACE && open_(e).length);
const nameOf = c => items[c] ? items[c].name : c, offline = () => Rules.offline(wat, sum(), Date.now());
/* vw = ชั้นที่กำลังดูหรือกำลังตรวจ conf last base0 เป็นของชั้นนั้น */
const sum = () => Rules.sum(shelf, items || {}), views = () => Rules.views(shelf), P = k => 'shelf/' + k + vw, here = i => !!i.rect && Rules.viewOf(i) === vw, vname = () => (views().find(v => v.id === vw) || { name: '' }).name;
const pull = () => { if (vw && !shelf['config' + vw]) { vw = ''; cam.quad = null; } conf = shelf['config' + vw] || null; last = shelf['last' + vw] || null; base0 = shelf['base' + vw] || null; }, lastOf = i => i && shelf['last' + Rules.viewOf(i)] || null;
const toView = id => { vw = id; pull(); cam.quad = conf && conf.quad || null; };
const sees = i => { const l = lastOf(i), s = l && l.v === 3 && l.seen[i.code]; return s ? s.n : null; };
const tol = (by, q) => by === 'user' ? 0 : by === 'ai' ? (q < 10 ? 0 : Math.round(q * .06)) : by === 'area' ? Math.max(q > 3 ? 1 : 0, Math.round(q * .15)) : Math.max(1, Math.round(q * .3));
const differs = (n, q, by) => !n !== !q || Math.abs(n - q) > tol(by, q);
const PROMPT = `แต่ละภาพคือหนึ่งช่องของชั้นวางตลับหมึก เรียงตามรายการด้านล่าง วางลึกแค่ชิ้นเดียวจึงไม่มีชิ้นซ่อนข้างหลัง แต่อาจซ้อนขึ้นไปหลายชั้น เอียง หรือเหลื่อมกัน
หนึ่งห่อคือหนึ่งชิ้น อาจเป็นห่อถุงลมใสเป็นลอน ห่อถุงดำทึบ หรือกล่อง
ระวัง: ถุงลมหนึ่งห่อมีลอนและแสงสะท้อนเป็นเส้นขนานหลายเส้น ทั้งแนวตั้งและแนวนอน เส้นเหล่านั้นไม่ใช่หลายชิ้น ให้ดูขอบนอกของทั้งห่อว่าต่อเนื่องเป็นก้อนเดียว ห่อดำที่แทรกระหว่างห่อใสนับเป็นหนึ่งชิ้นต่อหนึ่งก้อน
ไล่ทีละชิ้นจากล่างขึ้นบน ซ้ายไปขวา รวมชิ้นที่ถูกบังบางส่วน ไม่นับป้ายกระดาษ และไม่นับของในช่องข้างเคียงหรือชั้นอื่นที่ติดมาที่ขอบภาพ ช่องว่างตอบรายการว่าง
ตอบเป็น JSON array เท่านั้น หนึ่ง object ต่อหนึ่งภาพ ตามลำดับภาพ items มีหนึ่งคู่ [x,y] ต่อหนึ่งชิ้น เป็นจุดกลางของชิ้น หน่วย 0-100 ของความกว้างและความสูงภาพ sure เป็น false ถ้าแยกชิ้นได้ไม่ชัด
ตัวอย่าง: [{"image":1,"items":[[12,80],[40,78]],"sure":true}]
ภาพทั้งหมด:
`;
const blobOf = u => { const b = atob(u.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Blob([a], { type: 'image/jpeg' }); };
const small = c => { const o = Vision.mk(700, Math.round(700 * c.height / c.width)); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', .8); };
async function learn(code, n) { // จำภาพช่องล่าสุดเป็นตัวอย่างของรุ่นนี้
  const last = lastOf(items[code]);
  if (!(n > 0) || !last || last.v !== 3 || !last.rects[code] || !(last.seen[code] && last.seen[code].n)) return false; let img = cam.shotAt === last.at && cam.crops && cam.crops[code];
  if (!img) { const i = await loadImg(last.img), o = Vision.mk(i.naturalWidth, i.naturalHeight); o.getContext('2d').drawImage(i, 0, 0); const c = Vision.slot(o, [[0, 0], [1, 0], [1, 1], [0, 1]], null, last.rects[code], o.height / o.width, 700); img = c.toDataURL('image/jpeg', .85); }
  await db.doc('examples/' + code).set({ n, img, at: Date.now() }); return true;
}
const aiWhy = e => (e && e.th) || 'Claude นับไม่สำเร็จ ลองใหม่ หรือใช้ตรวจแบบเร็ว';
async function aiCount(shot, L, use, ar) { // คืนรายการ { n, pts, sure } ตามลำดับ use
  if (!Local.info.claude) throw E('ใส่ Claude API key ในหน้าตั้งค่าก่อน หรือใช้ตรวจแบบเร็ว'); const sample = await claude.use('sample'), lim = sample && await sample.limits().catch(() => null); if (!lim || !lim.images) throw E('หน้านี้ใช้ Claude นับไม่ได้ ลองเปิดในเว็บเบราว์เซอร์ หรือใช้ตรวจแบบเร็ว');
  // ตัวอย่างที่ผู้ใช้ยืนยันแล้วของแต่ละรุ่น ส่งไปคู่กับภาพช่องให้รู้ว่าหนึ่งชิ้นหน้าตาอย่างไร
  const max = Math.min(6, lim.images.maxCount || 1), ex = {}; for (const d of (await db.collection('examples').get().catch(() => ({ docs: [] }))).docs) { const v = d.data(); if (v.n > 0 && /^data:image\/jpeg;base64,/.test(v.img)) ex[d.id] = v; }
  const out = [], parts = []; let room = 0; for (const i of use) { const c = 1 + (ex[i.code] && max > 1 ? 1 : 0); if (c > room) { parts.push([]); room = max; } parts[parts.length - 1].push(i); room -= c; }
  cam.crops = {}; let p = 0;
  for (const part of parts) {
    say(`Claude กำลังนับ ${p + 1}-${p + part.length} จาก ${use.length} ช่อง อาจใช้เวลาถึง 1 นาที`); clearTimeout(mt); p += part.length;
    const R = part.map(i => i.rect), cvs = R.map(r => Vision.slot(shot, L.q, L.H, r, ar, 1000)), images = await Promise.all(cvs.map(c => new Promise(k => c.toBlob(k, 'image/jpeg', .9)))); part.forEach((i, k) => cam.crops[i.code] = small(cvs[k]));
    let q = part.map((i, k) => `ภาพ ${k + 1}: รุ่น ${i.code}` + (i.look ? ` หนึ่งชิ้นของรุ่นนี้คือ ${JSON.stringify(String(i.look).slice(0, 200))}` : '')).join('\n');
    if (max > 1) for (const i of part) if (ex[i.code]) { images.push(blobOf(ex[i.code].img)); q += `\nภาพ ${images.length}: ตัวอย่างอ้างอิง ไม่ต้องนับและไม่ต้องตอบ เป็นช่องของรุ่น ${i.code} ที่ผู้ใช้นับของจริงแล้วว่ามี ${ex[i.code].n} ชิ้นพอดี ใช้ดูว่าหนึ่งชิ้นของรุ่นนี้หน้าตาอย่างไรและกว้างเท่าไร แล้วนับภาพช่องของรุ่นนี้ตามเกณฑ์เดียวกัน`; }
    let a; try { a = await sample.json(PROMPT + q + `\nตอบเฉพาะภาพ 1 ถึง ${part.length}`, { images, cache: false }); } catch (e) { throw E(aiWhy(e)); }
    if (!Array.isArray(a) && part.length === 1) a = [a];
    part.forEach((i, k) => {
      const o = Array.isArray(a) && (a.find(x => x && x.image === k + 1) || (a.length === part.length ? a[k] : null)); if (!o || !Array.isArray(o.items) || o.items.length > 200) throw E('Claude ตอบไม่ครบทุกช่อง ลองใหม่อีกครั้ง');
      const f = Vision.wide(R[k]), pts = o.items.filter(q => Array.isArray(q) && q.length > 1 && q.every(Number.isFinite)).map(q => f(q[0] / 100, q[1] / 100).map(v => +Math.max(0, Math.min(1, v)).toFixed(3))); if (pts.length !== o.items.length) throw E('Claude ตอบผิดรูปแบบ ลองใหม่อีกครั้ง');
      out.push({ n: pts.length, pts: pts.flat(), sure: o.sure !== false });
    });
  } return out;
}
const btn = (t, f, c = '') => { const b = el('button', { type: 'button', className: c, textContent: t }); b.onclick = guard(b, f); return b; };
const chip = i => el('span', { className: 'chip', style: 'background:' + (/^#[0-9a-f]{6}$/i.test(i.color) ? i.color : '#888') });

const move = async (code, k, n, p, dp, id) => (await Local.call('/api/move', { code, k, n, p, dp, id })).b;

/* ---------- หน้าต่าง ๆ ---------- */
const V = {};
const sure = (b, t, f) => { const x = btn(b, async () => { x.hidden = true; const y = btn(t, f), z = btn('ไม่ลบ', () => { y.remove(); z.remove(); x.hidden = false; }, 'alt'); x.after(y, z); }, 'alt'); return x; };
const need = i => i.fc ? i.fc.need : i.qty <= i.min, adv = i => i.fc ? Rules.advice(i.fc, i.qty) : '';
let pre = null; const recount = (i, c = '') => { const a = el('a', { className: c, href: '#ink-' + i.code }, 'นับจริงแล้วแก้ยอด'); a.onclick = () => { const l = lastOf(i); pre = { kind: 'count', from: l.at, n: l.miss[i.code] ? l.miss[i.code].n : i.qty }; }; return a; };
V.stock = () => {
  const draw = () => {
    const all = sum(), L = list().sort((a, b) => need(b) - need(a)), M = missing(), k = [el('h1', {}, 'หมึกคงเหลือ')], T = el('div', { className: 'list' }), low = L.filter(need).length; // รุ่นที่ต้องสั่งขึ้นก่อน
    if (!L.length) k.push(el('p', {}, admin() ? 'ยังไม่มีรุ่นหมึก เริ่มใช้จริงได้เลย หรือใส่ข้อมูลตัวอย่างเพื่อลองก่อน แล้วลบทีหลังได้' : 'ยังไม่มีรุ่นหมึก ผู้ดูแลต้องเพิ่มก่อน'), el('div', { className: 'btns' }, admin() ? el('a', { className: 'btn', href: '#items' }, 'เพิ่มรุ่นหมึก') : '', admin() ? btn('ใส่ข้อมูลตัวอย่าง', sample, 'alt') : ''));
    else k.push(el('p', { className: 'sub' }, all ? `กล้องตรวจล่าสุด ${when(all.at)}: ${all.msg}` : 'แตะรุ่นหมึกเพื่อเบิกหรือรับเข้า'), el('p', { className: low ? 'fc' : 'sub' }, low ? `ควรสั่งซื้อ ${low} จาก ${L.length} รุ่น` : `มี ${L.length} รุ่น ยังไม่ต้องสั่งซื้อ`));
    if (offline()) k.push(el('div', { className: 'note miss' }, el('strong', {}, 'กล้องวงจรปิดไม่ได้ตรวจชั้น'), el('p', {}, `ตรวจสำเร็จล่าสุด ${when(Rules.lastOk(wat, all))} ${wat.note || 'ดูว่ากล้องเปิดอยู่และไม่มีอะไรบัง'}`)));
    for (const e of alerts().slice(0, 3)) k.push(el('div', { className: 'note miss' }, el('strong', {}, open_(e).map(c => `${nameOf(c.code)} ${DIR[c.dir]}`).join(', ')), el('p', {}, `กล้องเห็นเมื่อ ${when(e.at)} แต่ไม่พบรายการในระบบ`), el('a', { className: 'btn', href: '#shelf' }, 'ดูภาพ')));
    for (const i of M) k.push(el('div', { className: 'note miss' }, el('strong', {}, i.name + ' ยอดไม่ตรงกัน'), el('p', {}, `ตอนตรวจ ระบบมี ${all.miss[i.code].qty} ชิ้น แต่กล้องเห็น ${all.miss[i.code].n} ชิ้น อาจมีคนลืมกดเบิกหรือรับเข้า`), recount(i, 'btn')));
    if (L.length) k.push(T), T.append(el('div', { className: 'row hd', ariaHidden: 'true' }, el('span'), el('span', {}, 'รายการ'), el('span', { className: 'bar' }, 'ระดับ'), el('span', {}, 'คงเหลือ'), el('span', {}, 'สถานะ'), el('span', { className: 'quick' })));
    for (const i of L) { const s = all && all.seen && all.seen[i.code], b = el('i', { style: `width:${Math.min(100, i.qty * 100 / Math.max(i.cap, i.min * 2, 1))}%` }); const go = (t, kind) => btn(t, () => { pre = { kind }; location.hash = 'ink-' + i.code; }, 'alt'); T.append(el('div', { className: 'row' }, chip(i), el('span', {}, el('a', { className: 'nm', href: '#ink-' + i.code }, i.name), adv(i) ? el('small', { className: need(i) ? 'fc' : '' }, adv(i)) : null, !admin() ? null : el('small', {}, s && sees(i) != null ? (sees(i) ? `กล้องเห็น ${sees(i)} ชิ้น` : 'กล้องเห็นช่องว่าง') : 'กล้องยังไม่ได้ตรวจ')), el('span', { className: 'bar' + (need(i) ? ' low' : '') }, b), el('strong', {}, String(i.qty), el('small', {}, 'กล่อง')), el('span', { className: 'tag' + (need(i) ? '' : ' fine') }, !i.qty ? 'หมดแล้ว' : need(i) ? 'ควรสั่งซื้อ' : 'ปกติ'), el('span', { className: 'quick' }, go('เบิก', 'out'), go('รับเข้า', 'in')))); }
    view.replaceChildren(...k);
  }; draw(); return draw;
};
V.ink = code => {
  if (!items[code]) { view.replaceChildren(el('h1', {}, 'ไม่พบหมึกรุ่นนี้'), el('a', { href: '#stock' }, 'กลับไปหน้าคงเหลือ')); return () => items[code] && show(); }
  const i = items[code], q = el('strong', {}, String(i.qty)); let id = uid(), kind = draft.kind || (missing().includes(i) ? 'count' : 'out');
  const n = el('input', { id: 'n', type: 'number', inputMode: 'numeric', min: 1, max: 9999, value: draft.n ?? (kind === 'count' ? '' : 1), required: true }), nl = el('label', { htmlFor: 'n' });
  const p = el('input', { id: 'person', maxLength: 60, value: draft.person || ls('person'), required: true, autocomplete: 'name' }), d = el('input', { id: 'dept', maxLength: 60, value: draft.dept || ls('dept'), list: 'depts', autocomplete: 'off' }), dw = el('div', {}, el('label', { htmlFor: 'dept' }, 'แผนก'), d, el('datalist', { id: 'depts' }, ...(Local.info.depts || []).map(value => el('option', { value }))));
  const mode = () => { const c = kind === 'count'; n.min = c ? 0 : 1; nl.textContent = c ? 'นับของจริงได้กี่กล่อง' : 'จำนวนกล่อง'; dw.hidden = kind !== 'out'; d.required = kind === 'out'; };
  const seg = el('fieldset', { className: 'seg' }, el('legend', {}, 'ทำรายการ'), ...Object.entries({ out: 'เบิก', in: 'รับเข้า', count: 'ตรวจนับ' }).map(([k, t]) => { const r = el('input', { type: 'radio', name: 'kind', value: k, checked: k === kind }); r.onchange = () => { kind = k; id = uid(); n.value = k === 'count' ? '' : +n.value || 1; mode(); }; return el('label', {}, r, el('span', {}, t)); }));
  const st = (t, v, a) => { const b = el('button', { type: 'button', className: 'alt', textContent: t, ariaLabel: a }); b.onclick = () => n.value = Math.max(+n.min, Math.min(9999, (+n.value || 0) + v)); return b; };
  const ok = el('button', { className: 'big', textContent: 'ยืนยัน' }), f = el('form', {}, seg, nl, el('div', { className: 'step' }, st('−', -1, 'ลดจำนวน'), n, st('+', 1, 'เพิ่มจำนวน')), el('label', { htmlFor: 'person' }, 'ชื่อผู้ทำรายการ'), p, dw, ok);
  f.onsubmit = guard(ok, async () => { const k = kind, b = await move(code, k, +n.value, p.value, d.value, id).catch(e => { if (e.code === 'dup') id = uid(); throw e; }); if (k === 'count' && from && (lastOf(items[code]) || {}).at === from && Date.now() - from < 18e5) admin() && await learn(code, b).catch(() => { }); ls('person', p.value); ls('dept', d.value); id = uid(); n.value = k === 'count' ? '' : 1; say(`บันทึก${KD[k]}แล้ว ${i.name} เหลือ ${b} กล่อง`); });
  const from = draft.from; draft = {}; mode();
  const hero = el('div', { className: 'hero' }, el('h1', {}, chip(i), i.name), el('div', {}, 'คงเหลือ ', q, ' กล่อง')); const fl = el('p', { className: 'sub' }), fcast = () => { const x = items[code]; fl.textContent = !x || !x.fc ? '' : x.fc.days == null ? `ยังคาดการณ์วันหมดไม่ได้ ต้องมีประวัติอย่างน้อย ${Rules.PLAN.minDays} วันและเบิก ${Rules.PLAN.minOuts} ครั้ง` : `${adv(x)} (ใช้เดือนละประมาณ ${x.fc.month} กล่อง)`; }; fcast(); hero.append(fl);
  view.replaceChildren(el('a', { className: 'back', href: '#stock' }, '← หมึกคงเหลือทั้งหมด'), el('div', { className: 'narrow' }, hero, f)); return () => { if (items[code]) { q.textContent = items[code].qty; fcast(); } };
};
const baht = n => n.toLocaleString('th-TH', { maximumFractionDigits: 2 });
const hist = { per: 'month', from: '', to: '', k: '', bad: false }, ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const span = () => { const n = new Date(), y = n.getFullYear(), m = n.getMonth(); return hist.per === 'month' ? [ymd(new Date(y, m, 1)), ymd(n)] : hist.per === 'last' ? [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))] : hist.per === 'year' ? [`${y}-01-01`, ymd(n)] : hist.per === 'pick' ? [hist.from, hist.to] : ['', '']; };
const saveFile = async (filename, data) => { try { await (await claude.use('downloads')).save({ filename, data }); } catch (e) { if (e.code !== 'declined') throw E('ดาวน์โหลดไม่สำเร็จ ลองใหม่อีกครั้ง'); } };
async function savePdf(q, name) { say('กำลังสร้าง PDF'); let r; try { r = await fetch('/api/report.pdf?' + new URLSearchParams(q)); } catch { throw E('ติดต่อโปรแกรมบนคอมไม่ได้'); } if (!r.ok) throw await r.json(); await saveFile(name, await r.blob()); say('สร้าง PDF แล้ว เปิดดูได้ทั้งบนคอมและมือถือ'); }
/* กรอบช่อง ชื่อรุ่น และจุดนับ วาดทับรูปชั้น */
const dot = (x, y, k, big, tag = 'i') => el(tag, { className: 'dot' + (big ? ' num' : ''), style: `left:${x * 100}%;top:${y * 100}%` }, big ? String(k) : '');
const poly = (r, c, f) => `<polygon points="${Vision.corners(r).map(p => p.map(Number).join()).join(' ')}" fill="${f}" stroke="${c}" stroke-width="3" vector-effect="non-scaling-stroke"/>`;
function mark(box, r, text, pts, n, bad) {
  if (r.length === 12) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 1 1'); s.setAttribute('preserveAspectRatio', 'none'); s.innerHTML = poly(r, bad ? '#cf0a68' : '#0089bd', 'none'); box.append(s, el('div', { className: 'fr q' + (bad ? ' bad' : ''), style: `left:${r[4] * 100}%;top:${r[5] * 100}%` }, el('span', {}, text))); }
  else box.append(el('div', { className: 'fr' + (bad ? ' bad' : ''), style: `left:${r[0] * 100}%;top:${r[1] * 100}%;width:${r[2] * 100}%;height:${r[3] * 100}%` }, el('span', {}, text)));
  for (let k = 0; pts && k < pts.length; k += 2) box.append(dot(pts[k], pts[k + 1], k / 2 + 1, n <= 12));
}
let chkNew = () => { };
V.history = () => {
  let old = [], vis = [], most = 12, chk = [], chkKey, chkErr = '', chkN = 0, more = 30; const checks = el('div'), pics = el('div'), body = el('div'), dept = el('div'), sum = el('p', { className: 'sub' }), fd = (id, k) => { const i = el('input', { id, type: 'date', value: hist[k] }); i.onchange = () => { hist[k] = i.value; draw(); }; return i; };
  const pick = (id, k, O) => { const x = el('select', { id }, ...O.map(([v, t]) => el('option', { value: v, selected: v === hist[k] }, t))); x.onchange = () => { hist[k] = x.value; if (k === 'per') { if (x.value === 'pick' && !hist.from) { const n = new Date(); hist.from = $('hf').value = ymd(new Date(n.getFullYear(), n.getMonth(), 1)); hist.to = $('ht').value = ymd(n); } dates.hidden = x.value !== 'pick'; } draw(); }; return x; };
  const dates = el('div', { className: 'flt', hidden: hist.per !== 'pick' }, el('div', {}, el('label', { htmlFor: 'hf' }, 'ตั้งแต่วันที่'), fd('hf', 'from')), el('div', {}, el('label', { htmlFor: 'ht' }, 'ถึงวันที่'), fd('ht', 'to')));
  const rows = () => { const seen = new Set(), [a, b] = span(), lo = a ? +new Date(a + 'T00:00') : -Infinity, hi = b ? +new Date(b + 'T23:59:59.999') : Infinity; return [...list().flatMap(i => (i.log || []).map(m => ({ ...m, code: i.code, name: i.name }))), ...old].filter(m => { const id = m.code + '/' + m.id; return !seen.has(id) && seen.add(id) && m.at >= lo && m.at <= hi; }).sort((x, y) => y.at - x.at); };
  const per = () => { const [from, to] = span(); if (from && to && from > to) throw E('วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด'); return { from, to }; }, csv = async (name, R) => { const c = v => '"' + String(v ?? '').replace(/^[=+@\t\r]|^-(?!\d+$)/, "'$&").replace(/"/g, '""') + '"'; await saveFile(name, '\ufeff' + R.map(r => r.map(c).join(',')).join('\r\n')); };
  const ts = t => { const d = new Date(t); return `${ymd(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const seenAt = v => v.ch.length ? v.ch.map(c => `${nameOf(c.code)} ${DIR[c.dir]}`).join(', ') : '', logs = v => Rules.near(v, Object.assign({}, items)).slice(0, 3).map(l => `${KD[l.k]} ${l.name} ${Math.abs(l.d)} กล่อง โดย ${l.p}`).join(', ');
  const view1 = v => { // ดูภาพใหญ่ พร้อมลบได้
    const d = el('dialog', { className: 'pic' }), close = btn('ปิด', () => d.close(), 'alt'), del = btn('ลบภาพนี้', () => { del.hidden = true; const y = btn('ยืนยันลบภาพ', async () => { await db.doc('visits/' + v.id).delete(); vis = vis.filter(x => x !== v); d.close(); draw(); say('ลบภาพแล้ว'); }); del.after(y); }, 'alt'), im = el('img', { src: '/api/visit.jpg?id=' + v.id, alt: 'ภาพคนที่ชั้นหมึก ' + full(v.at) }); im.onerror = () => im.replaceWith(el('p', {}, 'เปิดภาพนี้ไม่ได้ อาจถูกลบไปแล้ว'));
    d.append(el('strong', {}, full(v.at)), im, el('p', {}, 'กล้องเห็น: ' + (seenAt(v) || 'ไม่เห็นของเปลี่ยน')), el('p', {}, 'รายการที่ลงใกล้เวลานี้: ' + (logs(v) || 'ไม่พบ')), el('div', { className: 'btns' }, close, del)); d.onclose = () => d.remove(); d.onclick = e => { if (e.target === d) d.close(); }; document.body.append(d); d.showModal();
  };
  const drawPics = () => {
    if (!admin()) return pics.replaceChildren(); const [a, b] = span(), lo = a ? +new Date(a + 'T00:00') : -Infinity, hi = b ? +new Date(b + 'T23:59:59.999') : Infinity, L = vis.filter(v => v.at >= lo && v.at <= hi && (v.ok || v.ch.length || logs(v)));
    pics.replaceChildren(el('h2', {}, 'ภาพคนมาหยิบหมึก'), L.length ? el('p', { className: 'sub' }, `${L.length} ภาพในช่วงนี้ แตะเพื่อดูภาพใหญ่ คนในภาพกับชื่อในรายการจับคู่จากเวลาที่ใกล้กัน อาจไม่ใช่คนเดียวกัน`) : el('p', { className: 'sub' }, wat && wat.on && wat.who ? 'ยังไม่มีภาพในช่วงนี้' : 'ยังไม่ได้เปิดเก็บภาพ เปิดได้ที่หน้ากล้อง หัวข้อเฝ้าชั้นอัตโนมัติ'), el('div', { className: 'vis' }, ...L.slice(0, most).map(v => { const b = el('button', { type: 'button' }, el('img', { src: '/api/visit.jpg?id=' + v.id, loading: 'lazy', alt: '' }), el('strong', {}, full(v.at)), el('small', {}, seenAt(v) || 'ไม่เห็นของเปลี่ยน'), el('small', {}, logs(v) || 'ไม่พบรายการใกล้เวลานี้')); b.onclick = () => view1(v); return b; })), L.length > most ? btn('ดูภาพเพิ่ม', () => { most += 24; drawPics(); }, 'alt') : '');
  };
  /* ประวัติการตรวจของกล้อง โหลดใหม่เมื่อช่วงเวลาเปลี่ยนหรือมีผลตรวจใหม่ */
  const SRC = { ai: 'Claude นับ', user: 'คนยืนยัน', area: 'วัดจากพื้นที่', rough: 'ประมาณคร่าว ๆ' }, off = r => r.L.some(x => x.n !== null && x.n !== x.q), verdict = x => x.n === null ? 'ยังไม่มีจำนวน' : x.n === x.q ? 'ตรงกัน' : 'ไม่ตรง';
  const pullChk = async force => { const [a, b] = span(), key = a + '/' + b; if (!force && key === chkKey) return; if (key !== chkKey) { more = 30; chk = null; } chkKey = key; const my = ++chkN; try { const q = new URLSearchParams(); if (a) q.set('from', +new Date(a + 'T00:00')); if (b) q.set('to', +new Date(b + 'T23:59:59.999')); const r = (await Local.call('/api/checks?' + q)).rows; if (my !== chkN) return; chk = r; chkErr = ''; } catch (e) { if (my !== chkN) return; chk = chk || []; chkErr = why(e); } if (checks.isConnected) drawChk(); };
  const viewChk = r0 => { // รูปของรอบนั้น เลื่อนดูรอบอื่นของชั้นเดียวกันได้
    let r = r0, my = 0; const d = el('dialog', { className: 'pic' }), head = el('strong', {}), box = el('div', { className: 'shot' }), note = el('p', {}), S = () => (chk || []).filter(x => x.view === r.view && x.pic), at = () => S().findIndex(x => x.at === r.at), go = k => { const n = S()[at() + k]; if (n) { r = n; return show(); } }, prev = btn('รอบก่อนหน้า', () => go(1), 'alt'), next = btn('รอบถัดไป', () => go(-1), 'alt');
    const show = async () => { const id = ++my, i = at(); head.textContent = `${r.name} ${full(r.at)} (${r.auto ? 'เฝ้าชั้น' : 'กดตรวจ'})`; prev.style.visibility = i < 0 || !S()[i + 1] ? 'hidden' : ''; next.style.visibility = i < 1 ? 'hidden' : ''; note.replaceChildren(...r.L.map(cell)); let p; try { p = await Local.call('/api/check?' + new URLSearchParams({ at: r.at, view: r.view })); } catch (e) { if (id === my) box.replaceChildren(el('p', {}, why(e))); return; } if (id !== my) return; box.replaceChildren(el('img', { src: p.img, alt: head.textContent })); for (const x of r.L) { const m = p.marks[x.c]; if (m && m.r) mark(box, m.r, `${nameOf(x.c)}: ${x.n === null ? '?' : x.n}`, m.p, x.n, x.n !== null && x.n !== x.q); } };
    d.append(head, box, note, el('div', { className: 'btns' }, prev, next, btn('ปิด', () => d.close(), 'alt'))); d.onclose = () => d.remove(); d.onclick = e => { if (e.target === d) d.close(); }; document.body.append(d); d.showModal(); show();
  };
  const cell = x => el('span', { className: 'cn' + (x.n !== null && x.n !== x.q ? ' no' : '') }, `${nameOf(x.c)} ${x.n === null ? 'ยังไม่มีจำนวน' : `${x.n} / ${x.q}`}${x.n !== null && x.n !== x.q ? ' ไม่ตรง' : ''}${x.o != null && x.o !== x.n ? ` (คนแก้จาก ${x.o})` : ''}`);
  const drawChk = () => {
    const A = chk || [], bad = A.filter(off).length, R = hist.bad ? A.filter(off) : A, only = el('input', { type: 'checkbox', id: 'cbad', checked: hist.bad }); only.onchange = () => { hist.bad = only.checked; more = 30; drawChk(); };
    checks.replaceChildren(el('h2', { id: 'checks' }, 'ประวัติการตรวจของกล้อง'), el('p', { className: chkErr ? 'bad' : 'sub' }, chkErr || (!chk ? 'กำลังโหลด' : A.length ? `ในช่วงนี้ตรวจ ${A.length} ครั้ง ตรงกับยอดในระบบ ${A.length - bad} ครั้ง ไม่ตรง ${bad} ครั้ง` + (admin() ? ' รูปเก็บไว้ 30 วัน' : '') : 'ยังไม่มีการตรวจในช่วงนี้ กดตรวจแบบเร็วหรือเริ่มเฝ้าชั้นที่หน้ากล้อง แล้วผลทุกครั้งจะมาอยู่ที่นี่')), ...(!A.length ? [] : [
      el('div', { className: 'btns' }, btn('ไฟล์ Excel (CSV)', () => { per(); return csv(`camera-checks_${ymd(new Date())}.csv`, [['เวลา', 'ชั้น', 'เริ่มโดย', 'รหัส', 'รายการ', 'กล้องนับได้', 'ยอดในระบบ', 'ผล', 'กล้องนับครั้งแรก (ถ้าคนแก้)', 'ที่มาของจำนวน'], ...[...A].reverse().flatMap(r => r.L.map(x => [ts(r.at), r.name, r.auto ? 'เฝ้าชั้น' : 'กดตรวจ', x.c, nameOf(x.c), x.n, x.q, verdict(x), x.o, x.n === null ? '' : SRC[x.by] || '']))]); }, 'alt'), el('label', { className: 'ck', htmlFor: 'cbad' }, only, ' เฉพาะครั้งที่ไม่ตรง')),
      R.length ? el('table', { className: 'dep chk' }, el('thead', {}, el('tr', {}, ...['วันที่และเวลา', 'ชั้น', 'กล้องนับได้ / ยอดในระบบ'].map(t => el('th', {}, t)))), el('tbody', {}, ...R.slice(0, more).map(r => el('tr', {}, el('td', {}, new Date(r.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }), el('small', {}, r.auto ? 'เฝ้าชั้น' : 'กดตรวจ'), r.pic && admin() ? (b => { b.onclick = () => viewChk(r); return b; })(el('button', { type: 'button', className: 'lk', textContent: 'ดูรูป' })) : null), el('td', {}, r.name), el('td', {}, ...r.L.map(cell)))))) : el('p', { className: 'none' }, 'ทุกครั้งในช่วงนี้ตรงกับยอดในระบบ'),
      R.length > more ? btn(`ดูเพิ่ม (เหลืออีก ${R.length - more})`, () => { more += 60; drawChk(); }, 'alt') : ''])); 
  };
  // ภาพที่เวลาใกล้รายการที่สุด ถ้ากล้องระบุรุ่นได้ต้องเป็นรุ่นเดียวกัน
  const picOf = m => m.k === 'count' ? null : vis.filter(v => Math.abs(v.at - m.at) <= GRACE && (!v.ch.length || v.ch.some(c => c.code === m.code))).sort((a, b) => Math.abs(a.at - m.at) - Math.abs(b.at - m.at))[0];
  const draw = () => {
    pullChk(); drawChk(); drawPics(); const A = rows(), R = A.filter(m => !hist.k || m.k === hist.k), T = (k, g) => A.filter(m => m.k === k).reduce((t, m) => t + m.d * g, 0); sum.textContent = `ในช่วงนี้ รับเข้า ${T('in', 1)} กล่อง เบิก ${T('out', -1)} กล่อง`; const G = Rules.depts(A, items), blank = G.reduce((t, d) => t + d.blank, 0), total = G.reduce((t, d) => t + d.cost, 0);
    dept.replaceChildren(...(!G.length ? [] : [el('h2', {}, 'การใช้หมึกรายแผนก'), el('table', { className: 'dep' }, el('thead', {}, el('tr', {}, ...['แผนก', 'ครั้ง', 'กล่อง', 'ค่าใช้จ่าย (บาท)'].map((t, i) => el('th', { className: i ? 'n' : '' }, t)))), el('tbody', {}, ...G.map(d => el('tr', {}, el('td', {}, d.name, el('small', {}, d.items.map(x => `${x.name} ${x.n}`).join(', '))), el('td', { className: 'n' }, String(d.times)), el('td', { className: 'n' }, String(d.n)), el('td', { className: 'n' }, d.cost ? baht(d.cost) : 'ไม่มีราคา'))))), el('p', { className: 'sub' }, (total ? `รวม ${baht(total)} บาท คิดจากราคาปัจจุบัน` : 'ใส่ราคาต่อกล่องที่หน้ารุ่นหมึก เพื่อดูค่าใช้จ่าย') + (total && blank ? ` ไม่รวมหมึก ${blank} กล่องที่ยังไม่ได้ใส่ราคา` : ''))]));
    body.replaceChildren(R.length ? el('table', { className: 'log' }, el('thead', {}, el('tr', {}, ...['วันที่และเวลา', 'รายการ', 'ประเภท', 'จำนวน', 'คงเหลือ', 'ผู้ทำรายการ', 'แผนก'].map((t, i) => el('th', { className: i === 3 || i === 4 ? 'n' : '' }, t)))), el('tbody', {}, ...R.slice(0, 300).map(m => el('tr', {}, el('td', { className: 't' }, new Date(m.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }), (v => { if (!v) return null; const b = el('button', { type: 'button', className: 'lk', textContent: 'ดูภาพ' }); b.onclick = () => view1(v); return b; })(picOf(m))), el('td', { className: 'nm' }, m.name), el('td', {}, KD[m.k]), el('td', { className: 'n' }, (m.d > 0 ? '+' : '') + m.d), el('td', { className: 'n lf' }, String(m.b)), el('td', {}, m.p), el('td', {}, m.dp || ''))))) : el('p', { className: 'none' }, list().length ? 'ไม่มีรายการในช่วงนี้' : 'ยังไม่มีรุ่นหมึก เพิ่มที่หน้ารุ่นหมึก หรือนำเข้าไฟล์สำรองในหน้าตั้งค่า'), R.length > 300 ? el('p', { className: 'sub' }, `แสดง 300 จาก ${R.length} รายการ ดูครบได้ในรายงาน PDF`) : '');
  };
  view.replaceChildren(el('h1', {}, 'ประวัติและรายงาน'), el('div', { className: 'reps' },
    el('section', {}, el('h2', {}, 'รายงานรับเข้าและเบิก'), el('p', { className: 'sub' }, 'ตามช่วงเวลาที่เลือกด้านล่าง มีสรุปรายรุ่นและช่องลงชื่อ'), el('div', { className: 'btns' }, btn('ดาวน์โหลด PDF', () => { const r = per(); return savePdf({ kind: 'history', ...r }, `ink-history_${ymd(new Date())}.pdf`); }), btn('ไฟล์ Excel (CSV)', () => { per(); return csv(`ink-history_${ymd(new Date())}.csv`, [['เวลา', 'รหัส', 'รายการ', 'ประเภท', 'จำนวน', 'คงเหลือ', 'ผู้ทำรายการ', 'แผนก'], ...rows().reverse().map(m => [ts(m.at), m.code, m.name, KD[m.k], m.d, m.b, m.p, m.dp])]); }, 'alt'))),
    el('section', {}, el('h2', {}, 'รายงานยอดคงเหลือ'), el('p', { className: 'sub' }, 'ยอดปัจจุบันทุกรุ่น วันที่คาดว่าจะหมด และจำนวนที่ควรสั่ง'), el('div', { className: 'btns' }, btn('ดาวน์โหลด PDF', () => savePdf({ kind: 'stock' }, `ink-stock_${ymd(new Date())}.pdf`)), btn('ไฟล์ Excel (CSV)', () => csv(`ink-stock_${ymd(new Date())}.csv`, [['รหัส', 'รายการ', 'คงเหลือ', 'ขั้นต่ำ', 'ใช้ต่อเดือน', 'พอใช้อีก (วัน)', 'ควรสั่งซื้อ', 'จำนวนที่ควรสั่ง', 'ราคาต่อกล่อง'], ...list().map(i => { const f = i.fc || {}; return [i.code, i.name, i.qty, i.min, f.month, f.days, need(i) ? 'ใช่' : '', f.order || '', i.price]; })]), 'alt'))),
    el('section', {}, el('h2', {}, 'รายงานรายแผนก'), el('p', { className: 'sub' }, 'จำนวนที่เบิกและค่าใช้จ่ายของแต่ละแผนก ตามช่วงเวลาที่เลือกด้านล่าง'), el('div', { className: 'btns' }, btn('ดาวน์โหลด PDF', () => { const r = per(); return savePdf({ kind: 'dept', ...r }, `ink-dept_${ymd(new Date())}.pdf`); }), btn('ไฟล์ Excel (CSV)', () => { per(); return csv(`ink-dept_${ymd(new Date())}.csv`, [['แผนก', 'รหัส', 'รายการ', 'จำนวนกล่อง', 'ราคาต่อกล่อง', 'รวมบาท'], ...Rules.depts(rows(), items).flatMap(d => d.items.map(x => [d.name, x.code, x.name, x.n, x.price || '', x.price ? +(x.price * x.n).toFixed(2) : '']))]); }, 'alt')))),
    el('h2', {}, 'เลือกช่วงเวลา'), el('div', { className: 'flt' }, el('div', {}, el('label', { htmlFor: 'hp' }, 'ช่วงเวลา'), pick('hp', 'per', [['month', 'เดือนนี้'], ['last', 'เดือนที่แล้ว'], ['year', 'ปีนี้'], ['all', 'ทั้งหมด'], ['pick', 'กำหนดวันที่เอง']])), el('div', {}, el('label', { htmlFor: 'hk' }, 'ประเภท (เฉพาะตารางนี้)'), pick('hk', 'k', [['', 'ทุกประเภท'], ...Object.entries(KD)]))), dates, sum, dept, checks, pics, el('h2', {}, 'รายการทั้งหมด'), body);
  chkNew = () => { if (checks.isConnected) pullChk(true); };
  draw(); if (admin()) db.collection('visits').get().then(s => { vis = s.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.at - a.at); if (body.isConnected) draw(); }, () => say('โหลดภาพไม่สำเร็จ ลองเปิดหน้านี้ใหม่', 1)); db.collection('archive').get().then(a => { old = a.docs.flatMap(d => d.data().log.map(m => ({ ...m, code: d.data().code, name: (items[d.data().code] || {}).name || d.data().code }))); if (old.length && body.isConnected) draw(); }, () => say('โหลดประวัติเก่าไม่สำเร็จ ลองเปิดหน้านี้ใหม่', 1)); return draw;
};
// ป้าย QR: ขนาดเป็นมิลลิเมตรบนกระดาษ A4
const LS = { s: ['เล็ก 6 × 3.5 ซม.', 60, 35, 3, 7], m: ['กลาง 9 × 5 ซม.', 90, 50, 2, 5], l: ['ใหญ่ 18 × 8.5 ซม.', 180, 85, 1, 3] }, lab = { size: 'm', n: {} }, K = 8; // K = จุดต่อมิลลิเมตร
const labCount = c => lab.n[c] ?? 1;
function drawLabel(c, i, x, y, w, h) {
  const q = qrcode(0, 'M'); q.addData(Local.info.base + '/#ink-' + i.code); q.make(); const m = q.getModuleCount(), bar = h * .08, s = Math.floor((h - bar - 2 * K) / (m + 6)), side = s * m, qx = Math.round(x + s * 4), qy = Math.round(y + bar + (h - bar - side) / 2);
  c.fillStyle = '#fff'; c.fillRect(x, y, w, h); c.fillStyle = i.color; c.fillRect(x, y, w, bar); c.fillStyle = '#000'; for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) if (q.isDark(a, b)) c.fillRect(qx + b * s, qy + a * s, s, s);
  c.strokeStyle = '#999'; c.lineWidth = 2; c.strokeRect(x, y, w, h); const tx = qx + side + s * 4, tw = x + w - tx - 2 * K; let f = h * .17; const F = () => c.font = `600 ${f}px Kanit,"Noto Sans Thai",sans-serif`; F(); while (c.measureText(i.name).width > tw && f > h * .08) { f *= .94; F(); }
  c.fillStyle = '#17181c'; c.fillText(i.name, tx, y + h * .47, tw); c.font = `${h * .085}px "IBM Plex Sans Thai","Noto Sans Thai",sans-serif`; c.fillText('รหัส ' + i.code, tx, y + h * .62, tw); c.fillText('สแกนเพื่อเบิก/รับเข้า', tx, y + h * .76, tw);
}
function labelPages() {
  const [, w, h, cols, rows] = LS[lab.size], all = list().flatMap(i => Array(labCount(i.code)).fill(i)), out = [], per = cols * rows, gap = 4, x0 = (210 - cols * w - (cols - 1) * gap) / 2, y0 = (297 - rows * h - (rows - 1) * gap) / 2;
  for (let p = 0; p < all.length; p += per) { const cv = Vision.mk(210 * K, 297 * K), c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); all.slice(p, p + per).forEach((i, n) => drawLabel(c, i, Math.round((x0 + n % cols * (w + gap)) * K), Math.round((y0 + Math.floor(n / cols) * (h + gap)) * K), w * K, h * K)); out.push(cv); }
  return out;
}
async function toPdf(pages) { // PDF แบบง่าย หนึ่งรูปต่อหน้า A4
  const enc = new TextEncoder(), parts = [], off = []; let len = 0; const put = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); len += u.length; }, obj = (n, f) => { off[n] = len; put(n + ' 0 obj\n'); f(); put('\nendobj\n'); };
  put('%PDF-1.4\n'); obj(1, () => put('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>')); obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}]>>`));
  for (const [i, cv] of pages.entries()) { const n = 3 + i * 3, j = new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/jpeg', .93))).arrayBuffer()), t = 'q 595.276 0 0 841.89 0 0 cm /I Do Q'; obj(n, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.276 841.89]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`)); obj(n + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n`); put(j); put('\nendstream'); }); obj(n + 2, () => put(`<</Length ${t.length}>>stream\n${t}\nendstream`)); }
  const x = len, N = 3 + pages.length * 3; put(`xref\n0 ${N}\n0000000000 65535 f \n` + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size ${N}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}
V.labels = () => {
  const rows = el('div'), prev = el('div', { className: 'sheets' }), sum = el('p', { className: 'sub' }); let sig;
  const paint = () => { const P = labelPages(), n = list().reduce((a, i) => a + labCount(i.code), 0); sum.textContent = n ? `รวม ${n} ป้าย ใช้กระดาษ A4 ${P.length} แผ่น` : 'ยังไม่ได้เลือกป้าย ใส่จำนวนอย่างน้อย 1'; prev.replaceChildren(...P.slice(0, 4).map((c, i) => { c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'ตัวอย่างแผ่นที่ ' + (i + 1)); return c; }), ...(P.length > 4 ? [el('p', {}, `และอีก ${P.length - 4} แผ่น`)] : [])); };
  const seg = el('fieldset', { className: 'seg' }, el('legend', {}, 'ขนาดป้าย'), ...Object.entries(LS).map(([k, v]) => { const r = el('input', { type: 'radio', name: 'size', value: k, checked: k === lab.size }); r.onchange = () => { lab.size = k; paint(); }; return el('label', {}, r, el('span', {}, v[0])); }));
  const setAll = v => { list().forEach(i => lab.n[i.code] = v); sig = 0; draw(); };
  const save = async (name, data) => { const dl = await claude.use('downloads'); if (!dl) throw E('ดาวน์โหลดไม่ได้ในหน้านี้ ลองเปิดในเว็บเบราว์เซอร์'); try { await dl.save({ filename: name, data }); return true; } catch (e) { if (e.code !== 'declined') throw E('ดาวน์โหลดไม่สำเร็จ ลองเปิดในเว็บเบราว์เซอร์บนคอมพิวเตอร์'); } };
  const pages = () => { const P = labelPages(); if (!P.length) throw E('ใส่จำนวนป้ายอย่างน้อย 1 ป้าย'); return P; };
  const draw = () => {
    const L = list(), s = JSON.stringify(L.map(i => [i.code, i.name, i.color])); if (s === sig) return; sig = s;
    if (!L.length) { view.replaceChildren(el('h1', {}, 'พิมพ์ป้าย QR'), el('p', {}, 'เพิ่มรุ่นหมึกก่อน แล้วระบบจะสร้าง QR ให้เอง'), el('a', { className: 'btn', href: '#items' }, 'เพิ่มรุ่นหมึก')); return; }
    rows.replaceChildren(...L.map(i => { const n = el('input', { id: 'q-' + i.code, type: 'number', min: 0, max: 50, value: labCount(i.code), ariaLabel: 'จำนวนป้ายของ ' + i.name }); n.oninput = () => { lab.n[i.code] = Math.max(0, Math.min(50, Math.floor(+n.value) || 0)); paint(); }; n.onchange = () => n.value = labCount(i.code); return el('div', { className: 'it lb' }, chip(i), el('span', {}, i.name, el('small', {}, 'รหัส ' + i.code)), n, el('span', {}, 'ป้าย')); }));
    if (!rows.isConnected) view.replaceChildren(el('h1', {}, 'พิมพ์ป้าย QR'), el('p', {}, 'ระบบสร้าง QR ให้ทุกรุ่นเอง เลือกจำนวนและขนาด แล้วบันทึกเป็น PDF เปิดไฟล์แล้วกด Ctrl+P โดยตั้งขนาดเป็น 100% หรือ Actual size'),
      el('div', { className: 'two' }, el('section', {}, seg, el('h2', {}, 'จำนวนป้าย'), rows, el('div', { className: 'btns' }, btn('ทุกรุ่น รุ่นละ 1', () => setAll(1), 'alt'), btn('ล้างทั้งหมด', () => setAll(0), 'alt')), sum, el('div', { className: 'btns' }, btn('บันทึก PDF เพื่อพิมพ์', async () => { if (await save('ink-labels.pdf', await toPdf(pages()))) say('บันทึกแล้ว เปิดไฟล์ ink-labels.pdf แล้วกด Ctrl+P เพื่อพิมพ์'); }), btn('บันทึกแผ่นแรกเป็นรูป', async () => save('ink-labels.png', await new Promise(r => pages()[0].toBlob(r))), 'alt')), el('p', { className: 'sub' }, 'มือถือที่สแกนต้องต่อ Wi-Fi วงเดียวกับคอม QR เปิดที่ ' + Local.info.base + ' ถ้าที่อยู่นี้เปลี่ยน ต้องพิมพ์ป้ายใหม่ จึงควรให้ฝ่าย IT ตั้ง IP ของคอมให้คงที่ก่อนพิมพ์')), el('section', {}, el('h2', {}, 'ตัวอย่างก่อนพิมพ์'), prev)));
    paint();
  };
  view.replaceChildren(); draw(); document.fonts.load('600 44px Kanit', 'หมึก').then(() => rows.isConnected && paint(), () => { }); return draw;
};
V.items = () => {
  const L = el('div'), F = el('div');
  const form = i => {
    const inp = (id, t, o) => { const e = el('input', { id, value: draft[id] ?? (i ? i[id.slice(2)] ?? '' : ''), ...o }); if (draft[id] != null) e.value = draft[id]; return [el('label', { htmlFor: id }, t), e]; };
    const [cl, c] = inp('e-code', 'รหัสสั้น ใช้ใน QR', { required: true, maxLength: 20, pattern: '[A-Za-z0-9\\-]+', placeholder: 'เช่น TN-2480', readOnly: !!i }), [nl, n] = inp('e-name', 'ชื่อรุ่น', { required: true, maxLength: 60 }), [ml, m] = inp('e-min', 'เตือนให้สั่งซื้อเมื่อเหลือกี่กล่อง', { type: 'number', min: 0, max: 999, value: i ? i.min : 1, required: true }), [kl, k] = inp('e-cap', 'วางเรียงซ้ายไปขวาได้กี่ชิ้น (ใส่คร่าว ๆ ได้)', { type: 'number', min: 1, max: 30, value: i ? i.cap : 3, required: true }), [wl, w] = inp('e-look', 'หนึ่งชิ้นหน้าตาอย่างไร (ไม่บังคับ ช่วยให้ Claude นับถูก)', { maxLength: 200, placeholder: 'เช่น ถุงใสสองปลาย ตรงกลางถุงดำ รวมเป็น 1 ชิ้น' }), [pl, pr] = inp('e-price', 'ราคาต่อกล่อง บาท (ไม่บังคับ ใช้คิดค่าใช้จ่ายรายแผนก)', { type: 'number', min: 0, max: 1e7, step: .01, inputMode: 'decimal' }), [ol, o] = inp('e-color', 'สีประจำรุ่น', { type: 'color', value: i ? i.color : '#0089bd' });
    draft = {}; const ok = el('button', { textContent: 'บันทึก' }), f = el('form', { className: 'form' }, el('h2', {}, i ? 'แก้ไข ' + i.name : 'เพิ่มรุ่นหมึก'), cl, c, nl, n, ml, m, pl, pr, kl, k, wl, w, ol, o, el('div', { className: 'btns' }, ok, i ? btn('ยกเลิก', () => form(), 'alt') : null));
    f.onsubmit = guard(ok, async () => { const code = c.value.trim(), v = { name: n.value.trim(), min: +m.value, cap: +k.value, look: w.value.trim(), color: o.value, price: pr.value === '' ? null : +pr.value }; if (!v.name) throw E('กรุณาใส่ชื่อรุ่น'); if (i) await db.doc('items/' + code).update(v); else { const r = db.doc('items/' + code), s = await r.get(); if (s.exists || list().some(x => x.code.toLowerCase() === code.toLowerCase())) throw E('มีรหัสนี้แล้ว ใช้รหัสอื่น'); await r.set({ code, qty: 0, log: [], ...v }); } say(`บันทึก ${v.name} แล้ว` + (i ? '' : ' ต่อไปกดชื่อรุ่นในหน้าคงเหลือเพื่อรับเข้า')); form(); });
    F.replaceChildren(f); if (i) c.scrollIntoView({ block: 'center' });
  };
  const draw = () => L.replaceChildren(...list().map(i => el('div', { className: 'it' }, chip(i), el('span', {}, i.name, el('small', {}, `รหัส ${i.code} ขั้นต่ำ ${i.min} เรียงได้ ${i.cap}` + (i.price > 0 ? ` ราคา ${baht(i.price)} บาท` : ' ยังไม่ได้ใส่ราคา'))), btn('แก้ไข', () => form(i), 'alt'), !admin() ? '' : sure('ลบ', 'ยืนยันลบพร้อมประวัติ', async () => { await db.doc('items/' + i.code).delete(); await db.doc('examples/' + i.code).delete(); say('ลบแล้ว'); }))));
  L.className = 'card'; view.replaceChildren(el('h1', {}, 'รุ่นหมึก'), el('div', { className: 'two pair' }, L, F), ...(!admin() ? [] : [el('details', {}, el('summary', {}, 'ลบข้อมูลทั้งหมด'), el('p', {}, 'ลบรุ่นหมึก ประวัติ ภาพคน และการตั้งค่ากล้องทั้งหมด รวมข้อมูลตัวอย่าง'), sure('ลบข้อมูลทั้งหมด', 'ยืนยันลบทั้งหมด', async () => { for (const c of ['items', 'archive', 'examples', 'events', 'visits', 'shelf']) for (const d of (await db.collection(c).get()).docs) { await db.doc(c + '/' + d.id).delete(); if (c === 'events') await db.doc('eventpics/' + d.id).delete(); } await Local.call('/api/checks-clear', {}); say('ลบข้อมูลทั้งหมดแล้ว'); }))])); draw(); form(); return draw;
};
async function sample() {
  if (list().length) throw E('มีข้อมูลอยู่แล้ว');
  for (const [code, name, color, qty] of SAMPLE) await db.doc('items/' + code).set({ code, name, color, qty, min: 1, cap: 3, log: [], rect: SR[code] });
  await db.doc('shelf/config').set({ sim: true, h: 360, quad: [[0, 0], [1, 0], [1, 1], [0, 1]], ref: sim({}).toDataURL('image/jpeg', .85) }); say('ใส่ข้อมูลตัวอย่างแล้ว ลองเบิก หรือไปหน้ากล้องเพื่อลองตรวจภาพ');
}
function sim(n) {
  const c = Vision.mk(960, 720), x = c.getContext('2d'); x.fillStyle = '#76421f'; x.fillRect(0, 0, 960, 720); x.fillStyle = '#84502b'; for (let y = 5; y < 720; y += 12) x.fillRect(0, y, 960, 4);
  for (const [k, , col] of SAMPLE) { const [a, b, w, h] = SR[k], X = a * 960, Y = b * 720, W = w * 960, H = h * 720; x.fillStyle = '#dcccba'; x.fillRect(X, Y, W, H); x.fillStyle = '#fff'; x.fillRect(X, Y + H + 8, 80, 34); x.fillStyle = '#17181c'; x.font = '700 28px sans-serif'; x.fillText(k, X + 30, Y + H + 35); for (let i = 0; i < Math.min(3, n[k] || 0); i++) { const bx = X + 4 + i * W / 3, bw = W / 3 - 8; x.fillStyle = '#f7f3ea'; x.fillRect(bx, Y + 55, bw, H - 55); x.fillStyle = col; x.fillRect(bx, Y + 120, bw, H - 120); x.fillStyle = k === 'C' ? '#17181c' : '#fff'; x.font = '700 60px sans-serif'; x.fillText(k, bx + bw / 2 - 20, Y + H - 28); } }
  return c;
}

/* ---------- กล้อง ---------- */
const cam = { bases: {}, get base() { return this.bases[vw] || null; }, set base(v) { this.bases[vw] = v; }, stream: null, video: null, src: null, live: false, timer: 0, tick: 0, auto: false, quad: null, counts: null };
function stopCam() { clearTimeout(cam.timer); clearInterval(cam.tick); clearInterval(cam.look); if (cam.stream) cam.stream.getTracks().forEach(t => t.stop()); cam.gone = true; Object.assign(cam, { bases: {}, at: null, hold: false, stream: null, live: false, kind: '', auto: false, base: null, pend: null, best: null, still: null, prev: null, move: null, wake: false }); if (cam.lock) { cam.lock.release().catch(() => { }); cam.lock = null; } }
const loadImg = u => new Promise((r, j) => { const i = new Image; i.onload = () => r(i); i.onerror = () => j(E('เปิดรูปนี้ไม่ได้ ใช้ไฟล์ JPG หรือ PNG')); i.src = u; });
const copy = s => { const c = Vision.mk(s.width, s.height); c.getContext('2d').drawImage(s, 0, 0); return c; };
let checking = false;
async function check(manual, ai, strict) { // คืน true เมื่อควรตรวจซ้ำเร็ว
  if (checking) return; checking = true;
  try {
    const use = list().filter(here); if (!conf || !conf.ref) throw E('ยังไม่มีภาพชั้นเปล่า'); if (!use.length) throw E('ยังไม่ได้ตีกรอบช่อง');
    const quad = conf.sim ? conf.quad : cam.quad || conf.quad; let shot = conf.sim ? sim(cam.counts || {}) : cam.src && copy(cam.src); if (!shot) throw E('เปิดกล้องหรือเลือกรูปก่อน');
    let ok = true; if (cam.live) { if (cam.fresh) await cam.fresh(); cam.draw(); shot = copy(cam.src); await sleep(1200); if (cam.fresh) await cam.fresh(); cam.draw(); const b = copy(cam.src); ok = !Vision.moved(shot, b); shot = b; }
    const ri = await loadImg(conf.ref), ref = Vision.mk(Vision.VW, conf.h); ref.getContext('2d').drawImage(ri, 0, 0, Vision.VW, conf.h);
    if (manual) { say('กำลังหาตำแหน่งชั้น รอสักครู่'); await sleep(60); }
    const L = conf.sim ? { img: Vision.rectify(shot, quad, conf.h) } : ok && Vision.locate(shot, ref, quad), again = t => { if (manual || strict) throw E(t); if (cam.note) cam.note.textContent = t; return true; };
    if (!L) return again(ok ? 'หาชั้นในภาพไม่เจอ ถ่ายให้เห็นชั้นเต็มเหมือนรูปตั้งต้น ไม่มีคนบัง และแสงพอ ถ้าจัดชั้นใหม่ให้ถ่ายรูปตั้งต้นใหม่' : 'ภาพยังเคลื่อนไหวอยู่');
    const now = L.img, r = Vision.analyse(now, ref, use.map(i => i.rect)); if (!ai && !conf.full && !r.ok) return again('ภาพต่างจากรูปตั้งต้นมากเกินไป อาจมีคนบังหรือแสงไม่พอ');
    const seen = {}, miss = {}, vis = use.filter((_, k) => r.seen[k] >= .9), hid = use.filter(i => !vis.includes(i)).map(i => i.name); let bad = 0, wait = 0;
    if (!vis.length) return again('ช่องที่ตีกรอบไว้ไม่อยู่ในภาพครบ ถอยกล้องให้เห็นทั้งชั้น');
    if (cam.auto && !manual) return await watch(now, r, use, vis, hid, again);
    const C = ai ? await aiCount(shot, L, vis, conf.h / Vision.VW) : null;
    for (const [j, u] of vis.entries()) {
      const i = items[u.code]; if (!i) continue; const k = use.indexOf(u), f = +r.fill[k].toFixed(3), a = +r.area[k].toFixed(4); let o;
      if (C) { o = { ...C[j], f, a, by: 'ai' }; o.s = !o.n ? 'empty' : 'has'; if (!conf.full && r.ok && o.sure && o.n && a > .01) await db.doc('items/' + i.code).update({ area: +(a / o.n).toFixed(5) }); }
      else { // ช่องที่คนนับไว้แล้วและภาพยังเหมือนเดิม ให้ยึดตามที่คนนับ
        const p = last && last.v === 3 && last.seen[i.code], keep = p && p.by === 'user' && JSON.stringify(last.rects[i.code]) === JSON.stringify(i.rect) && Math.abs(a - p.a) < Math.max(.012, .35 * (p.n ? p.a / p.n : i.area || .03));
        const h = Rules.counted(i, last), same = p && JSON.stringify(last.rects[i.code]) === JSON.stringify(i.rect) && Math.abs(a - p.a) < Math.max(.012, .35 * (p.n ? p.a / p.n : i.area || .03));
        if (h != null && (!p || same)) o = { n: h, s: h ? 'has' : 'empty', f, a, by: 'user', pts: keep && p.n === h ? p.pts : Vision.spots(r.ch, Vision.VW, conf.h, i.rect, h) }; else if (keep) o = p; else { const [n, s] = Vision.estimate(f, i.cap, a, i.area, r.blob[k]); o = { n, s, f, a, by: i.area ? 'area' : 'rough', pts: Vision.spots(r.ch, Vision.VW, conf.h, i.rect, n) }; } }
      seen[i.code] = o; if (differs(o.n, i.qty, o.by)) { const p = last && last.miss && last.miss[i.code], streak = cam.auto ? (p && !(i.counted > last.at) ? p.streak : 0) + 1 : 2; miss[i.code] = { qty: i.qty, n: o.n, streak }; streak >= 2 ? bad++ : wait++; }
    }
    const msg = (bad ? `พบยอดไม่ตรง ${bad} รุ่น` : wait ? `สงสัยว่ายอดไม่ตรง ${wait} รุ่น กำลังตรวจซ้ำ` : 'ภาพตรงกับยอดในระบบ') + (hid.length ? ` (ไม่ได้ตรวจ ${hid.join(', ')} เพราะอยู่นอกภาพ)` : '');
    if (!C) cam.crops = null; const now_ = cam.shotAt = Date.now(); await db.doc(P('last')).set({ at: now_, ok: Rules.autoAt(last), msg, seen, miss, v: 3, m: 2, rects: Object.fromEntries(use.map(i => [i.code, i.rect])), img: now.toDataURL('image/jpeg', .8) }); if (manual) say(msg); return wait > 0;
  } finally { checking = false; }
}
const baseSig = () => conf.h + ':' + conf.ref.length + ':' + conf.ref.slice(-48), jpg = (c, q = .7) => c.toDataURL('image/jpeg', q);
/* เฝ้าดู: เทียบแต่ละช่องกับภาพนิ่งครั้งก่อน ต้องเห็นการเปลี่ยนแปลง 2 รอบติดกันจึงบันทึกเป็นเหตุการณ์ */
async function watch(now, r, use, vis, hid, again) {
  const t = Date.now(), sig = baseSig(); let B = cam.base;
  if (!B || B.sig !== sig) { B = null; if (base0 && base0.sig === sig) try { const i = await loadImg(base0.img), c = Vision.mk(now.width, now.height); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); B = { sig, at: base0.at, img: c }; } catch { } }
  const settle = async save => { cam.base = { sig, at: t, img: now }; cam.pend = null; if (save || !cam.best || t - cam.best.t > 12e4) cam.best = null; cam.still = null; if (save) await db.doc(P('base')).set({ sig, at: t, img: jpg(now, .85) }); };
  let ch = [];
  if (B) {
    const d = Vision.analyse(now, B.img, use.map(i => i.rect)); if (!d.ok) return again('ภาพเปลี่ยนไปทั้งชั้น อาจมีคนบังหรือแสงเปลี่ยน');
    const hit = vis.filter(i => d.area[use.indexOf(i)] > Math.max(.012, .4 * ((items[i.code] || i).area || .03))), p = cam.pend; if (hit.length && !p) { cam.pend = hit.map(i => i.code); if (cam.note) cam.note.textContent = `เห็นการเปลี่ยนแปลงที่ ${hit.map(i => i.name).join(', ')} กำลังตรวจซ้ำ`; return true; }
    ch = hit.filter(i => p.includes(i.code)); if (hit.length && !ch.length) { cam.pend = hit.map(i => i.code); return true; }
    if (ch.length) {
      let was = null; if (!conf.full) { const ri = await loadImg(conf.ref), ref = Vision.mk(now.width, now.height); ref.getContext('2d').drawImage(ri, 0, 0, ref.width, ref.height); was = Vision.analyse(B.img, ref, use.map(i => i.rect)); }
      const id = t.toString(36) + uid().slice(-4), list_ = ch.map(i => { const k = use.indexOf(i), x = was ? r.area[k] - was.area[k] : 0, m = d.area[k] * .3; return { code: i.code, dir: x < -m ? -1 : x > m ? 1 : 0 }; });
      await visit(list_); await db.doc('eventpics/' + id).set({ before: jpg(B.img), after: jpg(now), ...(cam.who && cam.best ? { who: cam.best.img } : {}) }); await db.doc('events/' + id).set({ at: t, from: B.at, ch: list_ });
      for (const e of [...events].sort((a, b) => b.at - a.at).slice(59)) { await db.doc('eventpics/' + e.id).delete(); await db.doc('events/' + e.id).delete(); }
    }
  }
  if (!ch.length) await visit([]); await settle(!B || ch.length > 0);
  const old = last && last.v === 3 ? Object.fromEntries(Object.entries(last.seen).filter(([c, o]) => (last.m === 2 || o.by === 'user' || o.by === 'ai') && items[c] && JSON.stringify((last.rects || {})[c]) === JSON.stringify(items[c].rect))) : {}, /* เลขจากวิธีนับแบบเก่าไม่ใช้ต่อ */ seen = {}, miss = {};
  for (const u of use) { const i = items[u.code], k = use.indexOf(u); if (!i) continue; const h = vis.includes(u) ? Rules.counted(i, last, ch.includes(u)) : null; let o = h != null ? { n: h, s: h ? 'has' : 'empty', f: +r.fill[k].toFixed(3), a: +r.area[k].toFixed(4), by: 'user' } : (B || last && t - last.at < 6e5) && !ch.includes(u) ? old[i.code] : null; if (o && o.by === 'rough' && i.area) o = null; /* สอนขนาดแล้ว วัดใหม่ */ if (!o && vis.includes(u) && !conf.full && (i.area || r.ok)) { const f = +r.fill[k].toFixed(3), a = +r.area[k].toFixed(4), [n, s] = Vision.estimate(f, i.cap, a, i.area, r.blob[k]); o = { n, s, f, a, by: i.area ? 'area' : 'rough' }; } if (!o) continue; if (!o.pts && !conf.full) o = { ...o, pts: Vision.spots(r.ch, Vision.VW, conf.h, u.rect, o.n) }; seen[i.code] = o; if (o.by !== 'rough' && differs(o.n, i.qty, o.by)) miss[i.code] = { qty: i.qty, n: o.n, streak: 2 }; }
  const bad = Object.keys(miss).length, msg = (ch.length ? `ของเปลี่ยนที่ ${ch.map(i => i.name).join(', ')}` : bad ? `พบยอดไม่ตรง ${bad} รุ่น` : 'กล้องเฝ้าอยู่ ไม่มีการเปลี่ยนแปลง') + (hid.length ? ` (ไม่เห็นช่อง ${hid.join(', ')})` : '');
  cam.crops = null; await db.doc(P('last')).set({ at: t, ok: t, msg, seen, miss, v: 3, m: 2, auto: cam.every, rects: Object.fromEntries(use.map(i => [i.code, i.rect])), img: jpg(now, .8) }); if (cam.note) cam.note.textContent = `กล้องเฝ้าอยู่ ตรวจล่าสุด ${when(t)} `; return false;
}
const full = t => new Date(t).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
// พิมพ์วันเวลาลงบนภาพ
function stamp(g, o, t) { const f = Math.round(o.width / 34), s = full(t); g.font = `600 ${f}px "IBM Plex Sans Thai","Leelawadee UI",sans-serif`; const w = g.measureText(s).width; g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, o.height - f * 1.9, w + f * 1.2, f * 1.9); g.fillStyle = '#fff'; g.fillText(s, f * .6, o.height - f * .6); }
// ส่งภาพคนไปเก็บในประวัติ ถ้าเก็บไม่ได้ต้องไม่กระทบการเฝ้าชั้น
async function visit(ch) { const v = cam.best; if (!cam.who || !v || (v.sent && !ch.length)) return; try { v.id = (await Local.call('/api/visit', { id: v.id, at: v.t, ch, img: v.img })).id; v.sent = true; } catch (e) { console.warn('visit', e && e.code); } }
// เก็บภาพช่วงที่มีคนอยู่หน้าชั้น เฉพาะเมื่อเปิดตัวเลือกไว้
function peek() {
  if (!cam.auto || !cam.who || !cam.src || cam.hold) return; const c = Vision.mk(80, 60), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cam.src, 0, 0, 80, 60); const d = x.getImageData(0, 0, 80, 60).data; if (!cam.still) { cam.still = d; return; }
  let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - cam.still[i]) + Math.abs(d[i + 1] - cam.still[i + 1]) + Math.abs(d[i + 2] - cam.still[i + 2]) > 75) n++; n /= 4800;
  if (n > .05 && (!cam.best || n > cam.best.n)) { const w = Math.min(960, cam.src.width), t = Date.now(), o = Vision.mk(w, Math.round(w * cam.src.height / cam.src.width)); const g = o.getContext('2d'); g.drawImage(cam.src, 0, 0, o.width, o.height); stamp(g, o, t); cam.best = { n, t, img: jpg(o), id: cam.best ? cam.best.id : undefined }; }
}
// ดูความเคลื่อนไหวเฉพาะบริเวณชั้นทุกวินาที พอมีคนมาแล้วภาพนิ่ง ให้ปลุกการตรวจทันที
function motion() {
  if (!cam.auto || !cam.src || cam.hold || !conf || !conf.quad) return; const w = cam.src.width, h = cam.src.height, [X, Y] = [0, 1].map(k => conf.quad.map(p => p[k])), x0 = Math.max(0, Math.min(...X) - .04), y0 = Math.max(0, Math.min(...Y) - .04), x1 = Math.min(1, Math.max(...X) + .04), y1 = Math.min(1, Math.max(...Y) + .04);
  const c = cam.eye = cam.eye || Vision.mk(80, 60), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cam.src, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, 0, 0, 80, 60); const d = x.getImageData(0, 0, 80, 60).data, o = cam.prev; cam.prev = d; if (!o) return;
  let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - o[i]) + Math.abs(d[i + 1] - o[i + 1]) + Math.abs(d[i + 2] - o[i + 2]) > 60) n++; if (Rules.motion(cam.move = cam.move || {}, n / 4800, Date.now())) cam.wake = true;
}
/* ภาพทั้งเฟรมขนาดเล็กที่จำไว้คู่กับตำแหน่ง ใช้หันกล้องกลับมาให้ตรงแม้กล้องไม่บอกพิกัด */
const lookOf = c => { const o = Vision.mk(320, Math.round(320 * c.height / c.width)), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return jpg(o, .8); };
/* หันกล้องโดยดูจากภาพ: ขยับทีละช่วง วัดว่าภาพเลื่อนไปเท่าไร แล้วขยับต่อจนตรงกับภาพที่จำไว้
   ใช้รูปของทุกชั้นเป็นจุดสังเกต รูปของชั้นข้างกันมักซ้อนกัน จึงรู้ว่าแต่ละชั้นอยู่ทางไหนโดยไม่ต้องหมุนหา
   shelf/turn = { at ตำแหน่งกล้อง, map ตำแหน่งของแต่ละชั้น, rate ความเร็ว } หน่วยเป็นจำนวนภาพ ใช้ร่วมกันทุกหน้าจอ */
const sigOf = s => s.length + s.slice(-32), turnSave = async t => { cam.turnN = uid(); await db.doc('shelf/turn').set({ ...t, n: cam.turnN }).catch(() => { }); };
async function home(look, to, grab, nudge) {
  const T = shelf.turn || {}, R = { x: 0, y: 0, ...T.rate }, L = {}, map = {}; for (const v of views()) { const s = v.id === to ? look : v.conf && v.conf.pos && v.conf.pos.look; if (!s) continue; const i = await loadImg(s).catch(() => null); if (!i) continue; const c = L[v.id] = Vision.mk(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); c.sig = sigOf(s); const m = (T.map || {})[v.id]; if (T.at && m && m.s === c.sig) map[v.id] = { x: m.x, y: m.y }; }
  // ระยะระหว่างชั้น: ภาพที่ซ้อนกันชัดเจนเชื่อถือได้กว่าตำแหน่งที่จำไว้เดิม
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), pair = {}; for (const a in L) for (const b in L) if (a !== b) { const o = Vision.offset(L[a], L[b]); if (o.s > .42) (pair[b] = pair[b] || {})[a] = { x: o.x, y: o.y, sure: o.s > .55 }; } // pair[b][a] = ตำแหน่ง a เทียบกับ b
  const link = root => { const Q = [root], seen = new Set(Q); while (Q.length) { const b = Q.shift(); for (const a in pair[b] || {}) if (pair[b][a].sure && !seen.has(a)) { seen.add(a); map[a] = add(map[b], pair[b][a]); Q.push(a); } } };
  let D = map[to] && T.at ? { ...T.at } : { x: 0, y: 0 }, f = await grab(), near = 0, found = false, W = null, goal = null, dud = 0; const known = !!T.at, ban = [], seen = [], t0 = Date.now(), bad = g => ban.some(b => dist(b, g) < .18);
  if (!known || !map[to]) { const any = Object.keys(map)[0]; if (known && any != null) { D = { ...T.at }; link(any); } } else link(to); if (known && map[to]) goal = { ...map[to], rank: 2, s: 0 };
  const push = async (k, d) => { // d = ระยะเป็นสัดส่วนของภาพ คืนระยะที่ภาพเลื่อนจริง หรือ null ถ้ากล้องไม่ขยับ
    const raw = !R[k], ms = raw ? 250 : Math.max(60, Math.min(1500, Math.abs(d) / Math.abs(R[k]) * 1000)), sg = R[k] < 0 ? -1 : 1, fw = d * sg > 0, plan = Math.sign(d) * Math.min(Math.abs(d), (Math.abs(R[k]) || .4) * ms / 1000); // ครั้งแรกขยับสั้น ๆ เพื่อวัดความเร็วและทิศของกล้อง
    await nudge(k === 'x' ? fw ? 'right' : 'left' : fw ? 'down' : 'up', ms);
    let p = f, hit = false; for (let n = 0, ok = 0; n < 24 && ok < (hit ? 2 : 9); n++) { await sleep(450); const q = await grab(); if (!hit && Vision.moved(f, q)) hit = true; ok = Vision.moved(p, q) ? 0 : ok + 1; p = q; } const o = Vision.offset(f, p), went = -o[k]; f = p;
    if (o.s < .5) { if (hit) D[k] += plan; return hit ? plan : null; } if (Math.abs(went) < .015) { if (raw && !hit) R[k] = .42; return hit || ms < 300 ? 0 : null; } /* หันเข้าผนังโล่ง วัดความเร็วไม่ได้ ใช้ค่ากลางไปก่อน */ // เทียบสองภาพไม่ได้ ใช้ระยะที่สั่งไปแทน
    D[k] += went; if (ms > 150 && Math.abs(went) < .65 && (went * d > 0 || o.s > .6)) { const v = Math.abs(went) / ms * 1000, o_ = Math.abs(R[k]); R[k] = Math.sign(went * d) * sg * Math.max(.05, Math.min(2.5, raw ? v : Math.max(o_ * .7, Math.min(o_ * 1.5, v)))); } /* ชนสุดทางแล้วขยับได้น้อย ไม่ใช่กล้องช้าลง */ return went;
  };
  try {
    for (let n = 0; n < 60 && Date.now() - t0 < 180000; n++) {
      /* แต่ละจุดสังเกตบอกว่าชั้นที่หาอยู่ตรงไหน ภาพที่คล้ายกันโดยบังเอิญมีมาก จึงเชื่อเมื่อชัดมาก หรือดูจากสองมุมแล้วได้ที่เดียวกัน */
      let m = null, top = null; for (const id in L) {
        const o = Vision.offset(L[id], f); if (id === to) m = o; const p = pair[id] && pair[id][to], old = id !== to && !(p && p.sure) && map[id] && map[to], rel = id === to ? { x: 0, y: 0 } : old ? sub(map[to], map[id]) : p; if (o.s < (old ? .5 : .36) || !rel) continue;
        const g = { ...add(add(D, rel), o), s: o.s, id, D: { ...D } }; if (bad(g)) continue; const weak = p && id !== to && !p.sure; // rank 3 เห็นชัด 2 มาจากที่จำไว้ 1 ยังไม่แน่ใจ
        g.rank = old ? 2 : o.s > .6 && !weak || seen.some(q => dist(q, g) < .15 && dist(q.D, D) > .08) || goal && goal.rank === 2 && dist(goal, g) < .3 ? 3 : 1; if (!old) seen.push(g); if (!top || g.rank > top.rank || g.rank === top.rank && g.s > top.s) top = g;
      }
      const far = Math.max(Math.abs(m.x), Math.abs(m.y)); if (m.s > .42 && !bad(add(D, m)) && (far <= .02 || (near += far <= .06) > 2)) { found = true; break; }
      if (top && (!goal || top.rank > goal.rank || top.rank === goal.rank && (top.s > goal.s || dist(goal, top) < .3))) goal = { ...top, n: goal && dist(goal, top) < .3 ? goal.n : 0 };
      if (!goal) goal = seen.filter(g => g.s > .45 && !bad(g) && dist(g, D) > .12).sort((a, b) => b.s - a.s).map(g => ({ ...g, n: 0 }))[0] || null; // กลับไปดูที่ที่เคยเห็นคล้ายก่อนกวาดหา
      if (goal) {
        const d = sub(goal, D), k = Math.abs(d.x) >= Math.abs(d.y) ? 'x' : 'y'; goal.n = (goal.n || 0) + 1; if (Math.abs(d[k]) < (m.s > .36 ? .015 : .12) || goal.rank < 2 && goal.n > 4 || goal.n > 10) { ban.push(goal); goal = null; dud = 0; continue; } // ไปถึงแล้วไม่ใช่
        const c = m.s > .6 ? .5 : goal.rank > 1 ? .7 : .35, w = await push(k, Math.max(-c, Math.min(c, d[k]))); if (w !== null) dud = 0; else if (++dud > 1) { ban.push(goal); goal = null; dud = 0; } continue;
      }
      if (!W) W = { o: D.x, lo: D.x, hi: D.x, dir: 1, leg: 0, shut: {}, dud: 0 }; /* ไม่มีจุดสังเกต กวาดหาจากใกล้ไปไกล สลับสองข้าง */ W.lo = Math.min(W.lo, D.x); W.hi = Math.max(W.hi, D.x);
      if (W.shut[W.dir] || (D.x - W.o) * W.dir >= [1.3, 3, 99, 99][W.leg]) { if (W.shut[-W.dir] || ++W.leg > 3) break; W.dir = -W.dir; }
      const old = W.dir > 0 ? D.x < W.hi - .5 : D.x > W.lo + .5, w = await push('x', W.dir * (old ? .8 : .42)); if (w) W.dud = 0; else if (++W.dud > 1) { W.shut[W.dir] = true; W.dud = 0; } // ผนังโล่งดูเหมือนกล้องไม่ขยับ ต้องนิ่งสองครั้งติดกันจึงถือว่าสุดทาง
    }
    return found;
  } finally {
    let at = known ? D : null; if (found) { if (!known || map[to] && dist(map[to], D) > .4) { for (const k in map) delete map[k]; map[to] = { x: 0, y: 0 }; } /* ที่จำไว้ไม่ตรงกับของจริง เริ่มจำใหม่ */ else if (!map[to]) map[to] = { ...D }; at = map[to]; link(to); }
    const M = {}, r3 = p => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3) }); for (const k in map) if (L[k]) M[k] = { ...r3(map[k]), s: L[k].sig }; await turnSave({ at: at && r3(at), rate: R, map: M });
  }
}
/* หันกล้องไปตำแหน่งที่จำไว้ของชั้นปัจจุบัน แล้วรอจนภาพนิ่ง ภาพจากกล้องมาช้ากว่าตัวกล้องหลายวินาที */
async function face(force) {
  const pos = conf && conf.pos; if (!pos || !cam.live || cam.kind !== 'rtsp' || (cam.at === vw && !force && !(shelf.turn && shelf.turn.n !== cam.turnN))) return; if (cam.hold) throw E('กล้องกำลังหมุนอยู่ รอสักครู่');
  const twin = !pos.p && views().some(v => v.id !== vw && v.conf && v.conf.pos && v.conf.pos.x != null && Math.hypot(v.conf.pos.x - pos.x, v.conf.pos.y - pos.y) < .002), xy = !twin && pos.x != null;
  if (!pos.look && !pos.p && !xy) throw E(`กล้องนี้ไม่บอกว่าหันไปทางไหน หันกล้องไปที่ ${vname()} แล้วกดจำตำแหน่งนี้อีกครั้ง โปรแกรมจะจำจากภาพแทน`);
  const was = cam.at, to = vw, tour = !!Local.watch, by = uid(), grab = async () => { if (cam.halt) throw E('หยุดหมุนแล้ว'); if (!cam.live || !cam.src) throw E('กล้องปิดไปก่อน ลองใหม่อีกครั้ง'); if (cam.fresh) await cam.fresh(); cam.draw(); return copy(cam.src); }, send = async b => { for (let k = 0; ; k++) try { return await Local.call('/api/ptz', { ...b, tour, by }); } catch (e) { if (e.code !== 'busy' || !tour || k > 5) throw e; await sleep(5000); } }; cam.hold = true; cam.halt = false; cam.at = null;
  try {
    const a = await grab(); let went = false; if (pos.p || xy && !cam.noXY) try { await send({ go: { p: pos.p, x: pos.x, y: pos.y } }); went = true; } catch (e) { if (!pos.look || e.code !== 'ptz') throw e; if (!pos.p) cam.noXY = true; }
    if (went) { await sleep(2000); let p = await grab(); for (let k = 0, ok = 0; k < 12 && ok < 2; k++) { await sleep(1200); const q = await grab(); ok = Vision.moved(p, q) ? 0 : ok + 1; p = q; } if (!pos.look && was != null && was !== to && !Vision.moved(a, p)) throw E('สั่งกล้องหมุนแล้วแต่ภาพไม่เปลี่ยน ดูว่ากล้องหมุนได้ และแต่ละชั้นจำตำแหน่งไว้คนละที่'); }
    if (pos.look && !await home(pos.look, to, grab, (nudge, ms) => send({ nudge, ms }))) throw E(`หมุนหา ${vname()} แล้วไม่เจอ ดูว่าแสงพอและไม่มีอะไรบัง หรือหันกล้องไปที่ชั้นนี้แล้วกดจำตำแหน่งนี้ใหม่`); cam.at = to;
  } finally { await Local.call('/api/ptz', { stop: true, by }).catch(() => { }); Object.assign(cam, { hold: false, pend: null, best: null, still: null, prev: null, move: null, wake: false }); }
}
/* ตรวจทุกชั้นหนึ่งรอบ เริ่มจากชั้นแรกแล้วกลับมารอที่ชั้นแรก ชั้นที่มีปัญหาไม่ทำให้ชั้นอื่นหยุด */
async function tour(V, home = V[0]) {
  const bad = []; for (const v of V) {
    try { toView(v.id); await face(true); let soon = true; for (let k = 0; k < 4 && soon; k++) { if (k) await sleep(8000); cam.note.textContent = ''; soon = await check(false); } if (soon && !cam.pend) bad.push(`${v.name}: ${cam.note.textContent}`); }
    catch (e) { if (!cam.live) throw e; bad.push(`${v.name}: ${why(e)}`); }
  }
  if (bad.length < V.length || home !== V[0]) { toView(home.id); await face(true).catch(e => { if (!bad.length) bad.push(why(e)); }); } return bad.join(' ');
}
/* หน้าต่างซ่อนของโปรแกรม: เปิดกล้องและตรวจตามรอบเอง ต่อใหม่เองเมื่อกล้องหลุด */
async function watcher() {
  const tell = async note => { if (wat && wat.note !== note) await db.doc('shelf/watch').update({ note }).catch(() => { }); };
  let due = 0, left = ''; for (; ;) {
    let ms = 60000; try {
      const V = views().filter(v => Rules.ready(v, items)), rest = Rules.rest(shelf, items), many = (V.length > 1 || rest) && wat.src === 'rtsp'; if (!V.length) throw E('ยังไม่ได้ตั้งรูปตั้งต้นหรือตีกรอบช่อง'); for (let k = 0; k < 3 && !cam.live; k++) { if (k) await sleep(1500); await cam.open(wat.src); } if (!cam.live) throw E('เปิดกล้องไม่ได้');
      cam.auto = true; cam.every = wat.every; cam.who = !!wat.who;
      if (many && Date.now() >= due) { // มีคนอยู่หน้าชั้นแรก รอให้เสร็จก่อนค่อยหันไปชั้นอื่น
        for (let k = 0; k < 120 && cam.move && cam.move.hot; k++) await sleep(1000); const lost = V.find(v => !v.conf.pos); if (lost) throw E(`${lost.name} ยังไม่ได้จำตำแหน่งกล้อง`);
        const t = Date.now(), n = left = await tour(V, rest || V[0]); due = t + Math.max(/แล้วไม่เจอ/.test(n) ? 30 : 5, wat.every) * 60000; /* หาไม่เจอให้เว้นนานขึ้น กล้องจะได้ไม่หมุนหาทั้งวัน */ await tell(n); ms = Math.max(5000, due - Date.now()); for (const live = cam.live; Date.now() < due && !cam.wake && cam.live === live;) await sleep(500); if (Date.now() >= due || !cam.wake) continue;
        if (rest) { cam.wake = false; await visit([]); if (!/แล้วไม่เจอ/.test(n)) due = Math.min(due, Math.max(t + 180000, Date.now() + 1000)); while (Date.now() < due && cam.live) await sleep(500); continue; } // จุดพักเห็นคนมาแล้วเดินออก ไปตรวจทุกชั้น ห่างกันอย่างน้อย 3 นาที กล้องจะได้ไม่หมุนตลอดเวลา
      }
      if (vw !== V[0].id) toView(V[0].id); else pull(); if (!many) await face().catch(() => { }); cam.note.textContent = ''; cam.wake = false; const soon = await check(false); await tell(soon ? cam.note.textContent : many ? left : ''); ms = !soon ? wat.every * 60000 : cam.pend ? 10000 : 60000; if (many) ms = Math.max(1000, Math.min(ms, due - Date.now())); else if (soon && !cam.pend) cam.at = null;
    } catch (e) { stopCam(); await tell(why(e)); }
    for (const t = Date.now(), live = cam.live; Date.now() - t < ms && !((cam.wake || live && !cam.live) && Date.now() - t > 5000);) await sleep(500);
  }
}

V.shelf = () => {
  const res = el('section'), src = el('section'), slots = el('section'); let sig;
  const teach = async (i, pts) => { // ผู้ใช้นับเอง: ใช้เลขนั้นเป็นผลตรวจ และจำพื้นที่ต่อชิ้นไว้ตรวจแบบเร็ว
    const n = pts.length / 2, o = last.seen[i.code]; if (n && o.a > .01 && !conf.full) await db.doc('items/' + i.code).update({ area: +(o.a / n).toFixed(5) });
    const miss = { ...last.miss }; delete miss[i.code]; if (n !== i.qty) miss[i.code] = { qty: i.qty, n, streak: 2 }; const bad = Object.keys(miss).length;
    await db.doc(P('last')).update({ miss, seen: { ...last.seen, [i.code]: { n, s: n ? 'has' : 'empty', f: o.f, a: o.a, by: 'user', pts } }, msg: bad ? `พบยอดไม่ตรง ${bad} รุ่น` : 'ภาพตรงกับยอดในระบบ' }); const ok = await learn(i.code, n); say(`บันทึกแล้วว่ากล้องเห็น ${i.name} ${n} ชิ้น` + (ok && Local.info.claude ? ' ครั้งต่อไป Claude จะนับตามนี้' : ''));
  };
  // แก้จุดนับ: แตะที่ว่างเพื่อเพิ่ม แตะจุดเพื่อลบ
  let ed = null; const canEdit = () => admin() && !(conf && conf.sim);
  const openEd = i => { const o = last.seen[i.code]; ed = { code: i.code, at: last.at, pts: o.pts && o.pts.length === o.n * 2 ? [...o.pts] : Vision.spots(null, Vision.VW, conf.h, last.rects[i.code], o.n) }; drawRes(); const b = $('ed'); if (b) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const editor = i => {
    const fresh = ed.at !== last.at; ed.at = last.at; const r = last.rects[i.code], px = r[2] * .03, py = r[3] * .05, X = Math.max(0, r[0] - px), Y = Math.max(0, r[1] - py), W = Math.min(1, r[0] + r[2] + px) - X, H = Math.min(1, r[1] + r[3] + py) - Y;
    const cv = el('canvas'), pad = el('div', { className: 'tap' }, cv), cnt = el('strong', { ariaLive: 'polite' }), my = ed; loadImg(last.img).then(m => { const w = m.naturalWidth, h = m.naturalHeight; cv.width = 900; cv.height = Math.round(900 * H * h / (W * w)); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(m, X * w, Y * h, W * w, H * h, 0, 0, cv.width, cv.height); }).catch(() => { });
    const paint = () => { pad.querySelectorAll('.dot').forEach(d => d.remove()); for (let k = 0; k < my.pts.length; k += 2) { const b = dot((my.pts[k] - X) / W, (my.pts[k + 1] - Y) / H, k / 2 + 1, true, 'button'); b.type = 'button'; b.ariaLabel = `ลบจุดที่ ${k / 2 + 1}`; b.onclick = e => { e.stopPropagation(); my.pts.splice(k, 2); paint(); }; pad.append(b); } cnt.textContent = `นับได้ ${my.pts.length / 2} ชิ้น`; less.disabled = !my.pts.length; };
    const add = (x, y) => { if (my.pts.length >= 400) throw E('ใส่ได้ไม่เกิน 200 ชิ้น'); my.pts.push(+x.toFixed(3), +y.toFixed(3)); paint(); };
    const more_ = btn('เพิ่ม 1 จุด', () => { const f = Vision.into(r); let best = f(.5, .5), far = -1; for (let a = 1; a < 12; a++) for (const b of [.35, .55, .75]) { const p = f(a / 12, b); let m = 9; for (let k = 0; k < my.pts.length; k += 2) m = Math.min(m, Math.hypot(p[0] - my.pts[k], p[1] - my.pts[k + 1])); if (m > far + 1e-9) { far = m; best = p; } } add(...best); }, 'alt'), less = btn('ลบ 1 จุด', () => { my.pts.splice(-2); paint(); }, 'alt');
    pad.onclick = e => { const q = pad.getBoundingClientRect(); add(X + W * (e.clientX - q.left) / q.width, Y + H * (e.clientY - q.top) / q.height); }; paint();
    return el('div', { className: 'edbox', id: 'ed' }, el('p', {}, 'แตะที่หมึกเพื่อเพิ่มจุด แตะที่จุดเพื่อลบ ให้หมึกหนึ่งชิ้นมีหนึ่งจุด'), fresh ? el('p', { className: 'bad' }, 'กล้องเพิ่งตรวจใหม่ ดูจุดอีกครั้งก่อนบันทึก') : '', pad, el('div', { className: 'btns' }, less, more_, cnt), el('div', { className: 'btns' }, btn('บันทึกจำนวน', async () => { await teach(i, my.pts); ed = null; drawRes(); }), btn('ยกเลิก', () => { ed = null; drawRes(); }, 'alt')));
  };
  const BY = { ai: 'Claude นับ', user: 'คุณนับเอง', area: 'วัดจากพื้นที่', rough: 'ประมาณคร่าว ๆ' };
  const drawRes = () => {
    if (!last) return res.replaceChildren(el('h2', {}, 'ผลตรวจล่าสุด'), el('p', {}, 'ยังไม่เคยตรวจ'));
    const img = el('img', { src: /^data:image\/jpeg;base64,/.test(last.img) ? last.img : '', alt: 'ภาพชั้นพร้อมจำนวนที่กล้องเห็นแต่ละช่อง' }), box = el('div', { className: 'shot' }, img), v3 = last.v === 3, L = v3 ? list().filter(i => here(i) && last.seen[i.code]) : [];
    for (const i of L) { const r = last.rects[i.code], o = last.seen[i.code], m = last.miss[i.code] && !(i.counted > last.at); if (!r) continue; mark(box, r, `${i.name}: ${o.n}`, o.pts, o.n, m); }
    if (ed && !L.some(i => i.code === ed.code)) ed = null; const can = canEdit(); if (can) { box.classList.add('can'); box.onclick = e => { const q = box.getBoundingClientRect(), x = (e.clientX - q.left) / q.width, y = (e.clientY - q.top) / q.height, i = L.find(i => { const r = last.rects[i.code]; return r && Vision.within(r, x, y); }); if (i) openEd(i); }; }
    res.replaceChildren(el('h2', {}, 'ผลตรวจล่าสุด'), el('p', { className: 'sub' }, `${when(last.at)}: ${last.msg} `, el('a', { href: '#history' }, 'ดูประวัติการตรวจ')), box, ...(v3 && !L.length ? [el('p', {}, 'ยังไม่มีจำนวน เปิดกล้องแล้วกดตรวจหนึ่งครั้งเพื่อเริ่ม')] : v3 ? [el('p', { className: 'sub' }, 'จุดเหลืองหนึ่งจุดคือหมึกหนึ่งชิ้นที่ระบบนับ ตำแหน่งจุดเป็นค่าประมาณ' + (can ? ' ถ้าจุดขาดหรือเกิน แตะช่องนั้นในรูปเพื่อแก้' : '')), el('h3', {}, 'จำนวนที่กล้องเห็น'), ...L.map(i => {
      const o = last.seen[i.code], on = ed && ed.code === i.code && can, m = last.miss[i.code] && !(i.counted > last.at);
      return el('div', { className: 'it lb' }, chip(i), el('span', {}, `${i.name} เห็น ${o.n} ชิ้น`, el('small', {}, `ยอดในระบบ ${i.qty} (${BY[o.by]}${o.sure === false ? ' ไม่ค่อยชัด ช่วยดูในรูป' : ''})`)), m ? recount(i) : null, can && !on ? btn('แก้จุดนับ', () => openEd(i), 'alt') : null, on ? editor(i) : null);
    })] : [el('p', {}, 'ผลนี้มาจากรุ่นก่อน กดตรวจอีกครั้งเพื่อดูจำนวน')]));
  };
  const evs = el('section'); let evSig;
  const drawEvs = () => {
    const E_ = [...events].sort((a, b) => b.at - a.at).slice(0, 30), g = JSON.stringify(E_.map(e => [e.id, e.ack, e.ch.map(c => logged(e, c)), Date.now() > e.at + GRACE])); if (g === evSig) return; evSig = g; evs.hidden = !E_.length;
    evs.replaceChildren(el('h2', {}, 'เหตุการณ์ที่ชั้น'), ...E_.map(e => {
      const pic = el('div', { className: 'pics', hidden: true }), late = Date.now() > e.at + GRACE, o = open_(e);
      const see = btn('ดูภาพ', async () => { if (!pic.childNodes.length) { const s = await db.doc('eventpics/' + e.id).get(); if (!s.exists) throw E('ภาพนี้ถูกลบไปแล้ว'); const d = s.data(); for (const [k, t] of [['before', 'ก่อน'], ['after', 'หลัง'], ['who', 'ระหว่างนั้น']]) if (/^data:image\/jpeg;base64,/.test(d[k])) pic.append(el('figure', {}, el('img', { src: d[k], alt: 'ภาพชั้น ' + t }), el('figcaption', {}, t))); } pic.hidden = !pic.hidden; see.textContent = pic.hidden ? 'ดูภาพ' : 'ซ่อนภาพ'; }, 'alt');
      return el('div', { className: 'it ev' }, el('span', { className: 'chip', style: `background:${o.length ? late ? '#cf0a68' : '#ffd21f' : '#0089bd'}` }), el('span', {}, e.ch.map(c => `${nameOf(c.code)} ${DIR[c.dir]}`).join(', '), el('small', {}, `ระหว่าง ${when(e.from)} ถึง ${when(e.at)} ` + (e.ack ? 'รับทราบแล้ว' : !o.length ? 'มีรายการในระบบแล้ว' : late ? 'ไม่พบรายการในระบบ' : 'รอคนกดเบิกหรือรับเข้า'))), see, ...(o.length ? [el('a', { href: '#ink-' + o[0].code }, 'ลงรายการ'), btn('รับทราบ', () => db.doc('events/' + e.id).update({ ack: true }), 'alt')] : []), pic);
    }));
  };
  const drawSim = () => {
    if (!cam.counts) cam.counts = Object.fromEntries(list().map(i => [i.code, i.qty])); const cv = sim(cam.counts);
    src.replaceChildren(el('h2', {}, 'ลองกับชั้นตัวอย่าง'), el('p', {}, 'หยิบของออกโดยไม่กดเบิก แล้วกดตรวจภาพ ระบบจะเห็นว่ายอดไม่ตรง'), el('div', { className: 'btns' }, ...SAMPLE.map(([k]) => btn(`หยิบ ${k}`, () => { cam.counts[k] = Math.max(0, (cam.counts[k] || 0) - 1); drawSim(); }, 'alt')), btn('จัดให้ตรงยอด', () => { cam.counts = null; drawSim(); }, 'alt')), el('div', { className: 'stage' }, cv), el('div', { className: 'btns' }, btn('ตรวจภาพนี้', () => check(true))),
      el('h2', {}, 'พร้อมใช้กับชั้นจริงแล้ว'), el('p', {}, 'เริ่มใหม่ด้วยกล้องหรือรูปถ่ายของคุณ กรอบช่องของชั้นตัวอย่างจะถูกล้าง'), btn('ตั้งค่าชั้นจริง', async () => { for (const i of list()) if (i.rect) await db.doc('items/' + i.code).update({ rect: null, area: null }); await db.doc('shelf/last').delete(); await db.doc('shelf/config').set({ sim: false }); toView(''); }));
  };
  const drawReal = () => {
    const cv = el('canvas', { width: 1280, height: 720 }), NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg'), stage = el('div', { className: 'stage', hidden: true }, cv, sv); sv.setAttribute('viewBox', '0 0 100 100'); sv.setAttribute('preserveAspectRatio', 'none');
    cam.quad = cam.quad || (conf && conf.quad) || [[.1, .1], [.9, .1], [.9, .9], [.1, .9]]; cam.src = cv; const hint = cam.hint = el('p'), note = cam.note = el('p', { className: 'sub' }); let g = -1, setup = !(conf && conf.ref);
    const quad = () => { sv.style.display = setup ? '' : 'none'; if (!setup) return; const q = cam.quad, pts = q.map(p => p.map(v => v * 100)), k = stage.clientWidth / Math.max(1, stage.clientHeight); sv.innerHTML = `<polygon points="${pts.map(p => p.join()).join(' ')}" fill="none" stroke="#ff2d8f" stroke-width="3" vector-effect="non-scaling-stroke"/>` + pts.map(p => `<ellipse cx="${p[0]}" cy="${p[1]}" rx="2.2" ry="${2.2 * k}" fill="#ffd21f" stroke="#17181c" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join(''); };
    const at = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(v => Math.max(0, Math.min(1, v))); };
    stage.onpointerdown = e => { if (!setup) return; const p = at(e), r = stage.getBoundingClientRect(), d = cam.quad.map(q => Math.hypot((q[0] - p[0]) * r.width, (q[1] - p[1]) * r.height)); g = d.indexOf(Math.min(...d)); if (d[g] > 60) g = -1; else stage.setPointerCapture(e.pointerId); };
    stage.onpointermove = e => { if (g < 0) return; const q = cam.quad.slice(); q[g] = at(e); if (Vision.convex(q)) { cam.quad = q; quad(); } }; stage.onpointerup = stage.onpointercancel = () => g = -1;
    const act = el('div', { hidden: true }), every = el('select', { id: 'every' }, ...[1, 5, 10, 15, 30, 60].map(v => el('option', { value: v, selected: v === 5 }, `ทุก ${v} นาที`)));
    const autoB = btn('', async () => {
      if (wat && wat.on) { await db.doc('shelf/watch').update({ on: false, note: '' }); return; }
      if (!cam.live) throw E('เปิดกล้องก่อน'); const V = views(), many = V.length > 1, rest = Rules.rest(shelf, items); for (const v of V) { if (rest && v.id === rest.id) continue; const n = many ? v.name + ' ' : ''; if (!Rules.ready(v, items)) throw E(n + (many ? 'ยังตั้งไม่เสร็จ ตั้งรูปตั้งต้นและตีกรอบช่อง หรือลบชั้นนี้ก่อน' : 'ตั้งรูปตั้งต้นและตีกรอบช่องก่อน')); if (many && !v.conf.pos) throw E(n + 'ยังไม่ได้จำตำแหน่ง เลือกชั้นนี้ หันกล้องไปหา แล้วกดจำตำแหน่งนี้'); }
      if (many && cam.kind !== 'rtsp') throw E('ดูหลายชั้นต้องใช้กล้องวงจรปิดที่หมุนได้'); if (many && +every.value < 5) every.value = 5; if (cam.hold) throw E('กล้องกำลังหมุนอยู่ รอสักครู่');
      await db.doc('shelf/watch').set({ on: true, since: Date.now(), every: +every.value, who: who.checked, days: +days.value, src: cam.kind, note: '' }); say('เริ่มเฝ้าชั้นแล้ว ' + (rest ? `${rest.name} ไม่มีช่องหมึก จึงใช้เป็นจุดพักกล้อง ` : '') + 'ปิดหน้าต่างนี้ได้ โปรแกรมยังทำงานอยู่ที่มุมขวาล่างของจอ');
    });
    const who = el('input', { type: 'checkbox', id: 'who', checked: !!(wat && wat.who) }), change = async v => { if (wat && wat.on) { await db.doc('shelf/watch').update(v); say('บันทึกแล้ว'); } }; if (wat) every.value = wat.every; every.onchange = guard(every, () => { if (views().length > 1 && +every.value < 5) { every.value = 5; say('ดูหลายชั้นตั้งได้ตั้งแต่ 5 นาทีขึ้นไป กล้องจะได้ไม่หมุนตลอดเวลา'); } return change({ every: +every.value }); }); who.onchange = guard(who, () => change({ who: who.checked }));
    const days = el('select', { id: 'days' }, ...[[30, '30 วัน'], [90, '90 วัน'], [180, '6 เดือน'], [365, '1 ปี']].map(([v, t]) => el('option', { value: v, selected: v === ((wat && wat.days) || 90) }, t))); days.onchange = guard(days, () => change({ days: +days.value }));
    const wst = el('p', { className: 'sub' }); cam.paint = () => { const on = !!(wat && wat.on); autoB.textContent = on ? 'หยุดเฝ้า' : 'เริ่มเฝ้าชั้น'; tourTip.hidden = views().length < 2; wst.textContent = !on ? 'ตอนนี้ไม่ได้เฝ้าอยู่' : wat.note ? wat.note + ' โปรแกรมจะลองใหม่เอง' : Rules.autoAt(sum()) > wat.since ? `กำลังเฝ้าอยู่ ตรวจล่าสุด ${when(Rules.autoAt(sum()))}` : 'กำลังเริ่มเฝ้า รอผลรอบแรกสักครู่'; liveBox.hidden = !admin() || !(cam.live || on); drawPad(); };
    const pick = el('select', { id: 'pick' }), pickBox = el('div', { hidden: true }, el('label', { htmlFor: 'pick' }, 'เลือกกล้องของคอม'), pick); pick.onchange = guard(pick, async () => { ls('cam', pick.selectedOptions[0].textContent); await openCam(pick.value); });
    const tourTip = el('p', { hidden: true }, 'มีหลายชั้น กล้องจะหมุนไปตรวจทีละชั้นตามรอบเวลาที่เลือก แล้วกลับมารอที่ชั้นแรก การตรวจทันทีเมื่อมีคนมาและการเก็บภาพคนทำได้เฉพาะตอนรออยู่ที่ชั้นแรก ถ้าชั้นแรกไม่มีช่องหมึก กล้องจะใช้เป็นจุดพัก พอเห็นคนมาแล้วเดินออก จะไปตรวจทุกชั้นให้ แต่ไม่ถี่กว่าทุก 3 นาที');
    const liveBox = el('div', { hidden: true }, el('h3', {}, 'เฝ้าชั้นอัตโนมัติ'), el('p', {}, 'เมื่อมีคนมาที่ชั้น กล้องจะตรวจให้เองทันทีที่ภาพนิ่ง และตรวจซ้ำตามรอบเวลาที่เลือก เมื่อของในช่องเปลี่ยนโดยไม่มีคนกดเบิกหรือรับเข้าภายใน 15 นาที จะเตือนในหน้าคงเหลือและส่งเข้า LINE ถ้าตั้งไว้'), el('div', { className: 'btns' }, autoB, every), tourTip, wst, el('label', { className: 'ck', htmlFor: 'who' }, who, ' เก็บภาพคนที่มาหยิบหมึกไว้ในหน้าประวัติ พร้อมวันเวลา (อาจเห็นหน้าคน ต้องแจ้งคนในแผนกก่อน)'), el('div', {}, el('label', { htmlFor: 'days' }, 'เก็บภาพไว้นานเท่าไร'), days));
    // ปุ่มหมุนกล้อง: แตะเพื่อขยับทีละนิด กดค้างเพื่อหมุนต่อเนื่อง
    const pad = el('div', { className: 'pad', role: 'group', ariaLabel: 'หมุนกล้อง' }), padMsg = el('p', { className: 'sub' }), padRe = btn('ลองอีกครั้ง', () => probe(true), 'alt'), pu = el('input', { id: 'pt-user', value: 'admin', autocomplete: 'off', required: true }), pp = el('input', { id: 'pt-pass', type: 'password', autocomplete: 'off', required: true }), pOk = el('button', { textContent: 'ใช้รหัสนี้หมุนกล้อง' }), padLogin = el('form', { hidden: true }, el('p', {}, 'ลองใส่ Safety Code ที่สติกเกอร์บนตัวกล้อง หรือรหัสอุปกรณ์ที่ตั้งไว้ในแอปของกล้อง ภาพจากกล้องจะยังใช้รหัสเดิม'), el('label', { htmlFor: 'pt-user' }, 'ชื่อผู้ใช้'), pu, el('label', { htmlFor: 'pt-pass' }, 'รหัสผ่านหรือ Safety Code'), pp, el('div', { className: 'btns' }, pOk)), posMsg = el('p', { className: 'sub' }), savePos = async () => { if (cam.fresh) await cam.fresh(); cam.draw(); const look = lookOf(cam.src), p = await ptz({ save: vname(), old: conf && conf.pos && conf.pos.p }).then(r => r.pos, e => { if (e.code !== 'ptz') throw e; return {}; }); { const T = shelf.turn || {}, at = T.at || { x: 0, y: 0 }; await turnSave({ rate: T.rate, map: { ...(T.at ? T.map : {}), [vw]: { ...at, s: sigOf(look) } }, at }); } return { ...p, look }; }, away = () => { if (conf && conf.pos && cam.live && cam.at != null && cam.at !== vw) { const v = views().find(v => v.id === cam.at); if (v) throw E(`ตอนนี้กล้องหันอยู่ที่ ${v.name} กดหันกล้องไปที่ ${vname()} หรือใช้ลูกศรหันมาก่อน`); } }, posSet = btn('จำตำแหน่งนี้', async () => { if (turning || cam.hold) throw E('กล้องกำลังหมุนอยู่ รอสักครู่'); if (!conf) throw E('ตั้งรูปตั้งต้นก่อน'); away(); const pos = await savePos(); await db.doc(P('config')).update({ pos }); cam.at = vw; cam.hand = null; say('จำตำแหน่งกล้องของ ' + vname() + ' แล้ว'); }, 'alt'), posGo = btn('', async () => { say('กำลังหันกล้องไปที่ ' + vname() + ' ถ้าจะหยุดกดปุ่มหยุดตรงกลางลูกศร'); await face(true); say('ถึงตำแหน่งแล้ว'); padMsg.textContent = TAP; }), goBox = el('div', {}, posMsg, el('div', { className: 'btns' }, posGo)), posBox = el('div', { className: 'btns' }, posSet), padBox = el('div', { hidden: true }, el('h3', {}, 'หมุนกล้อง'), goBox, pad, padMsg, posBox, padRe, padLogin);
    padLogin.onsubmit = guard(pOk, async () => { say('กำลังตรวจรหัสกับกล้อง'); await Local.call('/api/ptz-login', { user: pu.value, pass: pp.value }); pp.value = ''; say('หมุนกล้องได้แล้ว'); await probe(); }); let turning = false, canTurn = false;
    const ptz = b => Local.call('/api/ptz', b), turn = async (dir, held) => {
      if (turning || cam.hold) return; turning = true; cam.at = null; const t = Date.now(), by = uid(); try { do { await ptz({ dir, by }); await sleep(250); } while (held() && Date.now() - t < 20000); if (conf && conf.ref) padMsg.textContent = conf.pos ? 'หมุนแล้ว กดหันกล้องไปที่ชั้นนี้เพื่อกลับที่เดิม' : 'หมุนแล้ว รูปตั้งต้นเดิมอาจไม่ตรง หมุนกลับให้เห็นชั้นเหมือนเดิม หรือกดเปลี่ยนรูปตั้งต้นแล้วตรวจกรอบช่องใหม่'; } catch (e) { say(why(e), 1); } finally { await ptz({ stop: true, by }).catch(() => { }); const T = shelf.turn; if (T && T.at) { const k = /left|right/.test(dir) ? 'x' : 'y', v = (T.rate && T.rate[k]) || .5; await turnSave({ ...T, at: { ...T.at, [k]: +(T.at[k] + (/right|down/.test(dir) ? 1 : -1) * v * (Date.now() - t) / 1000).toFixed(3) } }); } turning = false; }
    };
    pad.append(...[['up', '▲', 'หมุนขึ้น'], ['left', '◀', 'หมุนซ้าย'], ['right', '▶', 'หมุนขวา'], ['down', '▼', 'หมุนลง']].map(([dir, t, name]) => {
      const b = el('button', { type: 'button', className: 'alt ' + dir, textContent: t, ariaLabel: name, title: name }); let on = false; b.onpointerdown = e => { if (e.button) return; on = true; b.setPointerCapture(e.pointerId); turn(dir, () => on && b.isConnected); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => on = false; b.oncontextmenu = e => e.preventDefault(); b.onclick = e => { if (!e.detail) turn(dir, () => false); }; return b;
    }));
    pad.append((b => { b.className = 'mid'; b.title = b.ariaLabel = 'หยุดหมุน'; return b; })(btn('หยุด', async () => { cam.halt = true; await ptz({ stop: true, all: true }); say('สั่งหยุดหมุนแล้ว'); }, 'alt')));
    const drawPad = () => { const on = !!(wat && wat.on); padBox.hidden = !admin() || !(cam.live && cam.kind === 'rtsp'); pad.hidden = !canTurn || on; posGo.textContent = 'หันกล้องไปที่ ' + vname(); goBox.hidden = posBox.hidden = pad.hidden || !(conf && conf.ref); posGo.hidden = !(conf && conf.pos); posMsg.textContent = conf && conf.pos ? conf.pos.look ? cam.at === vw ? 'กล้องหันอยู่ที่ชั้นนี้แล้ว' : 'เลือกชั้นแล้วกล้องไม่หมุนเอง ภาพด้านบนอาจเป็นชั้นอื่น กดปุ่มนี้เมื่อต้องการให้กล้องหันมา' : 'ชั้นนี้จำตำแหน่งไว้ด้วยวิธีเดิม ถ้ากล้องหมุนไปเองไม่ได้ ให้หันกล้องมาที่ชั้นนี้แล้วกดจำตำแหน่งนี้อีกครั้ง' : 'ถ้าจะดูมากกว่าหนึ่งชั้น หันกล้องให้ตรงกับรูปตั้งต้นของชั้นนี้ แล้วกดจำตำแหน่ง'; if (canTurn && on) padMsg.textContent = 'กำลังเฝ้าชั้นอยู่ กดหยุดเฝ้าก่อนจึงหมุนกล้องได้'; else if (canTurn && /หยุดเฝ้า/.test(padMsg.textContent)) padMsg.textContent = TAP; }, TAP = 'แตะเพื่อขยับทีละนิด กดค้างเพื่อหมุนต่อเนื่อง ภาพจะตามมาช้ากว่ากล้องเล็กน้อย';
    const probe = async again => { padRe.hidden = padLogin.hidden = true; canTurn = false; padMsg.textContent = 'กำลังตรวจว่ากล้องหมุนได้ไหม'; drawPad(); try { await ptz({ again: !!again }); canTurn = true; padMsg.textContent = TAP; } catch (e) { padMsg.textContent = why(e); padRe.hidden = false; padLogin.hidden = e.code !== 'ptz_login'; } drawPad(); };
    const ready = () => { stage.hidden = act.hidden = false; cam.paint(); mode(); };
    /* เปลี่ยนรูปตั้งต้นแล้วมุมกล้องมักขยับ เลื่อนกรอบช่องตามไปให้ตรงของเดิม กรอบที่หลุดออกนอกรูปใหม่จะถูกลบ คืนชื่อรุ่นที่ต้องตีใหม่ หรือ null ถ้าเทียบสองรูปไม่ได้ */
    const follow = async (was, now) => { const L = list().filter(here); if (!L.length) return []; const i = await loadImg(was), a = Vision.mk(i.naturalWidth, i.naturalHeight); a.getContext('2d').drawImage(i, 0, 0); const m = Vision.align(a, now); if (!m.sane || m.score < .5) return null; const N = L.map(i => [i, Vision.carry(i.rect, m.H)]); for (const [i, q] of N) await db.doc('items/' + i.code).update({ rect: q }); return N.filter(x => !x[1]).map(x => x[0].name); };
    const isFull = el('input', { type: 'checkbox', id: 'full' }), fullBox = el('label', { className: 'ck', htmlFor: 'full' }, isFull, ' ในรูปนี้มีหมึกวางอยู่ ไม่ใช่ชั้นเปล่า (ตรวจแบบเร็วจะนับไม่ได้ ต้องใช้ Claude นับ แต่กล้องยังเฝ้าการเปลี่ยนแปลงได้)'), saveRef = btn('ใช้เป็นรูปตั้งต้น', async () => { const h = Math.round(Vision.VW * Vision.aspect(cam.quad, cv.width, cv.height)), r = Vision.rectify(cv, cam.quad, h), re = conf && conf.ref; busy(); if (re && cam.live) away(); let pos = null, bad = ''; if (canTurn && cam.live && cam.kind === 'rtsp') try { pos = await savePos(); cam.at = vw; } catch (e) { bad = why(e); } if (bad && views().length > 1) throw E(bad); await db.doc(P('config')).set({ sim: false, full: isFull.checked, h, quad: cam.quad, ref: r.toDataURL('image/jpeg', .85), ...(conf && conf.name ? { name: conf.name } : {}), ...(pos ? { pos } : {}) }); setup = false; mode(); const off = re ? await follow(re, r).catch(() => null) : []; say(re ? !off ? 'เปลี่ยนรูปตั้งต้นแล้ว แต่เลื่อนกรอบตามให้ไม่ได้ ปรับกรอบช่องด้านล่างให้ตรงก่อนตรวจ' : off.length ? `เปลี่ยนรูปตั้งต้นแล้ว แต่ช่องของ ${off.join(', ')} ไม่อยู่ในรูปใหม่ครบ ตีกรอบใหม่ หรือหันกล้องให้เห็นทั้งช่องแล้วถ่ายใหม่` : 'เปลี่ยนรูปตั้งต้นแล้ว และเลื่อนกรอบช่องตามให้แล้ว ดูด้านล่างว่าตรงช่องไหม' : 'บันทึกรูปตั้งต้นแล้ว ต่อไปตีกรอบช่องด้านล่าง'); });
    const busy = () => { if (wat && wat.on && views().length > 1 && cam.live) throw E('กล้องกำลังหมุนตรวจหลายชั้นอยู่ กดหยุดเฝ้าก่อน'); if (cam.hold) throw E('กล้องกำลังหมุนอยู่ รอสักครู่'); }, see = async ai => { busy(); if (views().length > 1) { if (cam.live && cam.kind === 'rtsp' && cam.at !== vw) say('กำลังหันกล้องไปที่ ' + vname() + ' ถ้าจะหยุดกดปุ่มหยุดตรงกลางลูกศร'); if (cam.hand !== vw) try { await face(); } catch (e) { cam.hand = vw; throw E(`${why(e)} ใช้ปุ่มลูกศรหันกล้องให้เห็น ${vname()} เหมือนรูปตั้งต้น แล้วกดตรวจอีกครั้ง โปรแกรมจะตรวจจากภาพที่เห็นตอนนั้น`); } } await check(true, ai); };
    cam.show = () => { cam.quad = (conf && conf.quad) || [[.1, .1], [.9, .1], [.9, .9], [.1, .9]]; setup = !(conf && conf.ref); isFull.checked = false; note.textContent = ''; mode(); };
    const tip = el('p'), chk = btn('นับด้วย Claude', () => see(true)), fast = btn('ตรวจแบบเร็ว', () => see(), 'alt'), redo = btn('เปลี่ยนรูปตั้งต้น', () => { setup = !setup; mode(); }, 'alt');
    const mode = () => { const has = conf && conf.ref || !setup; tip.textContent = setup ? 'ลากจุดเหลือง 4 จุดไปที่มุมชั้นวาง แล้วกดใช้เป็นรูปตั้งต้น ถ่ายตอนชั้นว่างจะดีที่สุด' : !Local.info.claude || !admin() ? 'ตรวจแบบเร็วทำงานในเครื่อง ไม่เสียค่าใช้จ่าย แต่จำนวนเป็นค่าประมาณ' : 'นับด้วย Claude แม่นกว่าและนับของซ้อนได้ แต่ส่งรูปช่องไปที่ Claude และคิดเงินตาม API key ของคุณ ตรวจแบบเร็วไม่เสียค่าใช้จ่ายแต่เป็นค่าประมาณ'; saveRef.hidden = fullBox.hidden = !setup; chk.hidden = setup || !Local.info.claude || !admin(); chk.className = ''; fast.className = chk.hidden ? '' : 'alt'; fast.hidden = setup || !!(conf && conf.full); redo.hidden = !has || !admin(); redo.textContent = setup ? 'ยกเลิก' : 'เปลี่ยนรูปตั้งต้น'; cam.paint(); quad(); };
    act.append(pickBox, tip, fullBox, el('div', { className: 'btns' }, chk, fast, saveRef, redo));
    const file = el('input', { id: 'photo', type: 'file', accept: 'image/*', hidden: true }); file.onchange = guard(file, async () => { const f = file.files[0]; file.value = ''; if (!f) return; const u = URL.createObjectURL(f); try { const i = await loadImg(u); stopCam(); label(); pickBox.hidden = true; const k = Math.min(1, 2400 / Math.max(i.naturalWidth, i.naturalHeight)); cv.width = i.naturalWidth * k; cv.height = i.naturalHeight * k; cv.getContext('2d').drawImage(i, 0, 0, cv.width, cv.height); ready(); } finally { URL.revokeObjectURL(u); } });
    const label = () => { openR.textContent = cam.live && cam.kind === 'rtsp' ? 'ปิดกล้อง' : 'เปิดกล้องวงจรปิด'; openB.textContent = cam.live && cam.kind !== 'rtsp' ? 'ปิดกล้อง' : 'ใช้เว็บแคมของคอม'; };
    const run = (kind, w, h, draw) => { cam.kind = kind; cam.gone = false; cv.width = w; cv.height = h; cam.draw = draw; draw(); cam.tick = setInterval(draw, 250); cam.look = setInterval(() => { peek(); motion(); }, 1000); cam.live = true; label(); ready(); };
    const openRtsp = async () => {
      const get = async () => { const r = await fetch('/api/cam.jpg'); if (!r.ok) throw E((await r.json().catch(() => ({}))).th || 'เปิดกล้องวงจรปิดไม่ได้'); return createImageBitmap(await r.blob()); };
      if (!cam.live) say('กำลังต่อกล้องวงจรปิด รอสักครู่'); let im = await get(); if (!cv.isConnected) return; stopCam(); pickBox.hidden = true; $('msg').replaceChildren();
      const c = cv.getContext('2d'); cam.fresh = async () => { im = await get(); }; run('rtsp', im.width, im.height, () => c.drawImage(im, 0, 0, cv.width, cv.height)); if (!Local.watch && admin()) probe(); const my = cam.run = {};
      (async () => { while (cam.run === my && !cam.gone) { await sleep(500); try { const n = await get(); if (cam.run === my) im = n; } catch (e) { if (Local.watch) { await sleep(5000); continue; } /* ตัวเฝ้าต้องรอกล้องกลับมาเอง ไม่อย่างนั้นจะไม่เห็นคนที่มาหลังจากนั้น */ if (cam.run === my && !cam.gone) { stopCam(); label(); cam.paint(); say(why(e), 1); } break; } } })();
    };
    const openCam = async (id, name) => {
      let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 } } }); } catch (e) { throw E(e && e.name === 'NotFoundError' ? 'ไม่พบเว็บแคมในเครื่องนี้' : e && e.name === 'NotReadableError' ? 'กล้องนี้ถูกโปรแกรมอื่นใช้อยู่' : 'เปิดเว็บแคมไม่ได้ ตรวจว่า Windows อนุญาตให้แอปใช้กล้อง'); }
      if (!cv.isConnected) { s.getTracks().forEach(t => t.stop()); return; }
      stopCam(); cam.fresh = null; cam.run = null; const v = el('video', { muted: true, playsInline: true, srcObject: s }), c = cv.getContext('2d'), t = s.getVideoTracks()[0]; cam.stream = s; cam.video = v; await v.play(); t.onended = () => { stopCam(); label(); cam.paint(); note.textContent = 'กล้องหยุดทำงาน'; };
      run(t.label, v.videoWidth, v.videoHeight, () => { if (v.readyState > 1) c.drawImage(v, 0, 0, cv.width, cv.height); });
    };
    const devs = async () => (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput');
    cam.open = async src => { if (src === 'rtsp') return openRtsp(); await openCam(); const w = (await devs()).find(d => d.label === src); if (!w) { stopCam(); throw E('ไม่พบเว็บแคมที่เลือกไว้'); } if (cam.kind !== src) await openCam(w.deviceId); };
    const off_ = () => { stopCam(); label(); cam.paint(); };
    const openR = btn('', async () => { if (cam.live && cam.kind === 'rtsp') return off_(); if (!Local.info.rtsp) { location.hash = 'settings'; say('ใส่ที่อยู่กล้องวงจรปิดก่อน'); return; } await openRtsp(); });
    const openB = btn('', async () => {
      if (cam.live && cam.kind !== 'rtsp') return off_(); await openCam(); if (!cam.live) return; const D = await devs();
      pick.replaceChildren(...D.map((d, k) => el('option', { value: d.deviceId, selected: d.label === cam.kind }, d.label || 'กล้อง ' + (k + 1)))); pickBox.hidden = D.length < 2; const w = D.find(d => d.label && d.label === ls('cam')); if (w && w.label !== cam.kind) { pick.value = w.deviceId; await openCam(w.deviceId); }
    }, 'alt'); openR.hidden = openB.hidden = !admin(); label();
    src.replaceChildren(el('h2', {}, 'ภาพจากชั้น'), hint, el('div', { className: 'btns' }, openR, openB, btn('ถ่ายหรือเลือกรูป', () => file.click(), admin() ? 'alt' : ''), file), note, stage, padBox, act, liveBox); cam.paint();
  };
  const drawSlots = async () => {
    if (!conf || conf.sim || !conf.ref || !admin()) return slots.replaceChildren();
    const L = list(), nm = Object.fromEntries(views().map(v => [v.id, v.name])), my = vw; if (!L.length) return slots.replaceChildren(el('h2', {}, 'ตีกรอบช่อง'), el('a', { href: '#items' }, 'เพิ่มรุ่นหมึกก่อน'));
    const cv = el('canvas', { width: Vision.VW, height: conf.h }), sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), st = el('div', { className: 'stage' }, cv, sv), sel = el('select', { id: 'slot' }, ...L.map(i => el('option', { value: i.code }, i.name + (!i.rect ? ' (ยังไม่มีกรอบ)' : here(i) ? '' : ` (อยู่ที่ ${nm[Rules.viewOf(i)] || 'ชั้นอื่น'})`)))); sv.setAttribute('viewBox', '0 0 1 1'); sv.setAttribute('preserveAspectRatio', 'none'); const first = L.find(i => !i.rect) || L.find(here); if (first) sel.value = first.code;
    let pic, s, b, g = -1, off = [0, 0], Z = [0, 0, 1, 1], ink = null; const cur_ = () => { const i = items[sel.value]; return b || (i && here(i) ? i.rect : null); };
    /* ลบหมึกออกจากรูปตั้งต้น: ink.m = จุดที่ทาไว้ ink.out = รูปหลังลบที่รอยืนยัน */
    const bar = el('div', { className: 'btns' }), tipW = el('p', { className: 'sub' }), paintInk = () => { const c = cv.getContext('2d'); c.drawImage(ink.out || pic, 0, 0, cv.width, cv.height); if (ink.out) return; const I = c.getImageData(0, 0, cv.width, cv.height), d = I.data; for (let i = 0; i < ink.m.length; i++) if (ink.m[i]) { d[i * 4] = d[i * 4] * .45 + 140; d[i * 4 + 1] *= .45; d[i * 4 + 2] = d[i * 4 + 2] * .45 + 60; } c.putImageData(I, 0, 0); };
    const dab = (p, q) => { const R = 9, W = cv.width, H = cv.height, n = Math.max(1, Math.ceil(Math.hypot((p[0] - q[0]) * W, (p[1] - q[1]) * H) / 4)); for (let k = 0; k <= n; k++) { const X = (p[0] + (q[0] - p[0]) * k / n) * W, Y = (p[1] + (q[1] - p[1]) * k / n) * H; for (let y = Math.max(0, Math.ceil(Y - R)); y < Math.min(H, Y + R); y++) for (let x = Math.max(0, Math.ceil(X - R)); x < Math.min(W, X + R); x++) if ((x - X) ** 2 + (y - Y) ** 2 < R * R) ink.m[y * W + x] = 1; } };
    const wipe = on => { ink = on ? { m: new Uint8Array(cv.width * cv.height), out: null, p: null } : null; g = -1; s = null; b = null; sel.disabled = on; frameBar.hidden = on; show([0, 0, 1, 1]); tools(); };
    const tools = () => {
      tipW.textContent = !ink ? 'ถ้ายกหมึกออกตอนถ่ายรูปตั้งต้นไม่ได้ ลบหมึกออกจากรูปได้ โปรแกรมจะเติมส่วนนั้นให้เหมือนชั้นว่าง' : ink.out ? 'ดูว่าหมึกหายไปและแนวชั้นต่อกันพอดีไหม เติมไม่เนียนบ้างไม่เป็นไร' : 'ลากทาทับหมึกทุกชิ้นในรูป ให้เลยขอบหมึกออกมาเล็กน้อย แต่ไม่ต้องทาส่วนที่ว่าง';
      bar.replaceChildren(...(!ink ? [btn('ลบหมึกออกจากรูป', () => { if (!pic) throw E('เปิดรูปตั้งต้นไม่ได้'); wipe(true); }, 'alt'), ...(conf.ref0 ? [btn('คืนรูปตั้งต้นเดิม', async () => { await db.doc(P('config')).update({ ref: conf.ref0, full: !!conf.full0, ref0: null, full0: null }); say('คืนรูปเดิมแล้ว'); }, 'alt')] : [])] : ink.out ? [btn('ใช้รูปนี้', async () => { if (vw !== my) throw E('เปลี่ยนชั้นแล้ว เริ่มใหม่อีกครั้ง'); const ref = jpg(ink.out, .9); await db.doc(P('config')).update({ ref, full: false, ...(conf.ref0 ? {} : { ref0: conf.ref, full0: !!conf.full }) }); say('ใช้รูปที่ลบหมึกแล้ว ต่อไปกดตรวจแบบเร็ว'); }), btn('ทาใหม่', () => wipe(true), 'alt'), btn('ยกเลิก', () => wipe(false), 'alt')]
        : [btn('ลบส่วนที่ทา', async () => { if (!ink.m.some(Boolean)) throw E('ลากทาทับหมึกในรูปก่อน'); say('กำลังลบ รอสักครู่'); await sleep(60); const c = Vision.mk(cv.width, cv.height); c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height); const o = Vision.heal(c, ink.m); if (!o) throw E('ทากว้างเกินไป หาส่วนที่ว่างมาเติมไม่ได้ ทาเฉพาะตัวหมึก'); ink.out = o; say('ลบแล้ว ดูรูปก่อนกดใช้'); paintInk(); tools(); }), btn('ทาใหม่', () => wipe(true), 'alt'), btn('ยกเลิก', () => wipe(false), 'alt')]));
    };
    const dr = () => { // Z = ส่วนของภาพที่แสดงอยู่ (ขยายเพื่อปรับมุมได้)
      sv.setAttribute('viewBox', Z.join(' ')); sv.style.overflow = Z[2] < 1 ? 'hidden' : ''; if (ink) { sv.innerHTML = ''; return paintInk(); } const r = cur_(), k = (st.clientWidth || 1) / (st.clientHeight || 1), R = Z[2] * 11 / (st.clientWidth || 400);
      sv.innerHTML = list().filter(i => here(i) && i.code !== sel.value).map(i => poly(i.rect, '#0089bd', 'none')).join('') + (r ? poly(r, '#ff2d8f', b ? '#ffd21f14' : '#ff2d8f14') + (s ? '' : Vision.corners(r).map(p => `<ellipse cx="${+p[0]}" cy="${+p[1]}" rx="${R}" ry="${R * k * Z[3] / Z[2]}" fill="#ffd21f" stroke="#17181c" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('')) : '');
      zoom.disabled = !r && Z[2] === 1; zoom.textContent = Z[2] < 1 ? 'ดูทั้งชั้น' : 'ขยายเพื่อปรับมุม';
    };
    const show = z => { Z = z; if (pic) { const c = cv.getContext('2d'), w = pic.naturalWidth, h = pic.naturalHeight; c.imageSmoothingQuality = 'high'; c.drawImage(pic, Z[0] * w, Z[1] * h, Z[2] * w, Z[3] * h, 0, 0, cv.width, cv.height); } dr(); };
    const near = () => { const r = cur_(); if (!r) return; const z = Math.min(1, Math.max(r[2], r[3]) * 1.7), lim = v => Math.max(0, Math.min(1 - z, v - z / 2)); show([lim(r[0] + r[2] / 2), lim(r[1] + r[3] / 2), z, z]); };
    const zoom = btn('ขยายเพื่อปรับมุม', () => Z[2] < 1 ? show([0, 0, 1, 1]) : near(), 'alt');
    const at = e => { const r = st.getBoundingClientRect(); return [Z[0] + Z[2] * (e.clientX - r.left) / r.width, Z[1] + Z[3] * (e.clientY - r.top) / r.height].map(v => Math.max(0, Math.min(1, v))); };
    st.onpointerdown = e => { // จับใกล้จุดเหลือง = ปรับมุม ที่อื่น = ลากกรอบใหม่ (ตอนขยายอยู่ปรับมุมได้อย่างเดียว)
      if (ink) { if (ink.out) return; st.setPointerCapture(e.pointerId); ink.p = at(e); dab(ink.p, ink.p); return paintInk(); }
      const p = at(e), r = cur_(), q = st.getBoundingClientRect(); g = -1; if (r) { const d = Vision.corners(r).map(c => Math.hypot((c[0] - p[0]) / Z[2] * q.width, (c[1] - p[1]) / Z[3] * q.height)), m = Math.min(...d); if (m < (Z[2] < 1 ? 60 : 16)) { g = d.indexOf(m); const c = Vision.corners(r)[g]; off = [c[0] - p[0], c[1] - p[1]]; } }
      if (g < 0 && Z[2] < 1) return; st.setPointerCapture(e.pointerId); if (g < 0) s = p; };
    st.onpointermove = e => { const p = at(e); if (ink) { if (ink.p && !ink.out) { dab(ink.p, p); ink.p = p; paintInk(); } return; } if (g >= 0) { const q = Vision.corners(cur_()); q[g] = p.map((v, i) => Math.max(0, Math.min(1, v + off[i]))); if (Vision.convex(q)) { b = Vision.frame(q); dr(); } return; } if (!s) return; b = [Math.min(s[0], p[0]), Math.min(s[1], p[1]), Math.abs(s[0] - p[0]), Math.abs(s[1] - p[1])]; dr(); };
    st.onpointerup = st.onpointercancel = () => { if (ink) { ink.p = null; return; } const made = s && b; s = null; g = -1; if (made && b[2] >= .03 && b[3] >= .03) near(); else { if (made) b = null; dr(); } }; sel.onchange = () => { b = null; show([0, 0, 1, 1]); };
    const frameBar = el('div', { className: 'btns' });
    slots.replaceChildren(el('h2', {}, 'ตีกรอบช่อง'), el('p', {}, 'เลือกรุ่น แล้วลากกรอบรอบพื้นที่วางของในช่องนั้น ไม่รวมขอบชั้นและป้าย ถ้าช่องในภาพเอียง ภาพจะขยายให้ลากจุดเหลืองทั้งสี่ไปที่มุมช่อง'), el('label', { htmlFor: 'slot' }, 'รุ่นหมึก'), sel, st, frameBar, el('h3', {}, 'รูปตั้งต้นมีหมึกติดอยู่'), tipW, bar); frameBar.append(btn('บันทึกกรอบ', async () => { if (!b || b[2] < .03 || b[3] < .03) throw E('ลากกรอบหรือปรับมุมบนภาพก่อน'); const c = sel.value, i = items[c], a = i && i.area && i.rect && here(i) ? i.area * Vision.size(i.rect) / Vision.size(b) : 0; await db.doc('items/' + c).update({ rect: b, area: a > .003 && a < 1 ? +a.toFixed(5) : null, view: my }); say('บันทึกกรอบแล้ว'); }), zoom); tools();
    try { pic = await loadImg(conf.ref); } catch { } show([0, 0, 1, 1]);
  };
  // แถบเลือกชั้น กล้องตัวเดียวหมุนไปดูได้หลายชั้น
  const tabs = el('section', { className: 'views' }); let tabSig;
  const swap = async id => { if (id === vw) return; if (checking) throw E('กำลังตรวจภาพอยู่ รอสักครู่'); if (cam.hold) throw E('กล้องกำลังหมุนอยู่ รอสักครู่'); toView(id); cam.hand = null; ed = null; if (cam.show) cam.show(); draw(); }; // เลือกชั้นเพื่อดูหรือแก้ข้อมูล กล้องไม่หมุนจนกว่าจะสั่ง
  const idle = () => { if (wat && wat.on) throw E('กดหยุดเฝ้าก่อน แล้วค่อยแก้ชั้น'); if (checking || cam.hold) throw E('กล้องกำลังทำงานอยู่ รอสักครู่'); };
  const drawTabs = () => {
    const V = views(), g = JSON.stringify([V.map(v => [v.id, v.name, !!(v.conf && v.conf.ref), !!(v.conf && v.conf.pos)]), vw, admin()]); if (g === tabSig) return; tabSig = g; tabs.hidden = !admin() || !conf || !!conf.sim || (V.length < 2 && !conf.ref); if (tabs.hidden) return;
    const nm = el('input', { id: 'vname', maxLength: 30, value: vname() });
    tabs.replaceChildren(el('div', { className: 'btns', role: 'group', ariaLabel: 'เลือกชั้น' }, ...V.map(v => { const b = btn(v.name, () => swap(v.id), v.id === vw ? '' : 'alt'); if (v.id === vw) b.setAttribute('aria-current', 'true'); return b; }), btn('+ เพิ่มชั้น', async () => {
      idle(); if (V.length >= 8) throw E('เพิ่มได้ไม่เกิน 8 ชั้น'); const no = V.find(v => !v.conf || !v.conf.pos); if (no) throw E(`เปิดกล้องวงจรปิด หันไปที่ ${no.name} แล้วกดจำตำแหน่งนี้ก่อน จึงเพิ่มชั้นใหม่ได้`);
      const n = V[V.length - 1].no + 1, id = '-' + n; await db.doc('shelf/config' + id).set({ sim: false, name: 'ชั้น ' + n }); shelf['config' + id] = { sim: false, name: 'ชั้น ' + n }; await swap(id); say('เพิ่มชั้นแล้ว หมุนกล้องไปที่ชั้นใหม่ แล้วลากจุดเหลืองไปที่มุมชั้นเพื่อตั้งรูปตั้งต้น');
    }, 'alt')), V.length < 2 ? el('p', { className: 'sub' }, 'กล้องที่หมุนได้ตัวเดียวดูได้หลายชั้น เช่น หน้า ซ้าย ขวา') : el('details', {}, el('summary', {}, 'เปลี่ยนชื่อหรือลบ ' + vname()), el('label', { htmlFor: 'vname' }, 'ชื่อชั้น'), nm, el('div', { className: 'btns' }, btn('บันทึกชื่อ', async () => { const s = nm.value.trim(); if (!s) throw E('ใส่ชื่อชั้น'); await db.doc(P('config')).update({ name: s }); say('เปลี่ยนชื่อแล้ว'); }), vw ? sure('ลบชั้นนี้', 'ยืนยันลบ', async () => {
      idle(); const id = vw, pos = conf && conf.pos; for (const i of list()) if (i.rect && Rules.viewOf(i) === id) await db.doc('items/' + i.code).update({ rect: null, area: null, view: '' }); if (pos && pos.p) await Local.call('/api/ptz', { del: pos.p }).catch(() => { }); for (const k of ['last', 'base', 'config']) { await db.doc('shelf/' + k + id).delete(); delete shelf[k + id]; } await swap(''); say('ลบชั้นแล้ว ยอดหมึกไม่เปลี่ยน');
    }) : null)));
  };
  const draw = () => { drawTabs(); if (cam.hint) cam.hint.textContent = conf && conf.ref ? 'เปิดกล้องหรือเลือกรูปชั้นตอนนี้ แล้วกดตรวจภาพ' : admin() ? 'ครั้งแรก: เปิดกล้องแล้วใช้ภาพทั้งชั้นเป็นรูปตั้งต้น ถ้าไม่สะดวกยกของออก ใช้ภาพที่มีหมึกอยู่ได้' : 'ยังไม่ได้ตั้งกล้อง ตั้งได้ที่คอมเครื่องที่ติดตั้งโปรแกรม'; const s = JSON.stringify([conf && conf.sim, conf && conf.ref && conf.ref.length, conf && conf.quad]), sl = JSON.stringify([vw, views().map(v => v.name), list().map(i => [i.code, i.name, i.rect, i.view])]); drawRes(); drawEvs(); if (cam.paint) cam.paint(); if (!sig || !!(conf && conf.sim) !== sig[2]) conf && conf.sim ? drawSim() : drawReal(); if (!sig || sig[0] !== s || sig[1] !== sl) drawSlots(); sig = [s, sl, !!(conf && conf.sim)]; };
  view.replaceChildren(el('h1', {}, 'กล้องตรวจชั้นวาง'), el('p', { className: 'sub' }, 'กล้องใช้ตรวจทานกับยอดในระบบ และไม่แก้ยอดให้เอง ทุกคนที่เปิดหน้านี้ในวงเน็ตเดียวกันจะเห็นภาพผลตรวจล่าสุด'), tabs, el('div', { className: 'two' }, src, el('div', {}, res, evs)), slots); draw(); return draw;
};

/* ---------- เข้าสู่ระบบหลังบ้าน จากมือถือหรือเครื่องอื่น ---------- */
const NEED = { history: 1, shelf: 2, labels: 2, items: 2, settings: 2 }, level = () => admin() ? 2 : Local.info.view ? 1 : 0;
V.login = () => {
  const u = el('input', { id: 'lu', autocomplete: 'username', required: true, autocapitalize: 'none' }), p = el('input', { id: 'lp', type: 'password', autocomplete: 'current-password', required: true }), ok = el('button', { className: 'big', textContent: 'เข้าสู่ระบบ' }), f = el('form', {}, el('label', { htmlFor: 'lu' }, 'ชื่อผู้ใช้'), u, el('label', { htmlFor: 'lp' }, 'รหัสผ่าน'), p, ok);
  f.onsubmit = guard(ok, async () => { await Local.call('/api/login', { u: u.value, pass: p.value }); if (location.hash === '#login') history.replaceState(null, '', '#history'); location.reload(); });
  view.replaceChildren(el('div', { className: 'narrow' }, el('h1', {}, level() ? 'บัญชีนี้ดูหน้านี้ไม่ได้' : 'เข้าสู่ระบบหลังบ้าน'), el('p', { className: 'sub' }, level() ? 'เข้าด้วยบัญชีผู้ดูแลเพื่อดูหน้านี้' : 'สำหรับดูประวัติ รายงาน และตั้งค่า การเบิกและรับเข้าไม่ต้องเข้าสู่ระบบ'), f, el('p', { className: 'sub' }, 'ยังไม่มีบัญชีหรือลืมรหัส ให้ผู้ดูแลตั้งที่คอมเครื่องที่ติดตั้งโปรแกรม หน้าตั้งค่า หัวข้อบัญชีเข้าหลังบ้าน'), el('a', { href: '#stock' }, 'กลับไปหน้าคงเหลือ'))); return () => { };
};
/* ---------- ตั้งค่า ---------- */
const BR = {
  hikvision: ['Hikvision / HiLook', 'ใช้ชื่อผู้ใช้ (มักเป็น admin) และรหัสผ่านที่ใช้เข้ากล้องหรือเครื่องบันทึก'], dahua: ['Dahua', 'ใช้ชื่อผู้ใช้ (มักเป็น admin) และรหัสผ่านที่ใช้เข้ากล้องหรือเครื่องบันทึก'],
  ezviz: ['EZVIZ', 'ชื่อผู้ใช้คือ admin รหัสผ่านคือ Verification Code 6 ตัวบนสติกเกอร์ที่ตัวกล้อง และอาจต้องเปิด RTSP ในแอป EZVIZ ก่อน บางรุ่นไม่รองรับ'], imou: ['Imou', 'ชื่อผู้ใช้คือ admin รหัสผ่านคือ Safety Code บนสติกเกอร์ที่ตัวกล้อง หรือรหัสที่ตั้งในแอป Imou'],
  tapo: ['TP-Link Tapo', 'ไม่ใช่บัญชีที่ล็อกอินแอป ต้องสร้าง "บัญชีกล้อง" (Camera Account) ในการตั้งค่าของกล้องในแอป Tapo ก่อน รุ่นที่ใช้แบตเตอรี่ใช้ไม่ได้'], reolink: ['Reolink', 'ใช้ชื่อผู้ใช้และรหัสผ่านของกล้อง และเปิด RTSP ในการตั้งค่าเครือข่ายของกล้องก่อน'], uniview: ['Uniview', 'ใช้ชื่อผู้ใช้ (มักเป็น admin) และรหัสผ่านที่ใช้เข้ากล้อง'],
  other: ['ยี่ห้ออื่น หรือไม่แน่ใจ', 'โปรแกรมจะลองที่อยู่ที่ใช้บ่อยให้ทีละแบบ อาจใช้เวลาประมาณ 1 นาที']
};
const ASK = 'เรียน ฝ่าย IT / ช่างกล้อง\nขอข้อมูลเพื่อต่อกล้องวงจรปิดที่ส่องชั้นวางหมึกเข้ากับโปรแกรมตรวจสต็อก (ดูภาพอย่างเดียว ใช้ในวงเน็ตภายใน)\n1. ยี่ห้อและรุ่นของกล้องหรือเครื่องบันทึก\n2. IP ของกล้องหรือเครื่องบันทึก และเลขช่องของกล้องตัวนี้\n3. ชื่อผู้ใช้และรหัสผ่านแบบดูภาพอย่างเดียว และเปิดใช้ RTSP (พอร์ต 554)\n4. ขอตั้ง IP ของคอมที่ติดตั้งโปรแกรมให้คงที่ และอนุญาตพอร์ต 8321 ใน Windows Firewall เฉพาะเครือข่ายภายใน';
V.settings = () => {
  let S, shot = null, found = null; const opened = new Set(), f = { brand: 'other', host: '', user: 'admin', ch: '1' }, P = (t, c = '') => el('p', { className: c }, t), val = i => $(i).value.trim();
  const save = async (b, t = 'บันทึกแล้ว') => { S = await Local.call('/api/settings', b); await Local.load(); paint(); say(t); };
  const inp = (id, t, p = {}, h) => el('div', {}, el('label', { htmlFor: id }, t), h ? el('small', {}, h) : null, el('input', { id, autocomplete: 'off', ...p })), link = (t, u) => el('a', { href: u, target: '_blank', rel: 'noopener' }, t), clear = (k, t) => S.has[k] ? btn(t, () => { if (k === 'rtsp') shot = null; return save({ [k]: '' }, 'ลบแล้ว'); }, 'alt') : null;
  const keep = (id, d) => { d.open = opened.has(id); d.addEventListener('toggle', () => opened[d.open ? 'add' : 'delete'](id)); return d; };
  const sec = (id, t, st, ok, sub, ...k) => keep(id, el('details', { id: 'sec-' + id, className: 'set' }, el('summary', {}, el('span', { className: 'st' }, t, el('small', {}, sub)), el('span', { className: 'sg' + (ok ? ' ok' : '') }, st)), el('div', { className: 'in' }, ...k)));
  const more = (id, t, ...k) => keep(id, el('details', {}, el('summary', {}, t), ...k)), form = (b, fn, ...k) => { const x = el('form', {}, ...k); x.onsubmit = guard(b, fn); return x; }, go = t => el('button', { textContent: t }), row = (...k) => el('div', { className: 'btns' }, ...k), ol = (...L) => el('ol', { className: 'how' }, ...L.map(x => el('li', {}, ...[x].flat())));
  const cam = () => {
    const br = el('select', { id: 'c-brand' }, ...Object.entries(BR).map(([k, v]) => el('option', { value: k, selected: k === f.brand }, v[0]))), hint = P(BR[f.brand][1], 'note'), ip = inp('c-host', 'IP ของกล้องหรือเครื่องบันทึก', { value: f.host, placeholder: 'เช่น 192.168.1.20' }, 'ตัวเลข 4 ชุดคั่นด้วยจุด ถ้าไม่ทราบให้กดค้นหากล้อง'), ok = go('ต่อกล้อง'), hold = () => { f.brand = br.value; for (const k of ['host', 'user', 'ch']) f[k] = val('c-' + k); }; br.onchange = () => { hint.textContent = BR[br.value][1]; f.brand = br.value; };
    const list_ = el('div', { className: 'fnd' }), showFound = () => list_.replaceChildren(...(!found ? [] : found.length ? found.map(x => btn(x.ip + (x.name ? '  ' + x.name : ''), () => { $('c-host').value = f.host = x.ip; }, 'alt')) : [P('ไม่พบกล้องที่ตอบกลับ กล้องบางรุ่นปิดการค้นหาไว้หรืออยู่คนละวงเน็ต ให้ถาม IP จากช่างกล้อง')])); showFound();
    const raw = go('บันทึก'), wrap = (...k) => S.has.rtsp ? [more('chg', 'เปลี่ยนกล้องหรือรหัสผ่าน', ...k)] : k;
    return sec('cam', 'กล้องวงจรปิด', S.has.rtsp ? 'ต่อแล้ว' : 'ยังไม่ได้ต่อ', S.has.rtsp, 'ให้โปรแกรมเฝ้าชั้นและเตือนเมื่อของหายโดยไม่กดเบิก',
      S.has.rtsp ? row(btn('ทดสอบกล้อง', async () => { say('กำลังต่อกล้อง รอสักครู่'); const r = await fetch('/api/cam.jpg'); if (!r.ok) throw await r.json(); shot = URL.createObjectURL(await r.blob()); paint(); say('ต่อกล้องได้แล้ว'); }), el('a', { className: 'btn alt', href: '#shelf' }, 'ไปหน้ากล้อง'), clear('rtsp', 'ลบการเชื่อมต่อ')) : '', shot ? el('img', { className: 'shot1', src: shot, alt: 'ภาพจากกล้องวงจรปิด' }) : '',
      ...wrap(P('ข้อมูลเหล่านี้อยู่กับคนที่ติดตั้งกล้องหรือฝ่าย IT คัดลอกข้อความนี้ส่งไปถามได้เลย'), row(btn('คัดลอกข้อความไปถาม IT', async () => { try { await navigator.clipboard.writeText(ASK); } catch { throw E('คัดลอกไม่ได้ เลือกข้อความด้านล่างแล้วกด Ctrl+C'); } say('คัดลอกแล้ว วางใน LINE หรืออีเมลได้เลย'); }, 'alt')), more('ask', 'ดูข้อความ', el('pre', { className: 'lic' }, ASK)),
      form(ok, async () => { hold(); if (!f.host) throw E('ใส่ IP ของกล้องก่อน'); say('กำลังต่อกล้อง อาจใช้เวลาถึง 1 นาที'); clearTimeout(mt); const r = await Local.call('/api/cam-connect', { ...f, pass: $('c-pass').value }); shot = 'data:image/jpeg;base64,' + r.img; await save({}, 'ต่อกล้องได้แล้ว ไปหน้ากล้องเพื่อตั้งรูปชั้นและเริ่มเฝ้า'); },
        el('label', { htmlFor: 'c-brand' }, 'ยี่ห้อกล้อง'), el('small', {}, 'ดูที่ตัวกล้อง เครื่องบันทึก หรือแอปที่ใช้ดูกล้อง'), br, ip, row(btn('ค้นหากล้องในวงเน็ต', async () => { hold(); say('กำลังค้นหา'); found = (await Local.call('/api/cam-discover', {})).found; showFound(); say(found.length ? `พบ ${found.length} เครื่อง กดเลือกได้เลย` : 'ไม่พบกล้อง'); }, 'alt')), list_, hint, el('div', { className: 'flt' }, inp('c-user', 'ชื่อผู้ใช้ของกล้อง', { value: f.user }), inp('c-pass', 'รหัสผ่านของกล้อง', { type: 'password', autocomplete: 'new-password' })), inp('c-ch', 'กล้องช่องที่', { value: f.ch, type: 'number', min: 1, max: 64 }, 'กล้องตัวเดียวใส่ 1 ถ้าต่อผ่านเครื่องบันทึก ใส่เลขช่องที่เห็นบนจอ'), row(ok)),
      more('raw', 'มีที่อยู่ RTSP แบบเต็มอยู่แล้ว', form(raw, async () => { if (!val('rtsp')) throw E('ใส่ที่อยู่กล้องก่อน'); await save({ rtsp: val('rtsp') }, 'บันทึกแล้ว กดทดสอบกล้องเพื่อดูภาพ'); }, inp('rtsp', 'ที่อยู่ RTSP ของกล้อง', { type: 'password', placeholder: 'rtsp://ผู้ใช้:รหัสผ่าน@192.168.1.20:554/...' }), row(raw)))));
  };
  const friend = id => { const q = qrcode(0, 'M'); q.addData('https://line.me/R/ti/p/' + encodeURIComponent(id)); q.make(); return el('img', { src: q.createDataURL(5, 12), alt: 'QR เพิ่มเพื่อน ' + id, className: 'fq' }); };
  const line = () => {
    const ok = go('เชื่อมต่อ LINE'), to = go('บันทึกผู้รับ'), B = S.lineBot;
    return sec('line', 'แจ้งเตือนผ่าน LINE', S.has.line ? 'เชื่อมแล้ว' : 'ยังไม่ได้เชื่อม', S.has.line, 'ส่งเมื่อมีการเบิก รับเข้า หมึกใกล้หมด หรือของหาย เลือกได้',
      S.has.line ? el('div', {}, B ? P(`ส่งจาก OA ชื่อ ${B.name} (${B.id})`) : '', B && B.id ? el('div', {}, P('คนที่ต้องการรับแจ้งเตือน ให้สแกน QR นี้ด้วย LINE แล้วกดเพิ่มเพื่อน'), friend(B.id)) : '', row(btn('ส่งข้อความทดสอบ', async () => { await Local.call('/api/line-test', {}); say('ส่งแล้ว ตรวจใน LINE'); }), clear('line', 'ยกเลิกการเชื่อมต่อ')), S.lineLast ? P(`ล่าสุด ${when(S.lineLast.at)}: ${S.lineLast.msg}`, 'sub') : '',
        el('fieldset', { className: 'nf' }, el('legend', {}, 'แจ้งเมื่อ'), ...[['move', 'มีการเบิก รับเข้า หรือตรวจนับ'], ['low', 'หมึกเหลือถึงขั้นต่ำ หรือคาดว่าจะหมดก่อนของที่สั่งมาถึง'], ['ev', 'กล้องเห็นของเปลี่ยน แต่ไม่มีใครลงรายการใน 15 นาที'], ['miss', 'ยอดในระบบไม่ตรงกับที่กล้องนับ'], ['off', 'กล้องหยุดทำงาน']].map(([k, t]) => { const x = el('input', { type: 'checkbox', id: 'nf-' + k, checked: S.notify[k] }); x.onchange = guard(x, () => save({ notify: { [k]: x.checked } })); return el('label', { className: 'ck', htmlFor: x.id }, x, t); })), P('แต่ละเรื่องส่งครั้งเดียว ถ้าไม่มีอะไรเปลี่ยนจะไม่ส่ง แพ็กเกจฟรีของ LINE จำกัดจำนวนข้อความต่อเดือนและนับตามจำนวนผู้รับ ถ้าใกล้ครบให้ปิดข้อแรก', 'sub')) : '',
      more('lhow', S.has.line ? 'เปลี่ยน OA หรือโทเคน' : 'วิธีเชื่อม ทำครั้งเดียว ประมาณ 10 นาที', ol(['เปิด ', link('LINE Official Account Manager', 'https://manager.line.biz/'), ' เข้าด้วยบัญชี LINE แล้วสร้างบัญชีทางการ (ฟรี) เช่น ชื่อ "แจ้งเตือนสต็อกหมึก"'], 'ในบัญชีนั้น กดตั้งค่า เลือก Messaging API แล้วกดเปิดใช้งาน ถ้าถามเรื่อง Provider ให้ตั้งชื่ออะไรก็ได้', ['เปิด ', link('LINE Developers Console', 'https://developers.line.biz/console/'), ' เลือก Provider และ channel ที่เพิ่งสร้าง'], 'เปิดแท็บ Messaging API เลื่อนลงล่างสุด ที่หัวข้อ Channel access token (long-lived) กด Issue แล้วคัดลอกข้อความยาวที่ได้', 'วางในช่องด้านล่างแล้วกดเชื่อมต่อ'),
        P('อย่าส่งโทเคนนี้ให้คนอื่น เพราะใช้ส่งข้อความในชื่อ OA ของคุณได้', 'sub'), form(ok, async () => { S = await Local.call('/api/line-connect', { line: val('line') }); opened.delete('lhow'); paint(); say('เชื่อม LINE แล้ว สแกน QR เพื่อเพิ่มเพื่อน แล้วกดส่งข้อความทดสอบ'); }, inp('line', 'Channel access token', { type: 'password' }), row(ok))),
      S.has.line ? more('lto', 'ส่งเฉพาะบางคนหรือกลุ่ม (ไม่จำเป็น)', P('ปกติเว้นว่าง โปรแกรมจะส่งถึงทุกคนที่เป็นเพื่อนกับ OA ค่า Your user ID ของคุณอยู่ใน LINE Developers Console แท็บ Basic settings'), form(to, () => save({ lineTo: val('lineTo') }), inp('lineTo', 'User ID หรือ Group ID', { value: S.lineTo }), row(to))) : '');
  };
  const users = () => {
    if (!Local.info.local) return sec('users', 'บัญชีเข้าหลังบ้าน', `${S.users.length} บัญชี`, S.users.length, 'เข้าหลังบ้านจากมือถือหรือเครื่องอื่น', P('เพิ่ม ลบ หรือเปลี่ยนรหัสบัญชีได้ที่คอมเครื่องที่ติดตั้งโปรแกรมเท่านั้น'));
    const ok = go('บันทึกบัญชี'), role = el('select', { id: 'u-role' }, el('option', { value: 'view' }, 'ดูอย่างเดียว: ประวัติและรายงาน'), el('option', { value: 'admin' }, 'ผู้ดูแล: ทำได้ทุกอย่างรวมถึงตั้งค่า')), put = async (b, t) => { S = await Local.call('/api/users', b); paint(); say(t); };
    return sec('users', 'บัญชีเข้าหลังบ้าน', S.users.length ? `${S.users.length} บัญชี` : 'ยังไม่มี', S.users.length, 'ให้เข้าหลังบ้านจากมือถือหรือเครื่องอื่นได้ด้วยการล็อกอิน', P(`คนเบิกใช้ได้เลยโดยไม่ต้องล็อกอิน ส่วนประวัติ รายงาน กล้อง และตั้งค่า เปิด ${S.base || S.autoBase} แล้วกดเข้าสู่ระบบ ใช้ได้เฉพาะในวงเน็ตเดียวกัน`),
      ...S.users.map(x => el('div', { className: 'it' }, el('span', { className: 'chip', hidden: true }), el('span', {}, x.u, el('small', {}, x.role === 'admin' ? 'ผู้ดูแล' : 'ดูอย่างเดียว')), btn('ลบบัญชี', () => put({ u: x.u, del: true }, `ลบบัญชี ${x.u} แล้ว`), 'alt'))),
      form(ok, () => put({ u: val('u-name'), pass: $('u-pass').value, role: role.value }, 'บันทึกบัญชีแล้ว'), inp('u-name', 'ชื่อผู้ใช้', { maxLength: 30, required: true }, 'ใส่ชื่อเดิมเพื่อเปลี่ยนรหัสผ่านหรือสิทธิ์'), inp('u-pass', 'รหัสผ่าน', { type: 'password', autocomplete: 'new-password', minLength: 8, required: true }, 'อย่างน้อย 8 ตัว และอย่าใช้รหัสเดียวกับบัญชีอื่น'), el('label', { htmlFor: 'u-role' }, 'สิทธิ์'), role, row(ok)));
  };
  // ย้ายที่เก็บข้อมูลไปไดรฟ์อื่น
  const gb = n => n === null || n === undefined ? '-' : n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB', disk = () => {
    const D = S.place; if (!D) return ''; const low = D.free !== null && D.free < 2147483648, here = Local.info.local, box = el('div');
    const go2 = r => { const t = r.has ? 'ใช้ข้อมูลชุดนี้' : 'ย้ายข้อมูล'; box.replaceChildren(P(r.has ? `พบข้อมูลของโปรแกรมอยู่แล้วที่ ${r.dir} (แก้ไขล่าสุด ${when(r.at)}) ถ้าใช้ชุดนี้ ยอดและประวัติจะเปลี่ยนเป็นของชุดนั้น ข้อมูลที่ใช้อยู่ตอนนี้ยังอยู่ที่เดิม` : `จะย้าย ${gb(r.need)} ไปที่ ${r.dir} (ไดรฟ์นี้ว่าง ${gb(r.free)}) โปรแกรมจะปิดแล้วเปิดใหม่เอง ระหว่างนั้นมือถือจะเบิกไม่ได้ชั่วคราว`), row(btn(t, async () => {
      say(r.has ? 'กำลังเปลี่ยนที่เก็บข้อมูล' : 'กำลังย้ายข้อมูล อย่าปิดคอม'); await Local.call('/api/place', { dir: r.root, go: true, use: r.has }); box.replaceChildren(P('กำลังเปิดโปรแกรมใหม่ รอสักครู่')); for (let i = 0; i < 60; i++) { await sleep(1500); try { if ((await Local.call('/api/settings')).dir === r.dir) return location.reload(); } catch { } } throw E('โปรแกรมยังไม่เปิดใหม่ ลองเปิดจากไอคอนบนเดสก์ท็อป');
    }), btn('ยกเลิก', () => box.replaceChildren(), 'alt'))); };
    const del = D.old ? btn('ลบข้อมูลชุดเก่า', () => { del.hidden = true; const y = btn('ยืนยันลบชุดเก่า', async () => { S = await Local.call('/api/place', { drop: true }); paint(); say('ลบข้อมูลชุดเก่าแล้ว'); }); del.after(y); }, 'alt') : null;
    return sec('disk', 'ที่เก็บข้อมูล', low ? 'พื้นที่เหลือน้อย' : `ว่าง ${gb(D.free)}`, !low, 'เลือกไดรฟ์ที่ใช้เก็บยอด ประวัติ และภาพ', P(`ตอนนี้เก็บที่ ${D.dir} ใช้ไป ${gb(D.size)} ไดรฟ์นี้ว่าง ${gb(D.free)}`),
      D.old ? el('div', {}, P(`ข้อมูลชุดเก่ายังอยู่ที่ ${D.old.dir} (${gb(D.old.size)}) ตรวจว่ายอดและประวัติครบแล้วค่อยลบ เพื่อคืนพื้นที่`), here ? row(del) : '') : '',
      here ? el('div', {}, D.old ? '' : P('เลือกได้เฉพาะไดรฟ์ในเครื่องนี้ ไม่รองรับแฟลชไดรฟ์ ไดรฟ์เครือข่าย และโฟลเดอร์คลาวด์ บัญชี Windows อื่นในเครื่องนี้อาจเปิดดูโฟลเดอร์นอกไดรฟ์ C ได้'), D.old ? '' : row(btn('เลือกที่เก็บใหม่', async () => { const r = await Local.call('/api/place', { pick: true }); if (r.dir) { go2(r); box.scrollIntoView({ block: 'nearest' }); } }, 'alt')), box) : P('ย้ายได้ที่คอมเครื่องที่ติดตั้งโปรแกรมเท่านั้น'));
  };
  // ตามความคืบหน้าของการอัปเดต และโหลดหน้าใหม่เมื่อโปรแกรมเปิดเวอร์ชันใหม่แล้ว
  const um = el('p', { className: 'upmsg', ariaLive: 'polite' }), old = Local.info.version; let ft; const follow = () => {
    clearTimeout(ft); um.textContent = S.update ? S.update.msg : ''; if (cur !== 'settings' || !S.update || !S.update.busy) return;
    ft = setTimeout(async () => { try { const x = await (await fetch('/api/info')).json(); if (x.version !== old) return location.reload(); S.update = (await Local.call('/api/settings')).update; } catch { S.update = { msg: 'กำลังติดตั้ง โปรแกรมจะเปิดใหม่เองในประมาณ 1 นาที', busy: true }; } follow(); }, 1500);
  };
  const paint = () => {
    const y = scrollY, u = S.update, lt = el('pre', { className: 'lic' }), lic = more('lic', 'สิทธิ์การใช้งาน', lt), text = async () => { if (lic.open && !lt.textContent) lt.textContent = await (await fetch('/license.txt')).text(); }; lic.addEventListener('toggle', text);
    const file = el('input', { type: 'file', accept: '.json', hidden: true, id: 'imp' }); let wait = null; const yes = btn('แทนที่ข้อมูลเดิม', async () => { const r = await Local.call('/api/import', wait); say(`นำเข้าแล้ว ${r.n} รุ่น`); location.hash = 'stock'; }); yes.hidden = true;
    file.onchange = guard(file, async () => { const x = file.files[0]; file.value = ''; if (!x) return; try { wait = JSON.parse(await x.text()); } catch { throw E('ไฟล์นี้ไม่ใช่ไฟล์สำรองของโปรแกรม'); } if (list().length) { yes.hidden = false; say('มีข้อมูลเดิมอยู่ กดแทนที่ข้อมูลเดิมเพื่อยืนยัน'); } else yes.click(); });
    const auto = el('input', { type: 'checkbox', id: 'autoup', checked: S.autoUpdate }); auto.onchange = guard(auto, () => save({ autoUpdate: auto.checked })); const o = go('บันทึก'), b = go('บันทึก'), a = go('บันทึก'), pn = go('บันทึก');
    view.replaceChildren(el('h1', {}, 'ตั้งค่า'), P('เบิก รับเข้า พิมพ์ QR และออกรายงานใช้ได้เลยโดยไม่ต้องตั้งค่าอะไร ส่วนด้านล่างทำเพิ่มเมื่อพร้อม กดแต่ละหัวข้อเพื่อดูว่าต้องใช้อะไรและเอามาจากไหน'),
      el('h2', {}, 'การเชื่อมต่อ'), cam(), line(),
      sec('ai', 'นับด้วย Claude', S.has.claude ? 'ใส่ key แล้ว' : 'ไม่ใช้', S.has.claude, 'ไม่จำเป็น มีค่าใช้จ่าย การตรวจแบบเร็วใช้ได้ฟรีอยู่แล้ว', P('ช่วยนับจำนวนจากรูปได้ละเอียดขึ้น คิดเงินตามการใช้งานแยกจากแพ็กเกจ Claude และรูปช่องจะถูกส่งไปที่ Claude เมื่อกดนับ'), ol(['เปิด ', link('Claude Console', 'https://platform.claude.com/'), ' สมัครและเติมเงิน'], 'ไปที่ API keys กดสร้าง key แล้วคัดลอกมาวางด้านล่าง'), form(a, async () => { if (!val('claude')) throw E('ใส่ API key ก่อน'); await save({ claude: val('claude') }); }, inp('claude', 'Claude API key', { type: 'password', placeholder: S.has.claude ? 'บันทึกไว้แล้ว ใส่ใหม่เมื่อต้องการเปลี่ยน' : '' }), row(a, clear('claude', 'ลบ key')))),
      el('h2', {}, 'หน่วยงานและเครื่องนี้'), users(),
      sec('plan', 'คาดการณ์และสั่งซื้อ', `รอของ ${S.plan.lead} วัน`, 1, 'ใช้คำนวณว่าควรสั่งเมื่อไรและกี่กล่อง', P(`โปรแกรมดูการเบิกย้อนหลังไม่เกิน 90 วันแล้วเตือนให้สั่งก่อนหมึกหมด แต่ละรุ่นเริ่มคาดการณ์เมื่อมีประวัติอย่างน้อย ${Rules.PLAN.minDays} วันและเบิก ${Rules.PLAN.minOuts} ครั้ง ระหว่างนั้นเตือนตามขั้นต่ำเหมือนเดิม`), form(pn, () => save({ plan: { lead: +val('p-lead'), cover: +val('p-cover') } }), inp('p-lead', 'ตั้งแต่ขอซื้อจนได้ของใช้เวลากี่วัน', { type: 'number', min: 1, max: 365, required: true, value: S.plan.lead }, 'รวมเวลาเดินเรื่องและรอส่งของ'), inp('p-cover', 'สั่งครั้งหนึ่งให้พอใช้กี่วัน', { type: 'number', min: 7, max: 730, required: true, value: S.plan.cover }), row(pn))),
      sec('org', 'ชื่อหน่วยงานบนรายงาน', S.org ? 'ตั้งแล้ว' : 'ยังไม่ได้ตั้ง', S.org, S.org || 'พิมพ์เองได้ แสดงที่หัวรายงาน PDF', form(o, () => save({ org: val('org') }), inp('org', 'ชื่อหน่วยงานหรือแผนก', { value: S.org, maxLength: 200 }), row(o))),
      sec('base', 'ที่อยู่สำหรับมือถือและ QR', S.base ? 'กำหนดเอง' : 'อัตโนมัติ', 1, S.base || S.autoBase, P('มือถือที่ต่อ Wi-Fi วงเดียวกับคอมเปิดที่อยู่นี้ได้: ' + (S.base || S.autoBase)), P('โปรแกรมหาให้เอง ก่อนพิมพ์ป้าย QR ควรให้ฝ่าย IT ตั้ง IP ของคอมให้คงที่ เพราะถ้าเลขนี้เปลี่ยนต้องพิมพ์ป้ายใหม่'), form(b, () => save({ base: val('base') }), inp('base', 'กำหนดที่อยู่เอง (ปกติเว้นว่าง)', { value: S.base, placeholder: S.autoBase }), row(b))),
      sec('upd', 'อัปเดตโปรแกรม', S.autoUpdate ? 'อัตโนมัติ' : 'ปิดอยู่', S.autoUpdate, `เวอร์ชัน ${S.version}`, u ? '' : P('ยังไม่ได้เชื่อมกับ GitHub'), el('label', { className: 'ck', htmlFor: 'autoup' }, auto, ' อัปเดตอัตโนมัติ (ปิดไว้ถ้าต้องการกลับไปใช้เวอร์ชันเก่า)'), u ? P('กดแล้วโปรแกรมจะตรวจ ดาวน์โหลด และติดตั้งเวอร์ชันใหม่ให้เลย ระหว่างติดตั้งประมาณ 1 นาที มือถือจะเบิกไม่ได้ชั่วคราว') : '', u ? row(btn('อัปเดตทันที', async () => { S.update = await Local.call('/api/update', { now: true }); follow(); }), um) : ''),
      disk(),
      sec('bak', 'สำรองและนำเข้าข้อมูล', 'ทุกวัน', 1, 'โปรแกรมสำรองให้เอง และนำข้อมูลจากไฟล์สำรองกลับมาได้', P('ไฟล์สำรองไม่รวมภาพคนที่มาหยิบหมึก'), P(`ไฟล์สำรองประจำวันอยู่ที่ ${S.dir}`), row(btn('บันทึกไฟล์สำรอง', async () => saveFile('stock-backup.json', JSON.stringify(await Local.call('/api/export')))), btn('นำเข้าไฟล์สำรอง', () => file.click(), 'alt'), file, yes)),
      lic); scrollTo(0, y); text(); follow();
  };
  view.replaceChildren(el('h1', {}, 'ตั้งค่า')); Local.call('/api/settings').then(x => { S = x; if (cur === 'settings') paint(); }, e => say(why(e), 1)); return () => { };
};

let upd = null;
function show() {
  if (!items) return; const h = location.hash.slice(1), code = h.startsWith('ink-') ? h.slice(4) : null, go = code ? 'ink' : V[h] && h !== 'ink' ? h : 'stock', v = (NEED[go] || 0) > level() || (go === 'login' && !level()) ? 'login' : go === 'login' ? 'stock' : go;
  if (cur === 'shelf' && v !== 'shelf') stopCam(); if (cur !== v) cam.quad = cam.counts = null; cur = v; document.querySelectorAll('nav a').forEach(a => a.hash === '#' + (v === 'login' && go !== 'login' ? go : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); upd = V[v](code); badge(); scrollTo(0, 0);
}
const badge = () => { const n = missing().length + alerts().length; $('na').hidden = !n; $('na').textContent = n; };
const refresh = () => { if (!items) return; if (!cur) show(); else { upd && upd(); badge(); } };
addEventListener('hashchange', () => { draft = pre || {}; pre = null; show(); }); addEventListener('pagehide', stopCam);
async function start() {
  for (; ;) { try { await Local.load(); break; } catch (e) { say(why(e), 1); await sleep(3000); } }
  db = await claude.use('db'); document.querySelectorAll('nav a').forEach(a => a.hidden = a.hash === '#login' ? level() > 0 : (NEED[a.hash.slice(1)] || 0) > level()); $('out').hidden = !Local.info.user; $('out').title = Local.info.user; $('out').onclick = async () => { try { await Local.call('/api/logout', {}); } finally { location.hash = 'stock'; location.reload(); } };
  const t = setTimeout(() => say('ยังเชื่อมต่อข้อมูลไม่ได้ กำลังลองต่อ', 1), 10000), dead = e => { clearTimeout(t); say(why(e), 1); }; let gotI, gotS;
  const go = () => { if (!gotI || !gotS) return; const first = !cur; if (first && Local.watch) location.hash = 'shelf'; refresh(); if (first && Local.watch && wat) watcher(); };
  db.collection('items').onSnapshot(s => { if (!s.metadata.fromCache) clearTimeout(t); else if (s.empty) return; items = Object.assign(Object.create(null), Object.fromEntries(s.docs.filter(d => d.data().name).map(d => [d.id, { ...d.data(), code: d.id }]))); gotI = 1; go(); }, dead);
  if (!admin()) gotS = 1; else db.collection('events').onSnapshot(s => { events = s.docs.map(d => ({ ...d.data(), id: d.id })).filter(e => Array.isArray(e.ch)); if (cur) refresh(); }, () => { }); if (admin()) setInterval(() => { if (!cur) return; badge(); if (cur === 'stock' || cur === 'shelf') refresh(); }, 60000);
  if (admin()) db.collection('shelf').onSnapshot(s => { if (s.metadata.fromCache && s.empty) return; const m = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); shelf = m; pull(); wat = m.watch || null; gotS = 1; go(); chkNew(); }, dead);
}
start();
}
