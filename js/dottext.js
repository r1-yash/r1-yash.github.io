// Turns a heading into dots. The real heading text stays in the page for screen
// readers and search engines; this draws over it on a canvas.
import { word, LINE } from './font.js';
import { addTask, isStill, pointer, wake } from './loop.js';

const PER_CELL = 2;     // each font cell is a 2x2 block of small dots
const STIFF = 130, DAMP = 17;

export function dotText(heading) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  heading.append(canvas);
  const ctx = canvas.getContext('2d');

  let cols = 0;
  const lineGap = parseFloat(getComputedStyle(heading).getPropertyValue('--lh')) || LINE;
  const dots = [];
  heading.dataset.lines.split('|').forEach((text, i) => {
    const { cells, width } = word(text);
    cols = Math.max(cols, width);
    for (const [cx, cy] of cells) {
      for (let k = 0; k < PER_CELL * PER_CELL; k++) {
        dots.push({
          x: cx + (k % PER_CELL + .5) / PER_CELL,
          y: cy + i * lineGap + (Math.floor(k / PER_CELL) + .5) / PER_CELL,
          dx: 0, dy: 0, vx: 0, vy: 0, wait: 0,
        });
      }
    }
  });
  const rows = Math.max(...dots.map((d) => d.y));

  // Start scattered. Everything is measured in cells, so it scales with the text.
  if (!isStill()) {
    for (const d of dots) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 7;
      d.dx = Math.cos(a) * r * 1.4;
      d.dy = Math.sin(a) * r * .8;
      d.wait = .15 + (d.x / cols) * .45 + Math.random() * .25;
    }
  }

  let cell = 0, pad = 0, dpr = 1, arrived = false;
  function resize() {
    const size = parseFloat(getComputedStyle(heading).fontSize);
    const ratio = Math.min(devicePixelRatio, 2);
    if (size === cell && ratio === dpr && pad) return;
    cell = size; dpr = ratio; pad = Math.ceil(cell * 6);
    const w = cols * cell + pad * 2, h = (rows + 1) * cell + pad * 2;
    canvas.width = w * dpr; canvas.height = h * dpr;
    Object.assign(canvas.style, { width: `${w}px`, height: `${h}px`, left: `${-pad}px`, top: `${-pad}px` });
    wake(task);
  }

  function tick(dt) {
    const still = isStill();
    const box = canvas.getBoundingClientRect();
    const px = (pointer.x - box.left - pad) / cell, py = (pointer.y - box.top - pad) / cell;
    const near = pointer.on && !still && px > -4 && py > -4 && px < cols + 4 && py < rows + 4;
    // Stay scattered until the heading itself is properly on screen.
    arrived ||= still || box.top + pad < innerHeight * .85;
    let busy = near || !arrived;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * cell, 0, 0, dpr * cell, dpr * pad, dpr * pad);
    ctx.fillStyle = '#f4f4f5';
    ctx.beginPath();
    for (const d of dots) {
      if (still) { d.dx = d.dy = d.vx = d.vy = d.wait = 0; }
      if (d.wait > 0) { if (arrived) d.wait -= dt; busy = true; }
      else {
        let fx = 0, fy = 0;
        if (near) {
          const ax = d.x + d.dx - px, ay = d.y + d.dy - py, l = Math.hypot(ax, ay) || 1;
          if (l < 3.2) { const f = (1 - l / 3.2) ** 2 * 190; fx = ax / l * f; fy = ay / l * f; }
        }
        d.vx += (fx - d.dx * STIFF - d.vx * DAMP) * dt;
        d.vy += (fy - d.dy * STIFF - d.vy * DAMP) * dt;
        d.dx += d.vx * dt; d.dy += d.vy * dt;
        if (Math.abs(d.dx) + Math.abs(d.dy) + Math.abs(d.vx) + Math.abs(d.vy) > .02) busy = true;
      }
      const x = d.x + d.dx, y = d.y + d.dy;
      ctx.moveTo(x + .2, y);
      ctx.arc(x, y, .2, 0, 7);
    }
    ctx.fill();
    return busy;
  }

  const task = addTask(tick, canvas);
  resize();
  new ResizeObserver(resize).observe(document.documentElement);
}
