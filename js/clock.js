// The time in India, whatever timezone the visitor is in.
import { glyph } from './font.js';
import { addTask, isStill, wake } from './loop.js';

const MORPH = .5; // seconds
const format = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
// Left edge of each digit, in dots: HH MM SS
const LEFT = [0, 6, 14, 20, 28, 34];
const COLS = 39, ROWS = 11;

export function clock(root) {
  const canvas = root.querySelector('canvas');
  const time = root.querySelector('time');
  const pulse = root.querySelector('.live');
  const ctx = canvas.getContext('2d');
  const digits = LEFT.map(() => ({ value: '', dots: [], t: 1 }));
  let timer = 0, shown = '', minute = '', second = 0, cell = 1, dpr = 1;

  function read() {
    clearTimeout(timer);
    const text = format.format(new Date());
    if (text !== shown) {
      shown = text;
      second = Number(text.slice(6));
      const values = text.replaceAll(':', '');
      digits.forEach((d, i) => { if (d.value !== values[i]) change(d, values[i]); });
      // Screen readers get hours and minutes as plain text, never announced.
      if (text.slice(0, 5) !== minute) { minute = text.slice(0, 5); time.textContent = minute; }
      if (!isStill()) {
        pulse.animate([{ transform: 'scale(1.5)', opacity: 1 }, { transform: 'scale(1)', opacity: .45 }],
          { duration: 900, easing: 'ease-out', fill: 'forwards' });
      }
      wake(task);
    }
    if (!document.hidden) timer = setTimeout(read, 1005 - (Date.now() % 1000));
  }

  // x and y are set here as well as while drawing: off screen nothing is drawn, and
  // the next change still needs to know where each dot is.
  const moving = (f, t, extra = false) => ({ x: f[0], y: f[1], fx: f[0], fy: f[1], tx: t[0], ty: t[1], extra });

  // Every dot of the new digit starts from the nearest free dot of the old one.
  // Old dots left over slide into the closest place in the new shape.
  function change(digit, value) {
    const from = digit.dots.map((d) => [d.x, d.y]);
    const to = glyph(value).cells;
    digit.value = value;
    if (!from.length || isStill()) {
      digit.dots = to.map((t) => moving(t, t));
      digit.t = 1;
      return;
    }
    const nearest = (list, [x, y]) => list.reduce((best, p) =>
      ((p[0] - x) ** 2 + (p[1] - y) ** 2 < (best[0] - x) ** 2 + (best[1] - y) ** 2 ? p : best));
    const free = [...from];
    digit.dots = to.map((t) => {
      const f = nearest(free.length ? free : from, t);
      if (free.length) free.splice(free.indexOf(f), 1);
      return moving(f, t);
    });
    for (const f of free) digit.dots.push(moving(f, nearest(to, f), true));
    digit.t = 0;
  }

  function resize() {
    const width = canvas.clientWidth;
    dpr = Math.min(devicePixelRatio, 2);
    cell = width / COLS;
    canvas.width = width * dpr;
    canvas.height = Math.ceil(cell * ROWS * dpr);
    canvas.style.height = `${canvas.height / dpr}px`;
    wake(task);
  }

  function dot(x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }

  function tick(dt) {
    let busy = false;
    ctx.setTransform(dpr * cell, 0, 0, dpr * cell, 0, 0);
    ctx.clearRect(0, 0, COLS, ROWS);
    digits.forEach((digit, i) => {
      if (digit.t < 1) { digit.t = isStill() ? 1 : Math.min(1, digit.t + dt / MORPH); busy ||= digit.t < 1; }
      const e = 1 - (1 - digit.t) ** 3;
      ctx.fillStyle = i < 4 ? '#f4f4f5' : '#8e8e96';
      ctx.beginPath();
      for (const d of digit.dots) {
        d.x = d.fx + (d.tx - d.fx) * e;
        d.y = d.fy + (d.ty - d.fy) * e;
        dot(LEFT[i] + d.x + .5, d.y + .5, .41);
      }
      ctx.fill();
      if (digit.t === 1) digit.dots = digit.dots.filter((d) => !d.extra);
    });
    // Separators, then one small dot for each second of the minute.
    ctx.fillStyle = '#5b5b62';
    ctx.beginPath();
    for (const x of [12.5, 26.5]) { dot(x, 2.5, .41); dot(x, 4.5, .41); }
    ctx.fill();
    for (const lit of [false, true]) {
      ctx.fillStyle = lit ? '#c9c9ce' : '#2e2e33';
      ctx.beginPath();
      for (let s = 0; s < 60; s++) if ((s <= second) === lit) dot((s + .5) * COLS / 60, 9.7, .2);
      ctx.fill();
    }
    return busy;
  }

  const task = addTask(tick, canvas);
  new ResizeObserver(resize).observe(canvas.parentElement);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) read(); });
  resize();
  read();
}
