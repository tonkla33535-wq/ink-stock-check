// อ่านภาพจากกล้องวงจรปิด (RTSP) ด้วย ffmpeg เก็บไว้เฉพาะเฟรมล่าสุดในหน่วยความจำ
const { spawn } = require('child_process'), net = require('net'), dgram = require('dgram'), os = require('os');
const okUrl = u => /^rtsps?:\/\/[^\s]+$/i.test(u);
class Camera {
  constructor(bin, idle = 30000) { this.bin = bin; this.idle = idle; this.url = ''; this.p = null; this.frame = null; this.at = 0; this.err = ''; }
  use(url) { if (url !== this.url) { this.stop(); this.url = url; this.err = ''; } }
  start() {
    if (this.p || !this.url) return; let buf = Buffer.alloc(0), err = '';
    const p = this.p = spawn(this.bin, ['-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-timeout', '10000000', '-analyzeduration', '2000000', '-i', this.url, '-an', '-vf', "fps=2,scale='min(1920,iw)':-2", '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '4', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; for (let e; (e = buf.indexOf('\xff\xd9', 0, 'latin1')) >= 0;) { const s = buf.indexOf('\xff\xd8', 0, 'latin1'); if (this.p === p && s >= 0 && s < e) { this.frame = Buffer.from(buf.subarray(s, e + 2)); this.at = Date.now(); this.err = ''; } buf = buf.subarray(e + 2); } if (buf.length > 2e7) buf = Buffer.alloc(0); });
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    const end = () => { if (this.p !== p) return; this.p = null; this.failed = Date.now(); this.err = /failed: 40[13]|unauthorized|forbidden/i.test(err) ? 'ชื่อผู้ใช้หรือรหัสผ่านของกล้องไม่ถูกต้อง' : /failed: 404|not found/i.test(err) ? 'กล้องไม่รู้จักเส้นทางนี้ ตรวจส่วนท้ายของที่อยู่ RTSP' : 'ต่อกล้องไม่ได้ ตรวจ IP ของกล้อง และให้คอมอยู่วงเน็ตเดียวกัน'; };
    p.on('error', end); p.on('close', end);
  }
  async read(wait = 25000) { // คืนภาพที่ใหม่ไม่เกิน 5 วินาที
    if (!this.url) throw new Error('ยังไม่ได้ใส่ที่อยู่กล้อง');
    const keep = () => { clearTimeout(this.t); this.t = setTimeout(() => this.stop(), this.idle); this.t.unref(); };
    for (const t0 = Date.now(); Date.now() - t0 < wait;) { keep(); if (Date.now() - this.at < 5000 && this.frame) return this.frame; if (!this.p) { if (this.err && this.failed >= t0) break; if (!this.failed || Date.now() - this.failed > 3000 || !this.err) this.start(); } await new Promise(r => setTimeout(r, 100)); }
    throw new Error(this.err || 'กล้องไม่ส่งภาพมา ลองตรวจที่อยู่ RTSP');
  }
  stop() { clearTimeout(this.t); const p = this.p; this.p = null; this.frame = null; this.at = 0; this.failed = 0; if (p) p.kill(); }
}
// เส้นทาง RTSP ภาพหลักของแต่ละยี่ห้อ ลองตามลำดับ
const HIK = c => `/Streaming/Channels/${c}01`, DAH = c => `/cam/realmonitor?channel=${c}&subtype=0`, z = c => String(c).padStart(2, '0');
const PATHS = { hikvision: [HIK, c => `/h264/ch${c}/main/av_stream`], dahua: [DAH], imou: [DAH], ezviz: [c => `/h264/ch${z(c)}/main/av_stream`, c => `/h264/ch${c}/main/av_stream`, HIK, () => '/h264_stream'], tapo: [() => '/stream1'], reolink: [c => `/h264Preview_${z(c)}_main`, c => `/Preview_${z(c)}_main`], uniview: [c => `/unicast/c${c}/s0/live`, () => '/media/video1'] };
PATHS.other = [...new Set([HIK, DAH, ...PATHS.tapo, ...PATHS.uniview, ...PATHS.reolink, ...PATHS.ezviz, () => '/live', () => '/'])];
async function find(bin, { brand, host, user = '', pass = '', ch = 1 }, total = 75000) { // คืน { url, frame } ของเส้นทางแรกที่ได้ภาพ
  const m = /^([\w.-]+)(?::(\d{1,5}))?$/.exec(String(host || '').trim()); if (!m) throw new Error('ใส่ IP ของกล้อง เช่น 192.168.1.20'); const port = +(m[2] || 554), n = Math.max(1, Math.min(64, Math.floor(+ch) || 1)); if (port > 65535) throw new Error('พอร์ตของกล้องไม่ถูกต้อง');
  await new Promise((ok, no) => { const s = net.connect({ host: m[1], port }), bad = () => { s.destroy(); no(new Error(`ไม่พบกล้องที่ ${m[1]} พอร์ต ${port} ตรวจ IP ให้คอมอยู่วงเน็ตเดียวกับกล้อง และเปิดใช้ RTSP ในกล้อง`)); }; s.setTimeout(4000, bad); s.on('error', bad); s.on('connect', () => { s.destroy(); ok(); }); });
  const auth = user ? `${encodeURIComponent(user)}:${encodeURIComponent(pass)}@` : '', end = Date.now() + total;
  for (const f of PATHS[brand] || PATHS.other) {
    if (Date.now() > end) break; const url = `rtsp://${auth}${m[1]}:${port}${f(n)}`, c = new Camera(bin); c.use(url);
    try { return { url, frame: await c.read(12000) }; } catch (e) { if (/รหัสผ่าน/.test(e.message)) throw new Error('กล้องไม่รับชื่อผู้ใช้หรือรหัสผ่านนี้ ตรวจแล้วค่อยลองใหม่ เพราะบางรุ่นล็อกเมื่อใส่ผิดหลายครั้ง'); } finally { c.stop(); } // หยุดทันทีเมื่อรหัสผิด ไม่ไล่ลองต่อจนกล้องล็อก
  }
  throw new Error('พบกล้องแล้วแต่ยังไม่ได้ภาพ ตรวจยี่ห้อและช่องกล้อง หรือขอที่อยู่ RTSP จากช่างแล้วใส่ในช่องที่อยู่ RTSP เอง');
}
// ค้นหากล้องที่รองรับ ONVIF ในวงเน็ตเดียวกัน (WS-Discovery)
function discover(ms = 3500, to = '239.255.255.250', port = 3702) {
  const id = require('crypto').randomUUID(), msg = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl"><e:Header><w:MessageID>uuid:${id}</w:MessageID><w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action e:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header><e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body></e:Envelope>`), found = new Map();
  const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
  const ips = [...new Set(Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address))];
  return Promise.all((ips.length ? ips : ['0.0.0.0']).map(ip => new Promise(ok => {
    const s = dgram.createSocket('udp4'), done = () => { clearTimeout(t); try { s.close(); } catch { } ok(); }, t = setTimeout(done, ms); s.on('error', done);
    s.on('message', (b, r) => { const x = b.toString('utf8'); if (!/ProbeMatch/.test(x) || found.size > 60) return; const g = k => { const q = new RegExp(`onvif://www\\.onvif\\.org/${k}/([^\\s<]+)`).exec(x); return q ? dec(q[1]).slice(0, 60) : ''; }; found.set(r.address, [g('name'), g('hardware')].filter((v, i, a) => v && a.indexOf(v) === i).join(' ')); });
    s.bind(0, ip, () => { try { s.setMulticastInterface(ip); } catch { } s.send(msg, port, to, () => { }); setTimeout(() => { try { s.send(msg, port, to, () => { }); } catch { } }, 700); });
  }))).then(() => [...found].map(([ip, name]) => ({ ip, name })).sort((a, b) => a.ip.localeCompare(b.ip, 'en', { numeric: true })));
}
module.exports = { Camera, okUrl, find, discover };
