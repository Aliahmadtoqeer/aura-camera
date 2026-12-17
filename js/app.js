// AURA Camera: put a clip inside a real window, keep it there, record the reel.

import { Renderer } from './renderer.js';
import { PlaneTracker } from './tracker.js';
import { SCENES, SceneSource, ambientNode } from './scenes.js';
import { DemoRoom } from './demoroom.js';
import { Recorder, pickType } from './recorder.js';
import { t, setLang, getLang, applyLang } from './i18n.js';
import * as G from './geometry.js';
import { $, clamp, store } from './util.js';

const W = 1080, H = 1920;          // output: 9:16, 1080 x 1920
const TW = 432, TH = 768, TS = W / TW; // tracking resolution and its scale

const defaults = { mode: 'fill', zoom: 1, bright: 1, warm: 0, soft: 0.15, shade: 0.18, depth: true, dur: 10, sound: true };
const S = {
  screen: 'home',
  step: 'aim',
  cam: null,
  clip: null,
  corners: null,
  winAspect: 0.8,
  pan: { x: 0, y: 0 },
  set: { ...defaults, ...(store('settings') || {}) },
  undo: [],
  base: { x: 0 },
  shift: 0,
  drag: null,
  pointers: new Map(),
  recording: false,
  quality: 'idle',
  lostSince: 0,
  take: null,
};

const view = $('view'), overlay = $('overlay'), camEl = $('cam');
let renderer;
try { renderer = new Renderer(view); } catch (e) { console.error(e); }
const tracker = new PlaneTracker(TW, TH);
const filters = Array.from({ length: 8 }, () => new G.OneEuro(1.4, 0.015));
const shiftFilter = new G.OneEuro(0.8, 0.01);

/* ---------- small UI helpers ---------- */

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
  S.screen = id;
}

let toastTimer;
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), ms);
}

function saveSettings() { store('settings', S.set); }

function pressed(id, on) { $(id).setAttribute('aria-pressed', on ? 'true' : 'false'); }

function syncControls() {
  pressed('mode-fit', S.set.mode === 'fit');
  pressed('mode-fill', S.set.mode === 'fill');
  $('zoom').value = S.set.zoom;
  pressed('d10', S.set.dur === 10);
  pressed('d15', S.set.dur === 15);
  pressed('t-sound', S.set.sound);
  $('t-sound').querySelector('use').setAttribute('href', S.set.sound ? '#i-sound' : '#i-mute');
  for (const [id, k] of [['b-bright', 'bright'], ['b-warm', 'warm'], ['b-soft', 'soft'], ['b-shade', 'shade']]) $(id).value = S.set[k];
  $('b-depth').checked = S.set.depth;
  pressed('lang-en', getLang() === 'en');
  pressed('lang-ur', getLang() === 'ur');
  if (clipGain) clipGain.gain.value = S.set.sound ? 1 : 0;
}

/* ---------- clips ---------- */

const thumbs = {};
function clipCards(target, onPick) {
  const cards = SCENES.map(d => {
    thumbs[d.id] ||= new SceneSource(d).thumb(220);
    return `<button class="clip" type="button" data-id="${d.id}"><img alt="" src="${thumbs[d.id]}"><span>${d.name[getLang()] || d.name.en}</span></button>`;
  });
  cards.push(`<button class="clip" type="button" data-id="file"><div class="ph"><svg><use href="#i-plus"/></svg></div><span>${t('gallery')}<small>${t('galleryHint')}</small></span></button>`);
  target.innerHTML = cards.join('');
  for (const b of target.querySelectorAll('.clip')) {
    b.setAttribute('aria-current', S.clip?.id === b.dataset.id ? 'true' : 'false');
    b.onclick = () => onPick(b.dataset.id);
  }
}

function pickClip(id) {
  if (id === 'file') { $('file').click(); return Promise.resolve(false); }
  setClip(sceneClip(id));
  return Promise.resolve(true);
}

