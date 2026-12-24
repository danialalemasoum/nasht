'use strict';
const W = 1200, H = 900, MAX = 50, RATE = 12000, START = 'seed-4.jpg';
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const ls = { get: k => { try { return localStorage[k] } catch { } }, set: (k, v) => { try { localStorage[k] = v } catch { } } };
let lang = ls.get('rh-lang') || (/^fa/.test(navigator.language) ? 'fa' : 'en'), T, layers = [], saved = true, busy = true;

/* ---------- storage: this browser alone, or one shared picture for everyone ---------- */
const shared = !!(SERVER.url && SERVER.key);
const db = { // keeps photos in this browser: the originals in test mode, downloaded copies when shared
  name: shared ? 'rooye-ham-seen' : 'rooye-ham-one', key: shared ? 'id' : 'at', db: null,
  async open() { this.db = await new Promise((ok, no) => { const q = indexedDB.open(this.name, 1); q.onupgradeneeded = () => q.result.createObjectStore('layers', { keyPath: this.key }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) }) },
  run(mode, f) { return new Promise((ok, no) => { if (!this.db) return no(Error('closed')); const t = this.db.transaction('layers', mode), q = f(t.objectStore('layers')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error) }) }
};
const local = {
  async all() { const l = await db.run('readonly', s => s.getAll()); return { layers: l, total: l.length } },
  async put(l) { try { await db.run('readwrite', s => s.put(l)) } catch { saved = false } },
  sound: async l => l.audio,
  async takeBack(code) { const l = layers.find(l => l.code === code); if (l) await db.run('readwrite', s => s.delete(l.at)).catch(() => { }); return !!l },
  async clear() { await db.run('readwrite', s => s.clear()).catch(() => { }) }
};
const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) };
const blobOf = (s, type) => new Blob([Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0))], { type });
async function ask(name, body = {}) {
  const r = await fetch(`${SERVER.url}/rest/v1/rpc/rooye_${name}`, { method: 'POST', headers: { apikey: SERVER.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) });
  const v = r.status === 204 ? null : await r.json().catch(() => null); if (!r.ok) throw Object.assign(Error(v?.message || r.status), { why: v?.hint }); return v;
}
const remote = {
  async all() {
    const rows = await ask('wall'), have = new Map((await db.run('readonly', s => s.getAll()).catch(() => layers)).map(l => [l.id, l.photo])), miss = rows.filter(r => !have.has(r.id)).map(r => r.id);
    if (miss.length) for (const p of await ask('photos', { ids: miss })) { const photo = blobOf(p.photo, 'image/jpeg'); have.set(p.id, photo); db.run('readwrite', s => s.put({ id: p.id, photo })).catch(() => { }) }
    for (const id of have.keys()) if (!rows.some(r => r.id === id)) db.run('readwrite', s => s.delete(id)).catch(() => { }); // removed photos leave this browser too
    return { layers: rows.filter(r => have.has(r.id)).map(r => ({ id: r.id, seed: r.seed, photo: have.get(r.id), audio: r.sound, geo: r.lat === null ? null : { lat: +r.lat, lng: +r.lng } })), total: rows.length ? rows[0].total : 0 };
  },
  async put(l) { l.id = await ask('add', { photo: await b64(l.photo), sound: l.audio ? await b64(l.audio) : null, seed: l.seed, code: l.code, lat: l.geo?.lat ?? null, lng: l.geo?.lng ?? null }); await db.run('readwrite', s => s.put({ id: l.id, photo: l.photo })).catch(() => { }) },
  async sound(l) { return l.wav ||= blobOf(await ask('sound', { layer: l.id }), 'audio/wav') },
  takeBack: code => ask('take_back', { code }),
  report: l => ask('report', { layer: l.id })
};
const store = shared ? remote : local, same = (a, b) => shared ? a.id === b.id : a.at === b.at;
// bring the picture up to date: new photos are eaten one by one, removed ones mean painting it again
let total = 0;
async function sync() {
  const next = await store.all(), old = layers.filter(l => next.layers.some(n => same(l, n))), oldest = next.layers[0]?.id ?? 0, gone = layers.some(l => !old.includes(l) && !(shared && l.id < oldest && next.layers.length === 12));
  const fresh = next.layers.filter(n => !layers.some(l => same(l, n))); if (!gone && !fresh.length) { total = next.total; return tell() }
  if (gone || fresh.length > 3 || !now) { layers = next.layers; total = next.total; geo(); return rebuild().then(tell) }
  for (const l of fresh) { geo(l); await eat(l); layers.push(l) } layers = next.layers.map(n => layers.find(l => same(l, n))); total = next.total; geo(); tell();
}
const trouble = e => e.why === 'slow' ? T.eSlow : e.why === 'full' ? T.eFull : T.eServer;

