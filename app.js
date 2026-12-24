'use strict';
const KEEP = Math.pow(.25, 1 / 24);   // light left after one full listen (24 listens leave a quarter)
const READY = .2501, MAX = 50, RATE = 32000;
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const ls = { get: k => { try { return localStorage[k] } catch { } }, set: (k, v) => { try { localStorage[k] = v } catch { } } };
let lang = ls.get('rh-lang') || (/^fa/.test(navigator.language) ? 'fa' : 'en'), T, frames = [], saved = true;

/* ---------- storage: the one part to replace when a shared server exists ---------- */
const store = {
  db: null, mem: new Map(),
  async open() {
    try {
      this.db = await new Promise((ok, no) => { const q = indexedDB.open('rooye-ham', 1); q.onupgradeneeded = () => q.result.createObjectStore('frames', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) });
    } catch { saved = false }
  },
  run(mode, f) { return new Promise((ok, no) => { const t = this.db.transaction('frames', mode), q = f(t.objectStore('frames')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error) }) },
  async all() { return this.db ? this.run('readonly', s => s.getAll()) : [...this.mem.values()] },
  async put(f) { if (this.db) try { return await this.run('readwrite', s => s.put(f)) } catch { saved = false } this.mem.set(f.id, f) },
  async del(id) { this.mem.delete(id); if (this.db) await this.run('readwrite', s => s.delete(id)) }
};
const uid = () => crypto.getRandomValues(new Uint32Array(2)).join('');
const seed = (n, plays) => ({ id: 's' + n, photo: `seed-${n}.jpg`, audio: `seed-${n}.mp3`, light: KEEP ** plays, sample: true });
const seeds = () => [[seed(4, 1)], [seed(3, 24), seed(5, 2)], [seed(7, 4)], [seed(1, 10)], [seed(2, 24)], [seed(6, 3)]].map((layers, i) => ({ id: 'seed' + i, at: 9 - i, layers }));

/* ---------- picture: every layer adds its remaining light, like film ---------- */
const imgs = new Map();
function picture(l) {
  if (!imgs.has(l.id)) imgs.set(l.id, new Promise((ok, no) => { const i = new Image; i.onload = () => ok(i); i.onerror = no; i.src = typeof l.photo === 'string' ? l.photo : URL.createObjectURL(l.photo) }));
  return imgs.get(l.id);
}
const grain = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), d = x.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() ** 3 * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255 } x.putImageData(d, 0, 0); return c })();
const shown = f => f.layers.filter(l => !l.hidden);
async function paint(canvas, layers, width, light = l => l.light) {
  const got = await Promise.all(layers.map(picture)), a = got[0], ratio = Math.min(1.8, Math.max(.66, a.width / a.height));
  const w = Math.round(width), h = Math.round(w / ratio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const x = canvas.getContext('2d'); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'screen';
  got.forEach((im, i) => { const s = Math.max(w / im.width, h / im.height); x.globalAlpha = Math.max(.015, Math.min(1, light(layers[i]))); x.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s) });
  x.globalAlpha = .16 * (1 - light(layers.at(-1))); x.fillStyle = x.createPattern(grain, 'repeat'); x.fillRect(0, 0, w, h);
}

/* ---------- sound: quieter, duller and noisier as the light goes ---------- */
let ac, playing = null;
const audio = () => { ac ||= new (window.AudioContext || webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac };
const decoded = new Map();
function sound(l) {
  if (!decoded.has(l.id)) decoded.set(l.id, (typeof l.audio === 'string' ? fetch(l.audio).then(r => r.arrayBuffer()) : l.audio.arrayBuffer()).then(b => audio().decodeAudioData(b)).catch(e => { decoded.delete(l.id); throw e }));
  return decoded.get(l.id);
}
function voice(buf, light, out, off = 0, dur) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 500 + 15500 * light ** 1.6; g.gain.value = .12 + .88 * light;
  s.connect(f).connect(g).connect(out); s.start(0, off, dur); return s;
}
function hiss(light, out, secs) {
  const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; g.gain.value = .022 * (1 - light); s.connect(g).connect(out); s.start(); s.stop(ac.currentTime + secs); return s;
}
function stop() { if (!playing) return; playing.off = true; playing.nodes.forEach(n => { try { n.stop() } catch { } }); cancelAnimationFrame(playing.raf); playing = null; $('prog').style.width = 0; $('play').textContent = T.play }

