// ตรวจโปรแกรมที่ติดตั้งแล้วบน Windows: node test/smoke.js <เวอร์ชันที่ต้องเห็น> [วินาทีที่รอ]
const want = process.argv[2], end = Date.now() + (+process.argv[3] || 90) * 1000, U = `http://localhost:${process.env.STOCK_PORT || 8321}`;
const post = (p, b) => fetch(U + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
(async () => {
  let v = ''; while (Date.now() < end) { try { v = (await (await fetch(U + '/api/info')).json()).version; if (v === want) break; } catch { } await new Promise(r => setTimeout(r, 1000)); }
  if (v !== want) throw Error(`เห็นเวอร์ชัน ${v || 'ไม่ได้'} แต่ต้องเป็น ${want}`);
  if (!process.env.KEEP) { const r = await post('/api/db', { op: 'set', path: 'items/SMOKE', data: { name: 'ทดสอบ', qty: 3, min: 1, cap: 3, log: [] } }); if (!r.ok) throw Error('บันทึกไม่ได้'); }
  const d = await (await fetch(U + '/api/docs?c=items')).json(); if (!d.docs.SMOKE || d.docs.SMOKE.qty !== 3) throw Error('ข้อมูลหาย');
  // กล้องจำลองที่ปฏิเสธรหัสผ่าน: ยืนยันว่า ffmpeg เปิดได้และคุย RTSP จริง
  const srv = require('net').createServer(k => { k.on('error', () => { }); k.on('data', b => { const n = /CSeq: *(\d+)/i.exec(b); k.write(`RTSP/1.0 401 Unauthorized\r\nCSeq: ${n ? n[1] : 1}\r\nWWW-Authenticate: Basic realm="x"\r\n\r\n`); }); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const s = await (await post('/api/settings', { rtsp: `rtsp://u:bad@127.0.0.1:${srv.address().port}/x` })).json(); if (!s.has.rtsp) throw Error('บันทึกค่าลับไม่ได้'); const c = await fetch(U + '/api/cam.jpg'), j = await c.json(); if (c.status !== 503 || !/รหัสผ่านของกล้อง/.test(j.th)) throw Error('ffmpeg ไม่ทำงาน ' + JSON.stringify(j));
  if (want !== '1.0.0') { const r = await fetch(U + '/api/report.pdf?kind=history'), b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || b.subarray(0, 5).toString() !== '%PDF-' || b.length < 5000) throw Error('สร้าง PDF ไม่ได้ ' + r.status); }
  if (!(await (await fetch(U + '/')).text()).includes('สต็อกหมึก')) throw Error('หน้าเว็บไม่ขึ้น'); await post('/api/settings', { rtsp: '' }); console.log('ผ่าน เวอร์ชัน', v); process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
