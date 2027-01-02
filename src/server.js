// เว็บเซิร์ฟเวอร์ในวงเน็ตภายใน: คอมเครื่องที่ติดตั้งเป็นผู้ดูแล เครื่องอื่นเบิกและรับเข้าได้เลย ส่วนหลังบ้านต้องล็อกอิน
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { fail } = require('./store.js'), { okUrl, find, discover } = require('./camera.js'), line = require('./line.js'), { count } = require('./count.js'), report = require('./report.js'), Rules = require('../web/rules.js'), { Auth, KEEP } = require('./auth.js'), { Ptz } = require('./ptz.js'), visits = require('./visits.js'), { Checks } = require('./checks.js');
const WEB = path.join(__dirname, '..', 'web'), MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', png: 'image/png' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SECRETS = ['rtsp', 'line', 'claude', 'onvif'];
function lanIp() {
  const L = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.filter(x => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254.')).map(x => ({ ip: x.address, s: (/vethernet|virtual|vmware|wsl|docker|hyper-v|vpn|tun|tap/i.test(n) ? 10 : 0) + (/^192\.168\./.test(x.address) ? 0 : 1) }))); L.sort((a, b) => a.s - b.s); return L.length ? L[0].ip : '127.0.0.1';
}
function createServer({ store, camera, port, version = 'dev', seal = x => x, unseal = x => x, updater = null, license = '', pdf = null, place = null, drive = null, ptz = new Ptz() }) {
  const cfg = () => { const c = store.kv('cfg') || {}, o = { ...c }; for (const k of SECRETS) if (c[k]) try { o[k] = unseal(c[k]); } catch { o[k] = ''; } return o; };
  const base = () => cfg().base || `http://${lanIp()}:${srv.address() ? srv.address().port : port}`;
  const loop = a => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  const clients = new Set(); store.on('change', c => clients.forEach(r => r.write(`data: ${c}\n\n`)));
  let today = new Date().toDateString(); const beat = setInterval(() => { clients.forEach(r => r.write(': \n\n')); const d = new Date().toDateString(); if (d !== today) { today = d; store.emit('change', 'items', 'items'); } /* ขึ้นวันใหม่ คำนวณวันที่จะหมดใหม่ในหน้าที่เปิดค้างไว้ */ }, 25000); beat.unref();
  const state = { lastUse: 0 }, plan = () => { const { lead, cover } = { ...Rules.PLAN, ...cfg().plan }; return { lead, cover }; };
  const hostOk = h => { let n; try { n = new URL('http://' + h).hostname.toLowerCase(); } catch { return false; } return n === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(n) || n === '[::1]' || n === os.hostname().toLowerCase() || (cfg().base && n === new URL(cfg().base).hostname.toLowerCase()); };
  const auth = new Auth(store), body = (req, max = 60e6) => new Promise((ok, no) => { const p = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { no(fail('too_big', 'ไฟล์ใหญ่เกินไป', 413)); req.destroy(); } else p.push(d); }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(p).toString())); } catch { no(fail('invalid_argument', 'ข้อมูลไม่ถูกต้อง')); } }); req.on('error', no); });
  const settings = () => { const c = cfg(); return { has: Object.fromEntries(SECRETS.map(k => [k, !!c[k]])), lineTo: c.lineTo || '', notify: { ...line.ON, ...c.notify }, base: c.base || '', org: c.org || '', lineBot: c.line ? store.kv('lineBot') : null, autoBase: `http://${lanIp()}:${port}`, plan: plan(), autoUpdate: c.autoUpdate !== false, lineLast: store.kv('lineLast'), update: updater ? updater.state() : null, version, dir: store.dir, place: place ? place.info() : null, drive: drive ? drive.state() : null, users: auth.list() }; };
  const turner = { id: '', until: 0, dead: '' }; let finding = false; const doc = u => { const q = k => u.searchParams.get(k) || '', kind = ['stock', 'dept'].includes(q('kind')) ? q('kind') : 'history'; return report.html({ kind, items: store.col('items'), archive: store.col('archive'), from: q('from'), to: q('to'), org: cfg().org, plan: plan() }); };
  const turnUrl = o => { const c = cfg(); if (!c.rtsp) throw fail('camera', 'ต่อกล้องวงจรปิดก่อน'); const a = o || c.onvif; if (!a) return c.rtsp; return c.rtsp.replace(/^(rtsps?:\/\/)(?:[^/]*@)?/i, (_, p) => `${p}${a}@`); }; // รหัส ONVIF แยกจากรหัสดูภาพได้
  const need = w => w.u ? fail('forbidden', 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้', 403) : fail('login', 'เข้าสู่ระบบก่อน', 403);
  // ชื่อแผนกที่เคยใช้ตั้งแต่ 2 ครั้ง ช่วยให้คนเบิกเลือกชื่อเดิมแทนการพิมพ์ต่างกัน
  const usual = () => Rules.depts(Object.entries(store.col('items')).flatMap(([code, i]) => (i.log || []).map(m => ({ ...m, code }))), {}).filter(d => d.times > 1 && d.name !== 'ไม่ระบุ').sort((a, b) => b.times - a.times).slice(0, 40).map(d => d.name);
  const checks = new Checks(store), note = (p, op, pic) => { try { checks.note(p, op, pic); } catch (e) { console.error('checks', e.message); } }; // จดประวัติไม่ได้ต้องไม่ทำให้การตรวจล้ม
  const api = {
    'GET /api/info': (_, w) => ({ admin: w.lv > 1, view: w.lv > 0, local: w.local, user: w.u, base: base(), version, rtsp: !!cfg().rtsp, claude: !!cfg().claude, depts: usual() }),
    'GET /api/docs': (u, w) => {
      const c = u.searchParams.get('c'); if (!/^(items|archive|examples|events|shelf|visits)$/.test(c)) throw fail('invalid_argument'); if (w.lv < (c === 'items' ? 0 : c === 'archive' ? 1 : 2)) throw need(w);
      const docs = store.col(c); if (c === 'items') { const n = Date.now(), p = plan(); for (const k in docs) docs[k].fc = Rules.forecast(docs[k], n, p); const F = store.photos(); for (const k in docs) docs[k].pic = F[k] || 0; } if (c === 'items' && !w.lv) for (const k in docs) { const { code, name, color, qty, min, cap, fc, pic } = docs[k]; docs[k] = { code, name, color, qty, min, cap, fc, pic }; } return { docs }; // ไม่ส่งชื่อผู้เบิกให้คนที่ไม่ได้ล็อกอิน
    },
    'GET /api/checks': (u, w) => { if (!w.lv) throw need(w); const n = k => { const v = u.searchParams.get(k); return v ? +v : NaN; }; return { rows: checks.list(n('from'), n('to')) }; },
    'ADMIN GET /api/check': u => { const r = checks.pic(+u.searchParams.get('at'), u.searchParams.get('view') || ''); if (!r) throw fail('not_found', 'รูปนี้ถูกลบไปแล้ว', 404); return r; },
    'ADMIN POST /api/checks-clear': async () => { checks.purge(Infinity); if (drive) await drive.cleared(); return {}; },
    'POST /api/move': (_, __, b) => ({ b: store.move(b) }),
    'ADMIN POST /api/db': (_, __, b) => {
      const { op, path: p, data } = b; if (op === 'get') return { data: store.get(p) }; if (op === 'set') { if (data && /^items\//.test(p)) store.item(data, true); let pic; if (data && /^shelf\/last/.test(p)) { pic = data.pic; delete data.pic; } /* รูปคมชัดเก็บเป็นไฟล์ในประวัติ ไม่ค้างในฐานข้อมูล */ store.set(p, data); note(p, op, pic); } else if (op === 'update') { store.update(p, data); note(p, op); } else if (op === 'delete') store.delete(p); else if (op === 'acquire') return { acquired: store.acquire(store.check(p), String(b.holder), b.ttlMs) }; else throw fail('invalid_argument'); return {};
    },
    'LOCAL POST /api/place': async (_, __, b) => {
      if (!place) throw fail('place', 'เวอร์ชันนี้ย้ายที่เก็บข้อมูลไม่ได้'); if (b.drop) { place.drop(); return settings(); } if (b.go) return { to: await place.move(b.dir, { use: b.use === true }) };
      const d = b.pick ? await place.pick() : b.dir; return d ? place.check(d) : {};
    },
    'LOCAL GET /api/drive': () => drive ? drive.state() : {},
    'LOCAL POST /api/drive': async (_, __, b) => {
      if (!drive) throw fail('drive', 'เวอร์ชันนี้เชื่อม Google Drive ไม่ได้'); if (b.off) return drive.off(); if (b.sync) return drive.sync(); if (b.use) return drive.choose(b.use);
      const d = b.pick ? await drive.pick() : b.dir; return d ? drive.connect(d) : drive.state();
    },
    'LOCAL POST /api/users': async (_, __, b) => { if (b.del) auth.remove(b.u); else await auth.save(b.u, b.pass, b.role); return settings(); },
    'ADMIN GET /api/settings': settings,
    'ADMIN POST /api/settings': (_, __, b) => {
      const c = store.kv('cfg') || {}; if (typeof b.rtsp === 'string' && b.rtsp && !okUrl(b.rtsp.trim())) throw fail('invalid_argument', 'ที่อยู่กล้องต้องขึ้นต้นด้วย rtsp://'); if (typeof b.base === 'string' && b.base && !(/^http:\/\/[A-Za-z0-9][\w.-]*(:\d+)?$/.test(b.base.trim()) && URL.canParse(b.base.trim()))) throw fail('invalid_argument', 'ที่อยู่ต้องเป็นแบบ http://192.168.1.50:8321'); if (b.lineTo && !/^[UCR][0-9a-f]{32}$/.test(String(b.lineTo).trim())) throw fail('invalid_argument', 'User ID หรือ Group ID ไม่ถูกต้อง ถ้าไม่แน่ใจให้เว้นว่าง');
      if (typeof b.rtsp === 'string') b = { ...b, onvif: '' }; for (const k of SECRETS) if (typeof b[k] === 'string') c[k] = b[k].trim() ? seal(b[k].trim()) : ''; for (const k of ['lineTo', 'base', 'org']) if (typeof b[k] === 'string') c[k] = b[k].trim().slice(0, 200); if (typeof b.line === 'string') store.kv('lineBot', null); const was = { ...line.ON, ...c.notify }; if (b.notify && typeof b.notify === 'object') c.notify = Object.fromEntries(Object.keys(line.ON).map(k => [k, typeof b.notify[k] === 'boolean' ? b.notify[k] : was[k]])); if (b.line || (!was.move && c.notify && c.notify.move)) store.kv('moveSince', Date.now()); /* ไม่ส่งรายการเก่าย้อนหลัง */ if (b.plan && typeof b.plan === 'object') { const { lead, cover } = b.plan; if (![lead, cover].every(Number.isInteger) || lead < 1 || lead > 365 || cover < 7 || cover > 730) throw fail('invalid_argument', 'ใส่วันรอของ 1 ถึง 365 วัน และจำนวนวันที่ให้พอใช้ 7 ถึง 730 วัน'); c.plan = { lead, cover }; } if (typeof b.autoUpdate === 'boolean') c.autoUpdate = b.autoUpdate; store.kv('cfg', c); if (b.plan) store.emit('change', 'items', 'items'); camera.use(cfg().rtsp || ''); if (b.line || typeof b.lineTo === 'string') notifier.wait = 0; return settings();
    },
    'ADMIN POST /api/line-connect': async (_, __, b) => { const t = String(b.line || '').trim(); if (!t) throw fail('invalid_argument', 'วาง Channel access token ก่อน'); let i; try { i = await line.botInfo(t); } catch (e) { throw fail('line', e.message); } api['ADMIN POST /api/settings'](_, __, { line: t }); store.kv('lineBot', i); return settings(); },
    'ADMIN POST /api/cam-discover': async () => ({ found: await discover() }),
    'ADMIN POST /api/ptz': async (_, me, b) => { // หมุนกล้อง: ห้ามขณะเฝ้าชั้น เพราะภาพเลื่อนแล้วจะเตือนผิด ยกเว้นตัวเฝ้าหมุนเองตามรอบ
      const u = turnUrl(), w = store.get('shelf/watch'), id = v => typeof v === 'string' && v.length <= 80 ? v : ''; if ((b.dir || b.save || b.del || ((b.go || b.nudge) && !(b.tour && me.local))) && w && w.on) throw fail('watching', 'กำลังเฝ้าชั้นอยู่ กดหยุดเฝ้าก่อนจึงหมุนกล้องได้', 409);
      // กล้องมีตัวเดียว ให้ทีละหน้าจอสั่งหมุน และปุ่มหยุดยกเลิกงานที่ค้างของทุกหน้าจอ
      const job = id(b.by), n = Date.now(); if (b.save && n < turner.until) throw fail('busy', 'กล้องกำลังหมุนอยู่ รอสักครู่', 409); if (b.stop) { if (b.all) turner.dead = turner.id; if (b.all || turner.id === job) turner.until = 0; } else if (b.dir || b.go || b.nudge) { if (job && turner.dead === job) throw fail('stopped', 'หยุดหมุนแล้ว', 409); if (turner.id !== job && n < turner.until) throw fail('busy', 'กล้องกำลังหมุนตามคำสั่งจากอีกหน้าจอ รอสักครู่ หรือกดหยุดก่อน', 409); turner.id = job; turner.until = n + (b.dir ? 1500 : 15000); }
      try { if (b.stop) { if (b.all || !job || turner.id === job) await ptz.stop(); } else if (b.save) return { pos: await ptz.save(u, 'StockReady ' + String(b.save).slice(0, 20), id(b.old)) }; else if (b.go) await ptz.go(u, { p: id(b.go.p), x: b.go.x, y: b.go.y }); else if (b.nudge) await ptz.nudge(u, String(b.nudge), b.ms); else if (b.del) await ptz.forget(u, id(b.del)); else if (b.dir) await ptz.move(u, String(b.dir)); else await ptz.probe(u, !!b.again); return {}; } catch (e) { throw fail(e.login ? 'ptz_login' : 'ptz', e.message, 503); }
    },
    'ADMIN POST /api/ptz-login': async (_, __, b) => { const user = String(b.user || '').trim(), pass = String(b.pass || '').trim(); if (!user || !pass) throw fail('invalid_argument', 'ใส่ชื่อผู้ใช้และรหัสผ่าน'); const a = encodeURIComponent(user) + ':' + encodeURIComponent(pass); try { await ptz.probe(turnUrl(a), true); } catch (e) { if (e.status) throw e; throw fail(e.login ? 'ptz_login' : 'ptz', e.message, 503); } api['ADMIN POST /api/settings'](_, __, { onvif: a }); return {}; },
    'ADMIN POST /api/cam-connect': async (_, __, b) => { if (finding) throw fail('busy', 'กำลังต่อกล้องอยู่ รอสักครู่', 409); finding = true; try { const r = await find(camera.bin, b); api['ADMIN POST /api/settings'](_, __, { rtsp: r.url }); return { img: r.frame.toString('base64') }; } catch (e) { throw e.status ? e : fail('camera', e.message, 503); } finally { finding = false; } },
    'ADMIN POST /api/line-test': async () => { const c = cfg(); if (!c.line) throw fail('invalid_argument', 'ใส่ Channel access token ก่อน'); try { await line.send(c.line, c.lineTo, 'ทดสอบแจ้งเตือนจากโปรแกรมสต็อก'); } catch (e) { throw fail('line', e.message); } store.kv('lineLast', { at: Date.now(), ok: true, msg: 'ส่งข้อความทดสอบสำเร็จ' }); return {}; },
    'ADMIN POST /api/count': async (_, __, b) => { const k = cfg().claude; if (!k) throw fail('ai', 'ยังไม่ได้ใส่ Claude API key ในหน้าตั้งค่า ใช้ตรวจแบบเร็วแทนได้'); if (typeof b.prompt !== 'string' || !Array.isArray(b.images) || !b.images.length || b.images.length > 8) throw fail('invalid_argument'); return { data: await count(k, b.prompt, b.images) }; },
    'ADMIN POST /api/visit': (_, __, b) => visits.save(store, b),
    'ADMIN GET /api/export': () => store.dump(),
    'ADMIN POST /api/import': (_, __, b) => ({ n: store.load(b) }),
    'ADMIN POST /api/update': async (_, __, b) => { if (!updater) throw fail('update', 'เวอร์ชันนี้ยังไม่ได้เชื่อมกับ GitHub'); if (b.now) updater.now(); else await updater.check(); return updater.state(); }
  };
  const srv = http.createServer(async (req, res) => {
    const json = (s, o) => { res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
    res.setHeader('content-security-policy', CSP); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer');
    try {
      if (!hostOk(req.headers.host || '')) throw fail('forbidden', 'ที่อยู่ไม่ถูกต้อง', 403); const u = new URL(req.url, 'http://x'), local = loop(req.socket.remoteAddress), me = local ? null : auth.who(req), w = { local, u: me ? me.u : '', lv: local || (me && me.role === 'admin') ? 2 : me ? 1 : 0 }, p = u.pathname;
      if (p.startsWith('/api/')) {
        const from = req.headers['sec-fetch-site']; if (from && from !== 'same-origin' && from !== 'none') throw fail('forbidden', '', 403);
        if (p === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(': \n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return; }
        if (p === '/api/cam.jpg' && req.method === 'GET') { if (w.lv < 2) throw need(w); let f; try { f = await camera.read(); } catch (e) { throw fail('camera', e.message, 503); } res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }); return res.end(f); }
        if (p === '/api/item.jpg' && req.method === 'GET') { const d = store.get('pics/' + u.searchParams.get('c')); if (!d) throw fail('not_found', '', 404); res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000' }); return res.end(Buffer.from(d.img.split(',')[1], 'base64')); }
        if (p === '/api/visit.jpg' && req.method === 'GET') { if (w.lv < 2) throw need(w); const f = visits.file(store, u.searchParams.get('id')); let d; try { d = await fs.promises.readFile(f); } catch { throw fail('not_found', 'ภาพนี้ถูกลบไปแล้ว', 404); } res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }); return res.end(d); }
        if (p === '/api/check-export' && req.method === 'GET') { if (w.lv < 2) throw need(w); const z = await checks.pack(); if (!z) throw fail('not_found', 'ยังไม่มีรูปให้ส่งออก กดตรวจแบบเร็วหรือเริ่มเฝ้าชั้นก่อน', 404); res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'no-store', 'x-count': z.n }); return res.end(z.data); }
        if (p === '/api/report.pdf' && req.method === 'GET') { if (!w.lv) throw need(w); doc(u); if (!pdf) throw fail('pdf', 'สร้าง PDF ไม่ได้ในเวอร์ชันนี้', 501); let f; try { f = await pdf('report' + u.search); } catch (e) { console.error('pdf', e.message); throw fail('pdf', 'สร้าง PDF ไม่สำเร็จ ลองใหม่อีกครั้ง', 500); } res.writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store' }); return res.end(f); }
        const k = req.method + ' ' + p, h = api[k] || (api['ADMIN ' + k] && (w.lv > 1 ? api['ADMIN ' + k] : () => { throw need(w); })) || (api['LOCAL ' + k] && (local ? api['LOCAL ' + k] : () => { throw fail('forbidden', 'ทำรายการนี้ได้ที่คอมเครื่องที่ติดตั้งโปรแกรมเท่านั้น', 403); })), io = k === 'POST /api/login' || k === 'POST /api/logout'; if (!h && !io) throw fail('not_found', '', 404); let b;
        if (req.method === 'POST') { if (!/^application\/json/.test(req.headers['content-type'] || '') || (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) throw fail('forbidden', '', 403); b = await body(req, w.lv > 1 ? 60e6 : 1e5); if (!b || typeof b !== 'object') throw fail('invalid_argument'); if (!req.headers['x-watch']) state.lastUse = Date.now(); }
        if (io) { const ck = (v, age) => res.setHeader('set-cookie', `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`); if (p === '/api/login') ck(await auth.login(req.socket.remoteAddress, b.u, b.pass), KEEP / 1000); else { auth.logout(req); ck('', 0); } return json(200, {}); }
        if (api['ADMIN ' + k] && w.lv < 2) throw need(w); return json(200, await h(u, w, b));
      }
      if (req.method !== 'GET') throw fail('not_found', '', 404); if (p === '/license.txt') { res.writeHead(200, { 'content-type': MIME.txt }); return res.end(license); }
      if (p === '/report') { if (!w.lv) throw need(w); const h = doc(u); res.writeHead(200, { 'content-type': MIME.html, 'cache-control': 'no-store' }); return res.end(h); }
      const f = path.join(WEB, p === '/' ? 'index.html' : path.normalize(p)); if (!f.startsWith(WEB + path.sep)) throw fail('not_found', '', 404); let d; try { d = await fs.promises.readFile(f); } catch { throw fail('not_found', '', 404); }
      res.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(d);
    } catch (e) { if (!e.status) console.error(e.message); if (!res.headersSent) json(e.status || 500, { code: e.code || 'error', th: e.th || undefined }); else res.end(); }
  });
  const tidy = () => { try { visits.purge(store); } catch (e) { console.error('visits', e.message); } try { checks.purge(); } catch (e) { console.error('checks', e.message); } }; tidy(); const tidyT = setInterval(tidy, 60000); tidyT.unref();
  const notifier = new line.Notifier(store, cfg); camera.use(cfg().rtsp || '');
  return { srv, cfg, base, state, notifier, listen: () => new Promise((ok, no) => { srv.once('error', no); srv.listen(port, '0.0.0.0', () => { notifier.start(); ok(srv.address().port); }); }), close: () => { clearInterval(beat); clearInterval(tidyT); notifier.stop(); ptz.stop().catch(() => { }); camera.stop(); clients.forEach(r => r.end()); srv.close(); srv.closeAllConnections(); } };
}
module.exports = { createServer, lanIp };