/* ---------- wall ---------- */
async function wall() {
  const box = $('wall'); box.textContent = '';
  for (const f of frames.filter(f => shown(f).length).sort((a, b) => b.at - a.at)) {
    const ls = shown(f), b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span'), notes = [];
    b.className = 'frame'; c.width = 400; c.height = 300;
    if (ls.length > 1) notes.push(T.layers(ls.length)); if (ls.at(-1).light <= READY) notes.push(T.waiting); if (ls.some(l => l.mine)) notes.push(T.yours); else if (ls.every(l => l.sample)) notes.push(T.sample);
    s.textContent = notes.join(lang === 'fa' ? '، ' : ', '); b.setAttribute('aria-label', T.openLabel + (notes.length ? ': ' + s.textContent : ''));
    b.append(c, s); b.onclick = () => open(f); box.append(b);
    paint(c, ls, 720).catch(() => b.remove());
  }
}

/* ---------- looking and listening ---------- */
let now;
const today = () => new Date().toLocaleDateString('en-CA');
const marked = f => ls.get('rh-' + f.id) === f.layers.length + today();
const redraw = k => paint($('big'), shown(now), Math.min(1400, innerWidth * devicePixelRatio), k ? l => l.light * k : undefined);
const topLight = f => shown(f).at(-1).light;
function open(f) { now = f; $('state').textContent = topLight(f) <= READY ? T.ready : T.idle; $('play').textContent = T.play; $('view').showModal(); redraw() }
async function wear(f, n) { f.layers.forEach(l => l.light *= KEEP ** n); await store.put(f); redraw() }
$('play').onclick = async () => {
  if (playing) { stop(); $('state').textContent = T.idle; return }
  const f = now, me = playing = { nodes: [], raf: 0 }; audio(); $('play').textContent = T.stop; $('state').textContent = marked(f) ? T.again : T.listening;
  try {
    const layers = shown(f), bufs = await Promise.all(layers.map(sound)); if (me.off) return;
    const secs = Math.min(MAX, Math.max(...bufs.map(b => b.duration))), t0 = ac.currentTime, out = ac.destination, fresh = !marked(f);
    me.nodes = bufs.map((b, i) => voice(b, layers[i].light, out, 0, MAX)); me.nodes.push(hiss(topLight(f), out, secs));
    const step = async () => {
      if (me.off) return; const p = Math.min(1, (ac.currentTime - t0) / secs); $('prog').style.width = p * 100 + '%';
      if (p < 1) { me.raf = requestAnimationFrame(step); return }
      stop(); if (!fresh) return; ls.set('rh-' + f.id, f.layers.length + today()); await wear(f, 1);
      $('state').textContent = topLight(f) <= READY ? T.ready : T.darker; wall();
    }; step();
  } catch { if (!me.off) { stop(); $('state').textContent = T.eBadAudio } }
};
$('skip').onclick = async () => { const from = 1, to = KEEP ** 6, t0 = performance.now(), f = now; stop(); $('skip').disabled = true;
  if (!calm) await new Promise(ok => { const s = t => { const p = Math.min(1, (t - t0) / 900); if (now === f) redraw(from + (to - from) * p); p < 1 ? requestAnimationFrame(s) : ok() }; requestAnimationFrame(s) });
  await wear(f, 6); $('skip').disabled = false; $('state').textContent = topLight(f) <= READY ? T.ready : T.darker; wall() };
$('report').onclick = async () => { stop(); const l = shown(now).at(-1); l.hidden = true; await store.put(now); await wall(); if (shown(now).length) { redraw(); $('state').textContent = T.reported } else $('view').close() };
$('view').addEventListener('close', stop);

