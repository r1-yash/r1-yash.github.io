// Fetching, checking and calculating activity. Nothing here touches the page.
const ONEGRID = 'https://raw.githubusercontent.com/r1-yash/OneGrid/output/data/';
const COMMITS = 'https://api.github.com/search/commits?q=author:r1-yash&sort=author-date&order=desc&per_page=50';
const DAY = 86400000;
const WEEKS = 53;
const THRESHOLDS = [1, 2, 4, 7]; // the same as OneGrid's config.toml

// Dates are whole-day numbers in UTC, so no visitor's timezone can shift them.
export const toDay = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY;
export const toDate = (day) => new Date(day * DAY);
export const toIso = (day) => toDate(day).toISOString().slice(0, 10);

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

function checkDays(data) {
  const iso = /^\d{4}-\d\d-\d\d$/;
  const days = Object.entries(data.days);
  if (!iso.test(data.fetched_on) || !days.length) throw new Error('unexpected data');
  if (!days.every(([d, n]) => iso.test(d) && Number.isInteger(n) && n >= 0)) throw new Error('unexpected day');
  return { fetched_on: data.fetched_on, days: data.days };
}

// Commits I wrote by hand: no bots, no merges.
function checkCommits(data) {
  const commits = data.items
    .filter((c) => c.author?.type !== 'Bot' && !/\[bot\]/.test(c.commit.author.name) && c.parents.length < 2
      && !c.repository.private && !c.commit.message.startsWith('Merge ')
      && c.html_url.startsWith('https://github.com/'))
    .map((c) => ({
      date: c.commit.author.date, repo: c.repository.name,
      message: c.commit.message.split('\n')[0], url: c.html_url,
    }));
  if (data.incomplete_results || !commits.length) throw new Error('incomplete commits');
  return commits;
}

async function recentCommits() {
  const key = 'commits-v1';
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.length) return saved;
  } catch { /* storage can be blocked */ }
  const commits = checkCommits(await getJson(COMMITS));
  try { sessionStorage.setItem(key, JSON.stringify(commits)); } catch { /* same */ }
  return commits;
}

/** Everything the page shows. Each source falls back to the saved copy on its own. */
export async function load() {
  const [github, leetcode, commits, saved] = await Promise.allSettled([
    getJson(`${ONEGRID}github.json`).then(checkDays),
    getJson(`${ONEGRID}leetcode.json`).then(checkDays),
    recentCommits(),
    getJson(new URL('../data/snapshot.json', import.meta.url)),
  ]);
  const pick = (result, name) => {
    if (result.status === 'fulfilled') return { value: result.value, live: true };
    if (saved.status === 'fulfilled') return { value: saved.value[name], live: false };
    throw new Error('no data');
  };
  return {
    github: pick(github, 'github'), leetcode: pick(leetcode, 'leetcode'), commits: pick(commits, 'commits'),
    savedOn: saved.value?.saved_on,
  };
}

// --- the same rules as OneGrid's activity.py -------------------------------

const level = (count) => THRESHOLDS.filter((t) => count >= t).length;

// An empty day since an old fetch is unknown (null), not zero.
function sourceLevels(source, start, end) {
  const fetched = toDay(source.fetched_on);
  const levels = [];
  for (let d = start; d <= end; d++) {
    const count = source.days[toIso(d)] ?? 0;
    levels.push(count === 0 && fetched < end && d >= fetched ? null : level(count));
  }
  return levels;
}

/** One entry per day for the last 53 weeks, plus the three totals. */
export function summarise(github, leetcode) {
  // "Today" is the last day OneGrid ran, so the numbers match its own picture.
  const end = Math.max(toDay(github.fetched_on), toDay(leetcode.fetched_on));
  const start = end - toDate(end).getUTCDay() - 7 * (WEEKS - 1);
  const levels = [github, leetcode].map((s) => sourceLevels(s, start, end));
  const days = [];
  let run = 0, longest = 0, active = 0;
  for (let d = start; d <= end; d++) {
    const [g, l] = levels.map((list) => list[d - start]);
    const best = Math.max(g ?? 0, l ?? 0);
    const unknown = best === 0 && (g === null || l === null);
    if (best) { run++; active++; longest = Math.max(longest, run); }
    else if (!unknown && d !== end) run = 0; // today isn't over, so an empty today keeps the streak
    const iso = toIso(d);
    days.push({ day: d, github: github.days[iso] ?? 0, leetcode: leetcode.days[iso] ?? 0, g, l });
  }
  return { days, active, current: run, longest };
}
