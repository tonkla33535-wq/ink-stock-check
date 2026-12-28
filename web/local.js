/* เชื่อมหน้าเว็บกับโปรแกรมบนคอม แทนบริการของ Claude */
(() => {
  const watch = new URLSearchParams(location.search).has('watch');
  const call = async (path, body) => {
    let r; try { r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json', ...(watch ? { 'x-watch': '1' } : {}) }, body: JSON.stringify(body) }); } catch { throw { code: 'offline', th: 'ติดต่อโปรแกรมบนคอมไม่ได้ ดูว่าคอมยังเปิดและมือถืออยู่วงเน็ตเดียวกัน' }; }
    const j = await r.json().catch(() => ({})); if (!r.ok) { if (j.code === 'login' && Local.info && Local.info.user) location.reload(); throw { code: j.code || 'error', th: j.th }; } return j;
  };
  const snap = (id, d) => ({ id, exists: d != null, data: () => d == null ? undefined : structuredClone(d), metadata: { fromCache: false } });
  const op = (o, path, x) => call('/api/db', { op: o, path, ...x });
  const doc = p => ({ id: p.split('/').pop(), get: async () => snap(p.split('/').pop(), (await op('get', p)).data), set: data => op('set', p, { data }), update: data => op('update', p, { data }), delete: () => op('delete', p), acquire: x => op('acquire', p, x) });
  const subs = {}, pull = async c => { for (const s of subs[c] || []) { const n = ++s.n; try { const q = await col(c).get(); if (n === s.n) { s.bad = 0; s.f(q); } } catch (e) { if (n !== s.n) continue; if (!s.bad++ && s.err) s.err(e); setTimeout(() => n === s.n && pull(c), 3000); } } };
  const col = c => ({ doc: i => doc(c + '/' + i), get: async () => { const docs = Object.entries((await call('/api/docs?c=' + c)).docs).map(([k, d]) => snap(k, d)); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; }, onSnapshot: (f, err) => { (subs[c] = subs[c] || []).push({ f, err, n: 0, bad: 0 }); pull(c); listen(); return () => { }; } });
  let es, t = {}; const listen = () => { if (es) return; let first = true; es = new EventSource('/api/events'); es.onopen = () => { if (!first) { Object.keys(subs).forEach(pull); call('/api/info').then(i => { if (Local.info && i.version !== Local.info.version) location.reload(); }, () => { }); /* โปรแกรมอัปเดตแล้ว หน้าที่เปิดค้างไว้ต้องใช้หน้าเว็บใหม่ */ } first = false; }; es.onmessage = e => { const c = e.data; if (!subs[c]) return; clearTimeout(t[c]); t[c] = setTimeout(pull, 60, c); }; };
  const b64 = b => new Promise((r, j) => { const f = new FileReader; f.onload = () => r(f.result.split(',')[1]); f.onerror = j; f.readAsDataURL(b); });
  const caps = {
    db: { doc, collection: col },
    downloads: { save: async ({ filename, data }) => { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return { status: 'saved' }; } },
    sample: { limits: async () => ({ images: { maxCount: 8 } }), json: async (prompt, { images }) => (await call('/api/count', { prompt, images: await Promise.all(images.map(b64)) })).data }
  };
  window.Local = { watch, call, info: null, load: async () => Local.info = await call('/api/info') };
  window.claude = { use: async n => caps[n] || null };
})();