/* ---------- leaving a photo and a sound ---------- */
let pic = null, clip = null, recorder = null, test = null;
async function takePhoto(file) {
  if (!file) return; $('err').textContent = '';
  try {
    const url = URL.createObjectURL(file), im = new Image; im.src = url; await im.decode();
    const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = $('prev'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    pic = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .86)); // redrawing also drops the location stored in phone photos
    c.hidden = false; $('dropT').hidden = true;
  } catch { pic = null; $('prev').hidden = true; $('dropT').hidden = false; $('err').textContent = T.eBadPhoto }
}
async function takeAudio(blob) {
  if (!blob) return; $('err').textContent = ''; hush();
  try { clip = await audio().decodeAudioData(await blob.arrayBuffer()) } catch { clip = null; $('err').textContent = T.eBadAudio }
  const long = clip && clip.duration > MAX + .3; $('from').max = long ? clip.duration - MAX : 0; $('from').value = 0; $('trim').hidden = !long;
  $('wave').hidden = $('hear').hidden = !clip; $('aMsg').textContent = !clip ? '' : long ? T.long : T.secs(Math.max(1, Math.round(clip.duration))); if (clip) drawWave();
}
function drawWave() {
  const c = $('wave'), w = c.width = c.clientWidth * 2 || 1200, h = c.height = 128, x = c.getContext('2d'), d = clip.getChannelData(0), n = Math.floor(w / 8), a = +$('from').value, b = a + MAX, bars = [];
  for (let i = 0; i < n; i++) { let m = 0; const s = Math.floor(d.length / n), q = Math.max(1, s >> 7); for (let j = i * s; j < (i + 1) * s; j += q) m = Math.max(m, Math.abs(d[j])); bars.push(m) }
  const top = Math.max(.01, ...bars); bars.forEach((m, i) => { const t = i / n * clip.duration; x.fillStyle = t >= a && t <= b ? '#fff0e8' : '#7c1c15'; const v = Math.max(4, m / top * h * .94); x.fillRect(i * 8, (h - v) / 2, 5, v) });
}
function wav(buf, off) {
  const n = Math.floor(Math.min(MAX, buf.duration - off) * RATE), k = buf.sampleRate / RATE, a = Math.floor(off * buf.sampleRate), v = new DataView(new ArrayBuffer(44 + n * 2)), ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const p = a + i * k, j = Math.floor(p), r = p - j; let m = 0; for (const c of ch) m += (c[j] || 0) * (1 - r) + (c[j + 1] || 0) * r; m = Math.max(-1, Math.min(1, m / ch.length)); v.setInt16(44 + i * 2, m * 32767, true) }
  return new Blob([v], { type: 'audio/wav' });
}
const hush = () => { if (test) { try { test.stop() } catch { } test = null } };
$('photo').onchange = e => takePhoto(e.target.files[0]);
$('audio').onchange = e => { takeAudio(e.target.files[0]); e.target.value = '' };
$('from').oninput = () => { hush(); drawWave() };
$('hear').onclick = () => { const was = test; hush(); if (was) return; audio(); const s = test = voice(clip, 1, ac.destination, +$('from').value, MAX); s.onended = () => { if (test === s) test = null } };
for (const e of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(e, v => { v.preventDefault(); $('drop').classList.toggle('over', e === 'dragover'); if (e === 'drop') takePhoto(v.dataTransfer.files[0]) });
$('rec').onclick = async () => {
  if (recorder) { recorder.stop(); return }
  hush(); $('err').textContent = ''; let mic;
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { $('err').textContent = T.eMic; return }
  if (!$('put').open) { mic.getTracks().forEach(t => t.stop()); return }
  const parts = [], r = recorder = new MediaRecorder(mic); let left = MAX; const label = () => $('rec').textContent = T.recStop(left);
  label(); $('rec').classList.add('on'); const tick = setInterval(() => { left--; label(); if (left <= 0 && r.state !== 'inactive') r.stop() }, 1000);
  r.ondataavailable = e => parts.push(e.data);
  r.onstop = () => { clearInterval(tick); mic.getTracks().forEach(t => t.stop()); recorder = null; $('rec').classList.remove('on'); $('rec').textContent = T.rec; if ($('put').open) takeAudio(new Blob(parts, { type: r.mimeType })) };
  r.start();
};
function reset() { pic = clip = null; $('form').reset(); for (const i of ['prev', 'wave', 'trim', 'hear']) $(i).hidden = true; $('dropT').hidden = false; $('aMsg').textContent = $('err').textContent = '' }
$('agree').onchange = () => $('err').textContent = '';
$('add').onclick = () => { reset(); $('put').showModal() };
$('put').addEventListener('close', () => { hush(); if (recorder) recorder.stop() });
$('form').onsubmit = async e => {
  e.preventDefault(); if (recorder) recorder.stop();
  const bad = !pic ? T.ePhoto : !clip ? T.eAudio : !$('agree').checked ? T.eAgree : ''; $('err').textContent = bad; if (bad) return;
  hush(); $('send').disabled = true; $('send').textContent = T.working; await new Promise(r => setTimeout(r, 30));
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(6))].map(n => abc[n % abc.length]).join('');
  const layer = { id: uid(), photo: pic, audio: wav(clip, +$('from').value), light: 1, mine: true, code };
  // the darkest ready frame receives it; nobody chooses
  const target = frames.filter(f => shown(f).length && topLight(f) <= READY).sort((a, b) => topLight(a) - topLight(b))[0];
  const f = target || { id: uid(), layers: [] }; f.layers.push(layer); f.at = Date.now(); if (!target) frames.push(f);
  await store.put(f); $('send').disabled = false; $('send').textContent = T.expose; $('put').close();
  $('doneT').textContent = target ? T.onto : T.alone; $('code').textContent = code; $('done').showModal(); wall(); if (!saved) $('doneT').textContent += ' ' + T.noSave;
  const t0 = performance.now(), size = Math.min(1400, innerWidth * devicePixelRatio), show = async t => { const p = calm ? 1 : Math.min(1, Math.max(0, t - t0 - 500) / 3500); await paint($('born'), shown(f), size, l => l === layer ? p : l.light); if (p < 1 && $('done').open) requestAnimationFrame(show) }; show(t0);
};

