
  // ---------- cards ----------
  const DUE_CHIP = { today: "p-violet", week: "p-blue", later: "p-gray" };
  function cardEl(id) {
    let node = cardEls.get(id);
    if (node && !node.dataset.leaving) return node;
    if (node) node.remove();
    node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = id;
    node.dataset.flip = "";
    cardEls.set(id, node);
    const cb = $("input[type=checkbox]", node);
    cb.addEventListener("change", () => toggleDone(id, cb.checked));
    cb.addEventListener("click", (ev) => ev.stopPropagation());
    $(".more", node).addEventListener("click", (ev) => { ev.stopPropagation(); openMenu(id, ev.currentTarget); });
    $(".more-text", node).addEventListener("click", (ev) => { ev.stopPropagation(); toggleExpand(id); });
    node.addEventListener("keydown", (ev) => cardKeys(ev, id));
    node.addEventListener("dblclick", (ev) => { if (!ev.target.closest(".check,.more,.card-detail")) startEdit(id); });
    // A card opens in place to its whole text; in the List view also to what you can do with it. A press on the
    // open part folds it again, unless it lands on one of its controls or ends a text selection.
    node.addEventListener("click", (ev) => {
      if (node.closest(".rows") || ev.target.closest(".check,.more,.edit-input,button,input,a")) return;
      if (ev.target.closest(".card-detail") && String(getSelection())) return;
      toggleExpand(id);
    });
    node.addEventListener("pointerdown", (ev) => { if (ev.pointerType !== "touch") dragPress(ev, id, false); });
    node.addEventListener("touchstart", (ev) => dragPress(ev, id, true), { passive: true });
    return node;
  }

  // A task reads as a title over a description, as in the Agent Inbox: the words before the first ": ", " · " or
  // " — " (when that comes early) are the title, the rest is the description. Anything else is all title.
  function splitTask(text) {
    const m = /^(.{4,80}?)(?::\s|\s·\s|\s[—–]\s)([\s\S]+)$/.exec(text);
    return m ? [m[1].trim(), m[2].trim()] : [text, ""];
  }
  function paintCard(node, task) {
    const [title, desc] = splitTask(task.text);
    const span = $(".text span", node);
    if (span && span.textContent !== title) span.textContent = title;
    const dp = $(".desc", node);
    if (dp) { setText(dp, desc); dp.hidden = !desc; }
    node.classList.toggle("has-desc", !!desc);
    const tag = $(".tag", node);
    setText(tag, [task.tag, task.example ? t("example") : ""].filter(Boolean).join(" · "));
    tag.hidden = !tag.textContent;
    const chip = $(".chip", node);
    const cb = $("input[type=checkbox]", node);
    const checking = state.checking.has(task.id);
    node.classList.toggle("is-done", !!task.done);
    node.classList.toggle("is-checking", checking && !task.done);
    cb.checked = !!task.done || checking;
    cb.disabled = state.readOnly;
    cb.setAttribute("aria-label", t("checkAria", task.text));
    $(".more", node).setAttribute("aria-label", t("moreAria", task.text));
    const fresh = state.fresh.get(task.id);
    if (task.done) {
      const at = task.doneAt ? new Date(task.doneAt) : null;
      chip.className = "chip p-green";
      setText(chip, !at ? t("doneChip") : task.doneAt >= startOfDay(Date.now()) ? fmtTime.format(at) : fmtShort.format(at));
      node.setAttribute("aria-label", t("cardDone", task.text));
    } else {
      const due = LANES.includes(task.lane) ? task.lane : "today";
      if (fresh && fresh > Date.now()) {
        chip.className = "chip p-violet is-pop";
        setText(chip, "→ " + colName(statusOf(task)));
      } else {
        chip.className = "chip " + DUE_CHIP[due];
        setText(chip, laneName(due));
      }
      node.setAttribute("aria-label", t("cardIn", task.text, colName(statusOf(task))) + " · " + t("dueTo", laneName(due)));
    }
    paintLogos($(".card-foot", node), toolsIn(task.text, 3));
    paintAsk(node, task);
    paintPics(node, task);
    const open = state.expanded.has(task.id);
    node.toggleAttribute("data-expanded", open);
    setText($(".more-text", node), open ? t("lessText") : t("moreText"));
    if (open && !node.closest(".rows")) paintDetail(node, task);
    else { const d = $(".card-detail", node); if (d) d.remove(); }
  }

  // The unfolded part of a List row: move, due date and the rest, as one-tap chips.
  function cdChip(label, current, run, danger) {
    const b = el("button", "cd-chip" + (danger ? " is-danger" : ""), label);
    b.type = "button";
    if (current != null) b.setAttribute("aria-pressed", String(!!current));
    b.disabled = state.readOnly && !!run;
    b.addEventListener("click", (ev) => { ev.stopPropagation(); if (!current && run) run(); });
    return b;
  }
  function cdBtn(label, run, cls = "") {
    const b = el("button", "cd-btn" + (cls ? " " + cls : ""), label);
    b.type = "button";
    b.disabled = state.readOnly;
    b.addEventListener("click", (ev) => { ev.stopPropagation(); run(); });
    return b;
  }
  function askBtn(ask) {
    const b = cdChip(ask.label, null, ask.run);
    b.classList.add("is-agent");
    b.insertAdjacentHTML("afterbegin", ROBOT);
    return b;
  }
  function picBtn(id) {
    const b = cdChip(t("picAdd"), null, () => pickPics(id));
    b.classList.add("is-pic");
    b.insertAdjacentHTML("afterbegin", PIC_ICON);
    return b;
  }
  function cdRow(label, items) {
    const r = el("div", "cd-row");
    if (label) r.append(el("span", "cd-k", label));
    r.append(...items);
    return r;
  }
  function paintDetail(node, task) {
    let d = $(".card-detail", node);
    const ask = askMenuItem(task.id);
    const key = [lang, task.done ? "done" : statusOf(task), task.lane, task.createdAt, task.doneAt, state.readOnly, ask ? ask.label : "", canAttach()].join("|");
    if (d && d.dataset.key === key) return;
    if (!d) { d = el("div", "card-detail"); d.addEventListener("dblclick", (ev) => ev.stopPropagation()); node.append(d); }
    d.dataset.key = key;
    const now = Date.now();
    const meta = [task.createdAt ? t("cdCreated", ago(task.createdAt, now)) : "", task.doneAt ? t("cdDoneAt", ago(task.doneAt, now)) : ""].filter(Boolean).join(" · ");
    // As the Agent Inbox opens a card: a quiet line on top, then the choices, then the buttons on the right.
    const acts = el("div", "cd-acts");
    acts.append(cdBtn(t("remove"), () => { const n = cardEls.get(task.id); const nx = n ? neighbour(n) : null; removeTask(task.id); if (nx) nx.focus({ preventScroll: true }); }, "is-danger"),
      cdBtn(t("edit"), () => startEdit(task.id)));
    if (!task.done) acts.append(cdBtn(colName("done"), () => toggleDone(task.id, true), "is-primary"));
    const extras = [];
    if (canAttach()) extras.push(picBtn(task.id));
    if (ask && !task.done) extras.push(askBtn(ask));
    d.replaceChildren(
      el("p", "cd-agent", meta || laneName(task.lane)),
      // Moving and due dates live in the ⋯ menu.
      ...(extras.length ? [cdRow("", extras)] : []),
      acts);
  }
  // A press anywhere outside an open card folds it again; presses in menus, panels, dialogs and toasts do not,
  // since they often act on that card.
  document.addEventListener("click", (ev) => {
    const hit = ev.target instanceof Element ? ev.target : null;
    if (!hit || !state.expanded.size || hit.closest(".menu, .settings, .pf-panel, .toasts, dialog")) return;
    for (const id of [...state.expanded]) {
      const node = cardEls.get(id) || agentEls.get(id);
      if (!node || !node.isConnected) { state.expanded.delete(id); continue; }
      if (!node.contains(hit) && !node.dataset.leaving) toggleExpand(id);
    }
  }, true);
  function toggleExpand(id) {
    const node = cardEls.get(id) || agentEls.get(id);
    if (!node) return;
    const scope = view === "list" ? inboxEl : $("#lanes");
    const from = node.offsetHeight;
    flip(scope, () => {
      if (state.expanded.has(id)) state.expanded.delete(id); else state.expanded.add(id);
      const task = state.tasks.get(id);
      if (task) paintCard(node, task);
      else { const c = findAgentCard(id); if (c) paintAgentCard(node, c); }
    });
    const to = node.offsetHeight;
    if (motion() && from !== to) {
      node.style.overflow = "hidden";
      node.animate([{ height: from + "px" }, { height: to + "px" }], { duration: 380, easing: EASE }).finished.then(() => { node.style.overflow = ""; }, () => { node.style.overflow = ""; });
    }
    requestAnimationFrame(checkClamps);
  }
  // "More" shows only on cards whose text is cut off.
  function checkClamps() {
    for (const node of cardEls.values()) {
      if (!node.isConnected) continue;
      const more = $(".more-text", node);
      if (view === "list" || node.closest(".rows")) { more.hidden = true; continue; }
      const txt = $(".text", node), dp = $(".desc", node);
      const cut = (e) => e && !e.hidden && e.scrollHeight > e.clientHeight + 2;
      more.hidden = !(node.hasAttribute("data-expanded") || cut(txt) || cut(dp));
    }
  }

  const foldedLanes = new Set((() => { try { return JSON.parse(ls.get(LANE_FOLD_KEY, "[]")) || []; } catch (e) { return []; } })());
  // ---------- render with FLIP ----------
  function grouped() {
    const g = Object.fromEntries(COLS.map((c) => [c, []]));
    const cutoff = startOfDay(Date.now()) - (DONE_WINDOW_DAYS - 1) * DAY;
    let olderDone = 0;
    for (const task of state.tasks.values()) {
      if (state.hidden.has(task.id) || !pfTask(task)) continue;
      if (task.done) { if ((task.doneAt || 0) >= cutoff) g.done.push(task); else olderDone++; }
      else g[statusOf(task)].push(task);
    }
    for (const c of OPEN_COLS) g[c].sort((a, b) => (b.order || 0) - (a.order || 0));
    g.done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    return { g, olderDone };
  }

  function render({ cascade = false, animate = true } = {}) {
    // A card being dragged owns its place until it is dropped; the drop renders again.
    if (drag && drag.live) return;
    // A stack still folding lands first, so this render starts from settled cards.
    if (state.landFolds) state.landFolds();
    const { g, olderDone } = grouped();
    const ag = agentCards();
    const items = {};
    for (const l of OPEN_COLS) items[l] = g[l].map((task) => ({ id: task.id, task })).concat(ag[l].flatMap((c) => [{ id: c.id, c }, ...(c.subs || []).map((x) => ({ id: x.id, c: x, sub: true }))]));
    // Done mixes your tasks and finished agent runs, newest first; the newest few show until you open the rest.
    const doneAll = g.done.map((task) => ({ id: task.id, task, at: task.doneAt || 0 }))
      .concat(ag.done.map((c) => ({ id: c.id, c, at: endedAt(c.run) })))
      .sort((a, b) => b.at - a.at);
    items.done = state.doneAll ? doneAll : doneAll.slice(0, DONE_SHOWN);
    const visible = new Set(ALL.flatMap((l) => items[l].map((x) => x.id)));
    const first = new Map();
    if (animate && motion()) for (const node of $$(".card")) first.set(node, node.getBoundingClientRect());

    for (const l of ALL) {
      const ul = listFor(l);
      // A card that is animating out keeps its slot until it is gone.
      const live = () => [...ul.children].filter((c) => c.classList.contains("card") && !c.dataset.leaving);
      items[l].forEach((it, i) => {
        const node = it.task ? cardEl(it.id) : agentEl(it.id);
        if (it.task) { if (!node.querySelector(".edit-input")) paintCard(node, it.task); }
        else paintAgentCard(node, it.c);
        const ref = live()[i];
        if (ref !== node) ul.insertBefore(node, ref || null);
      });
    }
    for (const ul of [...Object.values(boardLists), ...Object.values(inboxLists)]) {
      for (const node of [...ul.children]) if (node.classList.contains("card") && !visible.has(node.dataset.id)) exitCard(node);
    }
    for (const [id, node] of cardEls) if (!state.tasks.has(id) && !node.isConnected) { cardEls.delete(id); state.expanded.delete(id); }
    for (const [id, node] of agentEls) if (!visible.has(id) && !node.isConnected) agentEls.delete(id);

    // Everything that can move the layout changes before the FLIP measures it.
    for (const l of ALL) {
      const n = l === "done" ? doneAll.length : items[l].filter((x) => !x.sub).length;
      setCount(l, n);
      empties[l].hidden = state.loaded && n > 0;
      empties[l].textContent = state.loaded ? STR[lang].empty[l] : t("loading");
      if (l === "done") continue;
      const sec = $("#lane-" + l);
      const wasEmpty = sec.hasAttribute("data-empty");
      const isEmpty = state.loaded && n === 0;
      sec.toggleAttribute("data-empty", isEmpty);
      if (!isEmpty) sec.removeAttribute("data-open");
      sec.toggleAttribute("data-folded", !isEmpty && foldedLanes.has(l));
      const lb = $(".lane-btn", sec);
      lb.setAttribute("aria-expanded", String(isEmpty ? sec.hasAttribute("data-open") : !sec.hasAttribute("data-folded")));
      if (wasEmpty !== isEmpty) lb.title = "";
      lb.setAttribute("aria-label", t("laneToggle", colName(l), n));
      laneTabs.setCount(l, n);
      roll(inboxCounts[l], n);
    }
    const tg = $("#doneToggle");
    tg.hidden = doneAll.length <= DONE_SHOWN;
    setText(tg, state.doneAll ? t("showLess") : t("showAll", doneAll.length));
    tg.setAttribute("aria-expanded", String(state.doneAll));
    setText($("#doneSub"), t("doneSub"));
    $("#doneMore").hidden = olderDone === 0;
    $("#doneMoreText").textContent = olderDone ? t("doneMore", olderDone) : "";
    $("#pruneOld").hidden = state.readOnly;
    renderSummary(g);
    renderStatus(ag);
    renderFilter();
    requestAnimationFrame(checkClamps);

    if (!animate || !motion()) return;
    let n = 0;
    const placed = ALL.flatMap((l) => items[l].map((it) => (it.task ? cardEls.get(it.id) : agentEls.get(it.id)))).filter((node) => node && node.isConnected);
    // Measure the real slots with no move in flight, so a retargeted card starts where it is drawn. A card still
    // fading in keeps its fade (cards landing one after another would cut it short), and every move stops before
    // anything is measured, so the layout is worked out once rather than once per card.
    // A step sliding out of its stack keeps that slide rather than a move.
    const sliding = (node) => node.getAnimations().some((a) => a.id === "stack");
    for (const node of placed) if (first.has(node)) for (const a of node.getAnimations()) if (a.id !== "enter" && a.id !== "stack") a.cancel();
    for (const node of placed) {
      if (sliding(node)) continue;
      const f = first.get(node);
      if (!f) {
        if (!node.getBoundingClientRect().width) continue;
        const delay = cascade ? Math.min(n++ * 35, 700) : 0;
        node.animate([{ opacity: 0, transform: "translateY(8px)", filter: "blur(3px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
          { duration: cascade ? 560 : 640, delay, easing: EASE, fill: "backwards", id: "enter" });
        continue;
      }
      const r = node.getBoundingClientRect();
      if (!r.width) continue;
      const dx = f.left - r.left, dy = f.top - r.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      const far = Math.abs(dx) > 40 || Math.abs(dy) > 160;
      if (far) node.classList.add("is-flying");
      const anim = node.animate(
        far
          ? [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 14}px) rotate(${dx > 0 ? 1.5 : -1.5}deg)`, offset: 0.45 }, { transform: "none" }]
          : [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: far ? 620 : 420, easing: EASE });
      anim.finished.then(() => node.classList.remove("is-flying"), () => node.classList.remove("is-flying"));
    }
  }

  function exitCard(node) {
    if (node.dataset.leaving) return;
    node.dataset.leaving = "1";
    if (!motion() || !node.getBoundingClientRect().width) { node.remove(); return; }
    const h = node.offsetHeight;
    node.style.overflow = "hidden";
    node.animate([{ opacity: 1, height: h + "px" }, { opacity: 0, height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", borderWidth: "0px", transform: "scale(.98)" }],
      { duration: 300, easing: EASE }).finished.then(() => node.remove(), () => node.remove());
  }

  function setCount(lane, n) {
    const c = counts[lane];
    c.setAttribute("aria-label", String(n));
    roll(c, n);
  }

  // ---------- summary ----------
  let lastPct = -1;
  function renderSummary(g) {
    const now = Date.now();
    const today0 = startOfDay(now);
    $("#sumDate").textContent = fmtLong.format(new Date(now));

    let doneToday = 0;
    const perDay = new Map();
    for (const task of state.tasks.values()) {
      if (!task.done || !task.doneAt || state.hidden.has(task.id)) continue;
      if (task.doneAt >= today0) doneToday++;
      const k = dayKey(task.doneAt);
      perDay.set(k, (perDay.get(k) || 0) + 1);
    }
    // Today's progress still follows due dates, whatever column a task sits in.
    const openToday = [...state.tasks.values()].filter((task) => !task.done && !state.hidden.has(task.id) && task.lane === "today").length;
    const total = doneToday + openToday;
    roll($("#doneToday"), doneToday);
    roll($("#totalToday"), total);
    const pct = total ? Math.round((doneToday / total) * 100) : 0;
    $("#barFill").style.setProperty("--p", (pct / 100).toFixed(3));
    if (lastPct >= 0 && pct > lastPct) shine($("#barShine"));
    lastPct = pct;
    $("#bar").setAttribute("aria-valuenow", String(pct));
    setText($("#sumPct"), total ? pct + "%" : "");
    $("#sumNote").textContent = !state.loaded ? t("noteLoading")
      : total === 0 ? t("noteEmpty")
      : openToday === 0 ? t("noteAllDone")
      : t("noteLeft", openToday);

    const open = OPEN_COLS.reduce((s, c) => s + g[c].length, 0);
    roll($("#openCount"), open);
    setText($("#openNote"), t("openNote", g.doing.length, g.test.length));

    const days = [];
    for (let i = 13; i >= 0; i--) {
      const ms = today0 - i * DAY + 12 * 3600000;
      days.push({ key: dayKey(ms), label: fmtShort.format(new Date(ms)), n: perDay.get(dayKey(ms)) || 0, today: i === 0 });
    }
    const max = Math.max(1, ...days.map((d) => d.n));
    const chart = $("#chart");
    if (chart.children.length !== 14) chart.replaceChildren(...days.map(() => document.createElement("i")));
    days.forEach((d, i) => {
      const c = chart.children[i];
      c.style.setProperty("--v", (d.n ? Math.max(10, Math.round((d.n / max) * 100)) : 0) + "%");
      c.classList.toggle("is-today", d.today && d.n > 0);
      c.classList.toggle("is-zero", d.n === 0);
      c.title = t("barTitle", d.label, d.n);
      let b = $("b", c);
      const showLabel = d.n > 0 && (d.n === max || d.today);
      if (showLabel) { if (!b) { b = document.createElement("b"); c.append(b); } b.textContent = d.n; }
      else if (b) b.remove();
    });
    const sum14 = days.reduce((s, d) => s + d.n, 0);
    const sum7 = days.slice(7).reduce((s, d) => s + d.n, 0);
    $("#chartTotal").innerHTML = t("chartTotal", sum14, sum7);
    $("#axisStart").textContent = days[0].label;
    const best = days.reduce((a, d) => (d.n > a.n ? d : a), days[0]);
    chart.setAttribute("aria-label", sum14 ? t("chartAria", sum14, best.n, best.label, days[13].n) : t("chartAriaEmpty"));

    const examples = [...state.tasks.values()].filter((task) => task.example).length;
    $("#examples").hidden = !examples || state.readOnly;
    $("#examplesText").textContent = t("examplesText", examples);
  }

  function renderStatus(ag = agentCards()) {
    const s = $("#status");
    const pending = state.queue.length + (state.sorting ? 1 : 0);
    // Agent cards in the open columns count too, so the number matches what the lanes show.
    const open = [...state.tasks.values()].filter((task) => !task.done && !state.hidden.has(task.id) && pfTask(task)).length
      + OPEN_COLS.reduce((n, c) => n + ag[c].length, 0);
    const txt = $("#statusText");
    s.hidden = state.loaded && state.live && pending === 0;
    if (!state.loaded) txt.textContent = t("connecting");
    else if (!state.live) txt.textContent = t("offline");
    else if (pending > 0) txt.textContent = t("sortingN", pending);
    tabSeg.setCount("tasks", state.loaded ? open : null);
  }

  // ---------- intake ----------
  function enqueue(lines, when) {
    if (state.readOnly) return;
    for (const raw of lines) {
      const p = parseLine(raw);
      if (p) state.queue.push({ ...p, when });
    }
    renderStatus();
    pump();
  }

  async function pump() {
    if (state.sorting || !state.store || !state.loaded) return;
    state.sorting = true;
    while (state.queue.length) {
      const item = state.queue.shift();
      renderStatus();
      try { await sortOne(item); } catch (e) { /* keep the queue moving */ }
      await sleep(140);
    }
    state.sorting = false;
    renderStatus();
  }

  // Tasks that arrive from elsewhere (another device, an agent writing many at once) land one at a time, oldest
  // first, so each new card drops in on top the way typed ones do. They stay out of the board until their turn.
  const DRIP_MS = 140;
  const drip = { ids: [], timer: 0 };
  function dripNew(ids) {
    if (!ids.length || !motion() || document.visibilityState !== "visible") return;
    const tasks = ids.map((id) => state.tasks.get(id)).filter(Boolean).sort((a, b) => (a.order || a.createdAt || 0) - (b.order || b.createdAt || 0));
    for (const task of tasks) { state.hidden.add(task.id); drip.ids.push(task.id); }
    if (!drip.timer) drip.timer = setTimeout(dripNext, 0);
  }
  function dripNext() {
    // Nothing lands while a card is held: the board does not repaint until it is dropped.
    if (drag && drag.live) { drip.timer = setTimeout(dripNext, DRIP_MS); return; }
    drip.timer = 0;
    try {
      // A task deleted while it waited is skipped.
      let task = null;
      while (!task && drip.ids.length) { const id = drip.ids.shift(); state.hidden.delete(id); task = state.tasks.get(id) || null; }
      if (task && !task.done) sfx.play("sort", statusOf(task));
      render();
    } finally {
      if (drip.ids.length && !drip.timer) drip.timer = setTimeout(dripNext, DRIP_MS);
    }
  }
  // A tab in the background gets slow timers: show the rest at once instead of dripping for minutes.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" || !drip.ids.length) return;
    clearTimeout(drip.timer);
    drip.timer = 0;
    for (const id of drip.ids) state.hidden.delete(id);
    drip.ids.length = 0;
    render({ animate: false });
  });

  async function sortOne(item) {
    const lane = item.when === "auto" ? classify(item.text) : item.when;
    const status = lane === "today" ? "next" : "todo";
    const dup = findDuplicate(item.text);
    if (dup) {
      const dupLane = colName(statusOf(dup));
      const field = $("#field");
      field.classList.remove("is-shake"); void field.offsetWidth; field.classList.add("is-shake");
      sfx.play("dup");
      announce(t("sayDup", item.text, dupLane));
      toast(t("toastDup", shorten(dup.text), dupLane), { tone: "info" });
      const node = cardEls.get(dup.id);
      if (node && node.isConnected && motion()) node.animate([{ boxShadow: "0 0 0 0 transparent" }, { boxShadow: "0 0 0 4px var(--accent-soft)" }, { boxShadow: "0 0 0 0 transparent" }], { duration: 900, easing: EASE });
      return;
    }
    const id = state.store.newId();
    const now = Date.now();
    state.fresh.set(id, now + 1600);
    setTimeout(() => { state.fresh.delete(id); const task = state.tasks.get(id); const node = cardEls.get(id); if (task && node && !node.querySelector(".edit-input")) paintCard(node, task); }, 1700);
    write(id, { text: item.text, tag: item.tag, lane, status, done: false, doneAt: null, createdAt: now, order: now }, "set");
    sfx.play("sort", status);
    if (view === "board" && getComputedStyle($("#laneTabsWrap")).display !== "none") laneTabs.select(status);
    render();
    const btn = $("#sortBtn"); btn.classList.remove("is-sent"); void btn.offsetWidth; btn.classList.add("is-sent");
    announce(t("saySorted", item.text, colName(status)));
    if (!pfTask({ tag: item.tag })) toast(t("pfHiddenNew"), { action: t("pfShowAll"), onAction: () => setFilter([]), tone: "info" });
  }

  function shorten(s) { return s.length > 36 ? s.slice(0, 35) + "…" : s; }

  $("#intake").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const v = input.value;
    if (!v.trim()) { input.focus(); return; }
    enqueue(v.split(/\r?\n/), whenSeg.value);
    input.value = "";
  });
  input.addEventListener("paste", (ev) => {
    const text = ev.clipboardData && ev.clipboardData.getData("text");
    if (!text || !/\n/.test(text.trim())) return;
    ev.preventDefault();
    const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]\s*|\d+[.)]\s*)?(?:\[[ xX]?\]\s*)?/, ""));
    enqueue(lines, whenSeg.value);
  });

  // ---------- actions ----------
  async function toggleDone(id, checked) {
    const task = state.tasks.get(id);
    if (!task || state.readOnly) return;
    if (!checked && state.checking.has(id)) {
      state.checking.delete(id);
      render({ animate: false });
      return;
    }
    const node = cardEls.get(id);
    if (checked && !task.done) {
      if (state.checking.has(id)) return;
      const token = {};
      state.checking.set(id, token);
      // The ring fills and pops, the tick draws itself, a line strikes the text, then the card moves to Done.
      if (node) { node.classList.add("is-checking"); $("input[type=checkbox]", node).checked = true; }
      sfx.play("done");
      await sleep(820);
      if (state.checking.get(id) !== token) return;
      state.checking.delete(id);
      const cur = state.tasks.get(id);
      if (!cur || cur.done) { render(); return; }
      const doneAt = Date.now();
      write(id, { ...cur, done: true, doneAt }, "update", { done: true, doneAt });
      state.expanded.delete(id);
      render();
      announce(t("sayDone", cur.text));
      offerUndo(t("toastDone", shorten(cur.text)), () => {
        const now = state.tasks.get(id);
        if (!now || !now.done) return;
        write(id, { ...now, done: false, doneAt: null }, "update", { done: false, doneAt: null });
        sfx.play("undo");
        render();
      }, "ok");
    } else if (!checked && task.done) {
      const next = { ...task, done: false, doneAt: null, order: Date.now() };
      write(id, next, "update", { done: false, doneAt: null, order: next.order });
      sfx.play("undo");
      render();
      announce(t("sayMoved", task.text, colName(statusOf(next))));
    }
  }

  function moveTo(id, col) {
    const task = state.tasks.get(id);
    if (!task || state.readOnly) return;
    if (col === "done") { toggleDone(id, true); return; }
    if (!task.done && statusOf(task) === col) return;
    const order = Date.now();
    write(id, { ...task, status: col, done: false, doneAt: null, order }, "update", { status: col, done: false, doneAt: null, order });
    sfx.play("sort", col);
    render();
    announce(t("sayMoved", task.text, colName(col)));
    const node = cardEls.get(id);
    if (node && view === "board" && getComputedStyle($("#laneTabsWrap")).display !== "none") laneTabs.select(col);
    if (node) node.focus({ preventScroll: true });
  }

  function setDue(id, due) {
    const task = state.tasks.get(id);
    if (!task || state.readOnly || task.lane === due) return;
    write(id, { ...task, lane: due }, "update", { lane: due });
    render({ animate: false });
    announce(t("dueTo", laneName(due)));
    const node = cardEls.get(id);
    if (node) node.focus({ preventScroll: true });
  }
  function removeTask(id) {
    const task = state.tasks.get(id);
    if (!task || state.readOnly) return;
    const saved = body(task);
    write(id, null, "remove");
    sfx.play("remove");
    render();
    offerUndo(t("toastDeleted", shorten(task.text)), () => { write(id, saved, "set"); render(); });
  }

  function offerUndo(message, restore, tone) {
    const entry = { restore, handle: null };
    entry.handle = toast(message, {
      action: t("undo"),
      tone,
      onAction: () => { if (state.lastUndo === entry) state.lastUndo = null; restore(); },
    });
    state.lastUndo = entry;
  }

  function startEdit(id) {
    const task = state.tasks.get(id);
    const node = cardEls.get(id);
    if (!task || !node || state.readOnly || node.querySelector(".edit-input")) return;
    const p = $(".text", node);
    const field = document.createElement("input");
    field.className = "edit-input";
    field.type = "text";
    field.id = "edit-" + id;
    field.maxLength = 240;
    field.value = task.text + (task.tag ? " " + task.tag : "");
    field.setAttribute("aria-label", t("editAria"));
    p.classList.remove("clamp");
    p.replaceChildren(field);
    field.focus();
    field.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const parsed = parseLine(field.value);
      p.replaceChildren(document.createElement("span"));
      p.classList.add("clamp");
      const cur = state.tasks.get(id);
      if (save && parsed && cur && (parsed.text !== cur.text || parsed.tag !== (cur.tag || ""))) {
        write(id, { ...cur, text: parsed.text, tag: parsed.tag }, "update", { text: parsed.text, tag: parsed.tag });
      }
      render({ animate: false });
      node.focus({ preventScroll: true });
    };
    field.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
    });
    field.addEventListener("click", (ev) => ev.stopPropagation());
    field.addEventListener("blur", () => finish(true));
  }

  function cardKeys(ev, id) {
    if (ev.target.closest("input, .menu, .card-detail")) return;
    const task = state.tasks.get(id);
    if (!task) return;
    const k = ev.key.toLowerCase();
    if (/^[1-6]$/.test(k)) { ev.preventDefault(); moveTo(id, COLS[Number(k) - 1]); }
    else if (k === "x") { ev.preventDefault(); toggleDone(id, !(task.done || state.checking.has(id))); }
    else if (k === "e") { ev.preventDefault(); startEdit(id); }
    else if (k === "i" && canAttach()) { ev.preventDefault(); pickPics(id); }
    else if (k === "a") { const ask = askMenuItem(id); if (ask) { ev.preventDefault(); ask.run(); } }
    else if (k === "delete" || k === "backspace") { ev.preventDefault(); const nextFocus = neighbour(ev.currentTarget); removeTask(id); if (nextFocus) nextFocus.focus(); }
    else if (k === "enter" || k === " ") {
      if (ev.target !== ev.currentTarget) return;
      ev.preventDefault();
      if (view === "list" && !ev.currentTarget.closest(".rows")) toggleExpand(id); else openMenu(id, $(".more", ev.currentTarget));
    }
    else if (k === "arrowdown" || k === "arrowup") {
      const sib = k === "arrowdown" ? ev.currentTarget.nextElementSibling : ev.currentTarget.previousElementSibling;
      if (sib && sib.classList.contains("card")) { ev.preventDefault(); sib.focus(); }
    }
  }
  function neighbour(node) {
    const n = node.nextElementSibling || node.previousElementSibling;
    return n && n.classList.contains("card") ? n : null;
  }

  // ---------- menu ----------
  let menuFor = null;
  function openMenu(id, anchor) {
    const task = state.tasks.get(id);
    if (!task || state.readOnly) return;
    if (!menu.hidden && menuFor && menuFor.anchor === anchor) { closeMenu(); return; }
    closeMenu();
    const items = [];
    COLS.forEach((c, i) => items.push({ label: t("moveTo", colName(c)), key: String(i + 1), dot: c, current: c === "done" ? !!task.done : !task.done && statusOf(task) === c, run: () => moveTo(id, c) }));
    items.push({ sep: true });
    LANES.forEach((l) => items.push({ label: t("dueTo", laneName(l)), current: task.lane === l, run: () => setDue(id, l) }));
    items.push({ sep: true });
    const keepFocus = () => { const node = cardEls.get(id); if (node && node.isConnected) node.focus({ preventScroll: true }); };
    items.push(task.done
      ? { label: t("markOpen"), key: "X", run: () => { toggleDone(id, false); keepFocus(); } }
      : { label: t("markDone"), key: "X", run: () => { toggleDone(id, true); keepFocus(); } });
    items.push({ label: t("edit"), key: "E", run: () => startEdit(id) });
    if (canAttach()) items.push({ label: t("picAdd"), key: "I", run: () => pickPics(id) });
    const ask = askMenuItem(id);
    if (ask) items.push(ask);
    items.push({ label: t("remove"), key: "Del", danger: true, run: () => {
      const node = cardEls.get(id);
      const next = node ? neighbour(node) : null;
      removeTask(id);
      if (next) next.focus({ preventScroll: true });
    } });
    showMenu(anchor, items, { id, anchor });
  }
  function showMenu(anchor, items, owner, label = t("menuAria")) {
    menuFor = owner;
    menu.setAttribute("aria-label", label);
    anchor.setAttribute("aria-expanded", "true");
    menu.replaceChildren(...items.map((it) => {
      if (it.sep) return document.createElement("hr");
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      if (it.current) b.setAttribute("aria-current", "true");
      if (it.danger) b.classList.add("is-danger");
      const s = el("span", "mi");
      if (it.dot) { const d = el("span", "lane-dot"); d.dataset.lane = it.dot; d.setAttribute("aria-hidden", "true"); s.append(d); }
      s.append(el("span", "", it.current ? `${it.label} (${t("here")})` : it.label));
      b.append(s);
      if (it.key) { const kb = document.createElement("kbd"); kb.textContent = it.key; b.append(kb); }
      b.addEventListener("click", () => { closeMenu(false); it.run(); });
      return b;
    }));
    menu.hidden = false;
    const r = anchor.getBoundingClientRect();
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    const left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8));
    const below = r.bottom + 6 + mh < window.innerHeight;
    menu.style.left = left + "px";
    menu.style.top = (below ? r.bottom + 6 : Math.max(8, r.top - mh - 6)) + "px";
    menu.style.transformOrigin = below ? "top right" : "bottom right";
    const firstItem = menu.querySelector("button:not([aria-current])") || menu.querySelector("button");
    if (firstItem) firstItem.focus();
  }
  function closeMenu(restore = true) {
    if (menu.hidden) return;
    menu.hidden = true;
    if (menuFor) {
      menuFor.anchor.setAttribute("aria-expanded", "false");
      if (restore && menuFor.anchor.isConnected) menuFor.anchor.focus();
    }
    menuFor = null;
  }
  menu.addEventListener("keydown", (ev) => {
    const list = $$("button", menu);
    const i = list.indexOf(document.activeElement);
    if (ev.key === "Escape") { ev.preventDefault(); closeMenu(); }
    else if (ev.key === "ArrowDown") { ev.preventDefault(); list[(i + 1) % list.length].focus(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    else if (ev.key === "Tab") { closeMenu(false); }
  });
  document.addEventListener("click", (ev) => { if (!menu.hidden && !menu.contains(ev.target) && !(menuFor && menuFor.anchor.contains(ev.target))) closeMenu(false); });
  window.addEventListener("resize", () => closeMenu(false));
  window.addEventListener("scroll", () => closeMenu(false), { passive: true });

  // ---------- drag and drop ----------
  // Our own pointer drag, so a finger works as well as a mouse. A mouse picks a card up once it moves a few pixels;
  // a finger once it has held still for a moment, so a quick swipe still scrolls. The card lifts and follows the
  // pointer, the others slide apart where it would land, and it settles into that slot when you let go.
  // Dropped on Done it is ticked off; dropped on a folded lane it goes to the top of that lane.
  const DRAG_SLOP = 5, PRESS_MS = 260, PRESS_SLOP = 10, EDGE = 56;
  let eatClick = false;
  const realCards = (ul) => [...ul.children].filter((c) => c.classList.contains("card") && !c.classList.contains("is-agent") && !c.dataset.leaving && !c.hasAttribute("data-ghost"));
  const nextOf = (n) => { let x = n.nextElementSibling; while (x && x.hasAttribute("data-ghost")) x = x.nextElementSibling; return x; };
  const zoneAt = (x, y) => { const hit = document.elementFromPoint(x, y); return hit ? hit.closest(".lane, .ib-sec, #doneSec") : null; };
  // A zone whose list is hidden (a folded lane, or an empty one shown as a rail) takes the card without a slot.
  const isRail = (zone) => zone.dataset.lane === "done" || !zone.querySelector("ul").offsetParent;

  function dragPress(ev, id, touch) {
    if (state.readOnly || drag) return;
    const node = cardEls.get(id);
    if (!node || node.dataset.leaving || node.querySelector(".edit-input")) return;
    if (ev.target.closest(".check,.more,.card-detail,.card-thumb,button,input,textarea,a")) return;
    const p = touch ? ev.changedTouches[0] : ev;
    if (touch && ev.touches.length > 1) return;
    if (!touch && ev.button !== 0) return;
    drag = { id, node, touch, pid: touch ? p.identifier : ev.pointerId, x0: p.clientX, y0: p.clientY, x: p.clientX, y: p.clientY, live: false, timer: 0, raf: 0 };
    if (touch) {
      node.classList.add("is-pressing");
      drag.timer = setTimeout(() => { if (drag && !drag.live) dragBegin(); }, PRESS_MS);
    }
  }
  function dragTrack(x, y) {
    if (drag.settling) return;
    drag.x = x; drag.y = y;
    if (!drag.live) {
      const far = Math.hypot(x - drag.x0, y - drag.y0);
      if (drag.touch) { if (far > PRESS_SLOP) dragEnd(); return; }
      if (far < DRAG_SLOP) return;
      dragBegin();
    }
    dragFollow();
  }
  function dragBegin() {
    const d = drag, node = d.node;
    closeMenu(false);
    getSelection()?.removeAllRanges();
    if (d.touch && navigator.vibrate) navigator.vibrate(8);
    const r = node.getBoundingClientRect();
    d.dx = d.x0 - r.left; d.dy = d.y0 - r.top; d.h = r.height;
    const ghost = node.cloneNode(true);
    ghost.removeAttribute("data-flip");
    ghost.removeAttribute("data-id");
    ghost.removeAttribute("tabindex");
    ghost.setAttribute("data-ghost", "");
    ghost.setAttribute("aria-hidden", "true");
    ghost.classList.remove("is-pressing", "is-flying");
    ghost.classList.add("drag-ghost");
    ghost.style.width = r.width + "px";
    ghost.style.transformOrigin = `${d.dx}px ${d.dy}px`;
    ghost.style.translate = `${r.left}px ${r.top}px`;
    // It stays inside the card's own list, so it keeps that list's look (a lane card, a List card, a Done row).
    node.parentNode.append(ghost);
    d.ghost = ghost;
    d.from = { ul: node.parentNode, next: nextOf(node) };
    d.live = true;
    node.classList.remove("is-pressing");
    node.classList.add("is-slot");
    document.documentElement.classList.add("is-card-drag");
    requestAnimationFrame(() => ghost.classList.add("is-up"));
    d.scroller = scrollerOf($("#lanes"));
    d.raf = requestAnimationFrame(autoScroll);
    dragFollow();
  }
  // Moves the lifted card, lights the zone under it and slides the slot to where it would land.
  function dragFollow() {
    const d = drag;
    d.ghost.style.translate = `${d.x - d.dx}px ${d.y - d.dy}px`;
    const zone = zoneAt(d.x, d.y);
    if (zone !== d.zone) { if (d.zone) d.zone.classList.remove("is-over"); d.zone = zone; if (zone) zone.classList.add("is-over"); }
    if (!zone || isRail(zone)) return;
    const ul = zone.querySelector("ul");
    // Before the first card whose middle is below the pointer; read from layout, so cards still gliding do not jitter.
    let ref = null;
    for (const c of realCards(ul)) {
      if (c === d.node) continue;
      const base = c.offsetParent ? c.offsetParent.getBoundingClientRect().top : 0;
      if (d.y < base + c.offsetTop + c.offsetHeight / 2) { ref = c; break; }
    }
    // Below the last task, still ahead of any agent cards.
    if (!ref) ref = [...ul.children].find((c) => c.classList.contains("is-agent")) || null;
    if (d.node.parentNode === ul && nextOf(d.node) === ref) return;
    flip($("#panel-tasks"), () => { ul.insertBefore(d.node, ref); keepHome(); });
  }
  // In the List view the sections stack, so a card leaving one would pull every section below it up under the
  // pointer. Its old place keeps its height until the card comes back or is dropped.
  function keepHome() {
    const d = drag;
    const away = view === "list" && d.node.parentNode !== d.from.ul;
    if (!away) { if (d.home) { d.home.remove(); d.home = null; } return; }
    if (d.home) return;
    d.home = el("li", "drag-home");
    d.home.setAttribute("data-ghost", "");
    d.home.setAttribute("aria-hidden", "true");
    d.home.style.height = d.h + "px";
    d.from.ul.insertBefore(d.home, d.from.next && d.from.next.parentNode === d.from.ul ? d.from.next : null);
  }
  // The board scrolls sideways on a phone, and the page (or whatever holds it) up and down.
  function scrollerOf(n) {
    for (let p = n && n.parentElement; p && p !== document.body; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return document.scrollingElement || document.documentElement;
  }
  function autoScroll() {
    const d = drag;
    if (!d || !d.live || d.settling) return;
    const speed = (over) => Math.min(20, 2 + over / 3);
    let moved = false;
    const lanes = $("#lanes");
    if (view === "board" && lanes.scrollWidth > lanes.clientWidth + 1) {
      const r = lanes.getBoundingClientRect();
      const v = d.x < r.left + EDGE ? -speed(r.left + EDGE - d.x) : d.x > r.right - EDGE ? speed(d.x - (r.right - EDGE)) : 0;
      if (v) { const was = lanes.scrollLeft; lanes.scrollLeft += v; moved = lanes.scrollLeft !== was; }
    }
    const s = d.scroller;
    const page = s === document.scrollingElement || s === document.documentElement;
    const top = page ? 0 : s.getBoundingClientRect().top, bottom = page ? innerHeight : s.getBoundingClientRect().bottom;
    const v = d.y < top + EDGE ? -speed(top + EDGE - d.y) : d.y > bottom - EDGE ? speed(d.y - (bottom - EDGE)) : 0;
    if (v) { const was = s.scrollTop; s.scrollTop += v; moved = moved || s.scrollTop !== was; }
    if (moved) dragFollow();
    d.raf = requestAnimationFrame(autoScroll);
  }
  // The lifted card glides onto `to` (or shrinks into it when `into`), then `after` runs.
  function dragSettle(to, after, into = false) {
    const d = drag, g = d.ghost;
    d.settling = true;
    cancelAnimationFrame(d.raf);
    const end = () => { g.remove(); after(); };
    if (!motion()) { end(); return; }
    const r = to.getBoundingClientRect();
    const from = g.style.translate;
    g.classList.remove("is-up");
    if (into) {
      const at = `${r.left + r.width / 2 - d.dx}px ${r.top + Math.min(r.height, 120) / 2 - d.dy}px`;
      g.animate([{ translate: from, scale: 1.03, opacity: 1 }, { translate: at, scale: 0.4, opacity: 0 }], { duration: 260, easing: EASE, fill: "forwards" }).finished.then(end, end);
    } else {
      g.animate([{ translate: from }, { translate: `${r.left}px ${r.top}px` }], { duration: 240, easing: EASE, fill: "forwards" }).finished.then(end, end);
    }
  }
  function dragPutBack() {
    const d = drag;
    if (d.node.parentNode === d.from.ul && nextOf(d.node) === d.from.next) return;
    flip($("#panel-tasks"), () => { d.from.ul.insertBefore(d.node, d.from.next && d.from.next.parentNode === d.from.ul ? d.from.next : null); keepHome(); });
  }
  function dragRelease() {
    const d = drag;
    if (!d.live) { dragEnd(); return; }
    eatClick = true;
    setTimeout(() => { eatClick = false; }, 0);
    const { node, id, zone } = d;
    const task = state.tasks.get(id);
    if (!task) { d.ghost.remove(); dragEnd(); return; }
    if (zone && isRail(zone)) {
      const lane = zone.dataset.lane;
      dragPutBack();
      if (lane === "done") { dragSettle(node, () => { dragEnd(); if (!task.done) toggleDone(id, true); }); return; }
      dragPlace(task, lane, Date.now());
      dragSettle(zone, dragEnd, true);
      return;
    }
    const ul = node.parentNode;
    const lane = ul.dataset.board || ul.dataset.inbox;
    if (lane !== "done" && (task.done || ul !== d.from.ul || nextOf(node) !== d.from.next)) {
      // Between the neighbours it landed on: newer orders sit higher.
      const peers = realCards(ul);
      const i = peers.indexOf(node);
      const above = peers[i - 1] && state.tasks.get(peers[i - 1].dataset.id), below = peers[i + 1] && state.tasks.get(peers[i + 1].dataset.id);
      let order;
      if (!above && !below) order = Date.now();
      else if (!above) order = Math.max((below.order || 0) + 1000, Date.now());
      else if (!below) order = (above.order || 0) - 1000;
      else order = ((above.order || 0) + (below.order || 0)) / 2;
      dragPlace(task, lane, order);
    } else if (lane === "done") dragPutBack();
    dragSettle(node, dragEnd);
  }
  function dragPlace(task, lane, order) {
    write(task.id, { ...task, status: lane, done: false, doneAt: null, order }, "update", { status: lane, done: false, doneAt: null, order });
    sfx.play("sort", lane);
    announce(t("sayMoved", task.text, colName(lane)));
  }
  function dragAbort() {
    if (!drag.live) { dragEnd(); return; }
    dragPutBack();
    dragSettle(drag.node, dragEnd);
  }
  function dragEnd() {
    const d = drag;
    if (!d) return;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.raf);
    if (d.ghost) d.ghost.remove();
    if (d.home) { const home = d.home; flip($("#panel-tasks"), () => home.remove()); }
    d.node.classList.remove("is-slot", "is-pressing");
    if (d.zone) d.zone.classList.remove("is-over");
    document.documentElement.classList.remove("is-card-drag");
    drag = null;
    if (d.live) render();
  }
  // Mouse and pen.
  window.addEventListener("pointermove", (ev) => { if (drag && !drag.touch && ev.pointerId === drag.pid) dragTrack(ev.clientX, ev.clientY); });
  // Where the pointer lets go counts, even when no move arrived there first.
  const letGo = (x, y) => { if (drag.live && (x !== drag.x || y !== drag.y)) dragTrack(x, y); dragRelease(); };
  window.addEventListener("pointerup", (ev) => { if (drag && !drag.touch && ev.pointerId === drag.pid && !drag.settling) letGo(ev.clientX, ev.clientY); });
  window.addEventListener("pointercancel", (ev) => { if (drag && !drag.touch && ev.pointerId === drag.pid && !drag.settling) dragAbort(); });
  // Fingers use touch events: once a card is held, its moves stop the page from scrolling.
  const touchOf = (ev) => drag && [...ev.changedTouches].find((p) => p.identifier === drag.pid);
  window.addEventListener("touchmove", (ev) => {
    const p = touchOf(ev);
    if (!p) return;
    if (drag.live) ev.preventDefault();
    dragTrack(p.clientX, p.clientY);
  }, { passive: false });
  window.addEventListener("touchend", (ev) => { const p = touchOf(ev); if (p && !drag.settling) letGo(p.clientX, p.clientY); });
  window.addEventListener("touchcancel", (ev) => { if (touchOf(ev) && !drag.settling) dragAbort(); });
  window.addEventListener("contextmenu", (ev) => { if (drag) ev.preventDefault(); });
  window.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && drag && drag.live && !drag.settling) { ev.preventDefault(); dragAbort(); } }, true);
  // The browser's own drag (of the card, its text or a logo) would take the pointer away from ours.
  window.addEventListener("dragstart", (ev) => { if (ev.target.closest && ev.target.closest(".cards, .rows")) ev.preventDefault(); }, true);
  window.addEventListener("click", (ev) => { if (eatClick) { eatClick = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
  // An empty lane folds into a rail; clicking it opens it as a drop target and shows its hint.
  // A lane with cards folds to a rail too when you click its name, and stays folded until you open it again.
  for (const sec of $$(".lane")) {
    $(".lane-btn", sec).addEventListener("click", () => {
      const lb = $(".lane-btn", sec);
      if (sec.hasAttribute("data-empty")) {
        flip($("#lanes"), () => sec.toggleAttribute("data-open"));
        lb.setAttribute("aria-expanded", String(sec.hasAttribute("data-open")));
        return;
      }
      const l = sec.dataset.lane;
      if (foldedLanes.has(l)) foldedLanes.delete(l); else foldedLanes.add(l);
      ls.set(LANE_FOLD_KEY, JSON.stringify([...foldedLanes]));
      flip($("#lanes"), () => sec.toggleAttribute("data-folded", foldedLanes.has(l)));
      lb.setAttribute("aria-expanded", String(!foldedLanes.has(l)));
    });
  }

  // ---------- export ----------
  const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
  const localStamp = (ms) => {
    if (!ms) return "";
    const d = new Date(ms);
    return `${dayKey(ms)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  // Quote every cell, and keep a spreadsheet from reading user text as a formula.
  const csvCell = (v) => {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  function exportedTasks() {
    return [...state.tasks.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  function toJson(tasks) {
    return JSON.stringify({
      app: "to-do-list",
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks: tasks.map((task) => ({
        id: task.id,
        text: task.text,
        tag: task.tag || "",
        due: LANES.includes(task.lane) ? task.lane : "today",
        status: task.done ? "done" : statusOf(task),
        done: !!task.done,
        example: !!task.example,
        createdAt: iso(task.createdAt),
        doneAt: iso(task.doneAt),
        order: task.order || 0,
      })),
    }, null, 2) + "\n";
  }
  function toCsv(tasks) {
    const rows = [t("csvHead")].concat(tasks.map((task) => [
      task.text, task.tag || "", laneName(task.lane), colName(task.done ? "done" : statusOf(task)), task.done ? t("csvDone") : t("csvOpen"),
      localStamp(task.createdAt), localStamp(task.doneAt),
    ]));
    // The byte-order mark lets Excel read Thai text as UTF-8.
    return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }
  async function exportTasks(kind) {
    if (!state.loaded) { toast(t("loading")); return; }
    const tasks = exportedTasks();
    const filename = `todo-list-${dayKey(Date.now())}.${kind}`;
    const data = kind === "json" ? toJson(tasks) : toCsv(tasks);
    if (state.downloads) {
      try {
        const res = await state.downloads.save({ filename, data });
        if (res && res.status === "saved") toast(t("exported", filename));
      } catch (e) {
        const code = (e && e.code) || "unavailable";
        if (code === "declined") return;
        if (code === "rate_limited") { toast(t("exportBusy")); return; }
        if (code === "extension_not_enabled" || code === "rejected_extension") { toast(t("exportFormatOff", kind.toUpperCase()), { warn: true }); return; }
        if (code === "too_large") { toast(t("exportTooLarge"), { warn: true }); return; }
        if (code === "bad_request" || code === "transform_error" || code === "request_unknown") { toast(t("exportFailed"), { warn: true }); return; }
        // unavailable, not_granted, capability_* and unknown codes: saving does not work in this view.
        state.downloads = null;
        $("#exportRow").hidden = true;
        toast(t("exportUnavailable"), { warn: true });
      }
      return;
    }
    if (state.inViewer) { toast(t("exportUnavailable"), { warn: true }); return; }
    // A saved copy opened outside claude.ai can use a plain download link.
    const url = URL.createObjectURL(new Blob([data], { type: kind === "json" ? "application/json" : "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  $("#exportJson").addEventListener("click", () => { closeSettings(false); exportTasks("json"); });
  $("#exportCsv").addEventListener("click", () => { closeSettings(false); exportTasks("csv"); });

  // ---------- examples and old done tasks ----------
  $("#clearExamples").addEventListener("click", () => {
    const ids = [...state.tasks.values()].filter((task) => task.example).map((task) => task.id);
    if (!ids.length || state.readOnly) return;
    removeMany(ids, t("examplesCleared", ids.length));
  });
  $("#pruneOld").addEventListener("click", () => {
    const cutoff = startOfDay(Date.now()) - (DONE_WINDOW_DAYS - 1) * DAY;
    const ids = [...state.tasks.values()].filter((task) => task.done && (task.doneAt || 0) < cutoff).map((task) => task.id);
    if (!ids.length || state.readOnly) return;
    removeMany(ids, t("toastPruned", ids.length));
  });
  function removeMany(ids, message) {
    const saved = ids.map((id) => [id, body(state.tasks.get(id))]);
    for (const id of ids) write(id, null, "remove");
    render();
    offerUndo(message, () => { for (const [id, data] of saved) write(id, data, "set"); render(); });
  }
  $("#doneToggle").addEventListener("click", () => {
    state.doneAll = !state.doneAll;
    ls.set(DONEALL_KEY, state.doneAll ? "1" : "0");
    render();
  });

  // ---------- read-only ----------
  function setReadOnly(on) {
    state.readOnly = on;
    input.disabled = on;
    $("#sortBtn").disabled = on;
    for (const v of ["auto", "today", "week", "later"]) whenSeg.disable(v, on);
    if (on) state.queue.length = 0;
    applyStatic();
    render({ animate: false });
    renderRuns({ animate: false });
  }
