// The shapes the dots form. Plain geometry: no drawing, no page.
//
// Every shape is a list of dots { x, y, z, r, a, c } in a box from -1 to 1, with
// y up and z towards the viewer. r is the radius, a the brightness and c how blue
// it is (0 white, 1 accent). pack() turns a list into exactly n dots, so any
// shape can turn into any other.
import { hasGlyph, word } from './font.js';

export const STRIDE = 6;
const RISE = .11;            // how far letters float above their panel
const { PI, abs, ceil, cos, hypot, max, min, round, sin, sqrt } = Math;

// A repeatable random number per index, so a shape looks the same every time.
const noise = (i) => { const v = sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** Exactly n dots in one flat array. Spare dots wait, unlit, on top of real ones. */
export function pack(dots, n) {
  // Bright dots pair with bright dots, left with left, so a shape streams into
  // the next one instead of exploding.
  const order = (d, i) => (d.a > .5 ? 0 : 4) + d.x + noise(i) * .7;
  const sorted = dots.map((d, i) => [order(d, i), d]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const out = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const spare = i >= sorted.length;
    const d = sorted[spare ? Math.floor(noise(i) * sorted.length) : i];
    out.set([d.x, d.y, d.z ?? 0, spare ? min(d.r, .012) : d.r, spare ? 0 : d.a ?? 1, d.c ?? 0], i * STRIDE);
  }
  return out;
}

// --- building blocks: h is the gap between dots ------------------------------
function grid(h, test) {
  const out = [], half = Math.floor(1 / h);
  for (let j = half; j >= -half; j--) {
    for (let i = -half; i <= half; i++) {
      const d = test(i * h, j * h);
      if (d) out.push({ x: i * h, y: j * h, z: 0, r: h * .38, a: 1, ...d });
    }
  }
  return out;
}
function line(points, h, dot = {}) {
  const out = [];
  points.slice(1).forEach((b, k) => {
    const a = points[k], steps = max(1, round(hypot(...a.map((v, i) => b[i] - v)) / h));
    for (let s = k ? 1 : 0; s <= steps; s++) {
      const [x, y, z = 0] = a.map((v, i) => v + (b[i] - v) * s / steps);
      out.push({ x, y, z, r: h * .38, a: 1, ...dot });
    }
  });
  return out;
}
function disc(x, y, z, radius, h, dot = {}) {
  const out = [{ x, y, z, r: h * .38, a: 1, ...dot }];
  for (let r = h; r <= radius + 1e-6; r += h) out.push(...ring(x, y, z, r, h, dot));
  return out;
}
function ring(x, y, z, radius, h, dot = {}) {
  const count = max(6, round(2 * PI * radius / h));
  return Array.from({ length: count }, (_, i) => ({
    x: x + cos(i / count * 2 * PI) * radius, y: y + sin(i / count * 2 * PI) * radius, z, r: h * .38, a: 1, ...dot,
  }));
}
function triangle(a, b, c, h, dot) {
  const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  const size = (p, q) => hypot(...p.map((v, i) => q[i] - v));
  // Rows run from a to the opposite side, h apart.
  const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
  const area = hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  const rows = ceil(area / size(b, c) / h), out = [];
  for (let i = 0; i <= rows; i++) {
    const p = mix(a, b, i / rows), q = mix(a, c, i / rows), steps = max(1, round(size(p, q) / h));
    for (let j = 0; j <= steps; j++) { const [x, y, z] = mix(p, q, j / steps); out.push({ x, y, z, r: h * .38, a: 1, ...dot }); }
  }
  return out;
}
// Distance to a line from a to b, for thick strokes.
function toLine(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return hypot(x - ax - dx * t, y - ay - dy * t);
}
// Distance inside a rounded rectangle; negative means outside.
function inBox(x, y, w, h, r) {
  const qx = abs(x) - (w - r), qy = abs(y) - (h - r);
  return r - hypot(max(qx, 0), max(qy, 0)) - min(max(qx, qy), 0);
}
function turn(dots, yaw, pitch, roll) {
  return dots.map((d) => {
    let { x, y, z } = d;
    [x, z] = [x * cos(yaw) + z * sin(yaw), z * cos(yaw) - x * sin(yaw)];
    [y, z] = [y * cos(pitch) - z * sin(pitch), y * sin(pitch) + z * cos(pitch)];
    [x, y] = [x * cos(roll) - y * sin(roll), x * sin(roll) + y * cos(roll)];
    return { ...d, x, y, z };
  });
}

// --- the Y, and words typed in its place --------------------------------------
const LETTER = [[-.62, .62], [-.35, .62], [0, .12], [.35, .62], [.62, .62], [.125, -.08], [.125, -.64], [-.125, -.64], [-.125, -.08]];
function inLetter(x, y) {
  let inside = false;
  for (let i = 0, j = LETTER.length - 1; i < LETTER.length; j = i++) {
    const [ax, ay] = LETTER[i], [bx, by] = LETTER[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function panel(across, letter) {
  const pitch = 2 / across, dots = [];
  for (let row = 0; row < across; row++) {
    for (let col = 0; col < across; col++) {
      const x = -1 + (col + .5) * pitch, y = 1 - (row + .5) * pitch;
      const depth = inBox(x, y, .94, .94, .26);
      if (depth < 0) continue;
      if (letter(x, y)) dots.push({ x, y, z: RISE, r: pitch * .39, a: 1 });
      else dots.push({ x, y, z: 0, r: pitch * .2, a: .2 + .22 * max(0, 1 - depth / .09) });
    }
  }
  return dots;
}
export const letterY = (across) => panel(across, inLetter);

/** What the dot font can show of some typed text. */
export function spell(text) {
  const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // The font has every capital but not every small letter, so it's all or nothing.
  const cased = [...plain].every((c) => hasGlyph(c) || !hasGlyph(c.toUpperCase())) ? plain : plain.toUpperCase();
  return [...cased].filter(hasGlyph).join('').replace(/\s+/g, ' ').trim();
}

/** A word on the same panel as the Y, on two lines if there is a space. */
export function wordPanel(text, across, n) {
  const lines = text.split(' ').length > 1 ? [text.slice(0, text.indexOf(' ')), text.slice(text.indexOf(' ') + 1)] : [text];
  const words = lines.map(word), cell = min(.085, 1.66 / max(...words.map((w) => w.width)));
  const gap = cell * 9.5, lit = new Set(), dots = [], k = cell > .05 ? 3 : 2;
  words.forEach(({ cells, width }, line) => {
    const left = -width * cell / 2, top = 3.5 * cell + ((words.length - 1) / 2 - line) * gap;
    for (const [cx, cy] of cells) {
      for (let i = 0; i < k * k; i++) {
        dots.push({
          x: left + (cx + (i % k + .5) / k) * cell, y: top - (cy + (Math.floor(i / k) + .5) / k) * cell,
          z: RISE, r: cell / k * .41, a: 1,
        });
      }
      lit.add(`${line}:${cx}:${cy}`);
    }
  });
  const under = (x, y) => words.some(({ width }, line) => {
    const left = -width * cell / 2, top = 3.5 * cell + ((words.length - 1) / 2 - line) * gap;
    return lit.has(`${line}:${Math.floor((x - left) / cell)}:${Math.floor((top - y) / cell)}`);
  });
  for (let size = across; ; size -= 2) {
    const back = panel(size, () => false).filter((d) => !under(d.x, d.y));
    if (back.length + dots.length <= n || size < 12) return [...dots, ...back].slice(0, n);
  }
}

// --- one shape for each part of the page ---------------------------------------
const SHAPES = {
  // Identity: a fingerprint. Ridges loop over a core and run down the sides.
  fingerprint(h) {
    const out = [], gap = h * 2.3;
    for (let k = 0; k * gap < 1.05; k++) {
      const r = .05 + k * gap, points = [];
      const wobble = (t) => sin(t * 3 + k * .9) * .012 + sin(t * 7 + k * 2.1) * .006;
      for (let t = 0; t <= PI; t += h / r / 1.1) points.push([cos(t) * (r + wobble(t)) * .92, .08 + sin(t) * (r + wobble(t)) * 1.08]);
      const legs = [];
      for (let y = h; y < (k ? 1.1 : .3); y += h) {
        const bend = (1 - cos(min(1, y / .9) * PI)) * .05 * (k % 2 ? 1 : .7);
        legs.push([r * .92 + sin(y * 5 + k) * .012 - bend * r, .08 - y], [-r * .92 + sin(y * 5 + k) * .012 + bend * (1.4 - r), .08 - y]);
      }
      [...points, ...legs].forEach(([x, y], i) => {
        const oval = hypot(x / .72, y / .97);
        // Small breaks, as in a real print.
        const broken = noise(k * 31 + Math.floor((y + 2) / (h * 5)) * 7 + (x > 0 ? 3 : 0)) < .13;
        if (oval < 1 && !broken) out.push({ x, y, z: .22 * (1 - oval * oval), r: h * (.44 - .12 * oval), a: 1 - .5 * oval ** 4, c: k < 1 ? 1 : 0 });
      });
    }
    return out;
  },

  // Stack: three plates, one above the other.
  layers(h) {
    const plate = (y, bright) => grid(h * 1.05, (x, z) => {
      const depth = inBox(x, z, .66, .66, .14);
      if (depth < 0) return null;
      const edge = depth < h * .9;
      return { y, z, r: h * (edge ? .4 : .24), a: bright * (edge ? 1 : .6) };
    });
    const top = disc(0, 0, 0, .13, h * .9, { c: 1 }).map((d) => ({ ...d, y: .5, z: d.y, r: h * .4 }));
    return turn([...plate(.46, 1), ...plate(0, .8), ...plate(-.46, .6), ...top], PI / 4, .5, 0);
  },

  // job-pilot: a paper plane, folded from four flat faces.
  plane(h) {
    const nose = [0, 0, 1.15], left = [-.8, .16, -.75], right = [.8, .16, -.75];
    const inL = [-.12, .06, -.75], inR = [.12, .06, -.75], keel = [0, -.42, -.62];
    const dots = [
      ...triangle(nose, left, inL, h, { a: .95 }), ...triangle(nose, right, inR, h, { a: .75 }),
      ...triangle(nose, inL, keel, h, { a: .42 }), ...triangle(nose, inR, keel, h, { a: .3 }),
      ...line([nose, left], h * .8, { r: h * .46 }), ...line([nose, right], h * .8, { r: h * .46 }), ...line([nose, keel], h * .8, { r: h * .42 }),
    ];
    const placed = turn(dots, 1.0, .62, .5).map((d) => ({ ...d, x: d.x * .86 + .02, y: d.y * .86 + .1 }));
    // The trail it leaves.
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      placed.push({ x: -.4 - t * .5, y: -.62 - t * .3 + sin(t * 5) * .06, z: -.2, r: h * .36 * (1 - t * .5), a: .9 - t * .7, c: 1 });
    }
    return placed;
  },

  // Debuggernaut, first: a bug.
  bug(h) {
    const body = grid(h, (x, y) => {
      const wings = hypot(x / .4, (y + .16) / .56), head = hypot(x / .22, (y - .5) / .17);
      if (wings < 1) {
        if (abs(x) < h * .55 || abs(y - .24) < h * .55) return null;   // the fold between the wings
        const spot = [[.19, .02, .085], [.2, -.32, .1], [.11, -.58, .05]].some(([sx, sy, r]) => hypot(abs(x) - sx, y - sy) < r);
        return { z: .34 * sqrt(1 - wings * wings), a: spot ? .22 : 1, r: h * (spot ? .24 : .4) };
      }
      if (head < 1) return { z: .12 * sqrt(1 - head * head), a: 1, r: h * .4 };
      return null;
    });
    const legs = [-1, 1].flatMap((s) => [
      line([[s * .36, .1], [s * .62, .26], [s * .74, .5]], h, { a: .9 }),
      line([[s * .41, -.16], [s * .72, -.14], [s * .88, -.3]], h, { a: .9 }),
      line([[s * .34, -.44], [s * .6, -.6], [s * .68, -.86]], h, { a: .9 }),
      line([[s * .09, .65], [s * .2, .8], [s * .36, .88]], h, { a: .9 }),
    ].flat());
    const eyes = [-1, 1].flatMap((s) => disc(s * .11, .56, .16, h * .9, h * .8, { c: 1 }));
    return turn([...body, ...legs, ...eyes], 0, -.2, -.3);
  },

  // Debuggernaut, then: the tests pass.
  tick(h) {
    const mark = grid(h, (x, y) => {
      const d = min(toLine(x, y, [-.42, .0], [-.12, -.32]), toLine(x, y, [-.12, -.32], [.46, .34]));
      return d < .1 ? { z: .18, r: h * .43 } : null;
    });
    return [...mark, ...[.8, .8 + h, .8 + h * 2].flatMap((r, i) => ring(0, 0, 0, r, h, { a: .85 - i * .28, r: h * (.38 - i * .07) }))];
  },

  // TrajEval: a run with every step marked, one of them flagged.
  path(h) {
    const at = [[-.82, -.62, 0], [-.5, .12, .2], [-.12, -.3, .1], [.16, .4, .3], [.5, -.02, .1], [.8, .66, 0]];
    const out = line(at, h * .85, { a: .6, r: h * .28 }).filter((d) => at.every(([x, y]) => hypot(d.x - x, d.y - y) > .17));
    at.forEach(([x, y, z], i) => {
      const flagged = i === 2, last = i === at.length - 1;
      out.push(...ring(x, y, z, .14, h * .9, { c: flagged ? 1 : 0, r: h * .4 }));
      out.push(...disc(x, y, z, flagged || last ? .1 : .035, h * .85, { c: flagged ? 1 : 0 }));
      out.push(...line([[x, y - .19, z], [x, -.95, z - .2]], h * 1.5, { a: .22, r: h * .2 }));
    });
    return [...out, ...line([[-.95, -.95, -.1], [.95, -.95, -.1]], h, { a: .45, r: h * .26 })];
  },

  // Cartograph: a tree of topics, with the branch that holds the answer in blue.
  tree(h) {
    const out = [], root = [0, .82, 0];
    const link = (a, b, c) => {
      const points = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12, e = t * t * (3 - 2 * t);
        return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      });
      out.push(...line(points, h * .8, { c, a: c ? 1 : .5, r: h * (c ? .34 : .26) }).filter((d) => hypot(d.x - a[0], d.y - a[1]) > .1 && hypot(d.x - b[0], d.y - b[1]) > .08));
    };
    out.push(...disc(...root, .12, h * .85, { c: 0 }));
    [-.62, 0, .62].forEach((x, i) => {
      const topic = [x, .12, i === 1 ? .3 : 0], chosen = i === 2;
      link(root, topic, chosen ? 1 : 0);
      out.push(...disc(...topic, .095, h * .85, { c: chosen ? 1 : 0 }));
      [-.21, 0, .21].forEach((dx, j) => {
        const leaf = [x + dx, -.62 - (j % 2) * .16, topic[2] + (j - 1) * .15], found = chosen && j === 0;
        link(topic, leaf, found ? 1 : 0);
        out.push(...(found ? disc(...leaf, .085, h * .85, { c: 1 }) : ring(...leaf, .065, h * .8, { a: .9 })));
      });
    });
    return out;
  },

  // Logs: a terminal.
  terminal(h) {
    const out = grid(h, (x, y) => {
      const depth = inBox(x, y, .94, .7, .1);
      if (depth < 0) return null;
      if (depth < h * .95) return { a: .75, r: h * .34 };
      if (abs(y - .44) < h * .5) return { a: .4, r: h * .26 };
      const prompt = min(toLine(x, y, [-.66, .2], [-.36, -.06]), toLine(x, y, [-.36, -.06], [-.66, -.32]));
      if (prompt < .062) return { z: .16, r: h * .43 };
      if (abs(y + .3) < .055 && x > -.16 && x < .3) return { z: .16, r: h * .43, c: 1 };
      return { a: .14, r: h * .2 };
    });
    for (const x of [-.78, -.64, -.5]) out.push(...disc(x, .57, .05, h * .8, h * .75, { a: .9 }));
    return out;
  },

  // Play: a game controller.
  controller(h) {
    return grid(h, (x, y) => {
      const u = abs(x), body = max(inBox(x, y - .08, .66, .36, .3), .3 - hypot((u - .62) * .95, y + .02), .21 - hypot(u - .74, (y + .32) * .8));
      if (body < 0) return null;
      const px = abs(x + .46), py = abs(y - .1), pad = (px < .062 && py < .2) || (py < .062 && px < .2);
      if (pad) return { z: .16, r: h * .43 };
      const buttons = [[.46, .26, 0], [.46, -.06, 0], [.3, .1, 0], [.62, .1, 1]].find(([bx, by]) => hypot(x - bx, y - by) < .07);
      if (buttons) return { z: .16, r: h * .43, c: buttons[2] };
      if (body < h * .95) return { a: .95, r: h * .4 };
      return { a: .3, r: h * .24 };
    });
  },
};

/** A named shape as n dots, about `gap` apart, and further apart if n is small. */
export function shape(name, n, gap) {
  for (let h = gap; ; h *= 1.05) {
    const dots = SHAPES[name](h);
    if (dots.length <= n) return pack(dots, n);
  }
}

/** The heatmap: one lit dot per active day and source. The rest gather there unlit. */
export function heatShape(days, n) {
  const dots = [];
  for (const { x, y, parts, cell } of days) {
    for (const p of parts) dots.push({ x: x + p.side * cell * .12, y, z: 0, r: p.r, a: p.a, c: p.c });
  }
  return dots.length ? pack(dots, n) : null;
}
