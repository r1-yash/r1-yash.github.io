// One animation loop for the whole page.
//
// A task's tick() returns true while it still has something to animate. When no
// visible task does, the loop stops completely until something wakes it. Tasks
// that are off screen are skipped, and nothing runs in a hidden tab.
const tasks = new Set();
const byElement = new Map();
let frame = 0;
let last = 0;

const query = matchMedia('(prefers-reduced-motion: reduce)');
export const isStill = () => query.matches;
query.addEventListener('change', wakeAll);

const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const task = byElement.get(e.target);
    task.visible = e.isIntersecting;
    if (task.visible) wake(task);
  }
}, { rootMargin: '80px' });

export function addTask(tick, element) {
  const task = { tick, visible: !element, awake: true };
  tasks.add(task);
  if (element) { byElement.set(element, task); watcher.observe(element); }
  wake(task);
  return task;
}

export function wake(task) {
  task.awake = true;
  if (!frame && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(run); }
}
export function wakeAll() { tasks.forEach(wake); }

function run(now) {
  // Cap the step so a slow frame can't make the springs jump.
  const dt = Math.min((now - last) / 1000, 0.04);
  last = now;
  frame = 0;
  let busy = false;
  for (const task of tasks) {
    if (!task.visible || !task.awake) continue;
    task.awake = task.tick(dt, now) === true;
    busy ||= task.awake;
  }
  if (busy && !frame && !document.hidden) frame = requestAnimationFrame(run);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else wakeAll();
});

// Pointer position shared by everything that reacts to it. The listeners are
// passive, so a finger can always scroll the page.
export const pointer = { x: -9999, y: -9999, on: false };
function move(x, y) { pointer.x = x; pointer.y = y; pointer.on = true; wakeAll(); }
function leave() { pointer.on = false; wakeAll(); }
const passive = { passive: true };
addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') move(e.clientX, e.clientY); }, passive);
document.documentElement.addEventListener('pointerleave', leave);
for (const type of ['touchstart', 'touchmove']) {
  addEventListener(type, (e) => move(e.touches[0].clientX, e.touches[0].clientY), passive);
}
for (const type of ['touchend', 'touchcancel']) addEventListener(type, leave, passive);
