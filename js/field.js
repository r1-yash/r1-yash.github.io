// The full-page canvas behind everything: the faint background grid and the Y.
//
// The background needs no simulation, so its reaction to the mouse is worked out
// on the graphics card. The Y's dots have springs, so they are simulated here and
// their positions are sent to the graphics card each frame.
import { addTask, isStill, pointer, wake } from './loop.js';

const GRID = 26;             // px between background dots
const STIFF = 95, DAMP = 11; // springs: a little bounce, then rest
const CAMERA = 3.4;          // distance of the viewer from the Y
const RISE = .11;            // how far the letter floats above its panel
const PARKED = .1;           // brightness of the Y behind the content
const PARKED_SMALL = .045;   // dimmer on phones, where it can pass behind text

const GRID_VERTEX = `
attribute vec2 at;
uniform vec2 size, scroll, mouse;
uniform vec3 hole;           // centre and half-width of the Y, kept clear of grid dots
uniform float heat, dpr, clear;
varying float alpha;
void main() {
  vec2 p = at + scroll;
  vec2 away = p - mouse;
  float d = length(away);
  float glow = heat * exp(-d * d / 24000.0);
  p += away / max(d, 1.0) * glow * 6.0 * smoothstep(0.0, 50.0, d);
  vec2 h = abs(p - hole.xy) / hole.z;
  float outside = smoothstep(0.96, 1.06, max(h.x, h.y));
  alpha = (0.13 + 0.5 * glow) * mix(1.0, outside, clear);
  gl_PointSize = (1.7 + 1.1 * glow) * dpr;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;

const Y_VERTEX = `
attribute vec4 dot;          // x, y, z, brightness
attribute vec2 look;         // radius, alpha
uniform vec2 size, centre;
uniform vec4 turn;           // sin and cos of both tilts
uniform float scale, fade, dpr;
varying float alpha;
void main() {
  float x = dot.x * turn.y + dot.z * turn.x;
  float z = dot.z * turn.y - dot.x * turn.x;
  float y = dot.y * turn.w - z * turn.z;
  z = dot.y * turn.z + z * turn.w;
  float near = ${CAMERA.toFixed(1)} / (${CAMERA.toFixed(1)} - z);
  vec2 p = centre + vec2(x, -y) * scale * near;
  alpha = look.y * fade * dot.w;
  gl_PointSize = max(look.x * scale * near * 2.0, 0.8) * dpr;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying float alpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = alpha * (1.0 - smoothstep(0.36, 0.5, d));
  gl_FragColor = vec4(vec3(0.957) * a, a);
}`;

// The letter as a polygon, in a box from -1 to 1.
const LETTER = [[-.62, .62], [-.35, .62], [0, .12], [.35, .62], [.62, .62], [.125, -.08], [.125, -.64], [-.125, -.64], [-.125, -.08]];
function inLetter(x, y) {
  let inside = false;
  for (let i = 0, j = LETTER.length - 1; i < LETTER.length; j = i++) {
    const [ax, ay] = LETTER[i], [bx, by] = LETTER[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

// Distance inside the edge of the rounded square; negative means outside.
function panelDepth(x, y) {
  const r = .26, qx = Math.abs(x) - (.94 - r), qy = Math.abs(y) - (.94 - r);
  return r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
}

function buildY(across) {
  const pitch = 2 / across, dots = [];
  for (let row = 0; row < across; row++) {
    for (let col = 0; col < across; col++) {
      const x = -1 + (col + .5) * pitch, y = 1 - (row + .5) * pitch;
      const depth = panelDepth(x, y);
      if (depth < 0) continue;
      const letter = inLetter(x, y);
      dots.push(letter
        ? { x, y, z: RISE, r: pitch * .39, a: 1 }
        : { x, y, z: 0, r: pitch * .2, a: .2 + .22 * Math.max(0, 1 - depth / .09) });
    }
  }
  return dots;
}

const ease = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function field(canvas, slot) {
  let W = 0, H = 0, dpr = 1, dots = [], n = 0, move, live, gridCount = 0;
  let gl = null, programs = null, ctx = null;
  let heat = 0, mx = 0, my = 0, tiltX = 0, tiltY = 0, startCentre = 0, lastScroll = -1;
  let ripples = [];

  // --- drawing -------------------------------------------------------------
  function compile(vertex, names) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source); gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const out = { p };
    for (const name of names) {
      const a = gl.getAttribLocation(p, name);
      out[name] = a >= 0 ? a : gl.getUniformLocation(p, name);
    }
    return out;
  }

  function start() {
    gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) { ctx = canvas.getContext('2d'); return; }
    programs = {
      grid: compile(GRID_VERTEX, ['at', 'size', 'scroll', 'mouse', 'hole', 'heat', 'dpr', 'clear']),
      y: compile(Y_VERTEX, ['dot', 'look', 'size', 'centre', 'turn', 'scale', 'fade', 'dpr']),
      at: gl.createBuffer(), dot: gl.createBuffer(), look: gl.createBuffer(),
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(10 / 255, 10 / 255, 11 / 255, 1);
  }

  function attribute(buffer, location, width) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, width, gl.FLOAT, false, 0, 0);
  }

  function draw(cx, cy, scale, fade, scroll) {
    if (!gl) return drawFlat(cx, cy, scale, fade, scroll);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const g = programs.grid, y = programs.y;
    gl.useProgram(g.p);
    attribute(programs.at, g.at, 2);
    gl.uniform2f(g.size, W, H);
    gl.uniform2f(g.scroll, 0, -(scroll % GRID));
    gl.uniform2f(g.mouse, mx, my);
    gl.uniform3f(g.hole, cx, cy, scale);
    gl.uniform1f(g.heat, heat);
    gl.uniform1f(g.dpr, dpr);
    gl.uniform1f(g.clear, clamp((fade - PARKED) / (1 - PARKED), 0, 1));
    gl.drawArrays(gl.POINTS, 0, gridCount);

    gl.useProgram(y.p);
    attribute(programs.dot, y.dot, 4);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, live);
    attribute(programs.look, y.look, 2);
    gl.uniform2f(y.size, W, H);
    gl.uniform2f(y.centre, cx, cy);
    gl.uniform4f(y.turn, Math.sin(tiltY), Math.cos(tiltY), Math.sin(tiltX), Math.cos(tiltX));
    gl.uniform1f(y.scale, scale);
    gl.uniform1f(y.fade, fade);
    gl.uniform1f(y.dpr, dpr);
    gl.drawArrays(gl.POINTS, 0, n);
  }

  // Without WebGL: the same picture on a plain canvas, without the motion.
  function drawFlat(cx, cy, scale, fade, scroll) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0a0b'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(244,244,245,.13)';
    for (let y = GRID / 2 - (scroll % GRID); y < H; y += GRID) for (let x = GRID / 2; x < W; x += GRID) ctx.fillRect(x, y, 1.2, 1.2);
    if (cy + scale < 0) return;
    for (const d of dots) {
      ctx.fillStyle = `rgba(244,244,245,${d.a * fade})`;
      ctx.beginPath(); ctx.arc(cx + d.x * scale, cy - d.y * scale, d.r * scale, 0, 7); ctx.fill();
    }
  }

  // --- set-up --------------------------------------------------------------
  function build() {
    const small = W < 960;
    dots = buildY(small ? 50 : 76);
    n = dots.length;
    move = new Float32Array(n * 6);  // offset x, y, z and velocity x, y, z
    live = new Float32Array(n * 4);
    if (!isStill()) {
      for (let i = 0; i < n; i++) {  // begin scattered, so the springs assemble it
        const a = Math.random() * 6.28, r = .15 + Math.random() * .5;
        move[i * 6] = Math.cos(a) * r; move[i * 6 + 1] = Math.sin(a) * r; move[i * 6 + 2] = Math.random() * .8;
      }
    }
    upload();
  }

  function upload() {
    if (!gl) return;
    const grid = [];
    for (let y = GRID / 2; y < H + GRID; y += GRID) for (let x = GRID / 2; x < W; x += GRID) grid.push(x, y);
    gridCount = grid.length / 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.at);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grid), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.look);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dots.flatMap((d) => [d.r, d.a])), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.dot);
    gl.bufferData(gl.ARRAY_BUFFER, live.byteLength, gl.DYNAMIC_DRAW);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
    if (w === W && h === H && ratio === dpr) return;
    const rebuild = !n || (W < 960) !== (w < 960);
    W = w; H = h; dpr = ratio;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const box = slot.getBoundingClientRect();
    startCentre = Math.min(box.top + scrollY + box.height / 2, H * .55);
    if (rebuild) build(); else upload();
    wake(task);
  }

  // --- motion --------------------------------------------------------------
  // Where the Y is now. On Home it sits in its slot; after that it glides to a
  // fixed place behind the content and dims.
  function place() {
    const box = slot.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2, scale = box.width / 2;
    if (isStill() || !gl) return { x, y, scale, fade: 1, p: 0 };
    const p = clamp((startCentre - y) / (H * .7), 0, 1), e = ease(p);
    const small = W < 960;
    const px = small ? W * .5 : W * .7, py = H * .54, ps = small ? W * .42 : Math.min(W * .26, H * .4);
    return {
      x: x + (px - x) * e, y: y + (py - y) * e, scale: scale + (ps - scale) * e,
      fade: 1 + ((small ? PARKED_SMALL : PARKED) - 1) * ease(clamp(p * 1.7, 0, 1)), p,
    };
  }

  // The point on the tilted panel that is under a point on the screen.
  function underPointer(at, sx, sy) {
    const x = (sx - at.x) / at.scale, y = -(sy - at.y) / at.scale;
    const sa = Math.sin(tiltY), ca = Math.cos(tiltY), sb = Math.sin(tiltX), cb = Math.cos(tiltX);
    const nx = sa, ny = -ca * sb, nz = ca * cb;
    const t = nz * CAMERA / (nz * CAMERA - nx * x - ny * y);
    const qx = x * t, qy = y * t, qz = CAMERA * (1 - t);
    const vz = qz * cb - qy * sb;
    return [qx * ca - vz * sa, qy * cb + qz * sb];
  }

  function simulate(dt, at, now) {
    const active = pointer.on && at.p < .35;
    const [px, py] = active ? underPointer(at, pointer.x, pointer.y) : [9, 9];
    const reach = .27;
    ripples = ripples.filter((r) => now - r.born < 1700);
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const d = dots[i], m = i * 6, l = i * 4;
      let fx = 0, fy = 0, fz = 0, glow = 0;
      const ax = d.x + move[m] - px, ay = d.y + move[m + 1] - py, q = ax * ax + ay * ay;
      if (q < reach * reach) {
        const len = Math.sqrt(q) || .001, f = (1 - len / reach) ** 2 * 17;
        fx = ax / len * f; fy = ay / len * f;
      }
      for (const r of ripples) {
        const rx = d.x - r.x, ry = d.y - r.y, len = Math.hypot(rx, ry) || .001, age = (now - r.born) / 1000;
        const wave = Math.exp(-(((len - age * 1.6) / .11) ** 2)) * Math.max(0, 1 - age / 1.7);
        fx += rx / len * wave * 7; fy += ry / len * wave * 7; fz += wave * 22; glow += wave;
      }
      for (let k = 0; k < 3; k++) {
        const v = m + 3 + k;
        move[v] += ((k === 0 ? fx : k === 1 ? fy : fz) - move[m + k] * STIFF - move[v] * DAMP) * dt;
        move[m + k] += move[v] * dt;
        energy = Math.max(energy, Math.abs(move[v]), Math.abs(move[m + k]));
      }
      live[l] = d.x + move[m]; live[l + 1] = d.y + move[m + 1]; live[l + 2] = d.z + move[m + 2];
      live[l + 3] = 1 + glow * 1.6;
    }
    return energy > .002 || ripples.length > 0;
  }

  function rest() {
    move.fill(0); ripples = [];
    for (let i = 0; i < n; i++) live.set([dots[i].x, dots[i].y, dots[i].z, 1], i * 4);
  }

  function tick(dt, now) {
    const at = place(), scroll = Math.max(scrollY, 0);
    if (isStill() || !gl) {
      heat = tiltX = tiltY = 0;
      rest();
      draw(at.x, at.y, at.scale, 1, scroll);
      return false;
    }
    // Follow the pointer softly. It fades in where it enters, without sliding.
    const follow = 1 - Math.exp(-dt * 11);
    if (heat < .02) { mx = pointer.x; my = pointer.y; }
    mx += (pointer.x - mx) * follow; my += (pointer.y - my) * follow;
    heat += ((pointer.on ? 1 : 0) - heat) * (1 - Math.exp(-dt * 6));

    const home = 1 - ease(clamp(at.p * 2, 0, 1));
    const lookX = pointer.on ? clamp((pointer.x - at.x) / W, -.8, .8) : 0;
    const lookY = pointer.on ? clamp((pointer.y - at.y) / H, -.8, .8) : 0;
    const wantY = home * (lookX * .5 + Math.sin(now / 2600) * .05) + (1 - home) * Math.sin(scroll / H * 1.3) * .3;
    const wantX = home * (lookY * .42 + Math.cos(now / 3100) * .04);
    const turn = 1 - Math.exp(-dt * 4.5);
    tiltY += (wantY - tiltY) * turn; tiltX += (wantX - tiltX) * turn;

    const moving = simulate(dt, at, now);
    draw(at.x, at.y, at.scale, at.fade, scroll);
    const settled = Math.abs(pointer.x - mx) + Math.abs(pointer.y - my) < .3 || heat < .01;
    const scrolled = scroll !== lastScroll;
    lastScroll = scroll;
    return home > 0 || moving || scrolled || !settled
      || Math.abs((pointer.on ? 1 : 0) - heat) > .01 || Math.abs(wantY - tiltY) + Math.abs(wantX - tiltX) > .001;
  }

  start();
  const task = addTask(tick);
  resize();
  new ResizeObserver(resize).observe(canvas);
  addEventListener('scroll', () => wake(task), { passive: true });
  addEventListener('click', (e) => {
    if (isStill() || !gl || e.target.closest('a, button')) return;
    const at = place();
    if (at.p > .35) return;
    const [x, y] = underPointer(at, e.clientX, e.clientY);
    if (Math.max(Math.abs(x), Math.abs(y)) > 1.05) return;
    ripples = [...ripples.slice(-2), { x, y, born: performance.now() }];
    wake(task);
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); task.visible = false; });
  canvas.addEventListener('webglcontextrestored', () => { start(); upload(); task.visible = true; wake(task); });
}
