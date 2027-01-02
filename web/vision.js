// ตรวจชั้นโดยเทียบภาพปัจจุบันกับภาพชั้นเปล่า ทำงานในเครื่องนี้ทั้งหมด
const Vision = (() => {
  const VW = 480;
  const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  // homography: จุดบนภาพดัดตรง (0..1) -> จุดบนภาพต้นทาง
  function solve(q) {
    const A = [], src = [[0, 0], [1, 0], [1, 1], [0, 1]];
    src.forEach(([u, v], i) => { const [x, y] = q[i]; A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]); });
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-9) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((r, i) => r[8] / r[i]);
  }
  const convex = q => { const s = q.map((p, i) => { const a = q[(i + 1) % 4], b = q[(i + 2) % 4]; return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]); }); return s.every(v => v > 1e-4); };
  function aspect(q, w, h) {
    const d = (a, b) => Math.hypot((a[0] - b[0]) * w, (a[1] - b[1]) * h);
    return Math.max(.4, Math.min(2.5, (d(q[0], q[3]) + d(q[1], q[2])) / (d(q[0], q[1]) + d(q[3], q[2]))));
  }
  const mul = (m, u, v) => { const z = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / z, (m[3] * u + m[4] * v + m[5]) / z]; };
  /* กรอบช่อง: [x, y, กว้าง, สูง] หรือต่อท้ายด้วยมุมทั้งสี่ (ซ้ายบน ขวาบน ขวาล่าง ซ้ายล่าง) เมื่อช่องเอียงตามมุมกล้อง สี่ค่าแรกคือกล่องที่ครอบมุมทั้งหมด */
  const corners = r => r.length === 12 ? [[r[4], r[5]], [r[6], r[7]], [r[8], r[9]], [r[10], r[11]]] : [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]];
  const frame = q => { const X = q.map(p => p[0]), Y = q.map(p => p[1]), x = Math.min(...X), y = Math.min(...Y); return [x, y, Math.max(...X) - x, Math.max(...Y) - y, ...q.flat()].map(v => +v.toFixed(4)); };
  const into = r => { const m = r.length === 12 && solve(corners(r)); return m ? (u, v) => mul(m, u, v) : (u, v) => [r[0] + r[2] * u, r[1] + r[3] * v]; }; // พิกัดในช่อง 0..1 -> พิกัดบนภาพชั้น
  const carry = (r, H) => { const q = corners(r).map(p => mul(H, ...p)); if (!convex(q) || q.some(p => p[0] < -.02 || p[1] < -.02 || p[0] > 1.02 || p[1] > 1.02)) return null; const k = q.map(p => p.map(v => Math.max(0, Math.min(1, v)))); return r.length < 12 && Math.max(Math.abs(k[0][1] - k[1][1]), Math.abs(k[3][1] - k[2][1]), Math.abs(k[0][0] - k[3][0]), Math.abs(k[1][0] - k[2][0])) < .012 ? frame(k).slice(0, 4) : frame(k); }; // ย้ายกรอบไปอยู่ในอีกรูปหนึ่ง
  const wide = r => { const f = into(r); return (u, v) => f(u * 1.04 - .02, v * 1.06); }; // เผื่อขอบเล็กน้อยสำหรับภาพช่อง
  const within = (r, x, y) => { if (!(x >= r[0] && y >= r[1] && x <= r[0] + r[2] && y <= r[1] + r[3])) return false; const q = corners(r); return r.length < 12 || q.every((p, i) => { const n = q[(i + 1) % 4]; return (n[0] - p[0]) * (y - p[1]) - (n[1] - p[1]) * (x - p[0]) >= 0; }); };
  function rectify(cv, quad, h, H) {
    // ย่อก่อนให้ใกล้ขนาดปลายทาง ลดจุดรบกวน
    const k = Math.min(1, VW * 2 / cv.width), s = mk(Math.round(cv.width * k), Math.round(cv.height * k));
    s.getContext('2d').drawImage(cv, 0, 0, s.width, s.height);
    const I = s.getContext('2d').getImageData(0, 0, s.width, s.height).data, W = s.width, H_ = s.height;
    const m = solve(quad.map(p => [p[0] * (W - 1), p[1] * (H_ - 1)])), out = mk(VW, h), oc = out.getContext('2d'), O = oc.createImageData(VW, h), inside = out.inside = new Uint8Array(VW * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < VW; x++) {
      let u = x / (VW - 1), v = y / (h - 1); if (H) [u, v] = mul(H, u, v); const z = m[6] * u + m[7] * v + 1, X_ = (m[0] * u + m[1] * v + m[2]) / z, Y_ = (m[3] * u + m[4] * v + m[5]) / z; inside[y * VW + x] = X_ >= -2 && Y_ >= -2 && X_ <= W + 1 && Y_ <= H_ + 1 ? 1 : 0;
      const X = Math.max(0, Math.min(W - 1.001, X_)), Y = Math.max(0, Math.min(H_ - 1.001, Y_));
      const x0 = X | 0, y0 = Y | 0, a = X - x0, b = Y - y0, i = (y0 * W + x0) * 4, j = (y * VW + x) * 4, i2 = W > x0 + 1 ? 4 : 0, i3 = H_ > y0 + 1 ? W * 4 : 0;
      for (let c = 0; c < 3; c++) O.data[j + c] = (I[i + c] * (1 - a) + I[i + i2 + c] * a) * (1 - b) + (I[i + i3 + c] * (1 - a) + I[i + i3 + i2 + c] * a) * b;
      O.data[j + 3] = 255;
    }
    oc.putImageData(O, 0, 0); return out;
  }
  // ภาพช่องเดียวความละเอียดสูงจากรูปต้นฉบับ ดัดให้ตรงถ้าช่องเอียง (r = กรอบบนภาพชั้น)
  function slot(cv, quad, H, r, ar, W, tight) { // tight = ไม่เผื่อขอบ
    const h = Math.max(60, Math.min(1400, Math.round(W * r[3] * ar / r[2]))), S = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, w = cv.width, q = cv.height, m = solve(quad.map(p => [p[0] * (w - 1), p[1] * (q - 1)])), out = mk(W, h), c = out.getContext('2d'), O = c.createImageData(W, h), at = (tight ? into : wide)(r);
    for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { let [u, v] = at(x / (W - 1), y / (h - 1)); if (H) [u, v] = mul(H, u, v); const [a, b] = mul(m, u, v), j = (y * W + x) * 4; O.data[j + 3] = 255; if (!(a >= 0 && b >= 0 && a < w - 1 && b < q - 1)) { O.data[j] = O.data[j + 1] = O.data[j + 2] = 128; continue; } const X = a | 0, Y = b | 0, f = a - X, g = b - Y, i = (Y * w + X) * 4; for (let k = 0; k < 3; k++) O.data[j + k] = (S[i + k] * (1 - f) + S[i + 4 + k] * f) * (1 - g) + (S[i + w * 4 + k] * (1 - f) + S[i + w * 4 + 4 + k] * f) * g; }
    c.putImageData(O, 0, 0); return out;
  }
  function px(cv) { // blur 3x3 สองรอบ
    const { width: w, height: h } = cv, d = cv.getContext('2d').getImageData(0, 0, w, h).data; let a = new Float32Array(w * h * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { a[j++] = d[i]; a[j++] = d[i + 1]; a[j++] = d[i + 2]; }
    for (const s of [3, w * 3]) for (let n = 0; n < 2; n++) { const b = a.slice(); for (let i = s; i < a.length - s; i++) b[i] = (a[i - s] + 2 * a[i] + a[i + s]) / 4; a = b; }
    return a;
  }
  const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, L = []; for (let i = 0; i < 1024; i++) { const v = i / 1023; L.push(v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92); }
  const lin = v => L[Math.max(0, Math.min(1023, v * 4.0118 | 0))];
  function lab(r, g, b) { r = lin(r); g = lin(g); b = lin(b); const x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  /* จัดตำแหน่งอัตโนมัติ: หา homography ที่พาพิกัดภาพชั้นเปล่าไปยังภาพปัจจุบัน
     1) ค้นหยาบ (เลื่อน ย่อขยาย หมุน) บนภาพที่ตัดผลของแสงแล้ว 2) ปรับละเอียดแบบทนต่อของที่วางเพิ่ม */
  function box(a, w, h, r) { const t = new Float32Array(w * h), o = new Float32Array(w * h); for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } } for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } if (y >= 0) o[y * w + x] = s / n; } } return o; }
  function detail(cv, w, h) { // ความต่างจากค่าเฉลี่ยรอบข้าง หารด้วยความแปรปรวนเฉพาะที่
    const c = mk(w, h), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; let g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = Math.log(20 + .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]);
    g = box(g, w, h, 1); const r = Math.round(w / 24), m = box(g, w, h, r), q = g.map((v, i) => (v - m[i]) ** 2), sd = box(q, w, h, r * 2); return g.map((v, i) => Math.max(-3, Math.min(3, (v - m[i]) / Math.sqrt(sd[i] + .0009))));
  }
  const at = (a, w, h, x, y) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v; };
  function score(A, B, w, h, H, st) { let ab = 0, aa = 0, bb = 0, n = 0, N = 0; for (let y = 2; y < h - 2; y += st) for (let x = 2; x < w - 2; x += st) { N++; const [u, v] = mul(H, x / (w - 1), y / (h - 1)), X = u * (w - 1), Y = v * (h - 1); if (!(X >= 0 && Y >= 0 && X < w - 1 && Y < h - 1)) continue; const p = A[y * w + x], q = at(B, w, h, X, Y); n++; ab += p * q; aa += p * p; bb += q * q; } return n < N * .5 ? -1 : ab / Math.sqrt(aa * bb + 1e-6); }
  function gauss(M, r) { const n = r.length, a = M.map((q, i) => [...q, r[i]]); for (let c = 0; c < n; c++) { let p = c; for (let i = c; i < n; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i; if (Math.abs(a[p][c]) < 1e-12) return null; [a[c], a[p]] = [a[p], a[c]]; for (let i = 0; i < n; i++) if (i !== c) { const f = a[i][c] / a[c][c]; for (let k = c; k <= n; k++) a[i][k] -= f * a[c][k]; } } return a.map((q, i) => q[n] / q[i]); }
  function refine(A, B, w, h, H, iter, st, np) {
    H = H.slice(); let best = score(A, B, w, h, H, st), keep = H, lam = 1e-3; const J = new Float64Array(np);
    for (let t = 0; t < iter; t++) {
      const M = Array.from({ length: np }, () => new Float64Array(np)), g = new Float64Array(np);
      for (let y = 2; y < h - 2; y += st) for (let x = 2; x < w - 2; x += st) {
        const u = x / (w - 1), v = y / (h - 1), z = 1 + H[6] * u + H[7] * v, U = (H[0] * u + H[1] * v + H[2]) / z, V = (H[3] * u + H[4] * v + H[5]) / z, X = U * (w - 1), Y = V * (h - 1); if (!(X >= 1 && Y >= 1 && X < w - 2 && Y < h - 2)) continue;
        const b = at(B, w, h, X, Y), gx = (at(B, w, h, X + 1, Y) - at(B, w, h, X - 1, Y)) / 2 * (w - 1), gy = (at(B, w, h, X, Y + 1) - at(B, w, h, X, Y - 1)) / 2 * (h - 1), e = A[y * w + x] - b, W = 1 / (1 + (e / .8) ** 2) ** 2;
        J[0] = gx * u / z; J[1] = gx * v / z; J[2] = gx / z; J[3] = gy * u / z; J[4] = gy * v / z; J[5] = gy / z; if (np > 6) { const k = -(gx * U + gy * V) / z; J[6] = k * u; J[7] = k * v; }
        for (let i = 0; i < np; i++) { g[i] += W * J[i] * e; for (let k = i; k < np; k++) M[i][k] += W * J[i] * J[k]; }
      }
      for (let i = 0; i < np; i++) { for (let k = 0; k < i; k++) M[i][k] = M[k][i]; }
      const D = M.map((r, i) => { const q = [...r]; q[i] *= 1 + lam; return q; }), d = gauss(D, [...g]); if (!d) break;
      const N = H.map((v, i) => v + (d[i] || 0)), s = score(A, B, w, h, N, st); if (s > best - 1e-4) { const done = Math.abs(s - best) < 1e-5 && t > 3; H = N; if (s > best) { best = s; keep = N; } lam = Math.max(1e-5, lam / 4); if (done) break; } else { lam *= 10; if (lam > 1e4) break; }
    } return [best, keep];
  }
  const ID = [1, 0, 0, 0, 1, 0, 0, 0];
  function align(ref, cur) {
    const r = ref.height / ref.width, L = [120, 240, 480].map(w => { const h = Math.round(w * r); return [w, h, detail(ref, w, h), detail(cur, w, h)]; });
    const [w, h, A0, B0] = L[0], A = box(A0, w, h, 1), B = box(B0, w, h, 1), C = [];
    for (const s of [.72, .8, .9, 1, 1.1, 1.22, 1.36]) for (const deg of [-6, -3, 0, 3, 6]) {
      const a = deg * Math.PI / 180, c = s * Math.cos(a), n = s * Math.sin(a); let top = [-2];
      for (let ty = -.42; ty <= .421; ty += .028) for (let tx = -.36; tx <= .361; tx += .02) { const H = [c, -n * r, .5 + tx - .5 * c + .5 * n * r, n / r, c, .5 + ty - .5 * n / r - .5 * c, 0, 0], k = score(A, B, w, h, H, 4); if (k > top[0]) top = [k, H]; }
      C.push(top);
    }
    C.sort((a, b) => b[0] - a[0]); let R = [[score(A, B, w, h, ID, 1), ID], ...C.slice(0, 7)].map(c => refine(A, B, w, h, c[1], 14, 1, 6)); R.sort((a, b) => b[0] - a[0]);
    R = R.slice(0, 3).map(c => refine(L[1][2], L[1][3], L[1][0], L[1][1], refine(L[1][2], L[1][3], L[1][0], L[1][1], c[1], 10, 2, 6)[1], 12, 2, 8)); R.sort((a, b) => b[0] - a[0]);
    const [q, H] = refine(L[2][2], L[2][3], L[2][0], L[2][1], R[0][1], 8, 2, 8), P = [[0, 0], [1, 0], [1, 1], [0, 1]].map(p => mul(H, ...p)), t = Math.max(...P.map((p, i) => Math.hypot(p[0] - (i === 1 || i === 2), (p[1] - (i > 1)) * r)));
    return { H, score: q, shift: t, quad: P, sane: convex(P) };
  }
  /* แยกหมึกออกจากสิ่งอื่นที่ต่างจากชั้นว่าง: หมึกเป็นก้อนและวางอยู่บนพื้นช่อง ส่วนแสงบนพื้นห้อง ของด้านหลังชั้นโปร่ง และขอบเสาจะลอยอยู่หรือเป็นเส้น
     คืน [พื้นที่รวมของก้อน ก้อนใหญ่สุด] เป็นสัดส่วนของช่อง และล้างจุดที่ไม่ใช่ของออกจาก ch */
  function items(ch, at, a, b, c, d) {
    const W = c - a, H = d - b, slim = Math.max(5, Math.ceil(W * .045)); let [sum, best, drop] = clumps((x, y) => ch[at(x + a, y + b)], W, H); // ของที่ติดกับขอบเสา ตัดเส้นตั้งออกแล้วดูใหม่
    if (drop.length) { const D = new Uint8Array(W * H); for (const i of drop) D[i] = 1; for (let y = 0; y < H; y++) for (let x = 0, k; x < W; x = k + 1) { k = x; while (k < W && D[y * W + k]) k++; if (k - x < slim) D.fill(0, y * W + x, y * W + k); } const [s2, b2, d2] = clumps((x, y) => D[y * W + x], W, H), no = new Set(d2); sum += s2; best = Math.max(best, b2); drop = drop.filter(i => !D[i] || no.has(i)); }
    return [sum / W / H, best / W / H, drop.map(i => at(i % W + a, (i / W | 0) + b))];
  }
  function clumps(on, W, H) {
    const G = new Uint8Array(W * H), N = new Uint8Array(W * H), gap = Math.max(1, Math.round(H * .05)); let sum = 0, best = 0; const drop = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) { G[y * W + x] = 1; for (let k = 0; k <= gap && y + k < H; k++) N[(y + k) * W + x] = 1; } // ชิ้นเดียวที่ขาดเป็นท่อนบนล่างนับรวมกัน
    for (let k = 0; k < N.length; k++) if (N[k]) { const Q = [k], P = []; let x0 = W, x1 = 0, y0 = H, y1 = 0; N[k] = 0; while (Q.length) { const i = Q.pop(), x = i % W, y = i / W | 0; if (G[i]) { P.push(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N.length && N[j]) { N[j] = 0; Q.push(j); } }
      const n = P.length, w = x1 - x0 + 1, h = y1 - y0 + 1; if (n >= 20 && w >= Math.max(4, W * .045) && h >= Math.max(4, H * .13) && n / w / h > .25 && y1 >= H * .68) { sum += n; best = Math.max(best, n); } else drop.push(...P); }
    return [sum, best, drop];
  }
  const size = r => { const q = corners(r); return Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2; }; // พื้นที่ของกรอบ
  function analyse(cur, ref, rects) { // cur ต้องจัดตำแหน่งมาแล้ว
    const w = ref.width, h = ref.height, A = px(ref), B = px(cur), inn = cur.inside || new Uint8Array(w * h).fill(1), mask = new Uint8Array(w * h);
    const R = rects.map(([x, y, rw, rh]) => [Math.round(x * w), Math.round(y * h), Math.min(w, Math.round((x + rw) * w)), Math.min(h, Math.round((y + rh) * h))]);
    // จุดบนภาพของแต่ละตำแหน่งในช่อง ช่องที่เอียงจะเดินตามแนวเอียงของช่อง
    const spot = R.map(([a, b, c, d], k) => { if (rects[k].length < 12) return (x, y) => y * w + x; const f = into(rects[k]), W = c - a, t = new Int32Array(W * (d - b)); for (let y = b; y < d; y++) for (let x = a; x < c; x++) { const [u, v] = f((x - a + .5) / W, (y - b + .5) / (d - b)); t[(y - b) * W + x - a] = Math.max(0, Math.min(h - 1, v * h | 0)) * w + Math.max(0, Math.min(w - 1, u * w | 0)); } return (x, y) => t[(y - b) * W + x - a]; });
    R.forEach(([a, b, c, d], k) => { for (let y = b; y < d; y++) for (let x = a; x < c; x++) if (rects[k].length < 12 || within(rects[k], (x + .5) / w, (y + .5) / h)) mask[y * w + x] = 1; });
    // ปรับสว่างและคอนทราสต์ทีละสี ใช้ทุกจุดแต่ตัดจุดที่ต่างมาก (ของที่วางเพิ่ม)
    const fit = [0, 1, 2].map(c => {
      // ลองจากจุดนอกช่อง (ไม่มีของ) และจากทุกจุด แล้วเลือกเส้นที่อธิบายภาพได้มากที่สุด
      const P = [], O = []; for (let y = 6; y < h - 6; y += 3) for (let x = 6; x < w - 6; x += 3) if (inn[y * w + x]) { const v = [B[(y * w + x) * 3 + c], A[(y * w + x) * 3 + c]]; P.push(v); if (!mask[y * w + x]) O.push(v); }
      const run = S => { const q = S.map(([b, a]) => (a + 8) / (b + 8)).sort((x, y) => x - y); let k = q[q.length >> 1] || 1, m = 8 * k - 8;
        for (let t = 0; t < 8; t++) { let n = 0, sx = 0, sy = 0, xx = 0, xy = 0; const lim = 60 - t * 5; for (const [b, a] of S) if (b < 250 && a < 250 && Math.abs(a - k * b - m) < lim) { n++; sx += b; sy += a; xx += b * b; xy += a * b; } const v = xx / n - (sx / n) ** 2; if (n < 200 || v < 60) break; const k2 = (xy / n - sx * sy / n / n) / v; if (!(k2 > .33 && k2 < 3)) break; k = k2; m = (sy - k * sx) / n; } return [k, m]; };
      const near = (S, [k, m]) => S.length ? S.reduce((n, [b, a]) => n + (Math.abs(a - k * b - m) < 12), 0) / S.length : 0, C = [run(P)]; if (O.length > 300) C.push(run(O));
      const val = f => near(P, f) + (O.length > 300 ? 2 * near(O, f) : 0); return C.sort((x, y) => val(y) - val(x))[0];
    });
    const lp = new Float32Array(w * h * 3); let o = 0, on = 0;
    for (let i = 0; i < w * h; i++) { const j = i * 3, p = lab(A[j], A[j + 1], A[j + 2]), q = lab(...[0, 1, 2].map(c => { const v = B[j + c] * fit[c][0] + fit[c][1]; return B[j + c] > 247 && A[j + c] > v ? A[j + c] : v; })); /* แสงจ้าจนขาวล้น ค่าจริงสว่างกว่าที่เห็น */ for (let c = 0; c < 3; c++) lp[j + c] = q[c] - p[c]; }
    // แสงไม่เท่ากันทั้งชั้น: หักค่ากลางของความต่างในแต่ละช่องตาราง (จำกัดไว้ไม่ให้กลบของจริง)
    const gw = 12, gh = 8, G = [0, 1, 2].map(c => { const t = new Float32Array(gw * gh); for (let a = 0; a < gh; a++) for (let b = 0; b < gw; b++) { const v = []; for (let y = Math.floor(a * h / gh); y < (a + 1) * h / gh; y += 2) for (let x = Math.floor(b * w / gw); x < (b + 1) * w / gw; x += 2) if (inn[y * w + x]) v.push(lp[(y * w + x) * 3 + c]); v.sort((p, q) => p - q); const m = v.length ? v[v.length >> 1] : 0; t[a * gw + b] = Math.max(-9, Math.min(9, m)); } return t; });
    const ch = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, X = Math.max(0, Math.min(gw - 1.001, (x + .5) * gw / w - .5)), Y = Math.max(0, Math.min(gh - 1.001, (y + .5) * gh / h - .5)); let s = 0; for (let c = 0; c < 3; c++) s += (lp[i * 3 + c] - at(G[c], gw, gh, X, Y)) ** 2; ch[i] = inn[i] && Math.sqrt(s) > 15 ? 1 : 0; if (!mask[i] && inn[i]) { on++; o += ch[i]; } }
    // ตัดจุดเล็กและขอบบาง ๆ ที่เหลือจากการวางภาพทับ
    const den = box(Float32Array.from(ch), w, h, 2); for (let i = 0; i < ch.length; i++) ch[i] = den[i] > .6 ? 1 : 0;
    const keep = R.map(([a, b, c, d], j) => items(ch, spot[j], a, b, c, d)); for (const k of keep) for (const i of k[2]) ch[i] = 0;
    const fill = [], seen = [], area = [], blob = []; for (const [j, [a, b, c, d]] of R.entries()) {
      const at = spot[j], H = d - b, t = b + Math.round(H * .2), need = Math.max(5, H * .1); let n = 0, s = 0; for (let y = b; y < d; y++) for (let x = a; x < c; x++) s += inn[at(x, y)]; seen.push(s / H / (c - a));
      for (let x = a; x < c; x++) { let run = 0, best = 0; for (let y = t; y < d; y++) { run = ch[at(x, y)] ? run + 1 : 0; if (run > best) best = run; } if (best >= need) n++; } fill.push(n / (c - a)); area.push(keep[j][0]); blob.push(keep[j][1]);
    }
    const k = (fit[0][0] + fit[1][0] + fit[2][0]) / 3; return { ok: k > .33 && k < 3 && (on < w * h * .04 || o / on < .35), outside: on ? o / on : 0, fill, seen, area, blob, ch };
  }
  /* กล้องหันกลับมาไม่ตรงเป๊ะ ขอบของจะเหลื่อมกันจนดูเหมือนของเปลี่ยน: เลื่อนเฉพาะช่องนี้ให้ทับภาพก่อนพอดีที่สุดแล้ววัดใหม่ ของที่หายหรือเพิ่มจริงจะยังต่างอยู่ คืนพื้นที่ที่ต่าง (1 = ช่องทับกันพอดีอยู่แล้ว) */
  function recheck(cur, base, rect) {
    const w = base.width, h = base.height, A = px(base), B = px(cur), x0 = Math.max(7, Math.round(rect[0] * w)), y0 = Math.max(7, Math.round(rect[1] * h)), x1 = Math.min(w - 7, Math.round((rect[0] + rect[2]) * w)), y1 = Math.min(h - 7, Math.round((rect[1] + rect[3]) * h)); let best = [Infinity, 0, 0];
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { let s = (Math.abs(dx) + Math.abs(dy)) * 1e-3, n = 0; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * w + x) * 3, j = ((y + dy) * w + x + dx) * 3; s += Math.min(60, Math.abs(A[i] - B[j]) + Math.abs(A[i + 1] - B[j + 1]) + Math.abs(A[i + 2] - B[j + 2])); n++; } s /= n || 1; if (s < best[0]) best = [s, dx, dy]; }
    if (!best[1] && !best[2]) return 1; const c = mk(w, h), g = c.getContext('2d'); g.drawImage(cur, 0, 0); g.drawImage(cur, -best[1], -best[2]); if (cur.inside) c.inside = cur.inside; return analyse(c, base, [rect]).area[0];
  }
  /* ลบของออกจากภาพ: แต่ละก้อนที่ทาไว้ หาส่วนอื่นของภาพที่ขอบรอบ ๆ เหมือนกันที่สุด (มักเป็นช่องว่างข้าง ๆ) มาวางแทน แล้วปรับสีให้ต่อเนื่อง */
  function heal(cv, mark) {
    const { width: w, height: h } = cv, out = mk(w, h), c = out.getContext('2d'); c.drawImage(cv, 0, 0); const I = c.getImageData(0, 0, w, h), D = I.data, S = D.slice(), m = new Uint8Array(w * h), done = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mark[y * w + x]) for (let b = Math.max(0, y - 2); b <= Math.min(h - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(w - 1, x + 2); a++) m[b * w + a] = 1;
    const thin = (P, n) => P.length <= n ? P : Array.from({ length: n }, (_, i) => P[Math.floor((i + .5) * P.length / n)]);
    const wait = m.slice(), jobs = []; // ก้อนกว้างแบ่งเป็นแถบตั้ง ทำจากริมเข้ากลาง แนวขอบชั้นจะต่อกันพอดี
    for (let k = 0; k < m.length; k++) if (m[k] && !done[k]) {
      const P = [], Q = [k]; done[k] = 1; let x0 = w, x1 = 0; while (Q.length) { const i = Q.pop(), x = i % w, y = i / w | 0; P.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (a >= 0 && b >= 0 && a < w && b < h && m[b * w + a] && !done[b * w + a]) { done[b * w + a] = 1; Q.push(b * w + a); } }
      const n = Math.max(1, Math.round((x1 - x0 + 1) / 18)), L = Array.from({ length: n }, () => []); for (const p of P) L[Math.min(n - 1, Math.floor((p[0] - x0) * n / (x1 - x0 + 1)))].push(p); for (let i = 0, j = n - 1; i <= j; i++, j--) { jobs.push(L[i]); if (j > i) jobs.push(L[j]); }
    }
    for (const P of jobs) { if (!P.length) continue;
      const ring = new Set(), box = P.reduce((r, [x, y]) => [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)], [w, h, 0, 0]), [x0, y0, x1, y1] = box; for (const [x, y] of P) for (const d of [1, 3, 5]) for (const [a, b] of [[x - d, y], [x + d, y], [x, y - d], [x, y + d]]) if (a >= 0 && b >= 0 && a < w && b < h && !wait[b * w + a]) ring.add(b * w + a);
      const E = thin([...ring].sort((a, b) => a - b).map(i => [i % w, i / w | 0]), 160), T = thin(P, 160); if (!E.length) return null;
      const cost = (dx, dy, lim) => { if (x0 + dx < 0 || y0 + dy < 0 || x1 + dx >= w || y1 + dy >= h) return Infinity; for (const [x, y] of T) if (m[(y + dy) * w + x + dx]) return Infinity; let s = 0, n = 0; for (const [x, y] of E) { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= w || b >= h || m[b * w + a]) { s += 60; continue; } const i = (y * w + x) * 4, j = (b * w + a) * 4; s += Math.min(150, Math.abs(D[i] - S[j]) + Math.abs(D[i + 1] - S[j + 1]) + Math.abs(D[i + 2] - S[j + 2])); if (!(++n & 15) && s / E.length > lim) return Infinity; } return s / E.length + (Math.abs(dx) / w + Math.abs(dy) / h * 2) * 8; };
      let top = [[Infinity]]; for (let dy = -y0; dy + y1 < h; dy += 2) for (let dx = -x0; dx + x1 < w; dx += 2) { const v = cost(dx, dy, top[top.length - 1][0]); if (v < top[top.length - 1][0]) { top.push([v, dx, dy]); top.sort((a, b) => a[0] - b[0]); top = top.slice(0, 8); } }
      let best = [Infinity]; for (const [v, X, Y] of top) if (v < Infinity) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const s = cost(X + i, Y + j, Infinity); if (s < best[0]) best = [s, X + i, Y + j]; }
      if (best[0] === Infinity) return null; const [, dx, dy] = best, F = E.filter(([x, y]) => { const a = x + dx, b = y + dy; return a >= 0 && b >= 0 && a < w && b < h && !m[b * w + a]; }).map(([x, y]) => [x, y, ...[0, 1, 2].map(q => Math.max(-50, Math.min(50, D[(y * w + x) * 4 + q] - S[((y + dy) * w + x + dx) * 4 + q])))]);
      for (const [x, y] of P) { let n = 1e-9; const r = [0, 0, 0]; for (const e of F) { const g = 1 / ((x - e[0]) ** 2 + ((y - e[1]) * 2) ** 2 + 4); n += g; for (let q = 0; q < 3; q++) r[q] += g * e[q + 2]; } const i = (y * w + x) * 4, j = ((y + dy) * w + x + dx) * 4; for (let q = 0; q < 3; q++) D[i + q] = S[j + q] + r[q] / n; }
      for (const [x, y] of P) wait[y * w + x] = 0;
    }
    c.putImageData(I, 0, 0); return out;
  }
  // unit = พื้นที่ต่อหนึ่งชิ้นที่จำไว้ (ใช้ได้แม้ซ้อนหลายชั้น) ถ้ายังไม่มีเดาจากความกว้าง
  function estimate(fill, cap, area, unit, blob) { let n = unit > .003 && area != null ? Math.round(area / unit) : Math.min(cap, Math.round(fill * cap)); if (!n && (fill > .08 || blob > .006)) n = 1; return [n, !n ? 'empty' : fill < .45 && n < cap ? 'low' : 'has']; }
  /* วางจุดนับ n จุดให้กระจายตามก้อนของที่เห็นในช่อง (ค่าประมาณ ใช้ช่วยดู) คืน [x,y,...] เป็นสัดส่วนของภาพชั้น */
  function spots(ch, w, h, r, n) {
    if (!(n > 0)) return []; const P = [], a = Math.round(r[0] * w), b = Math.round(r[1] * h), c = Math.min(w, Math.round((r[0] + r[2]) * w)), d = Math.min(h, Math.round((r[1] + r[3]) * h));
    if (ch) for (let x = a; x < c; x += 2) for (let y = b; y < d; y += 2) if (ch[y * w + x] && within(r, x / w, y / h)) P.push([x, y]);
    const f = into(r); let C = Array.from({ length: n }, (_, i) => P.length >= n * 4 ? P[Math.floor((i + .5) * P.length / n)] : (([x, y]) => [x * w, y * h])(f((i + .5) / n, .7)));
    if (P.length >= n * 4) for (let t = 0; t < 12; t++) { const S = C.map(() => [0, 0, 0]); for (const p of P) { let k = 0, m = Infinity; C.forEach((q, i) => { const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (e < m) { m = e; k = i; } }); S[k][0] += p[0]; S[k][1] += p[1]; S[k][2]++; } C = C.map((q, i) => S[i][2] ? [S[i][0] / S[i][2], S[i][1] / S[i][2]] : q); }
    return C.sort((p, q) => p[0] - q[0]).flatMap(p => [+(p[0] / w).toFixed(3), +(p[1] / h).toFixed(3)]);
  }
  /* หาชั้นในภาพใหม่: เริ่มจากมุมเดิม ถ้าไม่เจอลองกรอบอื่นตามสัดส่วนชั้น คืน null เมื่อไม่มั่นใจ */
  const MIN = .5;
  function locate(cv, ref, quad) {
    const r = ref.height / ref.width, p = cv.height / cv.width, T = [quad]; let best = null;
    const w = Math.min(1, p / r), h = Math.min(1, r / p); for (const k of [.5, 0, 1]) for (const z of [1, .75]) { const W = w * z, H = h * z, x = (1 - W) / 2, y = (1 - H) * k; T.push([[x, y], [x + W, y], [x + W, y + H], [x, y + H]]); }
    for (const q of T) { const a = align(ref, rectify(cv, q, ref.height)); if (a.sane && (!best || a.score > best.score)) best = { ...a, q }; if (best && best.score > .6) break; }
    return best && best.score >= MIN ? { img: rectify(cv, best.q, ref.height, best.H), score: best.score, q: best.q, H: best.H } : null;
  }
  function moved(a, b) { const s = mk(160, 120), c = s.getContext('2d', { willReadFrequently: true }), g = i => { c.drawImage(i, 0, 0, 160, 120); return c.getImageData(0, 0, 160, 120).data; }, p = g(a), q = g(b); let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 35) n++; return n / 19200 > .02; }
  /* ภาพ b เห็นของเดียวกับภาพ a เลื่อนไปเท่าไร (สัดส่วนของภาพ บวก = ไปทางขวาหรือล่าง) s = ความมั่นใจ ใช้หันกล้องที่ไม่บอกพิกัด */
  function offset(a, b) {
    const w = 96, h = Math.max(30, Math.round(w * a.height / a.width)), prep = c => box(detail(c, w, h), w, h, 1), A = prep(a), B = prep(b), mx = Math.round(w * .72), my = Math.round(h * .6);
    const at = (dx, dy, st) => { const x0 = Math.max(2, 2 - dx), x1 = Math.min(w - 2, w - 2 - dx), y0 = Math.max(2, 2 - dy), y1 = Math.min(h - 2, h - 2 - dy); let ab = 0, aa = 0, bb = 0; for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const p = A[y * w + x], q = B[(y + dy) * w + x + dx]; ab += p * q; aa += p * p; bb += q * q; } const n = (x1 - x0) * (y1 - y0) / (w - 4) / (h - 4); return n < .12 ? -1 : ab / Math.sqrt(aa * bb + 1e-6) * Math.min(1, Math.sqrt(n / .5)); };
    const C = []; for (let dy = -my; dy <= my; dy += 2) for (let dx = -mx; dx <= mx; dx += 2) C.push([at(dx, dy, 2), dx, dy]); C.sort((p, q) => q[0] - p[0]); let best = [-1, 0, 0];
    for (const [, x, y] of C.slice(0, 6)) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const v = at(x + i, y + j, 1); if (v > best[0]) best = [v, x + i, y + j]; }
    return { s: best[0], x: best[1] / w, y: best[2] / h };
  }
  return { VW, mk, convex, aspect, rectify, slot, align, locate, analyse, recheck, estimate, spots, moved, offset, corners, frame, into, wide, within, size, heal, carry };
})();