function sceneClip(id) {
  const sc = new SceneSource(SCENES.find(d => d.id === id));
  return { kind: 'scene', id, src: sc.canvas, scene: sc, w: sc.width, h: sc.height };
}

function videoClip(file) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.muted = true; v.loop = true; v.preload = 'auto';
    const url = URL.createObjectURL(file);
    v.onloadedmetadata = () => {
      v.play().catch(() => {});
      resolve({ kind: 'video', id: 'file', src: v, url, w: v.videoWidth || 1080, h: v.videoHeight || 1920 });
    };
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This video could not be opened')); };
    v.src = url;
  });
}

function setClip(c) {
  const old = S.clip;
  if (old) {
    try { old.audio?.disconnect(); } catch {}
    if (old.kind === 'video') { old.src.pause(); URL.revokeObjectURL(old.url); }
  }
  S.clip = c;
  S.pan = { x: 0, y: 0 };
  connectClipAudio();
}

$('file').addEventListener('change', async e => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    setClip(await videoClip(f));
    closeSheets();
    if (S.screen === 'home') openCamera(false);
    else if (S.screen === 'preview') backToRecord();
  } catch (err) { toast(err.message); }
});

/* ---------- audio: clip sound, room mic, one mixed track for the recording ---------- */

let AC = null, dest = null, clipGain = null, micGain = null, micStream = null;

function ensureAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!AC) {
    AC = new Ctx();
    dest = AC.createMediaStreamDestination();
    clipGain = AC.createGain();
    clipGain.gain.value = S.set.sound ? 1 : 0;
    clipGain.connect(AC.destination);
    clipGain.connect(dest);
    micGain = AC.createGain();
    micGain.connect(dest);
  }
  if (AC.state === 'suspended') AC.resume().catch(() => {});
  connectClipAudio();
}

function connectClipAudio() {
  const c = S.clip;
  if (!AC || !c || c.audio) return;
  try {
    if (c.kind === 'video') { c.audio = AC.createMediaElementSource(c.src); c.src.muted = false; c.src.play().catch(() => {}); }
    else c.audio = ambientNode(AC, c.scene.scene.audio);
    c.audio.connect(clipGain);
  } catch (e) { console.warn('clip audio', e); }
}

async function setMic(on) {
  if (!on) {
    micStream?.getTracks().forEach(tr => tr.stop());
    micStream = null;
    pressed('t-mic', false);
    return;
  }
  ensureAudio();
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    AC.createMediaStreamSource(micStream).connect(micGain);
    pressed('t-mic', true);
  } catch { toast(t('noCam')); pressed('t-mic', false); }
}

/* ---------- camera ---------- */

const tcan = document.createElement('canvas');
tcan.width = TW; tcan.height = TH;
const tctx = tcan.getContext('2d', { willReadFrequently: true });
const gray = new Uint8Array(TW * TH);
let newFrame = true;

async function openCamera(demo) {
  show('cam');
  setStep('aim');
  S.corners = null;
  tracker.stop();
  if (S.cam) return;
  if (demo) {
    const room = new DemoRoom(W, H);
    S.cam = { kind: 'demo', el: room.canvas, room, get w() { return W; }, get h() { return H; } };
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) return noCamera(window.isSecureContext ? '' : 'This page needs HTTPS to use the camera.');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    });
    const v = document.createElement('video');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.muted = true; v.autoplay = true;
    v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.append(v);
    v.srcObject = stream;
    await v.play().catch(() => {});
    S.cam = { kind: 'camera', el: v, stream, get w() { return v.videoWidth; }, get h() { return v.videoHeight; } };
    if (v.requestVideoFrameCallback) {
      const onFrame = () => { newFrame = true; if (S.cam?.el === v) v.requestVideoFrameCallback(onFrame); };
      v.requestVideoFrameCallback(onFrame);
      S.cam.rvfc = true;
    }
  } catch (e) {
    noCamera(e.name === 'NotAllowedError' ? 'Camera permission was refused.' : e.message);
  }
}

