# Think Why?

Map an argument. Lay out premises, objections and a conclusion, link them by dragging, then share the whole map as a link or save it as an image.

![The demo map: a customer journey from awareness to advice, with its stages coloured by phase, the channels that feed each stage and a competitor objecting to the promotion](docs/argument-map.png)

Built with [Svelte 5](https://svelte.dev) and [Vite](https://vite.dev) on an ES-module port of [Reasons.js](https://github.com/davekinkead/reasons) by Dave Kinkead. No runtime dependencies: one small script, one stylesheet, self-hosted fonts, and a canvas.

## Use it

| Do this                                                                | To                                                               |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Double-click empty space                                               | Add an idea                                                      |
| Double-click an idea or a link                                         | Edit it, colour it, make it a premise or an objection            |
| Drag an idea onto another                                              | Link them                                                        |
| Drag it back the other way                                             | Link both ways                                                   |
| Double-click a link                                                    | Name it, turn it around, or take one premise out of a joint link |
| Drag each premise onto the conclusion, then one premise onto the other | Make them argue together                                         |
| Drag the background                                                    | Pan                                                              |
| Scroll or pinch                                                        | Zoom                                                             |

| Keys                                                                       | Action                                                   |
| -------------------------------------------------------------------------- | -------------------------------------------------------- |
| <kbd>Tab</kbd> / <kbd>Shift</kbd> <kbd>Tab</kbd>                           | Move through the ideas                                   |
| <kbd>Enter</kbd>                                                           | Edit the selected idea                                   |
| <kbd>N</kbd>                                                               | Add an idea next to the selected one                     |
| <kbd>L</kbd>, then <kbd>Tab</kbd> and <kbd>Enter</kbd>                     | Link the selected idea to another                        |
| <kbd>Cmd</kbd> <kbd>A</kbd> / <kbd>Shift</kbd> click                       | Select everything, or add one idea to the selection      |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd>                                   | Delete what is selected                                  |
| <kbd>Cmd</kbd> <kbd>Z</kbd> / <kbd>Shift</kbd> <kbd>Cmd</kbd> <kbd>Z</kbd> | Undo / redo                                              |
| Arrow keys                                                                 | Nudge the selected idea, or pan when none is selected    |
| <kbd>+</kbd> <kbd>-</kbd> <kbd>0</kbd>                                     | Zoom in, out, fit                                        |
| <kbd>Esc</kbd>                                                             | Deselect, cancel a link, or leave the menu               |
| <kbd>F6</kbd>                                                              | Jump between the map and the menu; arrow keys move in it |
| <kbd>Shift</kbd> <kbd>Cmd</kbd> <kbd>L</kbd>                               | Copy link                                                |
| <kbd>Cmd</kbd> <kbd>S</kbd> / <kbd>Shift</kbd> <kbd>Cmd</kbd> <kbd>S</kbd> | Save as SVG / PNG                                        |
| <kbd>Cmd</kbd> <kbd>P</kbd>                                                | Save as PDF                                              |

Three-finger swipes undo and redo on touch screens. Panels slide and fade into place and the view glides when it moves on its own; with reduced motion turned on in the system, everything switches instantly.

A first visit opens on a demo map, a customer journey from awareness to advice with its stages coloured by phase (discover, consider, convert, advocate); clear it from the menu to start your own. The map is saved in the browser as you go. **Copy link** compresses the whole map into the address, so anyone with the link opens the same argument; a map they already had stays saved, and undo brings it back; links made with the previous version keep working. **Save as PNG**, **SVG** or **PDF** renders the map in the current theme; SVG and PDF stay sharp at any size, the SVG carries its own fonts so it looks the same on any computer, a map too big for a full-size PNG is saved smaller instead of failing, and PDF goes through the print dialog, where you pick Save as PDF. Everything else lives in the floating menu: undo and redo once there is something to undo or redo, the eraser to clear the map or reset it to the demo, share to copy a link or save the map as PNG, SVG or PDF, help, and the light/dark switch. On Windows and Linux, Ctrl stands in for Cmd. The theme follows the system until you flip it, as on [stevehoang.com](https://stevehoang.com).

## Develop

```bash
npm i             # once
npm run dev       # Vite dev server
npm run build     # production build into dist
npm run preview   # serve dist
npm run qc        # lint, svelte-check, unit tests, build, end-to-end tests
npm test          # unit tests (Vitest)
npm run test:e2e  # end-to-end tests (Playwright, needs `npx playwright install chromium`)
```

- `src/lib/reasons/` is the engine: the graph model, the geometry, the canvas view, the pointer and keyboard interaction, and the mapper that ties them together with undo and redo.
- `src/lib/` holds the app state, theme, storage, share links and icons; `src/components/` the Svelte UI; `src/app.css` the design tokens.
- `tests/unit/` covers the engine and the share and storage logic; `tests/e2e/` drives the built app on desktop and mobile viewports.

Commits follow [Conventional Commits](https://www.conventionalcommits.org): commitlint checks the message and husky runs lint, svelte-check and the unit tests before every commit. Code carries no comments; names and tests carry the intent.

## Deploy

Every push to `main` builds and deploys the `why` Cloudflare Worker through Workers Builds; `wrangler.jsonc` sets the `/mcp` route and attaches why.stevehoang.com. `.gitlab-ci.yml` still publishes `dist` to GitLab Pages from `main`; the GitHub Actions workflow runs the full QC on every push and pull request.

## Use with Claude (MCP)

`worker/` is a Cloudflare Worker that serves `dist` and a remote MCP server at `/mcp`, so Claude can lay out an argument and hand back a link that opens it here. Maps live in the browser, so the server never sees a saved map; it only makes and reads share links. The endpoint needs the Worker, which serves the app at why.stevehoang.com.

1. In claude.ai or the Claude apps, go to **Customize › Connectors › Add custom connector**.
2. URL: `https://why.stevehoang.com/mcp`. No authentication is needed.

| Tool                | What it does                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `make_argument_map` | Lays out claims and arrows, reasons above what they bear on, and returns a link to the map |
| `read_argument_map` | Reads a share link and returns its claims, arrows and a plain outline                      |

To make the endpoint private, set a token: `npx wrangler secret put MCP_TOKEN`, then add it in the connector as **Authorization: Bearer** `<MCP_TOKEN>`.

plan's MCP (plan.stevehoang.com/mcp) offers these tools too, so an AI connected to plan can make and read argument maps without its own why connection. plan reaches them through a service binding to the `PlanMcp` entrypoint in `worker/index.js`, which nothing outside the Cloudflare account can call, so it needs no key here.

## Credits

Reasons.js by Dave Kinkead, University of Queensland (MIT). Icons from [Font Awesome Free](https://fontawesome.com/license/free) (CC BY 4.0). Inter Display and Newsreader under the SIL Open Font License.
