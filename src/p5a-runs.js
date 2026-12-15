
  // ---------- agents ----------
  const runTpl = $("#runTpl");
  const stepTpl = $("#stepTpl");
  const runs = {
    enabled: false,
    loaded: false,
    store: null,
    list: [],
    raw: new Map(),
    status: new Map(),
    hidden: new Set(),
    hues: new Map(),
    els: new Map(),
  };
  let tab = "tasks";
  let agView = AG_VIEWS.includes(ls.get(AGVIEW_KEY)) ? ls.get(AGVIEW_KEY) : "runs";

  const clip = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const msOr0 = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  const setText = (node, v) => { if (node.textContent !== v) node.textContent = v; };
  const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
  const cleanEffort = (v) => { const e = typeof v === "string" ? v.trim().toLowerCase() : ""; return EFFORTS.includes(e) ? e : ""; };
  const CONTROL_ACTS = ["check", "skip", "stop", "note"];
  // Agents and other viewers write these rows, so every field is checked before use.
  // `needs`: the question an agent waits on you for (or true); cleared when you answered.
  const cleanNeeds = (v) => (v === true ? "?" : clip(v, 160));
  function cleanRun(id, d) {
    const steps = (Array.isArray(d.steps) ? d.steps : []).slice(0, 40).map((s) => ({
      label: clip(s && s.label, 140),
      group: clip(s && s.group, 24),
      status: STEP_STATUS.includes(s && s.status) ? s.status : "queued",
      note: clip(s && s.note, 280),
      agent: clip(s && s.agent, 40),
      model: clip(s && s.model, 48),
      effort: cleanEffort(s && s.effort),
      startedAt: msOr0(s && s.startedAt),
      expectMin: Number.isFinite(s && s.expectMin) && s.expectMin > 0 ? Math.min(s.expectMin, 1440) : 0,
      attempts: Number.isFinite(s && s.attempts) && s.attempts > 0 ? Math.min(Math.floor(s.attempts), 99) : 0,
      error: clip(s && s.error, 160),
      tries: (Array.isArray(s && s.tries) ? s.tries : []).slice(-10).map((x) => ({ at: msOr0(x && x.at), error: clip(x && x.error, 160) })),
      needs: cleanNeeds(s && s.needs),
      // the run (doc id) of the subagent that does this step — its writes keep this run awake
      childRun: clip(s && s.childRun, 120),
    })).filter((s) => s.label);
    const startedAt = msOr0(d.startedAt);
    const c = d.control && typeof d.control === "object" && CONTROL_ACTS.includes(d.control.action) ? d.control : null;
    return {
      id,
      title: clip(d.title, 140),
      project: clip(d.project, 60),
      agent: clip(d.agent, 40),
      model: clip(d.model, 48),
      effort: cleanEffort(d.effort),
      status: RUN_STATUS.includes(d.status) ? d.status : "stopped",
      phase: Number.isInteger(d.phase) && d.phase > 0 && d.phase < 100 ? d.phase : 0,
      waits: clip(d.waits, 160),
      startedAt,
      updatedAt: Math.max(msOr0(d.updatedAt), startedAt),
      finishedAt: msOr0(d.finishedAt),
      steps,
      summary: clip(d.summary, 400),
      // The task card that sent this run (the "Send to agent" button), if one did.
      taskId: clip(d.taskId, 80),
      heartbeatAt: msOr0(d.heartbeatAt),
      now: clip(d.now, 120),
      needs: cleanNeeds(d.needs),
      control: c ? {
        action: c.action, at: msOr0(c.at), ackAt: msOr0(c.ackAt), reply: clip(c.reply, 200),
        id: clip(c.id, 40), text: clip(c.text, 400), mode: c.mode === "now" ? "now" : "next",
      } : null,
      // Notes you sent while it ran (written by this board), newest last.
      steer: (Array.isArray(d.steer) ? d.steer : []).slice(-12).map((n) => ({
        id: clip(n && n.id, 40), text: clip(n && n.text, 400), mode: n && n.mode === "now" ? "now" : "next",
        at: msOr0(n && n.at), step: Number.isInteger(n && n.step) && n.step >= 0 && n.step < 40 ? n.step : -1,
        ackAt: msOr0(n && n.ackAt), reply: clip(n && n.reply, 200),
      })).filter((n) => n.id && n.text),
      previews: (Array.isArray(d.previews) ? d.previews : []).slice(0, 16).map((p) => ({
        title: clip(p && p.title, 90),
        caption: clip(p && p.caption, 220),
        before: imgSrc(p && (p.beforeId || p.before)),
        after: imgSrc(p && (p.afterId || p.after || p.id || p.url)),
      })).filter((p) => p.after),
    };
  }
  // Snapshots come from this artifact's own asset store: an asset id, a /_blob/ path, or an inline image.
  function imgSrc(v) {
    if (typeof v !== "string") return "";
    const s = v.trim();
    if (/^[0-9a-f]{32}$/i.test(s)) return "/_blob/" + s;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 900000) return s;
    try {
      const u = new URL(s, location.href);
      if (u.origin === location.origin && u.pathname.startsWith("/_blob/")) return u.pathname + u.search;
    } catch (e) { /* not a URL */ }
    return "";
  }
  const endedAt = (r) => r.finishedAt || r.updatedAt;
  // When a run was last heard from: its own write or heartbeat, or the latest write of a still-running child run
  // named by one of its steps (`childRun`), so a lead does not read as quiet while its subagents work.
  const seenAt = (r) => r.seenAt || Math.max(r.updatedAt, r.heartbeatAt || 0);
  function linkChildren(list) {
    const byId = new Map(list.map((r) => [r.id, r]));
    for (const r of list) {
      let seen = Math.max(r.updatedAt, r.heartbeatAt || 0);
      if (r.status === "running") for (const s of r.steps) {
        const c = s.childRun && s.childRun !== r.id ? byId.get(s.childRun) : null;
        if (c && c.status === "running") seen = Math.max(seen, c.updatedAt, c.heartbeatAt || 0);
      }
      r.seenAt = seen;
    }
  }
  const isLive = (r, now = Date.now()) => r.status === "running" && now - seenAt(r) <= STALE_MS;
  const isStale = (r, now = Date.now()) => r.status === "running" && now - seenAt(r) > STALE_MS;

  // Step changes between two snapshots: they drive sounds, graph pulses, queue flashes and ledger highlights.
  const stepSeen = new Map();
  function diffSteps(list, initial) {
    const changes = [];
    for (const run of list) run.steps.forEach((s, i) => {
      const key = `${run.id}|${i}`;
      const prev = stepSeen.get(key);
      if (!initial && prev && prev !== s.status) changes.push({ run, step: s, index: i, from: prev, to: s.status });
    });
    stepSeen.clear();
    for (const run of list) run.steps.forEach((s, i) => stepSeen.set(`${run.id}|${i}`, s.status));
    return changes;
  }

  function onRunsSnapshot(docs) {
    const raw = new Map();
    const list = [];
    for (const d of docs) {
      if (!d || typeof d.id !== "string") continue;
      const { id, ...data } = d;
      raw.set(id, data);
      list.push(cleanRun(id, data));
    }
    for (const id of runs.hidden) if (!raw.has(id)) runs.hidden.delete(id);
    const ended = runs.loaded ? list.filter((r) => r.status !== "running" && runs.status.get(r.id) === "running") : [];
    runs.status = new Map(list.map((r) => [r.id, r.status]));
    linkChildren(list);
    runs.list = list;
    runs.raw = raw;
    assignHues(list);
    const first = !runs.loaded;
    runs.loaded = true;
    const changes = diffSteps(list, first);
    if (!first) {
      if (changes.some((c) => c.to === "done")) sfx.play("agentDone");
      else if (changes.some((c) => c.to === "running")) sfx.play("start");
      queueFlashes(changes);
    }
    renderRuns({ animate: !first });
    render({ cascade: first });
    if (!first && !RP.on) graphPulses(changes);
    if (lightbox.open && lb.runId) paintLightbox();
    for (const r of ended) {
      const msg = t("toastRunEnded", shorten(r.title || t("untitled")), STR[lang].runStatus[r.status]);
      if (tab === "agents") announce(msg);
      else toast(msg, { action: t("view"), onAction: () => showAgents(r.id), warn: r.status === "failed", tone: r.status === "failed" ? "warn" : "ok" });
    }
  }

  const stamp = (ms, now) => (ms >= startOfDay(now) ? fmtTime.format(ms) : `${fmtShort.format(ms)} ${fmtTime.format(ms)}`);
  function ago(ms, now = Date.now()) {
    const s = Math.max(0, now - ms) / 1000;
    if (s < 60) return t("justNow");
    if (s < 3600) return fmtRel.format(-Math.floor(s / 60), "minute");
    if (s < 86400) return fmtRel.format(-Math.floor(s / 3600), "hour");
    return fmtRel.format(-Math.floor(s / 86400), "day");
  }
  function duration(ms) {
    const m = Math.round(ms / 60000);
    return m < 1 ? t("durShort") : t("dur", Math.floor(m / 60), m % 60);
  }
  // Compact durations for timers and bars: 42s, 12m, 1h 05m, 2d 3h.
  function fmtDur(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + "s";
    const m = Math.floor(s / 60);
    if (m < 60) return m + "m";
    const h = Math.floor(m / 60);
    if (h < 48) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
    return `${Math.floor(h / 24)}d ${h % 24}h`;
  }
  function fmtClock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
    return `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, "0")}m`;
  }
  function runMeta(run, now) {
    const parts = [];
    if (run.project) parts.push(run.project);
    if (run.startedAt) parts.push(t("runStarted", stamp(run.startedAt, now)));
    if (run.status === "running") { if (run.updatedAt) parts.push(t("runUpdated", ago(run.updatedAt, now))); }
    else if (run.startedAt && run.finishedAt >= run.startedAt) parts.push(t("runTook", duration(run.finishedAt - run.startedAt)));
    return parts.join(" · ");
  }

  function runEl(run) {
    let node = runs.els.get(run.id);
    if (node && !node.dataset.leaving) return node;
    if (node) node.remove();
    node = runTpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = run.id;
    // Open while it runs and for a while after, so the last steps are in view when it ends.
    $(".run-details", node).open = run.status === "running" || Date.now() - endedAt(run) < 30 * 60000;
    $(".run-remove", node).addEventListener("click", () => {
      const cur = runs.list.find((r) => r.id === run.id);
      removeRuns([run.id], t("toastRunRemoved", shorten((cur && cur.title) || t("untitled"))));
    });
    runs.els.set(run.id, node);
    return node;
  }

  // Eight hues picked to sit as far apart as the pastel badges allow (each pair at least ~10 ΔE2000 apart as a badge,
  // ~17 as a bar, the lead's violet 248 included). They are listed so that neighbours in the list sit far apart on
  // the wheel: when a name's own colour is taken, the next one tried looks nothing like it.
  const AGENT_HUES = [354, 160, 30, 198, 300, 106, 218, 50];
  const hueIndex = (key) => {
    let h = 0;
    for (const c of key) h = (h * 31 + c.codePointAt(0)) >>> 0;
    return h % AGENT_HUES.length;
  };
  const hueKey = (name) => String(name || "").trim().toLowerCase();
  function agentHue(name) {
    const key = hueKey(name);
    if (!key || /^lead\b/.test(key)) return 248;      // the main session keeps the board's violet
    return runs.hues.get(key) ?? AGENT_HUES[hueIndex(key)];
  }
  // Give the agents on the board different colours. A colour sticks once given, so cards never swap colours when a
  // run ends or a step is added; new agents take a free colour, running runs first (oldest first), then finished
  // runs, newest first. Past eight agents, colours repeat.
  function assignHues(list) {
    const now = Date.now();
    const order = list.slice().sort((a, b) => {
      const la = isLive(a, now), lb = isLive(b, now);
      if (la !== lb) return la ? -1 : 1;
      return la ? a.startedAt - b.startedAt : b.updatedAt - a.updatedAt;
    });
    const keys = [];
    for (const run of order) for (const name of [run.agent, ...run.steps.map((s) => s.agent)]) {
      const key = hueKey(name);
      if (key && !/^lead\b/.test(key) && !keys.includes(key)) keys.push(key);
    }
    const hues = new Map();
    const used = new Set();
    for (const key of keys) {
      const i = AGENT_HUES.indexOf(runs.hues.get(key));
      if (i >= 0 && !used.has(i)) { used.add(i); hues.set(key, AGENT_HUES[i]); }
    }
    for (const key of keys) {
      if (hues.has(key)) continue;
      if (used.size === AGENT_HUES.length) used.clear();
      let i = hueIndex(key);
      while (used.has(i)) i = (i + 1) % AGENT_HUES.length;
      used.add(i);
      hues.set(key, AGENT_HUES[i]);
    }
    runs.hues = hues;
  }
  const initials = (name) => {
    const words = String(name || "?").replace(/\bagent\b/i, "").trim().split(/[\s&_-]+/).filter(Boolean);
    return ((words[0] || "?")[0] + (words[1] ? words[1][0] : (words[0] || "")[1] || "")).toUpperCase();
  };
  function avatar(name, cls = "") {
    const a = el("span", "ag-av " + cls, initials(name));
    a.style.setProperty("--h", agentHue(name));
    a.setAttribute("aria-hidden", "true");
    return a;
  }
  function paintBadge(node, name) {
    node.hidden = !name;
    if (!name) return;
    setText($(".agent-name", node), name);
    setText($(".agent-by", node), t("runBy"));
    node.style.setProperty("--h", agentHue(name));
    node.title = t("runBy") + name;
  }
  // Model and effort: "opus" or a full id like "claude-opus-5-5" reads "Opus 5.5"; short (lane cards) reads "Opus".
  const MODEL_FAMILIES = ["opus", "sonnet", "haiku", "fable"];
  function modelInfo(model, short) {
    const m = String(model || "");
    const fam = MODEL_FAMILIES.find((f) => m.toLowerCase().includes(f)) || "";
    if (!fam) return { family: "other", name: m };
    const cap = fam[0].toUpperCase() + fam.slice(1);
    const v = m.toLowerCase().match(new RegExp(fam + "[-_ ]?(\\d{1,2})(?:[-._](\\d{1,2}))?(?!\\d)"));
    return { family: fam, name: short || !v ? cap : `${cap} ${v[1]}${v[2] ? "." + v[2] : ""}` };
  }
  function paintModel(node, model, effort, short = false) {
    node.hidden = !model && !effort;
    if (node.hidden) return;
    const info = modelInfo(model, short);
    node.dataset.family = info.family;
    // The maker's mark (Claude, GPT, Gemini...) leads the badge.
    const mk = makerOf(model);
    const old = $(".model-logo", node);
    if (!old || old.dataset.k !== mk) { const lg = ico(mk, "model-logo"); lg.dataset.k = mk; if (old) old.replaceWith(lg); else $(".mdot", node).after(lg); }
    setText($(".model-name", node), info.name);
    $(".model-name", node).hidden = !info.name;
    setText($(".model-fx", node), effort ? (info.name ? "· " : "") + effort : "");
    $(".model-fx", node).hidden = !effort;
    const meter = $(".effort-meter", node);
    meter.hidden = !effort;
    const lvl = EFFORTS.indexOf(effort) + 1;
    [...meter.children].forEach((d, i) => d.classList.toggle("is-on", i < lvl));
    const tip = t("modelTitle", model, effort);
    setText($(".model-sr", node), tip);
    node.title = tip;
  }

  // Health of a running agent run: "ok", "slow", "stuck" or "loop" (from heartbeat, step timer, retries).
  const QUIET_SLOW = 10 * 60000, QUIET_STUCK = 30 * 60000, LOOP_TRIES = 3;
  function health(run, now = Date.now()) {
    if (run.status !== "running") return null;
    const last = seenAt(run);
    const quiet = now - last;
    const cur = run.steps.find((s) => s.status === "running");
    const elapsed = cur && cur.startedAt ? now - cur.startedAt : 0;
    const over = cur && cur.expectMin ? elapsed / (cur.expectMin * 60000) : 0;
    const tries = Math.max(0, ...run.steps.filter((s) => s.status === "running" || s.status === "failed").map((s) => s.attempts));
    let h = "ok";
    if (tries >= LOOP_TRIES) h = "loop";
    else if (quiet > QUIET_STUCK || over > 3) h = "stuck";
    else if (quiet > QUIET_SLOW || over > 1.5) h = "slow";
    return { h, quiet, last, cur, elapsed, tries };
  }
  // A running run waits for you when its agent says so (`needs`), when its "now" line says it waits for an answer,
  // when it went quiet, or when it looks stuck. Returns why, or "".
  const WAIT_WORDS = /\bwait(s|ing)?\b.{0,24}\b(you|your|user|answer|approval|input|reply|decision|go-ahead)\b|\bneeds? (your|you|user|input|approval|an answer|a decision)\b|\bask(s|ing|ed)? (you|the user)\b|รอ\s*(คุณ|ผู้ใช้|คำตอบ|การตอบ|ตอบ|อนุมัติ|ยืนยัน|ตัดสินใจ)|ถามคุณ|ต้องการคำตอบ/i;
  function needsYou(run, now = Date.now()) {
    if (run.status !== "running") return "";
    const cur = run.steps.find((s) => s.status === "running");
    const said = (cur && cur.needs) || run.needs;
    if (said) return said === "?" ? t("needsYou") : said;
    if (WAIT_WORDS.test(run.now)) return run.now;
    if (isStale(run, now)) return t("runStale");
    const hs = health(run, now);
    if (hs && (hs.h === "stuck" || hs.h === "loop")) return healthLabel(hs, now)[1];
    return "";
  }
  function healthLabel(hs, now) {
    if (hs.h === "loop") return [t("hLoop", hs.tries), t("hLoopTitle")];
    if (hs.h === "stuck") return [t("hStuck"), t("hStuckTitle")];
    if (hs.h === "slow") return [t("hSlow", Math.round(hs.quiet / 60000)), t("hSlowTitle")];
    return [t("hOk", ago(hs.last, now)), t("hOkTitle")];
  }
  function troubleText(run, hs, now) {
    const step = hs.cur ? hs.cur.label : (run.steps.find((s) => s.status === "failed") || {}).label || t("unknownStep");
    const agent = (hs.cur && hs.cur.agent) || run.agent || "Agent";
    if (hs.h === "loop") {
      const s = run.steps.find((x) => x.attempts === hs.tries) || hs.cur || {};
      const first = s.tries && s.tries.length ? s.tries[0].at : s.startedAt;
      return t("whyLoop", agent, s.label || step, hs.tries, Math.max(1, Math.round((now - (first || now)) / 60000)));
    }
    const over = hs.cur && hs.cur.expectMin && hs.elapsed > hs.cur.expectMin * 60000 * (hs.h === "stuck" ? 3 : 1.5);
    if (over) return t("whyOver", agent, step, Math.round(hs.elapsed / 60000), hs.cur.expectMin);
    return t(hs.h === "stuck" ? "whyStuck" : "whySlow", agent, step, Math.round(hs.quiet / 60000));
  }
  const ACT_NAME = () => ({ check: t("actCheck"), skip: t("actSkip"), stop: t("actStop"), note: t("actNote") });
  const pendingControl = (run) => !!(run.control && !run.control.ackAt);
  async function sendControl(run, action) {
    if (!runs.store || state.readOnly) return;
    const control = { action, at: Date.now(), by: "user" };
    try {
      await runs.store.update(run.id, { control });
      toast(t("actSent", ACT_NAME()[action]), { tone: "info" });
      sfx.play("sort", "pending");
    } catch (e) { runWriteFailed(e); }
  }
  function copyText(run, hs, now) {
    const cur = (hs && hs.cur) || run.steps.find((s) => s.status === "running" || s.status === "failed") || {};
    const why = hs && hs.h !== "ok" ? troubleText(run, hs, now) : t("staleWhy", fmtDur(now - seenAt(run)));
    return t("copyMsg", cur.agent || run.agent || "Agent", run.title || t("untitled"), cur.label || t("unknownStep"), why, cur.error);
  }
  async function copyReport(run, hs, now) {
    try { await navigator.clipboard.writeText(copyText(run, hs, now)); toast(t("actCopied")); }
    catch (e) { toast(t("actCopyFail"), { warn: true }); }
  }
  // A run quiet for over 2 hours: the board can close it itself, with Undo.
  async function markStopped(run) {
    if (!runs.store || state.readOnly) return;
    const before = runs.raw.get(run.id);
    const now = Date.now();
    try {
      await runs.store.update(run.id, { status: "stopped", finishedAt: now, updatedAt: now, now: "", summary: run.summary || t("stoppedSummary") });
      sfx.play("remove");
      offerUndo(t("toastMarkedStopped", shorten(run.title || t("untitled"))), () => {
        if (!before) return;
        runs.store.set(run.id, before).catch(runWriteFailed);
      });
    } catch (e) { runWriteFailed(e); }
  }
  function paintRequest(req, run, now) {
    const c = run.control;
    req.hidden = !c;
    if (!c) return;
    const what = ACT_NAME()[c.action];
    req.classList.toggle("is-answered", !!c.ackAt);
    setText(req, c.ackAt ? t("reqAnswered", what, c.reply || "OK") : t("reqWaiting", what, ago(c.at, now)));
  }
  function paintTrouble(node, run, hs, now) {
    const box = $(".trouble", node);
    const show = !!hs && hs.h !== "ok";
    box.hidden = !show;
    if (!show) return;
    box.classList.toggle("is-slow", hs.h === "slow");
    setText($(".trouble-why", box), troubleText(run, hs, now));
    const list = $(".trouble-list", box);
    const s = run.steps.find((x) => x.attempts === hs.tries && hs.tries) || hs.cur;
    const tries = s && s.tries && s.tries.length ? s.tries : (s && s.error ? [{ at: 0, error: s.error }] : []);
    list.replaceChildren(...tries.map((tr, i) => el("li", "", t("tryLine", i + 1, tr.at ? stamp(tr.at, now) : "—", tr.error))));
    list.hidden = tries.length === 0;
    paintRequest($(".trouble-req", box), run, now);
    const c = run.control;
    for (const b of $$(".trouble-actions button", box)) {
      const act = b.dataset.act;
      setText(b, act === "copy" ? t("actCopy") : ACT_NAME()[act]);
      b.disabled = act !== "copy" && (state.readOnly || (c && !c.ackAt && c.action === act));
      b.onclick = act === "copy" ? () => copyReport(run, health(run), Date.now()) : () => sendControl(run, act);
    }
  }
  function paintStale(node, run, stale, now) {
    const box = $(".stale-box", node);
    box.hidden = !stale;
    if (!stale) return;
    setText($(".stale-why", box), t("staleWhy", fmtDur(now - seenAt(run))));
    paintRequest($(".trouble-req", box), run, now);
    for (const b of $$(".run-actions button", box)) {
      const act = b.dataset.act;
      setText(b, act === "copy" ? t("actCopy") : act === "markstop" ? t("markStopped") : ACT_NAME()[act]);
      b.disabled = act !== "copy" && (state.readOnly || (act === "check" && pendingControl(run)));
      b.onclick = act === "copy" ? () => copyReport(run, null, Date.now()) : act === "markstop" ? () => markStopped(run) : () => sendControl(run, act);
    }
  }

  function stepTimer(s, hs, now) {
    if (s.status !== "running" || !s.startedAt) return null;
    const m = Math.max(0, Math.round((now - s.startedAt) / 60000));
    let text = s.expectMin ? t("stepOf", m, s.expectMin) : t("stepFor", m);
    if (s.attempts > 1) text += " · " + t("stepTries", s.attempts);
    return { text, h: hs ? hs.h : "ok" };
  }

  function paintSteps(ol, run, stale) {
    const total = run.steps.length;
    while (ol.children.length > total) ol.lastElementChild.remove();
    const now = Date.now();
    const hs = stale ? null : health(run, now);
    run.steps.forEach((s, i) => {
      const li = ol.children[i] || ol.appendChild(stepTpl.content.firstElementChild.cloneNode(true));
      li.dataset.status = s.status;
      li.dataset.stepIndex = String(i);
      setText($(".step-state", li), STR[lang].stepStatus[s.status] + ": ");
      setText($(".step-label", li), s.label);
      // Only steps handed to a different agent carry their own badge; the run badge covers the rest.
      paintBadge($(".step-agent", li), s.agent && s.agent !== run.agent ? s.agent : "");
      paintModel($(".step-model", li), s.model && s.model !== run.model ? s.model : "", s.effort && s.effort !== run.effort ? s.effort : "");
      const note = $(".step-note", li);
      setText(note, s.note);
      note.hidden = !s.note;
      const tm = stale ? null : stepTimer(s, hs, now);
      const te = $(".step-time", li);
      te.hidden = !tm;
      if (tm) { setText(te, tm.text); te.dataset.h = tm.h; }
      const er = $(".step-err", li);
      setText(er, s.error);
      er.hidden = !s.error;
    });
    ol.hidden = total === 0;
  }

  function paintRun(node, run, now) {
    const title = run.title || t("untitled");
    const stale = isStale(run, now);
    node.dataset.status = run.status;
    node.classList.toggle("is-stale", stale);
    node.classList.toggle("is-still", stale || run.status !== "running");
    node.classList.toggle("is-bare", !run.steps.length && !run.summary);
    setText($(".run-title", node), title);
    const chip = $(".run-chip", node);
    chip.dataset.status = run.status;
    chip.classList.toggle("is-stale", stale);
    setText(chip, stale ? t("staleChip", fmtDur(now - seenAt(run))) : STR[lang].runStatus[run.status]);
    chip.title = stale ? t("runStaleTitle") : "";
    const meta = $(".run-meta", node);
    setText(meta, runMeta(run, now));
    meta.hidden = !meta.textContent;
    const hs = stale ? null : health(run, now);
    const hb = $(".health", node);
    hb.hidden = !hs;
    if (hs) { const [txt, tip] = healthLabel(hs, now); hb.dataset.h = hs.h; setText(hb, txt); hb.title = tip; }
    node.classList.toggle("is-stuck", !!hs && (hs.h === "stuck" || hs.h === "loop"));
    node.classList.toggle("is-slow", !!hs && hs.h === "slow");
    paintTrouble(node, run, hs, now);
    paintStale(node, run, stale, now);
    if (hs && (hs.h === "stuck" || hs.h === "loop") && !node.dataset.opened) { $(".run-details", node).open = true; node.dataset.opened = "1"; }
    chip.hidden = !!hs;                                    // the health badge says "running" and more
    const nowEl = $(".run-now", node);
    setText(nowEl, run.status === "running" ? run.now : "");
    nowEl.hidden = !nowEl.textContent;
    paintBadge($(".run-agent", node), run.agent);
    node.style.setProperty("--h", agentHue(run.agent));
    paintModel($(".run-model", node), run.model, run.effort);
    $(".run-sub", node).hidden = meta.hidden && !run.agent && !run.model && !run.effort;
    const total = run.steps.length;
    const finished = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    $(".run-progress", node).hidden = total === 0;
    const fill = $(".pfill", node);
    const p = total ? finished / total : 0;
    const prev = parseFloat(fill.style.getPropertyValue("--p") || "0");
    fill.style.setProperty("--p", p.toFixed(3));
    if (node.dataset.painted && p > prev) shine($(".pshine", node));
    node.dataset.painted = "1";
    setText($(".run-count", node), `${finished}/${total}`);
    setText($(".run-count-sr", node), t("runSteps", finished, total));
    paintSteps($(".steps", node), run, stale);
    const sum = $(".run-summary", node);
    setText(sum, run.summary);
    sum.hidden = !run.summary;
    paintPreviews(node, run);
    const call = $(".run-call", node);
    call.hidden = state.readOnly || run.status !== "running";
    call.setAttribute("aria-label", t("runCall", title));
    call.title = t("runCall", title);
    call.onclick = (ev) => { ev.stopPropagation(); callRun(run); };
    const rm = $(".run-remove", node);
    rm.hidden = state.readOnly;
    rm.setAttribute("aria-label", t("runRemove", title));
    rm.title = t("runRemove", title);
  }

  // ---------- results: snapshots and before/after ----------
  function pvImg(box, p) {
    const key = p.before + "|" + p.after;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.classList.toggle("is-pair", !!p.before);
    const imgs = [];
    if (p.before) imgs.push(Object.assign(document.createElement("img"), { src: p.before, alt: "", loading: "lazy", decoding: "async" }));
    imgs.push(Object.assign(document.createElement("img"), { src: p.after, alt: "", loading: "lazy", decoding: "async" }));
    const parts = [...imgs];
    if (p.before) parts.push(el("span", "pv-ba", t("before") + " · " + t("after")));
    box.replaceChildren(...parts);
  }
  function paintPreviews(node, run) {
    const box = $(".previews", node);
    const n = run.previews.length;
    box.hidden = n === 0;
    const chip = $(".run-pv", node);
    chip.hidden = n === 0;
    setText($(".run-pv-n", node), String(n));
    chip.title = t("previewsCount", n);
    if (!n) return;
    setText($(".previews-label", box), t("previews") + " · " + t("previewsCount", n));
    const strip = $(".pv-strip", box);
    while (strip.children.length > n) strip.lastElementChild.remove();
    run.previews.forEach((p, i) => {
      let b = strip.children[i];
      if (!b) {
        b = document.createElement("button");
        b.type = "button";
        b.className = "pv-tile";
        b.append(el("span", "pv-img"), el("span", "pv-name"));
        strip.append(b);
      }
      pvImg($(".pv-img", b), p);
      const name = p.title || run.title || t("untitled");
      setText($(".pv-name", b), name);
      b.setAttribute("aria-label", t("previewOpen", name));
      b.onclick = () => openLightbox(run.id, i);
    });
  }

  const lb = { runId: null, taskId: null, i: 0, mode: "slide", opener: null };
  const lightbox = $("#lightbox");
  function lbRun() { return lb.taskId ? taskLightbox() : runs.list.find((r) => r.id === lb.runId) || null; }
  function openLightbox(runId, i) {
    const run = runs.list.find((r) => r.id === runId);
    if (!run || !run.previews.length) return;
    lb.runId = runId;
    lb.taskId = null;
    lb.i = Math.max(0, Math.min(i, run.previews.length - 1));
    lb.opener = document.activeElement;
    paintLightbox();
    showLightbox();
  }
  // A modal dialog makes the rest of the page inert, so toasts (an Undo, say) move inside it while it is open.
  const toastsEl = $("#toasts");
  function showLightbox() {
    if (!lightbox.open) {
      try { lightbox.showModal(); } catch (e) { lightbox.setAttribute("open", ""); }
    }
    lightbox.append(toastsEl);
    $("#lbClose").focus();
  }
  function closeLightbox() {
    setFull(false);
    if (lightbox.open) lightbox.close();
    $("#announcer").before(toastsEl);
    // The thumbnail that opened it may have been repainted away; its card is the next best place.
    const back = lb.opener && lb.opener.isConnected ? lb.opener : lb.taskId && cardEls.get(lb.taskId);
    lb.runId = null;
    lb.taskId = null;
    zm.wrap = zm.img = null;
    if (back && back.isConnected) back.focus({ preventScroll: true });
  }
  function paintLightbox() {
    const run = lbRun();
    if (!run || !run.previews.length) { closeLightbox(); return; }
    lb.i = Math.min(lb.i, run.previews.length - 1);
    const p = run.previews[lb.i];
    const n = run.previews.length;
    setText($("#lbName"), p.title || run.title || t("untitled"));
    setText($("#lbRun"), p.title ? run.title : "");
    setText($("#lbCaption"), p.caption);
    setText($("#lbPos"), n > 1 ? t("lbPos", lb.i + 1, n) : "");
    $("#lbPrev").disabled = lb.i === 0;
    $("#lbNext").disabled = lb.i >= n - 1;
    $("#lbPrev").hidden = $("#lbNext").hidden = n < 2;
    for (const [id, key] of [["#lbPrev", "lbPrev"], ["#lbNext", "lbNext"], ["#lbClose", "lbClose"]]) { $(id).setAttribute("aria-label", t(key)); $(id).title = t(key); }
    $("#lbModes").hidden = !p.before;
    $("#lbDel").hidden = !(lb.taskId && canAttach());
    paintFullBtn();
    for (const [id, key] of [["#lbZoomIn", "zoomIn"], ["#lbZoomOut", "zoomOut"], ["#lbZoomPct", "zoomReset"]]) { $(id).setAttribute("aria-label", t(key)); $(id).title = t(key); }
    $("#lbDel").setAttribute("aria-label", t("picRemove"));
    $("#lbDel").title = t("picRemove");
    setText($("#lbModeSlide"), t("modeSlide"));
    setText($("#lbModeSide"), t("modeSide"));
    for (const b of $$("#lbModes button")) b.setAttribute("aria-pressed", String(b.dataset.mode === lb.mode));
    const bodyEl = $("#lbBody");
    const img = (src, cls) => Object.assign(document.createElement("img"), { src, alt: "", className: cls || "", decoding: "async" });
    $("#lbZoom").hidden = !!p.before;
    // A snapshot repaints the lightbox often: keep the same picture in place so its zoom and a pinch survive.
    if (!p.before && zm.wrap && zm.wrap.parentNode === bodyEl && zm.img.getAttribute("src") === p.after) {
      zm.img.alt = p.title || run.title || "";
      return;
    }
    zm.wrap = zm.img = null;
    if (!p.before) {
      const wrap = el("div", "lb-single");
      const im = img(p.after);
      im.alt = p.title || run.title || "";
      im.draggable = false;
      wrap.append(im);
      bodyEl.replaceChildren(wrap);
      fitFull();
      zoomInit(wrap, im);
    } else if (lb.mode === "side") {
      const wrap = el("div", "lb-side");
      for (const [src, key] of [[p.before, "before"], [p.after, "after"]]) {
        const fig = document.createElement("figure");
        const im = img(src);
        im.alt = t(key);
        fig.append(el("figcaption", "", t(key)), im);
        wrap.append(fig);
      }
      bodyEl.replaceChildren(wrap);
    } else {
      const wrap = el("div", "lb-compare");
      wrap.style.setProperty("--x", "50%");
      const after = img(p.after);
      after.alt = t("after");
      const before = img(p.before, "lb-before");
      before.alt = t("before");
      const range = document.createElement("input");
      range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50"; range.className = "lb-range"; range.id = "lbRange";
      range.setAttribute("aria-label", t("lbSlider"));
      range.addEventListener("input", () => wrap.style.setProperty("--x", range.value + "%"));
      wrap.append(after, before, el("span", "lb-tag is-before", t("before")), el("span", "lb-tag is-after", t("after")), range, el("span", "lb-split"));
      bodyEl.replaceChildren(wrap);
    }
  }
  // ---------- zoom: wheel or pinch, double-click or double-tap, drag to pan, − / + / 0 ----------
  const ZMAX = 8;
  const zm = { wrap: null, img: null, s: 1, x: 0, y: 0, pts: new Map(), pinch: null, pan: null, tap: 0, touch: false };
  function zoomInit(wrap, im) {
    Object.assign(zm, { wrap, img: im, s: 1, x: 0, y: 0, pinch: null, pan: null });
    zm.pts.clear();
    zoomApply(false);
    wrap.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      // A trackpad pinch arrives as a wheel with ctrlKey and small steps.
      zoomAt(zm.s * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0025)), ev.clientX, ev.clientY);
    }, { passive: false });
    // A touch double tap is handled in zoomUp; some browsers also send dblclick for it, which would undo it.
    wrap.addEventListener("dblclick", (ev) => { ev.preventDefault(); if (!zm.touch) zoomToggle(ev.clientX, ev.clientY); });
    wrap.addEventListener("pointerdown", zoomDown);
    wrap.addEventListener("pointermove", zoomMove);
    wrap.addEventListener("pointerup", zoomUp);
    wrap.addEventListener("pointercancel", zoomUp);
  }
  function zoomApply(animate) {
    if (!zm.img) return;
    const w = zm.img.offsetWidth, h = zm.img.offsetHeight;
    zm.s = Math.min(ZMAX, Math.max(1, zm.s));
    // The picture always covers its frame: no empty edge shows while zoomed.
    zm.x = Math.min(0, Math.max(w - w * zm.s, zm.x));
    zm.y = Math.min(0, Math.max(h - h * zm.s, zm.y));
    zm.img.style.transition = animate && motion() ? "transform 220ms var(--ease)" : "none";
    zm.img.style.transform = zm.s === 1 ? "" : `translate(${zm.x}px, ${zm.y}px) scale(${zm.s})`;
    zm.wrap.classList.toggle("is-zoomed", zm.s > 1);
    setText($("#lbZoomPct"), Math.round(zm.s * 100) + "%");
    $("#lbZoomOut").disabled = zm.s <= 1;
    $("#lbZoomIn").disabled = zm.s >= ZMAX;
  }
  function zoomAt(s, cx, cy, animate) {
    if (!zm.img) return;
    const r = zm.wrap.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top;
    const next = Math.min(ZMAX, Math.max(1, s));
    // Keep the point under the pointer where it is.
    zm.x = px - ((px - zm.x) / zm.s) * next;
    zm.y = py - ((py - zm.y) / zm.s) * next;
    zm.s = next;
    zoomApply(animate);
  }
  const zoomMid = (k) => { if (!zm.wrap) return; const r = zm.wrap.getBoundingClientRect(); zoomAt(zm.s * k, r.left + r.width / 2, r.top + r.height / 2, true); };
  function zoomToggle(cx, cy) { if (zm.s > 1) { zm.s = 1; zm.x = zm.y = 0; zoomApply(true); } else zoomAt(2.5, cx, cy, true); }
  function zoomDown(ev) {
    if (ev.button > 0) return;
    zm.touch = ev.pointerType === "touch";
    try { zm.wrap.setPointerCapture(ev.pointerId); } catch (e) { /* the pointer is already gone */ }
    zm.pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, t: performance.now(), x0: ev.clientX, y0: ev.clientY });
    if (zm.pts.size === 2) {
      const [a, b] = [...zm.pts.values()];
      zm.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: zm.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      zm.pan = null;
    } else if (zm.pts.size === 1) {
      zm.pan = { x: ev.clientX, y: ev.clientY };
    }
  }
  function zoomMove(ev) {
    const p = zm.pts.get(ev.pointerId);
    if (!p) return;
    p.x = ev.clientX; p.y = ev.clientY;
    if (zm.pinch && zm.pts.size >= 2) {
      const [a, b] = [...zm.pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      zm.x += mx - zm.pinch.mx; zm.y += my - zm.pinch.my;
      zm.pinch.mx = mx; zm.pinch.my = my;
      zoomAt(zm.pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / zm.pinch.d), mx, my);
    } else if (zm.pan && zm.s > 1) {
      zm.x += ev.clientX - zm.pan.x; zm.y += ev.clientY - zm.pan.y;
      zm.pan = { x: ev.clientX, y: ev.clientY };
      zoomApply(false);
    }
  }
  function zoomUp(ev) {
    const p = zm.pts.get(ev.pointerId);
    zm.pts.delete(ev.pointerId);
    if (zm.pts.size < 2) zm.pinch = null;
    if (zm.pts.size === 1) { const [q] = zm.pts.values(); zm.pan = { x: q.x, y: q.y }; } else zm.pan = null;
    // A double tap on a touch screen zooms like a double-click.
    if (p && ev.pointerType === "touch" && ev.type === "pointerup" && Math.hypot(p.x - p.x0, p.y - p.y0) < 10 && performance.now() - p.t < 300) {
      const now = performance.now();
      if (now - zm.tap < 320) { zm.tap = 0; zoomToggle(p.x, p.y); } else zm.tap = now;
    }
  }
  // ---------- full screen: the browser's own when the viewer allows it, else the picture fills the page ----------
  let lbFullApi = false;
  function setFull(on) {
    const was = lightbox.classList.contains("is-full");
    if (on === was) return;
    lightbox.classList.toggle("is-full", on);
    paintFullBtn();
    if (on && document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        // Turned off again before the browser said yes: leave its full screen too.
        if (lightbox.classList.contains("is-full")) lbFullApi = true; else document.exitFullscreen().catch(() => {});
      }, () => { lbFullApi = false; });
    } else if (!on && lbFullApi && document.fullscreenElement) {
      lbFullApi = false;
      document.exitFullscreen().catch(() => {});
    }
    // The frame changed size: start the zoom over at the new fit.
    requestAnimationFrame(() => { fitFull(); zm.s = 1; zm.x = zm.y = 0; zoomApply(false); });
  }
  // Full screen: the picture fits whatever room the header and footer leave, however they wrap.
  function fitFull() {
    if (!lightbox.classList.contains("is-full")) return;
    const b = $("#lbBody");
    lightbox.style.setProperty("--lb-fit-w", b.clientWidth + "px");
    lightbox.style.setProperty("--lb-fit-h", b.clientHeight + "px");
  }
  addEventListener("resize", () => { if (lightbox.open && lightbox.classList.contains("is-full")) { fitFull(); zoomApply(false); } });
  function paintFullBtn() {
    const on = lightbox.classList.contains("is-full");
    const b = $("#lbFull");
    b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", on ? t("fullExit") : t("fullEnter"));
    b.title = on ? t("fullExit") : t("fullEnter");
  }
  $("#lbFull").addEventListener("click", () => setFull(!lightbox.classList.contains("is-full")));
  // Esc in the browser's full screen leaves it; the picture leaves with it.
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && lbFullApi) { lbFullApi = false; setFull(false); } });
  $("#lbZoomIn").addEventListener("click", () => zoomMid(1.6));
  $("#lbZoomOut").addEventListener("click", () => zoomMid(1 / 1.6));
  $("#lbZoomPct").addEventListener("click", () => { zm.s = 1; zm.x = zm.y = 0; zoomApply(true); });
  function lbStep(d) {
    const run = lbRun();
    if (!run) return;
    const next = lb.i + d;
    if (next < 0 || next >= run.previews.length) return;
    lb.i = next;
    paintLightbox();
  }
  $("#lbPrev").addEventListener("click", () => lbStep(-1));
  $("#lbNext").addEventListener("click", () => lbStep(1));
  $("#lbClose").addEventListener("click", closeLightbox);
  for (const b of $$("#lbModes button")) b.addEventListener("click", () => { lb.mode = b.dataset.mode; paintLightbox(); });
  lightbox.addEventListener("cancel", (ev) => { ev.preventDefault(); closeLightbox(); });
  lightbox.addEventListener("click", (ev) => { if (ev.target === lightbox) closeLightbox(); });
  lightbox.addEventListener("keydown", (ev) => {
    if (ev.target.closest && ev.target.closest("input")) return;
    // Cmd/Ctrl+F, Ctrl+0 and Ctrl+± belong to the browser.
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === "f" || ev.key === "F") { ev.preventDefault(); setFull(!lightbox.classList.contains("is-full")); }
    else if (ev.key === "+" || ev.key === "=") { ev.preventDefault(); zoomMid(1.6); }
    else if (ev.key === "-") { ev.preventDefault(); zoomMid(1 / 1.6); }
    else if (ev.key === "0") { ev.preventDefault(); zm.s = 1; zm.x = zm.y = 0; zoomApply(true); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); lbStep(-1); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); lbStep(1); }
  });

  // ---------- agent steps as cards ----------
  // Every step of a live agent run becomes a read-only card: in progress → In progress (or Test when it is a
  // test/verify step), the next queued → Up Next, later ones → Todo, failed → Pending. A finished run becomes one
  // row in Done; a failed run or one gone quiet stays in Pending.
  const agentTpl = $("#agentCardTpl");
  const agentEls = new Map();
  const AG_NEXT = 2, AG_LATER = 3, AG_DONE = 3;
  const AG_RUNS_KEPT = 12;   // finished runs shown in Done (newest first); the rest live in the Agents tab

  function agentCards(filtered = true) {
    const out = Object.fromEntries(COLS.map((c) => [c, []]));
    if (!runs.enabled || !runs.loaded) return out;
    const now = Date.now();
    const shown = (r) => !runs.hidden.has(r.id) && (!filtered || pfRun(r));
    const live = runs.list.filter((r) => isLive(r, now) && shown(r)).sort((a, b) => b.updatedAt - a.updatedAt);
    for (const run of live) {
      // One card per running or failed step, or else one for the first queued step, in each chain; the
      // chain's later queued steps sit behind that card as a stack.
      for (const ch of agentChains(run)) {
        for (const i of chainHeads(run, ch)) {
          const step = run.steps[i];
          const lane = agentCol(step, 0, false);
          if (!lane || lane === "done") continue;
          const head = { id: `ag|${run.id}|${i}`, run, step, index: i, agent: step.agent || run.agent, lane, chain: chainInfo(run, ch, i), subs: [] };
          head.subs = head.chain.later.map((j) => ({ id: `ag|${run.id}|${j}`, run, step: run.steps[j], index: j, agent: run.steps[j].agent || run.agent, lane, chain: null, sub: subOf(run, ch, j) })).filter((x) => x.sub);
          out[lane].push(head);
        }
      }
    }
    // A group whose run has ended or gone quiet is no longer kept open.
    const gone = [...stackOpen].filter((k) => !runs.list.some((r) => r.id === k.slice(0, k.indexOf("|")) && isLive(r, now)));
    if (gone.length) { for (const k of gone) stackOpen.delete(k); ls.set(STACK_KEY, JSON.stringify([...stackOpen].slice(-200))); }
    const cutoff = startOfDay(now) - (DONE_WINDOW_DAYS - 1) * DAY;
    const ended = runs.list
      .filter((r) => shown(r) && r.status !== "planned" && (r.status !== "running" || isStale(r, now)))
      .filter((r) => endedAt(r) >= cutoff)
      .sort((a, b) => endedAt(b) - endedAt(a))
      .slice(0, AG_RUNS_KEPT);
    for (const run of ended) {
      const c = runCard(run);
      out[c.lane].push(c);
    }
    return out;
  }
  // Steps with the same `group` run one after another in array order; an empty group is one chain, and
  // different chains run in parallel.
  function agentChains(run) {
    const by = new Map();
    run.steps.forEach((s, i) => { const k = s.group || ""; if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
    return [...by].map(([key, idx]) => ({ key, idx }));
  }
  const isOpenStep = (run, i) => !["done", "skipped"].includes(run.steps[i].status);
  // The steps of a chain that show as cards: all that run or failed, else the first queued one.
  function chainHeads(run, ch) {
    const open = ch.idx.filter((i) => isOpenStep(run, i));
    const act = open.filter((i) => ["running", "failed"].includes(run.steps[i].status));
    return act.length ? act : open.slice(0, 1);
  }
  // The card that carries a chain's queued steps: the step under way (the latest, if several), else the latest
  // failed one, else the first queued step itself. A failed step never takes the queue from one that runs.
  function chainOwner(run, ch) {
    const heads = chainHeads(run, ch);
    const running = heads.filter((i) => run.steps[i].status === "running");
    return (running.length ? running : heads).at(-1);
  }
  // Where a card sits in its chain; the card that owns the chain's queue also carries the queued steps after it.
  function chainInfo(run, ch, i) {
    const owner = chainOwner(run, ch) === i;
    const later = owner ? ch.idx.filter((j) => j > i && run.steps[j].status === "queued") : [];
    return { key: ch.key, pos: ch.idx.indexOf(i) + 1, total: ch.idx.length, later, pos2: later.map((j) => ch.idx.indexOf(j) + 1), stack: run.id + "|" + ch.key };
  }
  const stackOpen = new Set((() => { try { const v = JSON.parse(ls.get(STACK_KEY, "[]")); return Array.isArray(v) ? v : []; } catch (e) { return []; } })());
  // When a stack is open, its later steps are cards of their own in the same lane: `sub` says which one it is,
  // what it waits for, and where the chain's first card is.
  function subOf(run, ch, i) {
    const owner = chainOwner(run, ch);
    if (owner == null || owner === i || !stackOpen.has(run.id + "|" + ch.key)) return null;
    const later = ch.idx.filter((j) => j > owner && run.steps[j].status === "queued");
    const k = later.indexOf(i);
    if (k < 0) return null;
    return { k: k + 1, prev: run.steps[k === 0 ? owner : later[k - 1]].label, last: k === later.length - 1, stack: run.id + "|" + ch.key, head: `ag|${run.id}|${owner}` };
  }
  // Folding tucks each later step under the first card and shrinks it into its peek layer while the cards below
  // close up in step; opening pulls them back out of the layers. `instant` folds with no motion; `refocus` puts
  // focus back on the first card's chip once the stack has turned.
  // Each peek layer sits STK_STEP below the one before and STK_INSET narrower on each side, and a folded card keeps
  // layers × STK_STEP + STK_PAD of room under it (as .stk-peek and .has-stack do).
  const STK_STEP = 9, STK_INSET = 10, STK_PAD = 6, STK_MS = 460, STK_LAG = 30, STK_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
  // One peek per waiting step, up to three.
  const stkLayers = (n) => Math.max(1, Math.min(3, n));
  // The transform that lays a later step over peek layer k behind the first card (`hr`), anchored at its bottom.
  function peekTransform(n, k, hr, layers) {
    const r = n.getBoundingClientRect();
    const d = Math.min(k, layers);
    const sx = Math.max(0.5, (r.width - 2 * STK_INSET * d) / r.width);
    const sy = Math.min(1, Math.max(12, hr.height - 8) / r.height);
    return `translateY(${(hr.bottom + d * STK_STEP - r.bottom).toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  }
  // A peek layer's colour, read off a throwaway peek, so a folding step can take it on as it lands.
  function peekBg(head, k) {
    const p = el("i", "stk-peek p" + k);
    head.append(p);
    const bg = getComputedStyle(p).backgroundColor;
    p.remove();
    return bg;
  }
  // The folds under way, by stack, each with the way to land it at once. A render lands them all first, so
  // whatever asked for the render sees the stacks settled.
  const foldLand = new Map();
  state.landFolds = () => { for (const land of [...foldLand.values()]) land(); };
  function toggleStack(headId, stack, { instant = false, refocus = false } = {}) {
    const opening = !stackOpen.has(stack);
    if (!opening && foldLand.has(stack)) { if (instant) foldLand.get(stack)(); return; }
    const subs = () => $$(".card.is-sub").filter((n) => n.dataset.stack === stack && !n.dataset.leaving);
    const apply = () => {
      if (opening) stackOpen.add(stack); else stackOpen.delete(stack);
      ls.set(STACK_KEY, JSON.stringify([...stackOpen].slice(-200)));
      render({ animate: true });
      const chip = refocus && agentEls.get(headId) && $(".stk-chip", agentEls.get(headId));
      if (chip) chip.focus({ preventScroll: true });
      const head = agentEls.get(headId), list = subs();
      if (!opening || !motion() || !head || !list.length) return;
      const hr = head.getBoundingClientRect(), layers = stkLayers(list.length);
      if (!hr.width) return;
      // The first card stays on top and each later step slides under the one before it, as the layers lie.
      head.style.zIndex = String(list.length + 1);
      const anims = list.map((n, i) => {
        for (const a of n.getAnimations()) if (a.id === "enter") a.cancel();
        Object.assign(n.style, { zIndex: String(list.length - i), transformOrigin: "50% 100%" });
        for (const c of n.children) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: STK_MS * 0.5, delay: i * STK_LAG + STK_MS * 0.12, easing: "ease-out", fill: "backwards" });
        return n.animate([{ transform: peekTransform(n, i + 1, hr, layers) }, { transform: "none" }], { duration: STK_MS, delay: i * STK_LAG, easing: STK_EASE, fill: "backwards", id: "stack" }).finished;
      });
      Promise.allSettled(anims).then(() => {
        // A fold that started meanwhile owns these styles now.
        if (foldLand.has(stack) || !stackOpen.has(stack)) return;
        head.style.zIndex = "";
        for (const n of list) Object.assign(n.style, { zIndex: "", transformOrigin: "" });
      });
    };
    const head = agentEls.get(headId);
    const list = subs();
    if (opening || instant || !motion() || !head || !list.length) { apply(); return; }
    // An opening still under way stops first, so everything is measured where it really sits; a stack nobody
    // can see (another view or tab) folds at once.
    for (const n of [head, ...list]) for (const a of n.getAnimations({ subtree: true })) a.cancel();
    const hr = head.getBoundingClientRect(), layers = stkLayers(list.length);
    if (!hr.width) { apply(); return; }
    // Take the later steps out of the flow where they stand, and hold their room as the first card's margin, so
    // the margin can shrink to the peeks' room while they fold and the cards below rise with it.
    const r0 = list.map((n) => n.getBoundingClientRect());
    const off = list.map((n) => [n.offsetTop, n.offsetLeft]);
    const bgs = list.map((n, i) => [getComputedStyle(n).backgroundColor, peekBg(head, Math.min(i + 1, layers))]);
    const room = r0[r0.length - 1].bottom - hr.bottom, end = layers * STK_STEP + STK_PAD;
    head.classList.remove("is-stack-open");
    head.style.zIndex = String(list.length + 1);
    head.style.marginBottom = room + "px";
    list.forEach((n, i) => Object.assign(n.style, { position: "absolute", top: off[i][0] + "px", left: off[i][1] + "px", width: r0[i].width + "px", margin: "0", zIndex: String(list.length - i), transformOrigin: "50% 100%" }));
    list.forEach((n, i) => {
      const r1 = n.getBoundingClientRect();
      n.style.top = off[i][0] + r0[i].top - r1.top + "px";
      n.style.left = off[i][1] + r0[i].left - r1.left + "px";
    });
    const last = list.length - 1;
    const anims = list.map((n, i) => {
      for (const c of n.children) c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: STK_MS * 0.4, easing: "ease-out", fill: "forwards" });
      return n.animate([{ transform: "none", backgroundColor: bgs[i][0] }, { transform: peekTransform(n, i + 1, hr, layers), borderRadius: "2px 2px 10px 10px", backgroundColor: bgs[i][1] }], { duration: STK_MS, delay: (last - i) * STK_LAG, easing: STK_EASE, fill: "forwards", id: "stack" });
    });
    anims.push(head.animate([{ marginBottom: room + "px" }, { marginBottom: end + "px" }], { duration: STK_MS + last * STK_LAG, easing: STK_EASE, fill: "forwards", id: "stack" }));
    // Landing swaps the folded steps for the real peeks. The first card holds the landed room as its own margin
    // while the render measures, then hands it to .has-stack. A hidden tab may never finish the animations, so a
    // timer lands the fold too, whichever comes first.
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      foldLand.delete(stack);
      for (const n of list) { n.remove(); agentEls.delete(n.dataset.id); }
      for (const a of anims) a.cancel();
      head.style.marginBottom = end + "px";
      apply();
      head.style.marginBottom = "";
      head.style.zIndex = "";
    };
    foldLand.set(stack, land);
    Promise.allSettled(anims.map((a) => a.finished)).then(land);
    setTimeout(land, STK_MS + last * STK_LAG + 400);
  }
  // A press anywhere outside an open group's cards folds it back; a press that opens another group folds the
  // open one at once, so the two do not animate over each other.
  document.addEventListener("click", (ev) => {
    const hit = ev.target instanceof Element ? ev.target : null;
    if (!hit || !stackOpen.size) return;
    const own = hit.closest(".card.is-agent:not([data-leaving])");
    const keep = own && (own.dataset.stack || own.dataset.stackHead);
    const instant = !!hit.closest(".stk-chip, .stk-peek");
    for (const s of [...stackOpen]) {
      if (s === keep) continue;
      const head = $$(".card[data-stack-head]").find((n) => n.dataset.stackHead === s && !n.dataset.leaving);
      if (head) toggleStack(head.dataset.id, s, { instant });
    }
  }, true);
  function runCard(run) {
    const stale = run.status === "running";
    const lane = stale || run.status === "failed" ? "pending" : "done";
    return { id: `agr|${run.id}`, run, step: null, kind: "run", stale, agent: run.agent, lane };
  }
  const TESTY = /\b(test|tests|testing|verify|verification|check|review|qa)\b|ทดสอบ|ตรวจ/i;
  function agentCol(step, queuedBefore, keepDone) {
    if (step.status === "running") return TESTY.test(step.label) ? "test" : "doing";
    if (step.status === "failed") return "pending";
    if (step.status === "queued") return queuedBefore < AG_NEXT ? "next" : queuedBefore < AG_NEXT + AG_LATER ? "todo" : "";
    return keepDone ? "done" : "";
  }
  function findAgentCard(id) {
    const [kind, runId, idx] = id.split("|");
    const run = runs.list.find((r) => r.id === runId);
    if (kind === "agr") return run ? runCard(run) : null;
    const step = run && run.steps[Number(idx)];
    if (!step) return null;
    const queuedBefore = run.steps.slice(0, Number(idx)).filter((s) => s.status === "queued").length;
    const lane = agentCol(step, queuedBefore, true) || "todo";
    const ch = agentChains(run).find((x) => x.idx.includes(Number(idx)));
    return { id, run, step, index: Number(idx), agent: step.agent || run.agent, lane, chain: ch ? chainInfo(run, ch, Number(idx)) : null, sub: ch ? subOf(run, ch, Number(idx)) : null };
  }

  function agentEl(id) {
    let node = agentEls.get(id);
    if (node && !node.dataset.leaving) return node;
    if (node) node.remove();
    node = agentTpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = id;
    node.dataset.flip = "";
    const open = () => {
      // A card opens in place to its last steps (its Open button goes to the run); a Done row goes straight there.
      if (!node.closest(".rows")) { toggleExpand(id); return; }
      showAgents(id.split("|")[1]);
    };
    // A press on the open part folds the card again, unless it lands on a control or ends a text selection.
    node.addEventListener("click", (ev) => {
      if (ev.target.closest(".card-thumb, .stk-chip, .stk-peek, .stk-collapse, button, a, input")) return;
      if (ev.target.closest(".card-detail") && String(getSelection())) return;
      open();
    });
    node.addEventListener("keydown", (ev) => { if ((ev.key === "Enter" || ev.key === " ") && ev.target === node) { ev.preventDefault(); open(); } });
    // The stack's chip and later steps are not part of the card body: a tap there never opens the card or starts a drag.
    node.addEventListener("pointerdown", (ev) => { if (ev.target.closest(".stk-chip, .stk-peek, .stk-collapse")) ev.stopPropagation(); });
    node.addEventListener("touchstart", (ev) => { if (ev.target.closest(".stk-chip, .stk-peek, .stk-collapse")) ev.stopPropagation(); }, { passive: true });
    agentEls.set(id, node);
    return node;
  }

  function paintAgentDetail(node, c) {
    let d = $(".card-detail", node);
    if (!(state.expanded.has(c.id) && !node.closest(".rows"))) { if (d) d.remove(); return; }
    if (!d) { d = el("div", "card-detail"); node.append(d); }
    const run = c.run;
    const now = Date.now();
    const tl = timeline(run, now);
    // As the Agent Inbox opens a card: the model, the last few steps on a rail, the newest one lit, then Open.
    const lastIdx = run.steps.map((s, i) => i).filter((i) => run.steps[i].status !== "queued").slice(-4);
    const ul = el("ol", "cd-steps");
    for (const i of lastIdx) {
      const s = run.steps[i];
      const li = el("li", s.status === "running" ? "is-now" : "");
      li.dataset.s = s.status;
      li.append(el("span", "", s.label), el("time", "t", tl[i] ? (s.status === "running" ? t("justNow") : ago(tl[i].end, now)) : ""));
      ul.append(li);
    }
    const model = c.kind === "run" ? run.model : c.step.model || run.model;
    const effort = c.kind === "run" ? run.effort : c.step.effort || run.effort;
    const who = [modelInfo(model).name, effort].filter(Boolean).join(" · ");
    const acts = el("div", "cd-acts");
    const asks = c.kind !== "run" && c.step.status === "running" && needsYou(run, now);
    const open = el("button", "cd-btn" + (asks || run.status === "failed" ? " is-primary" : ""), t("cdOpenRun"));
    open.type = "button";
    open.addEventListener("click", (ev) => { ev.stopPropagation(); showAgents(run.id, c.kind === "run" ? undefined : c.index); });
    acts.append(open);
    d.replaceChildren(el("p", "cd-agent", who || run.title || t("untitled")), ul, acts);
  }

  function paintRunCard(node, c) {
    const run = c.run;
    const total = run.steps.length;
    const finished = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    const icon = c.stale ? "queued" : run.status === "done" ? "done" : run.status === "failed" ? "failed" : "skipped";
    const name = c.stale ? t("runStale") : STR[lang].runStatus[run.status];
    node.dataset.status = icon;
    node.classList.toggle("is-done", run.status === "done");
    node.style.setProperty("--h", agentHue(c.agent));
    setText($(".text span", node), run.title || t("untitled"));
    paintBadge($(".card-agent", node), c.agent);
    paintModel($(".card-model", node), run.model, run.effort, true);
    paintLogos($(".card-foot", node), runTools(run, 3));
    node.title = run.summary || run.title || "";
    const thumb = $(".card-thumb", node);
    const pv = run.previews[0];
    thumb.hidden = !pv;
    if (pv) {
      pvImg($(".pv-img", thumb), pv);
      thumb.setAttribute("aria-label", t("previewOpen", pv.title || run.title || t("untitled")));
      thumb.onclick = (ev) => { ev.stopPropagation(); openLightbox(run.id, 0); };
      thumb.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") ev.stopPropagation(); };
    }
    const chip = $(".chip", node);
    chip.className = run.status === "failed" ? "chip p-red" : c.stale ? "chip p-amber" : run.status === "done" ? "chip p-green" : "chip";
    setText(chip, run.status === "done" ? t("agentRunSteps", finished, total) : name);
    // The description line says what the run came to, as the Agent Inbox does; then when.
    const tag = $(".tag", node);
    setText(tag, [run.summary || run.now, ago(endedAt(run))].filter(Boolean).join(" · "));
    tag.hidden = false;
    node.setAttribute("aria-label", t("agentCardAria", run.title || t("untitled"), c.agent, name, t("agentRunSteps", finished, total)));
    node.toggleAttribute("data-expanded", state.expanded.has(c.id));
    paintAgentDetail(node, c);
  }

  function paintAgentCard(node, c) {
    if (c.kind === "run") { paintRunCard(node, c); return; }
    $(".card-thumb", node).hidden = true;
    const st = c.step.status;
    // A step that asks you something reads as waiting on you, as the Agent Inbox shows it.
    const asks = st === "running" ? stepAsks(c.run, c.step, Date.now()) : "";
    const name = asks ? t("needsYou") : STR[lang].stepStatus[st];
    node.dataset.status = asks ? "wait" : st;
    node.classList.toggle("is-done", st === "done" || st === "skipped");
    node.style.setProperty("--h", agentHue(c.agent));
    setText($(".text span", node), c.step.label);
    paintBadge($(".card-agent", node), c.agent);
    paintModel($(".card-model", node), c.step.model || c.run.model, c.step.effort || c.run.effort, true);
    paintLogos($(".card-foot", node), stepTools(c.run, c.step, 3));
    const tag = $(".tag", node);
    setText(tag, c.run.title || t("untitled"));
    tag.title = c.run.title || "";
    tag.hidden = false;
    node.title = c.run.title || "";
    const chip = $(".chip", node);
    chip.className = st === "running" ? "chip p-blue" : st === "failed" ? "chip p-red" : st === "done" ? "chip p-green" : "chip";
    const now = Date.now();
    const hs = health(c.run, now);
    const tm = stepTimer(c.step, hs, now);
    node.dataset.h = st === "running" && hs ? hs.h : "";
    if (asks) {
      chip.className = "chip p-amber";
      setText(chip, name + (tm ? " · " + tm.text : ""));
      chip.title = asks;
    } else if (tm && hs && hs.h !== "ok") {
      chip.className = "chip " + (hs.h === "slow" ? "p-amber" : "p-red") + " h-" + hs.h;
      setText(chip, healthLabel(hs, now)[0]);
      chip.title = healthLabel(hs, now)[1];
    } else {
      setText(chip, name + (tm ? " · " + tm.text : ""));
      chip.title = "";
    }
    node.setAttribute("aria-label", t("agentCardAria", c.step.label, c.agent, name, c.run.title || t("untitled")));
    node.toggleAttribute("data-expanded", state.expanded.has(c.id));
    paintStack(node, c);
    paintAgentDetail(node, c);
  }

  // A chain of steps that run in turn: its position on the card, peek edges behind it, and a chip that
  // spreads the later steps out below as small faded cards.
  const CHEV = (up) => `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${up ? "M3 7.5l3-3 3 3" : "M3 4.5l3 3 3-3"}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function paintStack(node, c) {
    const ch = c.chain, sub = c.sub;
    const n = ch ? ch.later.length : 0;
    const open = n > 0 && stackOpen.has(ch.stack);
    node.classList.toggle("is-sub", !!sub);
    node.classList.toggle("is-sub-last", !!(sub && sub.last));
    node.classList.toggle("is-stack-open", open);
    if (sub) node.dataset.stack = sub.stack; else delete node.dataset.stack;
    if (open) node.dataset.stackHead = ch.stack; else delete node.dataset.stackHead;
    const sig = sub ? [lang, c.id, "sub", sub.k, sub.prev, sub.last].join("|") : n > 0 ? [lang, c.id, n, open].join("|") : "";
    if (node.dataset.stk === sig) return;
    node.dataset.stk = sig;
    for (const e of $$(".stk-peek, .stk-row, .stk-collapse", node)) e.remove();
    const layers = stkLayers(n);
    node.classList.toggle("has-stack", n > 0 && !open);
    node.style.setProperty("--peeks", String(layers));
    if (!sig) return;
    const row = el("div", "stk-row");
    const toggle = (ev, id, stack) => { ev.stopPropagation(); ev.preventDefault(); toggleStack(id, stack, { refocus: node.contains(document.activeElement) }); };
    if (sub) {
      // A later step is a slim row joined under the first card: its place in line (what it waits for on hover),
      // and on the last one the bar that folds the group back into a stack.
      const pos = el("span", "stk-pos is-next", t("stackNext", sub.k));
      pos.title = t("stackAfter", sub.prev);
      row.append(pos);
      node.append(row);
      if (sub.last) {
        const b = el("button", "stk-collapse");
        b.type = "button";
        b.insertAdjacentHTML("beforeend", CHEV(true));
        b.append(el("span", "", t("stackFold")));
        b.addEventListener("click", (ev) => { ev.stopPropagation(); ev.preventDefault(); toggleStack(sub.head, sub.stack, { refocus: document.activeElement === b }); });
        b.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        node.append(b);
      }
      return;
    }
    if (!open) {
      // The edges behind the card are buttons too: a tap spreads the stack out, as the chip does.
      for (let k = 1; k <= layers; k++) {
        const p = el("button", "stk-peek p" + k);
        p.type = "button";
        if (k === 1) p.setAttribute("aria-label", t("stackShow", n));
        else { p.tabIndex = -1; p.setAttribute("aria-hidden", "true"); }
        p.addEventListener("click", (ev) => toggle(ev, c.id, ch.stack));
        p.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        node.append(p);
      }
    }
    row.append(el("span", "stk-pos", t("stackNow")));
    const b = el("button", "stk-chip");
    b.type = "button";
    b.setAttribute("aria-expanded", String(open));
    b.insertAdjacentHTML("beforeend", CHEV(false));
    b.append(el("span", "", open ? t("stackLess", n) : t("stackMore", n)));
    b.addEventListener("click", (ev) => toggle(ev, c.id, ch.stack));
    b.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    b.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") ev.stopPropagation(); });
    row.append(b);
    node.append(row);
  }

  function placeRuns(box, list, now) {
    list.forEach((run, i) => {
      const node = runEl(run);
      paintRun(node, run, now);
      const ref = [...box.children].filter((c) => !c.dataset.leaving)[i];
      if (ref !== node) box.insertBefore(node, ref || null);
    });
  }

  // Everything the Agents tab and the header show about runs, then the view that is open.
  function renderRuns({ animate = true } = {}) {
    if (!runs.enabled) return;
    const now = Date.now();
    renderPlan();
    const all = runs.list.filter((r) => !runs.hidden.has(r.id) && r.status !== "planned");
    const list = all.filter(pfRun);
    const running = list.filter((r) => isLive(r, now)).sort((a, b) => b.startedAt - a.startedAt);
    const stale = list.filter((r) => isStale(r, now)).sort((a, b) => b.updatedAt - a.updatedAt);
    const ended = list.filter((r) => r.status !== "running").sort((a, b) => endedAt(b) - endedAt(a));
    const finished = ended.slice(0, MAX_FINISHED);
    const live = running.length;

    // The strip and the pill follow the filter; the one-time toast still covers every project.
    const flaggedAll = all.filter((r) => isLive(r, now)).map((r) => ({ r, hs: health(r, now) }))
      .filter((x) => x.hs && (x.hs.h === "stuck" || x.hs.h === "loop"));
    const flagged = flaggedAll.filter((x) => pfRun(x.r));
    const alerts = flagged.length;
    tabSeg.setCount("agents", live + stale.length || null, alerts ? "is-alert" : live ? "is-live" : stale.length ? "is-alert" : "");
    renderAlerts(flagged, now, flaggedAll);
    const pill = $("#agentPill");
    pill.hidden = live === 0;
    pill.classList.toggle("is-alert", alerts > 0);
    setLoaderText($("#agentPillText"), alerts ? t("pillAlert", alerts) : t("agentPill", live));
    // Stats card: how many run, how many went quiet, how many ran today.
    const today0 = startOfDay(now);
    const todayRuns = list.filter((r) => endedAt(r) >= today0 || isLive(r, now)).length;
    const statBtn = $("#agentStat");
    statBtn.classList.toggle("is-flat", live === 0);
    statBtn.classList.toggle("is-alert", alerts > 0);
    $(".rays", statBtn).classList.toggle("is-still", live === 0);
    setLoaderText($("#agentStatText"), live ? (alerts ? t("pillAlert", alerts) : t("agentPill", live)) : t("agentsIdle"));
    setText($("#agentsNote"), t("agentsNote", todayRuns, stale.length));

    if (agView === "runs") renderRunsList({ running, stale, finished, ended, list, all, now, animate });
    else renderAgView();
    renderFilter();
  }

  function renderRunsList({ running, stale, finished, ended, list, all, now, animate }) {
    const showing = tab === "agents" && animate && motion();
    const first = new Map();
    if (showing) for (const node of runs.els.values()) if (node.isConnected && !node.dataset.leaving) first.set(node, node.getBoundingClientRect());

    placeRuns($("#runsRunning"), running, now);
    placeRuns($("#runsStale"), stale, now);
    placeRuns($("#runsFinished"), finished, now);
    const shownIds = new Set(running.concat(stale, finished).map((r) => r.id));
    for (const [id, node] of runs.els) {
      if (shownIds.has(id)) continue;
      runs.els.delete(id);
      exitCard(node);
    }

    const empty = $("#agentsEmpty");
    empty.hidden = runs.loaded && list.length > 0;
    setText(empty, !runs.loaded ? t("agentsLoading") : pfOn() && all.length ? t("pfNoRuns") : t("agentsEmpty"));
    $("#runningHead").hidden = list.length === 0;
    setText($("#runningN"), running.length ? String(running.length) : "");
    $("#runsNone").hidden = running.length > 0 || list.length === 0;
    $("#staleHead").hidden = stale.length === 0;
    setText($("#staleN"), String(stale.length));
    $("#finishedHead").hidden = finished.length === 0;
    setText($("#finishedN"), String(ended.length));
    $("#clearRuns").hidden = state.readOnly;
    const older = $("#runsOlder");
    older.hidden = ended.length <= MAX_FINISHED;
    setText(older, ended.length > MAX_FINISHED ? t("runsOlder", ended.length - MAX_FINISHED) : "");

    if (!showing) return;
    for (const node of runs.els.values()) {
      if (!node.isConnected) continue;
      const f = first.get(node);
      if (!f) { rowIn(node); continue; }
      for (const a of node.getAnimations()) a.cancel();
      const r = node.getBoundingClientRect();
      const dx = f.left - r.left, dy = f.top - r.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 460, easing: EASE });
    }
  }

  const flaggedSeen = new Map();
  let alertsPrimed = false;
  function renderAlerts(flagged, now, flaggedAll = flagged) {
    const box = $("#alerts");
    box.hidden = flagged.length === 0;
    setText($("#alertsTitle"), t("alertsTitle", flagged.length));
    $("#alertsList").replaceChildren(...flagged.map(({ r, hs }) => {
      const li = document.createElement("li");
      const span = el("span", "", troubleText(r, hs, now));
      const b = el("button", "link-btn", t("alertOpen"));
      b.type = "button";
      b.addEventListener("click", () => showAgents(r.id));
      li.append(span, b);
      return li;
    }));
    // Tell the viewer once when a run turns red (or its retry count climbs).
    for (const { r, hs } of flaggedAll) {
      const key = hs.h + ":" + hs.tries;
      const prev = flaggedSeen.get(r.id);
      // Runs already red when the page opens are listed above, not toasted.
      if (alertsPrimed && prev !== key) {
        toast(troubleText(r, hs, now), { action: t("alertOpen"), onAction: () => showAgents(r.id), warn: true });
        sfx.play("dup");
      }
      flaggedSeen.set(r.id, key);
    }
    for (const id of [...flaggedSeen.keys()]) if (!flaggedAll.some((x) => x.r.id === id)) flaggedSeen.delete(id);
    if (runs.loaded) alertsPrimed = true;
  }

  function runWriteFailed(e) {
    const code = errCode(e);
    if (code === "not_granted" || code === "revoked") { setReadOnly(true); toast(t("toastReadOnly"), { warn: true }); }
    else if (code === "quota_exceeded") toast(t("toastQuota"), { warn: true });
    else toast(t("toastFailed"), { warn: true });
  }
  // Removed runs stay hidden until the snapshot drops them, and Undo writes them back.
  function removeRuns(ids, message) {
    if (state.readOnly || !runs.store || !ids.length) return;
    const saved = ids.filter((id) => runs.raw.has(id)).map((id) => [id, runs.raw.get(id)]);
    for (const id of ids) {
      runs.hidden.add(id);
      runs.store.remove(id).catch((e) => { runs.hidden.delete(id); runWriteFailed(e); renderRuns(); });
    }
    renderRuns();
    render();
    offerUndo(message, () => {
      for (const [id, data] of saved) {
        runs.hidden.delete(id);
        runs.store.set(id, data).catch(runWriteFailed);
      }
      renderRuns();
      render();
    });
  }
  $("#clearRuns").addEventListener("click", () => {
    const ids = runs.list.filter((r) => r.status !== "running" && r.status !== "planned" && !runs.hidden.has(r.id) && pfRun(r)).map((r) => r.id);
    removeRuns(ids, t("toastRunsCleared", ids.length));
  });

  // The thinking loader's label rolls up and blurs out while the next one rolls in, and the pill glides to its width.
  function setLoaderText(span, text) {
    if (span.textContent === text) return;
    const box = span.parentElement;
    if (!span.textContent || !motion() || !box.offsetWidth) { span.textContent = text; return; }
    const from = box.offsetWidth;
    const old = span.cloneNode(true);
    old.removeAttribute("id");
    old.className = "out";
    span.textContent = text;
    span.className = "in";
    box.append(old);
    const to = span.offsetWidth;
    box.style.width = from + "px"; void box.offsetWidth; box.style.width = to + "px";
    setTimeout(() => old.remove(), 330);
    setTimeout(() => { box.style.width = ""; span.className = ""; }, 480);
  }