function closeCamera() {
  if (!S.cam) return;
  S.cam.stream?.getTracks().forEach(tr => tr.stop());
  if (S.cam.kind === 'camera') S.cam.el.remove();
  S.cam = null;
  tracker.stop();
}

function noCamera(msg) {
  $('nocam-err').textContent = msg || '';
  $('nocam').classList.add('on');
}

// How the camera picture is cropped to fill the 9:16 frame.
function camCrop(vw, vh) {
  const sc = Math.max(W / vw, H / vh);
  const sw = W / sc, sh = H / sc;
  return { sc, sx: (vw - sw) / 2, sy: (vh - sh) / 2, sw, sh };
}

/* ---------- steps ---------- */

function setStep(s) {
  S.step = s;
  camEl.dataset.step = s;
  const order = ['aim', 'fit', 'check', 'record'];
  for (const li of $('steps').children) {
    const i = order.indexOf(li.dataset.s), k = order.indexOf(s);
    li.classList.toggle('on', i === k);
    li.classList.toggle('done', i < k);
  }
  if (s === 'check' || s === 'record') S.base.x = null;
  if (s === 'aim') $('loupe').style.display = 'none';
}

function placeAt(p) {
  ensureAudio();
  const w = W * 0.5, h = w * 1.25;
  const cx = clamp(p.x, w / 2 + 20, W - w / 2 - 20), cy = clamp(p.y, h / 2 + 200, H - h / 2 - 420);
  setCorners([
    { x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 },
    { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 },
  ]);
  S.undo = [];
  setStep('fit');
}

function setCorners(q) {
  S.corners = G.cloneQuad(q);
  S.winAspect = G.quadAspect(q);
  filters.forEach(f => f.reset());
  tracker.start(q.map(p => ({ x: p.x / TS, y: p.y / TS })));
}

function snapshot() {
  S.undo.push({ corners: G.cloneQuad(S.corners), mode: S.set.mode, zoom: S.set.zoom, pan: { ...S.pan } });
  if (S.undo.length > 40) S.undo.shift();
}

function rescan() {
  if (!S.corners) return setStep('aim');
  setCorners(S.corners);
  if (S.step === 'record') setStep('fit');
}

/* ---------- touch on the stage ---------- */

function toView(e) {
  const m = overlay.getScreenCTM();
  if (!m) return { x: 0, y: 0 };
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}
const pxPerView = () => overlay.getScreenCTM()?.a || 0.4;

const stage = $('stage');
stage.addEventListener('pointerdown', e => {
  if (S.recording) return;
  stage.setPointerCapture(e.pointerId);
  const p = toView(e);
  S.pointers.set(e.pointerId, p);
  if (S.step !== 'fit' || !S.corners) { S.drag = { kind: 'tap', start: p }; return; }
  if (S.pointers.size === 2) {
    const [a, b] = [...S.pointers.values()];
    snapshot();
    S.drag = { kind: 'pinch', d0: G.dist(a, b), z0: S.set.zoom };
    return;
  }
  const r = 56 / pxPerView();
  let best = -1, bd = r;
  S.corners.forEach((c, i) => { const d = G.dist(c, p); if (d < bd) { bd = d; best = i; } });
  if (best >= 0) {
    snapshot();
    S.drag = { kind: 'corner', i: best, off: { x: S.corners[best].x - p.x, y: S.corners[best].y - p.y } };
    moveLoupe(e, S.corners[best]);
  } else if (G.inside(S.corners, p)) {
    snapshot();
    S.drag = { kind: 'pan', last: p };
  } else S.drag = null;
});

