// Built-in clips, drawn live so the app works before anyone picks a video.
// Each scene is layered (far to near) so the window can show real parallax:
// distant layers shift more inside the frame than near ones as the phone moves.

import { rand } from './util.js';

const W = 1080, H = 1350;

function ridge(r, base, amp, steps) {
  const pts = [];
  let y = base;
  for (let i = 0; i <= steps; i++) {
    y = base + (r() - 0.5) * amp + (y - base) * 0.4;
    pts.push([(i / steps) * (W + 400) - 200, y]);
  }
  return pts;
}

function fillPoly(g, pts, color, bottom = H + 50) {
  g.beginPath();
  g.moveTo(pts[0][0], bottom);
  for (const [x, y] of pts) g.lineTo(x, y);
  g.lineTo(pts[pts.length - 1][0], bottom);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function pine(g, x, y, h, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - h);
  for (let i = 0; i < 4; i++) {
    const t = (i + 1) / 4, w = h * 0.22 * t + 4;
    g.lineTo(x + w, y - h + h * t * 0.95);
    g.lineTo(x + w * 0.45, y - h + h * t * 0.95);
  }
  g.lineTo(x - h * 0.1, y);
  for (let i = 3; i >= 0; i--) {
    const t = (i + 1) / 4, w = h * 0.22 * t + 4;
    g.lineTo(x - w * 0.45, y - h + h * t * 0.95);
    g.lineTo(x - w, y - h + h * t * 0.95);
  }
  g.closePath();
  g.fill();
  g.fillRect(x - 3, y - 8, 6, 10);
}

// Pre-render static layers once; animate only what moves.
function layerCanvas(draw) {
  const c = document.createElement('canvas');
  c.width = W + 240; c.height = H;
  const g = c.getContext('2d');
  g.translate(120, 0);
  draw(g);
  return c;
}

const mountains = {
  id: 'hunza', name: { en: 'Hunza valley', ur: 'Hunza wadi' },
  build() {
    const r = rand(7);
    const sky = layerCanvas(g => {
      const grd = g.createLinearGradient(0, 0, 0, H * 0.6);
      grd.addColorStop(0, '#3f7f92'); grd.addColorStop(0.55, '#b9c7b4'); grd.addColorStop(1, '#f5c79e');
      g.fillStyle = grd; g.fillRect(-120, 0, W + 240, H);
    });
    const far = layerCanvas(g => {
      fillPoly(g, ridge(r, H * 0.47, 90, 14), '#7d98a2');
      // Snow peak
      g.fillStyle = '#4d6f7d';
      g.beginPath(); g.moveTo(180, H * 0.55); g.lineTo(470, H * 0.25); g.lineTo(760, H * 0.55); g.fill();
      g.fillStyle = '#d8a493';
      g.beginPath(); g.moveTo(470, H * 0.25); g.lineTo(560, H * 0.34); g.lineTo(640, H * 0.44); g.lineTo(520, H * 0.36); g.fill();
      g.fillStyle = '#fbefe4';
      g.beginPath(); g.moveTo(470, H * 0.25); g.lineTo(520, H * 0.31); g.lineTo(478, H * 0.3); g.lineTo(440, H * 0.34); g.lineTo(400, H * 0.33); g.fill();
    });
    const mid = layerCanvas(g => {
      fillPoly(g, ridge(r, H * 0.58, 70, 10), '#3f6b70');
      fillPoly(g, [[-200, H * 0.66], [W + 200, H * 0.66]], '#7fb6b0');
    });
    const near = layerCanvas(g => {
      fillPoly(g, [[-200, H * 0.62], [120, H * 0.64], [330, H * 0.75], [420, H * 0.86], [520, H * 1.02]], '#183f41');
      fillPoly(g, [[600, H * 1.02], [700, H * 0.84], [880, H * 0.72], [W + 200, H * 0.6]], '#183f41');
      for (let i = 0; i < 16; i++) pine(g, -80 + i * 28 + r() * 10, H * (0.64 + i * 0.012), 90 + r() * 90, '#123638');
      for (let i = 0; i < 14; i++) pine(g, 760 + i * 30 + r() * 10, H * (0.74 - i * 0.01), 90 + r() * 100, '#123638');
    });
    const clouds = Array.from({ length: 4 }, (_, i) => ({ x: r() * W, y: 120 + i * 70, s: 0.6 + r(), v: 6 + r() * 10 }));
    return {
      layers: [
        { img: sky, depth: 1 },
        { draw: (g, t, dx) => { // sun
          g.fillStyle = '#fdf0c2';
          g.beginPath(); g.arc(780 + dx, H * 0.33, 82, 0, 7); g.fill();
        }, depth: 1 },
        { draw: (g, t, dx) => {
          g.fillStyle = 'rgba(255,255,255,0.55)';
          for (const c of clouds) {
            const x = ((c.x + t * c.v) % (W + 400)) - 200 + dx;
            g.beginPath(); g.ellipse(x, c.y, 90 * c.s, 18 * c.s, 0, 0, 7); g.fill();
          }
        }, depth: 0.95 },
        { img: far, depth: 0.8 },
        { img: mid, depth: 0.55 },
        { draw: (g, t, dx) => { // lake shimmer
          g.fillStyle = 'rgba(255,240,200,0.8)';
          for (let i = 0; i < 20; i++) {
            const y = H * 0.68 + i * 11;
            const w = 30 + ((i * 37) % 90) + Math.sin(t * 2 + i) * 22;
            const x = W * 0.5 + Math.sin(i * 1.7 + t * 0.6) * 60 + dx;
            g.fillRect(x - w / 2, y, w, 3);
          }
        }, depth: 0.45 },
        { img: near, depth: 0.2 },
      ],
      audio: 'wind',
    };
  },
};