/* ---------- the one picture ---------- */
const view = $('one').getContext('2d');
let now; // the finished picture, as pixels
async function pixels(src, w = W, h = H) {
  const im = new Image, url = typeof src === 'string' ? src : URL.createObjectURL(src); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }), s = Math.max(w / im.width, h / im.height);
  x.imageSmoothingQuality = 'high'; x.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s); if (url !== src) URL.revokeObjectURL(url); return x.getImageData(0, 0, w, h);
}
async function rebuild() { now = await pixels(START); for (const l of layers) { now = merge(now, await pixels(l.photo), l.seed, 1); await new Promise(r => setTimeout(r)) } view.putImageData(now, 0, 0) }
const small = d => { const a = document.createElement('canvas'); a.width = W; a.height = H; a.getContext('2d').putImageData(d, 0, 0); const b = document.createElement('canvas'); b.width = W / 2; b.height = H / 2; const x = b.getContext('2d', { willReadFrequently: true }); x.drawImage(a, 0, 0, W / 2, H / 2); return x.getImageData(0, 0, W / 2, H / 2) };
/* ---------- where: blue coordinates drifting over the picture ---------- */
const anywhere = seed => { const R = rnd(seed); return { lat: +(R(1, 1, 90) * 150 - 70).toFixed(2), lng: +(R(2, 1, 90) * 360 - 180).toFixed(2) } };
const say = g => `${Math.abs(g.lat).toFixed(2)}° ${g.lat < 0 ? 'S' : 'N'}  ${Math.abs(g.lng).toFixed(2)}° ${g.lng < 0 ? 'W' : 'E'}`;
function geo(extra) {
  const all = [{ seed: 5 }, ...layers, ...(extra ? [extra] : [])].slice(-7).reverse(), box = $('geo'); box.textContent = '';
  all.forEach((l, i) => { const p = document.createElement('p'), R = rnd(l.seed), size = i ? 2.2 + R(3, 1, 90) * 2.6 : 9, secs = i ? 50 + R(4, 1, 90) * 70 : 46;
    p.style.cssText = `font-size:max(${size}cqw,11px);top:${i ? [70, 14, 82, 26, 60, 4][i - 1] + R(5, 1, 90) * 3 : 41}%;--gap:${i ? 14 + R(6, 1, 90) * 26 : 9}cqw;animation-duration:${secs}s;animation-delay:-${R(7, 1, 90) * secs}s`; if (R(8, 1, 90) < .4) p.className = 'back';
    const text = say(l.geo || anywhere(l.seed)); for (let k = 0; k < 4; k++) p.append(Object.assign(document.createElement('span'), { textContent: text })); box.append(p) });
  if (!extra || calm) return; const first = [...box.firstChild.children], text = first[0].textContent, t0 = Date.now(); // the new one searches before it settles
  const id = setInterval(() => { const k = (Date.now() - t0) / 4200; if (k >= 1 || !first[0].isConnected) clearInterval(id); const s = text.replace(/\d/g, (d, i) => i / text.length < k ? d : Math.floor(Math.random() * 10)); first.forEach(e => e.textContent = k >= 1 ? text : s) }, 70);
}
async function readGeo(file) { // GPS position inside a JPEG, rounded to about a kilometre before anything else sees it
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer()); if (v.getUint16(0) !== 0xFFD8) return null; let o = 2;
    while (o < v.byteLength - 10 && v.getUint16(o) !== 0xFFE1) { if (v.getUint8(o) !== 0xFF) return null; o += 2 + v.getUint16(o + 2) } const b = o + 10; if (v.getUint32(o + 4) !== 0x45786966) return null;
    const le = v.getUint16(b) === 0x4949, u2 = p => v.getUint16(p, le), u4 = p => v.getUint32(p, le), tags = d => { const m = {}; for (let i = 0, n = u2(d); i < n; i++) m[u2(d + 2 + i * 12)] = d + 2 + i * 12 + 8; return m };
    const gps = tags(b + u4(b + 4))[0x8825]; if (!gps) return null; const g = tags(b + u4(gps)); if (!g[2] || !g[4]) return null;
    const deg = p => { const q = b + u4(p), f = i => u4(q + i * 8) / (u4(q + i * 8 + 4) || 1); return f(0) + f(1) / 60 + f(2) / 3600 }, ch = p => String.fromCharCode(v.getUint8(p));
    const lat = deg(g[2]) * (ch(g[1]) === 'S' ? -1 : 1), lng = deg(g[4]) * (ch(g[3]) === 'W' ? -1 : 1); if (!isFinite(lat + lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng)) return null;
    return { lat: +lat.toFixed(2), lng: +lng.toFixed(2) };
  } catch { return null }
}
async function eat(l) {
  const b = await pixels(l.photo), full = merge(now, b, l.seed, 1);
  if (!calm) {
    const p = small(now), q = small(b), c = document.createElement('canvas'); c.width = W / 2; c.height = H / 2; const x = c.getContext('2d'), soft = [soften(p), soften(q)], t0 = performance.now(); view.imageSmoothingEnabled = false;
    // it moves in stutters, not smoothly
    await new Promise(ok => { const step = t => { const k = Math.min(1, Math.max(0, (t - t0) / 4200)), g = Math.min(1, Math.floor(k * 34) / 34); x.putImageData(merge(p, q, l.seed, g ** 1.3, soft), 0, 0); view.drawImage(c, 0, 0, W, H);
      if (Math.random() < .3) { const y = Math.random() * H, h = 8 + Math.random() * 70; view.drawImage($('one'), 0, y, W, h, (Math.random() - .5) * 160, y, W, h) } k < 1 ? setTimeout(() => requestAnimationFrame(step), 50) : ok() }; requestAnimationFrame(step) });
  }
  now = full; view.putImageData(now, 0, 0);
}
// now and then the picture twitches
if (!calm) setInterval(async () => { if (busy || document.hidden) return; for (let i = 0; i < 4 && !busy; i++) { view.putImageData(now, 0, 0); for (let j = 0; j < 3; j++) { const y = Math.random() * H, h = 4 + Math.random() * 46; view.drawImage($('one'), 0, y, W, h, (Math.random() - .5) * 90, y, W, h) } await new Promise(r => setTimeout(r, 55)) } if (!busy) view.putImageData(now, 0, 0) }, 6500);

