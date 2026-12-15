# Contributing to Mairu Agent Tools

Thanks for helping. Issues and pull requests are welcome.

## Layout

```text
.
├── src/                     the page, in parts joined by build.sh (in this order)
│   ├── p1-head.html         <head>: meta tags and all the CSS
│   ├── p2-body.html         the markup: header, tabs, board, dialogs
│   ├── p2b-sprite.html      the SVG icon sprite
│   ├── p3-core.js           strings (Thai and English), state, the store, toasts
│   ├── p4-tasks.js          task cards, columns, drag and drop, the card menu
│   ├── p5a-runs.js          agent runs: cleaning, run cards, stall flags
│   ├── p5c-iconnames.js     names of the sprite's marks
│   ├── p5d-icons.js         which mark a model or tool gets
│   ├── p5e-asks.js          Send to agent
│   ├── p5f-pics.js          pictures on tasks
│   ├── p5g-call.js          calls from agents
│   ├── p5b-views.js         agent views: Lanes, Tree, Graph, Trace, Queue, Ledger
│   └── p6-plan-boot.js      the Plan tab, settings and start-up
├── dev/                     the local test page
│   ├── stub.js              stands in for the Claude Artifacts runtime
│   ├── seed.json            sample data (written by make-seed.py)
│   ├── make-seed.py         writes seed.json
│   ├── phone.html           the board at 390 and 360 px
│   └── _blob/               sample pictures
├── dist/index.html          the built page (committed, so you can publish without building)
├── docs/                    README screenshots, the agent protocol, the badge
└── build.sh                 joins src/ into dist/index.html and dev/index.html
```

The script parts share one scope, so a part may use what an earlier part declares. Keep
the order in `build.sh`.

## Develop

```console
$ sh build.sh                          # join, check the script, refresh dev/index.html
$ python3 dev/make-seed.py             # after changing the sample data
$ cd dev && python3 -m http.server 8766
```

Before a pull request:

- Run `sh build.sh` with Node.js installed, so the syntax check runs, and commit the
  rebuilt `dist/index.html` with your change.
- Open `dev/index.html` and `dev/phone.html` and check the browser console has no errors.
- Add new strings in both languages in `src/p3-core.js`.
- Keep sample data made up: no real names, projects or pictures.
- Pages run in other people's browsers: treat every field read from the database as text,
  never as markup.

## Commit style

[Conventional Commits](https://www.conventionalcommits.org/) in English:
`feat: …`, `fix: …`, `docs: …`, `refactor: …`, `chore: …`. One change per commit, with
the subject in the imperative ("add", not "added").
