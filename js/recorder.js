// Records the composited canvas plus a mixed sound track into one video file.

const TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickType() {
  if (!window.MediaRecorder) return null;
  return TYPES.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
}

export class Recorder {
  constructor(canvas, audioStream) {
    this.canvas = canvas;
    this.audioStream = audioStream;
  }

  start(seconds, onTick) {
    return new Promise((resolve, reject) => {
      const type = pickType();
      if (type === null) return reject(new Error('Recording is not supported in this browser'));
      const video = this.canvas.captureStream(30);
      const tracks = [...video.getVideoTracks()];
      if (this.audioStream) tracks.push(...this.audioStream.getAudioTracks());
      const stream = new MediaStream(tracks);
      const opts = { videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 160_000 };
      if (type) opts.mimeType = type;
      let rec;
      try { rec = new MediaRecorder(stream, opts); } catch (e) { return reject(e); }
      const chunks = [];
      rec.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
      rec.onerror = e => reject(e.error || new Error('Recording failed'));
      rec.onstop = () => {
        video.getTracks().forEach(t => t.stop());
        const mime = rec.mimeType || type || 'video/webm';
        resolve({ blob: new Blob(chunks, { type: mime.split(';')[0] }), mime, ext: mime.includes('mp4') ? 'mp4' : 'webm' });
      };
      this.rec = rec;
      const t0 = performance.now();
      rec.start(250);
      const tick = () => {
        if (rec.state !== 'recording') return;
        const t = (performance.now() - t0) / 1000;
        onTick?.(Math.min(1, t / seconds), t);
        if (t >= seconds) rec.stop();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  stop() { if (this.rec?.state === 'recording') this.rec.stop(); }
}
