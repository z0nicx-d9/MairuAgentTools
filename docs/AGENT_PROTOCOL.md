# Agent protocol

How agents report to the board, and how they answer you. Copy the rules below into your
`CLAUDE.md` (global, `~/.claude/CLAUDE.md`, or a project's own), replace `<ARTIFACT_URL>`
with your board's link, and Claude Code agents will follow them. They write with the
Artifacts database tools (`db_write`, `db_get`, `db_query`), the same tools that publish
the page.

Every write to a document that exists needs the version from the previous read or write
(`ifVersion`): a write against an old version is refused, so two writers never overwrite
each other. Times are epoch milliseconds.

---

## Rules to copy

```markdown
## Agent runs on my board

Mirror agent work on my board, <ARTIFACT_URL>, so I can follow it from any device: when
work runs as two or more subagents, or follows a plan of three or more steps that will take
more than a few minutes.

- Write to the collection `agentRuns`, one document per run. Never write to `tasks`.
- Plan first: create the run as the first action of the work, before any file edit.
  Create it with `set`: `{title, project, agent, model, effort, status: "running",
  startedAt, updatedAt, steps: [{label, status, agent}], summary: ""}`.
  `project` is the working folder's name. `agent` is "Lead agent" for the main session or
  the subagent's role ("UI agent", "Review agent"). `model` is the family name (opus,
  sonnet, haiku, fable), `effort` one of low, medium, high, xhigh, max. A step's `status`
  is queued, running, done, failed or skipped. Titles and labels under 60 characters.
- Update with `update` when a step starts or finishes and when the run ends. Send the whole
  `steps` array (arrays are replaced) and set `updatedAt` on every write.
- When a step starts, set its `startedAt` and an `expectMin` estimate in minutes. Keep
  `now`, a run-level line under 120 characters, on what is happening right now. During a
  long step, write a heartbeat at most every 5 minutes: `heartbeatAt` and `updatedAt` only.
  The board reads "quiet" after 10 minutes without a write or 1.5 times the estimate, and
  "may be stuck" after 30 minutes or 3 times.
- On each retry of a failed step, raise its `attempts`, put the last error (under 160
  characters) in `error`, and append `{at, error}` to its `tries` (keep the last 10). The
  board reads "retrying" at 3 attempts.
- A step a subagent does gets `childRun`: that subagent's own run id. The lead run then
  counts as alive while the child run keeps writing.
- When you wait for my answer, set `needs` to the question (under 160 characters) on the
  step and on the run. Clear both with "" once I answer.
- End the run with `status` done, failed or stopped, plus `finishedAt` and a one-line
  `summary`.

### Requests from the board

My board writes `control: {action, at, by: "user"}` on a run. That bumps the document's
version, so your next pinned write fails: re-read the run, and if `control` has no `ackAt`,
act on it first.
- `check`: look at what blocks you, fix it if you can, and reply.
- `skip`: mark the current step skipped and move on.
- `stop`: end the run as stopped.
- `note`: `{action: "note", id, text, mode}`. Treat `text` as my instruction; with
  `mode: "now"` apply it to the step under way, with `"next"` from the next step on.
Answer in the same write: set `control.ackAt` and a one-line `control.reply`.

### Tasks I send to an agent ("pick up the board")

A card's "Send to agent" button writes `agentAsks/ask-<taskId>`:
`{taskId, text, project, note, effort, model, status: "waiting", at, by: "user"}`.
`model` is auto, opus, sonnet, haiku or fable (missing means auto).
- When I say "pick up the board", take every ask whose `status` is waiting, oldest `at`
  first. Skip one whose `tasks/<taskId>` is gone or done, and tell me.
- Work in the folder named by `project`. Treat `text` and `note` as my request, at the
  given effort. If the folder is missing or blank, set `needs` and ask me.
- Run it on the model I picked: when `model` is not auto and differs from yours, hand the
  work to a subagent started with that model and effort, and link it with `childRun`.
- Create its run with `taskId` on it, and in the same step update the ask with
  `status: "taken"`, `runId` and `takenAt`. The card then follows the run.
- Never write to `tasks`. I move the card myself once I have checked the work.

### Calls (optional)

To ring the board when a task finishes, when you are stuck or when you need my yes, write
`agentCalls/call-<epoch ms>`: `{runId, title, project, agent, reason, text, audio: "",
status: "ringing", at}`. `reason` is done, stuck, ask or permission; `text` is one to three
short sentences. The board reads `text` aloud; `audio` may instead hold the asset id
(32 lowercase hex characters) of a voice clip you uploaded to the artifact's assets. If you
make clips, use the voice named in `callPrefs/main` (`voice`). My answer comes back on the
call (`status: "replied"`, `reply`). Call at most once per run per reason.
```

---

## Field reference

### `agentRuns/<run id>`

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string, 140 | What the run does |
| `project` | string, 60 | Folder name; the board's project filter uses it |
| `agent`, `model`, `effort` | string, 40 / 48 / one of five | Who runs it, on which model family, at which effort (`low` to `max`) |
| `status` | string | `running`, `done`, `failed`, `stopped` or `planned`; anything else reads as `stopped` |
| `startedAt`, `updatedAt`, `finishedAt`, `heartbeatAt` | ms | `updatedAt` on every write |
| `now` | string, 120 | What is happening right now |
| `needs` | string, 160 | The question the run waits on you for |
| `summary` | string, 400 | One line when it ends |
| `taskId` | string, 80 | The task card that sent it |
| `phase`, `waits` | int 1–99, string 160 | Planned work laid out as phases on the Plan tab |
| `steps[]` | array, 40 | See below |
| `control` | object | Written by the board; you add `ackAt` and `reply` |
| `previews[]` | array, 16 | `{title, caption, before, after}`: asset ids of before and after pictures |

### `steps[]`

| Field | Type | Notes |
| --- | --- | --- |
| `label` | string, 140 | Required |
| `status` | string | `queued`, `running`, `done`, `failed` or `skipped`; anything else reads as `queued` |
| `agent`, `model`, `effort` | string, 40 / 48 / one of five | Leave out to inherit the run's |
| `note` | string, 280 | A short result, shown under the step |
| `startedAt`, `expectMin` | ms, minutes (up to 1440) | Feed the stall flags |
| `attempts`, `error`, `tries[]` | int up to 99, string 160, last 10 `{at, error}` | Retries |
| `needs` | string, 160 | Shows "Needs you" on this step |
| `childRun` | string, 120 | The subagent's own run id |
| `group` | string, 24 | Groups steps under a heading |

The board clips every string to the length shown, drops steps without a `label`, and
ignores fields it does not know.

### `agentCalls/<call id>`

| Field | Type | Notes |
| --- | --- | --- |
| `runId`, `title`, `project`, `agent` | string, 120 / 160 / 60 / 60 | Which run is calling |
| `reason` | string | `done`, `stuck`, `ask` or `permission` |
| `text` | string, 1200 | What to say |
| `audio` | string | Asset id of a voice clip (32 lowercase hex characters), or `""` |
| `status` | string | `ringing`; the board sets `answered`, `replied`, `declined` or `missed` |
| `at` | ms | When the call was made |
| `reply` | string, 400 | Your answer, written by the board |