stage.addEventListener('pointermove', e => {
  if (!S.pointers.has(e.pointerId)) return;
  const p = toView(e);
  S.pointers.set(e.pointerId, p);
  const d = S.drag;
  if (!d) return;
  if (d.kind === 'pinch' && S.pointers.size === 2) {
    const [a, b] = [...S.pointers.values()];
    S.set.zoom = clamp(d.z0 * G.dist(a, b) / d.d0, 1, 3);
    $('zoom').value = S.set.zoom;
  } else if (d.kind === 'corner') {
    const q = S.corners, i = d.i;
    let x = clamp(p.x + d.off.x, 0, W), y = clamp(p.y + d.off.y, 0, H);
    // Straight-edge guides: snap to the neighbours when nearly level or plumb.
    const guides = [];
    const prev = q[(i + 3) % 4], next = q[(i + 1) % 4];
    const vert = i % 2 === 0 ? prev : next;  // the corner sharing a vertical edge
    const horz = i % 2 === 0 ? next : prev;  // the corner sharing a horizontal edge
    const tol = 10 / pxPerView() * 0.6;
    if (Math.abs(x - vert.x) < tol) { x = vert.x; guides.push([vert, { x, y }]); }
    if (Math.abs(y - horz.y) < tol) { y = horz.y; guides.push([horz, { x, y }]); }
    const nq = G.cloneQuad(q);
    nq[i] = { x, y };
    if (G.isConvex(nq)) S.corners = nq;
    drawGuides(guides);
    moveLoupe(e, S.corners[i]);
  } else if (d.kind === 'pan') {
    const m = clipMap();
    const q = S.corners;
    const wq = (G.dist(q[0], q[1]) + G.dist(q[3], q[2])) / 2, hq = (G.dist(q[0], q[3]) + G.dist(q[1], q[2])) / 2;
    const mx = Math.max(0, (1 - m[0]) / 2), my = Math.max(0, (1 - m[1]) / 2);
    if (mx > 0.001) S.pan.x = clamp(S.pan.x - (p.x - d.last.x) / wq * m[0] / mx, -1, 1);
    if (my > 0.001) S.pan.y = clamp(S.pan.y - (p.y - d.last.y) / hq * m[1] / my, -1, 1);
    d.last = p;
  }
});

function endPointer(e) {
  if (!S.pointers.has(e.pointerId)) return;
  const p = S.pointers.get(e.pointerId);
  S.pointers.delete(e.pointerId);
  const d = S.drag;
  if (!d) return;
  if (d.kind === 'tap' && S.step === 'aim' && G.dist(d.start, p) < 40 / pxPerView()) placeAt(p);
  if (d.kind === 'corner') {
    setCorners(S.corners);
    drawGuides([]);
    $('loupe').style.display = 'none';
  }
  if (d.kind === 'pinch' && S.pointers.size) { S.drag = null; return; }
  S.drag = null;
  saveSettings();
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);

/* ---------- overlay: outline, handles, guides, loupe ---------- */

const NS = 'http://www.w3.org/2000/svg';
const handleEls = [0, 1, 2, 3].map(() => {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'handle');
  g.innerHTML = '<circle r="34"/><circle class="dot" r="7"/>';
  $('handles').append(g);
  return g;
});

function drawOverlay() {
  const q = S.corners;
  if (!q) { $('outline').setAttribute('d', ''); return; }
  $('outline').setAttribute('d', `M${q.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L')}Z`);
  const k = 1 / (pxPerView() * 2.6);
  handleEls.forEach((g, i) => {
    g.setAttribute('transform', `translate(${q[i].x.toFixed(1)},${q[i].y.toFixed(1)}) scale(${Math.max(1, k).toFixed(2)})`);
    g.classList.toggle('on', S.drag?.kind === 'corner' && S.drag.i === i);
  });
}

function drawGuides(lines) {
  $('guides').innerHTML = lines.map(([a, b]) => {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, e = 400;
    return `<line x1="${a.x - dx / L * e}" y1="${a.y - dy / L * e}" x2="${b.x + dx / L * e}" y2="${b.y + dy / L * e}"/>`;
  }).join('');
}

