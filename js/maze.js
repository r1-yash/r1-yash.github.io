// Maze building and the search agent. Plain logic: no drawing, no page.
// A maze is a grid of cells, 1 for wall and 0 for open. A cell is one number:
// row * cols + column.

export function makeMaze(cols, rows, random = Math.random) {
  const walls = new Uint8Array(cols * rows).fill(1);
  const at = (x, y) => y * cols + x;
  const jumps = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  const inside = (x, y) => x > 0 && y > 0 && x < cols - 1 && y < rows - 1;

  // Carve corridors by walking at random and backing up when stuck.
  const stack = [[1, 1]];
  walls[at(1, 1)] = 0;
  while (stack.length) {
    const [x, y] = stack.at(-1);
    const next = jumps.filter(([dx, dy]) => inside(x + dx, y + dy) && walls[at(x + dx, y + dy)]);
    if (!next.length) { stack.pop(); continue; }
    const [dx, dy] = next[Math.floor(random() * next.length)];
    walls[at(x + dx / 2, y + dy / 2)] = 0;
    walls[at(x + dx, y + dy)] = 0;
    stack.push([x + dx, y + dy]);
  }

  // Open some dead ends, so there is more than one way round.
  for (let y = 1; y < rows; y += 2) {
    for (let x = 1; x < cols; x += 2) {
      const closed = jumps.filter(([dx, dy]) => inside(x + dx, y + dy) && walls[at(x + dx / 2, y + dy / 2)]);
      const exits = jumps.filter(([dx, dy]) => !walls[at(x + dx / 2, y + dy / 2)]).length;
      if (exits === 1 && closed.length && random() < .3) {
        const [dx, dy] = closed[Math.floor(random() * closed.length)];
        walls[at(x + dx / 2, y + dy / 2)] = 0;
      }
    }
  }
  return { cols, rows, walls };
}

export function openNeighbours({ cols, walls }, cell) {
  return [cell + 1, cell - 1, cell + cols, cell - cols].filter((c) => walls[c] === 0);
}

/** Steps from one cell to every other; -1 where there is no way through. */
export function distances(maze, from) {
  const steps = new Int16Array(maze.walls.length).fill(-1);
  const queue = [from];
  steps[from] = 0;
  for (const cell of queue) {
    for (const next of openNeighbours(maze, cell)) {
      if (steps[next] < 0) { steps[next] = steps[cell] + 1; queue.push(next); }
    }
  }
  return steps;
}

/**
 * Depth-first search, walked one step at a time. The agent knows which direction
 * the goal is in, but only learns about walls next to where it stands. When every
 * way on has been tried, it walks back along its own path.
 */
export class Agent {
  constructor(maze, start, goal, random = Math.random) {
    Object.assign(this, { maze, goal, random, cell: start, path: [start], seen: new Set([start]) });
    this.cameFrom = new Map(); // each cell reached, and the cell before it
    this.thought = null;       // the last junction: the ways on, their scores, and the choice
  }
  get done() { return this.cell === this.goal; }

  step() {
    if (this.done) return;
    const { cols } = this.maze;
    const guess = (c) => Math.abs(c % cols - this.goal % cols)
      + Math.abs(Math.floor(c / cols) - Math.floor(this.goal / cols)) + this.random() * 6;
    const options = openNeighbours(this.maze, this.cell).filter((c) => !this.seen.has(c));
    if (options.length) {
      const scores = options.map(guess);
      const next = options[scores.indexOf(Math.min(...scores))];
      if (options.length > 1) this.thought = { at: this.cell, options, scores, next };
      this.cameFrom.set(next, this.cell);
      this.cell = next;
      this.seen.add(this.cell);
      this.path.push(this.cell);
    } else {
      this.path.pop();
      this.cell = this.path.at(-1);
    }
  }
}

/** A maze with a start on the left and a goal a fair distance away. */
export function raceMaze(cols, rows, random = Math.random) {
  for (;;) {
    const maze = makeMaze(cols, rows, random);
    const start = cols * (rows - 2) + 1;
    const steps = distances(maze, start);
    const size = cols + rows;
    const goals = [];
    steps.forEach((d, c) => { if (d > size * .9 && d < size * 1.7 && c % cols > cols * .5 && c % 2 && Math.floor(c / cols) % 2) goals.push(c); });
    if (goals.length) return { maze, start, goal: goals[Math.floor(random() * goals.length)] };
  }
}
