// เชื่อมโฟลเดอร์ Google Drive ของโปรแกรมที่ติดตั้งแล้ว: node test/drive.js <โฟลเดอร์ใหม่>
const fs = require('fs'), path = require('path'), dir = path.resolve(process.argv[2]), U = `http://localhost:${process.env.STOCK_PORT || 8321}`;
const call = async (p, b) => { const r = await fetch(U + p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}), j = await r.json(); if (!r.ok) throw Error(p + ' ' + JSON.stringify(j)); return j; }, files = () => fs.readdirSync(dir).filter(f => /^stockready-\d{8}-/.test(f)).length;
(async () => {
  fs.mkdirSync(dir, { recursive: true }); let s = await call('/api/drive', { dir }); if (s.bad || s.ask || files() !== 1) throw Error('ส่งข้อมูลไม่ได้ ' + JSON.stringify(s));
  const c = Object.keys((await call('/api/docs?c=items')).docs)[0]; await call('/api/db', { op: 'update', path: 'items/' + c, data: { min: 1, cap: 7 } }); s = await call('/api/drive', { sync: true }); if (s.bad || files() !== 2) throw Error('ส่งข้อมูลที่แก้ไม่ได้ ' + JSON.stringify(s));
  s = await call('/api/drive', { off: true }); if (s.dir || files() !== 2) throw Error('เลิกเชื่อมไม่ได้'); console.log('ผ่าน ซิงก์ผ่าน', dir); process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
