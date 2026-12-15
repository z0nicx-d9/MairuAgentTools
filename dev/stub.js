// Local stand-in for the Claude Artifacts runtime: an in-memory db seeded from seed.json (nothing is saved:
// a reload starts over), a fake picture store serving _blob/, a canned "ask Claude" answer, and demo buttons
// that act like agents writing to the board.
(() => {
  const cols = new Map();
  const subs = new Map();
  let ready;
  const loaded = new Promise((r) => { ready = r; });
  // Seed times are written before `_at`; move them all forward so the newest lands on the moment the page loads.
  // A task's `order` is a time too (new and moved cards get Date.now()), so it moves with them.
  const isTime = (k, x) => typeof x === "number" && x > 0 && (/At$|^at$/.test(k) || (k === "order" && x > 1e12));
  const shift = (v, by) => {
    if (Array.isArray(v)) return v.map((x) => shift(x, by));
    if (!v || typeof v !== "object") return v;
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = isTime(k, x) ? x + by : shift(x, by);
    return o;
  };
  fetch("seed.json").then((r) => r.json()).then((seed) => {
    const by = seed._at ? Date.now() - seed._at : 0;
    for (const [name, docs] of Object.entries(seed)) {
      if (name.startsWith("_")) continue;
      const m = new Map();
      for (const d of docs) { const { id, ...rest } = shift(d, by); m.set(id, rest); }
      cols.set(name, m);
    }
    ready();
  });
  const col = (name) => { if (!cols.has(name)) cols.set(name, new Map()); return cols.get(name); };
  const emit = (name) => setTimeout(() => {
    const docs = [...col(name)].map(([id, data]) => ({ id, data: () => JSON.parse(JSON.stringify(data)) }));
    for (const fn of subs.get(name) || []) fn({ docs });
  }, 30);
  const db = {
    collection(name) {
      return {
        doc(id) {
          id = id || "d" + Math.random().toString(36).slice(2, 10);
          return {
            id,
            async set(data) { col(name).set(id, JSON.parse(JSON.stringify(data))); emit(name); },
            async update(patch) { const cur = col(name).get(id); if (!cur) throw { code: "invalid_argument" }; col(name).set(id, { ...cur, ...JSON.parse(JSON.stringify(patch)) }); emit(name); },
            async delete() { col(name).delete(id); emit(name); },
            async get() { return { exists: col(name).has(id) }; },
          };
        },
        onSnapshot(next) {
          if (!subs.has(name)) subs.set(name, []);
          subs.get(name).push(next);
          loaded.then(() => emit(name));
          return () => {};
        },
      };
    },
  };
  window.claude = {
    use(cap) {
      if (cap === "db") return loaded.then(() => db);
      if (cap === "user") return Promise.resolve({ can: async () => true });
      // Test asset store: hands out the pictures prepared under _blob/, one per upload.
      if (cap === "assets") { let n = 0; return Promise.resolve({ upload: async () => { await new Promise((r) => setTimeout(r, 700)); const id = "a" + String(n++ % 4).padStart(31, "0"); return { id, url: "/_blob/" + id }; }, delete: async (id) => { (window.__deleted = window.__deleted || []).push(id); }, list: async () => ({ assets: [] }) }); }
      // Test stand-in for asking Claude: streams a short canned answer, and calls send_note when asked to.
      if (cap === "sample") return Promise.resolve(async (input, opts = {}) => {
        (window.__samples = window.__samples || []).push(input);
        const last = input[input.length - 1].content;
        if (/note|โน้ต/.test(last) && opts.tools && opts.tools[0]) {
          const run = [...col("agentRuns")].reverse().find(([, r]) => r.status === "running");
          if (run) await opts.tools[0].execute({ runId: run[0], text: "test note from call" }, {});
        }
        const text = "One run is going right now. It is on its next step.";
        for (let i = 4; i <= text.length; i += 6) { await new Promise((r) => setTimeout(r, 40)); opts.onText && opts.onText({ text: text.slice(0, i), delta: "" }); }
        return { text, truncated: false, modelTierApplied: "quick" };
      });
      return Promise.reject({ code: "unavailable" });
    },
  };
  // ---- agent simulator ----
  const now = () => Date.now();
  window.__sim = {
    db: cols,
    // Write or read any document, as an agent would; scripts use these to act out a run.
    put(name, id, data) { col(name).set(id, JSON.parse(JSON.stringify(data))); emit(name); },
    get(name, id) { const d = col(name).get(id); return d && JSON.parse(JSON.stringify(d)); },
    call(reason = "permission", runId = "") {
      const id = "call-" + now();
      col("agentCalls").set(id, { runId, title: "Profile the map loader on a low-end phone", project: "map-viewer", agent: "Lead agent", reason, text: "The map loader is 1.4 seconds faster on a low-end phone now. Shall I open a pull request?", audio: "", status: "ringing", at: now() });
      emit("agentCalls");
      return id;
    },
    addRun() {
      const id = "sim-run-" + now();
      const t = now();
      col("agentRuns").set(id, {
        title: "Profile the map loader on a low-end phone", project: "map-viewer", agent: "Lead agent", model: "opus", effort: "high", status: "running",
        startedAt: t - 40 * 60000, updatedAt: t, now: "Unity agent is baking LODs",
        steps: [
          { label: "Plan the pass", status: "done", agent: "Lead agent", startedAt: t - 40 * 60000 },
          { label: "Export props from Blender", status: "done", agent: "Blender agent", startedAt: t - 34 * 60000, note: "42 props, 18k tris saved" },
          { label: "Bake LODs in Unity", status: "running", agent: "Unity agent", startedAt: t - 12 * 60000, expectMin: 20 },
          { label: "Check draw calls", status: "queued", agent: "Optimization agent" },
          { label: "Review screenshots", status: "queued", agent: "Asset Ref Reviewer" },
          { label: "Write summary", status: "queued", agent: "Lead agent" },
        ],
      });
      emit("agentRuns");
      return id;
    },
    advance(id) {
      const m = col("agentRuns");
      const runId = id || [...m].filter(([, r]) => r.status === "running" && now() - r.updatedAt < 7200000).map(([k]) => k).pop();
      const r = m.get(runId);
      if (!r) return;
      const steps = r.steps.map((s) => ({ ...s }));
      const i = steps.findIndex((s) => s.status === "running");
      if (i >= 0) steps[i].status = "done";
      const j = steps.findIndex((s) => s.status === "queued");
      if (j >= 0) { steps[j].status = "running"; steps[j].startedAt = now(); }
      const status = j >= 0 ? "running" : "done";
      m.set(runId, { ...r, steps, status, updatedAt: now(), finishedAt: status === "done" ? now() : r.finishedAt });
      emit("agentRuns");
    },
    ack(reply) {
      const m = col("agentRuns");
      for (const [k, r] of m) if (r.control && !r.control.ackAt) { m.set(k, { ...r, control: { ...r.control, ackAt: now(), reply: reply || "OK, will do" }, updatedAt: now() }); }
      emit("agentRuns");
    },
    fail(id) {
      const m = col("agentRuns");
      const runId = id || [...m].filter(([, r]) => r.status === "running" && now() - r.updatedAt < 7200000).map(([k]) => k).pop();
      const r = m.get(runId);
      if (!r) return;
      const steps = r.steps.map((s) => ({ ...s }));
      const i = steps.findIndex((s) => s.status === "running");
      if (i >= 0) { steps[i].attempts = (steps[i].attempts || 1) + 1; steps[i].tries = (steps[i].tries || []).concat({ at: now(), error: "Unity crashed while baking (exit 139)" }); steps[i].error = "Unity crashed while baking (exit 139)"; }
      m.set(runId, { ...r, steps, updatedAt: now() });
      emit("agentRuns");
    },
  };
  // ---- demo buttons: each one plays one animation on this test page ----
  const $ = (s) => document.querySelector(s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tab = (v) => { const b = $(`#tabSeg [data-value="${v}"]`); if (b) b.click(); };
  const scrollToBoard = () => $("#board").scrollIntoView({ behavior: "smooth", block: "start" });
  const DEMOS = [
    ["1 · Tabs: gliding pill", async () => { scrollToBoard(); await wait(400); for (const v of ["agents", "plan", "tasks"]) { tab(v); await wait(900); } }],
    ["2 · Tick a task", async () => { tab("tasks"); const v = $('#viewSeg [data-value="board"]'); if (v) v.click(); scrollToBoard(); await wait(500); const cb = document.querySelector('[data-board="next"] .card:not(.is-agent) input[type=checkbox]'); if (cb) cb.click(); }],
    ["3 · Board ↔ list", async () => { tab("tasks"); scrollToBoard(); await wait(400); const cur = $('#viewSeg [data-active]'); const next = cur && cur.dataset.value === "board" ? "list" : "board"; $(`#viewSeg [data-value="${next}"]`).click(); }],
    ["4 · Add a task", async () => { tab("tasks"); scrollToBoard(); await wait(400); const i = $("#taskInput"); i.value = "New task added at " + new Date().toLocaleTimeString(); $("#intake").requestSubmit(); }],
    ["5 · Agent: next step", async () => { if (![...col("agentRuns").keys()].some((k) => k.startsWith("sim-run-"))) { __sim.addRun(); await wait(800); } __sim.advance(); }],
    ["6 · Send a note → agent acks", async () => {
      if (![...col("agentRuns")].some(([k, r]) => k.startsWith("sim-run-") && r.status === "running")) { __sim.addRun(); await wait(800); }
      tab("plan"); await wait(600);
      const ta = document.querySelector("#steerList textarea");
      if (!ta) return;
      ta.scrollIntoView({ behavior: "smooth", block: "center" }); await wait(500);
      ta.value = "Cut LOD 2 by another 30%"; ta.dispatchEvent(new Event("input"));
      await wait(300); ta.closest(".steer-field").querySelector(".steer-send").click();
      await wait(2200); __sim.ack("Got it, doing that in the next step");
    }],
    ["7 · Graph: dots along the lines", async () => { tab("agents"); await wait(300); $('#agViewSeg [data-value="graph"]').click(); scrollToBoard(); await wait(1200); __sim.advance(); }],
    ["8 · Queue: cards slide in", async () => { tab("agents"); await wait(300); $('#agViewSeg [data-value="queue"]').click(); scrollToBoard(); await wait(1200); __sim.advance(); }],
    ["9 · Agent adds 30 tasks", async () => {
      tab("tasks"); scrollToBoard(); await wait(400);
      const t0 = now();
      for (let k = 0; k < 30; k++) {
        const id = "sim-task-" + t0 + "-" + k;
        col("tasks").set(id, { text: "Task from an agent " + (k + 1), tag: "#map", lane: k % 3 ? "today" : "week", status: k % 3 ? "next" : "todo", done: false, doneAt: null, createdAt: t0 + k, order: t0 + k });
      }
      emit("tasks");
    }],
  ];
  window.addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div");
    bar.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:99;display:flex;flex-direction:column;gap:5px;padding:10px;border-radius:14px;background:#0b0b10e6;color:#fff;font:12.5px Inter,system-ui;box-shadow:0 10px 30px #0006;max-width:240px";
    const h = document.createElement("b");
    h.textContent = "Demos (local test page) · click to hide";
    h.style.cssText = "font-size:12px;opacity:.8;margin-bottom:2px;cursor:pointer";
    h.onclick = () => { for (const b of bar.querySelectorAll("button")) b.hidden = !b.hidden; };
    bar.append(h);
    for (const [label, fn] of DEMOS) {
      const b = document.createElement("button");
      b.textContent = label;
      b.style.cssText = "text-align:left;padding:6px 10px;border-radius:9px;border:0;background:#ffffff1a;color:#fff;cursor:pointer;font:inherit";
      b.onmouseenter = () => { b.style.background = "#ffffff33"; };
      b.onmouseleave = () => { b.style.background = "#ffffff1a"; };
      b.onclick = fn;
      bar.append(b);
    }
    document.body.append(bar);
    // ?shot=tasks|agents|graph|plan|send hides these buttons and opens that view: used for the README screenshots.
    const shot = new URLSearchParams(location.search).get("shot");
    if (shot === null) return;
    bar.hidden = true;
    loaded.then(() => wait(900)).then(async () => {
      // Headless screenshots never scroll, so lazy pictures would stay blank: load them now.
      for (const im of document.querySelectorAll('img[loading="lazy"]')) { im.loading = "eager"; const src = im.src; im.src = ""; im.src = src; }
      if (shot === "agents" || shot === "graph") { tab("agents"); await wait(700); if (shot === "graph") $('#agViewSeg [data-value="graph"]').click(); }
      else if (shot === "plan") tab("plan");
      else if (shot === "send") { const c = $('.card[data-id="t-readme-shots"] .ask-chip'); if (c) c.click(); }
    });
  });
})();
