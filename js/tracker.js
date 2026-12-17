// Planar tracker: keeps the window glued to the wall while the phone moves.
// It follows texture points around the window frame with pyramidal Lucas-Kanade
// optical flow, then fits one motion model (reference frame -> current frame)
// with RANSAC. Everything here works at a small tracking resolution.

import { apply, scaleQuad, inside, isConvex, area, inv, centroid } from './geometry.js';

const jf = window.jsfeat;
const MAX_PTS = 180;
const MIN_PTS = 45;      // below this, look for fresh points
const OK_INLIERS = 12;   // fewer than this and tracking is called lost
const GRID = 6;          // points are spread over a GRID x GRID net

export class PlaneTracker {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.prev = new jf.pyramid_t(3);
    this.curr = new jf.pyramid_t(3);
    this.prev.allocate(w, h, jf.U8_t | jf.C1_t);
    this.curr.allocate(w, h, jf.U8_t | jf.C1_t);
    this.raw = new jf.matrix_t(w, h, jf.U8_t | jf.C1_t);
    this.prevXY = new Float32Array(MAX_PTS * 2);
    this.currXY = new Float32Array(MAX_PTS * 2);
    this.status = new Uint8Array(MAX_PTS);
    this.ref = [];               // matching reference-frame positions, per point
    this.count = 0;
    this.kp = Array.from({ length: (w * h) >> 2 }, () => new jf.keypoint_t(0, 0, 0, 0));
    this.model = new jf.matrix_t(3, 3, jf.F32_t | jf.C1_t);
    this.mask = new jf.matrix_t(MAX_PTS, 1, jf.U8_t | jf.C1_t);
    this.homog = { kernel: new jf.motion_model.homography2d(), params: new jf.ransac_params_t(4, 3, 0.5, 0.995) };
    this.affine = { kernel: new jf.motion_model.affine2d(), params: new jf.ransac_params_t(3, 3, 0.5, 0.995) };
    this.H = null;               // reference -> current
    this.refQuad = null;
    this.active = false;
    this.quality = 'idle';       // idle | ready | slow | lost
    this.inliers = 0;
    this.motion = 0;
    this.lostFrames = 0;
    this.perspective = false;    // whether the last fit used the full homography
    jf.yape06.laplacian_threshold = 16;
    jf.yape06.min_eigen_value_threshold = 16;
  }

  // gray: Uint8Array of w*h luminance values.
  load(gray) {
    const t = this.prev; this.prev = this.curr; this.curr = t;
    this.raw.data.set(gray);
    // A light blur removes sensor noise and aliasing that make points jump.
    jf.imgproc.gaussian_blur(this.raw, this.curr.data[0], 5, 0);
    this.curr.build(this.curr.data[0], true);
  }

  // Start (or restart) tracking from the current frame, for a quad in tracking coords.
  start(quad) {
    this.refQuad = quad.map(p => ({ ...p }));
    this.H = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.count = 0; this.ref = [];
    this.active = true;
    this.lostFrames = 0;
    this.quad = null;
    this.seed(quad, true);
    this.quality = this.count >= OK_INLIERS ? 'ready' : 'lost';
    this.inliers = this.count;
  }

  stop() { this.active = false; this.quality = 'idle'; }

  // Detect corners around the window and add them, spread evenly over a grid
  // so the fit is not decided by one busy corner of the room.
  seed(quad, fresh) {
    const Hinv = fresh ? null : inv(this.H);
    if (!fresh && !Hinv) return;
    const n = jf.yape06.detect(this.curr.data[0], this.kp, 10);
    const outer = scaleQuad(quad, 1.8);
    const inner = scaleQuad(quad, 0.85);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of outer) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const cw = (x1 - x0) / GRID || 1, ch = (y1 - y0) / GRID || 1;
    const cells = Array.from({ length: GRID * GRID }, () => []);
    const used = new Uint8Array(GRID * GRID);
    const near = new Set();
    const key = (x, y) => `${(x / 7) | 0},${(y / 7) | 0}`;
    for (let i = 0; i < this.count; i++) {
      const x = this.currXY[i * 2], y = this.currXY[i * 2 + 1];
      near.add(key(x, y));
      const c = ((y - y0) / ch | 0) * GRID + ((x - x0) / cw | 0);
      if (c >= 0 && c < used.length) used[c]++;
    }
    for (let i = 0; i < n; i++) {
      const k = this.kp[i];
      if (!inside(outer, k)) continue;
      // The inside of a real window can show a far view that moves differently
      // from the wall, so those points count for less.
      const s = inside(inner, k) ? k.score * 0.5 : k.score;
      const c = Math.min(GRID - 1, (k.y - y0) / ch | 0) * GRID + Math.min(GRID - 1, (k.x - x0) / cw | 0);
      if (c >= 0 && c < cells.length) cells[c].push({ x: k.x, y: k.y, s });
    }
    for (const c of cells) c.sort((a, b) => b.s - a.s);
    const per = Math.ceil(MAX_PTS / (GRID * GRID)) + 1;
    // Round-robin over cells, fullest-need first.
    for (let round = 0; round < per && this.count < MAX_PTS; round++) {
      for (let c = 0; c < cells.length && this.count < MAX_PTS; c++) {
        if (used[c] >= per) continue;
        let k;
        while ((k = cells[c].shift())) {
          const kk = key(k.x, k.y);
          if (near.has(kk)) continue;
          near.add(kk);
          break;
        }
        if (!k) continue;
        used[c]++;
        const i = this.count++;
        this.currXY[i * 2] = k.x; this.currXY[i * 2 + 1] = k.y;
        this.ref[i] = fresh ? { x: k.x, y: k.y } : apply(Hinv, k);
      }
    }
  }

  // Call once per frame after load(). Returns the current quad (tracking coords) or null.
  update() {
    if (!this.active) return null;
    if (this.count < 4) { this.markLost(); return null; }
    const n = this.count;
    this.prevXY.set(this.currXY.subarray(0, n * 2));
    jf.optical_flow_lk.track(this.prev, this.curr, this.prevXY, this.currXY, n, 21, 30, this.status, 0.01, 0.0001);

    // Keep the points that were found and stayed in the picture.
    let k = 0, motion = 0;
    const from = [], to = [];
    for (let i = 0; i < n; i++) {
      const x = this.currXY[i * 2], y = this.currXY[i * 2 + 1];
      if (!this.status[i] || x < 2 || y < 2 || x > this.w - 3 || y > this.h - 3) continue;
      motion += Math.hypot(x - this.prevXY[i * 2], y - this.prevXY[i * 2 + 1]);
      this.currXY[k * 2] = x; this.currXY[k * 2 + 1] = y;
      this.ref[k] = this.ref[i];
      from.push(this.ref[k]); to.push({ x, y });
      k++;
    }
    this.count = k; this.ref.length = k;
    this.motion = k ? motion / k : 99;
    if (k < 8) { this.markLost(); return null; }

    // Use the full perspective model only when points surround the window on all
    // sides; with points bunched on one side it would tip the far corners.
    const c = centroid(this.refQuad);
    const quads = [0, 0, 0, 0];
    for (const p of from) quads[(p.x > c.x ? 1 : 0) + (p.y > c.y ? 2 : 0)]++;
    const spread = Math.min(...quads) >= 4;
    let m = this.fit(spread ? this.homog : this.affine, from, to, k);
    this.perspective = spread && !!m;
    if (!m && spread) m = this.fit(this.affine, from, to, k);
    if (!m) { this.markLost(); return null; }
    const H = m;

    // Drop outliers so they do not pull on later frames.
    let j = 0;
    for (let i = 0; i < k; i++) {
      if (!this.mask.data[i]) continue;
      this.currXY[j * 2] = this.currXY[i * 2]; this.currXY[j * 2 + 1] = this.currXY[i * 2 + 1];
      this.ref[j] = this.ref[i];
      j++;
    }
    this.count = j; this.ref.length = j;
    this.inliers = j;

    const quad = this.refQuad.map(p => apply(H, p));
    const a0 = Math.abs(area(this.refQuad)), a1 = Math.abs(area(quad));
    const sane = j >= OK_INLIERS && isConvex(quad) && a1 > a0 * 0.25 && a1 < a0 * 4;
    if (!sane) { this.markLost(); return null; }
    // Jump guard: the window cannot move much further than the points did.
    if (this.quad) {
      const jump = Math.max(...quad.map((p, i) => Math.hypot(p.x - this.quad[i].x, p.y - this.quad[i].y)));
      if (jump > this.motion * 3 + 6) { this.markLost(); return this.lostFrames > 6 ? null : this.quad; }
    }
    this.quad = quad;

    this.H = H;
    this.lostFrames = 0;
    this.quality = this.motion > 9 || j < OK_INLIERS * 2 ? 'slow' : 'ready';
    if (this.count < MIN_PTS) this.seed(quad, false);
    return quad;
  }

  fit(model, from, to, k) {
    const ok = jf.motion_estimator.ransac(model.params, model.kernel, from, to, k, this.model, this.mask, 500);
    return ok ? Array.from(this.model.data.slice(0, 9)) : null;
  }

  markLost() {
    this.lostFrames++;
    if (this.lostFrames > 4) this.quality = 'lost';
    else if (this.quality === 'ready') this.quality = 'slow';
  }
}
