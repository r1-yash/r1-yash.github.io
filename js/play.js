// The maze on the page: drawing, the idle agent and the race.
import { glyph } from './font.js';
import { addTask, isStill, wake } from './loop.js';
import { Agent, raceMaze } from './maze.js';

// Seconds per step. The level sets the agent's speed in a race; on Normal it moves
// at exactly the player's speed, so only the route decides who wins.
const PLAYER_STEP = .085;
const LEVELS = { easy: .11, normal: PLAYER_STEP, hard: .072 };
const IDLE_STEP = .045;     // faster when nobody is playing
const COUNTDOWN = 3;
const SHOW_RESULT = 20;     // seconds before the agent goes back to exploring
const GIVE_UP = 25;         // seconds a beaten player has to finish and get a time

const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};
const BLUE = '#5f82ff', RED = '#ff5c5c', DIM_RED = '#7a3538', WHITE = '#f4f4f5'; // player, agent, agent's dead ends, goal
const seconds = (t) => `${t.toFixed(2)} s`;

export function play() {
  const byId = (id) => document.getElementById(id);
  const game = byId('game'), canvas = byId('maze'), button = byId('race');
  const label = byId('game-state'), timer = byId('game-time'), help = byId('game-help'), result = byId('game-result'), mind = byId('mind'), levels = byId('levels');
  const ctx = canvas.getContext('2d');

  let cols = 0, rows = 0, cell = 10, dpr = 1, width = 0;
  let maze, agent, goal, player = null;
  let dots = null;           // size of each wall dot, easing towards the current maze
  let agentFrom = 0, agentTime = 0, rest = 0, pulse = 0;
  let mode = 'idle';         // idle, countdown, race, chase (agent won, player still going), over
  let clock = 0, agentFinish = 0;
  let raceStep = LEVELS.normal;
  let held = [];             // directions held, newest first
  let notes = [];            // scores still showing on the maze
  let said = 9;              // seconds since the line under the maze last changed

  // --- set-up --------------------------------------------------------------
  function fresh() {
    const next = raceMaze(cols, rows);
    ({ maze, goal } = next);
    dots ??= new Float32Array(maze.walls.length);
    agent = new Agent(maze, next.start, goal);
    agentFrom = agent.cell; agentTime = 0; rest = 0; notes = []; said = 9;
    if (isStill()) settle();
    return next.start;
  }
  // With reduced motion the idle agent doesn't walk; its finished route is shown.
  function settle() { while (!agent.done) agent.step(); agentFrom = agent.cell; }

  function resize() {
    if (canvas.clientWidth === width || !canvas.clientWidth) return;
    width = canvas.clientWidth;
    dpr = Math.min(devicePixelRatio, 2);
    const [c, r] = width > 560 ? [35, 21] : [21, 25];
    if (c !== cols) {
      cols = c; rows = r; dots = null;
      if (mode !== 'idle') end();
      fresh();
    }
    cell = width / (cols + 1);
    const height = cell * (rows + 1);
    canvas.style.height = `${height}px`;
    canvas.width = width * dpr; canvas.height = height * dpr;
    wake(task);
  }

  // --- race ----------------------------------------------------------------
  function race() {
    const start = fresh();
    raceStep = LEVELS[levels.querySelector(':checked').value];
    levels.disabled = true;          // no changing speed half-way
    if (isStill()) { agent = new Agent(maze, start, goal); agentFrom = start; }
    player = { cell: start, from: start, time: 1, finish: 0, trail: [] };
    mode = 'countdown'; clock = -COUNTDOWN; agentFinish = 0; held = [];
    game.classList.add('racing');
    button.textContent = 'Stop race';
    label.textContent = 'Get ready';
    help.textContent = matchMedia('(pointer: coarse)').matches
      ? 'Drag on the maze to move. Lift to stop.' : 'Arrow keys or WASD to move. Esc to stop.';
    result.textContent = 'Race starting in 3 seconds.';
    canvas.scrollIntoView({ block: 'nearest', behavior: isStill() ? 'auto' : 'smooth' });
    wake(task);
  }

  // Back to the agent on its own.
  function end() {
    mode = 'idle'; player = null; held = [];
    levels.disabled = false;
    game.classList.remove('racing');
    button.textContent = 'Race the agent';
    label.textContent = 'Agent exploring';
    timer.textContent = ''; result.textContent = '';
    help.textContent = 'Tap the maze to move the goal.';
    if (isStill()) settle();
    wake(task);
  }

  function finish() {
    const won = player.finish && player.finish <= agentFinish;
    const you = player.finish ? seconds(player.finish) : 'not finished';
    mode = 'over'; held = []; rest = 0;
    levels.disabled = false;
    game.classList.remove('racing');
    label.textContent = won ? 'You win' : 'Agent wins';
    timer.textContent = '';
    help.textContent = `You: ${you}. Agent: ${seconds(agentFinish)}.`;
    result.textContent = `${label.textContent}. ${help.textContent}`;
    button.textContent = 'Rematch';
  }

  function playerWins() {
    player.finish = clock;
    // Work out when the agent would have arrived, so both times can be shown.
    let steps = 0;
    while (!agent.done) { agent.step(); steps++; }
    agentFinish = clock + (steps ? raceStep * steps - agentTime : 0);
    agentFrom = agent.cell;
    finish();
  }

  // --- movement ------------------------------------------------------------
  const offset = { up: () => -cols, down: () => cols, left: () => -1, right: () => 1 };

  // The step just finished joins the trail, unless it's already part of it.
  function rememberStep() {
    const { from, cell: to, trail: steps } = player;
    if (from !== to && !steps.some(([a, b]) => (a === from && b === to) || (a === to && b === from))) steps.push([from, to]);
  }

  function movePlayer(dt) {
    player.time += dt / PLAYER_STEP;
    if (player.time < 1) return;
    // The newest direction wins if it's open. Otherwise carry on with an older
    // one, so a turn can be pressed just before the corner.
    const dir = held.find((d) => !maze.walls[player.cell + offset[d]()]);
    if (!dir) { rememberStep(); player.from = player.cell; player.time = 1; return; }
    rememberStep();
    player.from = player.cell;
    player.cell += offset[dir]();
    player.time = Math.min(player.time - 1, .9);
  }

  function moveAgent(dt, pace) {
    agentTime += dt;
    while (agentTime >= pace && !agent.done) {
      agentTime -= pace;
      agentFrom = agent.cell;
      const before = agent.thought;
      agent.step();
      if (agent.thought !== before) think(agent.thought);
    }
  }

  // Show the scores the agent really used, for a moment. In a race the maze stays
  // clear and only the line in words shows them. That line changes less often, so
  // there is time to read it.
  const way = (from, to) => ({ [-cols]: 'up', [cols]: 'down', [-1]: 'left', 1: 'right' })[to - from];
  function think({ at, options, scores, next }) {
    if (mode === 'idle') options.forEach((c, i) => notes.push({ cell: c, text: Math.round(scores[i]), chosen: c === next, age: 0 }));
    if (said < .7) return;
    said = 0;
    mind.textContent = `Lowest score wins: ${options.map((c, i) => `${way(at, c)} ${scores[i].toFixed(1)}`).join(', ')}. It went ${way(at, next)}.`;
  }

  function update(dt) {
    said += dt;
    for (const note of notes) note.age += dt;
    notes = notes.filter((note) => note.age < 1.6);
    if (mode === 'idle') {
      if (isStill()) return;
      if (!agent.done) { moveAgent(dt, IDLE_STEP); return; }
      agentFrom = agent.cell;
      rest += dt;
      if (rest > 1.6) fresh();
      return;
    }
    if (mode === 'over') { rest += dt; if (rest > SHOW_RESULT) end(); return; }
    clock += dt;
    if (mode === 'countdown') {
      if (clock < 0) return;
      mode = 'race'; label.textContent = 'Go';
      result.textContent = 'Go.';
    }
    if (mode === 'race') {
      moveAgent(dt, raceStep);
      movePlayer(dt);
      if (player.cell === goal) { playerWins(); return; }
      if (agent.done) {
        agentFinish = clock; agentFrom = agent.cell; mode = 'chase';
        label.textContent = 'Agent wins';
        help.textContent = 'Keep going to set your own time.';
        result.textContent = 'The agent wins. Keep going to set your own time.';
        button.textContent = 'Rematch';
      }
    } else if (mode === 'chase') {
      movePlayer(dt);
      if (player.cell === goal) { player.finish = clock; finish(); return; }
      if (clock > agentFinish + GIVE_UP) { finish(); return; }
    }
    timer.textContent = seconds(clock);
  }

  // --- drawing -------------------------------------------------------------
  const X = (c) => (c % cols + 1) * cell, Y = (c) => (Math.floor(c / cols) + 1) * cell;
  function circle(x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  function between(from, to, t) {
    const k = isStill() ? 1 : Math.min(1, t);
    return [X(from) + (X(to) - X(from)) * k, Y(from) + (Y(to) - Y(from)) * k];
  }

  // Lines between cells, then one last piece up to where the marker is now.
  function trail(steps, colour, last) {
    ctx.strokeStyle = colour; ctx.lineWidth = cell * .2;
    ctx.beginPath();
    for (const [a, b] of steps) { ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); }
    if (last) { ctx.moveTo(X(last[0]), Y(last[0])); ctx.lineTo(...last[1]); }
    ctx.stroke();
  }
  function disc([x, y], colour) {
    ctx.fillStyle = colour;
    ctx.beginPath(); circle(x, y, cell * .38); ctx.fill();
  }

  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, canvas.height);
    const counting = mode === 'countdown';

    const ease = isStill() ? 1 : 1 - Math.exp(-dt * 9);
    ctx.fillStyle = counting ? '#323237' : '#4c4c53';
    ctx.beginPath();
    for (let c = 0; c < dots.length; c++) {
      dots[c] += (maze.walls[c] - dots[c]) * ease;
      if (dots[c] > .03) circle(X(c), Y(c), cell * .27 * dots[c]);
    }
    ctx.fill();

    // Trails are lines down the middle of the corridor, so they can't be mistaken
    // for walls. Where both have been, the line is striped in both colours.
    const pace = mode === 'idle' ? IDLE_STEP : raceStep;
    const agentAt = between(agentFrom, agent.cell, agentTime / pace);
    const playerAt = player && between(player.from, player.cell, player.time);
    const route = new Set(agent.path);
    const tried = [], current = [];
    for (const [to, from] of agent.cameFrom) {
      // The step being taken now is drawn separately, up to the marker.
      if (to === agent.cell && from === agentFrom) continue;
      (route.has(to) ? current : tried).push([from, to]);
    }
    ctx.lineCap = 'round';
    trail(tried, DIM_RED);
    trail(current, RED, [agentFrom, agentAt]);
    if (player) {
      trail(player.trail, BLUE, [player.from, playerAt]);
      const key = (a, b) => Math.min(a, b) * dots.length + Math.max(a, b);
      const walked = new Set(player.trail.map(([a, b]) => key(a, b)));
      ctx.lineCap = 'butt';
      ctx.setLineDash([cell / 2, cell / 2]);
      trail([...tried, ...current].filter(([a, b]) => walked.has(key(a, b))), RED);
      ctx.setLineDash([]);
    }

    const beat = isStill() ? 0 : Math.sin(pulse * 4) * .05;
    ctx.fillStyle = WHITE;
    ctx.beginPath(); circle(X(goal), Y(goal), cell * (.36 + beat)); ctx.fill();

    // Scores sit on the cells they belong to. Drawn over a dark disc to stay readable.
    if (notes.length) {
      ctx.font = `500 ${Math.max(10, cell * .52)}px "Geist Mono", monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const { cell: c, text, chosen, age } of notes) {
        ctx.globalAlpha = Math.min(1, (1.6 - age) * 2);
        ctx.fillStyle = '#0a0a0b';
        ctx.beginPath(); circle(X(c), Y(c), cell * .5); ctx.fill();
        ctx.fillStyle = chosen ? RED : '#a5a5ac';
        ctx.fillText(text, X(c), Y(c) + .5);
      }
      ctx.globalAlpha = 1;
    }

    // Both markers are the same size. When they meet, the disc is half and half,
    // so neither hides the other.
    disc(agentAt, RED);
    if (player) {
      disc(playerAt, BLUE);
      if (Math.hypot(agentAt[0] - playerAt[0], agentAt[1] - playerAt[1]) < cell * .4) {
        ctx.fillStyle = RED;
        ctx.beginPath(); ctx.arc(...playerAt, cell * .38, -Math.PI / 2, Math.PI / 2); ctx.fill();
      }
    }

    if (counting) {
      const n = String(Math.ceil(-clock) || 1), size = cell * 1.1;
      ctx.fillStyle = '#f4f4f5';
      ctx.beginPath();
      for (const [x, y] of glyph(n).cells) circle(width / 2 + (x - 2) * size, cell * (rows + 1) / 2 + (y - 3) * size, size * .4);
      ctx.fill();
    }
  }

  function tick(dt) {
    if (!width) return false;
    pulse += dt;
    update(dt);
    draw(dt);
    return !isStill() || mode !== 'idle';
  }

  // --- input ---------------------------------------------------------------
  const playing = () => mode === 'countdown' || mode === 'race' || mode === 'chase';

  button.addEventListener('click', () => (mode === 'countdown' || mode === 'race' ? end() : race()));

  addEventListener('keydown', (e) => {
    if (!playing() || e.target.closest?.('input[type=text]')) return;
    if (e.key === 'Escape') { end(); return; }
    const dir = KEYS[e.code];
    if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) held = [dir, ...held.filter((d) => d !== dir)];
  });
  addEventListener('keyup', (e) => { held = held.filter((d) => d !== KEYS[e.code]); });
  addEventListener('blur', () => { held = []; });

  // Leaving the maze ends the race, so the page gets its arrow keys back.
  let wasVisible = false;
  new IntersectionObserver(([e]) => {
    if (wasVisible && !e.isIntersecting && playing()) end();
    wasVisible = e.isIntersecting;
  }).observe(canvas);

  // Outside a race a tap moves the goal to the nearest open cell.
  canvas.addEventListener('click', (e) => {
    if (mode === 'over') end();
    if (mode !== 'idle') return;
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left) / cell - 1, y = (e.clientY - box.top) / cell - 1;
    let best = -1, near = Infinity;
    maze.walls.forEach((wall, c) => {
      const d = (c % cols - x) ** 2 + (Math.floor(c / cols) - y) ** 2;
      if (!wall && c !== agent.cell && d < near) { near = d; best = c; }
    });
    goal = best;
    agent = new Agent(maze, agent.cell, goal);
    agentFrom = agent.cell; agentTime = 0; rest = 0; notes = [];
    if (isStill()) settle();
    wake(task);
  });

  // In a race a drag steers. The anchor trails the finger, so changing direction
  // needs only a short move the other way.
  let anchor = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!playing()) return;
    anchor = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!anchor || e.pointerId !== anchor.id || !playing()) return;
    const dx = e.clientX - anchor.x, dy = e.clientY - anchor.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    if (held[0] !== dir) held = [dir, ...held.slice(0, 1)];
    anchor.x = e.clientX; anchor.y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, () => { if (anchor) { anchor = null; held = []; } });
  }

  const task = addTask(tick, canvas);
  new ResizeObserver(resize).observe(game);
  resize();
}
