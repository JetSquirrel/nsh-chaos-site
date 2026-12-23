// The home page's first screen: 1,000 real seeds of examples/retry-storm as a landscape of requests, which the camera
// glides over by itself. Plain WebGL2, no libraries. Scrolling does nothing to it. With reduced motion it is one still
// frame; without WebGL2, a still picture.

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const stage = $("stage"), canvas = $("storm");

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ---------------------------------------------------------------- the world
// One unit is one second across (x), and a row is a seed (z). Seed 1000 is nearest.
const SEEDS = 1000, DZ = 0.13;
const FOV = 0.96;

// ---------------------------------------------------------------- data
async function loadStorm() {
  const res = await fetch("assets/storm.bin");
  if (!res.ok) throw new Error(`storm.bin: ${res.status}`);
  // The file is gzip. A server may already have unpacked it.
  let buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

  const u16 = new Uint16Array(buf, 0, (buf.byteLength >> 1));
  const seeds = u16[1], episodes = u16[2];
  const counts = u16.subarray(4, 4 + seeds), flags = u16.subarray(4 + seeds, 4 + 2 * seeds);
  const ep = u16.subarray(4 + 2 * seeds, 4 + 2 * seeds + 2 * episodes);
  const total = counts.reduce((a, b) => a + b, 0);
  const bytes = new Uint8Array(buf, 2 * (4 + 2 * seeds + 2 * episodes));
  let dt = total; // the times follow the outcomes

  // Per request: time in ms, row, requests in the second around it, outcome.
  const needles = new Uint16Array(total * 4);
  const ticks = new Uint16Array(total);
  let i = 0;
  for (let row = 0; row < seeds; row++) {
    const from = i, to = i + counts[row];
    let t = 0;
    for (; i < to; i++) {
      while (bytes[dt] === 255) { t += 255; dt++; }
      t += bytes[dt++];
      ticks[i] = t;
    }
    let lo = from, hi = from;
    for (let k = from; k < to;) {
      let n = k;
      while (n < to && ticks[n] === ticks[k]) n++; // requests in one 50 ms step stand side by side
      while (ticks[lo] < ticks[k] - 10) lo++;
      while (hi < to && ticks[hi] < ticks[k] + 10) hi++;
      for (let j = k; j < n; j++) needles.set([ticks[k] * 50 + ((j - k) / (n - k)) * 50, row, hi - lo, bytes[j]], j * 4);
      k = n;
    }
  }
  const bands = new Uint16Array(episodes * 4);
  for (let row = 0, e = 0; row < seeds; row++)
    for (let n = flags[row] >> 1; n > 0; n--, e++) bands.set([ep[2 * e] * 50, ep[2 * e + 1] * 50, row, 0], e * 4);
  return { needles, bands, total, episodes, counts, passed: Array.from(flags, (f) => (f & 1) === 1) };
}

// ---------------------------------------------------------------- shaders
const COMMON = `#version 300 es
precision highp float;
uniform mat4 u_vp; uniform vec3 u_eye; uniform float u_px, u_time;
const float DZ = ${DZ.toFixed(4)}, ROWS = ${SEEDS}.0;
float zOf(float seed) { return -(ROWS - seed) * DZ; }
`;

