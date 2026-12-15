<a id="top"></a>

# Mairu Agent Tools [![DEVORBIT](docs/badge.svg)](https://github.com/z0nicx-d9)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](#license)
[![Runs on Claude Artifacts](https://img.shields.io/badge/runs%20on-Claude%20Artifacts-d97757.svg)](#deploy-to-claude-artifacts)
[![JavaScript](https://img.shields.io/badge/JavaScript-no%20dependencies-f7df1e.svg)](src)
[![Python 3](https://img.shields.io/badge/Python-3%20(local%20server)-3776ab.svg)](dev)
[![Platforms](https://img.shields.io/badge/platform-desktop%20%7C%20phone%20browsers-lightgrey.svg)](#prerequisites)

> A to-do board that also follows your AI agents' work, step by step.

One HTML page with two jobs. It is your task board, and it is a live view of the
runs your Claude Code agents report to it: who is working on what, on which model,
and which run has gone quiet. It runs on Claude Artifacts, where its data syncs
across your devices, or as a plain page in any browser.

**Contents:**
[Prerequisites](#prerequisites) ·
[Features](#features) ·
[Feature tour](#feature-tour) ·
[Run locally](#run-locally) ·
[Deploy to Claude Artifacts](#deploy-to-claude-artifacts) ·
[Connect your agents](#connect-your-agents) ·
[Usage](#usage) ·
[Settings](#settings) ·
[How it works](#how-it-works) ·
[Built with](#built-with) ·
[FAQ](#faq)

<p align="center">
  <img src="docs/tasks.png" alt="The Tasks tab: six columns from Up next to Pending, task cards with tags, picture thumbnails and agent chips such as 'Waiting · Haiku' and 'Agent working 2/5', and agent steps shown as cards in the In progress column" width="760">
  <br><sub>The Tasks tab, with sample data from the local test page.</sub>
</p>

<a id="prerequisites"></a>

## Prerequisites

- **A current browser** on desktop or phone. The board is developed and tested in Chrome.
- **Python 3**, only to serve the local test page. Check with `python3 --version`. Any static file server works instead.
- **A POSIX shell** for `build.sh`: macOS and Linux have one; on Windows use Git Bash or WSL.
- **For Claude Artifacts:** a claude.ai account, and Claude Code signed in to it with the Artifacts tools, which let Claude publish pages and declare what they may use.
- **Optional:** Node.js, to syntax-check the joined script. `build.sh` skips the check when `node` is missing.

<a id="features"></a>

## Features

- **Task board.** Six columns (Up next, Todo, In progress, Test, Done, Pending) and three lanes (Today, This week, Later). Type `#tag` to tag a task; words like "tomorrow", "Friday" or "next month" pick the lane. Paste several lines to add several tasks.
- **Agent runs.** Every run an agent reports shows its steps, the agent and model behind each step, and its progress. Seven views: Runs, Lanes, Tree, Graph, Trace, Queue and Ledger, with a Replay bar to play back the last hours.
- **Stall and loop flags.** A run reads "quiet" after 10 minutes without a write or 1.5 times its step estimate, "may be stuck" after 30 minutes or 3 times, and "retrying" once a step has failed 3 times.
- **Steer from the board.** The Plan tab lets you send a note to a running agent (for its next step, or right now), ask it to check, skip a step or stop the run. The agent answers on the same card.
- **Send a task to an agent.** Pick the project folder, add instructions, and choose the model (Auto, Opus, Sonnet, Haiku or Fable) and effort (Quick to Max). The card then follows the run that takes it.
- **Calls from agents.** An agent can ring the board with a short message when it finishes, gets stuck or needs your yes. The board reads it aloud, or plays a clip the agent attached.
- **Pictures on tasks.** Attach screenshots or sketches to a card; they show as thumbnails.
- **Made for both screens.** Works on phones from 360 px wide, in Thai and English, with light, dark and automatic themes and a choice of two colour sets.
- **No build tools, no dependencies.** Plain HTML, CSS and JavaScript, joined into one file by a short shell script.

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="feature-tour"></a>

## Feature tour

Each clip is the local test page with its made-up sample data, recorded headless; the cursor is drawn in.

**Tasks.** Type a task with a `#tag` and a day, drag a card to another column, tick one done, switch to the list.

<p align="center">
  <img src="docs/tour-tasks.gif" alt="A task 'Write the v0.4 changelog #docs Friday' is typed and added to the Todo column as This week; the 'Clean up unused feature flags' card is dragged into In progress; 'Write the release notes' is ticked and struck through; the view switches to List and back to Board" width="760">
  <br><sub>Add, tag, move and finish tasks.</sub>
</p>

**Send to agent.** Pick the project, add instructions, choose the model and effort. The card waits for an agent, then follows its run.

<p align="center">
  <img src="docs/tour-send.gif" alt="The card menu opens on 'Clean up unused feature flags' and Send to agent is chosen; the form gets project shop-web, an instruction, model Opus (the hint line changes as the model changes) and effort Thorough; after Send the card reads 'Waiting · Opus', then 'Agent working' as an agent takes it and its steps appear in In progress" width="760">
  <br><sub>Hand a task to an agent on the model you choose.</sub>
</p>

**Agent runs.** Runs report live. A run that keeps failing raises a banner. Seven views show the same work: Runs, Lanes, Tree, Graph, Trace, Queue and Ledger.

<p align="center">
  <img src="docs/tour-agents.gif" alt="The Agents tab: a red banner says the Perf agent retried a step three times; a step finishes on a running run; then the Lanes, Tree, Graph, Trace, Queue and Ledger views appear one after another" width="760">
  <br><sub>Every run, live, in seven views.</sub>
</p>

**Steer a run.** Write a note to a running agent, or ask it to skip a step. The agent answers on the same card.

<p align="center">
  <img src="docs/tour-plan.gif" alt="The Plan tab: the note 'Use a scratch database, then compare row counts' is sent to the restore drill run and the agent's answer appears under it; then 'Skip this step' on the map loader run strikes through the retrying step and starts the next one" width="760">
  <br><sub>Notes and requests to a running agent, and its answers.</sub>
</p>

**Calls.** An agent rings when it needs you. Answer, type a reply, and it lands on the run as a note that the agent answers.

<p align="center">
  <img src="docs/tour-call.gif" alt="A call card slides in from the Lead agent about the nightly backup; it is answered, the question shows, the reply 'Scratch database, please' is typed and sent; the Plan tab then shows the reply as a note on the run with the agent's answer" width="760">
  <br><sub>An agent asks a question by call.</sub>
</p>

**Pictures.** Attach screenshots or sketches to a card, then open them full size and zoom.

<p align="center">
  <img src="docs/tour-pictures.gif" alt="A picture is added to the 'Clean up unused feature flags' card from its menu and shows as a thumbnail; a thumbnail on another card opens in the picture viewer, steps to the next picture, zooms in and closes" width="760">
  <br><sub>Pictures on tasks.</sub>
</p>

**Looks and phones.** Light or dark, Navy or Graphite, English or Thai. The same page works at 390 and 360 px wide.

<p align="center">
  <img src="docs/tour-looks.gif" alt="Settings open; the theme switches to Light, the colours to Graphite and the language to Thai, then back to English, Navy and Dark; then the board shows in two phone frames, 390 and 360 px wide, where the Agents and Plan tabs are tapped" width="760">
  <br><sub>Themes, colours, languages and phone widths.</sub>
</p>

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="run-locally"></a>

## Run locally

```console
$ git clone https://github.com/z0nicx-d9/MairuAgentTools.git
$ cd MairuAgentTools
$ sh build.sh
OK: dist/index.html, dev/index.html
$ cd dev
$ python3 -m http.server 8766
```

Open <http://localhost:8766/index.html>. For phone widths, open <http://localhost:8766/phone.html>, which shows the board at 390 and 360 px side by side.

> [!NOTE]
> The local test page uses `dev/stub.js` in place of the Claude Artifacts runtime. It keeps a database in memory, seeded from `dev/seed.json` (made-up sample data), so a reload starts over. The demo buttons at the bottom left act like agents: they add a run, advance a step, answer a note and more. Click the panel's title to hide them.

| File | What it is |
| --- | --- |
| `dist/index.html` | The page itself, built from `src/`. This is what you publish. |
| `dev/index.html` | The same page with `dev/stub.js` loaded first. Built by `build.sh`, not committed. |
| `dev/seed.json` | The sample tasks, runs and requests. `python3 dev/make-seed.py` writes it. |
| `dev/_blob/` | Sample pictures for the fake picture store. |

<details>
<summary>Run it as a plain page, without Claude</summary>

Serve `dist/` instead of `dev/`:

```console
$ cd dist
$ python3 -m http.server 8767
```

With no Claude runtime the board keeps your tasks in this browser only (it says so in Settings), and the agent tabs stay hidden, because agents report through the Artifacts database.
</details>

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="deploy-to-claude-artifacts"></a>

## Deploy to Claude Artifacts

On Claude Artifacts the board gets a database, so tasks sync across your devices and agents can report to it.

1. **Build the page** with `sh build.sh`, or use `dist/index.html` as committed.
2. **Publish it.** In Claude Code, in this folder, ask:

   ```
   Publish dist/index.html as a new artifact titled "To-Do List".
   Then declare its capabilities: assets, db, downloads, sample and user.
   ```

   Claude publishes the page, declares `{"assets": {}, "db": {}, "downloads": {}, "sample": {}, "user": {}}` and gives you its link, `https://claude.ai/artifact/<id>`.
3. **Open the link** on any device signed in to your account. Add a task: it is saved in the artifact's database.
4. **Update it later** by rebuilding and asking Claude to *"republish dist/index.html to `<your artifact link>`"*. The link and the data stay.

| Capability | What the board uses it for |
| --- | --- |
| `db` | Tasks, agent runs, requests to agents, calls and call settings |
| `assets` | Pictures on tasks, and voice clips agents attach to calls |
| `downloads` | Export to JSON or CSV in Settings |
| `sample` | Asking Claude about your runs from the call panel |
| `user` | Read-only mode for people who can open the board but not edit it |

> [!IMPORTANT]
> Declare the capabilities after the first publish. Without `db` the page falls back to browser-only storage and the agent tabs stay hidden.

> [!CAUTION]
> Everyone who can open the artifact can read its database: your tasks, your agents' runs and the notes you send them. A new artifact is private to you. Keep it that way unless you mean to share all of it.

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="connect-your-agents"></a>

## Connect your agents

Agents report by writing documents to the artifact's database. Claude Code does this with the same Artifacts tools that publish the page. Copy the rules in [docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md) into your `CLAUDE.md`, put your artifact's link in them, and Claude Code agents will:

- create a run when work starts, with its steps, agent, model and effort;
- update a step when it starts or ends, and write a heartbeat during long steps;
- read your notes and Skip, Stop or Check requests from the board, and answer them;
- pick up the tasks you sent with **Send to agent** when you type "pick up the board";
- end the run as `done`, `failed` or `stopped` with a one-line summary.

A run, at its smallest:

```json
{
  "title": "Settings page: build from the sketch",
  "project": "shop-web",
  "agent": "Lead agent",
  "model": "opus",
  "effort": "high",
  "status": "running",
  "startedAt": 1800000000000,
  "updatedAt": 1800000000000,
  "steps": [
    { "label": "Plan the components", "status": "done", "agent": "Lead agent" },
    { "label": "Build the form", "status": "running", "agent": "UI agent", "model": "sonnet" }
  ]
}
```

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="usage"></a>

## Usage

| You do | The board shows |
| --- | --- |
| Type a task and press Enter | A new card; `#tag` tags it, "tomorrow" or "next month" picks its lane |
| Open a card's menu and choose **Send to agent** | A form for project, instructions, model and effort; then a chip such as "Waiting · Opus" on the card |
| An agent starts a run | The run on the Agents tab, its steps as cards on the Tasks tab, and the chip "Agent working 2/5" |
| A run goes quiet or a step keeps failing | A red banner and "may be stuck" or "Retrying ×3" on the run |
| Write a note under a run on the Plan tab | The note on the run; the agent's reply when it reads it |

Keyboard shortcuts:

| Key | What it does |
| --- | --- |
| `N` or `/` | New task, from any tab |
| `V` | Switch board and list |
| `Z` | Undo the last delete |

On a selected card:

| Key | What it does |
| --- | --- |
| `1` to `6` | Move it to a column |
| `X` | Mark done, or undo |
| `E` | Edit |
| `I` | Attach pictures |
| `A` | Send to agent, or open its run |
| `Del` or `Backspace` | Delete |
| `Enter` | Open its menu |
| `Up` / `Down` | Select the card above or below |

<p align="center">
  <img src="docs/agents.png" alt="The Agents tab, Runs view: a banner says one run needs attention because the Perf agent retried a step three times; below it run cards for a backup restore drill and a settings form, each with its agent, model, effort, progress bar and steps" width="760">
  <br><sub>The Agents tab: every run with its agent, model and steps.</sub>
</p>

<p align="center">
  <img src="docs/plan.png" alt="The Plan tab: running runs with their steps and times, a 'Steer the agent' field under each, and buttons Ask to check, Skip this step, Stop run and Copy message for Claude" width="760">
  <br><sub>The Plan tab: steer a run while it works.</sub>
</p>

<p align="center">
  <img src="docs/send-to-agent.png" alt="The Send to agent form over the board: the task, project chips, an instructions field, model chips Auto, Opus, Sonnet, Haiku and Fable with Haiku picked and a hint line under them, and effort chips from Quick to Max" width="760">
  <br><sub>Send to agent: pick the model and effort for the run.</sub>
</p>

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="settings"></a>

## Settings

Open them with the gear at the top right. Each device keeps its own.

| Setting | Default | What it does |
| --- | --- | --- |
| Colours | Navy | Navy or Graphite |
| Theme | Auto | Auto follows the system; or Light, or Dark |
| Language | English | English or Thai |
| Picture previews on cards | On | Show picture thumbnails on task cards |
| Sound | On | Small sounds when you finish, move, delete or send a task, and when a call rings |
| Assistant name | Assistant | The name calls show; saved with the board's data |
| Voice when agents call | Niwat | Saved with the board's data for agents that make voice clips; the board itself reads calls with this device's voice |
| Export | | JSON (a full backup) or CSV (for Excel or Sheets), when the page can offer downloads |

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="how-it-works"></a>

## How it works

```mermaid
flowchart LR
    You -- "tasks, notes, requests" --> Board["Board page<br/>(dist/index.html)"]
    Board <-- "live rows" --> DB[("Artifact database")]
    Agents["Claude Code agents"] -- "runs, steps, calls" --> DB
    DB -- "notes, requests to agents" --> Agents
```

1. **One page, many parts.** `src/` holds the page in thirteen parts: styles, markup, an SVG icon sprite and the script, split by feature. `build.sh` joins them in a fixed order into `dist/index.html`. The script parts share one scope, so the order matters.
2. **Data lives in the artifact's database.** The board subscribes to its collections and redraws when a row changes, whether you changed it on another device or an agent wrote it. Without the runtime it falls back to `localStorage`.
3. **Agents write, the board reads.** Agents create and update their runs; the board checks every field it reads, because many writers share the rows. Your notes and requests go the other way: the board writes them, the agent reads them on its next write and answers.
4. **Time tells the state.** The board compares each run's last write and each step's estimate with the clock, to flag runs that went quiet, look stuck or keep retrying.

| Collection | One document per | Written by |
| --- | --- | --- |
| `tasks` | task | the board |
| `agentRuns` | agent run | agents; the board adds your notes and requests |
| `agentAsks` | task sent to an agent (`ask-<task id>`) | the board; the agent marks it taken |
| `agentCalls` | call from an agent | agents; the board records your answer |
| `callPrefs` | one document, `main`: assistant name and voice | the board |

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="built-with"></a>

## Built with

No frameworks and no packages: plain HTML, CSS, SVG and JavaScript.

| Asset | License | Used for |
| --- | --- | --- |
| [Inter](https://fonts.google.com/specimen/Inter) and [IBM Plex Sans Thai](https://fonts.google.com/specimen/IBM+Plex+Sans+Thai) | SIL Open Font License 1.1 | Type, loaded from Google Fonts |
| [Simple Icons](https://simpleicons.org) | CC0 1.0 | Marks for tools and languages (Unity, Blender, Figma, Rust...) |
| [Lobe Icons](https://github.com/lobehub/lobe-icons) | MIT | Marks for AI makers (Claude, GPT, Gemini, Qwen...) |

The marks belong to their owners and only name the tool a step used. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="faq"></a>

## FAQ

<details>
<summary><b>Why is the page built from parts?</b></summary>

An artifact is one HTML page, but one 800 KB file is hard to edit. The parts keep each feature in its own file; `build.sh` joins them and, with Node.js installed, checks that the script still parses.
</details>

<details>
<summary><b>Does it work without Claude?</b></summary>

Yes, as a plain page: tasks are kept in that browser only, and the agent tabs are hidden. See [Run it as a plain page](#run-locally).
</details>

<details>
<summary><b>Where is my data?</b></summary>

On Claude Artifacts, in that artifact's database. On the local test page, in memory until you reload. As a plain page, in the browser's `localStorage`. Settings > Export saves a JSON backup.
</details>

<details>
<summary><b>The live voice talk button does nothing.</b></summary>

Calls on the board work on their own: the board reads the message aloud, or plays a clip the agent uploaded. Live voice talk and the microphone page expect a separate local call hub on `localhost:8787`, which is not part of this repository. The caller's face is a plain round mark; to animate it, list your own sprite sheets in `AV_SHEETS` in `src/p5g-call.js`.
</details>

<details>
<summary><b>Can agents other than Claude Code report to it?</b></summary>

Anything that can write to the artifact's database can. Claude Code does it with its Artifacts tools; the fields are in [docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md).
</details>

<p align="right"><a href="#top">back to top ↑</a></p>

<a id="contributing"></a>

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md) for the layout and commit style. To work on it:

```console
$ sh build.sh                          # join src/ into dist/ and dev/, check the script
$ python3 dev/make-seed.py             # rewrite the sample data
$ cd dev && python3 -m http.server 8766
```

> [!WARNING]
> The Claude Artifacts runtime is young. A later runtime version may need changes here; the board was last checked on runtime contract 0.2.67.

<a id="license"></a>

## License

Licensed under the [MIT license](LICENSE).

Unless you explicitly state otherwise, any contribution you intentionally submit for inclusion in this project is licensed as above, without any additional terms or conditions.

The sample data in `dev/seed.json`, the sample pictures in `dev/_blob/` and the screenshots and clips in `docs/` were made for this project and are under the same license. Third-party marks and fonts keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="right"><a href="#top">back to top ↑</a></p>
