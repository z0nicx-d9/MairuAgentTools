
  // ---------- plan: steering cards for live runs, then phases; every card folds ----------
  const folds = (() => { try { const o = JSON.parse(ls.get(FOLD_KEY) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } })();
  const isOpen = (id, dflt) => (Object.prototype.hasOwnProperty.call(folds, id) ? !!folds[id] : dflt);
  function setFold(id, open) {
    folds[id] = open;
    const keys = Object.keys(folds);
    if (keys.length > 200) delete folds[keys[0]];
    ls.set(FOLD_KEY, JSON.stringify(folds));
  }
  const foldEls = new Map();
  const steerSeenPending = new Set();
  const steerLanded = new Set();
  function syncChildren(parent, nodes) {
    nodes.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null); });
    while (parent.children.length > nodes.length) parent.lastElementChild.remove();
  }
  function foldEl(id) {
    let f = foldEls.get(id);
    if (f) return f;
    const node = el("article", "fold");
    const head = el("button", "fold-head");
    head.type = "button";
    head.innerHTML = ICON.chev;
    const title = el("span", "fold-title");
    const b = el("b");
    const small = el("small");
    title.append(b, small);
    const side = el("span", "fold-side");
    head.append(title, side);
    const bodyWrap = el("div", "fold-body");
    const inner = el("div", "fold-inner");
    const pad = el("div", "fold-pad");
    inner.append(pad);
    bodyWrap.append(inner);
    node.append(head, bodyWrap);
    head.addEventListener("click", () => {
      const open = !node.hasAttribute("data-open");
      node.toggleAttribute("data-open", open);
      head.setAttribute("aria-expanded", String(open));
      head.setAttribute("aria-label", (open ? t("foldHide", b.textContent) : t("foldShow", b.textContent)));
      inner.inert = !open;
      setFold(id, open);
    });
    f = { id, node, head, b, small, side, pad, inner, parts: {} };
    foldEls.set(id, f);
    return f;
  }
  function paintFoldHead(f, run, open, sideNodes, smallNodes) {
    f.node.toggleAttribute("data-open", open);
    f.head.setAttribute("aria-expanded", String(open));
    f.inner.inert = !open;
    setText(f.b, run.title || t("untitled"));
    f.head.setAttribute("aria-label", open ? t("foldHide", run.title || t("untitled")) : t("foldShow", run.title || t("untitled")));
    f.small.replaceChildren(...smallNodes);
    f.side.replaceChildren(...sideNodes);
  }
  function miniBar(run) {
    const total = run.steps.length;
    const fin = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    const bar = el("span", "pbar fold-mini");
    const fill = el("i", "pfill");
    fill.style.setProperty("--p", (total ? fin / total : 0).toFixed(3));
    if (run.status === "done") fill.style.background = "var(--ok)";
    bar.append(fill);
    return bar;
  }
  function badgeNode(name) {
    const b = $(".step-agent", stepTpl.content).cloneNode(true);
    b.classList.remove("step-agent");
    paintBadge(b, name);
    return b;
  }
  function modelNode(model, effort) {
    const m = $(".step-model", stepTpl.content).cloneNode(true);
    m.classList.remove("step-model");
    paintModel(m, model, effort);
    return m;
  }

  // Notes you sent land under the step that took them in: "next" lands on the step after the one running when
  // you sent it, "now" on that same step.
  function steerNotes(run) {
    const c = run.control && run.control.action === "note" ? run.control : null;
    return run.steer.map((n) => {
      const picked = n.ackAt || (c && c.id === n.id && c.ackAt) || 0;
      const reply = n.reply || (c && c.id === n.id ? c.reply : "");
      const pending = !picked && c && c.id === n.id;
      const target = Math.min(run.steps.length - 1, Math.max(0, n.step + (n.mode === "next" ? 1 : 0)));
      return { ...n, picked, reply, pending, target };
    });
  }
  function paintSteerSteps(ol, run, now) {
    const tl = timeline(run, now);
    const notes = steerNotes(run);
    const live = isLive(run, now);
    while (ol.children.length > run.steps.length) ol.lastElementChild.remove();
    run.steps.forEach((s, i) => {
      let li = ol.children[i];
      if (!li) {
        li = el("li", "sp-step");
        li.innerHTML = stepTpl.content.querySelector(".step-icon").outerHTML;
        const lab = el("span", "sp-l");
        lab.append(el("span"), el("div", "sp-notes"));
        li.append(lab, el("span", "sp-t"));
        ol.append(li);
      }
      if (li.dataset.status !== s.status) li.dataset.status = s.status;
      if (s.status === "running") li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
      const lab = li.children[1];
      setText(lab.firstChild, s.label + (s.agent && s.agent !== run.agent ? `  · ${s.agent}` : ""));
      const tm = li.children[2];
      const sp = tl[i];
      if (s.status === "running" && live && (s.startedAt || (sp && sp.start))) { tm.dataset.since = String(s.startedAt || sp.start); tm.dataset.fmt = "clock"; }
      else { delete tm.dataset.since; setText(tm, sp && s.status !== "running" && !sp.est ? fmtDur(sp.end - sp.start) : ""); }
      const box = lab.lastChild;
      const mine = notes.filter((n) => n.picked && n.target === i);
      const want = mine.map((n) => n.id).join(",");
      if (box.dataset.ids !== want) {
        box.dataset.ids = want;
        box.replaceChildren(...mine.map((n) => {
          const d = el("span", "sp-note");
          d.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 3.5h8M2 6h8M2 8.5h5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
          const txt = el("span", "", `${t("steerYou")}: ${n.text}`);
          if (n.reply) txt.append(el("small", "", " · " + t("steerReply", n.reply)));
          d.append(txt);
          if (steerSeenPending.has(n.id) && !steerLanded.has(n.id) && motion()) d.classList.add("is-land");
          steerLanded.add(n.id);
          return d;
        }));
      }
    });
  }
  function paintSteerQueue(box, run) {
    const notes = steerNotes(run).filter((n) => n.pending);
    const want = notes.map((n) => n.id).join(",");
    for (const n of notes) steerSeenPending.add(n.id);
    if (box.dataset.ids === want) return;
    // A note the agent took leaves the queue upward before it lands in the plan.
    const leaving = [...box.children].filter((c) => !notes.some((n) => n.id === c.dataset.id));
    box.dataset.ids = want;
    for (const c of leaving) { if (motion()) { c.classList.add("is-out"); setTimeout(() => c.remove(), 620); } else c.remove(); }
    for (const n of notes) {
      if ([...box.children].some((c) => c.dataset.id === n.id)) continue;
      const q = el("div", "steer-q");
      q.dataset.id = n.id;
      q.innerHTML = '<span class="rays" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';
      q.append(el("span", "", n.text), el("small", "", `${t("steerQueued", n.mode)} · ${t("steerWaiting")}`));
      const x = el("button", "t-x");
      x.type = "button";
      x.innerHTML = ICON.x;
      x.setAttribute("aria-label", t("steerCancel"));
      x.disabled = state.readOnly;
      x.addEventListener("click", () => cancelControl(runs.list.find((r) => r.id === run.id)));
      q.append(x);
      box.append(q);
      rowIn(q);
    }
  }
  function steerBody(f, run, now) {
    const p = f.parts;
    if (!p.steps) {
      p.steps = el("ol", "sp");
      p.steps.setAttribute("aria-label", t("planTasks"));
      p.queue = el("div", "steer-queue");
      p.field = el("div", "steer-field");
      p.ta = document.createElement("textarea");
      p.ta.rows = 1;
      p.ta.id = "steer-" + run.id.replace(/[^A-Za-z0-9_-]/g, "_");
      p.send = el("button", "steer-send");
      p.send.type = "button";
      p.send.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3.5M4 7.5L8 3.5l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      p.send.disabled = true;
      p.field.append(p.ta, p.send);
      p.hint = el("p", "steer-hint");
      p.hint.id = p.ta.id + "-hint";
      p.ta.setAttribute("aria-describedby", p.hint.id);
      p.acts = el("div", "steer-acts");
      const runId = run.id;
      const fit = () => { p.ta.style.height = "auto"; const h = p.ta.scrollHeight; p.ta.style.height = h ? Math.min(120, h) + "px" : ""; p.send.disabled = !p.ta.value.trim() || state.readOnly; };
      p.ta.addEventListener("input", fit);
      p.ta.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); sendNote(runId, p, ev.metaKey || ev.ctrlKey ? "now" : "next"); }
        else if (ev.key === "Escape") { ev.stopPropagation(); p.ta.value = ""; fit(); }
      });
      p.send.addEventListener("click", () => sendNote(runId, p, "next"));
      p.fit = fit;
      f.pad.replaceChildren(p.steps, p.queue, p.field, p.hint, p.acts);
    }
    paintSteerSteps(p.steps, run, now);
    paintSteerQueue(p.queue, run);
    p.ta.placeholder = t("steerPh");
    p.ta.setAttribute("aria-label", t("steerTitle"));
    p.ta.disabled = state.readOnly;
    p.send.setAttribute("aria-label", t("steerSend"));
    p.send.title = t("steerSend");
    if (p.hint.dataset.lang !== lang) {
      p.hint.dataset.lang = lang;
      p.hint.innerHTML = `<span><kbd>↵</kbd>${esc(t("steerNext"))}</span><span><kbd>⌘</kbd><kbd>↵</kbd>${esc(t("steerNow"))}</span>`;
    }
    const hs = health(run, now);
    const acts = [["check", t("actCheck")], ["skip", t("actSkip")], ["stop", t("actStop")]].map(([act, label]) => {
      const b = el("button", "btn-sec is-quiet" + (act === "stop" ? " is-danger" : ""), label);
      b.type = "button";
      b.disabled = state.readOnly || (run.control && !run.control.ackAt && run.control.action === act);
      b.addEventListener("click", () => sendControl(runs.list.find((r) => r.id === run.id) || run, act));
      return b;
    });
    const copy = el("button", "btn-sec is-quiet", t("actCopy"));
    copy.type = "button";
    copy.addEventListener("click", () => copyReport(run, hs, Date.now()));
    p.acts.replaceChildren(...acts, copy);
    p.fit();
  }
  async function sendNote(runId, p, mode) {
    const run = runs.list.find((r) => r.id === runId);
    const text = p.ta.value.replace(/\s+/g, " ").trim().slice(0, 400);
    if (!run || !text || state.readOnly || !runs.store) return;
    if (pendingControl(run)) { toast(t("steerBusy"), { warn: true }); return; }
    p.ta.value = "";
    p.fit();
    try {
      await postNote(run, text, mode);
      toast(t("steerSent"), { tone: "info" });
      sfx.play("sort", "pending");
    } catch (e) { p.ta.value = text; p.fit(); runWriteFailed(e); }
  }
  // Hand a run a note from you; the agent reads `control` on its next write. Also used by phone calls.
  function postNote(run, text, mode) {
    const now = Date.now();
    const id = "n" + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const cur = run.steps.findIndex((s) => s.status === "running");
    const c = run.control && run.control.action === "note" ? run.control : null;
    const prev = run.steer.map((n) => ({ id: n.id, text: n.text, mode: n.mode, at: n.at, step: n.step, ackAt: n.ackAt || (c && c.id === n.id ? c.ackAt : 0), reply: n.reply || (c && c.id === n.id ? c.reply : "") }));
    const entry = { id, text, mode, at: now, step: cur >= 0 ? cur : run.steps.filter((s) => s.status === "done" || s.status === "skipped").length };
    return runs.store.update(run.id, { control: { action: "note", id, text, mode, at: now, by: "user" }, steer: prev.concat(entry).slice(-12) });
  }
  function steerCard(run, now) {
    const f = foldEl("s:" + run.id);
    const open = isOpen(f.id, true);
    f.node.dataset.status = "running";
    f.node.classList.add("is-steer");
    const total = run.steps.length;
    const cur = run.steps.findIndex((s) => s.status === "running");
    const fin = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    const chip = el("span", "live-chip");
    if (run.startedAt) { chip.dataset.since = String(run.startedAt); chip.dataset.fmt = "clock"; chip.dataset.prefix = STR[lang].runStatus.running + " · "; }
    chip.textContent = STR[lang].runStatus.running;
    const sub = el("span", "", [run.agent, modelInfo(run.model).name, t("steerStep", (cur >= 0 ? cur : fin) + 1, total), run.project].filter(Boolean).join(" · "));
    paintFoldHead(f, run, open, [chip, miniBar(run)], [logoTile(makerOf(run.model), 16, "is-round"), sub]);
    steerBody(f, run, now);
    return f;
  }
  function phaseCard(run, now) {
    const f = foldEl("p:" + run.id);
    const live = isLive(run, now);
    const open = isOpen(f.id, run.status === "running" || run.status === "planned");
    f.node.dataset.status = run.status;
    const total = run.steps.length;
    const fin = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    const chip = el("span", "run-chip", STR[lang].runStatus[run.status]);
    chip.dataset.status = run.status;
    paintFoldHead(f, run, open, [chip, el("span", "num", `${fin}/${total}`), miniBar(run)], [el("span", "phase-num", t("planPhase", run.phase)), run.waits ? el("span", "", t("planWaits", run.waits)) : el("span", ""), run.project ? el("span", "", run.project) : el("span", "")]);
    if (live) { steerBody(f, run, now); return f; }
    f.parts = {};
    const parts = [];
    if (run.summary) parts.push(el("p", "run-summary", run.summary));
    const groups = new Map();
    for (const s of run.steps) { const g = s.group || ""; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
    const grid = el("div", "phase-groups");
    for (const [g, steps] of groups) {
      const sec = el("section", "pgroup");
      const ol = document.createElement("ol");
      for (const s of steps) {
        const li = stepTpl.content.firstElementChild.cloneNode(true);
        li.dataset.status = s.status;
        setText($(".step-state", li), STR[lang].stepStatus[s.status] + ": ");
        setText($(".step-label", li), s.label);
        paintBadge($(".step-agent", li), s.agent && s.agent !== run.agent ? s.agent : "");
        paintModel($(".step-model", li), "", "");
        const note = $(".step-note", li);
        setText(note, s.note);
        note.hidden = !s.note;
        const er = $(".step-err", li);
        setText(er, s.error);
        er.hidden = !s.error;
        ol.append(li);
      }
      sec.append(el("p", "label", g ? t("planGroup", g) : t("planTasks")), ol);
      grid.append(sec);
    }
    if (groups.size) parts.push(grid);
    f.pad.replaceChildren(...parts);
    f.node.classList.add("is-still");
    return f;
  }
  function renderPlan() {
    const now = Date.now();
    const liveRuns = runs.list.filter((r) => isLive(r, now) && !r.phase && !runs.hidden.has(r.id) && pfRun(r)).sort((a, b) => b.startedAt - a.startedAt);
    const plan = runs.list.filter((r) => r.phase && !runs.hidden.has(r.id) && pfRun(r))
      .sort((a, b) => (a.project || "").localeCompare(b.project || "", STR[lang].locale, { sensitivity: "base" }) || a.phase - b.phase);
    const left = plan.filter((r) => r.status !== "done").length;
    tabSeg.setCount("plan", left + liveRuns.length || null, liveRuns.length ? "is-live" : "");
    const keep = new Set();
    syncChildren($("#steerList"), liveRuns.map((r) => { keep.add("s:" + r.id); return steerCard(r, now).node; }));
    const projects = new Set(plan.map((r) => r.project));
    const parts = [];
    let lastProj = null;
    for (const run of plan) {
      if (projects.size > 1 && run.project !== lastProj) {
        lastProj = run.project;
        let lab = foldEls.get("proj:" + run.project);
        if (!lab) { lab = { node: el("p", "label plan-proj") }; foldEls.set("proj:" + run.project, lab); }
        setText(lab.node, run.project || t("pfOther"));
        keep.add("proj:" + run.project);
        parts.push(lab.node);
      }
      keep.add("p:" + run.id);
      parts.push(phaseCard(run, now).node);
    }
    syncChildren($("#planList"), parts);
    for (const k of [...foldEls.keys()]) if (!keep.has(k)) foldEls.delete(k);
    const empty = $("#planEmpty");
    empty.hidden = runs.loaded && (plan.length > 0 || liveRuns.length > 0);
    setText(empty, !runs.loaded ? t("agentsLoading") : t("planEmpty"));
    tickClocks();
  }

  // ---------- segmented controls ----------
  const VIEW_ICONS = {
    board: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="3.4" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="6.3" y="2.5" width="3.4" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="10.6" y="2.5" width="3.4" height="9" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    list: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4h8M5.5 8h8M5.5 12h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="2.6" cy="4" r="1" fill="currentColor"/><circle cx="2.6" cy="8" r="1" fill="currentColor"/><circle cx="2.6" cy="12" r="1" fill="currentColor"/></svg>',
  };
  const tabSeg = Seg($("#tabSeg"), { kind: "tabs", value: "tasks",
    options: [{ value: "tasks", id: "tab-tasks", controls: "panel-tasks" }, { value: "agents", id: "tab-agents", controls: "panel-agents" }, { value: "plan", id: "tab-plan", controls: "panel-plan" }],
    onChange: (v) => setTab(v) });
  const viewSeg = Seg($("#viewSeg"), { value: view, options: [{ value: "board", icon: VIEW_ICONS.board }, { value: "list", icon: VIEW_ICONS.list }], onChange: (v) => setView(v) });
  const whenSeg = Seg($("#whenSeg"), { value: "auto", options: ["auto", "today", "week", "later"].map((v) => ({ value: v })) });
  const laneTabs = Seg($("#laneTabs"), { variant: "underline", kind: "tabs", value: "next",
    options: OPEN_COLS.map((v) => ({ value: v, controls: "lane-" + v })),
    onChange: (v) => {
      const sec = $("#lane-" + v);
      const lanesEl = $("#lanes");
      laneLock = true;
      lanesEl.scrollTo({ left: sec.offsetLeft - lanesEl.offsetLeft - 10, behavior: motion() ? "smooth" : "auto" });
      clearTimeout(laneLockT);
      laneLockT = setTimeout(() => { laneLock = false; }, 650);
    } });
  let laneLock = false, laneLockT = 0;
  $("#lanes").addEventListener("scroll", () => requestAnimationFrame(() => {
    if (laneLock || view !== "board" || getComputedStyle($("#laneTabsWrap")).display === "none") return;
    const lanesEl = $("#lanes");
    const mid = lanesEl.scrollLeft + 40;
    let best = OPEN_COLS[0];
    for (const id of OPEN_COLS) if ($("#lane-" + id).offsetLeft - lanesEl.offsetLeft <= mid) best = id;
    // Scrolled to the end, the last lane is the one in view even though it cannot reach the left edge.
    if (lanesEl.scrollLeft >= lanesEl.scrollWidth - lanesEl.clientWidth - 2) best = OPEN_COLS[OPEN_COLS.length - 1];
    laneTabs.select(best, { silent: true });
  }), { passive: true });
  new ResizeObserver(() => requestAnimationFrame(checkClamps)).observe($("#panel-tasks"));
  const agViewSeg = Seg($("#agViewSeg"), { value: agView, options: AG_VIEWS.map((v) => ({ value: v, icon: ICON[v] })), onChange: (v) => setAgView(v) });
  const palSeg = Seg($("#palSeg"), { onCard: true, value: ls.get(PAL_KEY) === "graphite" ? "graphite" : "navy",
    options: [{ value: "navy", icon: '<span class="seg-sw" style="background:linear-gradient(135deg,#1f212b 50%,#8189f5 50%)"></span>' }, { value: "graphite", icon: '<span class="seg-sw" style="background:linear-gradient(135deg,#111113 50%,#6d8bff 50%)"></span>' }],
    onChange: (v) => { ls.set(PAL_KEY, v); applyPalette(v); } });
  const themeSeg = Seg($("#themeSeg"), { onCard: true, value: ["light", "dark"].includes(ls.get(THEME_KEY)) ? ls.get(THEME_KEY) : "auto",
    options: [{ value: "auto" }, { value: "light" }, { value: "dark" }],
    onChange: (v) => { ls.set(THEME_KEY, v); applyTheme(v); } });
  const langSeg = Seg($("#langSeg"), { onCard: true, value: lang, options: [{ value: "th", label: "ไทย", lang: "th" }, { value: "en", label: "English", lang: "en" }], onChange: (v) => setLang(v) });

  // ---------- palette and theme ----------
  const root = document.documentElement;
  let hostTheme = root.getAttribute("data-theme");
  let themePref = ["light", "dark"].includes(ls.get(THEME_KEY)) ? ls.get(THEME_KEY) : "auto";
  let settingTheme = false;
  function applyPalette(p) { if (p === "graphite") root.setAttribute("data-palette", "graphite"); else root.removeAttribute("data-palette"); }
  function applyTheme(v) {
    themePref = v;
    settingTheme = true;
    if (v === "light" || v === "dark") root.setAttribute("data-theme", v);
    else if (hostTheme) root.setAttribute("data-theme", hostTheme);
    else root.removeAttribute("data-theme");
    settingTheme = false;
  }
  // The viewer sets its own theme on <html>; a choice made here wins, "Auto" follows the viewer again.
  new MutationObserver(() => {
    if (settingTheme) return;
    const cur = root.getAttribute("data-theme");
    if (themePref === "auto") { hostTheme = cur; return; }
    hostTheme = cur === themePref ? hostTheme : cur;
    if (cur !== themePref) applyTheme(themePref);
  }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  // ---------- settings ----------
  const settingsEl = $("#settings");
  const settingsBtn = $("#settingsBtn");
  function placeSettings() {
    const r = settingsBtn.getBoundingClientRect();
    const w = settingsEl.offsetWidth;
    settingsEl.style.top = (r.bottom + 8) + "px";
    settingsEl.style.left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12)) + "px";
  }
  function openSettings() {
    closeMenu(false);
    pfOpen(false, { focus: false });
    settingsEl.hidden = false;
    settingsBtn.setAttribute("aria-expanded", "true");
    placeSettings();
    [palSeg, themeSeg, langSeg].forEach((s) => s.place(false));
    const first = palSeg.button(palSeg.value);
    if (first) first.focus({ preventScroll: true });
  }
  function closeSettings(restore = true) {
    if (settingsEl.hidden) return;
    settingsEl.hidden = true;
    settingsBtn.setAttribute("aria-expanded", "false");
    if (restore) settingsBtn.focus({ preventScroll: true });
  }
  settingsBtn.addEventListener("click", (ev) => { ev.stopPropagation(); if (settingsEl.hidden) openSettings(); else closeSettings(); });
  settingsEl.addEventListener("click", (ev) => ev.stopPropagation());
  settingsEl.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); closeSettings(); } });
  document.addEventListener("click", () => closeSettings(false));
  window.addEventListener("resize", () => { if (!settingsEl.hidden) placeSettings(); });
  $("#callBtn").addEventListener("click", () => callHome());
  $("#callName").addEventListener("change", (ev) => saveCallPrefs({ name: ev.target.value }));
  $("#callVoice").addEventListener("change", (ev) => saveCallPrefs({ voice: ev.target.value }));
  const soundBtn = $("#soundBtn");
  soundBtn.setAttribute("aria-checked", String(sfx.on));
  soundBtn.addEventListener("click", () => {
    sfx.setOn(!sfx.on);
    soundBtn.setAttribute("aria-checked", String(sfx.on));
    announce(t(sfx.on ? "soundOn" : "soundOff"));
  });
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => sfx.unlock(), { capture: true, passive: true });

  // ---------- language ----------
  function applyStatic() {
    paintCallPrefs();
    document.documentElement.lang = lang;
    for (const n of $$("[data-i18n]")) n.textContent = t(n.dataset.i18n);
    for (const n of $$("[data-i18n-placeholder]")) n.placeholder = state.readOnly ? t("readOnlyPlaceholder") : t(n.dataset.i18nPlaceholder);
    for (const n of $$("[data-i18n-aria]")) n.setAttribute("aria-label", t(n.dataset.i18nAria));
    for (const n of $$("[data-i18n-col]")) n.textContent = colName(n.dataset.i18nCol);
    document.title = t("title");
    menu.setAttribute("aria-label", t("menuAria"));
    settingsBtn.setAttribute("aria-label", t("settingsAria"));
    settingsBtn.title = t("settings");
    tabSeg.setLabel("tasks", t("tabTasks"));
    tabSeg.setLabel("agents", t("tabAgents"));
    tabSeg.setLabel("plan", t("tabPlan"));
    tabSeg.setAria(t("tabsAria"));
    viewSeg.setLabel("board", t("viewBoard"));
    viewSeg.setLabel("list", t("viewList"));
    viewSeg.setAria(t("viewAria"));
    whenSeg.setLabel("auto", t("whenAuto"));
    for (const l of LANES) whenSeg.setLabel(l, laneName(l));
    whenSeg.setAria(t("whenLegend"));
    for (const c of OPEN_COLS) laneTabs.setLabel(c, colName(c));
    for (const v of AG_VIEWS) agViewSeg.setLabel(v, t("agView")[v]);
    agViewSeg.setAria(t("agViewAria"));
    palSeg.setLabel("navy", t("palNavy"));
    palSeg.setLabel("graphite", t("palGraphite"));
    palSeg.setAria(t("setPalette"));
    themeSeg.setLabel("auto", t("themeAuto"));
    themeSeg.setLabel("light", t("themeLight"));
    themeSeg.setLabel("dark", t("themeDark"));
    themeSeg.setAria(t("setTheme"));
    langSeg.setAria(t("langLabel"));
    setText($("#storeNote"), state.store ? (state.store.kind === "db" ? t("storeDb") : t("storeLocal")) : "");
    $("#keys").replaceChildren(...STR[lang].keys.map(([k, label]) => {
      const s = document.createElement("span");
      for (const key of k.split(" ")) { const kb = document.createElement("kbd"); kb.textContent = key; s.append(kb); }
      s.append(" " + label);
      return s;
    }));
    renderAgTools();
  }
  function setLang(next) {
    if (next === lang || !STR[next]) return;
    lang = next;
    ls.set(LANG_KEY, lang);
    makeFormatters();
    closeMenu(false);
    applyStatic();
    render({ animate: false });
    renderRuns({ animate: false });
    if (lightbox.open && lb.runId) paintLightbox();
  }

  // ---------- Board / List ----------
  function setView(v, { initial = false } = {}) {
    if (!initial && v === view) return;
    const first = new Map();
    if (!initial && motion()) for (const n of $$(".card", $("#panel-tasks"))) { const r = n.getBoundingClientRect(); if (r.width) first.set(n, r); }
    view = v;
    ls.set(VIEW_KEY, v);
    viewSeg.select(v, { silent: true });
    $("#lanes").hidden = v === "list";
    $("#laneTabsWrap").hidden = v === "list";
    inboxEl.hidden = v !== "list";
    if (initial) return;
    render({ animate: false });
    if (!motion()) return;
    // The same cards glide from their lane to their row (or back).
    for (const n of $$(".card", $("#panel-tasks"))) {
      const b = n.getBoundingClientRect();
      if (!b.width) continue;
      const a = first.get(n);
      if (!a) { rowIn(n); continue; }
      n.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)`, width: a.width + "px" }, { transform: "none", width: b.width + "px" }], { duration: 520, easing: EASE });
    }
  }

  // ---------- tabs ----------
  const TABS = ["tasks", "agents", "plan"];
  function setTab(next, { focus = false, save = true } = {}) {
    if (!TABS.includes(next) || (next !== "tasks" && !runs.enabled)) next = "tasks";
    const changed = next !== tab;
    tab = next;
    closeMenu(false);
    hideTip();
    tabSeg.select(next, { silent: true });
    if (focus) { const b = tabSeg.button(next); if (b) b.focus({ preventScroll: true }); }
    for (const name of TABS) $(`#panel-${name}`).hidden = next !== name;
    if (save) ls.set(TAB_KEY, next);
    if (next === "agents") renderRuns({ animate: false });
    if (next === "plan") renderPlan();
    if (next === "tasks") requestAnimationFrame(checkClamps);
    if (changed && motion()) { const p = $(`#panel-${next}`); p.classList.remove("is-entering"); void p.offsetWidth; p.classList.add("is-entering"); }
  }
  function enableAgents(on) {
    runs.enabled = on;
    $("#tabSeg").hidden = !on;
    syncBoardHead();
    // The panels are tab panels only while the tabs are on screen.
    for (const name of TABS) {
      const p = $(`#panel-${name}`);
      if (on) { p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", `tab-${name}`); }
      else { p.removeAttribute("role"); p.removeAttribute("aria-labelledby"); }
    }
    setTab(on ? ls.get(TAB_KEY, "tasks") : "tasks", { save: false });
    if (on) renderRuns({ animate: false });
    else $("#agentPill").hidden = true;
  }
  function setAgView(v) {
    if (!AG_VIEWS.includes(v)) v = "runs";
    agView = v;
    ls.set(AGVIEW_KEY, v);
    agViewSeg.select(v, { silent: true });
    for (const name of AG_VIEWS) $(`#agv-${name}`).hidden = name !== v;
    hideTip();
    renderAgTools();
    if (v === "runs") renderRuns({ animate: false }); else renderAgView();
    if (motion()) $(`#agv-${v}`).animate([{ opacity: 0, transform: "translateY(6px)", filter: "blur(2px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], { duration: 360, easing: EASE });
  }
  function renderAgTools() {
    const box = $("#agTools");
    if (agView === "trace") {
      const run = runs.loaded ? traceRun() : null;
      if (!run) { box.replaceChildren(); return; }
      const b = el("button", "btn-sec tw-pick");
      b.type = "button";
      b.setAttribute("aria-haspopup", "menu");
      b.setAttribute("aria-expanded", "false");
      b.title = t("tPick");
      const label = el("span", "", run.title || t("untitled"));
      label.style.cssText = "min-width:0;overflow:hidden;text-overflow:ellipsis";
      b.innerHTML = ICON.trace;
      b.append(label);
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (!menu.hidden && menuFor && menuFor.anchor === b) { closeMenu(); return; }
        closeMenu();
        const now = Date.now();
        showMenu(b, traceRuns().map((r) => ({
          label: `${r.title || t("untitled")} · ${isLive(r, now) ? STR[lang].runStatus.running : ago(endedAt(r), now)}`,
          current: r.id === run.id,
          run: () => { traceId = r.id; traceSel = null; renderTrace(); renderAgTools(); },
        })), { anchor: b }, t("tPick"));
      });
      box.replaceChildren(b);
      return;
    }
    box.replaceChildren();
  }
  function showAgents(runId, stepIndex) {
    // A run hidden by the project filter (e.g. from a toast) brings everything back into view.
    const target = typeof runId === "string" && runs.list.find((r) => r.id === runId);
    if (target && !pfRun(target)) setFilter([]);
    setTab("agents", { focus: typeof runId !== "string" });
    if (typeof runId === "string" && agView !== "runs") setAgView("runs");
    const node = typeof runId === "string" && runs.els.get(runId);
    if (node) {
      $(".run-details", node).open = true;
      node.scrollIntoView({ behavior: motion() ? "smooth" : "auto", block: "center" });
      const row = Number.isInteger(stepIndex) ? $(`.steps > li[data-step-index="${stepIndex}"]`, node) : null;
      if (row) {
        // Wait one frame so the Agents tab is laid out before the step is scrolled to.
        requestAnimationFrame(() => {
          row.scrollIntoView({ behavior: motion() ? "smooth" : "auto", block: "center" });
          row.tabIndex = -1;
          row.focus({ preventScroll: true });
          row.classList.add("is-hit");
          setTimeout(() => row.classList.remove("is-hit"), 2000);
        });
      } else $("summary", node).focus({ preventScroll: true });
    } else {
      $("#board").scrollIntoView({ behavior: motion() ? "smooth" : "auto", block: "start" });
    }
  }
  $("#agentPill").addEventListener("click", () => showAgents());
  $("#agentStat").addEventListener("click", () => { if (runs.enabled) showAgents(); });

  function startRuns(db) {
    runs.store = makeDbStore(db, "agentRuns");
    let retry = 0;
    const subscribe = () => {
      runs.store.subscribe((docs) => { retry = 0; onRunsSnapshot(docs); }, (e) => {
        const code = errCode(e);
        if (code === "revoked" || code === "not_granted" || code === "capability_disabled" || code === "capability_removed") return;
        setTimeout(subscribe, Math.min(30000, 2000 * 2 ** retry++));
      });
    };
    subscribe();
  }

  // The soft light on a card follows the mouse (see .card::after).
  document.addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse") return;
    const card = ev.target instanceof Element && ev.target.closest(".card");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", ev.clientX - r.left + "px");
    card.style.setProperty("--my", ev.clientY - r.top + "px");
  }, { passive: true });

  // ---------- global keys and clocks ----------
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !settingsEl.hidden) { closeSettings(); return; }
    const typing = ev.target instanceof Element && ev.target.closest("input, textarea, button, [contenteditable], select");
    if (typing || ev.metaKey || ev.ctrlKey || ev.altKey || lightbox.open || askDlg.open) return;
    if ((ev.key === "n" || ev.key === "N" || ev.key === "/") && !state.readOnly) { ev.preventDefault(); if (tab !== "tasks") setTab("tasks"); input.focus(); }
    else if ((ev.key === "v" || ev.key === "V") && tab === "tasks") { ev.preventDefault(); setView(view === "board" ? "list" : "board"); }
    else if ((ev.key === "z" || ev.key === "Z") && state.lastUndo && !state.readOnly) {
      ev.preventDefault();
      const entry = state.lastUndo;
      state.lastUndo = null;
      if (entry.handle) entry.handle.close();
      entry.restore();
    }
  });
  if (RM.addEventListener) RM.addEventListener("change", () => render({ animate: false }));
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    tickClocks();
    if (tab === "agents" && agView === "lanes") layoutLanes();
    if (tab === "agents" && agView === "trace" && traceState && traceState.live) layoutTrace();
  }, 1000);
  setInterval(() => {
    if (state.loaded) render({ animate: false });
    if (runs.enabled && runs.loaded && runs.list.length) renderRuns({ animate: false });
  }, 30000);
  window.addEventListener("resize", () => { if (tab === "agents" && (agView === "graph" || agView === "trace" || agView === "tree")) renderAgView(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && runs.loaded) renderRuns({ animate: false }); });

  // ---------- boot ----------
  applyPalette(palSeg.value);
  applyTheme(themePref);
  setView(view, { initial: true });
  for (const name of AG_VIEWS) $(`#agv-${name}`).hidden = name !== agView;
  applyStatic();
  render({ animate: false });

  async function boot() {
    const claude = window.claude;
    let db = null;
    let user = null;
    if (claude && typeof claude.use === "function") {
      state.inViewer = true;
      enableAgents(true);
      claude.use("downloads").then((d) => { state.downloads = d; $("#exportRow").hidden = !d; }, () => {});
      claude.use("assets").then((a) => { pics.assets = a; render({ animate: false }); }, () => {});
      [db, user] = await Promise.all([
        claude.use("db").catch(() => null),
        claude.use("user").catch(() => null),
      ]);
    } else {
      $("#exportRow").hidden = false;
    }
    state.store = db ? makeDbStore(db) : makeLocalStore();
    // Agents write runs to the shared database, so the view needs it.
    if (db) { startRuns(db); startAsks(db); startCalls(db); callBadge(); } else if (runs.enabled) enableAgents(false);
    applyStatic();
    if (user && typeof user.can === "function") {
      try {
        const canWrite = await user.can("data.write");
        if (canWrite === false) setReadOnly(true);
      } catch (e) { /* not told: keep inputs, refused writes decide */ }
    }
    let retry = 0;
    const subscribe = () => {
      state.store.subscribe((docs) => { retry = 0; onSnapshot(docs); }, (e) => {
        const code = errCode(e);
        state.live = false;
        renderStatus();
        if (code === "revoked" || code === "not_granted" || code === "capability_disabled" || code === "capability_removed") {
          setReadOnly(true);
          toast(t("toastLost"), { warn: true });
          return;
        }
        // A dead listener only comes back through a fresh subscription.
        setTimeout(subscribe, Math.min(30000, 2000 * 2 ** retry++));
      });
    };
    subscribe();
  }
  boot();
})();
</script>