const NEEDLE_VS = COMMON + `
layout(location=0) in vec2 a_q;
layout(location=1) in vec4 a_i;
uniform float u_front, u_head, u_mirror; uniform vec4 u_taps[4];
out vec2 v_q; out vec4 v_c; out float v_h; out vec3 v_l;
void main() {
  float t = a_i.x / 1000.0, seed = a_i.y + 1.0, rate = a_i.z, kind = a_i.w;
  float x = t - 30.0, z = zOf(seed);
  float h = 0.34 * pow(rate, 0.62);

  // The clock's front raises the needles as it passes; they overshoot and settle.
  float age = (u_front - t) * 0.16 - seed * 0.00045;
  float up = age <= 0.0 ? 0.0 : 1.0 - exp(-5.0 * age) * cos(11.0 * age);
  float heat = age <= 0.0 ? 0.0 : exp(-2.2 * age);
  // Later sweeps of the clock light them again.
  float since = u_head - t - seed * 0.004;
  if (since > 0.0) { float g = exp(-since * 0.55); heat += 0.75 * g; up += 0.10 * g; }
  // A tap runs out in a ring.
  for (int i = 0; i < 4; i++) {
    float a = u_time - u_taps[i].z;
    if (a < 0.0 || a > 4.0) continue;
    float d = distance(vec2(x, z), u_taps[i].xy) - a * 13.0;
    float w = exp(-d * d * 0.35) * exp(-a * 0.9);
    up += w * 0.9; heat += w * 1.6;
  }
  h *= up;

  vec3 base = vec3(x, 0.0, z);
  float dist = max(0.05, u_eye.z - z);
  float px = dist * u_px, w = max(0.017, px * 0.62);
  float thin = 0.017 / w;
  vec3 p = base + vec3(a_q.x * w, a_q.y * h * u_mirror, 0.0);
  gl_Position = u_vp * vec4(p, 1.0);

  vec3 blue = vec3(0.30, 0.50, 1.00), amber = vec3(1.00, 0.70, 0.20), red = vec3(1.00, 0.16, 0.10);
  vec3 c = kind < 0.5 ? blue : mix(amber, red, smoothstep(9.0, 12.0, rate));
  if (kind > 3.5) c = vec3(0.72, 0.80, 0.95);
  c = mix(c, vec3(1.0, 0.93, 0.80), clamp(heat, 0.0, 1.0) * 0.55);
  // Rows are drawn far to near, so each one stands in front of the last. Distance fades them into the haze.
  float a = clamp(thin * 1.5, 0.16, 1.0) * smoothstep(0.6, 3.0, dist);
  float haze = 1.0 - exp(-dist / 58.0);
  v_l = vec3(1.0 + 1.6 * heat, haze, exp(-dist / 34.0));
  if (h < 0.001 || a < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  v_q = a_q; v_c = vec4(c, a); v_h = h;
}`;
const NEEDLE_FS = `#version 300 es
precision highp float;
in vec2 v_q; in vec4 v_c; in float v_h; in vec3 v_l; uniform float u_mirror; out vec4 o;
void main() {
  float y = v_q.y;
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(v_q.x));
  float tip = exp(-(1.0 - y) * v_h * 9.0);
  float lum = (0.05 + 0.50 * y * y + 2.6 * tip * (0.30 + v_l.z)) * v_l.x;
  vec3 hazeCol = vec3(0.060, 0.095, 0.155);
  vec3 c = mix(v_c.rgb * lum, hazeCol, v_l.y * (1.0 - 0.45 * y));
  float a = v_c.a * edge;
  if (u_mirror < 0.0) a *= 0.34 * exp(-y * v_h * 0.7);
  o = vec4(c * a, a);
}`;

const BAND_VS = COMMON + `
layout(location=0) in vec2 a_q;
layout(location=1) in vec4 a_i;
uniform float u_front; out float v_a;
void main() {
  float seed = a_i.z + 1.0, z = zOf(seed);
  float t1 = min(a_i.y / 1000.0, max(a_i.x / 1000.0, u_front - seed * 0.003));
  float x = mix(a_i.x / 1000.0, t1, a_q.x * 0.5 + 0.5) - 30.0;
  gl_Position = u_vp * vec4(x, 0.0, z + (a_q.y - 0.5) * DZ * 0.8, 1.0);
  float dist = u_eye.z - z;
  v_a = 0.085 * exp(-max(dist, 0.0) / 42.0);
}`;
const BAND_FS = `#version 300 es
precision highp float; in float v_a; out vec4 o;
void main() { o = vec4(vec3(1.0, 0.66, 0.18) * v_a, 0.0); }`;

const FULL_VS = `#version 300 es
layout(location=0) in vec2 a_q; out vec2 v_uv;
void main() { v_uv = vec2(a_q.x * 0.5 + 0.5, a_q.y); gl_Position = vec4(a_q.x, a_q.y * 2.0 - 1.0, 0.0, 1.0); }`;

