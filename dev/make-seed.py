"""Write dev/seed.json: made-up sample data for the local test page.

Times are minutes before `_at`; dev/stub.js moves every time forward so the newest one lands on "now".
Run:  python3 dev/make-seed.py
"""
import json
import pathlib

AT = 1_800_000_000_000  # any fixed time works: stub.js shifts every time (and task order) to the moment the page loads
MIN = 60_000


def ago(minutes):
    return AT - int(minutes * MIN)


def pic(i):
    return "a" + str(i).zfill(31)


def task(tid, text, tag, lane, status, made, done_ago=None, images=None):
    d = {
        "id": tid, "text": text, "tag": "#" + tag if tag else "", "lane": lane, "status": status,
        "done": done_ago is not None, "doneAt": ago(done_ago) if done_ago is not None else None,
        "createdAt": ago(made), "order": ago(made),
    }
    if images:
        d["images"] = images
    return d


def step(label, status, agent, started=None, **more):
    s = {"label": label, "status": status, "agent": agent}
    if started is not None:
        s["startedAt"] = ago(started)
    s.update(more)
    return s


tasks = [
    task("t-release-notes", "Write the release notes for v0.3", "docs", "today", "next", 300),
    task("t-login-test", "Fix the flaky login test on CI", "ci", "today", "doing", 500),
    task("t-settings", "Build the settings page from the sketch", "design", "today", "doing", 900, images=[pic(0)]),
    task("t-db-compare", "Compare SQLite and DuckDB for the stats export", "research", "week", "todo", 1400),
    task("t-map-profile", "Profile the map loader on a low-end phone", "perf", "week", "test", 2000, images=[pic(2)]),
    task("t-font-email", "Reply to the font license email", "admin", "later", "pending", 2600),
    task("t-readme-shots", "Add dark mode screenshots to the README", "docs", "week", "todo", 700, images=[pic(1), pic(3)]),
    task("t-flags", "Clean up unused feature flags", "cleanup", "later", "todo", 3000),
    task("t-backup", "Set up the nightly backup", "infra", "today", "done", 4000, done_ago=200),
    task("t-routes", "Rename the API routes to plural nouns", "api", "today", "done", 5000, done_ago=1300),
    task("t-node", "Upgrade Node to 22", "infra", "week", "done", 6000, done_ago=2900),
]

