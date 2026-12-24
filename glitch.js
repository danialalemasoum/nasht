'use strict';
// Two pictures eat into each other. a = the picture so far, b = the new photo, t = 0..1 how far it has gone.
// The same seed always gives the same result, at any size.
function rnd(seed) { return (x, y, k) => { let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(k + seed, 3266489917); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 } }
function merge(a, b, seed, t) {
  const w = a.width, h = a.height, A = a.data, B = b.data, out = new ImageData(w, h), O = out.data;
  const cols = 120, c = w / cols, rows = Math.ceil(h / c), n = cols * rows, R = rnd(seed), la = new Float32Array(n), lb = new Float32Array(n), score = new Float32Array(n);
  const lum = (D, i) => (D[i] * .3 + D[i + 1] * .59 + D[i + 2] * .11) / 255, fl = Math.floor;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = y * cols + x; let p = 0, q = 0;
    for (const [u, v] of [[.2, .2], [.8, .2], [.5, .5], [.2, .8], [.8, .8]]) { const i = (Math.min(h - 1, fl((y + v) * c)) * w + Math.min(w - 1, fl((x + u) * c))) * 4; p += lum(A, i); q += lum(B, i) }
    la[k] = p / 5; lb[k] = q / 5;
  }
  const smooth = (x, y, s, k) => { const X = fl(x / s), Y = fl(y / s), f = x / s - X, g = y / s - Y, m = f * f * (3 - 2 * f), l = g * g * (3 - 2 * g); return (R(X, Y, k) * (1 - m) + R(X + 1, Y, k) * m) * (1 - l) + (R(X, Y + 1, k) * (1 - m) + R(X + 1, Y + 1, k) * m) * l };
  // each block goes to one picture: big drifts, torn slabs, single blocks, and whichever is brighter there pushes harder
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const k = y * cols + x;
    score[k] = .5 * smooth(x, y, 26, 1) + .2 * R(fl((x + fl(R(0, fl(y / 3), 2) * 16)) / 16), fl(y / 3), 3) + .06 * R(x, y, 4) + .3 * (lb[k] - la[k]) }
  const sorted = Float32Array.from(score).sort(), cut = t <= 0 ? 9 : sorted[Math.min(n - 1, fl(n * (1 - .54 * t)))];
  const own = new Uint8Array(n), hold = new Int16Array(n).fill(-1), melt = new Float32Array(n);
  for (let k = 0; k < n; k++) { own[k] = score[k] > cut ? 1 : 0; melt[k] = Math.max(0, 1 - Math.abs(score[k] - cut) / .05) * Math.min(1, t * 3) }
  // where they touch, some columns run down like wet emulsion
  for (let y = 1; y < rows; y++) for (let x = 0; x < cols; x++) { const k = y * cols + x;
    if (own[k] !== own[k - cols] && R(fl(x / 3), y, 5) < .34) { const len = 2 + fl(R(fl(x / 3), y, 6) ** 2 * 20 * t); for (let j = 0; j < len && y + j < rows; j++) { const m = k + j * cols; if (hold[m] < 0) { hold[m] = y - 1; own[m] = own[k - cols] } } } }
  const tear = Array.from({ length: rows }, (_, y) => { const g = fl(y / (1 + fl(R(1, fl(y / 7), 7) * 4))); return R(2, g, 8) < .16 * t ? (R(3, g, 9) - .5) * w * .16 : 0 });
  for (let y = 0; y < h; y++) { const cy = Math.min(rows - 1, fl(y / c)), ty = tear[cy];
    for (let x = 0; x < w; x++) {
      const cx = Math.min(cols - 1, fl(x / c)), k = cy * cols + cx, D = own[k] ? B : A, E = own[k] ? A : B, m = melt[k], o = (y * w + x) * 4;
      const push = m * (own[k] ? la[k] - .5 : lb[k] - .5) * w * .07, wob = m * (R(cx >> 1, cy, 10) - .5) * w * .03;
      const X = v => { v = fl(v); return v < 0 ? -v % w : v >= w ? w - 1 - (v - w) % w : v };
      const sy = hold[k] >= 0 ? Math.min(h - 1, fl((hold[k] + .5) * c)) : Math.max(0, Math.min(h - 1, fl(y + wob))), sx = x + ty + push, sp = (m * .006 + (ty ? .007 : 0)) * w;
      const i = (sy * w + X(sx)) * 4, i1 = (sy * w + X(sx + sp)) * 4, i2 = (sy * w + X(sx - sp)) * 4;
      let r = D[i1], g = D[i + 1], u = D[i2 + 2];
      const j = (y * w + X(x + ty)) * 4;
      if (R(cx >> 2, cy >> 1, 11) < .2 * Math.min(1, t * 2) && m > .05) { // the light of one, the colour of the other
        const L = (r * .3 + g * .59 + u * .11), M = E[j] * .3 + E[j + 1] * .59 + E[j + 2] * .11; r = L + (E[j] - M) * 1.25; g = L + (E[j + 1] - M) * 1.25; u = L + (E[j + 2] - M) * 1.25 }
      else { const f = .16 * t; r = Math.max(r, E[j] * f * 2.2 + r * (1 - f)); g = Math.max(g, E[j + 1] * f * 2.2 + g * (1 - f)); u = Math.max(u, E[j + 2] * f * 2.2 + u * (1 - f)) } // a trace of the loser stays
      O[o] = r; O[o + 1] = g; O[o + 2] = u; O[o + 3] = 255;
    } }
  return out;
}
