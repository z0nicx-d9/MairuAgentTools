
  // ---------- when each step ran ----------
  // Agents write a start time on most steps; the ones without get their share of the gap between the times that are
  // known, and are marked estimated. A running step reaches "now" while its run is live.
  function timeline(run, now = Date.now()) {
    const steps = run.steps;
    const out = new Array(steps.length).fill(null);
    const idx = steps.map((s, i) => i).filter((i) => steps[i].status !== "queued");
    if (!idx.length) return out;
    const live = isLive(run, now);
    const t0 = run.startedAt || steps[idx[0]].startedAt || run.updatedAt || now;
    const t1 = live ? now : Math.max(run.finishedAt || run.updatedAt || now, t0);
    const m = idx.length;
    const b = new Array(m + 1).fill(null);
    for (let k = 0; k < m; k++) { const s = steps[idx[k]].startedAt; if (s) b[k] = s; }
    if (b[0] == null) b[0] = t0;
    b[m] = Math.max(t1, b[0]);
    let prev = 0;
    for (let k = 1; k <= m; k++) {
      if (b[k] == null) continue;
      for (let j = prev + 1; j < k; j++) b[j] = b[prev] + ((b[k] - b[prev]) * (j - prev)) / (k - prev);
      prev = k;
    }
    for (let k = 1; k <= m; k++) if (b[k] < b[k - 1]) b[k] = b[k - 1];
    for (let k = 0; k < m; k++) {
      const s = steps[idx[k]];
      let end = b[k + 1];
      if (s.status === "running") end = live ? now : t1;
      out[idx[k]] = { start: b[k], end: Math.max(end, b[k]), est: !s.startedAt };
    }
    return out;
  }
  // ---------- Replay: play an agent view back as it happened ----------
  // Runs are rebuilt as they stood at the replay time: steps not started yet are queued, the step under way runs,
  // and whatever was written later (notes, replies, summaries, retries) is left out.
  const RP = { on: false, view: "", t: 0, from: 0, to: 0, playing: false, speed: 1, span: ls.get(RP_KEY) || "2h", timer: 0, last: 0, pool: [], memo: null, prev: null, sig: "", bar: null };
  const RP_SECONDS = 24;
  const vnow = () => (RP.on ? RP.t : Date.now());
  const runStart = (r) => r.startedAt || (r.steps.find((s) => s.startedAt) || {}).startedAt || 0;
  function runAt(r, T, real) {
    const t0 = runStart(r);
    if (!t0 || t0 > T) return null;
    if (r.status !== "running" && endedAt(r) <= T) return r;
    const tl = timeline(r, real);
    const steps = r.steps.map((s, i) => {
      const sp = tl[i];
      const tries = s.tries.filter((x) => x.at <= T);
      if (!sp || sp.start > T) return { ...s, status: "queued", startedAt: 0, note: "", error: "", attempts: 0, tries: [] };
      if (sp.end > T || s.status === "running") return { ...s, status: "running", startedAt: s.startedAt || sp.start, note: "", error: tries.length ? s.error : "", attempts: tries.length + 1, tries };
      return { ...s, tries };
    });
    const c = r.control && r.control.at <= T ? (r.control.ackAt > T ? { ...r.control, ackAt: 0, reply: "" } : r.control) : null;
    return { ...r, steps, status: "running", updatedAt: Math.min(r.updatedAt, T), heartbeatAt: Math.min(r.heartbeatAt || 0, T), finishedAt: 0, summary: "", control: c, steer: (r.steer || []).filter((n) => n.at <= T) };
  }
  function rpRuns() {
    if (!RP.memo || RP.memo.t !== RP.t) {
      const real = Date.now();
      RP.memo = { t: RP.t, list: RP.pool.map((r) => runAt(r, RP.t, real)).filter(Boolean) };
    }
    return RP.memo.list;
  }
  const viewRuns = () => (RP.on ? rpRuns() : runs.list.filter((r) => !runs.hidden.has(r.id) && r.status !== "planned" && pfRun(r)));
  const runEnd = (r, now) => (isLive(r, now) ? now : endedAt(r));
  const ICON = {
    runs: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M3 8h10M3 12h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    lanes: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h6M5.5 8h8M2.5 11.5h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    tree: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="1.8" width="5" height="3.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="1.5" y="10.6" width="5" height="3.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="9.5" y="10.6" width="5" height="3.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 5.4v2.6M4 10.6V8h8v2.6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
    graph: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="4" r="1.8" fill="currentColor"/><circle cx="12.5" cy="4" r="1.8" fill="currentColor"/><circle cx="8" cy="12" r="1.8" fill="currentColor"/><path d="M4.8 5.2l2.4 5M11.2 5.2l-2.4 5" stroke="currentColor" stroke-width="1.3"/></svg>',
    trace: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3.5h7M4 7h8M7 10.5h7M3 14h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    queue: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    ledger: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="1.8" width="11" height="12.4" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5 5.5h6M5 8h6M5 10.5h3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    sparkle: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 1.6l1.25 3.6 3.6 1.25-3.6 1.25L7 11.3 5.75 7.7 2.15 6.45l3.6-1.25z" fill="currentColor"/><circle cx="12.6" cy="12.6" r="1.25" fill="currentColor" opacity=".75"/></svg>',
    arrow: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8M7 3l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    down: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 6.3l2.2 2.2 4.6-4.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 3.6V6l1.6 1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    alert: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="currentColor"/><path d="M6 3.4v3M6 8.3v.1" style="stroke:var(--vw-card)" stroke-width="1.5" stroke-linecap="round"/></svg>',
    warn: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.8l4.6 8H1.4z" fill="currentColor"/></svg>',
    undo: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.2 3.2L2 5.4l2.2 2.2M2.4 5.4h4.8a2.6 2.6 0 0 1 0 5.2H5.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // The frame every agent view shares: a bar on a darker tray, the view on a lighter card inside it.
  function frame(title, icon, sub, bare) {
    const f = el("section", "vf vf-" + agView + (bare ? " is-bare" : ""));
    const bar = el("div", "vf-bar");
    const h = el("h3", "vf-title");
    h.innerHTML = icon;
    h.append(el("span", "", title));
    bar.append(h);
    if (sub) { const s = el("span", "vf-sub", sub); s.title = sub; bar.append(s); }
    const left = el("div", "vf-left");
    const right = el("div", "vf-right");
    const act = el("div", "vf-act");
    if (RP.on) left.append(pill("rp", t("rpAt", stamp(RP.t, Date.now()))));
    if (!RP.on) act.append(rpButton());
    bar.append(left, right, act);
    const card = el("div", "vf-card");
    f.classList.toggle("is-replay", RP.on);
    f.append(bar, card);
    return { f, bar, left, right, card };
  }
  // The replay bar sits above the view and outlives its re-renders, so dragging the slider is never cut short.
  const RP_ICON = {
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.8 8z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3.2" width="2.8" height="9.6" rx="1" fill="currentColor"/><rect x="9.2" y="3.2" width="2.8" height="9.6" rx="1" fill="currentColor"/></svg>',
    again: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5M3 2.6v2.6h2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    replay: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.6 8a5.4 5.4 0 1 0 1.7-3.9M2.4 2.4v2.9h2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.8 5.9v4.2L10.2 8z" fill="currentColor"/></svg>',
  };
  const RP_SPEEDS = [0.25, 0.5, 1, 2, 4];
  function rpButton() {
    const b = el("button", "vf-btn rp-btn" + (RP.on ? " is-on" : ""));
    b.type = "button";
    b.innerHTML = RP.on ? ICON.x : RP_ICON.replay;
    b.append(el("span", "", RP.on ? t("rpLive") : t("rpBtn")));
    b.addEventListener("click", () => (RP.on ? rpStop() : rpStart()));
    return b;
  }
  function rpBuild() {
    if (RP.bar) return RP.bar;
    const bar = $("#rpBar");
    const play = el("button", "rp-play");
    play.type = "button";
    play.addEventListener("click", () => {
      if (RP.t >= RP.to) RP.t = RP.from;
      RP.playing = !RP.playing;
      RP.last = 0;
      paintRpBar();
    });
    const time = el("div", "rp-time");
    const now = el("b"), rel = el("small");
    time.append(now, rel);
    const range = document.createElement("input");
    range.type = "range";
    range.className = "rp-range";
    range.min = "0";
    range.max = "1000";
    range.addEventListener("input", () => {
      RP.playing = false;
      RP.t = RP.from + (Number(range.value) / 1000) * (RP.to - RP.from);
      RP.prev = null;
      rpPaint(false);
    });
    const speed = el("div", "rp-opts");
    for (const s of RP_SPEEDS) {
      const o = el("button", "", s + "×");
      o.type = "button";
      o.dataset.v = String(s);
      o.addEventListener("click", () => { RP.speed = s; paintRpBar(); });
      speed.append(o);
    }
    const span = el("div", "rp-opts");
    for (const w of Object.keys(WINDOWS)) {
      const o = el("button");
      o.type = "button";
      o.dataset.v = w;
      o.addEventListener("click", () => { RP.span = w; ls.set(RP_KEY, w); rpStart(); });
      span.append(o);
    }
    const x = el("button", "vf-btn rp-x");
    x.type = "button";
    x.addEventListener("click", rpStop);
    bar.replaceChildren(play, time, range, speed, span, x);
    RP.bar = { el: bar, play, now, rel, range, speed, span, x };
    return RP.bar;
  }
  function paintRpBar() {
    if (!RP.on) return;
    const b = rpBuild();
    const real = Date.now();
    const done = RP.t >= RP.to;
    b.play.innerHTML = RP.playing ? RP_ICON.pause : done ? RP_ICON.again : RP_ICON.play;
    b.play.setAttribute("aria-label", RP.playing ? t("rpPause") : t("rpPlay"));
    setText(b.now, stamp(RP.t, real));
    setText(b.rel, real - RP.t < 60000 ? t("nowTag") : "−" + fmtDur(real - RP.t));
    const p = RP.to > RP.from ? (RP.t - RP.from) / (RP.to - RP.from) : 1;
    if (document.activeElement !== b.range) b.range.value = String(Math.round(p * 1000));
    b.range.style.setProperty("--p", p.toFixed(4));
    b.range.setAttribute("aria-label", t("rpScrub"));
    b.range.setAttribute("aria-valuetext", stamp(RP.t, real));
    for (const o of b.speed.children) o.setAttribute("aria-pressed", String(Number(o.dataset.v) === RP.speed));
    b.speed.setAttribute("aria-label", t("rpSpeed"));
    b.span.hidden = RP.view === "trace";
    b.span.setAttribute("aria-label", t("rpSpan"));
    for (const o of b.span.children) { setText(o, t("win")[o.dataset.v]); o.setAttribute("aria-pressed", String(o.dataset.v === RP.span)); }
    b.x.innerHTML = ICON.x;
    b.x.append(el("span", "", t("rpLive")));
    for (const n of $$(".vf .pill-rp > span")) setText(n, t("rpAt", stamp(RP.t, real)));
  }
  function rpStart() {
    const real = Date.now();
    if (agView === "runs") return;
    if (agView === "trace") {
      const r = traceRun();
      if (!r) return;
      RP.from = runStart(r) || real;
      RP.to = Math.max(RP.from + 60000, isLive(r, real) ? real : endedAt(r));
    } else {
      if (!WINDOWS[RP.span]) RP.span = "2h";
      RP.from = real - WINDOWS[RP.span];
      RP.to = real;
    }
    RP.pool = runs.list.filter((r) => !runs.hidden.has(r.id) && r.status !== "planned" && pfRun(r) && runStart(r) && runStart(r) <= RP.to && (isLive(r, real) ? real : endedAt(r)) >= RP.from - DAY);
    RP.view = agView;
    RP.on = true;
    RP.t = RP.from;
    RP.playing = true;
    RP.last = 0;
    RP.memo = null;
    RP.prev = null;
    RP.sig = "";
    clearInterval(RP.timer);
    RP.timer = setInterval(rpLoop, 100);
    $("#rpBar").hidden = false;
    rpPaint(false);
    if (motion()) $("#rpBar").animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE });
  }
  function rpStop() {
    if (!RP.on) return;
    RP.on = false;
    RP.playing = false;
    clearInterval(RP.timer);
    RP.memo = null;
    RP.prev = null;
    RP.pool = [];
    $("#rpBar").hidden = true;
    renderAgView();
    tickClocks();
  }
  function rpLoop() {
    if (!RP.on) return;
    if (tab !== "agents" || agView !== RP.view) { rpStop(); return; }
    if (!RP.playing || document.visibilityState !== "visible") { RP.last = 0; return; }
    const ts = performance.now();
    const dt = RP.last ? ts - RP.last : 0;
    RP.last = ts;
    RP.t = Math.min(RP.to, RP.t + (dt * (RP.to - RP.from) * RP.speed) / (RP_SECONDS * 1000));
    if (RP.t >= RP.to) RP.playing = false;
    rpPaint(true);
  }
  // A full render only when some step changed state; in between, the timelines slide.
  function rpPaint(pulses) {
    const list = rpRuns();
    const T = RP.t;
    const sig = list.map((r) => r.id + (isStale(r, T) ? "!" : ":") + r.steps.map((s) => s.status[0]).join("")).join("|");
    if (sig !== RP.sig) {
      const changes = pulses && RP.prev ? rpDiff(RP.prev, list) : [];
      RP.sig = sig;
      RP.prev = list;
      if (changes.length) queueFlashes(changes);
      renderAgView();
      if (changes.length) graphPulses(changes);
    } else if (agView === "lanes") layoutLanes();
    else if (agView === "trace") layoutTrace();
    tickClocks();
    paintRpBar();
  }
  function rpDiff(prev, list) {
    const old = new Map(prev.map((r) => [r.id, r]));
    const out = [];
    for (const run of list) {
      const o = old.get(run.id);
      run.steps.forEach((s, i) => { const from = o && o.steps[i] ? o.steps[i].status : "queued"; if (from !== s.status) out.push({ run, step: s, index: i, from, to: s.status }); });
    }
    return out;
  }
  function pill(kind, text) {
    const p = el("span", "pill pill-" + kind);
    if (kind === "run") p.append(el("i", "spin12"));
    else if (kind === "live") p.append(el("i", "pdot"));
    else if (kind === "ok" || kind === "wait" || kind === "bad") { const i = el("i", "pico"); i.innerHTML = kind === "ok" ? ICON.check : kind === "wait" ? ICON.clock : ICON.alert; p.append(i); }
    p.append(el("span", "", text));
    return p;
  }
  function statusPill(s) {
    if (s === "running") return pill("run", STR[lang].runStatus.running);
    if (s === "wait") return pill("wait", t("needsYou"));
    if (s === "failed") return pill("bad", STR[lang].runStatus.failed);
    if (s === "done") return pill("ok", STR[lang].runStatus.done);
    if (s === "stopped") return pill("idle", STR[lang].runStatus.stopped);
    return pill("idle", STR[lang].stepStatus.queued);
  }
  function stat(box, html, cls) { const s = el("span", "vf-stat" + (cls ? " " + cls : "")); s.innerHTML = html; box.append(s); return s; }
  const modelShort = (m) => modelInfo(m).name || "";

  // ---------- Agent Graph: the lead in the middle, its agents on an inner orbit, tools and you on the outer ring ----------
  const GX = { sims: new Map(), drawn: new Map(), geos: new Map(), pulses: [], raf: 0, last: 0, seq: 0, sel: null, hover: null, focus: null, stage: null, layer: null, nodes: new Map(), edges: new Map(), targets: new Map(), routes: new Map(), links: [], ids: new Map(), size: null, narrow: false };
  // What a running step asks you. A question set on one step belongs to that step; one set on the run (or a run
  // that has stalled) belongs to whichever step is under way.
  function stepAsks(r, st, now) {
    if (st.status !== "running") return "";
    if (st.needs) return st.needs !== "?" ? st.needs : t("needsYou");
    return r.steps.some((x) => x.status === "running" && x.needs) ? "" : needsYou(r, now);
  }
  function agentStatus(name, rs, now) {
    let s = "idle";
    for (const r of rs) for (const st of r.steps) {
      if ((st.agent || r.agent) !== name) continue;
      if (st.status === "running") { if (stepAsks(r, st, now)) return "waiting"; if (isLive(r, now)) return "working"; }
      if (st.status === "failed" && now - runEnd(r, now) < 2 * 3600000 && s === "idle") s = "error";
      if (st.status === "done" && s === "idle" && now - runEnd(r, now) < 15 * 60000) s = "done";
    }
    return s;
  }
  function graphModel(now) {
    // The last day, plus any run that still waits for you however old it is.
    const rs = viewRuns().filter((r) => runEnd(r, now) >= now - DAY || needsYou(r, now));
    if (!rs.length) return null;
    const aw = new Map(), tw = new Map(), ta = new Map(), la = new Map(), mdl = new Map(), hot = new Set(), live = new Set();
    const bump = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
    let perHour = 0;
    for (const r of rs) {
      const tl = timeline(r, now);
      if (r.agent) { bump(aw, r.agent, 0.5); if (!mdl.has(r.agent) && r.model) mdl.set(r.agent, r.model); }
      r.steps.forEach((s, i) => {
        const a = s.agent || r.agent || "Agent";
        bump(aw, a);
        if (!mdl.has(a) && (s.model || r.model)) mdl.set(a, s.model || r.model);
        if (r.agent && a !== r.agent) bump(la, a);
        const sp = tl[i];
        if (sp && now - sp.start < 3600000 && s.status !== "queued") perHour++;
        const isLiveStep = s.status === "running" && isLive(r, now);
        const isHot = !!sp && (isLiveStep || now - sp.end < 20 * 60000);
        for (const k of stepTools(r, s)) { bump(tw, k); bump(ta, k + "\u0000" + a); if (isHot) hot.add(k); if (isLiveStep) live.add(k + "\u0000" + a); }
        if (isHot) hot.add("a:" + a);
        if (isLiveStep) live.add("a:" + a);
      });
    }
    const byW = [...aw].sort((x, y) => y[1] - x[1]);
    const leads = byW.filter(([n]) => /^lead\b/i.test(n));
    const lead = (leads[0] || byW[0])[0];
    return { rs, lead, agents: byW.map(([n]) => n).filter((n) => n !== lead), tw, ta, la, mdl, hot, live, perHour };
  }
  // Geometry: the lead in the middle, agents on an inner ellipse, tools and you
  // on the outer ring in the slot nearest the agent they work with, so most links run straight.
  const gxKey = (x, y) => (x < y ? x + "\u0001" + y : y + "\u0001" + x);
  const gxDist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const gxClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const gxSign = (v, eps = 4) => (v > eps ? 1 : v < -eps ? -1 : 0);
  const gxRank = (n) => (n.lead ? 0 : n.kind === "agent" ? 1 : 2);
  const gxSizes = (narrow) => (narrow ? { lead: 46, agent: 38, tool: 30 } : { lead: 56, agent: 46, tool: 34 });
  function gxLayout(nodes, links, w, h, narrow) {
    const out = new Map();
    const S = gxSizes(narrow);
    const cx = w / 2, cy = h / 2;
    const lead = nodes.find((n) => n.lead);
    const agents = nodes.filter((n) => !n.lead && n.kind === "agent");
    const outer = nodes.filter((n) => n.kind !== "agent");
    const pos = new Map([[lead.id, { x: cx, y: cy }]]);
    const grow = 1 + Math.max(0, agents.length - 4) * 0.12;
    const ax = (narrow ? w * 0.21 : w * 0.18) * grow, ay = (narrow ? h * 0.2 : h * 0.21) * grow;
    const start = agents.length === 1 ? -90 : -90 - 180 / Math.max(1, agents.length);
    agents.forEach((n, i) => {
      const a = ((start + (360 / agents.length) * i) * Math.PI) / 180;
      pos.set(n.id, { x: cx + Math.cos(a) * ax, y: cy + Math.sin(a) * ay });
    });
    const rx = w / 2 - (narrow ? 38 : 66), ry = h / 2 - (narrow ? 44 : 62);
    const slots = [];
    const minGap = narrow ? 58 : 86;
    const add = (s) => { if (!slots.some((o) => gxDist(o, s) < minGap)) slots.push(s); };
    for (const n of agents) {
      const p = pos.get(n.id);
      const sx = gxSign(p.x - cx), sy = gxSign(p.y - cy);
      if (sy) add({ x: p.x, y: cy + sy * ry, owner: n.id });
      if (sx) add({ x: cx + sx * rx, y: p.y, owner: n.id });
      if (!sx) for (const s of [-1, 1]) add({ x: cx + s * rx, y: p.y, owner: n.id });
      if (!sy) for (const s of [-1, 1]) add({ x: p.x, y: cy + s * ry, owner: n.id });
    }
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add({ x: cx + sx * rx * 0.8, y: cy + sy * ry * 0.86, corner: true });
    for (const [sx, sy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) add({ x: cx + sx * rx, y: cy + sy * ry });
    // More nodes than slots: walk the ellipse for free spots, then accept tighter spacing.
    for (let pass = 0; slots.length < outer.length && pass < 4; pass++) {
      for (let i = 0; i < 36 && slots.length < outer.length; i++) {
        const a = (i / 36) * Math.PI * 2 + pass * 0.09;
        const s = { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
        if (!slots.some((o) => gxDist(o, s) < minGap * (1 - pass * 0.22))) slots.push(s);
      }
    }
    const linked = (id) => links.flatMap((l) => (l.a === id ? [l.b] : l.b === id ? [l.a] : []));
    for (const n of outer) {
      const mates = linked(n.id).filter((m) => m !== lead.id && agents.some((a) => a.id === m));
      const free = slots.filter((s) => !s.taken);
      if (!free.length) break;
      let goal = null;
      if (mates.length) {
        const mx = mates.reduce((a, m) => a + pos.get(m).x, 0) / mates.length;
        const my = mates.reduce((a, m) => a + pos.get(m).y, 0) / mates.length;
        goal = { x: cx + ((mx - cx) / ax) * rx * 0.8, y: cy + ((my - cy) / ay) * ry * 0.8 };
      }
      let pick;
      if (n.kind === "user") {
        const corners = free.filter((s) => s.corner);
        const pool = corners.length ? corners : free;
        const aim = goal && (goal.x !== cx || goal.y !== cy) ? goal : { x: cx + rx, y: cy - ry };
        pick = pool.reduce((best, s) => (gxDist(s, aim) < gxDist(best, aim) ? s : best));
      } else if (goal) {
        const own = mates.length === 1 ? free.filter((s) => s.owner === mates[0]) : [];
        const pool = own.length ? own : free;
        pick = pool.reduce((best, s) => (gxDist(s, goal) < gxDist(best, goal) ? s : best));
      } else {
        // Only linked to the lead: the spot farthest from everything already placed.
        const placed = [...slots.filter((s) => s.taken), ...agents.map((a) => pos.get(a.id))];
        const room = (s) => (placed.length ? Math.min(...placed.map((p) => gxDist(p, s))) : 0);
        pick = free.reduce((best, s) => (room(s) > room(best) ? s : best));
      }
      pick.taken = true;
      pos.set(n.id, { x: pick.x, y: pick.y });
    }
    for (const n of nodes) {
      const p = pos.get(n.id);
      if (!p) continue;
      const size = n.lead ? S.lead : n.kind === "agent" ? S.agent : S.tool;
      // Labels never leave the panel: keep the node in by an estimate of half its label.
      const half = Math.max(size / 2, Math.min(narrow ? 52 : 76, n.label.length * 3.4 + 6));
      const above = n.kind !== "agent" && p.y < cy - ry * 0.55;
      out.set(n.id, { x: gxClamp(p.x, half + 6, w - half - 6), y: gxClamp(p.y, size / 2 + 22, h - size / 2 - (n.kind === "agent" ? 40 : 26)), size, above });
    }
    return out;
  }
  // How each link turns, and where it leaves each node: links that share a side of a node run side by side,
  // centred on it and ordered so they never cross.
  function gxRoutes(links, T, gap) {
    const routes = new Map();
    const groups = new Map();
    const push = (id, side, e) => { const k = id + "|" + side; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); };
    const blocked = (p, q, skip) => {
      for (const [id, n] of T) {
        if (skip.includes(id)) continue;
        const r = n.size / 2 + 4;
        if (Math.max(p.x, q.x) >= n.x - r && Math.min(p.x, q.x) <= n.x + r && Math.max(p.y, q.y) >= n.y - r && Math.min(p.y, q.y) <= n.y + r) return true;
      }
      return false;
    };
    for (const l of links) {
      const A = T.get(l.a), B = T.get(l.b);
      if (!A || !B) continue;
      const dx = B.x - A.x, dy = B.y - A.y;
      let mode = "v", straight = false;
      if (Math.abs(dx) < 6) straight = true;
      else if (Math.abs(dy) < 6) { straight = true; mode = "h"; }
      else {
        const skip = [l.a, l.b];
        const viaV = { x: A.x, y: B.y }, viaH = { x: B.x, y: A.y };
        // A link that would run through a node turns the other way round.
        if ((blocked(A, viaV, skip) || blocked(viaV, B, skip)) && !(blocked(A, viaH, skip) || blocked(viaH, B, skip))) mode = "h";
      }
      routes.set(l.key, { mode, straight, oa: 0, ob: 0 });
      const corner = mode === "v" ? { x: A.x, y: B.y } : { x: B.x, y: A.y };
      // On a side: turning one way, the nearest turn outermost; straight links in the middle.
      const orderAt = (n, other, along) => {
        const dir = straight ? 0 : gxSign(other[along] - n[along], 0.5);
        const turn = along === "x" ? Math.abs(corner.y - n.y) : Math.abs(corner.x - n.x);
        return dir * (1e5 - turn);
      };
      if (mode === "v") {
        push(l.a, dy < 0 ? "t" : "b", { key: l.key, end: "a", order: orderAt(A, B, "x") });
        if (!straight) push(l.b, dx > 0 ? "l" : "r", { key: l.key, end: "b", order: orderAt(B, A, "y") });
      } else {
        push(l.a, dx > 0 ? "r" : "l", { key: l.key, end: "a", order: orderAt(A, B, "y") });
        if (!straight) push(l.b, dy > 0 ? "t" : "b", { key: l.key, end: "b", order: orderAt(B, A, "x") });
      }
    }
    for (const list of groups.values()) {
      list.sort((p, q) => p.order - q.order);
      list.forEach((e, i) => { const r = routes.get(e.key); r[e.end === "a" ? "oa" : "ob"] = (i - (list.length - 1) / 2) * gap; });
    }
    return routes;
  }
  function gxGeo(A, B, r) {
    let p0, c, p2;
    if (r.straight) {
      p0 = r.mode === "v" ? { x: A.x + r.oa, y: A.y } : { x: A.x, y: A.y + r.oa };
      p2 = r.mode === "v" ? { x: B.x + r.oa, y: B.y } : { x: B.x, y: B.y + r.oa };
      c = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
    } else if (r.mode === "v") {
      p0 = { x: A.x + r.oa, y: A.y };
      c = { x: A.x + r.oa, y: B.y + r.ob };
      p2 = { x: B.x, y: B.y + r.ob };
    } else {
      p0 = { x: A.x, y: A.y + r.oa };
      c = { x: B.x + r.ob, y: A.y + r.oa };
      p2 = { x: B.x + r.ob, y: B.y };
    }
    const s1 = gxDist(p0, c), s2 = gxDist(c, p2);
    const rad = r.straight ? 0 : Math.min(12, s1 / 2, s2 / 2);
    const toward = (from, to, k, len) => (len ? { x: from.x + ((to.x - from.x) / len) * k, y: from.y + ((to.y - from.y) / len) * k } : { ...from });
    const a = toward(c, p0, rad, s1), b = toward(c, p2, rad, s2);
    const l1 = s1 - rad, l2 = s2 - rad;
    // A quadratic curve's length, close enough for placing pulses.
    const lq = rad ? (2 * (gxDist(a, c) + gxDist(c, b)) + gxDist(a, b)) / 3 : 0;
    const f = (n) => Math.round(n * 10) / 10;
    const d = rad ? `M${f(p0.x)} ${f(p0.y)}L${f(a.x)} ${f(a.y)}Q${f(c.x)} ${f(c.y)} ${f(b.x)} ${f(b.y)}L${f(p2.x)} ${f(p2.y)}` : `M${f(p0.x)} ${f(p0.y)}L${f(p2.x)} ${f(p2.y)}`;
    return { p0, a, c, b, p2, l1, lq, l2, len: Math.max(1, l1 + lq + l2), d };
  }
  function gxPointAt(g, s) {
    const lerp = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    if (s <= g.l1 || !g.lq) return g.lq ? lerp(g.p0, g.a, g.l1 ? s / g.l1 : 0) : lerp(g.p0, g.p2, gxClamp(s / g.len, 0, 1));
    if (s <= g.l1 + g.lq) {
      const k = (s - g.l1) / g.lq, u = 1 - k;
      return { x: u * u * g.a.x + 2 * u * k * g.c.x + k * k * g.b.x, y: u * u * g.a.y + 2 * u * k * g.c.y + k * k * g.b.y };
    }
    return lerp(g.b, g.p2, g.l2 ? gxClamp((s - g.l1 - g.lq) / g.l2, 0, 1) : 1);
  }
  const gxEase = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const GX_GLYPH = {
    person: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="5.4" r="2.6" fill="currentColor"/><path d="M2.8 13.6c.6-2.6 2.7-4 5.2-4s4.6 1.4 5.2 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    clock: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.6" stroke="currentColor" stroke-width="1.8"/><path d="M8 5v3.2l2 1.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bang: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.5v5.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="8" cy="12" r="1.3" fill="currentColor"/></svg>',
    check: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 8.4 2.6 2.6L12 5.4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    mark: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 8 3.5 4M8 8l4.5-3.5M8 8l4 4.5M8 8 4 12" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".45"/><rect x="5.6" y="5.6" width="4.8" height="4.8" rx="1.6" fill="currentColor"/><circle cx="3.2" cy="3.7" r="1.7" fill="currentColor"/><circle cx="12.8" cy="4.2" r="1.5" fill="currentColor"/><circle cx="12.4" cy="12.6" r="1.5" fill="currentColor"/><circle cx="3.6" cy="12.4" r="1.3" fill="currentColor"/></svg>',
  };

  function renderGraph() {
    const box = $("#agv-graph");
    const now = vnow();
    const m = graphModel(now);
    const fr = frame(t("graphTitle"), GX_GLYPH.mark);
    // The redraw replaces every node: note where keyboard focus was so it can go back there.
    const active = box.contains(document.activeElement) ? document.activeElement : null;
    const refocus = active ? (active.closest(".gx-card") ? "card" : active.closest(".gr-disc") ? active.dataset.node : "") : "";
    const cardScroll = GX.stage && $(".gx-card", GX.stage) ? $(".gx-card", GX.stage).scrollTop : 0;
    box.replaceChildren(fr.f);
    if (!m) { fr.card.append(el("p", "ag-empty", t("graphEmpty"))); GX.stage = null; return; }
    fr.card.classList.add("gr-panel");
    const stage = el("div", "gr-stage");
    fr.card.append(stage);
    const W = Math.round(stage.clientWidth) || 900;
    const narrow = W < 520;

    // Who is on the graph: agents at work right now (or waiting for you) always make the cut, then by how much they did.
    const status = (a) => agentStatus(a, m.rs, now);
    const busy = (a) => (m.live.has("a:" + a) ? 2 : 0) + (status(a) === "waiting" ? 1 : 0);
    const agents = [...m.agents].sort((a, b) => busy(b) - busy(a)).slice(0, narrow ? 4 : 7);
    // Past four agents the inner orbit grows, so the graph gets taller to keep the outer ring clear of it.
    const more = Math.max(0, agents.length - 4);
    const H = narrow ? gxClamp(Math.round(W * 1.6), 420, 620) : gxClamp(Math.round(W * 0.64 * (1 + more * 0.12)), 340, 520 + more * 40);
    stage.style.height = H + "px";
    fr.f.classList.toggle("is-narrow", narrow);
    const shown = [m.lead, ...agents];
    const st = new Map(shown.map((a) => [a, status(a)]));
    const idOf = (name) => (name === m.lead ? "lead" : "a:" + name);
    const doing = (name) => {
      for (const r of m.rs) if (isLive(r, now)) for (const s of r.steps) if (s.status === "running" && (s.agent || r.agent) === name) return s.label;
      return "";
    };
    const nodes = [{ id: "lead", kind: "agent", lead: true, name: m.lead }, ...agents.map((a) => ({ id: "a:" + a, kind: "agent", name: a }))];
    for (const n of nodes) Object.assign(n, { model: m.mdl.get(n.name), status: st.get(n.name), doing: doing(n.name) });
    const links = [];
    const byKey = new Map();
    const link = (x, y, live) => {
      const key = gxKey(x, y);
      const old = byKey.get(key);
      if (old) { old.live = old.live || live; return; }
      const rank = (id) => (id === "lead" ? 0 : id.startsWith("a:") ? 1 : 2);
      const a = rank(x) <= rank(y) ? x : y;
      const l = { key, a, b: a === x ? y : x, live, caller: x };
      byKey.set(key, l);
      links.push(l);
    };
    for (const a of agents) link("lead", "a:" + a, m.live.has("a:" + a));
    // Tools: the busiest first, each linked to the (at most two) agents shown that use it most.
    const liveTool = (k) => shown.some((a) => m.live.has(k + "\u0000" + a));
    let tools = 0;
    for (const [k] of [...m.tw].sort((a, b) => liveTool(b[0]) - liveTool(a[0]) || b[1] - a[1])) {
      if (tools >= (narrow ? 5 : 9)) break;
      const users = shown.map((a) => [a, m.ta.get(k + "\u0000" + a) || 0]).filter(([, n]) => n > 0).sort((p, q) => q[1] - p[1]).slice(0, 2).map(([a]) => a);
      if (!users.length) continue;
      tools++;
      nodes.push({ id: "t:" + k, kind: "tool", name: ICON_NAMES[k] || k, icon: k, status: liveTool(k) ? "working" : "" });
      for (const a of users) link(idOf(a), "t:" + k, m.live.has(k + "\u0000" + a));
    }
    nodes.push({ id: "you", kind: "user", name: t("you"), status: "" });
    // Narrow graphs name agents without the word "agent", as the reference uses its short labels.
    for (const n of nodes) n.label = narrow && n.kind === "agent" ? n.name.replace(/\s+agent$/i, "") || n.name : n.name;
    link("you", "lead", m.rs.some((r) => isLive(r, now)));
    // An agent that waits for you has its own line to you.
    for (const a of agents) if (st.get(a) === "waiting") link(idOf(a), "you", true);

    const targets = gxLayout(nodes, links, W, H, narrow);
    const routes = gxRoutes(links, targets, narrow ? 6 : 8);
    const resized = !!GX.size && (GX.size.w !== W || GX.size.h !== H);
    GX.size = { w: W, h: H };

    const svg = svgEl("svg", { class: "gr-svg", width: W, height: H, "aria-hidden": "true" });
    svg.innerHTML = '<defs><radialGradient id="gr-halo"><stop offset="0" class="gr-halo-in"/><stop offset="1" class="gr-halo-out"/></radialGradient><filter id="gr-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2"/></filter></defs>';
    svg.append(svgEl("ellipse", { class: "gr-halo", cx: W / 2, cy: H / 2, rx: Math.min(W * 0.2, 170), ry: Math.min(H * 0.18, 96), fill: "url(#gr-halo)" }));
    const edgeG = svgEl("g"), layer = svgEl("g");
    svg.append(edgeG, layer);
    const nodeBox = el("div", "gr-nodes");
    stage.append(svg, nodeBox);
    const kindOf = new Map(nodes.map((n) => [n.id, n.kind]));
    GX.edges = new Map();
    for (const l of links) {
      const p = svgEl("path", { class: "gr-edge", pathLength: 1 });
      if (kindOf.get(l.a) === "user" || kindOf.get(l.b) === "user") p.dataset.ask = "";
      edgeG.append(p);
      GX.edges.set(l.key, { ...l, el: p });
    }

    // Nodes: a wrapper on the node's centre (moved by the frame loop), a breathing ring, the disc, a badge and a label.
    GX.nodes = new Map();
    const t0 = performance.now();
    const first = !GX.sims.size;
    let agentI = 0, outerI = 0;
    const sr = el("ul", "sr-only");
    for (const n of [...nodes].sort((p, q) => gxRank(p) - gxRank(q))) {
      const tg = targets.get(n.id);
      if (!tg) continue;
      const shownSt = n.kind === "agent" ? n.status || "idle" : n.status === "working" ? "working" : "";
      const w = el("div", "gr-node");
      w.dataset.kind = n.kind;
      if (n.lead) w.dataset.lead = "";
      if (shownSt) w.dataset.status = shownSt;
      if (tg.above) w.dataset.above = "";
      w.style.setProperty("--s", tg.size + "px");
      w.append(el("span", "gr-ring"));
      const disc = el("button", "gr-disc");
      disc.type = "button";
      disc.dataset.node = n.id;
      const icon = el("span", "gr-icon");
      if (n.kind === "user") icon.innerHTML = GX_GLYPH.person;
      else icon.append(ico(n.kind === "tool" ? n.icon : makerOf(n.model)));
      disc.append(icon);
      if (shownSt === "waiting" || shownSt === "error") {
        const run = svgEl("svg", { class: "gr-run", "aria-hidden": "true" });
        run.append(svgEl("rect", { x: 0.75, y: 0.75, width: tg.size - 1.5, height: tg.size - 1.5, rx: Math.round(tg.size * 0.3) - 0.5, pathLength: 100 }));
        disc.append(run);
      }
      w.append(disc);
      if (shownSt === "done" || shownSt === "waiting" || shownSt === "error") {
        const b = el("span", "gr-badge");
        b.dataset.kind = shownSt;
        b.innerHTML = shownSt === "done" ? GX_GLYPH.check : shownSt === "waiting" ? GX_GLYPH.clock : GX_GLYPH.bang;
        w.append(b);
      }
      const lab = el("span", "gr-label");
      lab.append(el("span", "gr-name", n.label));
      const sub = n.kind !== "agent" ? "" : shownSt === "waiting" ? t("needsYou") : shownSt === "error" ? STR[lang].runStatus.failed : narrow ? "" : modelShort(n.model);
      if (sub) { const s = el("span", "gr-sub", sub); if (shownSt === "waiting" || shownSt === "error") s.dataset.kind = shownSt; lab.append(s); }
      w.append(lab);
      const label = `${n.name}${n.kind === "agent" ? " · " + (t("gStatus")[shownSt] || "") : ""}${n.doing ? ": " + n.doing : ""}`;
      disc.setAttribute("aria-label", label);
      disc.setAttribute("aria-expanded", "false");
      disc.title = n.model ? `${n.name} · ${modelShort(n.model)}` : n.name;
      disc.addEventListener("click", (ev) => { ev.stopPropagation(); gxOpen(GX.sel === n.id ? null : n.id); });
      disc.addEventListener("keydown", (ev) => gxHop(n.id, ev));
      disc.addEventListener("focus", () => { GX.focus = n.id; gxNear(); });
      disc.addEventListener("blur", () => { if (GX.focus === n.id) GX.focus = null; gxNear(); });
      w.addEventListener("pointerenter", () => { GX.hover = n.id; gxNear(); });
      w.addEventListener("pointerleave", () => { if (GX.hover === n.id) GX.hover = null; gxNear(); });
      nodeBox.append(w);
      GX.nodes.set(n.id, { el: w, disc, ...n, kind: n.lead ? "lead" : n.kind === "user" ? "you" : n.kind, iconName: n.kind === "tool" ? n.icon : n.kind === "user" ? "user" : makerOf(n.model), sub: n.kind === "agent" ? modelShort(n.model) : "", st: shownSt || "idle" });
      sr.append(el("li", "", label));
      // Its spring: on the first draw the lead pops in, then the agents, then the outer ring; a newcomer later
      // slides out of the first node it is linked to.
      let s = GX.sims.get(n.id);
      if (!s) {
        const r = gxRank(n);
        const delay = first && motion() ? (r === 0 ? 60 : r === 1 ? 260 + agentI++ * 90 : 640 + outerI++ * 70) : 0;
        const mate = links.find((l) => l.a === n.id || l.b === n.id);
        const from = (!first && mate && GX.sims.get(mate.a === n.id ? mate.b : mate.a)) || tg;
        s = { x: from.x, y: from.y, vx: 0, vy: 0, s: motion() ? 0.35 : 1, vs: 0, o: motion() ? 0 : 1, appearAt: t0 + delay };
        GX.sims.set(n.id, s);
      }
      Object.assign(s, { tx: tg.x, ty: tg.y, ts: 1, to: 1, settled: false });
      if (!motion() || resized) { s.x = s.tx; s.y = s.ty; if (!motion()) { s.s = 1; s.o = 1; s.appearAt = 0; } }
    }
    for (const id of [...GX.sims.keys()]) if (!targets.has(id)) GX.sims.delete(id);
    for (const key of [...GX.drawn.keys()]) if (!GX.edges.has(key)) GX.drawn.delete(key);
    for (const key of [...GX.geos.keys()]) if (!GX.edges.has(key)) GX.geos.delete(key);

    // The bar: who needs you or failed, then the numbers.
    for (const n of nodes) {
      const s = n.kind === "agent" ? n.status : "";
      if (s !== "waiting" && s !== "error") continue;
      const c = el("button", "gr-chip");
      c.type = "button";
      c.dataset.kind = s;
      c.innerHTML = s === "waiting" ? GX_GLYPH.clock : GX_GLYPH.bang;
      c.append(s === "waiting" ? t("gWaits", n.name, 1) : t("gFails", n.name, 1));
      c.addEventListener("click", (ev) => { ev.stopPropagation(); gxOpen(n.id); });
      fr.left.append(c);
    }
    stat(fr.right, `<b>${shown.length}</b> ${esc(t("gAgentsW"))}`);
    stat(fr.right, `<b>${tools}</b> ${esc(t("gToolsW"))}`);
    stat(fr.right, `<b>${m.perHour}</b> ${esc(t("gPerHour"))}`);
    const legend = el("div", "gr-legend");
    legend.setAttribute("aria-hidden", "true");
    for (const [k, s] of [["req", t("lgCall")], ["res", t("lgBack")], ["ask", t("lgWait")], ["err", STR[lang].runStatus.failed]]) { const x = el("span", "", s); x.dataset.kind = k; legend.append(x); }
    fr.card.append(legend, sr);

    GX.stage = stage;
    GX.layer = layer;
    GX.targets = targets;
    GX.routes = routes;
    GX.links = links;
    GX.narrow = narrow;
    GX.ids = new Map([[m.lead, "lead"], ...agents.map((a) => [a, "a:" + a])]);
    // Streaks in flight carry on along links that are still there.
    GX.pulses = GX.pulses.filter((p) => { if (GX.edges.has(p.link)) { layer.append(p.el); return true; } p.el.remove(); return false; });
    if (!gxAmbientTimer) gxAmbient();
    if (!GX.nodes.has(GX.sel)) GX.sel = null;
    if (!GX.nodes.has(GX.hover)) GX.hover = null;
    GX.focus = refocus && GX.nodes.has(refocus) ? refocus : null;
    if (GX.sel) gxOpen(GX.sel, true); else gxNear();
    const card = $(".gx-card", stage);
    if (card) card.scrollTop = cardScroll;
    if (refocus === "card" && card) $(".gx-x", card).focus({ preventScroll: true });
    else if (GX.focus) GX.nodes.get(GX.focus).disc.focus({ preventScroll: true });
    // Write once now so nothing flashes at 0,0 before the next frame; the loop goes on from there.
    if (GX.raf) cancelAnimationFrame(GX.raf);
    GX.raf = 0;
    GX.last = 0;
    gxFrame(performance.now());
  }

  // One requestAnimationFrame loop: nodes move on a spring, links draw in and follow them, pulses run along the
  // links. It sleeps when nothing moves, when the graph is gone and in a background tab.
  function gxFrame(t) {
    GX.raf = 0;
    if (!GX.stage || !GX.stage.isConnected) return;
    let busy = false;
    const dt = GX.last ? gxClamp((t - GX.last) / 1000, 1 / 240, 1 / 30) : 1 / 60;
    GX.last = t;
    for (const [id, s] of GX.sims) {
      const n = GX.nodes.get(id);
      if (t < s.appearAt) { busy = true; if (n) n.el.style.opacity = "0"; continue; }
      if (!s.settled) {
        for (let i = 0; i < 2; i++) {
          const h = dt / 2;
          s.vx += (210 * (s.tx - s.x) - 25 * s.vx) * h;
          s.vy += (210 * (s.ty - s.y) - 25 * s.vy) * h;
          s.vs += (210 * (s.ts - s.s) - 25 * s.vs) * h;
          s.x += s.vx * h;
          s.y += s.vy * h;
          s.s += s.vs * h;
        }
        s.o += (s.to - s.o) * 0.2;
        if (Math.abs(s.tx - s.x) + Math.abs(s.ty - s.y) < 0.15 && Math.abs(s.vx) + Math.abs(s.vy) < 0.15 && Math.abs(s.ts - s.s) < 0.003 && Math.abs(s.to - s.o) < 0.01) {
          Object.assign(s, { x: s.tx, y: s.ty, s: s.ts, o: s.to, vx: 0, vy: 0, vs: 0, settled: true });
        } else busy = true;
      }
      if (n) {
        n.el.style.transform = `translate(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px) scale(${Math.max(0, s.s).toFixed(3)})`;
        n.el.style.opacity = s.o.toFixed(3);
      }
    }
    for (const l of GX.edges.values()) {
      const A = GX.sims.get(l.a), B = GX.sims.get(l.b), r = GX.routes.get(l.key);
      if (!A || !B || !r) continue;
      const g = gxGeo(A, B, r);
      GX.geos.set(l.key, g);
      l.el.setAttribute("d", g.d);
      // Each link draws itself towards the node it reaches, once that node has appeared.
      let draw = GX.drawn.get(l.key);
      if (!draw) { draw = { t0: Math.max(A.appearAt, B.appearAt, t), done: !motion() }; GX.drawn.set(l.key, draw); }
      if (!draw.done) {
        const p = gxClamp((t - draw.t0) / 460, 0, 1);
        l.el.style.strokeDashoffset = String(1 - gxEase(p));
        if (p >= 1) draw.done = true; else busy = true;
      } else l.el.style.strokeDashoffset = "0";
    }
    GX.pulses = GX.pulses.filter((p) => {
      const g = GX.geos.get(p.link);
      const u = (t - p.t0) / p.dur;
      if (!g || u >= 1) { p.el.remove(); if (!p.landed && g) gxRipple(p.land, p.kind); if (p.then) p.then(); return false; }
      busy = true;
      const trimA = (GX.targets.get(p.src)?.size ?? 40) / 2, trimB = (GX.targets.get(p.land)?.size ?? 40) / 2;
      const span = Math.max(1, g.len - trimA - trimB);
      const head = trimA + span * gxEase(gxClamp(u / 0.8, 0, 1));
      const tail = Math.max(trimA + span * gxEase(gxClamp((u - 0.22) / 0.78, 0, 1)), head - 64);
      if (u >= 0.8 && !p.landed) { p.landed = true; gxRipple(p.land, p.kind); }
      const at = (s) => gxPointAt(g, p.forward ? s : g.len - s);
      p.el.style.opacity = "1";
      const start = p.forward ? tail : g.len - head;
      const seg = Math.max(0.01, head - tail);
      for (const path of p.parts) {
        path.setAttribute("d", g.d);
        path.setAttribute("pathLength", g.len.toFixed(2));
        path.setAttribute("stroke-dasharray", `${seg.toFixed(2)} ${(g.len * 2).toFixed(2)}`);
        path.setAttribute("stroke-dashoffset", (-start).toFixed(2));
      }
      const q0 = at(tail), q1 = at(head);
      p.grad.setAttribute("x1", q0.x.toFixed(1));
      p.grad.setAttribute("y1", q0.y.toFixed(1));
      p.grad.setAttribute("x2", (q1.x + (q1.x === q0.x && q1.y === q0.y ? 0.1 : 0)).toFixed(1));
      p.grad.setAttribute("y2", q1.y.toFixed(1));
      return true;
    });
    if (busy && document.visibilityState === "visible") GX.raf = requestAnimationFrame(gxFrame);
    else GX.last = 0;
  }
  const gxKick = () => { if (!GX.raf && GX.stage && GX.stage.isConnected && document.visibilityState === "visible") GX.raf = requestAnimationFrame(gxFrame); };
  document.addEventListener("visibilitychange", () => { gxKick(); if (!gxAmbientTimer && GX.stage && GX.stage.isConnected) gxAmbient(); });
  // The lit neighbourhood: the open, pointed-at or focused node and everything linked to it; the rest dims.
  function gxNear() {
    if (!GX.stage) return;
    const hot = GX.sel || GX.hover || GX.focus;
    const near = hot ? new Set([hot]) : null;
    if (hot) for (const l of GX.links) { if (l.a === hot) near.add(l.b); if (l.b === hot) near.add(l.a); }
    for (const [id, n] of GX.nodes) n.el.toggleAttribute("data-dim", !!near && !near.has(id));
    for (const l of GX.edges.values()) {
      const touches = !!hot && (l.a === hot || l.b === hot);
      l.el.toggleAttribute("data-near", touches);
      l.el.toggleAttribute("data-dim", !!hot && !touches);
    }
  }
  // Arrow keys hop to the nearest node in that direction.
  function gxHop(from, ev) {
    const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[ev.key];
    const p = GX.targets.get(from);
    if (!dir || !p) return;
    let best = null, score = Infinity;
    for (const [id, q] of GX.targets) {
      if (id === from) continue;
      const along = (q.x - p.x) * dir[0] + (q.y - p.y) * dir[1];
      if (along <= 4) continue;
      const s = along + Math.abs((q.x - p.x) * dir[1] - (q.y - p.y) * dir[0]) * 2;
      if (s < score) { score = s; best = id; }
    }
    if (best) { ev.preventDefault(); GX.nodes.get(best).disc.focus(); }
  }
  // Click a node: what it is doing, its latest calls (→ out to a tool or agent, ← handed in by the lead), each with its
  // time or a spinner while it runs; a row opens its run. Laid out like the ref's node card.
  function gxCalls(id, kind, name, now) {
    const rows = [];
    const k = kind === "tool" ? id.slice(2) : "";
    for (const r of viewRuns()) {
      if (runEnd(r, now) < now - DAY) continue;
      const tl = timeline(r, now);
      r.steps.forEach((s, i) => {
        const sp = tl[i];
        if (!sp || s.status === "queued") return;
        const who = s.agent || r.agent || "Agent";
        const tool = stepTools(r, s, 1)[0];
        const run = s.status === "running" && isLive(r, now);
        const base = { run: r, at: sp.start, dur: (run ? now : sp.end) - sp.start, live: run, failed: s.status === "failed", label: s.label };
        if (kind === "tool") { if (stepTools(r, s).includes(k)) rows.push({ ...base, dir: "in", icon: makerOf(s.model || r.model), who }); return; }
        // You: the runs you set going, each once
        if (kind === "you") { if (i === 0) { const lv = isLive(r, now); rows.push({ ...base, dir: "out", icon: makerOf(r.model), who: r.agent || "Agent", label: r.title || t("untitled"), live: lv, dur: runEnd(r, now) - sp.start, failed: r.status === "failed" }); } return; }
        if (who !== name) return;
        if (tool) rows.push({ ...base, dir: "out", icon: tool, who: ICON_NAMES[tool] || tool });
        else if (r.agent && r.agent !== who) rows.push({ ...base, dir: "in", icon: makerOf(r.model), who: r.agent });
        else rows.push({ ...base, dir: "out", icon: makerOf(s.model || r.model), who: modelShort(s.model || r.model) || name });
      });
    }
    return rows.sort((a, b) => b.live - a.live || b.at - a.at);
  }
  // Open a node's card (null closes it); keep re-opens the open one after a redraw without toggling it shut.
  function gxOpen(id, keep) {
    if (!GX.stage) return;
    const old = $(".gx-card", GX.stage);
    const hadFocus = GX.stage.contains(document.activeElement);
    if (old) old.remove();
    const prev = GX.sel;
    for (const n of GX.nodes.values()) { n.el.removeAttribute("data-open"); n.disc.setAttribute("aria-expanded", "false"); }
    GX.sel = id && GX.nodes.has(id) ? id : null;
    if (!GX.sel) { gxNear(); if (prev && !keep && GX.nodes.has(prev) && hadFocus) GX.nodes.get(prev).disc.focus(); return; }
    const g = GX.nodes.get(id);
    g.el.dataset.open = "";
    g.disc.setAttribute("aria-expanded", "true");
    graphCard(id, g);
    if (keep) $(".gx-card", GX.stage).classList.add("is-kept");
    gxNear();
  }
  function graphCard(id, g) {
    const { kind, name, sub, iconName, st: status } = g;
    const stage = GX.stage;
    const now = vnow();
    const c = el("div", "gx-card");
    c.setAttribute("role", "dialog");
    c.setAttribute("aria-label", name);
    c.addEventListener("click", (ev) => ev.stopPropagation());
    const h = el("div", "gx-card-h");
    const tile = el("span", "gx-card-ico");
    if (kind === "you") tile.innerHTML = GX_GLYPH.person; else tile.append(ico(iconName));
    const who = el("div", "gx-card-who");
    who.append(el("b", "", name));
    if (sub) who.append(el("small", "", sub));
    h.append(tile, who);
    const calls = gxCalls(id, kind, kind === "lead" || kind === "agent" ? name : "", now);
    const wait = kind === "agent" || kind === "lead" ? m2need(name, now) : "";
    const st = kind === "tool" ? (calls.some((x) => x.live) ? "working" : "") : wait ? "waiting" : status;
    if (st && st !== "idle") { const p = el("span", "gx-pill", st === "working" ? t("gWorking") : st === "waiting" ? t("needsYou") : st === "error" ? STR[lang].runStatus.failed : STR[lang].runStatus.done); p.dataset.kind = st; h.append(p); }
    const x = el("button", "gx-x");
    x.type = "button";
    x.innerHTML = ICON.x;
    x.setAttribute("aria-label", t("lbClose"));
    x.addEventListener("click", () => gxOpen(null));
    h.append(x);
    c.append(h);
    // What it is doing now, what it waits on, or what it did last.
    const live = calls.find((r) => r.live);
    let desc = "";
    if (kind === "you") desc = t("gYouDesc", calls.filter((r) => r.live).length);
    else if (kind === "tool") desc = t("gToolDesc", [...new Set(calls.map((r) => r.who))].slice(0, 3).join(", ") || "—");
    else desc = wait || (live ? live.label : calls[0] ? t("gLastDid", calls[0].label, ago(calls[0].at + calls[0].dur, now)) : t("gNothing"));
    c.append(el("p", "gx-card-desc" + (st === "waiting" ? " is-wait" : ""), desc));
    if (calls.length) {
      const box = el("ul", "gx-calls");
      for (const r of calls.slice(0, 4)) {
        const li = el("li");
        const b = el("button", "gx-call" + (r.failed ? " is-bad" : ""));
        b.type = "button";
        const dir = el("i", "gx-dir");
        dir.innerHTML = r.dir === "in" ? ICON_BACK : ICON.arrow;
        dir.title = r.dir === "in" ? t("gFrom") : t("gTo");
        const nm = el("span", "gx-call-t");
        nm.append(el("b", "", r.who), el("span", "", " · " + r.label));
        b.append(dir, ico(r.icon), nm);
        if (r.live) b.append(el("i", "spin12"));
        else if (r.failed) b.append(el("small", "is-bad", STR[lang].runStatus.failed));
        else b.append(el("small", "", fmtDur(r.dur)));
        b.title = `${r.run.title || t("untitled")} · ${r.label}`;
        b.addEventListener("click", () => showAgents(r.run.id));
        li.append(b);
        box.append(li);
      }
      c.append(box);
    }
    c.append(el("p", "gx-card-foot", t("gCallsHour", calls.filter((r) => now - r.at < 3600000).length)));
    stage.append(c);
    if (GX.narrow) { c.classList.add("is-docked"); c.style.maxHeight = stage.clientHeight - 16 + "px"; return; }
    // Beside the node, kept whole inside the stage.
    const p = GX.targets.get(id);
    const sw = stage.clientWidth, sh = stage.clientHeight, cw = c.offsetWidth, ch = c.offsetHeight;
    const right = p.x + p.size / 2 + 14, left = p.x - p.size / 2 - 14 - cw;
    c.style.left = (right + cw <= sw - 10 ? right : left >= 10 ? left : gxClamp(p.x - cw / 2, 10, sw - cw - 10)) + "px";
    c.style.top = gxClamp(p.y - 64, 10, Math.max(10, sh - ch - 10)) + "px";
    c.style.maxHeight = sh - 20 + "px";
  }
  const ICON_BACK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M10 6H2M5 3L2 6l3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // The question an agent waits on, if one of its runs waits for you.
  function m2need(name, now) {
    for (const r of viewRuns()) {
      if (r.status !== "running") continue;
      // The agent whose step asks, and the lead whose run it is.
      for (const st of r.steps) {
        if ((st.agent || r.agent) !== name && r.agent !== name) continue;
        const n = stepAsks(r, st, now);
        if (n) return "▲ " + n;
      }
    }
    return "";
  }
  // A press outside the card and the nodes, or Esc, closes the card.
  document.addEventListener("click", (ev) => { if (GX.stage && GX.sel && !(ev.target instanceof Element && ev.target.closest(".gx-card, .gr-disc, .gr-chip"))) gxOpen(null); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && GX.stage && GX.sel) gxOpen(null); });
  // Each step that starts sends a call down the link that handed it over, and on to its tool; when it finishes the
  // answer runs back (red when it failed). While a step is under way its links keep trading calls and answers.
  function graphPulses(changes) {
    if (!GX.stage || !GX.stage.isConnected || tab !== "agents" || agView !== "graph") return;
    for (const c of changes.slice(0, 12)) {
      const lead = GX.ids.get(c.run.agent) || "lead";
      const who = GX.ids.get(c.step.agent || c.run.agent) || lead;
      const tool = stepTools(c.run, c.step, 1)[0];
      const tid = tool && GX.nodes.has("t:" + tool) ? "t:" + tool : "";
      if (c.to === "running") {
        if (who !== lead) gxSend(lead, who, "req"); else gxSend("you", "lead", "ask");
        if (tid) setTimeout(() => gxSend(who, tid, "req"), 650);
      } else if (c.to === "done" || c.to === "failed") {
        const kind = c.to === "failed" ? "err" : "res";
        if (tid) gxSend(tid, who, kind);
        if (who !== lead) setTimeout(() => gxSend(who, lead, kind), tid ? 650 : 0);
      }
    }
  }
  // Whether the graph is on screen: streaks and their sounds stop the moment it is not.
  const gxShown = () => !!(GX.stage && GX.stage.isConnected && tab === "agents" && agView === "graph");
  // Send a streak from one node to the other along their link; then runs after it lands.
  function gxSend(from, to, kind, then) {
    const l = GX.edges.get(gxKey(from, to));
    if (!l || !GX.layer || !gxShown()) return;
    if (kind === "err") { l.el.removeAttribute("data-flash"); void l.el.getBoundingClientRect(); l.el.setAttribute("data-flash", ""); setTimeout(() => l.el.removeAttribute("data-flash"), 900); }
    if (!motion()) {
      sfx.play("graph", kind);
      l.el.dataset.lit = kind;
      setTimeout(() => { if (l.el.dataset.lit === kind) delete l.el.dataset.lit; }, 900);
      return;
    }
    const g = svgEl("g", { class: "gr-pulse" });
    g.dataset.kind = kind;
    g.style.opacity = "0";
    const gid = "gr-p" + ++GX.seq;
    const grad = svgEl("linearGradient", { id: gid, gradientUnits: "userSpaceOnUse" });
    for (const [off, op] of [["0", "0"], ["1", "1"]]) grad.append(svgEl("stop", { offset: off, "stop-opacity": op, class: "gr-stop" }));
    const glow = svgEl("path", { class: "gr-glow", stroke: `url(#${gid})`, filter: "url(#gr-blur)" });
    const streak = svgEl("path", { class: "gr-streak", stroke: `url(#${gid})` });
    g.append(grad, glow, streak);
    GX.layer.append(g);
    const len = GX.geos.get(l.key)?.len ?? 200;
    GX.pulses.push({ link: l.key, src: from, forward: from === l.a, kind, t0: performance.now(), dur: gxClamp(len * 2.6, 700, 1400), el: g, grad, parts: [glow, streak], landed: false, land: to, then });
    gxKick();
  }
  // Where a streak lands, a ring ripples out from the node, and it plinks.
  function gxRipple(id, kind) {
    const s = GX.sims.get(id), tg = GX.targets.get(id);
    if (!s || !tg || !GX.layer) return;
    if (gxShown()) sfx.play("graph", kind);
    const r = svgEl("rect", { x: (s.tx - tg.size / 2).toFixed(1), y: (s.ty - tg.size / 2).toFixed(1), width: tg.size, height: tg.size, rx: Math.round(tg.size * 0.3), class: "gr-ripple" });
    r.dataset.kind = kind;
    GX.layer.append(r);
    setTimeout(() => r.remove(), 720);
  }
  // Traffic on links whose step is under way right now: a call out, then its answer back a moment later.
  let gxAmbientTimer = 0;
  function gxAmbient() {
    clearTimeout(gxAmbientTimer);
    // It lapses while the graph is not showing; the next draw or a return to the tab starts it again.
    if (!GX.stage || !GX.stage.isConnected || tab !== "agents" || agView !== "graph" || !motion() || document.visibilityState !== "visible") { gxAmbientTimer = 0; return; }
    gxAmbientTimer = setTimeout(gxAmbient, 700 + Math.random() * 900);
    if (GX.pulses.length > 5) return;
    const live = [...GX.edges.values()].filter((l) => l.live);
    if (!live.length) return;
    const l = live[Math.floor(Math.random() * live.length)];
    const ask = l.el.hasAttribute("data-ask");
    const from = l.caller, to = from === l.a ? l.b : l.a;
    gxSend(from, to, ask ? "ask" : "req", () => setTimeout(() => gxSend(to, from, ask ? "ask" : "res"), 250 + Math.random() * 700));
  }

  // ---------- Agent Lanes: one lane per agent on a live timeline ----------
  const WINDOWS = { "30m": 30 * 60000, "2h": 2 * 3600000, "8h": 8 * 3600000, "24h": 24 * 3600000 };
  const WIN_TICK = { "30m": 5 * 60000, "2h": 20 * 60000, "8h": 3600000, "24h": 4 * 3600000 };
  let laneWin = WINDOWS[ls.get(WIN_KEY)] ? ls.get(WIN_KEY) : "2h";
  let lanesState = null;
  // Lane geometry in px: a row, the block inside it, and each extra track for overlapping runs.
  const LN_ROW = 48, LN_BLOCK = 28, LN_PAD = 10, LN_TRACK = 34, LN_MAX_TRACKS = 2;
  // A block never gets wider than this to hold its name.
  const LN_CHIP_MAX = 320, LN_CURVE = 14;
  function laneData(now) {
    const span = WINDOWS[laneWin], from = now - span;
    const blocks = [];
    const models = new Map();
    for (const run of viewRuns()) {
      if (runEnd(run, now) < from || (!run.startedAt && !run.steps.some((s) => s.startedAt))) continue;
      const tl = timeline(run, now);
      const need = needsYou(run, now);
      const live = isLive(run, now);
      // A question set on one step belongs to that step; one set on the run belongs to whichever step is under way.
      const own = run.steps.some((s) => s.status === "running" && s.needs);
      let cur = null;
      run.steps.forEach((s, i) => {
        const sp = tl[i];
        if (!sp) return;
        const agent = s.agent || run.agent || "Agent";
        if (!models.has(agent)) models.set(agent, s.model || run.model);
        const asks = s.needs || (!own && need);
        const st = s.status === "running" ? (asks ? "wait" : "running") : s.status === "failed" ? "failed" : "done";
        // Back-to-back steps by the same agent read as one task block, as in the ref: a lane shows tasks, not every step.
        if (cur && cur.agent === agent && cur.s !== "running" && cur.s !== "wait") {
          cur.end = Math.max(cur.end, sp.end); cur.labels.push(s.label); cur.est = cur.est && sp.est;
          for (const k of stepTools(run, s)) if (!cur.tools.includes(k)) cur.tools.push(k);
          if (st !== "done" || cur.s === "done") cur.s = st;
          if (st === "running" || st === "wait") { cur.open = s.status === "running" && live; cur.need = st === "wait" ? (s.needs && s.needs !== "?" ? s.needs : need) : ""; }
          return;
        }
        cur = { key: `${run.id}|${i}`, run, agent, s: st, start: sp.start, end: sp.end, labels: [s.label], est: sp.est, tools: stepTools(run, s).slice(), open: s.status === "running" && live, need: st === "wait" ? (s.needs && s.needs !== "?" ? s.needs : need) : "" };
        blocks.push(cur);
      });
    }
    const vis = blocks.filter((b) => b.end >= from && b.start <= now);
    const agents = new Map();
    for (const b of vis) {
      const a = agents.get(b.agent) || { name: b.agent, model: models.get(b.agent), last: 0, running: false, waiting: false };
      a.last = Math.max(a.last, b.end);
      if (b.s === "running") a.running = true;
      if (b.s === "wait") a.waiting = true;
      agents.set(b.agent, a);
    }
    const order = [...agents.values()].sort((a, b) => (/^lead\b/i.test(b.name) - /^lead\b/i.test(a.name)) || (b.running - a.running) || (b.waiting - a.waiting) || b.last - a.last);
    const hand = [];
    const byRun = new Map();
    for (const b of vis) { if (!byRun.has(b.run.id)) byRun.set(b.run.id, []); byRun.get(b.run.id).push(b); }
    for (const list of byRun.values()) for (let i = 1; i < list.length; i++) if (list[i].agent !== list[i - 1].agent) hand.push([list[i - 1], list[i]]);
    return { vis, agents: order, hand, from, span };
  }
  function winButton() {
    const b = el("button", "vf-btn");
    b.type = "button";
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");
    b.append(el("span", "", t("winLast", t("win")[laneWin])));
    const d = el("i", "vf-caret");
    d.innerHTML = ICON.down;
    b.append(d);
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!menu.hidden && menuFor && menuFor.anchor === b) { closeMenu(); return; }
      closeMenu();
      showMenu(b, Object.keys(WINDOWS).map((w) => ({ label: t("winLast", t("win")[w]), current: w === laneWin, run: () => { laneWin = w; ls.set(WIN_KEY, w); renderLanes(); } })), { anchor: b }, t("winAria"));
    });
    return b;
  }
  function renderLanes() {
    const box = $("#agv-lanes");
    const now = vnow();
    const d = laneData(now);
    const fr = frame(t("lanesTitle"), ICON.sparkle);
    const nRun = d.agents.filter((a) => a.running).length, nWait = d.agents.filter((a) => a.waiting).length;
    if (nRun) stat(fr.left, `<i class="sdot is-run"></i>${esc(t("nRunning", nRun))}`);
    if (nWait) stat(fr.left, `<i class="sdot is-wait"></i>${esc(t("nNeedsYou", nWait))}`, "is-wait");
    fr.right.append(winButton());
    box.replaceChildren(fr.f);
    if (!d.agents.length) { fr.card.append(el("p", "ag-empty", t("lanesEmpty"))); lanesState = null; return; }
    const grid = el("div", "ln-grid");
    const names = el("div", "ln-names");
    names.append(el("div", "ln-axis-pad"));
    const track = el("div", "ln-track");
    const axis = el("div", "ln-axis");
    const rowsBox = el("div", "ln-rows");
    const rowOf = new Map();
    // Runs that overlap in one agent's lane (a lead often drives two at once) stack on extra tracks.
    const ends = new Map();
    for (const b of [...d.vis].sort((p, q) => p.start - q.start)) {
      const arr = ends.get(b.agent) || [];
      const end = b.open ? now : b.end;
      let k = arr.findIndex((e) => e <= b.start);
      if (k < 0) { k = Math.min(arr.length, LN_MAX_TRACKS - 1); if (k === arr.length) arr.push(end); else arr[k] = Math.max(arr[k], end); } else arr[k] = end;
      b.track = k;
      ends.set(b.agent, arr);
    }
    let top = 0;
    d.agents.forEach((a, i) => {
      const nm = el("div", "ln-name");
      nm.append(logoTile(makerOf(a.model), 32, "is-round"));
      const who = el("div", "ln-who");
      const b = el("b");
      b.append(badgeNode(a.name));
      if (a.waiting) b.append(el("span", "ln-tag is-wait", t("needsYou")));
      else if (!a.running) b.append(el("span", "ln-tag", t("idle")));
      who.append(b, el("small", "", modelShort(a.model)));
      nm.append(who);
      nm.title = a.name;
      const h = LN_ROW + ((ends.get(a.name) || [0]).length - 1) * LN_TRACK;
      nm.style.height = h + "px";
      names.append(nm);
      const row = el("div", "ln-row");
      row.style.height = h + "px";
      rowsBox.append(row);
      rowOf.set(a.name, { row, nm, i, top });
      top += h;
    });
    const ticks = [];
    const step = WIN_TICK[laneWin];
    for (let k = d.span - step; k > 0; k -= step) {
      const mins = Math.round(k / 60000);
      const tk = el("span", "ln-tick", mins < 60 ? `−${mins}m` : mins % 60 ? `−${Math.floor(mins / 60)}h ${mins % 60}m` : `−${mins / 60}h`);
      axis.append(tk);
      const gl = el("div", "ln-gl");
      rowsBox.append(gl);
      ticks.push({ k, tk, gl });
    }
    axis.append(el("span", "ln-now", t("nowTag")));
    // Hand-offs sit under the blocks, so a line never strikes through a name.
    const hand = svgEl("svg", { class: "ln-hand", "aria-hidden": "true" });
    rowsBox.prepend(hand);
    const items = d.vis.map((b) => {
      const btn = el("button", "ln-block" + (b.est && b.s === "done" ? " is-est" : ""));
      btn.type = "button";
      btn.dataset.s = b.s;
      btn.style.top = LN_PAD + b.track * LN_TRACK + "px";
      if (b.tools.length) { const lg = el("span", "ln-logos"); for (const k of b.tools.slice(0, 2)) lg.append(ico(k)); btn.append(lg); }
      btn.append(el("span", "ln-label", b.labels[b.labels.length - 1]));
      const more = el("span", "ln-more");
      more.hidden = true;
      btn.append(more);
      if (b.s === "wait") { const nd = el("span", "ln-need"); nd.innerHTML = ICON.warn; nd.append(t("needsYou")); nd.title = b.need; btn.append(nd); }
      btn.setAttribute("aria-label", `${b.agent} · ${b.labels.join(", ")} · ${b.run.title}`);
      const it = { b, btn, more };
      btn.addEventListener("click", (ev) => { ev.stopPropagation(); laneTip(btn, it.tip || b); });
      rowOf.get(b.agent).row.append(btn);
      return it;
    });
    const itemOf = new Map(items.map((it) => [it.b, it]));
    const tracks = new Map();
    for (const it of items) { const k = it.b.agent + "|" + it.b.track; if (!tracks.has(k)) tracks.set(k, []); tracks.get(k).push(it); }
    for (const list of tracks.values()) list.sort((p, q) => p.b.start - q.b.start);
    const paths = d.hand.map(([a, b]) => {
      const g = svgEl("g", { class: "ln-link" + (b.s === "running" || b.s === "wait" ? " is-live" : "") });
      const p = svgEl("path");
      const dot = svgEl("circle", { r: 2.5 });
      g.append(p, dot);
      hand.append(g);
      return { a, b, g, p, dot };
    });
    // Pointing at a block brings its whole run forward: the run's other blocks in every lane and its hand-offs light
    // up, other runs fade, and the agent's row gets a soft band. A folded block speaks for every run folded into it.
    const runsOf = (it) => new Set((it.group ? it.group.m : [it]).map((m) => m.b.run));
    // Pointing at an agent's name does the same for every run that agent worked on in the window.
    // The pointer wins over keyboard focus; leaving one target never clears another's highlight.
    let hover = null, focus = null;
    const paint = () => {
      const on = hover || focus;
      rowsBox.classList.toggle("is-focus", !!on);
      for (const x of items) x.btn.classList.toggle("is-mate", !!on && [...runsOf(x)].some((r) => on.runs.has(r)));
      for (const l of paths) l.g.classList.toggle("is-hot", !!on && on.runs.has(l.a.run));
      const band = on && rowOf.get(on.agent);
      for (const ro of rowOf.values()) { ro.row.classList.toggle("is-band", ro === band); ro.nm.classList.toggle("is-band", ro === band); }
    };
    const bind = (node, target, focusable) => {
      let mine = null;
      node.addEventListener("pointerenter", () => { hover = mine = target(); paint(); });
      node.addEventListener("pointerleave", () => { if (hover === mine) hover = null; paint(); });
      if (!focusable) return;
      let held = null;
      node.addEventListener("focus", () => { focus = held = target(); paint(); });
      node.addEventListener("blur", () => { if (focus === held) focus = null; paint(); });
    };
    for (const it of items) bind(it.btn, () => ({ runs: runsOf(it), agent: it.b.agent }), true);
    for (const [name, ro] of rowOf) bind(ro.nm, () => ({ runs: new Set(items.filter((x) => x.b.agent === name).map((x) => x.b.run)), agent: name }), false);
    track.append(axis, rowsBox);
    grid.append(names, track);
    fr.card.append(grid);
    // Names are measured in the page font, so measure again once it has loaded.
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => { if (lanesState && lanesState.items === items) { for (const it of items) it.fit = null; layoutLanes(); } });
    lanesState = { d, items, itemOf, tracks: [...tracks.values()], ticks, paths, track, rowOf };
    layoutLanes();
  }
  function layoutLanes() {
    const st = lanesState;
    if (!st) return;
    const now = vnow();
    const from = now - st.d.span;
    const w = st.track.clientWidth;
    if (!w) return;
    const pad = 28;
    const x = (ms) => ((ms - from) / st.d.span) * (w - pad);
    const gap = (WIN_TICK[laneWin] / st.d.span) * w;
    const every = Math.max(1, Math.ceil(64 / Math.max(1, gap)));
    st.ticks.forEach(({ k, tk, gl }, i) => {
      const px = ((st.d.span - k) / st.d.span) * (w - pad);
      tk.style.left = px + "px";
      gl.style.left = px + "px";
      tk.style.visibility = every === 1 || (st.ticks.length - 1 - i) % every === every - 1 ? "" : "hidden";
    });
    const span = (b) => {
      const r = Math.min(w - pad, x(b.open ? now : b.end));
      // A block that waits for you is always wide enough to say so, reaching back from where it ends.
      const l = b.s === "wait" ? Math.min(x(b.start), r - 128) : x(b.start);
      return [l, Math.max(l + 6, r)];
    };
    // How wide each block's name is, measured once.
    for (const it of st.items) {
      if (it.fit != null) continue;
      it.btn.hidden = false;
      it.btn.style.width = "max-content";
      it.fit = Math.min(LN_CHIP_MAX, Math.ceil(it.btn.getBoundingClientRect().width) + 2);
    }
    // Every block is wide enough to hold its name, so none is an empty box. Short work that sits too close
    // to the next block to name both folds into one block, which names the most pressing of them and counts the rest.
    const URGENT = { wait: 3, running: 2, failed: 1, done: 0 };
    const headOf = (m) => m.reduce((h, it) => (URGENT[it.b.s] > URGENT[h.b.s] || (URGENT[it.b.s] === URGENT[h.b.s] && it.b.start >= h.b.start) ? it : h));
    for (const list of st.tracks) {
      const groups = [];
      for (const it of list) {
        const [l, r] = span(it.b);
        const g = groups[groups.length - 1];
        if (g && l < g.right + 6) {
          g.m.push(it);
          g.r = Math.max(g.r, r);
          g.head = headOf(g.m);
          g.right = Math.max(g.r, g.l + Math.min(LN_CHIP_MAX, g.head.fit + 26));
        } else groups.push({ l, r, right: Math.max(r, l + it.fit), m: [it], head: it });
      }
      // The last block may run past now; it reaches back instead.
      const last = groups[groups.length - 1];
      if (last && last.right > w - pad) {
        const prev = groups[groups.length - 2];
        last.l = Math.max(prev ? prev.right + 6 : 0, Math.min(last.l, w - pad - (last.right - last.l)));
        last.right = w - pad;
      }
      for (const g of groups) {
        for (const it of g.m) {
          it.group = g;
          if (it !== g.head) { it.btn.hidden = true; continue; }
          const { btn, more } = it;
          btn.hidden = g.right < 0;
          btn.style.left = g.l + "px";
          btn.style.width = g.right - g.l + "px";
          more.hidden = g.m.length < 2;
          if (!more.hidden) more.textContent = "+" + (g.m.length - 1);
          it.tip = g.m.length > 1 ? { ...it.b, labels: g.m.flatMap((m) => m.b.labels) } : null;
        }
      }
    }
    const at = (b) => st.itemOf.get(b).group;
    for (const { a, b, p, dot } of st.paths) {
      const ra = st.rowOf.get(a.agent), rb = st.rowOf.get(b.agent);
      if (!ra || !rb) continue;
      const yOf = (r, blk) => r.top + LN_PAD + blk.track * LN_TRACK + LN_BLOCK / 2;
      const ga = at(a), gb = at(b);
      const x1 = ga.right, y1 = yOf(ra, a);
      const x2 = gb.l, y2 = yOf(rb, b);
      if (ga === gb || (x1 < 0 && x2 < 0)) { p.setAttribute("d", ""); dot.setAttribute("cx", -99); continue; }
      const vy = y2 > y1 ? 1 : -1;
      let d;
      // Out of the end of one block and into the start of the next, as an S the way the ref draws it.
      if (x2 - x1 >= 2 * LN_CURVE) d = `M${x1},${y1} C${x1 + LN_CURVE},${y1} ${x2 - LN_CURVE},${y2} ${x2},${y2}`;
      // Work handed on while the first block still ran leaves from that block's start and runs down the free lane
      // to the left of both blocks, so it never crosses a name.
      else {
        const xv = Math.min(ga.l, x2) - 10;
        d = `M${ga.l},${y1} L${xv + 6},${y1} Q${xv},${y1} ${xv},${y1 + vy * 6} L${xv},${y2 - vy * 6} Q${xv},${y2} ${xv + 6},${y2} L${x2},${y2}`;
      }
      p.setAttribute("d", d);
      dot.setAttribute("cx", x2);
      dot.setAttribute("cy", y2);
    }
  }
  let tipEl = null, tipFor = null;
  function laneTip(btn, b) {
    hideTip();
    if (tipFor === btn) { tipFor = null; return; }
    tipFor = btn;
    tipEl = el("div", "ln-tip");
    tipEl.setAttribute("role", "tooltip");
    const now = vnow();
    tipEl.append(el("b", "", b.run.title || t("untitled")));
    tipEl.append(el("span", "", `${b.agent} · ${stamp(b.start, now)} – ${b.open ? t("nowTag") : stamp(b.end, now)} · ${fmtDur((b.open ? now : b.end) - b.start)}${b.est ? " · " + t("estimated") : ""}`));
    if (b.need) tipEl.append(el("span", "ln-tip-need", "▲ " + b.need));
    const ul = el("ul");
    for (const l of b.labels.slice(-5)) ul.append(el("li", "", l));
    tipEl.append(ul);
    document.body.append(tipEl);
    const r = btn.getBoundingClientRect();
    const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    tipEl.style.left = Math.max(8, Math.min(r.left, window.innerWidth - tw - 8)) + "px";
    tipEl.style.top = (r.top - th - 8 > 8 ? r.top - th - 8 : r.bottom + 8) + "px";
  }
  function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; } }
  document.addEventListener("click", () => { if (tipEl) { hideTip(); tipFor = null; } });
  window.addEventListener("scroll", hideTip, { passive: true });

  // ---------- Agent Tree: who started whom, as one live tree ----------
  // A lead run hands steps to agents. An agent that writes a run of its own (same project, while that step ran)
  // becomes a branch, and its own agents hang below it, so a tree goes as deep as the agents went.
  const treeOpen = new Map();
  const treeStepsOpen = new Map();
  const treeSeen = new Set();
  let treeRootId = null;
  const TREE_SLACK = 10 * 60000;
  const finished = (s) => s.status === "done" || s.status === "skipped";
  function treeForest(now) {
    const list = viewRuns().filter((r) => runStart(r) && runEnd(r, now) >= now - DAY);
    const byAgent = new Map();
    for (const r of list) { if (!byAgent.has(r.agent)) byAgent.set(r.agent, []); byAgent.get(r.agent).push(r); }
    const claimed = new Set();
    const kidsOf = new Map();
    for (const r of [...list].sort((a, b) => runStart(a) - runStart(b))) {
      const tl = timeline(r, now);
      const groups = new Map();
      r.steps.forEach((s, i) => { if (s.agent && s.agent !== r.agent) { if (!groups.has(s.agent)) groups.set(s.agent, []); groups.get(s.agent).push(i); } });
      const kids = [];
      for (const [agent, idx] of groups) {
        const spans = idx.map((i) => tl[i]).filter(Boolean);
        const from = spans.length ? Math.min(...spans.map((x) => x.start)) : runStart(r);
        const to = spans.length ? Math.max(...spans.map((x) => x.end)) : runEnd(r, now);
        let best = null, gap = Infinity;
        for (const c of byAgent.get(agent) || []) {
          if (c === r || claimed.has(c.id) || c.project !== r.project) continue;
          const cs = runStart(c);
          if (cs < from - TREE_SLACK || cs > to + TREE_SLACK) continue;
          if (Math.abs(cs - from) < gap) { best = c; gap = Math.abs(cs - from); }
        }
        if (best) claimed.add(best.id);
        kids.push({ agent, idx, run: best });
      }
      kidsOf.set(r.id, kids);
    }
    return { list, kidsOf, roots: list.filter((r) => !claimed.has(r.id)) };
  }
  function runNode(f, run, now, depth, seen) {
    seen.add(run.id);
    const need = needsYou(run, now);
    const n = {
      key: run.id, run, name: run.agent || "Agent", model: run.model, task: run.title || t("untitled"), tools: runTools(run, 3),
      status: need ? "wait" : isLive(run, now) ? "running" : run.status, need,
      time: runEnd(run, now) - runStart(run), done: run.steps.filter(finished).length, total: run.steps.length, kids: [],
    };
    const tl = timeline(run, now), live = isLive(run, now);
    // A question set on one step belongs to that step; one set on the run belongs to whichever step is under way.
    const own = run.steps.some((s) => s.status === "running" && s.needs);
    n.steps = run.steps.map((s, i) => treeStep(s, tl[i], live, n, own));
    for (const k of f.kidsOf.get(run.id) || []) {
      if (k.run && !seen.has(k.run.id) && depth < 5) n.kids.push(runNode(f, k.run, now, depth + 1, seen));
      else n.kids.push(stepsNode(run, k, now));
    }
    return n;
  }
  // An agent known only from the lead's steps: its task is the step it is on, or the last one it did. It waits for
  // you only when its own step says so; a run that waits marks the agent who owns the run.
  function stepsNode(run, k, now) {
    const tl = timeline(run, now);
    const arr = k.idx.map((i) => ({ s: run.steps[i], sp: tl[i] }));
    const live = isLive(run, now);
    const asks = arr.find((x) => x.s.status === "running" && x.s.needs);
    const need = asks ? (asks.s.needs === "?" ? t("needsYou") : asks.s.needs) : "";
    const status = arr.some((x) => x.s.status === "running") ? (need ? "wait" : live ? "running" : "stopped")
      : arr.some((x) => x.s.status === "failed") ? "failed" : arr.every((x) => finished(x.s)) ? "done" : "queued";
    const on = arr.find((x) => x.s.status === "running") || [...arr].reverse().find((x) => x.s.status !== "queued") || arr[0];
    const tools = [];
    for (const x of arr) for (const tk of stepTools(run, x.s)) if (!tools.includes(tk)) tools.push(tk);
    return {
      key: run.id + "|" + k.agent, run, name: k.agent, model: on.s.model || run.model, task: on.s.label, tools: tools.slice(0, 3), status, need: status === "wait" ? need : "",
      time: arr.reduce((sum, x) => sum + (x.sp ? x.sp.end - x.sp.start : 0), 0), done: arr.filter((x) => finished(x.s)).length, total: arr.length, kids: [],
      steps: arr.map((x) => treeStep(x.s, x.sp, live, { name: k.agent, need, status }, true)),
    };
  }
  // One step as the tree lists it. A running step waits for you when it says so, or when its run does.
  function treeStep(s, sp, live, n, own) {
    let st = s.status;
    if (st === "running") st = s.needs || (!own && n.status === "wait") ? "wait" : live ? "running" : "stopped";
    const need = st === "wait" ? (s.needs && s.needs !== "?" ? s.needs : n.need || t("needsYou")) : "";
    return { label: s.label || t("untitled"), st, ms: sp && st !== "queued" && st !== "skipped" ? sp.end - sp.start : 0, agent: s.agent && s.agent !== n.name ? s.agent : "", need };
  }
  const ACTIVE = new Set(["running", "wait", "failed"]);
  function treeWalk(n, fn, depth = 0) { fn(n, depth); for (const k of n.kids) treeWalk(k, fn, depth + 1); }
  // Branches open by default while something in them is under way, waits for you or failed; finished ones fold.
  function treeIsOpen(n, depth) {
    if (treeOpen.has(n.key)) return treeOpen.get(n.key);
    if (depth === 0) return true;
    let act = false;
    treeWalk(n, (x) => { if (ACTIVE.has(x.status)) act = true; });
    return act;
  }
  function treeCard(n, depth) {
    const node = el("div", "tr-node");
    node.dataset.s = n.status;
    node.dataset.key = n.key;
    node.setAttribute("role", "treeitem");
    node.setAttribute("aria-level", String(depth + 1));
    node.setAttribute("aria-label", `${n.name} · ${n.task}`);
    const card = el("div", "tr-card");
    const head = el("div", "tr-head");
    head.append(logoTile(makerOf(n.model), 26));
    const nm = el("div", "tr-name");
    nm.append(badgeNode(n.name), el("small", "", modelShort(n.model)));
    const sp = statusPill(n.status);
    if (n.need) sp.title = n.need;
    head.append(nm, sp);
    const task = el("p", "tr-task");
    if (n.tools.length) task.append(logoStack(n.tools, 18));
    task.append(document.createTextNode(n.task));
    task.title = n.task;
    card.append(head, task);
    if (n.need && n.status === "wait") { const q = el("p", "tr-need", n.need); q.title = n.need; card.append(q); }
    const foot = el("div", "tr-foot");
    // The time and step count open the card's steps. Cards that are working, wait for you or failed show them from the start.
    const showSteps = n.steps.length > 0 && (treeStepsOpen.has(n.key) ? treeStepsOpen.get(n.key) : ACTIVE.has(n.status));
    const left = el("button", "tr-steps-btn");
    left.type = "button";
    left.innerHTML = `<b>${esc(fmtDur(n.time))}</b> · ${esc(t("agentRunSteps", n.done, n.total))}`;
    if (n.steps.length) {
      const cv = el("i");
      cv.innerHTML = ICON.chev;
      left.append(cv);
      left.setAttribute("aria-expanded", String(showSteps));
      left.setAttribute("aria-label", t("treeSteps", n.total, n.name));
      left.addEventListener("click", () => { treeStepsOpen.set(n.key, !showSteps); renderTree(); });
    } else left.disabled = true;
    foot.append(left);
    if (n.kids.length) {
      const open = treeIsOpen(n, depth);
      const fold = el("button", "tr-fold" + (open ? "" : " is-folded"));
      fold.type = "button";
      fold.append(el("span", "", open ? String(n.kids.length) : "+" + n.kids.length));
      const cv = el("i");
      cv.innerHTML = open ? ICON.down : ICON.chev;
      fold.append(cv);
      fold.setAttribute("aria-expanded", String(open));
      fold.setAttribute("aria-label", t("treeShow", n.kids.length, n.name));
      fold.addEventListener("click", () => { treeOpen.set(n.key, !open); renderTree(); });
      foot.append(fold);
    }
    node.append(card);
    if (showSteps) node.append(treeStepList(n));
    node.append(foot);
    return node;
  }
  const STEP_ICON = { done: "check", failed: "x", wait: "warn", stopped: "clock" };
  function treeStepList(n) {
    const ul = el("ul", "tr-steps");
    for (const s of n.steps) {
      const li = el("li", "tr-step");
      li.dataset.s = s.st;
      const ic = el("i", "si");
      if (s.st === "running") ic.append(el("i", "spin12"));
      else if (STEP_ICON[s.st]) ic.innerHTML = ICON[STEP_ICON[s.st]];
      else ic.append(el("i", "si-dot"));
      const lab = el("span", "tr-step-l", s.label);
      li.title = s.label;
      li.append(ic, lab, el("time", "", s.ms ? fmtDur(s.ms) : ""));
      // The card already shows its own question, so the step only repeats one that differs.
      const need = s.need && s.need !== n.need ? s.need : "";
      if (s.agent || need) {
        const sub = el("span", "tr-step-sub");
        if (s.agent) sub.append(badgeNode(s.agent));
        if (need) { const q = el("span", "tr-step-need", need); q.title = need; sub.append(q); }
        li.append(sub);
      }
      ul.append(li);
    }
    // A long list keeps the step under way in sight.
    requestAnimationFrame(() => { const cur = ul.querySelector('[data-s="running"], [data-s="wait"], [data-s="failed"]'); if (cur && ul.scrollHeight > ul.clientHeight) ul.scrollTop = cur.offsetTop - ul.clientHeight / 2; });
    return ul;
  }
  // One branch: the card, then its agents. Under the root they sit side by side; deeper down they stack on a rail.
  function treeBranch(n, depth, fresh) {
    const br = el("div", "tr-br" + (depth === 0 ? " is-root" : ""));
    const card = treeCard(n, depth);
    if (!treeSeen.has(n.key)) { if (depth > 0) fresh.push(card); treeSeen.add(n.key); }
    br.append(card);
    if (n.kids.length && treeIsOpen(n, depth)) {
      const box = el("div", depth === 0 ? "tr-kids" : "tr-sub");
      box.setAttribute("role", "group");
      for (const k of n.kids) box.append(treeBranch(k, depth + 1, fresh));
      br.append(box);
    }
    return br;
  }
  function treeRoots(now) {
    const f = treeForest(now);
    const trees = f.roots.map((r) => { const n = runNode(f, r, now, 0, new Set()); let size = 0; treeWalk(n, () => size++); return { n, size, live: isLive(r, now), end: runEnd(r, now) }; });
    trees.sort((a, b) => (b.live - a.live) || (b.size > 1) - (a.size > 1) || b.end - a.end);
    return trees;
  }
  function treePicker(trees, cur) {
    const b = el("button", "vf-btn tr-pick");
    b.type = "button";
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");
    b.title = t("tPick");
    b.append(el("span", "", cur.n.task));
    const d = el("i", "vf-caret");
    d.innerHTML = ICON.down;
    b.append(d);
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!menu.hidden && menuFor && menuFor.anchor === b) { closeMenu(); return; }
      closeMenu();
      const now = vnow();
      showMenu(b, trees.slice(0, 30).map((x) => ({
        label: `${x.n.task} · ${x.size > 1 ? t("treeAgents", x.size) + " · " : ""}${x.live ? STR[lang].runStatus.running : ago(x.end, now)}`,
        current: x === cur,
        run: () => { treeRootId = x.n.key; renderTree(); },
      })), { anchor: b }, t("tPick"));
    });
    return b;
  }
  function renderTree() {
    const box = $("#agv-tree");
    const now = vnow();
    const trees = treeRoots(now);
    const fr = frame(t("lanesTitle"), ICON.sparkle, "", true);
    fr.f.classList.add("is-tree");
    box.replaceChildren(fr.f);
    if (!trees.length) { fr.card.append(el("p", "ag-empty", t("treeEmpty"))); treeDraw = () => {}; return; }
    // The tree you picked stays; otherwise the busiest live one.
    const cur = trees.find((x) => x.n.key === treeRootId) || trees[0];
    fr.left.append(treePicker(trees, cur));
    const all = [];
    treeWalk(cur.n, (x) => all.push(x));
    const nRun = all.filter((x) => x.status === "running").length;
    const nWait = all.filter((x) => x.status === "wait");
    const nBad = all.filter((x) => x.status === "failed");
    stat(fr.right, esc(t("treeAgents", all.length)));
    if (nRun) stat(fr.right, esc(t("nRunning", nRun)), "is-run");
    const jump = (kind, nodes, label) => {
      const b = el("button", "pill pill-" + kind + " tr-jump");
      b.type = "button";
      b.append(el("span", "", label));
      const d = el("i", "pico");
      d.innerHTML = ICON.down;
      b.append(d);
      // Opens every branch on the way down and points at the first card in that state.
      b.addEventListener("click", () => {
        const target = nodes[0];
        const path = (n, trail) => { if (n === target) return trail; for (const k of n.kids) { const p = path(k, trail.concat(n)); if (p) return p; } return null; };
        for (const n of path(cur.n, []) || []) treeOpen.set(n.key, true);
        renderTree();
        const el2 = $(`#agv-tree .tr-node[data-key="${CSS.escape(target.key)}"]`);
        if (el2) { el2.scrollIntoView({ behavior: motion() ? "smooth" : "auto", block: "center" }); el2.classList.remove("is-flash"); void el2.offsetWidth; el2.classList.add("is-flash"); }
      });
      fr.right.append(b);
    };
    if (nWait.length) jump("wait", nWait, t("nNeedsYou", nWait.length));
    if (nBad.length) jump("bad", nBad, t("nFailed", nBad.length));
    stat(fr.right, `<b>${esc(fmtDur(cur.n.time))}</b>`);
    const canvas = el("div", "tr-canvas");
    const inner = el("div", "tr-inner");
    inner.setAttribute("role", "tree");
    inner.setAttribute("aria-label", cur.n.task);
    const svg = svgEl("svg", { class: "tr-svg", "aria-hidden": "true" });
    const fresh = [];
    // The dots sit on the cards' edges, so they get a layer above the cards; the lines stay below.
    const dots = svgEl("svg", { class: "tr-svg tr-dots", "aria-hidden": "true" });
    inner.append(svg, treeBranch(cur.n, 0, fresh), dots);
    canvas.append(inner);
    fr.card.append(canvas);
    // The lead's agents sit side by side, in as many rows as the width needs.
    const kidsBox = $(".tr-kids", inner);
    // Rows are balanced: six agents that need two rows sit three and three, not four and two.
    if (kidsBox) {
      const n = kidsBox.children.length, fit = Math.max(1, Math.floor((canvas.clientWidth - 16 + 8) / 254));
      kidsBox.style.setProperty("--cols", Math.ceil(n / Math.ceil(n / fit)));
    }
    treeDraw = () => drawTree(inner, svg, dots, fresh);
    requestAnimationFrame(() => { treeDraw(); fresh.length = 0; });
    treeRO.disconnect();
    treeRO.observe(inner);
    if (motion()) fresh.forEach((c, i) => rowIn(c, 200 + i * 80));
  }
  let treeDraw = () => {};
  const treeRO = new ResizeObserver(() => requestAnimationFrame(() => treeDraw()));
  // Connectors: a bus from the root's dot to the agents beside each other, and a rail down the left for deeper levels.
  function drawTree(inner, svg, dots, fresh) {
    const ir = inner.getBoundingClientRect();
    if (!ir.width) return;
    for (const v of [svg, dots]) { v.setAttribute("viewBox", `0 0 ${ir.width} ${ir.height}`); v.replaceChildren(); }
    const X = (v) => v - ir.left, Y = (v) => v - ir.top;
    for (const br of inner.querySelectorAll(".tr-br")) {
      const box = br.querySelector(":scope > .tr-kids, :scope > .tr-sub");
      if (!box) continue;
      const pr = br.firstElementChild.getBoundingClientRect();
      const kids = [...box.children].map((k) => k.firstElementChild);
      const rects = kids.map((k) => k.getBoundingClientRect());
      const stacked = box.classList.contains("tr-sub") || rects.every((r) => Math.abs(r.left - rects[0].left) < 2);
      // As in the ref: the dot sits on the card's bottom edge; a rail drops 21px in from its left.
      const x0 = stacked ? X(pr.left) + 21 : X(pr.left + pr.width / 2), y0 = Y(pr.bottom);
      // More than one row: a trunk runs down the gap between columns nearest the lead, a bus under each row.
      const tops = [...new Set(rects.map((r) => Math.round(r.top)))].sort((a, b) => a - b);
      let trunk = null;
      if (!stacked && tops.length > 1) {
        const row1 = rects.filter((r) => Math.abs(r.top - tops[0]) < 4).sort((a, b) => a.left - b.left);
        const gaps = row1.slice(1).map((r, i) => X((row1[i].right + r.left) / 2));
        const gx = gaps.reduce((b, g) => (Math.abs(g - x0) < Math.abs(b - x0) ? g : b), gaps[0] ?? x0);
        const busY = (top) => Y(top) - 20;
        trunk = { gx, busY };
        const p = svgEl("path", { d: `M${x0},${y0} V${busY(tops[0])} H${gx} V${busY(tops[tops.length - 1])}` });
        svg.insertBefore(p, svg.firstChild);
      }
      kids.forEach((k, i) => {
        const kr = rects[i];
        let d;
        if (trunk) {
          const x1 = X(kr.left + kr.width / 2), by = trunk.busY(kr.top), r = Math.min(8, Math.abs(x1 - trunk.gx) / 2), sx = x1 > trunk.gx ? 1 : -1;
          d = `M${trunk.gx},${by} H${x1 - sx * r} Q${x1},${by} ${x1},${by + r} V${Y(kr.top)}`;
        } else if (stacked) {
          const ky = Y(kr.top) + 20, kx = X(kr.left);
          d = kx - x0 > 2 ? `M${x0},${y0} V${ky - 1.5} Q${x0},${ky} ${x0 + 1.5},${ky} H${kx}` : `M${x0},${y0} V${Y(kr.top)}`;
        } else {
          const x1 = X(kr.left + kr.width / 2), y1 = Y(kr.top), mid = y0 + Math.max(10, (y1 - y0) / 2);
          const r = Math.min(8, Math.abs(x1 - x0) / 2), sx = x1 > x0 ? 1 : -1;
          d = Math.abs(x1 - x0) < 1 ? `M${x0},${y0} V${y1}` : `M${x0},${y0} V${mid} H${x1 - sx * r} Q${x1},${mid} ${x1},${mid + r} V${y1}`;
        }
        const p = svgEl("path", { d });
        if (k.dataset.s === "queued" || k.dataset.s === "stopped") p.classList.add("is-muted");
        svg.insertBefore(p, svg.firstChild);
        if (fresh.includes(k) && motion()) { p.style.setProperty("--len", p.getTotalLength()); p.classList.add("is-new"); }
      });
      dots.append(svgEl("circle", { cx: x0, cy: y0, r: 3.25 }));
    }
  }

  // ---------- Trace Waterfall: one run on a timeline ----------
  let traceId = null, traceSel = null, traceState = null;
  const traceFold = new Set();
  const traceSeen = new Set();
  function traceRuns() {
    const now = vnow();
    return viewRuns().filter((r) => r.steps.length).sort((a, b) => (isLive(b, now) - isLive(a, now)) || runEnd(b, now) - runEnd(a, now)).slice(0, 25);
  }
  function traceRun() {
    const list = traceRuns();
    return (traceId && list.find((r) => r.id === traceId)) || list[0] || null;
  }
  function niceRange(ms) {
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880].map((m) => m * 60000);
    const dur = Math.max(ms, 60000);
    const step = steps.find((s) => dur / s <= 5) || steps[steps.length - 1];
    return { range: Math.max(Math.ceil(dur / step), 2) * step + step * 0.25, step };
  }
  const tickLabel = (ms) => (ms === 0 ? "0" : ms < 3600000 ? Math.round(ms / 60000) + "m" : ms % 3600000 ? `${Math.floor(ms / 3600000)}h ${Math.round((ms % 3600000) / 60000)}m` : ms / 3600000 + "h");
  function renderTrace() {
    const box = $("#agv-trace");
    const run = RP.on && traceId ? traceRuns().find((r) => r.id === traceId) || null : traceRun();
    const now = vnow();
    if (!run) {
      const fr = frame(t("traceTitle"), ICON.sparkle);
      fr.card.append(el("p", "ag-empty", RP.on ? t("rpNotYet") : t("traceEmpty")));
      box.replaceChildren(fr.f);
      traceState = null;
      return;
    }
    traceId = run.id;
    const live = isLive(run, now);
    const fr = frame(t("traceTitle"), ICON.sparkle, run.title || t("untitled"));
    fr.right.append(live ? pill("live", "Live") : isStale(run, now) ? pill("wait", t("runStale")) : statusPill(run.status === "done" ? "done" : run.status === "failed" ? "failed" : "stopped"));
    const tl = timeline(run, now);
    const agents = [...new Set(run.steps.map((s) => s.agent || run.agent || "Agent"))];
    const nums = el("div", "wf-nums");
    const numDur = el("b", live ? "shimmer" : "", "");
    const mk = (label, b, cls) => { const d = el("div", "wf-num" + (cls ? " " + cls : "")); d.append(el("span", "", label), b); nums.append(d); };
    mk(t("tDuration"), numDur);
    const fin = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    const sb = el("b"); sb.innerHTML = `${fin}<small>/${run.steps.length}</small>`; mk(t("tSteps"), sb);
    mk(t("tAgents"), el("b", "", String(agents.length)));
    const kinds = run.steps.map((s) => stepKind(run, s));
    mk(t("tLlm"), el("b", "", String(kinds.filter((k) => k === "llm").length)));
    mk(t("tTool"), el("b", "", String(kinds.filter((k) => k === "tool").length)));
    const failed = run.steps.filter((s) => s.status === "failed").length;
    mk(t("tErrors"), el("b", "", String(failed)), failed ? "is-bad" : "");
    fr.card.append(nums);
    const grid = el("div", "wf-grid");
    grid.setAttribute("role", "tree");
    grid.setAttribute("aria-label", run.title || t("untitled"));
    const axis = el("div", "wf-axis");
    grid.append(el("div", "wf-h", t("tSpan")), axis);
    const rows = [];
    const t0 = run.startedAt || (tl.find(Boolean) || { start: now }).start;
    const multi = agents.length > 1;
    const slowest = (() => {
      let best = -1, bi = -1;
      run.steps.forEach((s, i) => { const sp = tl[i]; if (sp && s.status === "done" && !sp.est && sp.end - sp.start > best) { best = sp.end - sp.start; bi = i; } });
      return bi;
    })();
    rows.push({ key: "run", lvl: 0, kind: "agent", name: run.agent || "Agent", sub: modelShort(run.model), icon: makerOf(run.model), status: live ? "running" : run.status, start: t0, end: () => runEnd(run, vnow()), group: true, kids: run.steps.length });
    const stepRow = (s, i, lvl) => {
      const sp = tl[i];
      const tools = stepTools(run, s, 1);
      rows.push({
        key: "s" + i, lvl, kind: stepKind(run, s), name: s.label, sub: tools.length ? ICON_NAMES[tools[0]] || "" : modelShort(s.model || run.model),
        icon: stepIcon(run, s), status: s.status, start: sp ? sp.start : null, end: sp ? (s.status === "running" && live ? () => vnow() : sp.end) : null,
        est: sp ? sp.est : false, slow: i === slowest, step: s, i,
      });
    };
    const foldKey = (k) => run.id + "|" + k;
    if (multi) {
      for (const a of agents) {
        const idx = run.steps.map((s, i) => i).filter((i) => (run.steps[i].agent || run.agent || "Agent") === a);
        const spans = idx.map((i) => tl[i]).filter(Boolean);
        const st = idx.some((i) => run.steps[i].status === "running") ? (live ? "running" : "done") : idx.some((i) => run.steps[i].status === "failed") ? "failed" : idx.every((i) => run.steps[i].status === "queued") ? "queued" : "done";
        const gk = "g:" + a;
        const m0 = (run.steps[idx[0]] || {}).model || run.model;
        rows.push({ key: gk, lvl: 1, kind: "agent", name: a, sub: modelShort(m0), icon: makerOf(m0), status: st, start: spans.length ? Math.min(...spans.map((x) => x.start)) : null, end: spans.length ? (st === "running" ? () => vnow() : Math.max(...spans.map((x) => x.end))) : null, group: true, kids: idx.length, idx });
        if (!traceFold.has(foldKey(gk))) for (const i of idx) stepRow(run.steps[i], i, 2);
      }
    } else run.steps.forEach((s, i) => stepRow(s, i, 1));
    const cells = [];
    for (const r of rows) {
      const name = el("div", "wf-name" + (traceSel === r.key ? " is-on" : ""));
      name.style.setProperty("--lvl", r.lvl);
      name.dataset.lvl = r.lvl;
      name.dataset.k = r.kind;
      name.setAttribute("role", "treeitem");
      name.setAttribute("aria-level", String(r.lvl + 1));
      name.tabIndex = 0;
      if (r.group && r.key !== "run") {
        const open = !traceFold.has(foldKey(r.key));
        const c = el("button", "wf-chev");
        c.type = "button";
        c.innerHTML = ICON.chev;
        c.setAttribute("aria-expanded", String(open));
        c.setAttribute("aria-label", r.name);
        c.addEventListener("click", (ev) => { ev.stopPropagation(); const k = foldKey(r.key); if (traceFold.has(k)) traceFold.delete(k); else traceFold.add(k); renderTrace(); });
        name.append(c);
        name.setAttribute("aria-expanded", String(open));
      } else if (r.key === "run") { const c = el("span", "wf-chev is-open"); c.innerHTML = ICON.chev; name.append(c); }
      else name.append(el("span", "wf-chev is-none"));
      name.append(logoTile(r.icon, 26));
      const nb = el("span", "wf-nm");
      nb.append(r.kind === "agent" ? badgeNode(r.name) : el("b", "", r.name));
      if (r.sub) nb.append(el("small", "", r.sub));
      name.append(nb);
      if (r.group && r.key !== "run" && traceFold.has(foldKey(r.key))) name.append(el("span", "wf-more", "+" + r.kids));
      if (r.status === "running" && r.kind !== "agent") name.append(el("i", "spin12"));
      if (r.status === "failed" && r.kind !== "agent") { const w = el("i", "wf-warn"); w.innerHTML = ICON.warn; name.append(w); }
      name.title = r.name;
      name.addEventListener("click", () => { traceSel = traceSel === r.key ? null : r.key; renderTrace(); });
      name.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); name.click(); } });
      const lane = el("div", "wf-lane" + (traceSel === r.key ? " is-on" : ""));
      lane.style.setProperty("--lvl", r.lvl);
      let barEl = null, val = null, marks = null;
      if (r.start != null) {
        barEl = el("span", "wf-bar" + (r.est && r.kind !== "agent" ? " is-est" : ""));
        barEl.dataset.k = r.kind;
        barEl.dataset.s = r.status;
        const key = run.id + "|" + r.key;
        if (!traceSeen.has(key) && motion()) barEl.classList.add("is-in");
        traceSeen.add(key);
        if (r.group && r.key !== "run" && traceFold.has(foldKey(r.key))) {
          marks = r.idx.map((i) => ({ sp: tl[i], kind: stepKind(run, run.steps[i]) })).filter((x) => x.sp);
          barEl.classList.add("is-folded");
        }
        val = el("span", "wf-val" + (r.status === "failed" ? " is-bad" : ""));
        lane.append(barEl, val);
      }
      grid.append(name, lane);
      cells.push({ r, barEl, val, marks });
    }
    const gl = el("div", "wf-gl");
    const nowLine = el("div", "wf-now");
    grid.append(gl, nowLine);
    fr.card.append(grid);
    if (traceSel) {
      const r = rows.find((x) => x.key === traceSel);
      if (r) {
        const d = el("div", "wf-detail");
        const end = typeof r.end === "function" ? r.end() : r.end;
        d.append(el("b", "", r.name));
        if (r.start != null) d.append(el("span", "", `${stamp(r.start, now)} → ${r.status === "running" ? t("nowTag") : stamp(end, now)} · ${fmtDur(end - r.start)}${r.est ? " · " + t("estimated") : ""}`));
        if (r.step && r.step.note) d.append(el("span", "", r.step.note));
        if (r.step && r.step.error) d.append(el("span", "step-err", r.step.error));
        if (r.step && r.step.tries.length) d.append(el("span", "", r.step.tries.map((x, i) => t("tryLine", i + 1, x.at ? stamp(x.at, now) : "—", x.error)).join(" · ")));
        if (r.key === "run" && run.summary) d.append(el("span", "", run.summary));
        fr.card.append(d);
      }
    }
    if (run.steps.every((s) => !s.startedAt) && run.steps.some((s) => s.status !== "queued")) fr.card.append(el("p", "wf-detail", t("tNoTimes")));
    box.replaceChildren(fr.f);
    traceState = { run, cells, axis, nowLine, gl, numDur, grid, t0, live, ticks: new Map() };
    layoutTrace();
  }
  function layoutTrace() {
    const st = traceState;
    if (!st) return;
    const now = vnow();
    const endAll = Math.max(...st.cells.map((c) => (c.r.end == null ? 0 : typeof c.r.end === "function" ? c.r.end() : c.r.end)), st.t0 + 1);
    const { range, step } = niceRange(endAll - st.t0);
    setText(st.numDur, fmtDur(endAll - st.t0));
    const want = new Set();
    const lines = [];
    for (let v = 0; v < range; v += step) {
      want.add(v);
      let tk = st.ticks.get(v);
      if (!tk) { tk = el("span", "", tickLabel(v)); st.axis.append(tk); st.ticks.set(v, tk); if (motion() && v) tk.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); }
      tk.style.left = (v / range) * 100 + "%";
      lines.push((v / range) * 100);
    }
    for (const [v, tk] of st.ticks) if (!want.has(v)) { tk.remove(); st.ticks.delete(v); }
    const lane0 = st.cells[0] && st.cells[0].barEl ? st.cells[0].barEl.parentElement : null;
    const gr = st.grid.getBoundingClientRect();
    if (lane0) {
      const lr = lane0.getBoundingClientRect();
      st.gl.style.left = (lr.left - gr.left) + "px";
      st.gl.style.width = lr.width + "px";
      st.gl.style.top = (st.axis.getBoundingClientRect().top - gr.top) + "px";
      st.gl.style.backgroundImage = lines.slice(1).map(() => "linear-gradient(var(--vw-line), var(--vw-line))").join(",");
      st.gl.style.backgroundPosition = lines.slice(1).map((p) => `${p}% 0`).join(",");
      st.gl.style.backgroundSize = lines.slice(1).map(() => "1px 100%").join(",");
      if (st.live) {
        st.nowLine.hidden = lr.top - gr.top > 60;
        st.nowLine.style.left = (lr.left - gr.left + ((now - st.t0) / range) * lr.width) + "px";
        st.nowLine.style.top = (st.axis.getBoundingClientRect().bottom - gr.top - 4) + "px";
      } else st.nowLine.hidden = true;
    }
    for (const { r, barEl, val, marks } of st.cells) {
      if (!barEl) continue;
      const end = typeof r.end === "function" ? r.end() : r.end;
      const l = ((r.start - st.t0) / range) * 100, w = Math.max(0.5, ((end - r.start) / range) * 100);
      barEl.style.left = l + "%";
      barEl.style.width = w + "%";
      if (marks) {
        barEl.replaceChildren(...marks.map((mk) => {
          const s = el("i", "wf-mark");
          s.dataset.k = mk.kind;
          s.style.left = ((mk.sp.start - r.start) / Math.max(1, end - r.start)) * 100 + "%";
          s.style.width = Math.max(2, ((mk.sp.end - mk.sp.start) / Math.max(1, end - r.start)) * 100) + "%";
          return s;
        }));
      }
      const inside = r.kind === "agent" && w > 30 && l + w > 82;
      val.classList.toggle("is-in", inside);
      val.style.left = inside ? `calc(${l + w}% - 8px)` : `calc(${l + w}% + 8px)`;
      val.replaceChildren(fmtDur(end - r.start) + (r.est && r.kind !== "agent" ? " ≈" : ""));
      if (r.slow) val.append(el("span", "wf-slow", t("tSlowest")));
    }
  }

  // ---------- Agent Queue: steps waiting, agents at work, what finished ----------
  let queueFlash = new Set();
  function queueFlashes(changes) { for (const c of changes) if (c.to === "done") queueFlash.add(c.step.agent || c.run.agent || "Agent"); }
  function queueData(now) {
    const list = viewRuns();
    const live = list.filter((r) => isLive(r, now)).sort((a, b) => a.startedAt - b.startedAt);
    const waiting = [];
    for (const run of live) {
      const tl = timeline(run, now);
      const lastEnd = Math.max(run.startedAt || 0, ...tl.filter(Boolean).map((x) => (x.end === now ? x.start : x.end)));
      run.steps.forEach((s, i) => { if (s.status === "queued") waiting.push({ key: `${run.id}|${i}`, run, s, agent: s.agent || run.agent || "Agent", since: lastEnd || run.startedAt }); });
    }
    const since2 = now - 2 * 3600000;
    const workers = new Map();
    let done = 0, failed = 0;
    const durs = [], doneAt = [];
    const depthRuns = [];
    for (const run of list) {
      const end = runEnd(run, now);
      if (end < now - DAY) continue;
      const tl = timeline(run, now);
      depthRuns.push({ run, tl, end });
      run.steps.forEach((s, i) => {
        const sp = tl[i];
        if (!sp) return;
        const a = s.agent || run.agent || "Agent";
        if (sp.end >= since2 || (s.status === "running" && isLive(run, now))) {
          const w = workers.get(a) || { name: a, model: s.model || run.model, cur: null, last: 0 };
          w.last = Math.max(w.last, sp.end);
          if (s.status === "running" && isLive(run, now)) w.cur = { key: `${run.id}|${i}`, run, s, start: s.startedAt || sp.start, hs: health(run, now) };
          workers.set(a, w);
        }
        if (sp.end >= now - DAY) {
          if (s.status === "done") { done++; doneAt.push(sp.end); if (!sp.est) durs.push(sp.end - sp.start); }
          if (s.status === "failed") failed++;
        }
      });
    }
    durs.sort((a, b) => a - b);
    const median = durs.length ? durs[Math.floor(durs.length / 2)] : 0;
    const throughput = doneAt.filter((x) => x >= now - 6 * 3600000).length / 6;
    const depth = [];
    const N = 60;
    for (let k = 0; k <= N; k++) {
      const at = since2 + (k * (now - since2)) / N;
      let n = 0;
      for (const { run, tl, end } of depthRuns) {
        if ((run.startedAt || end) > at || end < at) continue;
        run.steps.forEach((s, i) => { const sp = tl[i]; if (sp ? sp.start > at : s.status === "queued" && isLive(run, now)) n++; });
      }
      depth.push(n);
    }
    const ws = [...workers.values()].sort((a, b) => (!!b.cur - !!a.cur) || b.last - a.last).slice(0, 6);
    return { waiting, workers: ws, done, failed, throughput, median, depth, live: live.length };
  }
  function renderQueue() {
    const box = $("#agv-queue");
    const now = vnow();
    const before = new Map();
    if (motion()) for (const n of $$("[data-qk]", box)) before.set(n.dataset.qk, n.getBoundingClientRect());
    const d = queueData(now);
    const fr = frame(t("queueTitle"), ICON.queue, pfOn() ? pfSummary() : t("qAll"));
    fr.left.append(d.live ? pill("live", "Live") : pill("idle", t("qQuiet")));
    const nums = el("div", "wf-nums is-4");
    const mk = (label, html, cls) => { const x = el("div", "wf-num" + (cls ? " " + cls : "")); const b = el("b"); b.innerHTML = html; x.append(el("span", "", label), b); nums.append(x); };
    const busy = d.workers.filter((w) => w.cur).length;
    mk(t("qWaiting"), String(d.waiting.length));
    mk(t("qRunning"), `${busy}<small>/${d.workers.length}</small>`);
    mk(t("qRate"), `${d.throughput >= 10 ? Math.round(d.throughput) : d.throughput.toFixed(1)}<small>/${esc(t("qPerH"))}</small>`);
    mk(t("qAvg"), d.median ? esc(fmtDur(d.median)) : "—");
    fr.card.append(nums);
    const flow = el("div", "qu-flow");
    const qcol = el("div", "qu-col");
    const ql = el("p", "qu-lab");
    ql.innerHTML = `${esc(t("qQueue"))} <b>${d.waiting.length}</b>`;
    qcol.append(ql);
    const SHOW = 4;
    d.waiting.slice(0, SHOW).forEach((w) => {
      const j = el("div", "qu-job");
      j.dataset.qk = w.key;
      const k = stepKind(w.run, w.s);
      j.dataset.k = k;
      j.append(logoTile(stepIcon(w.run, w.s), 22), el("span", "qu-jn", w.s.label));
      const tm = el("small", "");
      tm.dataset.since = String(w.since || now);
      tm.textContent = fmtDur(now - (w.since || now));
      j.append(tm);
      j.title = `${w.agent} · ${w.run.title}`;
      qcol.append(j);
    });
    const restBox = el("div", "qu-rest");
    for (const w of d.waiting.slice(SHOW, SHOW + 40)) { const sq = el("i"); sq.dataset.k = stepKind(w.run, w.s); sq.title = w.s.label; restBox.append(sq); }
    if (!d.waiting.length) restBox.append(el("span", "qu-none", t("qEmpty")));
    qcol.append(restBox);
    const wcol = el("div", "qu-col");
    const wl = el("p", "qu-lab");
    wl.innerHTML = `${esc(t("qWorkers"))} <b>${busy}/${d.workers.length}</b>`;
    const wbox = el("div", "qu-wbox");
    wcol.append(wl, wbox);
    if (!d.workers.length) wbox.append(el("span", "qu-none", t("lanesEmpty")));
    for (const w of d.workers) {
      const row = el("div", "qu-worker" + (queueFlash.has(w.name) ? " is-flash" : ""));
      const who = el("div", "qu-who");
      who.append(logoTile(makerOf(w.model), 30), badgeNode(w.name));
      who.title = w.name;
      const slot = el("div", "qu-slot" + (w.cur ? "" : " is-idle"));
      if (w.cur) {
        slot.dataset.h = w.cur.hs ? w.cur.hs.h : "ok";
        slot.dataset.k = stepKind(w.cur.run, w.cur.s);
        const runEl2 = el("div", "qu-run");
        runEl2.dataset.qk = w.cur.key;
        const fill = el("i", "qu-fill");
        fill.dataset.since = String(w.cur.start);
        fill.dataset.expect = String(w.cur.s.expectMin ? w.cur.s.expectMin * 60000 : d.median || 600000);
        const tm = el("small");
        tm.dataset.since = String(w.cur.start);
        tm.dataset.fmt = "clock";
        runEl2.append(fill, logoTile(stepIcon(w.cur.run, w.cur.s), 20), el("span", "qu-jn", w.cur.s.label), tm);
        runEl2.title = `${w.cur.run.title} · ${w.cur.s.label}`;
        slot.append(runEl2);
      } else slot.append(el("span", "qu-idle", `${t("idle")} · ${w.last ? ago(w.last, now) : ""}`));
      row.append(who, slot);
      wbox.append(row);
    }
    queueFlash = new Set();
    const tiles = el("div", "qu-tiles");
    const tile = (label, n, bad) => {
      const x = el("div", "qu-tile" + (bad ? " is-bad" : ""));
      const s = el("span");
      const ic = el("i", "qu-ico");
      ic.innerHTML = bad ? ICON.x : ICON.check;
      s.append(ic, label);
      const b = el("b", "roll-box");
      x.append(s, b);
      roll(b, n);
      return x;
    };
    tiles.append(tile(t("qDone"), d.done), tile(t("qFailed"), d.failed, true));
    flow.append(qcol, wcol, tiles);
    fr.card.append(flow);
    const chart = el("div", "qu-chart");
    chart.append(el("p", "qu-lab", t("qDepth")));
    fr.card.append(chart);
    box.replaceChildren(fr.f);
    chart.append(depthChart(d.depth, Math.max(240, chart.clientWidth - 32)));
    tickClocks();
    if (motion()) for (const n of $$("[data-qk]", box)) {
      const a = before.get(n.dataset.qk);
      if (!a) continue;
      const b = n.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      n.animate([{ transform: `translate(${dx}px, ${dy}px)`, opacity: 0.7 }, { transform: "none", opacity: 1 }], { duration: 620, easing: EASE });
    }
  }
  function depthChart(vals, W) {
    const H = 120, top = 8, bottom = 20, left = 26;
    const max = Math.max(4, Math.ceil(Math.max(...vals) / 4) * 4);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img" });
    svg.setAttribute("aria-label", `${t("qDepth")}: ${vals[vals.length - 1]}`);
    const y = (v) => top + (1 - v / max) * (H - top - bottom);
    const defs = svgEl("defs");
    const gid = "qg" + Math.random().toString(36).slice(2, 7);
    const grad = svgEl("linearGradient", { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 });
    grad.append(svgEl("stop", { offset: "0%", "stop-color": "#8b7cf6", "stop-opacity": "0.42" }), svgEl("stop", { offset: "100%", "stop-color": "#8b7cf6", "stop-opacity": "0.02" }));
    defs.append(grad);
    svg.append(defs);
    for (const f of [0, 0.5, 1]) {
      const v = Math.round(max * f);
      svg.append(svgEl("line", { x1: left, x2: W, y1: y(v), y2: y(v), class: f === 0.5 ? "grid is-dash" : "grid" }));
      const tx = svgEl("text", { x: 0, y: y(v) + 4 });
      tx.textContent = String(v);
      svg.append(tx);
    }
    const pts = vals.map((v, i) => [left + (i / (vals.length - 1)) * (W - left - 6), y(v)]);
    let line = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const mx = (x0 + x1) / 2; line += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`; }
    svg.append(svgEl("path", { d: `${line} L${pts[pts.length - 1][0]},${H - bottom} L${left},${H - bottom} Z`, fill: `url(#${gid})` }));
    svg.append(svgEl("path", { d: line, class: "line" }));
    const last = pts[pts.length - 1];
    svg.append(svgEl("circle", { cx: last[0], cy: last[1], r: 7, class: "end-halo" }), svgEl("circle", { cx: last[0], cy: last[1], r: 3.5, class: "end" }));
    const a = svgEl("text", { x: left, y: H - 4 }); a.textContent = t("qAgo"); svg.append(a);
    const b = svgEl("text", { x: W - 2, y: H - 4, "text-anchor": "end" }); b.textContent = t("nowTag"); svg.append(b);
    return svg;
  }

  // ---------- Agent Ledger: what agents changed, newest first ----------
  let ledgerLimit = 40;
  const ledgerSeen = new Set();
  let ledgerPrimed = false;
  function ledgerEvents(now) {
    const since = now - DAY;
    const ev = [];
    const SS = STR[lang].stepStatus;
    for (const run of viewRuns()) {
      if (runEnd(run, now) < since) continue;
      const tl = timeline(run, now);
      const sys = (tools) => (tools.length ? ICON_NAMES[tools[0]] || tools[0] : run.project || "");
      const rTools = runTools(run, 1);
      if (run.startedAt >= since) ev.push({ key: `rs|${run.id}`, at: run.startedAt, icon: makerOf(run.model), action: t("lRunStarted"), target: run.title, sub: run.agent, sys: run.project });
      run.steps.forEach((s, i) => {
        const sp = tl[i];
        if (!sp) return;
        const tools = stepTools(run, s, 1);
        const icon = tools[0] || makerOf(s.model || run.model);
        if (!sp.est && sp.start >= since && s.status !== "done") ev.push({ key: `ss|${run.id}|${i}`, at: sp.start, icon, action: t("lStarted"), target: s.label, change: [SS.queued, SS.running], sys: sys(tools) });
        s.tries.forEach((tr, k) => { if (tr.at >= since) ev.push({ key: `st|${run.id}|${i}|${k}`, at: tr.at, icon, action: t("lRetried"), target: s.label, change: [t("lTry", k + 1), t("lTry", k + 2)], err: tr.error, sys: sys(tools) }); });
        if (["done", "failed", "skipped"].includes(s.status) && sp.end >= since && sp.end <= now) {
          ev.push({ key: `se|${run.id}|${i}`, at: sp.end, est: sp.est, icon, action: s.status === "done" ? t("lFinished") : s.status === "failed" ? t("lFailed") : t("lSkipped"), target: s.label,
            change: s.note ? null : [SS.running, SS[s.status]], note: s.note, ok: s.status === "done", err: s.status === "failed" ? s.error : "", sys: sys(tools) });
        }
      });
      const c = run.control;
      if (c && c.at >= since) {
        ev.push({ key: `c|${run.id}|${c.at}`, at: c.at, you: true, icon: "user", action: t("lYouAsked"), target: c.action === "note" ? `“${c.text}”` : ACT_NAME()[c.action], sub: run.title, pending: !c.ackAt, run, sys: run.project });
        if (c.ackAt) ev.push({ key: `ca|${run.id}|${c.ackAt}`, at: c.ackAt, icon: makerOf(run.model), action: t("lAgentReplied"), target: c.reply || "OK", sub: run.title, sys: run.project });
      }
      if (run.status !== "running" && run.finishedAt >= since) ev.push({ key: `re|${run.id}`, at: run.finishedAt, icon: rTools[0] || makerOf(run.model), action: run.status === "done" ? t("lRunDone") : run.status === "failed" ? t("lRunFailed") : t("lRunStopped"), target: run.title, note: run.summary, ok: run.status === "done", sys: run.project });
    }
    return ev.sort((a, b) => b.at - a.at);
  }
  function renderLedger() {
    const box = $("#agv-ledger");
    const now = vnow();
    const ev = ledgerEvents(now);
    const fr = frame(t("ledgerTitle"), ICON.ledger, t("ledgerSub"));
    stat(fr.right, `<b>${ev.length}</b> ${esc(t("lgChanges"))}`);
    box.replaceChildren(fr.f);
    if (!ev.length) { fr.card.append(el("p", "ag-empty", t("ledgerEmpty"))); return; }
    const ol = el("ol", "ld-list");
    ol.setAttribute("aria-label", t("ledgerTitle"));
    for (const e of ev.slice(0, ledgerLimit)) {
      const li = el("li", "ld-row");
      if (ledgerPrimed && !ledgerSeen.has(e.key)) li.classList.add("is-new");
      ledgerSeen.add(e.key);
      li.append(logoTile(e.icon, 36, e.you ? "is-you" : ""));
      const what = el("div", "ld-what");
      const top = el("span", "ld-top");
      top.append(el("b", "", e.action), el("span", "", e.target || ""));
      top.title = e.target || "";
      what.append(top);
      const ch = el("span", "ld-change");
      if (e.change) {
        ch.append(el("s", "", e.change[0]));
        const arrow = el("i");
        arrow.innerHTML = ICON.arrow;
        ch.append(arrow, el("span", e.ok ? "" : e.err ? "is-err" : "", e.change[1]));
      }
      if (e.err) ch.append(el("span", "is-err", (e.change ? " · " : "") + e.err));
      else if (e.note) ch.append(el("span", "", (e.change ? " · " : "") + e.note));
      else if (e.sub && !e.change) ch.append(el("span", "", e.sub));
      if (ch.childNodes.length) { ch.title = ch.textContent; what.append(ch); }
      const side = el("div", "ld-side");
      side.append(el("span", "ld-when", `${e.est ? "≈ " : ""}${ago(e.at, now)}${e.sys ? " · " + e.sys : ""}`));
      if (e.pending && !state.readOnly) {
        const b = el("button", "ld-undo");
        b.type = "button";
        b.innerHTML = ICON.undo;
        b.append(t("lCancel"));
        b.addEventListener("click", () => cancelControl(e.run));
        side.append(b);
        li.classList.add("has-undo");
      }
      li.append(what, side);
      ol.append(li);
    }
    fr.card.append(ol);
    if (ev.length > ledgerLimit) {
      const more = el("div", "ld-more");
      const b = el("button", "vf-btn", t("lMore"));
      b.type = "button";
      b.addEventListener("click", () => { ledgerLimit += 40; renderLedger(); });
      more.append(b);
      fr.card.append(more);
    }
    ledgerPrimed = true;
  }
  async function cancelControl(run) {
    if (!runs.store || !run || state.readOnly) return;
    const c = run.control;
    const patch = { control: null };
    if (c && c.action === "note") patch.steer = (runs.raw.get(run.id).steer || []).filter((n) => n && n.id !== c.id);
    try { await runs.store.update(run.id, patch); toast(c && c.action === "note" ? t("steerCancelled") : t("lCancelled"), { tone: "info" }); }
    catch (e) { runWriteFailed(e); }
  }

  // ---------- the agent view that is open ----------
  function renderAgView() {
    if (!runs.enabled || tab !== "agents") return;
    hideTip();
    if (agView === "lanes") renderLanes();
    else if (agView === "tree") renderTree();
    else if (agView === "graph") renderGraph();
    else if (agView === "trace") renderTrace();
    else if (agView === "queue") renderQueue();
    else if (agView === "ledger") renderLedger();
  }
  // Live clocks: anything with data-since counts up; queue bars grow toward their estimate.
  function tickClocks() {
    const now = vnow();
    for (const n of $$("[data-since]")) {
      const since = Number(n.dataset.since);
      if (!since) continue;
      if (n.dataset.expect) { n.style.setProperty("--p", Math.min(0.97, Math.max(0.04, (now - since) / Number(n.dataset.expect))).toFixed(3)); continue; }
      const prefix = n.dataset.prefix || "";
      setText(n, prefix + (n.dataset.fmt === "clock" ? fmtClock(now - since) : fmtDur(now - since)));
    }
  }
