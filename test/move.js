// ย้ายที่เก็บข้อมูลของโปรแกรมที่ติดตั้งแล้วไปไดรฟ์อื่น: node test/move.js <โฟลเดอร์ปลายทาง> [จำนวนที่ต้องเหลือ]
const fs = require('fs'), path = require('path'), root = path.resolve(process.argv[2]), U = `http://localhost:${process.env.STOCK_PORT || 8321}`, sleep = t => new Promise(r => setTimeout(r, t));
const post = async (p, b) => { const r = await fetch(U + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw Error(p + ' ' + JSON.stringify(j)); return j; }, get = async p => (await fetch(U + p)).json();
(async () => {
  fs.mkdirSync(root, { recursive: true }); const before = JSON.stringify((await get('/api/docs?c=items')).docs), c = await post('/api/place', { dir: root }); console.log('จะย้าย', c.need, 'ไบต์ ว่าง', c.free); await post('/api/place', { dir: root, go: true });
  let s; for (let i = 0; i < 60; i++) { await sleep(1000); try { s = await get('/api/settings'); if (s.dir === c.dir) break; } catch { } } if (!s || s.dir !== c.dir) throw Error('ไม่เปิดใหม่ที่ ' + c.dir);
  if (JSON.stringify((await get('/api/docs?c=items')).docs) !== before) throw Error('ข้อมูลไม่ตรงหลังย้าย'); const old = s.place.old.dir; s = await post('/api/place', { drop: true }); if (s.place.old || fs.existsSync(path.join(old, 'stock.db'))) throw Error('ลบชุดเก่าไม่ได้');
  await post('/api/db', { op: 'update', path: 'items/' + Object.keys(JSON.parse(before))[0], data: { min: 2 } }); if (!fs.existsSync(path.join(c.dir, 'stock.db'))) throw Error('ไม่พบฐานข้อมูล'); console.log('ผ่าน ย้ายจาก', old, 'ไป', c.dir); process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
