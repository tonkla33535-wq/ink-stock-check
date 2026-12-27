// อ่านภาพจากกล้องวงจรปิด (RTSP) ด้วย ffmpeg เก็บไว้เฉพาะเฟรมล่าสุดในหน่วยความจำ
const { spawn } = require('child_process');
const okUrl = u => /^rtsps?:\/\/[^\s]+$/i.test(u);
class Camera {
  constructor(bin, idle = 30000) { this.bin = bin; this.idle = idle; this.url = ''; this.p = null; this.frame = null; this.at = 0; this.err = ''; }
  use(url) { if (url !== this.url) { this.stop(); this.url = url; this.err = ''; } }
  start() {
    if (this.p || !this.url) return; let buf = Buffer.alloc(0), err = '';
    const p = this.p = spawn(this.bin, ['-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-timeout', '10000000', '-analyzeduration', '2000000', '-i', this.url, '-an', '-vf', "fps=2,scale='min(1920,iw)':-2", '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '4', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; for (let e; (e = buf.indexOf('\xff\xd9', 0, 'latin1')) >= 0;) { const s = buf.indexOf('\xff\xd8', 0, 'latin1'); if (this.p === p && s >= 0 && s < e) { this.frame = Buffer.from(buf.subarray(s, e + 2)); this.at = Date.now(); this.err = ''; } buf = buf.subarray(e + 2); } if (buf.length > 2e7) buf = Buffer.alloc(0); });
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    const end = () => { if (this.p !== p) return; this.p = null; this.failed = Date.now(); this.err = /401|403|unauthorized|forbidden/i.test(err) ? 'ชื่อผู้ใช้หรือรหัสผ่านของกล้องไม่ถูกต้อง' : /404|not found/i.test(err) ? 'กล้องไม่รู้จักเส้นทางนี้ ตรวจส่วนท้ายของที่อยู่ RTSP' : 'ต่อกล้องไม่ได้ ตรวจ IP ของกล้อง และให้คอมอยู่วงเน็ตเดียวกัน'; };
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
module.exports = { Camera, okUrl };