/* ---------- sound: everyone at once, cutting each other off ---------- */
let ac, playing = null;
const audio = () => { ac ||= new (window.AudioContext || webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac };
function stop() { if (!playing) return; const p = playing; playing = null; p.forEach(n => { n.onended = null; try { n.stop() } catch { } }); $('play').textContent = T.play }
$('play').onclick = async () => {
  if (playing) return stop(); audio(); const me = playing = []; $('play').textContent = T.stop;
  try {
    const on = layers.filter(l => l.audio), bufs = await Promise.all(on.map(async l => audio().decodeAudioData(await (await store.sound(l)).arrayBuffer()))); if (playing !== me) return;
    const end = Math.min(MAX, Math.max(...bufs.map(b => b.duration))), t0 = ac.currentTime + .05, gains = bufs.map((b, i) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.connect(g).connect(ac.destination); g.gain.value = on.length > 1 ? 0 : 1; s.start(t0); s.stop(t0 + end); me.push(s); return g.gain });
    if (on.length > 1) { const R = rnd(on.at(-1).seed); for (let t = 0, i = 0; t < end; i++) { const live = bufs.map((b, j) => j).filter(j => bufs[j].duration > t), one = live[Math.floor(R(i, 1, 1) * live.length)], len = .08 + R(i, 2, 1) ** 3 * 2.2; gains.forEach((g, j) => g.setTargetAtTime(j === one ? 1 : R(i, j, 3) < .25 ? .5 : .1, t0 + t, .006)); t += len } }
    me[bufs.findIndex(b => b.duration === Math.max(...bufs.map(b => b.duration)))].onended = () => { if (playing === me) stop() };
  } catch { if (playing === me) { stop(); $('state').textContent = shared ? T.eServer : T.eBadAudio } }
};
function voice(buf, off) { const s = ac.createBufferSource(); s.buffer = buf; s.connect(ac.destination); s.start(0, off, MAX); return s }

