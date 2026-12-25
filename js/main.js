import { clock } from './clock.js';
import { dotText } from './dottext.js';
import { field } from './field.js';
import { nav } from './nav.js';

// On a very slow connection the page may already have fallen back to plain text.
document.documentElement.classList.add('js');

nav();
document.querySelectorAll('.dots').forEach(dotText);
clock(document.querySelector('.clock'));
field(document.getElementById('field'), document.querySelector('.y-slot'),
  new URLSearchParams(location.search).get('panel') === 'round' ? 'round' : 'square');
window.siteReady = true;
