// หมุนกล้องวงจรปิดผ่าน ONVIF ใช้ IP ผู้ใช้ และรหัสผ่านจากที่อยู่ RTSP ที่ต่อไว้แล้ว
const crypto = require('crypto'), PORTS = [80, 8000, 8899, 2020, 8080, 5000], DIR = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }, HOLD = 900;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), un = s => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[k]);
const all = (x, tag) => [...x.matchAll(new RegExp(`<(?:[\\w.-]+:)?${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}\\s*>)`, 'g'))].map(m => ({ a: m[1] || '', t: m[2] || '' })), first = (x, tag) => (all(x, tag)[0] || { t: '' }).t.trim();
const no = m => new Error(m), NOPE = 'กล้องนี้ไม่เปิดให้โปรแกรมสั่งหมุน ถ้าในแอปของกล้องหมุนได้ ให้เปิดใช้ ONVIF ในแอปก่อนแล้วลองใหม่';
const challenge = v => { const m = /Digest\s+(.*)/is.exec(v || ''); if (!m) return null; const o = Object.fromEntries([...m[1].matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|([^\s,]+))/g)].map(a => [a[1].toLowerCase(), a[2] ?? a[3]])); return o.nonce ? o : null; };
function httpDigest(c, at) { // RFC 7616
  const k = c.ask, H = v => crypto.createHash(/sha-256/i.test(k.algorithm || '') ? 'sha256' : 'md5').update(v).digest('hex'), u = new URL(at), uri = u.pathname + u.search, nc = String(++k.nc).padStart(8, '0'), cn = crypto.randomBytes(8).toString('hex'), qop = /(^|[\s,])auth($|[\s,])/i.test(k.qop || ''), a1 = H(`${c.user}:${k.realm || ''}:${c.pass}`), a2 = H('POST:' + uri), res = H(qop ? `${a1}:${k.nonce}:${nc}:${cn}:auth:${a2}` : `${a1}:${k.nonce}:${a2}`), q = v => `"${String(v).replace(/["\\\r\n]/g, '')}"`;
  return `Digest username=${q(c.user)}, realm=${q(k.realm || '')}, nonce=${q(k.nonce)}, uri=${q(uri)}, response="${res}"` + (k.algorithm ? `, algorithm=${k.algorithm.replace(/[^\w-]/g, '')}` : '') + (k.opaque ? `, opaque=${q(k.opaque)}` : '') + (qop ? `, qop=auth, nc=${nc}, cnonce="${cn}"` : '');
}
class Ptz {
  constructor(ports = PORTS) { this.ports = ports; this.url = ''; this.moves = 0; this.last = null; this.q = Promise.resolve(); this.reset(); }
  reset() { clearTimeout(this.t); this.cam = null; this.dir = ''; this.bad = null; }
  async soap(c, at, body, action, signed = true) { // ลงชื่อได้หลายแบบตามรุ่นกล้อง จำแบบที่ผ่านไว้ใช้ต่อ
    const op = action.split('/').pop();
    for (let again = 0; ;) {
      const mode = signed && c.user ? c.modes[c.m] : null; let head = '', r, x; if (mode && mode.k === 'wsse') { const n = crypto.randomBytes(16), made = new Date(Date.now() + mode.skew).toISOString().replace(/\.\d+Z$/, 'Z'), d = crypto.createHash('sha1').update(Buffer.concat([n, Buffer.from(made + c.pass)])).digest('base64'), W = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-'; head = `<s:Header><w:Security s:mustUnderstand="1" xmlns:w="${W}wssecurity-secext-1.0.xsd" xmlns:u="${W}wssecurity-utility-1.0.xsd"><w:UsernameToken><w:Username>${esc(c.user)}</w:Username><w:Password Type="${W}username-token-profile-1.0#PasswordDigest">${d}</w:Password><w:Nonce EncodingType="${W}soap-message-security-1.0#Base64Binary">${n.toString('base64')}</w:Nonce><u:Created>${made}</u:Created></w:UsernameToken></w:Security></s:Header>`; }
      const h = { 'content-type': `application/soap+xml; charset=utf-8; action="${action}"` }; if (mode && mode.k === 'http' && c.ask) h.authorization = httpDigest(c, at);
      try { r = await fetch(at, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000), headers: h, body: `<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">${head}<s:Body>${body}</s:Body></s:Envelope>` }); x = (await r.text()).slice(0, 1e6); } catch { throw no('กล้องไม่ตอบคำสั่งหมุน ลองใหม่อีกครั้ง'); }
      if (r.status === 401 || /NotAuthorized|FailedAuthentication|not authorized/i.test(x)) {
        const ask = challenge(r.headers.get('www-authenticate')); if (mode && ask) { const fresh = mode.k !== 'http' || (!again && (!h.authorization || ask.stale === 'true' || ask.nonce !== c.ask.nonce)); c.ask = { ...ask, nc: 0 }; if (fresh) { if (mode.k === 'http') again = 1; c.m = c.modes.length - 1; continue; } } else if (mode && mode.k === 'wsse' && c.m < c.modes.length - 2) { c.m++; continue; }
        throw Object.assign(no(`กล้องไม่รับรหัสผ่านสำหรับสั่งหมุน บางรุ่นใช้รหัสคนละตัวกับที่ใช้ดูภาพ (${op} ${r.status} ${ask ? 'digest' : 'token'})`), { login: true });
      }
      if (!r.ok || /<(?:[\w.-]+:)?Fault[\s>]/.test(x)) { const why = (/ter:(\w{3,40})/g.exec(x.replace(/ter:(Sender|Receiver)\b/g, '')) || [])[1]; throw Object.assign(no(`${NOPE} (${op} ${r.status}${why ? ' ' + why : ''})`), { fault: `${op} ${r.status}${why ? ' ' + why : ''}` }); } return x;
    }
  }
  async open(url, again) {
    try { return await this.connect(url, again); } catch (e) { if (e.login) this.bad = e; throw e; }
  }
  async connect(url, again) {
    if (this.url === url && this.cam) return this.cam; if (this.url === url && this.bad && !again) throw this.bad; /* ไม่ลองรหัสเดิมซ้ำเองจนกล้องล็อก */ this.reset(); this.url = url; let u; try { u = new URL(url); } catch { throw no(NOPE); } const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
    const c = { user: dec(u.username), pass: dec(u.password), m: 0, modes: [] }, D = 'http://www.onvif.org/ver10/device/wsdl', M = 'http://www.onvif.org/ver10/media/wsdl';
    const hit = (await Promise.all(this.ports.map(async p => { const at = `http://${u.hostname}:${p}/onvif/device_service`; try { const x = await this.soap(c, at, `<GetSystemDateAndTime xmlns="${D}"/>`, D + '/GetSystemDateAndTime', false); return /GetSystemDateAndTimeResponse/.test(x) ? { at, x } : null; } catch (e) { return /รหัสผ่าน/.test(e.message) ? { at, x: '' } : null; } }))).find(Boolean); if (!hit) throw no(NOPE);
    const clock = k => { const z = first(hit.x, k), g = k => +first(z, k), t = Date.UTC(g('Year'), g('Month') - 1, g('Day'), g('Hour'), g('Minute'), g('Second')); return z && t > 0 ? t - Date.now() : null; }; for (const s of [clock('UTCDateTime'), 0, clock('LocalDateTime')]) if (s !== null && !c.modes.some(m => Math.abs(m.skew - s) < 5000)) c.modes.push({ k: 'wsse', skew: s }); c.modes.push({ k: 'http' }); // เวลากล้องอาจไม่ตรงกับคอม และบางรุ่นตอบเวลาท้องถิ่นแทน UTC
    const caps = await this.soap(c, hit.at, `<GetCapabilities xmlns="${D}"><Category>All</Category></GetCapabilities>`, D + '/GetCapabilities'), addr = k => { const v = first(first(caps, k), 'XAddr'); if (!v) return ''; try { const a = new URL(un(v)), h = new URL(hit.at); h.pathname = a.pathname; h.search = a.search; return h.href; } catch { return ''; } }; // ส่งไปที่กล้องตัวเดิมเสมอ ไม่ตามที่อยู่อื่นที่ตอบกลับมา
    c.ptz = addr('PTZ'); const media = addr('Media'); if (!c.ptz || !media) throw no('กล้องรุ่นนี้หมุนไม่ได้ หรือไม่เปิดให้โปรแกรมสั่งหมุน');
    const P = all(await this.soap(c, media, `<GetProfiles xmlns="${M}"/>`, M + '/GetProfiles'), 'Profiles').map(p => ({ token: un((/(?:^|\s)token="([^"]+)"/.exec(p.a) || [])[1] || ''), src: first(first(p.t, 'VideoSourceConfiguration'), 'SourceToken'), ptz: !!all(p.t, 'PTZConfiguration').length })), ch = /channel=(\d+)/i.exec(url) || /Channels\/(\d+)\d\d(?!\d)/i.exec(url) || /\/ch0*(\d+)\//i.exec(url), S = [...new Set(P.map(p => p.src))], src = S[(ch ? +ch[1] : 1) - 1], p = src === undefined ? null : P.find(p => p.src === src && p.ptz && p.token); // เครื่องบันทึกมีหลายกล้อง ต้องหมุนตัวที่ต่อไว้เท่านั้น
    if (!p) throw no('กล้องรุ่นนี้หมุนไม่ได้ หรือไม่เปิดให้โปรแกรมสั่งหมุน'); c.token = p.token; return this.cam = c;
  }
  run(f) { const r = this.q.then(f); this.q = r.catch(() => { }); return r; }
  probe(url, again) { return this.run(() => this.open(url, again)); }
  move(url, dir) { // หยุดเองเมื่อไม่มีคำสั่งต่อเนื่อง กันกล้องหมุนค้างถ้าหน้าจอหรือเน็ตหลุด
    if (!Object.hasOwn(DIR, dir)) throw no('ทิศไม่ถูกต้อง');
    return this.run(async () => { const c = await this.open(url), arm = () => { clearTimeout(this.t); this.t = setTimeout(() => this.stop().catch(() => { }), HOLD); }; if (this.dir === dir) return arm(); const N = 'http://www.onvif.org/ver20/ptz/wsdl', [x, y] = DIR[dir]; arm(); this.dir = dir; this.moves++; try { await this.soap(c, c.ptz, `<ContinuousMove xmlns="${N}"><ProfileToken>${esc(c.token)}</ProfileToken><Velocity><PanTilt x="${x * .5}" y="${y * .5}" xmlns="http://www.onvif.org/ver10/schema"/></Velocity></ContinuousMove>`, N + '/ContinuousMove'); } finally { arm(); } });
  }
  stop() { return this.run(async () => { clearTimeout(this.t); const c = this.cam; if (!c || !this.dir) return; const N = 'http://www.onvif.org/ver20/ptz/wsdl'; for (let i = 0; ; i++) try { await this.soap(c, c.ptz, `<Stop xmlns="${N}"><ProfileToken>${esc(c.token)}</ProfileToken><PanTilt>true</PanTilt><Zoom>true</Zoom></Stop>`, N + '/Stop'); this.dir = ''; return; } catch (e) { if (i > 1) { this.dir = ''; throw e; } } }); }
  /* ตำแหน่งที่จำไว้: ใช้ preset ของกล้องเป็นหลัก และเก็บพิกัดสำรองไว้ถ้ากล้องบอกได้ */
  ask(c, op, body = '') { const N = 'http://www.onvif.org/ver20/ptz/wsdl'; return this.soap(c, c.ptz, `<${op} xmlns="${N}"><ProfileToken>${esc(c.token)}</ProfileToken>${body}</${op}>`, N + '/' + op); }
  async where(c) { // คืน null ถ้ากล้องไม่บอกตำแหน่ง
    let x; try { x = await this.ask(c, 'GetStatus'); } catch { return null; } const p = all(first(x, 'Position'), 'PanTilt')[0], g = k => p ? parseFloat((new RegExp(`(?:^|\\s)${k}="([^"]+)"`).exec(p.a) || [])[1]) : NaN, o = { x: g('x'), y: g('y') };
    return Number.isFinite(o.x) && Number.isFinite(o.y) ? { ...o, busy: /MOVING/i.test(first(x, 'MoveStatus')) } : null;
  }
  /* จำเป็น preset ของกล้อง ลองหลายแบบเพราะบางรุ่นไม่รับชื่อที่ไม่ใช่อังกฤษหรือต้องบอกหมายเลขเอง แล้วลองเรียกกลับทันทีว่าใช้ได้จริง */
  async preset(c, old) {
    const set = async (name, t) => un(first(await this.ask(c, 'SetPreset', (name ? `<PresetName>${name}</PresetName>` : '') + (t ? `<PresetToken>${esc(t)}</PresetToken>` : '')), 'PresetToken')) || t || '', name = 'StockReady' + Date.now().toString().slice(-6);
    const free = async () => { const x = await this.ask(c, 'GetPresets'), used = new Set(all(x, 'Preset').map(p => un((/(?:^|\s)token="([^"]+)"/.exec(p.a) || [])[1] || ''))); for (let n = 1; n < 100; n++) if (!used.has(String(n))) return String(n); throw no('เต็ม'); }; // ไม่ทับตำแหน่งที่ผู้ใช้ตั้งไว้ในแอปของกล้อง
    const pass = e => { if (!e.fault && e.message !== 'เต็ม') throw e; }; let why = '';
    for (const f of [...(old ? [() => set(name, old)] : []), () => set(name), () => set(''), async () => set(name, await free())]) {
      let p = ''; try { p = await f(); } catch (e) { pass(e); why = why || e.fault || ''; } if (!p) continue;
      try { await this.ask(c, 'GotoPreset', `<PresetToken>${esc(p)}</PresetToken>`); return { p }; } catch (e) { pass(e); why = e.fault; if (p !== old) await this.ask(c, 'RemovePreset', `<PresetToken>${esc(p)}</PresetToken>`).catch(() => { }); break; }
    }
    return { p: '', why };
  }
  save(url, name, old) {
    return this.run(async () => {
      const c = await this.open(url), at = await this.where(c), { p, why } = await this.preset(c, old), CANT = `กล้องรุ่นนี้ไม่เปิดให้โปรแกรมจำตำแหน่ง จึงดูได้ทีละชั้น${why ? ` (${why})` : ''}`;
      if (!p && !at) throw no(CANT); if (!p && this.last && this.last.url === url && this.last.n !== this.moves && Math.hypot(this.last.x - at.x, this.last.y - at.y) < .002) throw no(CANT); /* หมุนไปแล้วแต่กล้องบอกพิกัดเดิม แปลว่าพิกัดใช้ไม่ได้ */
      if (at) this.last = { url, n: this.moves, x: at.x, y: at.y }; return { ...(p ? { p } : {}), ...(at ? { x: at.x, y: at.y } : {}) };
    });
  }
  async push(c, k, v, ms) { // หมุนแกนเดียวเป็นเวลาที่กำหนดแล้วหยุดเสมอ
    this.moves++; try { await this.ask(c, 'ContinuousMove', `<Velocity><PanTilt x="${k === 'x' ? v : 0}" y="${k === 'y' ? v : 0}" xmlns="http://www.onvif.org/ver10/schema"/></Velocity>`); await new Promise(r => setTimeout(r, ms)); }
    finally { for (let i = 0; ; i++) try { await this.ask(c, 'Stop', '<PanTilt>true</PanTilt><Zoom>true</Zoom>'); break; } catch (e) { if (i > 1) throw e; } }
  }
  nudge(url, dir, ms) { if (!Object.hasOwn(DIR, dir)) throw no('ทิศไม่ถูกต้อง'); const [x, y] = DIR[dir]; return this.run(async () => this.push(await this.open(url), x ? 'x' : 'y', (x || y) * .5, Math.max(60, Math.min(1500, +ms || 0)))); }
  /* กล้องที่รับแค่ปุ่มทิศทาง: หมุนทีละช่วงสั้น ๆ แล้วดูพิกัดจนถึงที่ */
  async steer(c, goal, tick) {
    const rest = ms => new Promise(r => setTimeout(r, ms)), rate = { x: .3, y: .3 }, sign = { x: 1, y: 1 }, still = async () => { let o = await this.where(c); for (let k = 0; o && k < 8; k++) { await rest(tick); const a = await this.where(c); if (!a) return null; const same = Math.hypot(a.x - o.x, a.y - o.y) < .002; o = a; if (same) break; } return o; }; const pulse = (k, v, ms) => this.push(c, k, v, ms); if (c.blind) return false; let at = await still(), dead = 0;
    for (let n = 0; at && n < 24 && dead < 3; n++) {
      const k = ['x', 'y'].sort((a, b) => Math.abs(goal[b] - at[b]) - Math.abs(goal[a] - at[a]))[0], d = goal[k] - at[k]; if (Math.abs(d) <= .012) return true;
      const v = Math.sign(d) * sign[k] * .5, ms = Math.max(120, Math.min(1500, Math.abs(d) / rate[k] * 1000)), t = Date.now();
      await pulse(k, v, ms);
      const took = (Date.now() - t) / 1000, b = await still(); if (!b) break; const went = b[k] - at[k]; if (Math.abs(went) < .002) { if (ms >= 400) { await pulse(k, -v, ms); c.blind = true; return false; } /* พิกัดไม่ขยับตาม หมุนคืนที่เดิมแล้วไม่ลองอีก */ dead++; rate[k] /= 2; } else { dead = 0; if (went * d < 0) sign[k] *= -1; rate[k] = Math.max(.02, Math.abs(went) / took); } at = b;
    }
    return !!at && Math.hypot(goal.x - at.x, goal.y - at.y) < .03;
  }
  go(url, { p, x, y }, tick = 700) { // รอจนกล้องหยุดที่ตำแหน่งนั้นจึงคืนค่า
    return this.run(async () => {
      const c = await this.open(url), xy = Number.isFinite(x) && Number.isFinite(y), wait = () => new Promise(r => setTimeout(r, tick)), fault = e => { if (!e.fault) throw e; return e.fault; }; let sent = false, why = '';
      if (p) try { await this.ask(c, 'GotoPreset', `<PresetToken>${esc(p)}</PresetToken>`); sent = true; } catch (e) { why = fault(e); if (!xy) throw no(`กล้องไปตำแหน่งที่จำไว้ไม่ได้ ตำแหน่งอาจถูกลบในแอปของกล้อง ให้จำตำแหน่งใหม่ (${why})`); }
      if (!sent && !c.noAbs) try { await this.ask(c, 'AbsoluteMove', `<Position><PanTilt x="${+x}" y="${+y}" xmlns="http://www.onvif.org/ver10/schema"/></Position>`); sent = true; } catch (e) { why = c.noAbs = fault(e); }
      if (!sent) { if (await this.steer(c, { x, y }, Math.min(tick, 300))) return; throw no(`กล้องนี้หมุนกลับไปตำแหน่งที่จำไว้เองไม่ได้ (${why || c.noAbs})`); }
      let o = null, same = 0; for (let n = 0; n < 28; n++) { await wait(); const a = await this.where(c); if (!a) { if (n >= 7) break; continue; } same = o && !a.busy && Math.abs(a.x - o.x) + Math.abs(a.y - o.y) < .002 ? same + 1 : 0; o = a; if (same >= 3 && n >= 5) break; } // บางรุ่นตอบช้า จึงรออย่างน้อยราว 4 วินาทีเสมอ
      if (xy && o && Math.hypot(o.x - x, o.y - y) > .15) throw no('กล้องหมุนไปไม่ถึงตำแหน่งที่จำไว้ ดูว่ามีอะไรขวางกล้องไหม');
    });
  }
  forget(url, p) { return this.run(async () => { await this.ask(await this.open(url), 'RemovePreset', `<PresetToken>${esc(p)}</PresetToken>`); }); }
}
module.exports = { Ptz };