/* ---------- adding a photo ---------- */
let spot = null, pic = null, clip = null, recorder = null, test = null;
async function takePhoto(file) {
  if (!file) return; $('err').textContent = '';
  try {
    const url = URL.createObjectURL(file), im = new Image; im.src = url; await im.decode();
    const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = $('prev'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    for (const q of [.82, .7, .55, .4]) { pic = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q)); if (pic.size < 400000) break } // redrawing also drops the location stored in phone photos
    c.hidden = false; $('dropT').hidden = true;
    spot = await readGeo(file); $('where').hidden = false; $('realBox').hidden = !spot; $('real').checked = !!spot; $('whereT').textContent = spot ? T.geoReal('\u2066' + say(spot) + '\u2069') : T.geoRandom;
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
  const top = Math.max(.01, ...bars); bars.forEach((m, i) => { const t = i / n * clip.duration; x.fillStyle = t >= a && t <= b ? '#000' : '#c4c4c4'; const v = Math.max(4, m / top * h * .94); x.fillRect(i * 8, (h - v) / 2, 5, v) });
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
$('hear').onclick = () => { const was = test; hush(); if (was) return; audio(); const s = test = voice(clip, +$('from').value); s.onended = () => { if (test === s) test = null } };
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
function reset() { pic = clip = spot = null; $('form').reset(); for (const i of ['where', 'prev', 'wave', 'trim', 'hear']) $(i).hidden = true; $('dropT').hidden = false; $('aMsg').textContent = $('err').textContent = '' }
$('agree').onchange = () => $('err').textContent = '';
const adders = document.querySelectorAll('.add');
for (const b of adders) b.onclick = () => { stop(); reset(); $('put').showModal() };
$('put').addEventListener('close', () => { hush(); if (recorder) recorder.stop() });
$('form').onsubmit = async e => {
  e.preventDefault(); if (recorder) { recorder.stop(); return }
  const bad = !pic ? T.ePhoto : !$('agree').checked ? T.eAgree : ''; $('err').textContent = bad; if (bad || busy) return; busy = true;
  hush(); $('send').disabled = true; $('send').textContent = T.working; await new Promise(r => setTimeout(r, 30));
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(6))].map(n => abc[n % abc.length]).join('');
  const l = { at: Date.now(), photo: pic, audio: clip && wav(clip, +$('from').value), seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 2, code, geo: spot && $('real').checked ? spot : null };
  tell(); try { await store.put(l) } catch (x) { busy = false; tell(); $('err').textContent = trouble(x); $('send').disabled = false; $('send').textContent = T.send; return }
  $('send').disabled = false; $('send').textContent = T.send; $('put').close(); $('codeBox').hidden = true; $('state').textContent = T.eating; $('one').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  try { if (!saved && !shared) throw 0; await sync() } catch { geo(l); await eat(l); layers.push(l); total++ } busy = false; tell(); $('state').textContent = T.done + (saved || shared ? '' : ' ' + T.noSave); $('code').textContent = code; $('codeBox').hidden = false;
};