/* ---------- taking it back ---------- */
$('delBtn').onclick = () => { $('delForm').reset(); $('delMsg').textContent = ''; $('del').showModal() };
$('delForm').onsubmit = async e => {
  e.preventDefault(); const code = $('delCode').value.trim().toUpperCase(), f = frames.find(f => f.layers.some(l => l.code && l.code === code));
  if (!f) { $('delMsg').textContent = T.delNo; return }
  f.layers = f.layers.filter(l => l.code !== code); if (f.layers.length) await store.put(f); else { frames = frames.filter(g => g !== f); await store.del(f.id) }
  $('delMsg').textContent = T.delOk; wall();
};

/* ---------- words and start ---------- */
function speak() {
  T = TEXT[lang]; document.documentElement.lang = lang; document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr'; document.title = T.name;
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = T[e.dataset.t]);
  document.querySelectorAll('[data-list]').forEach(u => u.replaceChildren(...T[u.dataset.list].map(t => Object.assign(document.createElement('li'), { textContent: t }))));
  $('lang').textContent = T.other; $('lang').lang = lang === 'fa' ? 'en' : 'fa';
}
$('lang').onclick = () => { lang = lang === 'fa' ? 'en' : 'fa'; ls.set('rh-lang', lang); speak(); wall() };
$('rulesBtn').onclick = () => $('rules').showModal();
document.querySelectorAll('dialog').forEach(d => { d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close() }) });
(async () => { speak(); await store.open(); try { frames = await store.all() } catch { saved = false } if (!frames.length) { frames = seeds(); for (const f of frames) await store.put(f) } wall() })();