// Sky, and the sheet of chart paper everything stands on.
const SKY_FS = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
uniform mat4 u_inv; uniform vec3 u_eye; uniform float u_front, u_head;
float line(float v, float w) { float f = fwidth(v), d = abs(fract(v - 0.5) - 0.5); return (1.0 - smoothstep(w * f, (w + 1.0) * f, d)) * clamp(0.6 / (f + 0.001) * 0.4, 0.0, 1.0); }
void main() {
  vec4 a = u_inv * vec4(v_uv * 2.0 - 1.0, -1.0, 1.0), b = u_inv * vec4(v_uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
  float up = dir.y;
  vec3 night = mix(vec3(0.050, 0.084, 0.142), vec3(0.020, 0.034, 0.066), smoothstep(0.0, 0.5, abs(up)));
  // A light at the far end of the field.
  float far = length(vec2(dir.x * 0.55, dir.y * 1.5));
  night += vec3(1.0, 0.86, 0.62) * exp(-far * 13.0) * 0.20;
  vec3 c = night;
  if (up < -0.0005) {
    float d = -u_eye.y / up; vec2 p = u_eye.xz + dir.xz * d;
    float inside = step(-30.05, p.x) * step(p.x, 30.05);
    float fade = exp(-d / 30.0) * inside;
    float g = 0.30 * line(p.x, 0.0) + 0.65 * line(p.x / 10.0, 0.6) + 0.12 * line(p.y, 0.0);
    c += vec3(0.30, 0.42, 0.60) * g * fade * 0.75;
    float clock = exp(-abs(p.x + 30.0 - u_front) * 5.0) * step(u_front, 60.0) + 0.5 * exp(-abs(p.x + 30.0 - u_head) * 6.0) * step(0.0, u_head) * step(u_head, 60.0);
    c += vec3(1.0, 0.80, 0.50) * clock * exp(-d / 60.0) * inside * 0.9;
  }
  o = vec4(c, 1.0);
}`;

const DOWN_FS = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_a; uniform vec2 u_t;
void main() {
  vec3 c = texture(u_a, v_uv).rgb * 4.0;
  c += texture(u_a, v_uv + u_t * vec2(1, 1)).rgb + texture(u_a, v_uv + u_t * vec2(-1, 1)).rgb + texture(u_a, v_uv + u_t * vec2(1, -1)).rgb + texture(u_a, v_uv - u_t).rgb;
  o = vec4(min(c / 8.0, vec3(12.0)), 1.0);
}`;
const UP_FS = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_a; uniform vec2 u_t;
void main() {
  vec3 c = vec3(0.0);
  c += texture(u_a, v_uv + u_t * vec2(2, 0)).rgb + texture(u_a, v_uv - u_t * vec2(2, 0)).rgb + texture(u_a, v_uv + u_t * vec2(0, 2)).rgb + texture(u_a, v_uv - u_t * vec2(0, 2)).rgb;
  c += 2.0 * (texture(u_a, v_uv + u_t).rgb + texture(u_a, v_uv - u_t).rgb + texture(u_a, v_uv + u_t * vec2(1, -1)).rgb + texture(u_a, v_uv + u_t * vec2(-1, 1)).rgb);
  o = vec4(c / 12.0, 1.0);
}`;
const FINAL_FS = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_a, u_b; uniform float u_time;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 s = texture(u_a, v_uv).rgb, b = texture(u_b, v_uv).rgb;
  vec3 c = s + b * 0.12;
  c = c / (1.0 + max(c - 0.75, 0.0)); // only the brightest are held back
  vec2 q = v_uv - 0.5; c *= 1.0 - dot(q, q) * 0.5;
  c += (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) / 160.0;
  o = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- matrices (column-major)
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function camera({ x, y, z, pitch, yaw, roll }, tanHalf, aspect) {
  const n = 0.1, f = 400;
  const proj = [1 / (tanHalf * aspect), 0, 0, 0, 0, 1 / tanHalf, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
  const [cp, sp, cy, sy, cr, sr] = [Math.cos(-pitch), Math.sin(-pitch), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)];
  const rx = [1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1];
  const ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const rz = [cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const rot = mul(rz, mul(rx, ry));
  const vp = mul(mul(proj, rot), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]);
  return { vp, inv: invert(vp) };
}
function invert(m) {
  const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], ...[0, 1, 2, 3].map((c) => (c === r ? 1 : 0))]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; }
  }
  const o = new Float32Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
  return o;
}

// ---------------------------------------------------------------- renderer
function createRenderer(data) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("no WebGL2");
  const hdr = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");

  // Start them all, then ask how each went: asking waits for the answer, and drivers can compile several at once.
  const start = (vs, fs) => {
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return { p, shaders };
  };
  const finish = ({ p, shaders }) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error([gl.getProgramInfoLog(p), ...shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join("\n"));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };
  const P = Object.fromEntries(Object.entries({
    needle: start(NEEDLE_VS, NEEDLE_FS), band: start(BAND_VS, BAND_FS), sky: start(FULL_VS, SKY_FS),
    down: start(FULL_VS, DOWN_FS), up: start(FULL_VS, UP_FS), final: start(FULL_VS, FINAL_FS),
  }).map(([name, begun]) => [name, finish(begun)]));

  // Needles lie in the buffer far row to near. upTo[r] is how many the first r rows hold.
  const upTo = new Uint32Array(SEEDS + 1);
  for (let r = 0; r < SEEDS; r++) upTo[r + 1] = upTo[r] + data.counts[r];

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = (instances) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (instances) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.UNSIGNED_SHORT, false, 8, 0);
      gl.vertexAttribDivisor(1, 1);
    }
    return v;
  };
  const V = { needles: vao(data.needles), bands: vao(data.bands), full: vao(null) };

  let W = 0, H = 0, targets = [], LEVELS = 6;
  function resize(w, h) {
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    targets = [];
    for (let i = 0; i <= LEVELS; i++) {
      const tw = Math.max(1, w >> i), th = Math.max(1, h >> i);
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, th, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      targets.push({ tex, fb, w: tw, h: th });
    }
  }
  const into = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : W, t ? t.h : H); };
  const sample = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };

  function render(s) {
    const { vp, inv } = s.cam, eye = s.eye;
    const shared = (u) => {
      gl.uniformMatrix4fv(u.u_vp, false, vp); gl.uniform3f(u.u_eye, eye.x, eye.y, eye.z);
      gl.uniform1f(u.u_px, (2 * s.tanHalf) / H);
      gl.uniform1f(u.u_time, s.time); gl.uniform1f(u.u_front, s.front);
    };
    into(targets[0]);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(V.full);
    gl.useProgram(P.sky.p);
    gl.uniformMatrix4fv(P.sky.u.u_inv, false, inv); gl.uniform3f(P.sky.u.u_eye, eye.x, eye.y, eye.z);
    gl.uniform1f(P.sky.u.u_front, s.front); gl.uniform1f(P.sky.u.u_head, s.head);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.band.p); shared(P.band.u);
    gl.bindVertexArray(V.bands);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.episodes);
    gl.useProgram(P.needle.p); shared(P.needle.u);
    gl.uniform1f(P.needle.u.u_head, s.head); gl.uniform4fv(P.needle.u.u_taps, s.taps);
    gl.bindVertexArray(V.needles);
    // Rows less than 0.5 in front of the camera are clear in the shader, and those behind it out of view: leave both out.
    const ahead = upTo[clamp(Math.ceil(SEEDS + (eye.z - 0.5) / DZ), 0, SEEDS)];
    for (const m of s.mirror ? [-1, 1] : [1]) {
      gl.uniform1f(P.needle.u.u_mirror, m);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ahead);
    }

    // Glow: down a chain of half sizes and back up, adding each.
    gl.disable(gl.BLEND);
    gl.bindVertexArray(V.full);
    gl.useProgram(P.down.p);
    for (let i = 1; i <= LEVELS; i++) {
      into(targets[i]); sample(0, targets[i - 1].tex, P.down.u.u_a);
      gl.uniform2f(P.down.u.u_t, 1 / targets[i - 1].w, 1 / targets[i - 1].h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.useProgram(P.up.p);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = LEVELS; i > 1; i--) {
      into(targets[i - 1]); sample(0, targets[i].tex, P.up.u.u_a);
      gl.uniform2f(P.up.u.u_t, 0.5 / targets[i].w, 0.5 / targets[i].h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    into(null);
    gl.useProgram(P.final.p);
    sample(0, targets[0].tex, P.final.u.u_a); sample(1, targets[1].tex, P.final.u.u_b);
    gl.uniform1f(P.final.u.u_time, s.time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  return { render, resize };
}

// ---------------------------------------------------------------- the landscape, moving
function landscape(data, reduced) {
  const gfx = createRenderer(data);
  const taps = new Float32Array(16).fill(-100);
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  let vw = 0, vh = 0, quality = 1, tanHalf = 0;
  let clock = 0, last = 0, running = true, visible = true, raf = 0;
  const measure = () => {
    vw = stage.clientWidth; vh = stage.clientHeight;
    tanHalf = Math.tan(FOV / 2) * (vw < vh ? 1.12 : 1);
    const dpr = Math.min(devicePixelRatio || 1, 2) * quality;
    gfx.resize(Math.round(vw * dpr), Math.round(vh * dpr));
  };

  // A slow glide out over the field and back, 100 s for both.
  const pose = () => ({
    x: -13 + mouse.sx * 2.2 + Math.sin(clock * 0.13) * 0.9,
    y: 9 + mouse.sy * 0.8,
    z: 3.5 - 36 * (0.5 - 0.5 * Math.cos((clock * Math.PI) / 50)),
    pitch: vw < vh ? -0.14 : 0, yaw: mouse.sx * -0.03, roll: 0,
  });

  function paint() {
    const eye = pose();
    // The first sweep of the clock raises the needles; later ones light them again.
    const front = reduced ? 1000 : (clock - 0.25) * 19, head = clock > 9 ? ((clock - 9) % 9) * 14 : -1000;
    gfx.render({ cam: camera(eye, tanHalf, vw / vh), eye, tanHalf, time: clock, front, head, taps, mirror: quality > 0.6 });
  }

  measure();
  addEventListener("resize", () => { measure(); paint(); });
  if (reduced) { paint(); return; }

  // Lower the resolution if frames come late.
  let slow = 0, frames = 0;
  function loop(now) {
    raf = 0;
    // The glide is slow: on a 120 Hz screen, every other frame is enough.
    if (last && now - last < 10) { wake(); return; }
    const gap = last ? now - last : 16;
    last = now;
    if (gap < 250) {
      slow = slow * 0.95 + gap * 0.05;
      if (++frames > 50 && slow > 24 && Math.min(devicePixelRatio || 1, 2) * quality > 0.85) { quality *= 0.8; frames = 0; slow = 16; measure(); }
    }
    if (running) clock += Math.min(0.05, gap / 1000);
    mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05;
    paint();
    if (running || Math.abs(mouse.x - mouse.sx) + Math.abs(mouse.y - mouse.sy) > 0.002) wake(); else last = 0;
  }
  const wake = () => { if (!raf && visible) raf = requestAnimationFrame(loop); };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; wake(); }).observe(stage);

  stage.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    mouse.x = (e.clientX / vw) * 2 - 1; mouse.y = 1 - (e.clientY / vh) * 2; wake();
  });
  // A tap on the field runs out through the requests.
  let nextTap = 0;
  stage.addEventListener("click", (e) => {
    if (e.target.closest("a, button, code") || String(getSelection())) return;
    const box = stage.getBoundingClientRect(), inv = camera(pose(), tanHalf, vw / vh).inv;
    const at = (z) => { const v = [((e.clientX - box.left) / vw) * 2 - 1, 1 - ((e.clientY - box.top) / vh) * 2, z, 1], o = [0, 1, 2, 3].map((r) => v.reduce((s, c, k) => s + inv[k * 4 + r] * c, 0)); return o.slice(0, 3).map((c) => c / o[3]); };
    const p = at(-1), q = at(1), d = q.map((c, k) => c - p[k]);
    const k = d[1] < 0 ? Math.min(-p[1] / d[1], 0.2) : 0.1;
    taps.set([p[0] + d[0] * k, p[2] + d[2] * k, clock, 0], nextTap * 4);
    nextTap = (nextTap + 1) % 4;
    if (!running) $("pause").click();
  });
  $("pause").addEventListener("click", (e) => { running = !running; e.currentTarget.textContent = running ? "Pause motion" : "Resume motion"; wake(); });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); visible = false; root.classList.remove("live"); root.classList.add("poster"); });
}

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
try {
  landscape(await loadStorm(), reduced);
  if (!reduced) root.classList.add("live");
} catch (err) {
  console.warn("nsh-chaos: showing a still picture.", err);
  root.classList.add("poster");
}