/* ---------- taking photos out ---------- */
async function without(list) { stop(); busy = true; layers = list; total = list.length; tell(); geo(); await rebuild(); busy = false; tell(); $('codeBox').hidden = true; $('state').textContent = '' }
$('undo').onclick = async () => { if (busy) return; const l = layers.at(-1); busy = true; tell(); await store.takeBack(l.code); without(layers.slice(0, -1)) };
let sure;
const calmDown = () => { clearTimeout(sure); sure = 0; $('fresh').textContent = T.fresh };
$('fresh').onclick = async () => { if (!sure) { $('fresh').textContent = T.freshAsk; sure = setTimeout(calmDown, 4000); return } calmDown(); if (busy) return; busy = true; tell(); await store.clear(); without([]) };
$('delBtn').onclick = () => { $('delForm').reset(); $('delMsg').textContent = ''; $('del').showModal() };
$('delForm').onsubmit = async e => {
  e.preventDefault(); if (busy) return; const code = $('delCode').value.trim().toUpperCase(), l = layers.find(l => l.code === code); busy = true; tell(); $('delMsg').textContent = '';
  try { const ok = await store.takeBack(code); if (ok) { stop(); $('codeBox').hidden = true; $('state').textContent = ''; if (shared) await sync(); else await without(layers.filter(k => k !== l)) } $('delMsg').textContent = ok ? T.delOk : T.delNo } catch (x) { $('delMsg').textContent = trouble(x) }
  busy = false; tell();
};
$('report').onclick = async () => { const l = layers.at(-1); if (busy || !l) return; if (!sureR) { $('report').textContent = T.reportAsk; sureR = setTimeout(() => { sureR = 0; $('report').textContent = T.report }, 4000); return }
  clearTimeout(sureR); sureR = 0; $('report').textContent = T.report; busy = true; tell(); try { await store.report(l); await sync(); $('state').textContent = T.reported } catch (x) { $('state').textContent = trouble(x) } busy = false; tell() };
let sureR = 0;

/* ---------- words and start ---------- */
function tell() { $('count').textContent = T.count(total); $('one').setAttribute('aria-label', T.alt(total)); $('play').hidden = !layers.some(l => l.audio); adders.forEach(b => b.disabled = busy); places(); $('undo').disabled = $('fresh').disabled = busy || !layers.length }
// every photo in the picture, by where it says it came from, newest first
function places() {
  $('places').hidden = !layers.length;
  $('list').replaceChildren(...[...layers].reverse().map((l, i) => { const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); b.dir = 'ltr'; b.textContent = say(l.geo || anywhere(l.seed)); s.textContent = i ? T.nth(total - i) : T.latest; li.append(b, s); return li }));
}
function speak() {
  T = TEXT[lang]; document.documentElement.lang = lang; document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr'; document.title = T.name;
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = T[e.dataset.t]);
  document.querySelectorAll('[data-list]').forEach(u => u.replaceChildren(...T[u.dataset.list].map(t => Object.assign(document.createElement('li'), { textContent: t }))));
  $('statement').replaceChildren(...T.statement.map((t, i) => Object.assign(document.createElement(i ? 'p' : 'h1'), { textContent: t })));
  $('about').textContent = shared ? T.everyone : T.local; $('test').hidden = shared; $('report').hidden = !shared;
  $('lang').textContent = T.other; $('lang').lang = lang === 'fa' ? 'en' : 'fa'; $('play').textContent = playing ? T.stop : T.play; $('state').textContent = ''; tell();
}
$('lang').onclick = () => { lang = lang === 'fa' ? 'en' : 'fa'; ls.set('rh-lang', lang); speak() };
$('rulesBtn').onclick = () => $('rules').showModal();
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close() }));
(async () => {
  speak(); try { await db.open() } catch { saved = false } geo();
  try { await sync() } catch { if (shared) $('state').textContent = T.eServer } if (!now) await rebuild(); busy = false; tell();
  if (shared) setInterval(async () => { if (busy || document.hidden || playing || document.querySelector('dialog[open]')) return; busy = true; try { await sync(); if ($('state').textContent === T.eServer) $('state').textContent = '' } catch { } busy = false; tell() }, 20000);
})();
