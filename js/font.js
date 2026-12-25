// A 5x7 dot font, drawn by hand, with two extra rows for tails (g, j, y).
// Only the characters the site needs. "#" is a lit cell.
const GLYPHS = {
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  S: '.###.|#...#|#....|.###.|....#|#...#|.###.',
  I: '###|.#.|.#.|.#.|.#.|.#.|###',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  L: '#....|#....|#....|#....|#....|#....|#####',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.###.',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  a: '|.|.###.|....#|.####|#...#|.####',
  c: '|.|.###.|#...#|#....|#...#|.###.',
  d: '....#|....#|.####|#...#|#...#|#...#|.####',
  e: '|.|.###.|#...#|#####|#....|.###.',
  g: '|.|.####|#...#|#...#|#...#|.####|....#|.###.',
  h: '#....|#....|####.|#...#|#...#|#...#|#...#',
  i: '#|.|#|#|#|#|#',
  j: '..#|...|..#|..#|..#|..#|..#|#.#|.#.',
  k: '#...|#...|#..#|#.#.|##..|#.#.|#..#',
  l: '#|#|#|#|#|#|#',
  n: '|.|####.|#...#|#...#|#...#|#...#',
  o: '|.|.###.|#...#|#...#|#...#|.###.',
  r: '|.|#.##|##..|#...|#...|#...',
  s: '|.|.####|#....|.###.|....#|####.',
  t: '.#..|.#..|####|.#..|.#..|.#..|..##',
  y: '|.|#...#|#...#|#...#|#...#|.####|....#|.###.',
  0: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|..##.|.#...|#....|#####',
  3: '.###.|#...#|....#|..##.|....#|#...#|.###.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.',
  7: '#####|....#|...#.|..#..|..#..|..#..|..#..',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  9: '.###.|#...#|#...#|.####|....#|....#|.###.',
};

export const LINE = 9;

/** Lit cells of one character as [column, row], plus its width in columns. */
export function glyph(char) {
  const rows = GLYPHS[char].split('|');
  const cells = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') cells.push([x, y]); }));
  return { cells, width: Math.max(...rows.map((r) => r.length)) };
}

/** Lit cells of a word, with one empty column between letters. */
export function word(text) {
  const cells = [];
  let x = 0;
  for (const char of text) {
    const g = glyph(char);
    for (const [cx, cy] of g.cells) cells.push([x + cx, cy]);
    x += g.width + 1;
  }
  return { cells, width: x - 1 };
}

/** A short word as a small SVG: every dot of the grid, with the lit ones on top. */
export function dotSvg(text) {
  const { cells, width } = word(text);
  const dot = ([x, y]) => `M${x + .5} ${y + .5}h0`;
  const all = Array.from({ length: width * 7 }, (_, i) => [i % width, Math.floor(i / width)]);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} 7`);
  svg.setAttribute('aria-hidden', 'true');
  for (const [name, list] of [['unlit', all], ['lit', cells]]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', name);
    path.setAttribute('d', list.map(dot).join(''));
    path.setAttribute('stroke-width', '.78');
    path.setAttribute('stroke-linecap', 'round');
    svg.append(path);
  }
  return svg;
}