const beach = {
  id: 'beach', name: { en: 'Beach sunset', ur: 'Samandar' },
  build() {
    const r = rand(11);
    const sky = layerCanvas(g => {
      const grd = g.createLinearGradient(0, 0, 0, H * 0.55);
      grd.addColorStop(0, '#2b6c8f'); grd.addColorStop(0.6, '#f2a98a'); grd.addColorStop(1, '#ffd59a');
      g.fillStyle = grd; g.fillRect(-120, 0, W + 240, H);
    });
    const sand = layerCanvas(g => {
      fillPoly(g, [[-200, H * 0.8], [300, H * 0.78], [700, H * 0.82], [W + 200, H * 0.79]], '#e9c99b');
      g.fillStyle = 'rgba(160,120,80,0.25)';
      for (let i = 0; i < 300; i++) g.fillRect(r() * W, H * 0.82 + r() * H * 0.18, 3, 2);
    });
    const palm = layerCanvas(g => {
      g.strokeStyle = '#2d3a32'; g.lineWidth = 22; g.lineCap = 'round';
      g.beginPath(); g.moveTo(980, H); g.quadraticCurveTo(930, H * 0.7, 1000, H * 0.42); g.stroke();
      g.fillStyle = '#25422f';
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI + i * 0.48;
        g.save(); g.translate(1000, H * 0.42); g.rotate(a);
        g.beginPath(); g.ellipse(120, 18, 140, 26, 0.25, 0, 7); g.fill();
        g.restore();
      }
    });
    return {
      layers: [
        { img: sky, depth: 1 },
        { draw: (g, t, dx) => {
          g.fillStyle = '#fff1c9';
          g.beginPath(); g.arc(470 + dx, H * 0.52, 95, 0, 7); g.fill();
        }, depth: 1 },
        { draw: (g, t, dx) => { // sea
          const grd = g.createLinearGradient(0, H * 0.55, 0, H * 0.8);
          grd.addColorStop(0, '#3f7f9a'); grd.addColorStop(1, '#6fb3b8');
          g.fillStyle = grd; g.fillRect(-200, H * 0.55, W + 400, H * 0.3);
          g.fillStyle = 'rgba(255,236,190,0.75)';
          for (let i = 0; i < 16; i++) {
            const y = H * 0.565 + i * 12;
            const w = 40 + i * 6 + Math.sin(t * 1.8 + i) * 20;
            g.fillRect(470 + dx * 0.9 - w / 2 + Math.sin(i + t) * 15, y, w, 3);
          }
        }, depth: 0.85 },
        { draw: (g, t, dx) => { // waves washing in
          const k = (Math.sin(t * 0.9) + 1) / 2;
          g.fillStyle = 'rgba(255,255,255,0.85)';
          g.beginPath(); g.moveTo(-200, H * (0.79 + k * 0.025));
          for (let x = -200; x <= W + 200; x += 40)
            g.lineTo(x + dx, H * (0.79 + k * 0.025) + Math.sin(x * 0.02 + t * 2) * 6);
          g.lineTo(W + 200, H * 0.78); g.lineTo(-200, H * 0.78); g.fill();
        }, depth: 0.5 },
        { img: sand, depth: 0.4 },
        { img: palm, depth: 0.15 },
      ],
      audio: 'waves',
    };
  },
};