runs = [
    {
        "id": "run-settings-page", "title": "Settings page: build from the sketch", "project": "shop-web",
        "agent": "Lead agent", "model": "opus", "effort": "high", "status": "running", "taskId": "t-settings",
        "startedAt": ago(95), "updatedAt": ago(2), "now": "UI agent is wiring the form to the API",
        "summary": "",
        "steps": [
            step("Read the sketch and the style tokens", "done", "Lead agent", 95, note="12 fields, 3 sections"),
            step("Plan the components", "done", "Lead agent", 88),
            step("Build the form and validation", "running", "UI agent", 60, model="sonnet", effort="medium",
                 expectMin=45, childRun="run-settings-ui"),
            step("Write the tests", "queued", "Test agent", model="haiku"),
            step("Review the change", "queued", "Review agent"),
        ],
    },
    {
        "id": "run-settings-ui", "title": "Settings form and validation", "project": "shop-web",
        "agent": "UI agent", "model": "sonnet", "effort": "medium", "status": "running",
        "startedAt": ago(60), "updatedAt": ago(1), "now": "Hooking the save button to PATCH /settings",
        "summary": "",
        "steps": [
            step("Form layout", "done", "UI agent", 60, note="3 sections, 12 fields"),
            step("Validation rules", "done", "UI agent", 41),
            step("Save and error states", "running", "UI agent", 18, expectMin=20),
        ],
    },
    {
        "id": "run-backup-drill", "title": "Nightly backup: restore drill", "project": "infra",
        "agent": "Ops agent", "model": "sonnet", "effort": "medium", "status": "running",
        "startedAt": ago(40), "updatedAt": ago(6), "now": "Waiting for your answer",
        "needs": "Restore into staging or into a scratch database?", "summary": "",
        "steps": [
            step("Take a fresh backup", "done", "Ops agent", 40, note="2.1 GB in 4 min"),
            step("Pick where to restore", "running", "Ops agent", 12,
                 needs="Restore into staging or into a scratch database?"),
            step("Restore and compare row counts", "queued", "Ops agent"),
        ],
    },
    {
        "id": "run-map-profile", "title": "Map loader profile on a low-end phone", "project": "map-viewer",
        "agent": "Perf agent", "model": "opus", "effort": "high", "status": "running",
        "startedAt": ago(70), "updatedAt": ago(3), "now": "Retrying the trace after the device dropped",
        "summary": "",
        "steps": [
            step("Build a release APK", "done", "Perf agent", 70),
            step("Record a trace while panning", "running", "Perf agent", 30, expectMin=15, attempts=3,
                 error="adb: device offline",
                 tries=[{"at": ago(26), "error": "adb: device offline"},
                        {"at": ago(14), "error": "trace file empty (0 bytes)"},
                        {"at": ago(4), "error": "adb: device offline"}]),
            step("Find the slowest frames", "queued", "Perf agent"),
        ],
    },
    {
        "id": "run-login-test", "title": "Flaky login test: find the cause", "project": "shop-web",
        "agent": "Debug agent", "model": "opus", "effort": "high", "status": "done",
        "startedAt": ago(520), "updatedAt": ago(430), "finishedAt": ago(430),
        "summary": "Race between the session cookie and the redirect; fixed with an await, 200 runs green",
        "steps": [
            step("Reproduce the failure", "done", "Debug agent", 520, note="fails 7 of 200 runs"),
            step("Bisect the cause", "done", "Debug agent", 490),
            step("Fix and rerun 200 times", "done", "Debug agent", 455, note="200/200 pass"),
        ],
    },
    {
        "id": "run-release-notes", "title": "Release notes draft for v0.3", "project": "shop-web",
        "agent": "Docs agent", "model": "haiku", "effort": "low", "status": "done",
        "startedAt": ago(260), "updatedAt": ago(250), "finishedAt": ago(250),
        "summary": "Draft in docs/RELEASE_NOTES.md: 9 changes, 2 breaking",
        "steps": [
            step("Read merged pull requests", "done", "Docs agent", 260),
            step("Write the draft", "done", "Docs agent", 255),
        ],
    },
    {
        "id": "run-db-compare", "title": "SQLite vs DuckDB for the stats export", "project": "shop-web",
        "agent": "Research agent", "model": "sonnet", "effort": "medium", "status": "failed", "taskId": "t-db-compare",
        "startedAt": ago(1300), "updatedAt": ago(1240), "finishedAt": ago(1240),
        "summary": "Stopped: the sample export file is missing from the repo",
        "steps": [
            step("Load the sample export", "failed", "Research agent", 1300, error="data/stats.csv not found"),
            step("Time both engines", "skipped", "Research agent"),
        ],
    },
    {
        "id": "run-plan-checkout", "title": "Checkout page: one-step payment", "project": "shop-web",
        "agent": "Lead agent", "model": "opus", "effort": "high", "status": "planned", "phase": 2,
        "waits": "After the settings page ships",
        "startedAt": ago(30), "updatedAt": ago(30), "summary": "",
        "steps": [
            step("Map the current checkout flow", "queued", "Lead agent"),
            step("Build the one-step form", "queued", "UI agent", model="sonnet"),
            step("Security review of the payment call", "queued", "Review agent", model="opus"),
        ],
    },
]

asks = [
    {"id": "ask-t-readme-shots", "taskId": "t-readme-shots", "text": "Add dark mode screenshots to the README",
     "project": "shop-web", "note": "Use the sample data only", "effort": "medium", "model": "haiku",
     "status": "waiting", "at": ago(20), "by": "user"},
    {"id": "ask-t-settings", "taskId": "t-settings", "text": "Build the settings page from the sketch",
     "project": "shop-web", "note": "", "effort": "high", "model": "opus",
     "status": "taken", "runId": "run-settings-page", "at": ago(100), "takenAt": ago(95), "by": "user"},
]

seed = {"_at": AT, "tasks": tasks, "agentRuns": runs, "agentAsks": asks}
out = pathlib.Path(__file__).with_name("seed.json")
out.write_text(json.dumps(seed, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {out}: {len(tasks)} tasks, {len(runs)} runs, {len(asks)} asks")
