// A drawn room that stands in for the camera when there is none (a laptop,
// or permission refused). It sways like a hand-held phone so tracking can be tried.

import { rand } from './util.js';

const TW = 1600, TH = 2400;

function buildRoom() {
  const c = document.createElement('canvas');
  c.width = TW; c.height = TH;
  const g = c.getContext('2d');
  const r = rand(5);
  // Plaster wall with fine texture, so there is something to track.
  g.fillStyle = '#d9cfbf'; g.fillRect(0, 0, TW, TH);
  for (let i = 0; i < 26000; i++) {
    const v = 150 + r() * 80 | 0;
    g.fillStyle = `rgba(${v},${v - 12},${v - 30},${0.12 + r() * 0.25})`;
    g.fillRect(r() * TW, r() * TH, 2 + r() * 5, 2 + r() * 5);
  }
  // Skirting and floor.
  g.fillStyle = '#7a5b43'; g.fillRect(0, TH * 0.82, TW, TH * 0.18);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(40,25,15,${0.15 + r() * 0.2})`; g.fillRect(0, TH * 0.82 + i * 11, TW, 2); }
  g.fillStyle = '#efe9df'; g.fillRect(0, TH * 0.8, TW, 40);
  // Window: wooden frame around pale glass.
  const wx = 380, wy = 620, ww = 840, wh = 1040;
  g.fillStyle = '#5b4030'; g.fillRect(wx - 60, wy - 60, ww + 120, wh + 120);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(30,18,10,${r() * 0.35})`; g.fillRect(wx - 60 + r() * (ww + 120), wy - 60 + r() * (wh + 120), 8 + r() * 30, 2); }
  const grd = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
  grd.addColorStop(0, '#c9dbe2'); grd.addColorStop(1, '#eef3f4');
  g.fillStyle = grd; g.fillRect(wx, wy, ww, wh);
  g.fillStyle = '#5b4030'; g.fillRect(wx + ww / 2 - 14, wy, 28, wh); g.fillRect(wx, wy + wh / 2 - 14, ww, 28);
  g.fillStyle = '#e9e2d6'; g.fillRect(wx - 90, wy + wh + 60, ww + 180, 46); // sill
  // Poster, switch and plant give the tracker strong corners.
  g.fillStyle = '#23464a'; g.fillRect(90, 380, 200, 280);
  g.fillStyle = '#e3b26b'; g.beginPath(); g.arc(190, 480, 50, 0, 7); g.fill();
  g.fillStyle = '#f4efe6'; g.fillRect(110, 590, 160, 14); g.fillRect(110, 620, 110, 10);
  g.fillStyle = '#f7f4ee'; g.fillRect(1340, 1320, 90, 140);
  g.fillStyle = '#c8c1b4'; g.fillRect(1370, 1360, 30, 60);
  g.fillStyle = '#8b5a3c'; g.fillRect(1300, 1720, 160, 170);
  g.fillStyle = '#2f6a4a';
  for (let i = 0; i < 14; i++) { g.save(); g.translate(1380, 1720); g.rotate(-1.4 + i * 0.2); g.beginPath(); g.ellipse(0, -120, 26, 120, 0, 0, 7); g.fill(); g.restore(); }
  // Clock
  g.fillStyle = '#f4efe6'; g.beginPath(); g.arc(1380, 560, 90, 0, 7); g.fill();
  g.strokeStyle = '#2b2b2b'; g.lineWidth = 8; g.stroke();
  g.beginPath(); g.moveTo(1380, 560); g.lineTo(1380, 500); g.moveTo(1380, 560); g.lineTo(1420, 580); g.stroke();
  return c;
}

export class DemoRoom {
  constructor(w, h) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w; this.canvas.height = h;
    this.g = this.canvas.getContext('2d');
    this.room = buildRoom();
    this.width = w; this.height = h;
    this.t0 = performance.now();
  }
  frame() {
    // Tests can set DemoRoom.step to advance a fixed time per frame.
    this.t = DemoRoom.step ? (this.t || 0) + DemoRoom.step : (performance.now() - this.t0) / 1000;
    const t = this.t;
    const { g, width: w, height: h } = this;
    const s = (w / TW) * 1.25 * (1 + 0.04 * Math.sin(t * 0.37));
    const x = Math.sin(t * 0.5) * 120 + Math.sin(t * 1.3) * 12;
    const y = Math.cos(t * 0.41) * 60;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.translate(w / 2 + x, h / 2 + y);
    g.rotate(Math.sin(t * 0.3) * 0.05);
    g.scale(s, s);
    g.translate(-TW / 2, -TH / 2);
    this.m = g.getTransform(); // room texture -> view, kept for tests
    g.drawImage(this.room, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}
