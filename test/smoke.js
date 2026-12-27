// ตรวจโปรแกรมที่ติดตั้งแล้วบน Windows: node test/smoke.js <เวอร์ชันที่ต้องเห็น> [วินาทีที่รอ]
const want = process.argv[2], end = Date.now() + (+process.argv[3] || 90) * 1000, U = `http://localhost:${process.env.STOCK_PORT || 8321}`;
const post = (p, b) => fetch(U + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
(async () => {
  let v = ''; while (Date.now() < end) { try { v = (await (await fetch(U + '/api/info')).json()).version; if (v === want) break; } catch { } await new Promise(r => setTimeout(r, 1000)); }
  if (v !== want) throw Error(`เห็นเวอร์ชัน ${v || 'ไม่ได้'} แต่ต้องเป็น ${want}`);
  if (!process.env.KEEP) { const r = await post('/api/db', { op: 'set', path: 'items/SMOKE', data: { name: 'ทดสอบ', qty: 3, min: 1, cap: 3, log: [] } }); if (!r.ok) throw Error('บันทึกไม่ได้'); }
  const d = await (await fetch(U + '/api/docs?c=items')).json(); if (!d.docs.SMOKE || d.docs.SMOKE.qty !== 3) throw Error('ข้อมูลหาย');
  const s = await (await post('/api/settings', { rtsp: 'rtsp://127.0.0.1:9/x' })).json(); if (!s.has.rtsp) throw Error('บันทึกค่าลับไม่ได้'); const c = await fetch(U + '/api/cam.jpg'), j = await c.json(); if (c.status !== 503 || !/ต่อกล้องไม่ได้/.test(j.th)) throw Error('ffmpeg ไม่ทำงาน ' + JSON.stringify(j));
  if (!(await (await fetch(U + '/')).text()).includes('สต็อกหมึก')) throw Error('หน้าเว็บไม่ขึ้น'); console.log('ผ่าน เวอร์ชัน', v);
})().catch(e => { console.error(e.message); process.exit(1); });
