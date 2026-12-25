// Current section, progress dots and the small-screen menu.
export function nav() {
  const bar = document.querySelector('.bar');
  const menu = bar.querySelector('.menu');
  const now = bar.querySelector('.menu-now');
  const progress = document.querySelector('.progress');
  const sections = [...document.querySelectorAll('main > section')];
  const dots = sections.map(() => progress.appendChild(document.createElement('i')));

  function current(section) {
    const index = sections.indexOf(section);
    now.textContent = section.dataset.name;
    dots.forEach((d, i) => { d.className = i < index ? 'past' : i === index ? 'now' : ''; });
    for (const a of bar.querySelectorAll('li a')) {
      if (a.hash === `#${section.id}`) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
  }
  // A section is current while it crosses a thin band across mid-screen.
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) current(e.target);
  }, { rootMargin: '-45% 0px -54% 0px' });
  sections.forEach((s) => seen.observe(s));
  current(sections[0]);

  function open(yes) {
    bar.classList.toggle('open', yes);
    menu.setAttribute('aria-expanded', String(yes));
  }
  menu.addEventListener('click', () => open(!bar.classList.contains('open')));
  bar.querySelector('ul').addEventListener('click', (e) => { if (e.target.closest('a')) open(false); });
  bar.addEventListener('focusout', (e) => { if (e.relatedTarget && !bar.contains(e.relatedTarget)) open(false); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && bar.classList.contains('open')) { open(false); menu.focus(); }
  });
  document.addEventListener('click', (e) => { if (!bar.contains(e.target)) open(false); });
}