// Magnifier above the finger so the corner can be put exactly on the frame.
function moveLoupe(e, at) {
  const L = $('loupe'), cam = S.cam;
  if (!cam || !cam.w) return;
  const rect = stage.getBoundingClientRect();
  let lx = e.clientX - rect.left - 60, ly = e.clientY - rect.top - 170;
  if (ly < 70) ly = e.clientY - rect.top + 50;
  L.style.left = `${clamp(lx, 6, rect.width - 126)}px`;
  L.style.top = `${ly}px`;
  L.style.display = 'block';
  const g = L.getContext('2d'), c = camCrop(cam.w, cam.h), span = 150;
  g.drawImage(cam.el, c.sx + (at.x - span / 2) / c.sc, c.sy + (at.y - span / 2) / c.sc, span / c.sc, span / c.sc, 0, 0, 240, 240);
  const k = 240 / span, o = { x: at.x - span / 2, y: at.y - span / 2 };
  g.strokeStyle = '#8fe6c6'; g.lineWidth = 3;
  g.beginPath();
  S.corners.forEach((p, i) => { const x = (p.x - o.x) * k, y = (p.y - o.y) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(120, 100); g.lineTo(120, 140); g.moveTo(100, 120); g.lineTo(140, 120); g.stroke();
}

/* ---------- picture mapping ---------- */

// Window uv -> clip uv as [scaleX, scaleY, offsetX, offsetY].
function clipMap() {
  const c = S.clip;
  if (!c) return [1, 1, 0, 0];
  const ac = c.w / c.h, aw = S.winAspect;
  let fw, fh;
  if ((ac > aw) === (S.set.mode === 'fill')) { fh = 1; fw = aw / ac; } else { fw = 1; fh = ac / aw; }
  const z = S.set.zoom * (S.set.depth && c.kind === 'video' ? 1.1 : 1);
  fw /= z; fh /= z;
  const mx = Math.max(0, (1 - fw) / 2), my = Math.max(0, (1 - fh) / 2);
  let cx = 0.5 + S.pan.x * mx;
  const cy = 0.5 + S.pan.y * my;
  if (S.set.depth && c.kind === 'video' && fw < 1) cx = clamp(cx - S.shift * 0.08, fw / 2, 1 - fw / 2);
  return [fw, fh, cx - fw / 2, cy - fh / 2];
}

// How far the phone has stepped sideways since the shot was checked, from the
// window's perspective: the nearer edge of the frame looks taller.
function viewShift(q, now) {
  const hl = G.dist(q[0], q[3]), hr = G.dist(q[1], q[2]);
  const s = shiftFilter.filter((hr - hl) / (hr + hl), now);
  if (S.base.x === null) S.base.x = s;
  return clamp((s - S.base.x) * 9, -1, 1);
}

/* ---------- the frame loop ---------- */

let lastQuality = '';
function frame(now) {
  requestAnimationFrame(frame);
  const cam = S.cam;
  if (S.screen === 'home') { drawHero(now); return; }
  if (!cam || !renderer) return;
  if (cam.kind === 'demo') { cam.room.frame(); newFrame = true; }
  const vw = cam.w, vh = cam.h;
  if (!vw || !vh) return;
  const crop = camCrop(vw, vh);

  if (newFrame || !cam.rvfc) {
    newFrame = false;
    tctx.drawImage(cam.el, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, TW, TH);
    const d = tctx.getImageData(0, 0, TW, TH).data;
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8;
    tracker.load(gray);
    if (tracker.active && S.drag?.kind !== 'corner') {
      const q = tracker.update();
      if (q) S.corners = q.map((p, i) => ({ x: filters[i * 2].filter(p.x * TS, now), y: filters[i * 2 + 1].filter(p.y * TS, now) }));
    }
  }

  const q = S.corners;
  S.shift = q && (S.step === 'check' || S.step === 'record') ? viewShift(q, now) : 0;
  const c = S.clip;
  if (c?.kind === 'scene') c.scene.frame(now / 1000, S.set.depth ? S.shift : 0);
  const clipReady = c && (c.kind === 'scene' || c.src.readyState >= 2);

  let Hinv = null;
  if (q) {
    Hinv = G.inv(G.squareToQuad(q));
    if (Hinv) {
      const m = G.centroid(q), z = Hinv[6] * m.x + Hinv[7] * m.y + Hinv[8];
      if (z < 0) Hinv = Hinv.map(v => -v);
    }
  }
  renderer.render({
    cam: cam.el,
    camMap: [1 / (crop.sc * vw), 1 / (crop.sc * vh), crop.sx / vw, crop.sy / vh],
    clip: clipReady ? c.src : null,
    show: !!Hinv,
    Hinv,
    clipMap: clipMap(),
    feather: 0.002 + S.set.soft * 0.05,
    bright: S.set.bright,
    warm: S.set.warm,
    shade: S.set.shade,
  });
  if (S.step === 'fit' || S.step === 'check') drawOverlay();

  // Tracking status chip.
  const qual = !tracker.active ? 'idle' : tracker.quality;
  if (qual === 'lost') { S.lostSince ||= now; } else S.lostSince = 0;
  if (qual !== lastQuality) {
    lastQuality = qual;
    S.quality = qual;
    $('status').dataset.q = qual;
    $('status').querySelector('span').textContent = t(qual);
    const hint = $('rec-hint');
    hint.textContent = t(qual === 'lost' ? 'lostWarn' : 'recReady');
    hint.classList.toggle('warn', qual === 'lost');
  }
  if (S.lostSince && now - S.lostSince > 1500 && !S.weakShown) { S.weakShown = true; toast(t('weak'), 4000); }
}

/* ---------- home hero ---------- */

const heroScene = new SceneSource(SCENES[0]);
const heroCtx = $('hero-scene').getContext('2d');
function drawHero(now) {
  heroScene.frame(now / 1000, Math.sin(now / 2600) * 0.6);
  heroCtx.drawImage(heroScene.canvas, 0, 0, 540, 675);
}

/* ---------- recording ---------- */

async function countdown() {
  const el = $('countdown');
  for (const n of [3, 2, 1]) {
    el.textContent = n;
    await new Promise(r => setTimeout(r, 700));
  }
  el.textContent = '';
}

let recorder = null;
async function record() {
  if (S.recording) { recorder?.stop(); return; }
  if (pickType() === null || !view.captureStream) { toast(t('noRec'), 4000); return; }
  ensureAudio();
  if (S.quality === 'lost') toast(t('lostWarn'));
  camEl.classList.add('busy');
  S.recording = true;
  await countdown();
  if (S.clip?.kind === 'video') { S.clip.src.currentTime = 0; S.clip.src.play().catch(() => {}); }
  $('rec').classList.add('on');
  const prog = $('rec-prog'), time = $('rec-time');
  recorder = new Recorder(view, dest?.stream);
  try {
    const out = await recorder.start(S.set.dur, (p, s) => {
      prog.style.strokeDashoffset = String(289 * (1 - p));
      time.textContent = s.toFixed(1);
    });
    showPreview(out);
  } catch (e) {
    toast(e.message || t('noRec'), 4000);
  } finally {
    S.recording = false;
    camEl.classList.remove('busy');
    $('rec').classList.remove('on');
    prog.style.strokeDashoffset = '289';
    time.textContent = '0.0';
  }
}

function showPreview(out) {
  if (S.take) URL.revokeObjectURL(S.take.url);
  const stamp = new Date();
  const name = `aura-${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}-${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}${String(stamp.getSeconds()).padStart(2, '0')}.${out.ext}`;
  S.take = { ...out, url: URL.createObjectURL(out.blob), name };
  const v = $('pv-video');
  v.src = S.take.url;
  v.play().catch(() => {});
  const a = $('pv-download');
  a.href = S.take.url;
  a.download = name;
  $('pv-meta').textContent = `${(out.blob.size / 1048576).toFixed(1)} MB · ${out.ext.toUpperCase()}`;
  show('preview');
}

async function saveTake() {
  const tk = S.take;
  if (!tk) return;
  const file = new File([tk.blob], tk.name, { type: tk.blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  $('pv-download').click();
}

function backToRecord() {
  $('pv-video').pause();
  show('cam');
  setStep(S.corners ? 'record' : 'aim');
}

/* ---------- sheets ---------- */

function openSheet(id) {
  closeSheets();
  if (id === 'sheet-clips') clipCards($('sheet-clip-list'), async cid => { if (await pickClip(cid)) { closeSheets(); clipCards($('sheet-clip-list'), () => {}); } });
  $(id).classList.add('on');
  $('scrim').classList.add('on');
}
function closeSheets() {
  for (const s of document.querySelectorAll('.sheet')) s.classList.remove('on');
  $('scrim').classList.remove('on');
}

/* ---------- wiring ---------- */

function renderHome() {
  applyLang();
  clipCards($('home-clips'), async id => { if (await pickClip(id)) openCamera(new URLSearchParams(location.search).has('demo')); });
  syncControls();
}

$('lang-en').onclick = () => { setLang('en'); renderHome(); lastQuality = ''; };
$('lang-ur').onclick = () => { setLang('ur'); renderHome(); lastQuality = ''; };
$('cam-back').onclick = () => {
  if (S.recording) return;
  if (S.step === 'record') return setStep('check');
  if (S.step === 'check') return setStep('fit');
  if (S.step === 'fit') { tracker.stop(); S.corners = null; return setStep('aim'); }
  closeCamera(); show('home'); renderHome();
};
$('status').onclick = () => { if (S.quality === 'lost') rescan(); };
$('aim-center').onclick = () => placeAt({ x: W / 2, y: H * 0.42 });
$('mode-fit').onclick = () => { snapshot(); S.set.mode = 'fit'; syncControls(); saveSettings(); };
$('mode-fill').onclick = () => { snapshot(); S.set.mode = 'fill'; syncControls(); saveSettings(); };
$('zoom').addEventListener('pointerdown', snapshot);
$('zoom').oninput = e => { S.set.zoom = +e.target.value; };
$('zoom').onchange = saveSettings;
$('undo').onclick = () => {
  const u = S.undo.pop();
  if (!u) return;
  Object.assign(S.set, { mode: u.mode, zoom: u.zoom });
  S.pan = u.pan;
  setCorners(u.corners);
  syncControls();
};
$('fit-next').onclick = () => setStep('check');
$('check-adjust').onclick = () => setStep('fit');
$('lock').onclick = () => { setStep('record'); saveSettings(); };
$('unlock').onclick = () => setStep('fit');
$('t-sound').onclick = () => { ensureAudio(); S.set.sound = !S.set.sound; syncControls(); saveSettings(); };
$('t-mic').onclick = () => setMic(!micStream);
$('t-blend').onclick = () => openSheet('sheet-blend');
$('t-swap').onclick = () => openSheet('sheet-clips');
$('d10').onclick = () => { S.set.dur = 10; syncControls(); saveSettings(); };
$('d15').onclick = () => { S.set.dur = 15; syncControls(); saveSettings(); };
$('rec').onclick = record;
for (const [id, k] of [['b-bright', 'bright'], ['b-warm', 'warm'], ['b-soft', 'soft'], ['b-shade', 'shade']]) {
  $(id).oninput = e => { S.set[k] = +e.target.value; };
  $(id).onchange = saveSettings;
}
$('b-depth').onchange = e => { S.set.depth = e.target.checked; S.base.x = null; saveSettings(); };
$('scrim').onclick = closeSheets;
for (const b of document.querySelectorAll('[data-close]')) b.onclick = closeSheets;
$('pv-back').onclick = backToRecord;
$('pv-retake').onclick = backToRecord;
$('pv-save').onclick = saveTake;
$('pv-swap').onclick = () => { backToRecord(); openSheet('sheet-clips'); };
$('nocam-back').onclick = () => { $('nocam').classList.remove('on'); show('home'); renderHome(); };
$('nocam-demo').onclick = () => { $('nocam').classList.remove('on'); openCamera(true); };
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.recording) recorder?.stop(); });

renderHome();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Exposed for automated checks only.
window.__aura = { S, tracker, DemoRoom };
