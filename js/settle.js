// Lets a section settle into place when scrolling stops just short of it.
//
// CSS scroll snapping also pulls backwards, which trapped slow scrolling at the
// end of tall sections. This only ever finishes a movement in the direction the
// visitor was already going, and any new scroll interrupts it.
const NEAR = .16;   // how close, as a share of the screen height
const PAUSE = 160;  // ms without scrolling that counts as stopped

export function settle() {
  const allowed = matchMedia('(min-width: 1000px) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const sections = [...document.querySelectorAll('main > section')];
  const bar = document.querySelector('.bar');
  let last = scrollY, down = true, timer = 0;

  function stopped() {
    if (!allowed.matches || document.querySelector('.racing')) return;
    for (const section of sections) {
      const gap = section.getBoundingClientRect().top - bar.offsetHeight;
      const ahead = down ? gap : -gap;
      if (ahead > 1 && ahead < innerHeight * NEAR) { scrollBy({ top: gap, behavior: 'smooth' }); return; }
    }
  }
  addEventListener('scroll', () => {
    if (scrollY !== last) down = scrollY > last;
    last = scrollY;
    clearTimeout(timer);
    timer = setTimeout(stopped, PAUSE);
  }, { passive: true });
}
