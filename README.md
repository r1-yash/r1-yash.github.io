# r1-yash.github.io

My personal site, made of dots: https://r1-yash.github.io

Plain HTML, CSS and JavaScript modules. No framework, build step, trackers or keys.

## Run it

```sh
python3 -m http.server
```

Then open http://localhost:8000.

## How it works

| File | Job |
|---|---|
| `js/loop.js` | One animation loop for the page. It skips anything off screen and stops when nothing is moving |
| `js/field.js` | WebGL background and the large Y. Each dot of the Y is on a spring |
| `js/dottext.js`, `js/font.js` | A hand-drawn dot font, and headings that assemble from scattered dots |
| `js/settle.js` | Finishes a scroll that stops just short of a section, only in the direction of travel |
| `js/clock.js` | The time in India, wherever the visitor is |
| `js/data.js`, `js/activity.js`, `js/matrix.js` | Daily activity from [OneGrid](https://github.com/r1-yash/OneGrid) and recent commits from the GitHub API |
| `js/maze.js`, `js/play.js` | The maze, its search agent and the race |

- **The text is real HTML.** The canvases only draw over it, so the page works without JavaScript.
- **A failed request never shows as zero activity.** The page uses `data/snapshot.json` and says which date it is from.
- **The maze agent is a depth-first search.** It knows the direction of the goal but not the walls. No AI is involved.
- **Reduced motion** shows everything assembled and still.

Fonts are [Geist](https://github.com/vercel/geist-font) and [Doto](https://github.com/oliverlalan/Doto), under the SIL Open Font License. The licences are in `fonts/`.
