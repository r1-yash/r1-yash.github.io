// The full-page canvas behind everything: the faint background grid, and the dots
// that travel through the page and form a new shape for each part of it.
//
// Each shape is a list of dots stored on the graphics card (shapes.js). The card
// moves every dot from one shape to the next, and how far along it is depends only
// on the scroll position, so scrolling back rewinds it. The push of the cursor and
// the bounce are springs, simulated here as offsets on top.
import { addTask, isStill, pointer, wake } from './loop.js';
import { STRIDE, heatShape, letterY, pack, shape, spell, wordPanel } from './shapes.js';

const GRID = 26;             // px between background dots
const STIFF = 95, DAMP = 11; // springs: a little bounce, then rest
const CAMERA = 3.4;          // distance of the viewer from a shape
const FOLLOW = 9;            // how quickly the dots catch up with the scroll
const WIDE = 960;            // px from which sections have two columns

// Where each shape stands and when it forms. `slot` is an empty element that holds
// its place. It starts forming when the top of `when` is at `from` (a share of the
// screen height) and is complete at `to`. `tilt` is how it's turned at rest.
const HOME = { shape: 'home', slot: '.y-slot', clear: 1 };
const WIDE_STOPS = [
  HOME,
  { shape: 'fingerprint', slot: '#identity .stage', when: '#identity', from: .86, to: .3, tilt: [0, -.25] },
  { shape: 'layers', slot: '#stack .stage', when: '#stack', from: .86, to: .3, tilt: [0, .1] },
  { shape: 'plane', slot: '#projects .head .stage', when: '#projects', from: .86, to: .3, tilt: [0, 0] },
  { shape: 'bug', slot: '#projects .head .stage', when: '#debuggernaut', from: .86, to: .62, tilt: [.1, .25] },
  { shape: 'tick', slot: '#projects .head .stage', when: '#debuggernaut', from: .46, to: .33, tilt: [0, -.2] },
  { shape: 'path', slot: '#projects .head .stage', when: '#trajeval', from: .6, to: .42, tilt: [.05, -.3] },
  { shape: 'tree', slot: '#projects .head .stage', when: '#cartograph', from: .7, to: .5, tilt: [0, .3] },
  { shape: 'terminal', slot: '#logs .stage', when: '#logs', from: .86, to: .3, tilt: [0, -.35] },
  { shape: 'heat', slot: '#matrix canvas', when: '#stats', from: .8, to: .16, flat: true, clear: 1, hole: '#heat-panel' },
  { shape: 'controller', slot: '#play .stage', when: '#play', from: .86, to: .3, tilt: [.15, .3] },
  { shape: 'Y', slot: '#contact .finale', when: '#contact', from: .86, to: .3, clear: 1 },
];
const small = (name, slot, tilt, more) => ({ shape: name, slot, when: slot, from: .95, to: .55, tilt, ...more });
const SMALL_STOPS = [
  HOME,
  small('plane', '.stage.for-job-pilot', [0, 0]),
  small('bug', '.stage.for-debuggernaut', [.1, .2], { to: .68 }),
  { ...small('tick', '.stage.for-debuggernaut', [0, -.2]), from: .5, to: .38 },
  small('path', '.stage.for-trajeval', [.05, -.2], { from: .84 }),
  small('tree', '.stage.for-cartograph', [0, .25]),
  small('heat', '#matrix canvas', null, { from: .95, to: .62, flat: true, clear: 1, hole: '#heat-panel' }),
  small('Y', '#contact .finale', null, { clear: 1, to: .7 }),
];

// The project each shape belongs to, so its box can light up with it.
const PROJECT = { plane: 'job-pilot', bug: 'debuggernaut', tick: 'debuggernaut', path: 'trajeval', tree: 'cartograph' };

// The heatmap (matrix.js) and this canvas hand over to each other: the dots land
// on the days, then the real chart appears in their place.
export const heat = { days: null, shown: 1, changed: 0, redraw: () => {} };

