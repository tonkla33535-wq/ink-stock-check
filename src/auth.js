// บัญชีสำหรับเข้าหลังบ้านจากมือถือหรือเครื่องอื่น: view ดูประวัติและรายงาน, admin ทำได้ทุกอย่าง
const crypto = require('crypto'), { promisify } = require('util'), { fail } = require('./store.js'), scrypt = promisify(crypto.scrypt);
const DAY = 864e5, KEEP = 7 * DAY, sha = s => crypto.createHash('sha256').update(s).digest('hex'), key = u => String(u || '').trim().toLowerCase();
class Auth {
  constructor(store) { this.store = store; this.bad = new Map(); }
  users() { return this.store.kv('users') || {}; }
  list() { return Object.values(this.users()).map(({ u, role }) => ({ u, role })); }
  drop(u) { const s = this.store.kv('sess') || {}, n = Date.now(); this.store.kv('sess', Object.fromEntries(Object.entries(s).filter(([, v]) => v.u !== u && v.until > n))); }
  async save(u, pass, role) {
    const name = String(u || '').trim(), k = key(u); if (!name || name.length > 30) throw fail('invalid_argument', 'ใส่ชื่อผู้ใช้ไม่เกิน 30 ตัวอักษร'); if (typeof pass !== 'string' || pass.length < 8 || pass.length > 200) throw fail('invalid_argument', 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัว'); if (role !== 'view' && role !== 'admin') throw fail('invalid_argument');
    const salt = crypto.randomBytes(16).toString('hex'), hash = (await scrypt(pass, salt, 32)).toString('hex'), m = new Map(Object.entries(this.users())); m.set(k, { u: name, role, salt, hash }); this.store.kv('users', Object.fromEntries(m)); this.drop(k);
  }
  remove(u) { const m = new Map(Object.entries(this.users())); m.delete(key(u)); this.store.kv('users', Object.fromEntries(m)); this.drop(key(u)); }
  async login(ip, u, pass) { // ผิด 5 ครั้งจากเครื่องเดียวกัน พัก 5 นาที
    const n = Date.now(), b = this.bad.get(ip); if (b && b.until <= n) this.bad.delete(ip); const c = this.bad.get(ip) || { n: 0, until: n + 5 * 60000 }; if (c.n >= 5) throw fail('locked', 'ใส่รหัสผิดหลายครั้ง รอ 5 นาทีแล้วลองใหม่', 429); c.n++; c.until = n + 5 * 60000; this.bad.set(ip, c);
    const k = key(u), all = this.users(), x = Object.hasOwn(all, k) ? all[k] : null, h = await scrypt(String(pass || '').slice(0, 200), x ? x.salt : 'none', 32); if (!x || !crypto.timingSafeEqual(h, Buffer.from(x.hash, 'hex'))) throw fail('bad_login', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 401);
    this.bad.delete(ip); const t = crypto.randomBytes(32).toString('hex'), s = Object.fromEntries(Object.entries(this.store.kv('sess') || {}).filter(([, v]) => v.until > n)); s[sha(t)] = { u: k, until: n + KEEP }; this.store.kv('sess', s); return t;
  }
  token(req) { const m = /(?:^|;\s*)sid=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || ''); return m ? m[1] : ''; }
  who(req) { const t = this.token(req); if (!t) return null; const s = (this.store.kv('sess') || {})[sha(t)]; if (!s || s.until < Date.now()) return null; const all = this.users(); return Object.hasOwn(all, s.u) ? { u: all[s.u].u, role: all[s.u].role } : null; }
  logout(req) { const s = this.store.kv('sess') || {}; delete s[sha(this.token(req))]; this.store.kv('sess', s); }
}
module.exports = { Auth, KEEP };
