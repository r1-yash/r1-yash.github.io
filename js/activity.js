// Logs and Stats: both are drawn from the same data, fetched once.
import { load, summarise, toDate, toDay } from './data.js';
import { dotText } from './dottext.js';
import { matrix } from './matrix.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const byId = (id) => document.getElementById(id);

function shortDate(day) {
  const d = toDate(day);
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]}`;
}
const longDate = (day) => `${toDate(day).getUTCDate()} ${MONTHS[toDate(day).getUTCMonth()]} ${toDate(day).getUTCFullYear()}`;

// Five commits at most, and three from one repo, so a busy day can't fill the list.
function pickCommits(commits) {
  const used = {};
  return commits.filter((c) => (used[c.repo] = (used[c.repo] ?? 0) + 1) <= 3).slice(0, 5);
}

function rows(days, commits) {
  const totals = days.toReversed().flatMap((d) => [
    d.github && { day: d.day, source: 'GitHub', text: count(d.github, 'contribution') },
    d.leetcode && { day: d.day, source: 'LeetCode', text: count(d.leetcode, 'submission') },
  ]).filter(Boolean).slice(0, 6);
  const work = pickCommits(commits).map((c) => ({ day: toDay(c.date.slice(0, 10)), source: c.repo, text: c.message, url: c.url }));
  return [...totals, ...work].sort((a, b) => b.day - a.day);
}

// Fetched text only ever becomes text, never HTML.
function logLine(row) {
  const li = document.createElement('li');
  const time = document.createElement('time');
  time.dateTime = toDate(row.day).toISOString().slice(0, 10);
  time.textContent = shortDate(row.day);
  const source = document.createElement('span');
  source.className = 'source';
  source.textContent = row.source;
  const text = document.createElement(row.url ? 'a' : 'span');
  if (row.url) { text.href = row.url; text.title = row.text; } else text.className = 'total';
  text.textContent = row.text;
  li.append(time, source, text);
  return li;
}

function number(id, value) {
  const el = byId(id);
  const text = document.createElement('span');
  text.className = 'dots-text';
  text.textContent = value;
  el.classList.add('dots');
  el.dataset.lines = value;
  el.replaceChildren(text);
  dotText(el);
}

function reading(d) {
  const say = (n, lvl, word) => (lvl === null ? 'no data yet' : count(n, word));
  return `${DAYS[toDate(d.day).getUTCDay()]} ${longDate(d.day)}: `
    + `GitHub ${say(d.github, d.g, 'contribution')}, LeetCode ${say(d.leetcode, d.l, 'submission')}`;
}

async function show() {
  const { github, leetcode, commits, savedOn } = await load();
  const stats = summarise(github.value, leetcode.value);
  const updated = Math.min(toDay(github.value.fetched_on), toDay(leetcode.value.fetched_on));
  const gridLive = github.live && leetcode.live;
  const gridNote = `${gridLive ? 'OneGrid data updated' : "Couldn't reach OneGrid, so this is a saved copy from"} ${longDate(updated)}.`;

  byId('log').replaceChildren(...rows(stats.days, commits.value).map(logLine));
  byId('log-streak').textContent = `${stats.current} day streak`;
  byId('log-note').textContent = gridNote
    + (commits.live ? '' : ` Couldn't reach GitHub, so commits are from a copy saved ${longDate(toDay(savedOn))}.`);

  number('n-active', String(stats.active));
  number('n-current', String(stats.current));
  number('n-longest', String(stats.longest));
  byId('stats-note').textContent = gridNote;
  matrix(byId('matrix'), byId('reading'), stats.days, reading);
}

export function activity() {
  // Wait until the visitor is getting close, so a quick visit costs no requests.
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    near.disconnect();
    // If even the saved copy fails, the copy written in the HTML stays.
    show().catch((e) => console.warn('Activity unavailable:', e.message));
  }, { rootMargin: '900px' });
  near.observe(byId('logs'));
  near.observe(byId('stats'));
}