const GRID_VERTEX = `
attribute vec2 at;
uniform vec2 size, scroll, mouse;
uniform vec4 hole;           // centre and half-size of an area kept clear of grid dots
uniform float heat, dpr, clear;
varying float alpha;
varying vec3 ink;
void main() {
  vec2 p = at + scroll;
  vec2 away = p - mouse;
  float d = length(away);
  float glow = heat * exp(-d * d / 24000.0);
  p += away / max(d, 1.0) * glow * 6.0 * smoothstep(0.0, 50.0, d);
  vec2 h = abs(p - hole.xy) - hole.zw;
  float outside = smoothstep(-6.0, 10.0, max(h.x, h.y));
  alpha = (0.13 + 0.5 * glow) * mix(1.0, outside, clear);
  ink = vec3(0.957);
  gl_PointSize = (1.7 + 1.1 * glow) * dpr;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;

const DOT_VERTEX = `
attribute vec4 a, b;         // x, y, z and radius in this shape and the next
attribute vec2 lookA, lookB; // brightness, blueness
attribute vec4 push;         // spring offset x, y, z, and glow
attribute float seed;
uniform vec2 size;
uniform vec3 placeA, placeB; // centre and scale on the screen
uniform vec4 turnA, turnB;   // sin and cos of both tilts
uniform vec2 fade;
uniform float t, dpr;
varying float alpha;
varying vec3 ink;
vec3 project(vec3 q, vec4 turn, vec3 place) {
  q += push.xyz;
  float x = q.x * turn.y + q.z * turn.x;
  float z = q.z * turn.y - q.x * turn.x;
  float y = q.y * turn.w - z * turn.z;
  z = q.y * turn.z + z * turn.w;
  float near = ${CAMERA.toFixed(1)} / (${CAMERA.toFixed(1)} - z);
  return vec3(place.xy + vec2(x, -y) * place.z * near, place.z * near);
}
void main() {
  // Each dot leaves at its own moment and curves on the way.
  float e = smoothstep(0.0, 1.0, clamp(t * 1.6 - seed * 0.6, 0.0, 1.0));
  vec3 from = project(a.xyz, turnA, placeA), to = project(b.xyz, turnB, placeB);
  float flight = sin(e * 3.14159);
  vec2 way = to.xy - from.xy;
  float far = min(length(way) * 0.22, 130.0) + 26.0;
  float angle = seed * 40.0;
  vec2 p = mix(from.xy, to.xy, e) + vec2(cos(angle), sin(angle)) * flight * far * (0.35 + 0.65 * fract(seed * 7.3));
  // In flight, lit dots dim so they don't fight with text, and spare ones show faintly.
  alpha = (mix(lookA.x * fade.x, lookB.x * fade.y, e) * (1.0 - 0.6 * flight) + 0.13 * flight) * (1.0 + push.w);
  ink = mix(vec3(0.957), vec3(0.373, 0.51, 1.0), mix(lookA.y, lookB.y, e));
  gl_PointSize = max(mix(a.w * from.z, b.w * to.z, e) * 2.0, 0.8) * dpr;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying float alpha;
varying vec3 ink;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = min(alpha, 1.0) * (1.0 - smoothstep(0.36, 0.5, d));
  gl_FragColor = vec4(ink * a, a);
}`;

const ease = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const find = (selector) => document.querySelector(selector);

export function field(canvas, input, hint) {
  let W = 0, H = 0, dpr = 1, n = 0, gridCount = 0;
  let gl = null, programs = null, ctx = null;
  let stops = [], shapes = {};       // shapes: name -> { dots, buffer }
  let move, live, moving = true;     // spring state; live is what the card reads
  let glow = 0, mx = 0, my = 0, lookX = 0, lookY = 0, eased = -1;
  let ripples = [], typed = '', heatSeen = 0, lit = null;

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
      dots: compile(DOT_VERTEX, ['a', 'b', 'lookA', 'lookB', 'push', 'seed', 'size', 'placeA', 'placeB', 'turnA', 'turnB', 'fade', 't', 'dpr']),
      at: gl.createBuffer(), push: gl.createBuffer(), seed: gl.createBuffer(),
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(10 / 255, 10 / 255, 11 / 255, 1);
  }

  function attribute(buffer, location, width, stride = 0, offset = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, width, gl.FLOAT, false, stride, offset);
  }

  // a and b are placed stops (see place), t how far the dots are from a to b.
  function draw(a, b, t, scroll) {
    if (!gl) return drawFlat(a, scroll);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const g = programs.grid, d = programs.dots, main = t < .5 ? a : b;
    gl.useProgram(g.p);
    attribute(programs.at, g.at, 2);
    gl.uniform2f(g.size, W, H);
    gl.uniform2f(g.scroll, 0, -(scroll % GRID));
    gl.uniform2f(g.mouse, mx, my);
    gl.uniform4f(g.hole, ...main.hole);
    gl.uniform1f(g.heat, glow);
    gl.uniform1f(g.dpr, dpr);
    gl.uniform1f(g.clear, main.stop.clear ? clamp(Math.abs(t - .5) * 4 - 1, 0, 1) : 0);
    gl.drawArrays(gl.POINTS, 0, gridCount);

    if (a.fade * (1 - t) + b.fade * t < .004) return;
    gl.useProgram(d.p);
    const size = STRIDE * 4;
    attribute(a.shape.buffer, d.a, 4, size); attribute(a.shape.buffer, d.lookA, 2, size, 16);
    attribute(b.shape.buffer, d.b, 4, size); attribute(b.shape.buffer, d.lookB, 2, size, 16);
    attribute(programs.seed, d.seed, 1);
    attribute(programs.push, d.push, 4);
    if (moving) gl.bufferSubData(gl.ARRAY_BUFFER, 0, live);
    gl.uniform2f(d.size, W, H);
    gl.uniform3f(d.placeA, a.x, a.y, a.scale); gl.uniform3f(d.placeB, b.x, b.y, b.scale);
    gl.uniform4f(d.turnA, ...a.turn); gl.uniform4f(d.turnB, ...b.turn);
    gl.uniform2f(d.fade, a.fade, b.fade);
    gl.uniform1f(d.t, t);
    gl.uniform1f(d.dpr, dpr);
    gl.drawArrays(gl.POINTS, 0, n);
    // Both programs share attribute slots, so leave none switched on.
    for (const name of ['a', 'b', 'lookA', 'lookB', 'seed', 'push']) gl.disableVertexAttribArray(d[name]);
  }

  // Without WebGL: the same shapes on a plain canvas, without the motion.
  function drawFlat(at, scroll) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0a0b'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(244,244,245,.13)';
    for (let y = GRID / 2 - (scroll % GRID); y < H; y += GRID) for (let x = GRID / 2; x < W; x += GRID) ctx.fillRect(x, y, 1.2, 1.2);
    if (at.y + at.scale < 0 || at.y - at.scale > H) return;
    const [sy, cy, sx, cx] = at.turn, dots = at.shape.dots;
    for (let i = 0; i < n * STRIDE; i += STRIDE) {
      const alpha = dots[i + 4] * at.fade;
      if (!alpha) continue;
      const x = dots[i] * cy + dots[i + 2] * sy, depth = dots[i + 2] * cy - dots[i] * sy;
      const y = dots[i + 1] * cx - depth * sx, near = CAMERA / (CAMERA - dots[i + 1] * sx - depth * cx) * at.scale;
      ctx.fillStyle = dots[i + 5] ? `rgba(95,130,255,${alpha})` : `rgba(244,244,245,${alpha})`;
      ctx.beginPath(); ctx.arc(at.x + x * near, at.y - y * near, Math.max(dots[i + 3] * near, .4), 0, 7); ctx.fill();
    }
  }

  // --- set-up --------------------------------------------------------------
  const across = () => (W < WIDE ? 50 : 76);

  function store(name, dots) {
    const buffer = gl && (shapes[name]?.buffer ?? gl.createBuffer());
    shapes[name] = { dots, buffer };
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, dots, gl.STATIC_DRAW);
  }

  // Shapes are made the first time they're needed.
  function get(stop) {
    const name = stop.shape;
    if (!shapes[name]) {
      if (name === 'heat') store(name, heatShape(heat.days, n));
      else store(name, shape(name, n, W < WIDE ? .056 : .036));
    }
    return shapes[name];
  }

  function build() {
    const y = letterY(across());
    n = y.length;
    shapes = {};
    move = new Float32Array(n * 6);  // offset x, y, z and velocity x, y, z
    live = new Float32Array(n * 4);
    store('Y', pack(y, n));
    store('home', typed ? pack(wordPanel(typed, across(), n), n) : shapes.Y.dots);
    if (!isStill()) scatter();       // the springs assemble it
    upload();
  }

  function scatter() {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = .15 + Math.random() * .5;
      move[i * 6] = Math.cos(a) * r; move[i * 6 + 1] = Math.sin(a) * r; move[i * 6 + 2] = Math.random() * .8;
    }
    moving = true;
  }

  function upload() {
    if (!gl) return;
    const grid = [];
    for (let y = GRID / 2; y < H + GRID; y += GRID) for (let x = GRID / 2; x < W; x += GRID) grid.push(x, y);
    gridCount = grid.length / 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.at);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grid), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.seed);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: n }, (_, i) => (i * .618034) % 1), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, programs.push);
    gl.bufferData(gl.ARRAY_BUFFER, live, gl.DYNAMIC_DRAW);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
    if (w === W && h === H && ratio === dpr) return;
    const rebuild = !n || (W < WIDE) !== (w < WIDE);
    W = w; H = h; dpr = ratio;
    canvas.width = W * dpr; canvas.height = H * dpr;
    if (rebuild) build(); else upload();
    choose();
    wake(task);
  }

  // The stops that exist at this size, with their elements looked up once.
  function choose() {
    stops = (W < WIDE ? SMALL_STOPS : WIDE_STOPS)
      .filter((s) => s.shape !== 'heat' || (heat.days && gl && !isStill()))
      .map((s) => ({ ...s, el: find(s.slot), trigger: s.when && find(s.when), around: s.hole && find(s.hole) }))
      .filter((s) => s.el);
    eased = -1;   // the numbering may have changed, so start from where the page is
  }

  // --- where everything is ---------------------------------------------------
  // How far down the list of stops the page is: 2.4 is 40% of the way from the
  // third stop to the fourth.
  function progress(scroll) {
    const end = document.documentElement.scrollHeight - innerHeight;
    let before = 0;
    for (let i = 1; i < stops.length; i++) {
      const s = stops[i], top = s.trigger.getBoundingClientRect().top + scrollY;
      const to = Math.min(top - s.to * H, end - 4);
      const from = Math.max(before + 1, Math.min(top - s.from * H, to - 60));
      if (scroll < from) return i - 1;
      if (scroll < to) return i - 1 + (scroll - from) / (to - from);
      before = to;
    }
    return stops.length - 1;
  }

  function place(stop, now) {
    const box = stop.el.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    const scale = stop.flat ? box.width / 2 : Math.min(box.width, box.height) / 2;
    const [restX, restY] = stop.tilt ?? [0, 0], home = stop.shape === 'home';
    const still = isStill() || !gl;
    // Shapes turn a little towards the cursor and as they pass up the screen.
    const drift = still ? 0 : home ? Math.sin(now / 2600) * .05 : clamp((y - H / 2) / H, -1, 1) * .5;
    const ry = stop.flat ? 0 : restY + lookX * .5 + drift, rx = stop.flat ? 0 : restX + lookY * .42 + (home && !still ? Math.cos(now / 3100) * .04 : 0);
    const around = stop.around?.getBoundingClientRect();
    return {
      stop, shape: get(stop), x, y, scale,
      turn: [Math.sin(ry), Math.cos(ry), Math.sin(rx), Math.cos(rx)],
      fade: stop.shape === 'heat' ? 1 - heat.shown : 1,
      hole: around ? [around.left + around.width / 2, around.top + around.height / 2, around.width / 2, around.height / 2] : [x, y, scale, scale],
    };
  }

  // The point on the tilted shape that is under a point on the screen.
  function underPointer(at, sx, sy) {
    const x = (sx - at.x) / at.scale, y = -(sy - at.y) / at.scale;
    const [sa, ca, sb, cb] = at.turn;
    const nx = sa, ny = -ca * sb, nz = ca * cb;
    const t = nz * CAMERA / (nz * CAMERA - nx * x - ny * y);
    const qx = x * t, qy = y * t, qz = CAMERA * (1 - t);
    const vz = qz * cb - qy * sb;
    return [qx * ca - vz * sa, qy * cb + qz * sb];
  }

  // Springs. `at` is the shape to react with, or null while the dots are travelling.
  function simulate(dt, at, now) {
    const [px, py] = at && pointer.on ? underPointer(at, pointer.x, pointer.y) : [9, 9];
    const near = Math.max(Math.abs(px), Math.abs(py)) < 1.5, reach = .27;
    ripples = at ? ripples.filter((r) => now - r.born < 1700) : [];
    if (!moving && !near && !ripples.length) return false;
    const dots = at?.shape.dots;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const m = i * 6, l = i * 4;
      let fx = 0, fy = 0, fz = 0, shine = 0;
      if (dots) {
        const x = dots[i * STRIDE], y = dots[i * STRIDE + 1];
        const ax = x + move[m] - px, ay = y + move[m + 1] - py, q = ax * ax + ay * ay;
        if (q < reach * reach) {
          const len = Math.sqrt(q) || .001, f = (1 - len / reach) ** 2 * 17;
          fx = ax / len * f; fy = ay / len * f;
        }
        for (const r of ripples) {
          const rx = x - r.x, ry = y - r.y, len = Math.hypot(rx, ry) || .001, age = (now - r.born) / 1000;
          const wave = Math.exp(-(((len - age * 1.6) / .11) ** 2)) * Math.max(0, 1 - age / 1.7);
          fx += rx / len * wave * 7; fy += ry / len * wave * 7; fz += wave * 22; shine += wave;
        }
      }
      for (let k = 0; k < 3; k++) {
        const v = m + 3 + k;
        move[v] += ((k === 0 ? fx : k === 1 ? fy : fz) - move[m + k] * STIFF - move[v] * DAMP) * dt;
        move[m + k] += move[v] * dt;
        energy = Math.max(energy, Math.abs(move[v]), Math.abs(move[m + k]));
        live[l + k] = move[m + k];
      }
      live[l + 3] = shine * 1.6;
    }
    return energy > .002 || ripples.length > 0;
  }

  // The chart takes over once the dots have landed, and gives way when they leave.
  function handOver(dt, u) {
    const i = stops.findIndex((s) => s.shape === 'heat');
    const want = i < 0 || Math.abs(u - i) < .02 ? 1 : 0;
    const before = heat.shown;
    heat.shown += (want - heat.shown) * (1 - Math.exp(-dt * (want ? 6 : 16)));
    if (i < 0 || Math.abs(want - heat.shown) < .01) heat.shown = want;
    if (heat.shown !== before) heat.redraw();
    return heat.shown !== want;
  }

  function lightUp(stop) {
    const box = PROJECT[stop.shape] ? document.getElementById(PROJECT[stop.shape]) : null;
    if (box === lit) return;
    lit?.classList.remove('now'); box?.classList.add('now');
    lit = box;
  }

  function tick(dt, now) {
    if (heat.changed !== heatSeen) { heatSeen = heat.changed; delete shapes.heat; choose(); }
    const scroll = Math.max(scrollY, 0);
    if (isStill() || !gl) {
      glow = lookX = lookY = 0; heat.shown = 1;
      if (moving) { move.fill(0); live.fill(0); }
      const at = place(stops[Math.round(progress(scroll))], now);
      lightUp(at.stop);
      draw(at, at, 0, scroll);
      moving = false;
      return false;
    }
    // Follow the pointer softly. It fades in where it enters, without sliding.
    const follow = 1 - Math.exp(-dt * 11);
    if (glow < .02) { mx = pointer.x; my = pointer.y; }
    mx += (pointer.x - mx) * follow; my += (pointer.y - my) * follow;
    glow += ((pointer.on ? 1 : 0) - glow) * (1 - Math.exp(-dt * 6));

    const wanted = progress(scroll);
    if (eased < 0) eased = wanted;   // opened part-way down the page
    eased += (wanted - eased) * (1 - Math.exp(-dt * FOLLOW));
    if (Math.abs(wanted - eased) < .001) eased = wanted;
    const i = Math.min(Math.floor(eased), stops.length - 2), t = eased - i;

    const nearest = stops[Math.round(eased)].el.getBoundingClientRect();
    const wantX = pointer.on ? clamp((pointer.x - nearest.left - nearest.width / 2) / W, -.8, .8) : 0;
    const wantY = pointer.on ? clamp((pointer.y - nearest.top - nearest.height / 2) / H, -.8, .8) : 0;
    const turn = 1 - Math.exp(-dt * 4.5);
    lookX += (wantX - lookX) * turn; lookY += (wantY - lookY) * turn;

    lightUp(stops[Math.round(eased)]);
    const landing = handOver(dt, eased);
    const a = place(stops[i], now), b = place(stops[i + 1], now);
    const at = t < .02 ? a : t > .98 ? b : null;
    const sprung = simulate(dt, at && !at.stop.flat ? at : null, now);
    moving ||= sprung;
    draw(a, b, t, scroll);
    moving = sprung;

    const homeShown = i === 0 && a.y + a.scale > 0;
    return homeShown || sprung || landing || eased !== wanted
      || Math.abs(pointer.x - mx) + Math.abs(pointer.y - my) > .3 && glow > .01
      || Math.abs((pointer.on ? 1 : 0) - glow) > .01 || Math.abs(wantX - lookX) + Math.abs(wantY - lookY) > .001;
  }

  // --- a typed word in place of the Y ----------------------------------------
  function write() {
    const text = spell(input.value);
    hint.textContent = input.value.trim() && !text ? 'Try letters or numbers.' : '';
    if (text === typed) return;
    typed = text;
    const before = shapes.home.dots;
    store('home', typed ? pack(wordPanel(typed, across(), n), n) : shapes.Y.dots);
    const after = shapes.home.dots;
    if (!isStill() && gl) {
      // Start each dot where it was; the springs carry it to its new place.
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) move[i * 6 + k] += before[i * STRIDE + k] - after[i * STRIDE + k];
      moving = true;
    }
    wake(task);
  }
  input.addEventListener('input', write);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; write(); } });

  start();
  const task = addTask(tick);
  resize();
  if (input.value) write();          // the browser may restore it on reload
  if (gl) document.documentElement.classList.add('flow');
  heat.wake = () => wake(task);
  const sizes = new ResizeObserver(() => { resize(); wake(task); });
  sizes.observe(canvas); sizes.observe(find('main'));
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { choose(); wake(task); });
  addEventListener('scroll', () => wake(task), { passive: true });
  addEventListener('click', (e) => {
    if (isStill() || !gl || e.target.closest('a, button, input, label')) return;
    if (Math.abs(eased - Math.round(eased)) > .02) return;
    const at = place(stops[Math.round(eased)], performance.now());
    if (at.stop.flat) return;
    const [x, y] = underPointer(at, e.clientX, e.clientY);
    if (Math.max(Math.abs(x), Math.abs(y)) > 1.05) return;
    ripples = [...ripples.slice(-2), { x, y, born: performance.now() }];
    wake(task);
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); task.visible = false; });
  canvas.addEventListener('webglcontextrestored', () => { start(); build(); task.visible = true; wake(task); });
}