const rain = {
  id: 'rain', name: { en: 'Rainy city', ur: 'Barish' },
  build() {
    const r = rand(23);
    const sky = layerCanvas(g => {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#1d2f3c'); grd.addColorStop(1, '#3b4f5c');
      g.fillStyle = grd; g.fillRect(-120, 0, W + 240, H);
    });
    const city = layerCanvas(g => {
      for (let i = 0; i < 16; i++) {
        const x = -100 + i * 80, w = 60 + r() * 40, h = 300 + r() * 500;
        g.fillStyle = '#26394a'; g.fillRect(x, H - h, w, h);
        for (let y = H - h + 20; y < H; y += 34)
          for (let xx = x + 10; xx < x + w - 10; xx += 20)
            if (r() > 0.55) { g.fillStyle = r() > 0.3 ? '#f4c66b' : '#9fd3e8'; g.fillRect(xx, y, 9, 14); }
      }
    });
    const drops = Array.from({ length: 220 }, () => ({ x: r() * (W + 200) - 100, y: r() * H, v: 900 + r() * 600, l: 18 + r() * 30 }));
    return {
      layers: [
        { img: sky, depth: 1 },
        { img: city, depth: 0.7 },
        { draw: (g, t, dx) => {
          g.strokeStyle = 'rgba(200,225,240,0.45)'; g.lineWidth = 2;
          g.beginPath();
          for (const d of drops) {
            const y = (d.y + t * d.v) % (H + 60) - 30;
            g.moveTo(d.x + dx, y); g.lineTo(d.x + dx - 4, y + d.l);
          }
          g.stroke();
        }, depth: 0.3 },
      ],
      audio: 'rain',
    };
  },
};

export const SCENES = [mountains, beach, rain];

// A live scene source: call frame(t, shift) and use .canvas as a texture.
export class SceneSource {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W; this.canvas.height = H;
    this.g = this.canvas.getContext('2d');
    this.scene = def.build();
    this.width = W; this.height = H;
    this.layered = true;
  }
  // shift: -1..1 view offset; far layers move furthest.
  frame(t, shift = 0) {
    const g = this.g;
    for (const L of this.scene.layers) {
      const dx = shift * 110 * L.depth;
      if (L.img) g.drawImage(L.img, -120 + dx, 0);
      else L.draw(g, t, dx);
    }
  }
  thumb(size = 160) {
    this.frame(2, 0);
    const c = document.createElement('canvas');
    c.width = size; c.height = Math.round(size * H / W);
    c.getContext('2d').drawImage(this.canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
}

// Soft ambient sound for each built-in scene, made from filtered noise.
export function ambientNode(ctx, kind) {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = kind === 'rain' ? Math.random() * 2 - 1 : b * 6; }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = kind === 'rain' ? 'highpass' : 'lowpass';
  f.frequency.value = kind === 'rain' ? 2500 : kind === 'waves' ? 500 : 900;
  const gain = ctx.createGain();
  gain.gain.value = kind === 'rain' ? 0.08 : 0.35;
  src.connect(f); f.connect(gain);
  if (kind !== 'rain') { // slow swell for wind and waves
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = kind === 'waves' ? 0.15 : 0.08; lg.gain.value = 0.25;
    lfo.connect(lg); lg.connect(gain.gain); lfo.start();
  }
  src.start();
  return gain;
}
