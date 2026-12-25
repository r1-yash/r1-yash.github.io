// The year as dots. Each day is split down the middle: GitHub on the left in
// white, LeetCode on the right in blue. A day with only one is a whole dot.
import { heat } from './field.js';
import { addTask, isStill, wake } from './loop.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RADIUS = [.09, .2, .28, .35, .42];
const GLOW = [1, .55, .72, .87, 1];
const HEAD = 24;

export function matrix(root, output, days, describe) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let weeks = 53, first = 0, cell = 20, dpr = 1, width = 0, t = -1, chosen = days.length - 1;

  // A slider is the closest standard control: arrow keys step through the days
  // and screen readers hear the date and both counts.
  root.tabIndex = 0;
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-label', 'Activity by day');

  function choose(i) {
    chosen = Math.min(days.length - 1, Math.max(first, i));
    const text = describe(days[chosen]);
    output.textContent = text;
    root.setAttribute('aria-valuemin', first);
    root.setAttribute('aria-valuemax', days.length - 1);
    root.setAttribute('aria-valuenow', chosen);
    root.setAttribute('aria-valuetext', text);
    wake(task);
  }

  function resize() {
    width = canvas.clientWidth;
    if (!width) return;
    dpr = Math.min(devicePixelRatio, 2);
    // On small screens show fewer weeks instead of tiny dots.
    weeks = Math.min(53, Math.floor(width / 15));
    cell = width / weeks;
    first = (53 - weeks) * 7;
    const height = HEAD + cell * 7 + 4;
    canvas.style.height = `${height}px`;
    canvas.width = width * dpr; canvas.height = height * dpr;
    choose(chosen);
    share(height);
  }

  // Tell the travelling dots where each active day is, in a box from -1 to 1
  // across the canvas.
  function share(height) {
    const unit = 2 / width;
    heat.days = days.slice(first).flatMap((d, i) => {
      const g = d.g ?? 0, l = d.l ?? 0;
      if (!g && !l) return [];
      const both = g && l, x = (Math.floor(i / 7) + .5) * cell, y = HEAD + (i % 7 + .5) * cell;
      const parts = [
        g && { side: both ? -1 : 0, r: cell * RADIUS[g] * unit * (both ? .8 : 1), a: GLOW[g], c: 0 },
        l && { side: both ? 1 : 0, r: cell * RADIUS[l] * unit * (both ? .8 : 1), a: GLOW[l], c: 1 },
      ].filter(Boolean);
      return [{ x: x * unit - 1, y: (height / 2 - y) * unit, cell: cell * unit, parts }];
    });
    heat.changed++;
    heat.wake?.();
  }

  function half(x, y, r, side) {
    ctx.beginPath();
    if (side) ctx.arc(x + side * .7, y, r, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2);
    else ctx.arc(x, y, r, 0, 7);
    ctx.fill();
  }

  function tick(dt) {
    if (!width) return false;
    if (isStill() || document.documentElement.classList.contains('flow')) t = 9;
    else if (t < 0) {
      if (canvas.getBoundingClientRect().top > innerHeight * .8) { draw(); return true; }
      t = 0;
    } else t += dt;
    draw();
    return t < 2.4;
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '12px "Geist Mono", monospace';
    ctx.fillStyle = '#8e8e96';
    let lastMonth = -1, lastX = -99;
    for (let i = first; i < days.length; i++) {
      const col = Math.floor((i - first) / 7), row = i % 7;
      const d = days[i], x = (col + .5) * cell, y = HEAD + (row + .5) * cell;
      if (row === 0) {
        const month = new Date(d.day * 86400000).getUTCMonth();
        if (month !== lastMonth && col <= weeks - 2) {
          if (x - lastX > 34) { ctx.globalAlpha = 1; ctx.fillStyle = '#8e8e96'; ctx.fillText(MONTHS[month], x - cell * .35, 12); lastX = x; }
          lastMonth = month;
        }
      }
      // The wave: each week lights a moment after the one before it.
      const p = Math.min(1, Math.max(0, (t - (col / weeks) * 1.5 - row * .03) / .45));
      const pop = p === 1 ? 1 : p + Math.sin(p * Math.PI) * .45;
      const g = d.g ?? 0, l = d.l ?? 0;
      if (!g && !l || p === 0) {
        ctx.globalAlpha = 1;
        if (d.g === null || d.l === null) {
          ctx.strokeStyle = '#6f6f77'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, y, cell * .16, 0, 7); ctx.stroke();
        } else { ctx.fillStyle = '#3a3a40'; half(x, y, cell * RADIUS[0], 0); }
      } else {
        const both = g && l;
        if (g) { ctx.fillStyle = '#f4f4f5'; ctx.globalAlpha = GLOW[g] * heat.shown; half(x, y, cell * RADIUS[g] * pop, both ? -1 : 0); }
        if (l) { ctx.fillStyle = '#5f82ff'; ctx.globalAlpha = GLOW[l] * heat.shown; half(x, y, cell * RADIUS[l] * pop, both ? 1 : 0); }
      }
      if (i === chosen && t >= 0) {
        ctx.globalAlpha = 1; ctx.strokeStyle = '#f4f4f5'; ctx.lineWidth = 1;
        ctx.strokeRect(x - cell / 2 + .5, y - cell / 2 + .5, cell - 1, cell - 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  function point(e) {
    const box = canvas.getBoundingClientRect();
    const col = Math.floor((e.clientX - box.left) / cell), row = Math.floor((e.clientY - box.top - HEAD) / cell);
    const i = first + col * 7 + row;
    if (row >= 0 && row < 7 && col >= 0 && i < days.length && i !== chosen) choose(i);
  }
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', point);
  root.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1, Home: -999, End: 999 }[e.key];
    if (!move || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    choose(chosen + move);
  });

  const task = addTask(tick, canvas);
  heat.redraw = () => wake(task);
  new ResizeObserver(resize).observe(root);
  resize();
  document.fonts.ready.then(() => wake(task));
}
