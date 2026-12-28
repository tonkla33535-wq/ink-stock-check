// หมุนกล้องวงจรปิดผ่าน ONVIF ใช้ IP ผู้ใช้ และรหัสผ่านจากที่อยู่ RTSP ที่ต่อไว้แล้ว
const crypto = require('crypto'), PORTS = [80, 8000, 8899, 2020, 8080, 5000], DIR = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }, HOLD = 900;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), un = s => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[k]);
const all = (x, tag) => [...x.matchAll(new RegExp(`<(?:[\\w.-]+:)?${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}\\s*>)`, 'g'))].map(m => ({ a: m[1] || '', t: m[2] || '' })), first = (x, tag) => (all(x, tag)[0] || { t: '' }).t.trim();
const no = m => new Error(m), NOPE = 'กล้องนี้ไม่เปิดให้โปรแกรมสั่งหมุน ถ้าในแอปของกล้องหมุนได้ ให้เปิดใช้ ONVIF ในแอปก่อนแล้วลองใหม่';
class Ptz {
  constructor(ports = PORTS) { this.ports = ports; this.url = ''; this.q = Promise.resolve(); this.reset(); }
  reset() { clearTimeout(this.t); this.cam = null; this.dir = ''; }
  async soap(c, at, body, action, signed = true) {
    let head = ''; if (signed && c.user) { const n = crypto.randomBytes(16), made = new Date(Date.now() + c.skew).toISOString().replace(/\.\d+Z$/, 'Z'), d = crypto.createHash('sha1').update(Buffer.concat([n, Buffer.from(made + c.pass)])).digest('base64'), W = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-'; head = `<s:Header><w:Security s:mustUnderstand="1" xmlns:w="${W}wssecurity-secext-1.0.xsd" xmlns:u="${W}wssecurity-utility-1.0.xsd"><w:UsernameToken><w:Username>${esc(c.user)}</w:Username><w:Password Type="${W}username-token-profile-1.0#PasswordDigest">${d}</w:Password><w:Nonce EncodingType="${W}soap-message-security-1.0#Base64Binary">${n.toString('base64')}</w:Nonce><u:Created>${made}</u:Created></w:UsernameToken></w:Security></s:Header>`; }
    let r, x; try { r = await fetch(at, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000), headers: { 'content-type': `application/soap+xml; charset=utf-8; action="${action}"` }, body: `<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">${head}<s:Body>${body}</s:Body></s:Envelope>` }); x = (await r.text()).slice(0, 1e6); } catch { throw no('กล้องไม่ตอบคำสั่งหมุน ลองใหม่อีกครั้ง'); }
    if (r.status === 401 || /NotAuthorized|FailedAuthentication|not authorized/i.test(x)) throw no('กล้องไม่รับรหัสผ่านสำหรับสั่งหมุน บางรุ่นใช้บัญชี ONVIF แยกต่างหาก ดูในแอปของกล้อง'); if (!r.ok || /<(?:[\w.-]+:)?Fault[\s>]/.test(x)) throw no(NOPE); return x;
  }
  async open(url) {
    if (this.cam && this.url === url) return this.cam; this.reset(); this.url = url; let u; try { u = new URL(url); } catch { throw no(NOPE); } const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
    const c = { user: dec(u.username), pass: dec(u.password), skew: 0 }, D = 'http://www.onvif.org/ver10/device/wsdl', M = 'http://www.onvif.org/ver10/media/wsdl';
    const hit = (await Promise.all(this.ports.map(async p => { const at = `http://${u.hostname}:${p}/onvif/device_service`; try { const x = await this.soap(c, at, `<GetSystemDateAndTime xmlns="${D}"/>`, D + '/GetSystemDateAndTime', false); return /GetSystemDateAndTimeResponse/.test(x) ? { at, x } : null; } catch (e) { return /รหัสผ่าน/.test(e.message) ? { at, x: '' } : null; } }))).find(Boolean); if (!hit) throw no(NOPE);
    const z = first(hit.x, 'UTCDateTime'), g = k => +first(z, k), t = Date.UTC(g('Year'), g('Month') - 1, g('Day'), g('Hour'), g('Minute'), g('Second')); if (z && t > 0) c.skew = t - Date.now(); // เวลากล้องอาจไม่ตรงกับคอม
    const caps = await this.soap(c, hit.at, `<GetCapabilities xmlns="${D}"><Category>All</Category></GetCapabilities>`, D + '/GetCapabilities'), addr = k => { const v = first(first(caps, k), 'XAddr'); if (!v) return ''; try { const a = new URL(un(v)), h = new URL(hit.at); h.pathname = a.pathname; h.search = a.search; return h.href; } catch { return ''; } }; // ส่งไปที่กล้องตัวเดิมเสมอ ไม่ตามที่อยู่อื่นที่ตอบกลับมา
    c.ptz = addr('PTZ'); const media = addr('Media'); if (!c.ptz || !media) throw no('กล้องรุ่นนี้หมุนไม่ได้ หรือไม่เปิดให้โปรแกรมสั่งหมุน');
    const P = all(await this.soap(c, media, `<GetProfiles xmlns="${M}"/>`, M + '/GetProfiles'), 'Profiles').map(p => ({ token: un((/(?:^|\s)token="([^"]+)"/.exec(p.a) || [])[1] || ''), src: first(first(p.t, 'VideoSourceConfiguration'), 'SourceToken'), ptz: !!all(p.t, 'PTZConfiguration').length })), ch = /channel=(\d+)/i.exec(url) || /Channels\/(\d+)\d\d(?!\d)/i.exec(url) || /\/ch0*(\d+)\//i.exec(url), S = [...new Set(P.map(p => p.src))], src = S[(ch ? +ch[1] : 1) - 1], p = src === undefined ? null : P.find(p => p.src === src && p.ptz && p.token); // เครื่องบันทึกมีหลายกล้อง ต้องหมุนตัวที่ต่อไว้เท่านั้น
    if (!p) throw no('กล้องรุ่นนี้หมุนไม่ได้ หรือไม่เปิดให้โปรแกรมสั่งหมุน'); c.token = p.token; return this.cam = c;
  }
  run(f) { const r = this.q.then(f); this.q = r.catch(() => { }); return r; }
  probe(url) { return this.run(() => this.open(url)); }
  move(url, dir) { // หยุดเองเมื่อไม่มีคำสั่งต่อเนื่อง กันกล้องหมุนค้างถ้าหน้าจอหรือเน็ตหลุด
    if (!Object.hasOwn(DIR, dir)) throw no('ทิศไม่ถูกต้อง');
    return this.run(async () => { const c = await this.open(url), arm = () => { clearTimeout(this.t); this.t = setTimeout(() => this.stop().catch(() => { }), HOLD); }; if (this.dir === dir) return arm(); const N = 'http://www.onvif.org/ver20/ptz/wsdl', [x, y] = DIR[dir]; arm(); this.dir = dir; try { await this.soap(c, c.ptz, `<ContinuousMove xmlns="${N}"><ProfileToken>${esc(c.token)}</ProfileToken><Velocity><PanTilt x="${x * .5}" y="${y * .5}" xmlns="http://www.onvif.org/ver10/schema"/></Velocity></ContinuousMove>`, N + '/ContinuousMove'); } finally { arm(); } });
  }
  stop() { return this.run(async () => { clearTimeout(this.t); const c = this.cam; if (!c || !this.dir) return; const N = 'http://www.onvif.org/ver20/ptz/wsdl'; for (let i = 0; ; i++) try { await this.soap(c, c.ptz, `<Stop xmlns="${N}"><ProfileToken>${esc(c.token)}</ProfileToken><PanTilt>true</PanTilt><Zoom>true</Zoom></Stop>`, N + '/Stop'); this.dir = ''; return; } catch (e) { if (i > 1) { this.dir = ''; throw e; } } }); }
}
module.exports = { Ptz };
