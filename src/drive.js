// ซิงก์ข้อมูลผ่านโฟลเดอร์ Google Drive ของแอป Google Drive สำหรับคอมพิวเตอร์ ใช้ต่อที่เครื่องอื่นได้
// หลักการ: ฐานข้อมูลจริงอยู่ในเครื่องเสมอ ใน Drive มีแต่สำเนาที่เขียนเป็นไฟล์ใหม่ทุกครั้ง จึงไม่มีไฟล์ที่ถูกเขียนทับขณะ Drive กำลังส่ง
// แต่ละไฟล์จำว่าต่อมาจากไฟล์ไหน ถ้าสองเครื่องแก้คนละทางจะหยุดให้คนเลือก ไม่ทับกันเอง
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), { promisify } = require('util'), { createHash, randomBytes } = require('crypto'), { fail } = require('./store.js');
const zip = promisify(zlib.gzip), unzip = promisify(zlib.gunzip), P = fs.promises, V = 1, DAY = 864e5, KEEP = 20, KEEPDAYS = 14;
const FILE = /^stockready-(\d{8})-([0-9a-f]{12})\.json\.gz$/, CHECK = /^stockready-checks-(\d{8})-([0-9a-f]{12})\.json\.gz$/;
const OWN = p => /^(visits\/|shelf\/(last|watch|turn))/.test(p), CFG = ['org', 'plan', 'notify']; // ของเฉพาะเครื่อง ไม่ขึ้น Drive และไม่ถูกแทนที่
const ROOTS = ['My Drive', 'ไดรฟ์ของฉัน'], LOOKS = /(my drive|ไดรฟ์ของฉัน|google ?drive|googledrive|shared drives|ไดรฟ์ที่แชร์|shortcut-targets-by-id)/i;
const inside = (p, d) => { const r = path.relative(d, p); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
const hash = o => createHash('sha256').update(JSON.stringify([Object.keys(o.docs).sort().map(k => [k, o.docs[k]]), CFG.map(k => o.cfg[k] ?? null)])).digest('hex');
const pad = (n, w) => String(n).padStart(w, '0'), dayOf = t => { const d = new Date(t); return `${d.getFullYear()}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}`; };
// โฟลเดอร์หลักของ Google Drive ในเครื่องนี้ ใช้เปิดหน้าต่างเลือกให้ตรงที่
function findRoot() { const L = process.platform === 'win32' ? [...'GHIJKLMNOPQRSTUVWXYZDEF'].map(c => c + ':\\') : []; for (const d of [...L, os.homedir()]) for (const n of ROOTS) { const p = path.join(d, n); try { if (fs.statSync(p).isDirectory()) return p; } catch { } } return null; }

class Drive {
  constructor(store, { app = null, pc = os.hostname(), gap = 60000 } = {}) {
    this.s = store; this.app = app; this.pc = pc; this.gap = gap; this.busy = false; this.ask = null; this.msg = ''; this.bad = false; this.dirty = true; this.pushed = 0; this.checked = 0; this.seen = {}; this.again = false;
    this.on = c => { if (c === 'checks') return; this.dirty = true; clearTimeout(this.d); this.d = setTimeout(() => this.tick(), 15000); this.d.unref(); }; store.on('change', this.on);
  }
  start(ms = 30000) { this.t = setInterval(() => this.tick(), ms); this.t.unref(); this.tick(); }
  stop() { this.dead = true; clearInterval(this.t); clearTimeout(this.d); this.s.off('change', this.on); }
  get st() { return this.s.kv('drive') || {}; }
  set st(v) { this.s.kv('drive', v); }
  state() { const s = this.st; return { dir: s.dir || '', at: s.at || 0, msg: this.msg, bad: this.bad, busy: this.busy, ask: this.ask, pc: this.pc }; }
  // ข้อมูลของเครื่องนี้ในรูปแบบที่ขึ้น Drive ไม่มีรหัสผ่าน โทเคน บัญชีผู้ใช้ และภาพคน
  mine() { const d = this.s.dump(), c = this.s.kv('cfg') || {}; for (const p of Object.keys(d.docs)) if (OWN(p)) delete d.docs[p]; return { docs: d.docs, cfg: Object.fromEntries(CFG.filter(k => c[k] !== undefined).map(k => [k, c[k]])) }; }
  empty(m) { return !Object.keys(m.docs).some(p => p.startsWith('items/')); }
  async check(dir) {
    const no = t => { throw fail('drive', t); }; if (typeof dir !== 'string' || !path.isAbsolute(dir) || dir.length > 220) no('เลือกโฟลเดอร์ไม่ถูกต้อง'); dir = path.resolve(dir);
    if (dir === path.parse(dir).root || ROOTS.includes(path.basename(dir))) no('สร้างโฟลเดอร์ใหม่ใน Google Drive ก่อน แล้วเลือกโฟลเดอร์นั้น'); if (inside(dir, this.s.dir) || inside(this.s.dir, dir) || (this.app && inside(dir, this.app))) no('เลือกโฟลเดอร์ของโปรแกรมไม่ได้ เลือกโฟลเดอร์ใน Google Drive');
    try { if (!(await P.stat(dir)).isDirectory()) throw 0; } catch { no('ไม่พบโฟลเดอร์นี้ ดูว่าแอป Google Drive เปิดอยู่'); } const t = path.join(dir, `.stockready-${process.pid}.tmp`); try { await P.writeFile(t, 'x'); await P.unlink(t); } catch { no('เขียนไฟล์ในโฟลเดอร์นี้ไม่ได้ ถ้าเป็นโฟลเดอร์ที่คนอื่นแชร์ ต้องได้สิทธิ์เอดิเตอร์'); } return dir;
  }
  async connect(dir) { dir = await this.check(dir); await this.idle(); const was = this.st; if (was.dir && was.dir !== dir && !this.ask) await this.tick(true); /* ส่งรายการล่าสุดไป Drive เดิมก่อนเปลี่ยน */ await this.idle(); this.st = { dir, pc: was.pc || randomBytes(6).toString('hex'), ...(was.used ? { used: 1, wait: 1 } : {}) }; this.reset(); await this.tick(true); return { ...this.state(), odd: !LOOKS.test(dir) }; }
  async off() { await this.idle(); this.st = { pc: this.st.pc, used: this.st.used }; this.reset(); return this.state(); }
  reset() { this.ask = null; this.msg = ''; this.bad = false; this.dirty = true; this.pushed = this.checked = 0; this.seen = {}; }
  async idle() { for (let i = 0; this.busy; i++) { if (i > 100) throw fail('busy', 'กำลังซิงก์อยู่ รอสักครู่แล้วลองใหม่', 409); await new Promise(r => setTimeout(r, 100)); } }
  async choose(w) { if (!['drive', 'mine', 'empty'].includes(w)) throw fail('invalid_argument'); await this.idle(); if (!this.ask) throw fail('drive', 'ข้อมูลตรงกันแล้ว ไม่ต้องเลือก'); await this.tick(true, { w, id: this.ask.id }); return this.state(); }
  async sync() { await this.idle(); await this.tick(true); return this.state(); }

  async tick(force = false, pick = null) {
    const dir = this.st.dir; if (!dir || this.dead) return; if (this.busy) { this.again = true; return; } this.busy = true; const say = (m, bad = false) => { this.msg = m; this.bad = bad; };
    try { await this.run(dir, force, pick, say); } catch (e) {
      if (this.dead) return; if (!e.th) console.error('drive', e.code || e.message);
      say(e.th || (e.code === 'ENOSPC' || e.code === 'EDQUOT' ? 'พื้นที่ใน Google Drive หรือในเครื่องเต็ม' : 'ซิงก์ไม่สำเร็จ จะลองใหม่เอง ข้อมูลในเครื่องยังใช้ได้ตามปกติ'), true);
    } finally { this.busy = false; if (this.again && !this.dead) { this.again = false; clearTimeout(this.d); this.d = setTimeout(() => this.tick(), 15000); this.d.unref(); } }
  }
  async run(dir, force, pick, say) {
    let names; try { names = await P.readdir(dir); } catch { throw fail('drive', 'ไม่พบโฟลเดอร์ ดูว่าแอป Google Drive เปิดและล็อกอินอยู่ ข้อมูลในเครื่องยังใช้ได้ตามปกติ'); }
    const L = names.filter(f => FILE.test(f)).sort(), st = this.st, done = () => { this.ask = null; say(''); };
    let head = null, D = null; for (const f of [...L].reverse()) {
      const [, seq, id] = FILE.exec(f); if (id === st.id) { head = { seq: +seq, id }; break; }
      try { D = JSON.parse(await unzip(await P.readFile(path.join(dir, f)))); } catch { D = null; } if (this.dead) return; if (D && D.v > V) throw fail('drive', 'ข้อมูลใน Google Drive มาจากโปรแกรมเวอร์ชันใหม่กว่า อัปเดตเครื่องนี้ก่อน');
      if (D && D.app === 'stock-check' && D.docs && D.cfg && Array.isArray(D.chain) && hash(D) === D.hash) { head = { seq: +seq, id }; break; }
      let t = Date.now(); try { t = (await P.stat(path.join(dir, f))).mtimeMs; } catch { } if (Date.now() - t < 36e5) throw fail('drive', 'ไฟล์ล่าสุดใน Google Drive ยังมาไม่ครบ จะลองใหม่เอง'); // เกินชั่วโมงถือว่าไฟล์เสีย ใช้ไฟล์ก่อนหน้า
    }
    if (head && head.id !== st.id) {
      // จากตรงนี้ถึงตอนรับข้อมูลทำรวดเดียว รายการที่เบิกระหว่างอ่านไฟล์จึงไม่หาย
      const m = this.mine(), h = hash(m), same = h === D.hash, ahead = st.id && D.chain.includes(st.id) && h === st.hash, fresh = !st.id && this.empty(m), use = pick && pick.id === head.id ? pick.w : '';
      if (same) { this.st = { ...st, used: 1, wait: 0, id: head.id, seq: head.seq, hash: h, chain: D.chain, at: D.at }; done(); }
      else if (ahead || fresh || use === 'drive') { this.take(D); if (!st.id) { this.s.kv('moveSince', Date.now()); /* ไม่ส่ง LINE เรื่องเก่าซ้ำ */ if (use) this.wipe(); } this.st = { ...st, used: 1, wait: 0, id: head.id, seq: head.seq, hash: hash(this.mine()), chain: D.chain, at: Date.now() }; done(); this.dirty = true; }
      else if (use === 'mine') { await this.push(dir, { seq: head.seq, chain: [...D.chain, head.id] }, L); done(); }
      else { const n = o => Object.keys(o.docs).filter(p => p.startsWith('items/')).length, last = o => Object.entries(o.docs).reduce((a, [p, d]) => p.startsWith('items/') ? (d.log || []).reduce((x, l) => Math.max(x, l.at), a) : a, 0); this.ask = { id: head.id, fresh: !st.id, drive: { pc: String(D.pc).slice(0, 40), at: D.at, items: n(D), last: last(D) }, mine: { items: n(m), last: last(m) } }; say('ข้อมูลในเครื่องนี้กับใน Google Drive ไม่ตรงกัน เลือกชุดที่จะใช้', true); return; }
    } else if (force || this.dirty || Date.now() - this.pushed > 10 * 60000) {
      const m = this.mine(); if (!head && !st.id && this.empty(m)) { done(); say('ยังไม่พบข้อมูลในโฟลเดอร์นี้ ถ้าเคยใช้ที่เครื่องอื่น รอให้แอป Google Drive ซิงก์เสร็จ ถ้าเริ่มใหม่ จะส่งเองเมื่อเพิ่มรุ่นแรก'); return; }
      if (!head && !st.id && st.wait) { // เปลี่ยน Drive แล้วโฟลเดอร์ใหม่ว่าง: ไม่ส่งข้อมูลจนกว่าจะเลือก
        const use = pick && pick.id === 'new' ? pick.w : ''; if (use === 'empty') { this.s.load({ app: 'stock-check', docs: {} }, { tag: 'before-sync' }); this.wipe(); this.st = { ...st, wait: 0 }; done(); say('เริ่มข้อมูลใหม่แล้ว จะส่งขึ้น Drive เมื่อเพิ่มรุ่นแรก'); return; }
        if (use !== 'mine') { const n = Object.keys(m.docs).filter(p => p.startsWith('items/')).length; this.ask = { id: 'new', mine: { items: n } }; say('โฟลเดอร์นี้ยังว่าง และยังไม่ได้ส่งข้อมูลไป เลือกว่าจะทำอย่างไร'); return; } force = true;
      }
      if (!head || hash(m) !== st.hash) { if (force || Date.now() - this.pushed >= this.gap) { await this.push(dir, { seq: st.seq || 0, chain: [...(st.chain || []), ...(st.id ? [st.id] : [])] }, L); done(); } } else { this.dirty = false; done(); }
    } else done();
    if (!this.dead && (force || Date.now() - this.checked > 36e5 || names.some(f => this.news(f)))) await this.checks(dir, names);
  }
  // รับข้อมูลจาก Drive: สำรองชุดในเครื่องก่อนทุกครั้ง
  take(D) { this.s.load(D, { tag: 'before-sync', keep: OWN }); const c = this.s.kv('cfg') || {}; for (const k of CFG) if (D.cfg[k] !== undefined) c[k] = D.cfg[k]; else delete c[k]; this.s.kv('cfg', c); }
  // เปลี่ยนไปใช้ข้อมูลชุดอื่น: ตัวเลขที่กล้องตรวจของชุดเดิมต้องไม่ปนไปกับชุดใหม่
  wipe() { if (this.has()) { this.s.db.exec('DELETE FROM checks; DELETE FROM checkpics'); this.s.emit('change', 'checks', 'checks'); } }
  async push(dir, from, L) {
    const m = this.mine(), h = hash(m), id = randomBytes(6).toString('hex'), seq = from.seq + 1, chain = from.chain.slice(-200), at = Date.now(), f = `stockready-${pad(seq, 8)}-${id}.json.gz`; this.dirty = false;
    try { await this.write(path.join(dir, f), { app: 'stock-check', v: V, at, pc: this.pc, chain, hash: h, ...m }); } catch (e) { this.dirty = true; throw e; } if (this.dead) return;
    this.pushed = at; this.st = { ...this.st, used: 1, wait: 0, id, seq, hash: h, chain, at };
    // เก็บ 20 ไฟล์ล่าสุด และไฟล์สุดท้ายของแต่ละวันอีก 14 วัน
    const day = {}, old = L.slice(0, -(KEEP - 1)); for (const x of old) try { const t = (await P.stat(path.join(dir, x))).mtimeMs; if (at - t < KEEPDAYS * DAY) day[dayOf(t)] = x; } catch { } const stay = new Set(Object.values(day)); for (const x of old) if (!stay.has(x)) await P.unlink(path.join(dir, x)).catch(() => { });
  }
  async write(f, o) { const b = await zip(JSON.stringify(o)), t = f + '.tmp'; try { await P.writeFile(t, b); if (!b.equals(await P.readFile(t))) throw Error('verify'); await P.rename(t, f); } catch (e) { await P.unlink(t).catch(() => { }); throw e; } }
  // ตัวเลขที่กล้องนับ: แยกไฟล์ต่อวันต่อเครื่อง รวมกันได้โดยไม่ทับกัน ไม่มีรูป
  news(f) { const m = CHECK.exec(f); return m && m[2] !== this.st.pc && !(f in this.seen); }
  has() { return !!this.s.db.prepare("SELECT 1 FROM sqlite_master WHERE name='checks'").get(); }
  async checks(dir, names) {
    if (!this.has()) return; this.checked = Date.now(); const pc = this.st.pc, since = (this.s.kv('driveChecks') || {})[dir] || 0, clear = this.s.kv('checksCleared') || 0, mark = async p => { const s = await P.stat(p); return s.size + '/' + s.mtimeMs; };
    // อ่านก่อนเขียน รวมไฟล์ของเครื่องนี้เอง เผื่อเพิ่งกลับมาใช้ข้อมูลชุดเดิม
    const put = this.s.db.prepare('INSERT INTO checks VALUES(?,?,?) ON CONFLICT(at,view) DO NOTHING'), lim = Date.now() - 366 * DAY; let n = 0;
    for (const f of names) {
      const m = CHECK.exec(f); if (!m) continue; const p = path.join(dir, f); if (m[1] < dayOf(lim)) { await P.unlink(p).catch(() => { }); continue; }
      try { const k = await mark(p); if (this.seen[f] === k) continue; const D = JSON.parse(await unzip(await P.readFile(p))); if (this.dead) return; for (const r of D.rows) if (Array.isArray(r) && Number.isSafeInteger(r[0]) && r[0] > clear && r[0] > lim && /^(-\d{1,6})?$/.test(r[1]) && Array.isArray(JSON.parse(r[2]).L)) n += Number(put.run(r[0], r[1], r[2]).changes); this.seen[f] = k; } catch (e) { this.seen[f] = ''; console.error('drive checks', e.code || e.message); } // ไฟล์ยังมาไม่ครบ ลองใหม่รอบหน้า
    }
    const rows = this.s.db.prepare('SELECT at,view,data FROM checks WHERE at>=? ORDER BY at,view').all(since ? new Date(since).setHours(0, 0, 0, 0) : 0), G = {}; for (const r of rows) (G[dayOf(r.at)] = G[dayOf(r.at)] || []).push([r.at, r.view, r.data]);
    for (const [d, rows] of Object.entries(G)) { const f = `stockready-checks-${d}-${pc}.json.gz`, p = path.join(dir, f); await this.write(p, { app: 'stock-check', v: V, rows }); if (this.dead) return; this.seen[f] = await mark(p); } if (rows.length) this.s.kv('driveChecks', { [dir]: rows.at(-1).at });
    if (n) this.s.emit('change', 'checks', 'checks');
  }
  // ล้างประวัติการตรวจ: ไม่ให้ตัวเลขเก่ากลับมาจาก Drive
  async cleared() { this.s.kv('checksCleared', Date.now()); this.s.kv('driveChecks', {}); const { dir, pc } = this.st; if (dir) for (const f of await P.readdir(dir).catch(() => [])) if ((CHECK.exec(f) || [])[2] === pc) await P.unlink(path.join(dir, f)).catch(() => { }); }
}
module.exports = { Drive, findRoot };
