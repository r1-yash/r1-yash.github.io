// Tools and projects light each other up. The links are in the HTML already;
// this only decides which ones show.
import { dotSvg } from './font.js';

export function stack(section) {
  for (const el of section.querySelectorAll('[data-dots]')) el.prepend(dotSvg(el.dataset.dots));
  const groups = section.querySelector('.groups');
  const tools = [...section.querySelectorAll('.tools li')];
  const picks = [...section.querySelectorAll('.picker button')];

  // One tool per panel is always lit, starting with the first that has a project.
  function light(item) {
    filter(null);
    for (const other of item.parentElement.children) other.classList.toggle('on', other === item);
  }
  function reset() {
    for (const list of section.querySelectorAll('.tools')) {
      const first = [...list.children].find((li) => li.dataset.in);
      for (const li of list.children) li.classList.toggle('on', li === first);
    }
  }
  function filter(project) {
    const was = groups.classList.contains('filtering');
    groups.classList.toggle('filtering', Boolean(project));
    for (const p of picks) p.setAttribute('aria-pressed', String(p.dataset.project === project));
    if (project) for (const li of tools) li.classList.toggle('on', li.dataset.in.split(' ').includes(project));
    else if (was) reset();
  }

  for (const item of tools) {
    const button = item.querySelector('button');
    // A short wait, so the mouse can cross other tools on its way to a link.
    let timer = 0;
    item.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !groups.classList.contains('filtering')) timer = setTimeout(light, 110, item);
    });
    item.addEventListener('pointerleave', () => clearTimeout(timer));
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) light(item); });
    button.addEventListener('click', () => light(item));
  }
  for (const pick of picks) {
    pick.addEventListener('click', () => filter(pick.getAttribute('aria-pressed') === 'true' ? null : pick.dataset.project));
  }
  reset();
}
