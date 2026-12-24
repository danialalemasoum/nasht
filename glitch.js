'use strict';
// Two pictures dissolve into each other. a = the picture so far, b = the new photo, t = 0..1 how far it has gone.
// Colour masses mix, the fine detail of both stays, and each one is bent by the light of the other.
// The same seed gives the same result, at any size.
function rnd(seed) { return (x, y, k) => { let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(k + seed, 3266489917); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 } }
function soften(d) { // the same picture without its detail
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; return [c, x] };
  let [c, x] = mk(d.width, d.height); x.putImageData(d, 0, 0);
  for (const w of [480, 240, 120, 60, 30]) if (w < c.width) { const [e, y] = mk(w, Math.round(w * d.height / d.width)); y.drawImage(c, 0, 0, e.width, e.height); c = e }
  for (const w of [60, 120, d.width]) { const [e, y] = mk(w, Math.round(w * d.height / d.width)); y.drawImage(c, 0, 0, e.width, e.height); c = e; x = y }
  return x.getImageData(0, 0, d.width, d.height).data;
}
function merge(a, b, seed, t, soft) {
  const w = a.width, h = a.height, A = a.data, B = b.data; if (t <= 0) return new ImageData(new Uint8ClampedArray(A), w, h);
  const [LA, LB] = soft || [soften(a), soften(b)], out = new ImageData(w, h), O = out.data, R = rnd(seed), fl = Math.floor;
  const cols = 100, c = w / cols, rows = Math.ceil(h / c), gw = cols + 2, gh = rows + 2, N = 7, F = new Float32Array(gw * gh * N);
  const lum = (D, i) => (D[i] * .3 + D[i + 1] * .59 + D[i + 2] * .11) / 255, clamp = (v, m) => v < 0 ? 0 : v > m ? m : v;
  const smooth = (x, y, s, k) => { const X = fl(x / s), Y = fl(y / s), f = x / s - X, g = y / s - Y, m = f * f * (3 - 2 * f), l = g * g * (3 - 2 * g); return (R(X, Y, k) * (1 - m) + R(X + 1, Y, k) * m) * (1 - l) + (R(X, Y + 1, k) * (1 - m) + R(X + 1, Y + 1, k) * m) * l };
  const at = (D, x, y) => lum(D, (clamp(fl(y * c), h - 1) * w + clamp(fl(x * c), w - 1)) * 4);
  // fine detail piles up over many photos, so the old picture gives some up and the new one arrives readable
  let ea = 0, eb = 0; for (let i = 0; i < A.length; i += 260) { ea += Math.abs(lum(A, i) - lum(LA, i)); eb += Math.abs(lum(B, i) - lum(LB, i)) }
  const many = A.length / 260, keepA = Math.min(.92, .042 / (ea / many + .001)), keepB = Math.min(1.15, Math.max(.8, .05 / (eb / many + .001)));
  // slow fields: how much of each, and how far the light of one pushes the other
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const o = (y * gw + x) * N, la = at(LA, x, y), lb = at(LB, x, y), p = clamp(t * 1.9 - .9 * smooth(x, y, 17, 1), 1), e = p * p * (3 - 2 * p);
    const v = .62 * smooth(x, y, 30, 2) + .38 * smooth(x, y, 9, 3) - .5 + (lb - la) * .45, m = 1 / (1 + Math.exp(-v * 7)), push = w * .3 * e, k = 2.5;
    F[o] = m * e; F[o + 1] = e;
    F[o + 2] = (at(LB, x + k, y) - at(LB, x - k, y)) * push + (smooth(x, y, 12, 4) - .5) * w * .03 * e; F[o + 3] = (at(LB, x, y + k) - at(LB, x, y - k)) * push;
    F[o + 4] = (at(LA, x + k, y) - at(LA, x - k, y)) * push * .7; F[o + 5] = (at(LA, x, y + k) - at(LA, x, y - k)) * push * .7 + (smooth(x, y, 12, 5) - .5) * w * .03 * e;
    F[o + 6] = la * (1 - m * e) + lb * m * e;
  }
  // sharp accidents on top: torn lines, slipped blocks, light running down
  const tear = Array.from({ length: rows }, (_, y) => { const g = fl(y / (1 + fl(R(1, fl(y / 6), 7) * 3))); return R(2, g, 8) < .09 * t ? (R(3, g, 9) - .5) * w * .13 : 0 });
  const slipX = new Float32Array(cols * rows), slipY = slipX.slice(), run = slipX.slice(), from = new Int16Array(cols * rows);
  for (let i = 0; i < 26 * t; i++) { const bw = 2 + fl(R(i, 1, 20) ** 2 * 15), bh = 1 + fl(R(i, 2, 20) ** 2 * 5), x0 = fl(R(i, 3, 20) * cols), y0 = fl(R(i, 4, 20) * rows), sx = (R(i, 5, 20) - .5) * w * .2, sy = (R(i, 6, 20) - .5) * h * .05; for (let y = y0; y < Math.min(rows, y0 + bh); y++) for (let x = x0; x < Math.min(cols, x0 + bw); x++) { slipX[y * cols + x] = sx; slipY[y * cols + x] = sy } }
  for (let i = 0; i < 44 * t; i++) { const x = fl(R(i, 1, 21) * cols), y0 = fl(R(i, 2, 21) * rows), len = 4 + fl(R(i, 3, 21) ** 2 * 30); for (let j = 0; j < len && y0 + j < rows; j++) { const k = (y0 + j) * cols + x; run[k] = .85 * (1 - j / len); from[k] = y0 } }
  let s1 = 0, s2 = 0, n = 0; const f = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const gy = y / c, Y = fl(gy), v = gy - Y, cy = Math.min(rows - 1, Y), ty = tear[cy];
    for (let x = 0; x < w; x++) {
      const gx = x / c, X = fl(gx), u = gx - X, o = (Y * gw + X) * N, q = o + gw * N, w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v; for (let i = 0; i < N; i++) f[i] = F[o + i] * w0 + F[o + N + i] * w1 + F[q + i] * w2 + F[q + N + i] * w3;
      const k = cy * cols + Math.min(cols - 1, X), z = run[k], sx = x + ty + slipX[k], sy = y + slipY[k] + ((from[k] + .5) * c - y) * (z > 0 ? z : 0);
      const ia = (clamp(fl(sy + f[3]), h - 1) * w + clamp(fl(sx + f[2]), w - 1)) * 4, ib = (clamp(fl(sy + f[5]), h - 1) * w + clamp(fl(sx + f[4]), w - 1)) * 4, sp = fl((ty || slipX[k] ? .006 : 0) * w) * 4;
      const m = f[0], e = f[1], ga = 1 + (keepA * (1 - .55 * m) - 1) * e, gb = e * keepB * (.55 + .45 * m), p = (y * w + x) * 4;
      for (let j = 0; j < 3; j++) { const ja = clamp(ia + (j - 1) * sp, O.length - 4) + j, jb = clamp(ib + (1 - j) * sp, O.length - 4) + j; O[p + j] = LA[ja] * (1 - m) + LB[jb] * m + (A[ja] - LA[ja]) * ga + (B[jb] - LB[jb]) * gb }
      O[p + 3] = 255; if (!(x & 7 | y & 7)) { const l = lum(O, p); s1 += l; s2 += l * l; n++ }
    }
  }
  // mixing greys a picture; give back the contrast and colour it lost
  const chroma = D => { let s = 0, k = 0; for (let i = 0; i < D.length; i += 516) { s += Math.max(D[i], D[i + 1], D[i + 2]) - Math.min(D[i], D[i + 1], D[i + 2]); k++ } return s / k / 255 };
  const mean = s1 / n, dev = Math.sqrt(s2 / n - mean * mean), want = D => { let p = 0, q = 0, k = 0; for (let i = 0; i < D.length; i += 516) { const l = lum(D, i); p += l; q += l * l; k++ } return [p / k, Math.sqrt(q / k - (p / k) ** 2)] }, [ma, da] = want(A), [mb, db] = want(B);
  const gain = 1 + (Math.min(1.45, Math.max(1, Math.max(da, db, .2) / Math.max(.02, dev))) - 1) * t, sat = 1 + (Math.min(1.35, Math.max(.7, (chroma(A) + chroma(B)) / 2 / Math.max(.01, chroma(O)) / gain)) - 1) * t, mid = mean * 255, to = mid + ((ma + mb) / 2 * .5 + .2 - mean) * 255 * .5 * t;
  for (let i = 0; i < O.length; i += 4) { const l = O[i] * .3 + O[i + 1] * .59 + O[i + 2] * .11; for (let j = 0; j < 3; j++) O[i + j] = to + (l - mid) * gain + (O[i + j] - l) * gain * sat }
  return out;
}
