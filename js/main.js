import { clock } from './clock.js';
import { copyButtons } from './copy.js';
import { dotText } from './dottext.js';
import { field } from './field.js';
import { activity } from './activity.js';
import { nav } from './nav.js';
import { play } from './play.js';
import { settle } from './settle.js';
import { stack } from './stack.js';

// On a very slow connection the page may already have fallen back to plain text.
document.documentElement.classList.add('js');

nav();
document.querySelectorAll('.dots').forEach(dotText);
clock(document.querySelector('.clock'));
field(document.getElementById('field'), document.getElementById('spell'), document.getElementById('spell-hint'));
stack(document.getElementById('stack'));
copyButtons();
activity();
play();
settle();

const arrivals = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); arrivals.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.arrive').forEach((el) => arrivals.observe(el));

window.siteReady = true;
