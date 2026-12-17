// WebGL compositor: one full-screen pass draws the camera, and inside the window
// quad it samples the clip through the inverse homography, so the picture
// keeps true perspective at any angle.

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `precision highp float;
uniform sampler2D uCam, uClip;
uniform vec2 uRes;
uniform vec4 uCamMap;
uniform mat3 uHinv;
uniform float uShow, uFeather, uBright, uWarm, uShade, uHasClip;
uniform vec4 uClipMap;
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec3 cam = texture2D(uCam, px * uCamMap.xy + uCamMap.zw).rgb;
  vec3 col = cam;
  if (uShow > 0.5) {
    vec3 q = uHinv * vec3(px, 1.0);
    if (q.z > 0.0) {
      vec2 uv = q.xy / q.z;
      float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
      if (e > 0.0) {
        vec2 cuv = uv * uClipMap.xy + uClipMap.zw;
        float inClip = step(0.0, cuv.x) * step(cuv.x, 1.0) * step(0.0, cuv.y) * step(cuv.y, 1.0);
        vec3 c = texture2D(uClip, clamp(cuv, 0.0, 1.0)).rgb;
        c = mix(vec3(0.03, 0.05, 0.06), c, inClip * uHasClip);
        c *= uBright;
        c.r *= 1.0 + uWarm * 0.14;
        c.b *= 1.0 - uWarm * 0.14;
        c *= mix(1.0 - uShade, 1.0, smoothstep(0.0, 0.07, e));
        col = mix(cam, clamp(c, 0.0, 1.0), smoothstep(0.0, max(uFeather, 0.0008), e));
      }
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uCam', 'uClip', 'uRes', 'uCamMap', 'uHinv', 'uShow', 'uFeather', 'uBright', 'uWarm', 'uShade', 'uClipMap', 'uHasClip'])
      this.u[n] = gl.getUniformLocation(prog, n);
    this.camTex = this.tex(0);
    this.clipTex = this.tex(1);
    gl.uniform1i(this.u.uCam, 0);
    gl.uniform1i(this.u.uClip, 1);
  }

  tex(unit) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0]));
    return t;
  }

  upload(unit, tex, src) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); return true; }
    catch { return false; }
  }

  // o: { cam, camMap, clip, show, Hinv (row-major, view px -> window uv), clipMap, feather, bright, warm, shade }
  render(o) {
    const gl = this.gl, u = this.u, { width: W, height: H } = this.canvas;
    gl.viewport(0, 0, W, H);
    if (o.cam) this.upload(0, this.camTex, o.cam);
    const hasClip = o.show && o.clip ? this.upload(1, this.clipTex, o.clip) : false;
    gl.uniform2f(u.uRes, W, H);
    gl.uniform4fv(u.uCamMap, o.camMap);
    gl.uniform1f(u.uShow, o.show && o.Hinv ? 1 : 0);
    if (o.Hinv) {
      const m = o.Hinv; // column-major for GLSL
      gl.uniformMatrix3fv(u.uHinv, false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
    }
    gl.uniform4fv(u.uClipMap, o.clipMap || [1, 1, 0, 0]);
    gl.uniform1f(u.uFeather, o.feather ?? 0.004);
    gl.uniform1f(u.uBright, o.bright ?? 1);
    gl.uniform1f(u.uWarm, o.warm ?? 0);
    gl.uniform1f(u.uShade, o.shade ?? 0.18);
    gl.uniform1f(u.uHasClip, hasClip ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
