
  // ---------- send to agent ----------
  // A task you hand to an agent waits in `agentAsks` (one document per task, "ask-<task id>") until a Claude Code
  // session picks up the board: it starts a run that carries this taskId and marks the ask taken. The card then
  // follows that run. Agents never write your tasks.
  const asks = { store: null, map: new Map() };
  const ASK_EFFORTS = ["low", "medium", "high", "xhigh", "max"];
  // Which Claude model the agent runs on; "auto" leaves the choice to the session that picks up the board.
  const ASK_MODELS = ["auto", "opus", "sonnet", "haiku", "fable"];
  const ASK_STATUS = ["waiting", "taken", "cancelled"];
  const ASK_PROJECT_KEY = "todo-list:ask-project";
  const askDocId = (taskId) => "ask-" + taskId;
  const ROBOT = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.6" y="3.2" width="8.8" height="6.8" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 1.2v2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="4.4" cy="6.6" r="0.95" fill="currentColor"/><circle cx="7.6" cy="6.6" r="0.95" fill="currentColor"/></svg>';

  function cleanAsk(d) {
    return {
      taskId: clip(d.taskId, 80), project: clip(d.project, 60), note: clip(d.note, 600),
      effort: ASK_EFFORTS.includes(d.effort) ? d.effort : "medium",
      model: ASK_MODELS.includes(d.model) ? d.model : "auto",
      status: ASK_STATUS.includes(d.status) ? d.status : "waiting",
      at: msOr0(d.at), runId: clip(d.runId, 120),
    };
  }
  function onAsksSnapshot(docs) {
    const map = new Map();
    for (const d of docs) {
      if (!d || typeof d.id !== "string") continue;
      const a = cleanAsk(d);
      if (a.taskId && a.status !== "cancelled") map.set(a.taskId, a);
    }
    asks.map = map;
    render({ animate: false });
  }
  function startAsks(db) {
    asks.store = makeDbStore(db, "agentAsks");
    let retry = 0;
    const subscribe = () => {
      asks.store.subscribe((docs) => { retry = 0; onAsksSnapshot(docs); }, (e) => {
        const code = errCode(e);
        if (code === "revoked" || code === "not_granted" || code === "capability_disabled" || code === "capability_removed") return;
        setTimeout(subscribe, Math.min(30000, 2000 * 2 ** retry++));
      });
    };
    subscribe();
  }
  const canAsk = () => !!asks.store && runs.enabled && !state.readOnly;

  // Where a sent task stands: waiting for a session, or the run that took it.
  function askState(task) {
    const ask = asks.map.get(task.id) || null;
    let run = ask && ask.runId ? runs.list.find((r) => r.id === ask.runId) : null;
    if (!run) run = runs.list.filter((r) => r.taskId === task.id).sort((a, b) => b.startedAt - a.startedAt)[0] || null;
    // Sent again after a run ended: the new ask waits. A model you picked shows beside it.
    if (ask && ask.status === "waiting" && (!run || ask.at > run.startedAt)) {
      const label = ask.model !== "auto" ? t("askWaitingModel", STR[lang].askModels[ask.model]) : t("askWaiting");
      return { tone: "p-violet", label, ask };
    }
    if (run) {
      const n = run.steps.length, k = run.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
      if (run.status === "running") {
        if (run.needs || run.steps.some((s) => s.needs)) return { tone: "p-amber", label: t("askNeeds"), run, ask };
        return { tone: "p-blue", label: n ? t("askWorking", k, n) : t("askTaken"), run, ask, live: true };
      }
      if (run.status === "done") return { tone: "p-green", label: t("askDone"), run, ask };
      if (run.status === "failed") return { tone: "p-red", label: t("askFailed"), run, ask };
      if (run.status === "planned") return { tone: "p-blue", label: t("askTaken"), run, ask };
      return { tone: "p-gray", label: t("askStopped"), run, ask };
    }
    if (ask) return { tone: "p-blue", label: t("askTaken"), ask };
    return null;
  }
  // The chip on the card: tap it to see the run, or to change a request still waiting.
  function paintAsk(node, task) {
    const foot = $(".card-foot", node);
    let b = $(".ask-chip", foot);
    const st = asks.store && runs.enabled ? askState(task) : null;
    if (!st) { if (b) b.remove(); return; }
    if (!b) {
      b = el("button", "chip ask-chip");
      b.type = "button";
      b.innerHTML = ROBOT + "<span></span>";
      b.addEventListener("click", (ev) => { ev.stopPropagation(); askChipTap(node.dataset.id); });
      // A tap on the chip is not the start of a card drag.
      b.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      b.addEventListener("touchstart", (ev) => ev.stopPropagation(), { passive: true });
      foot.insertBefore(b, $(".tag", foot));
    }
    const cls = `chip ask-chip ${st.tone}${st.live ? " is-live" : ""}`;
    if (b.className !== cls) b.className = cls;
    setText(b.lastElementChild, st.label);
    const opensRun = askOpensRun(st);
    b.setAttribute("aria-label", opensRun ? t("askChipRun", st.label) : canAsk() ? t("askChipEdit", st.label) : st.label);
    b.title = opensRun ? st.run.title : "";
  }
  // A tap opens the run, unless a newer request is still waiting: then it opens that request.
  const askOpensRun = (st) => !!st.run && !(st.ask && st.ask.status === "waiting" && st.ask.at > st.run.startedAt);
  function askChipTap(taskId) {
    const task = state.tasks.get(taskId);
    const st = task && askState(task);
    if (!st) return;
    if (askOpensRun(st)) showAgents(st.run.id);
    else if (canAsk()) openAsk(taskId);
  }
  // What the card menu and the open card offer.
  function askMenuItem(id) {
    if (!canAsk()) return null;
    const task = state.tasks.get(id);
    const st = task && askState(task);
    if (st && st.run && st.run.status === "running") return { label: t("askOpenRun"), key: "A", run: () => showAgents(st.run.id) };
    if (!task || task.done) return null;
    return { label: st && st.ask && st.ask.status === "waiting" ? t("askEdit") : t("askSend"), key: "A", run: () => openAsk(id) };
  }

  // ---------- the form ----------
  const askDlg = $("#askDlg");
  const askProject = $("#askProject"), askNote = $("#askNote");
  let askFor = null, askEffort = "medium", askModel = "auto", askEditing = false;

  function recentProjects() {
    const seen = [];
    const add = (p) => { if (p && !seen.includes(p)) seen.push(p); };
    add(ls.get(ASK_PROJECT_KEY, ""));
    for (const r of [...runs.list].sort((a, b) => b.updatedAt - a.updatedAt)) add(r.project);
    return seen.slice(0, 6);
  }
  function paintAskChips() {
    const v = askProject.value.trim();
    for (const b of $$("#askProjects .cd-chip")) b.setAttribute("aria-pressed", String(b.dataset.v === v));
    for (const b of $$("#askEffort .cd-chip")) b.setAttribute("aria-pressed", String(b.dataset.v === askEffort));
    for (const b of $$("#askModel .cd-chip")) b.setAttribute("aria-pressed", String(b.dataset.v === askModel));
    setText($("#askModelHint"), STR[lang].askModelHints[askModel]);
  }
  // One row of choice chips: `labels` maps each value to its text.
  function askChips(row, values, labels, onPick) {
    $(row).replaceChildren(...values.map((v) => {
      const b = el("button", "cd-chip", labels[v]);
      b.type = "button"; b.dataset.v = v;
      b.addEventListener("click", () => { onPick(v); paintAskChips(); });
      return b;
    }));
  }
  function openAsk(id) {
    const task = state.tasks.get(id);
    if (!task || !canAsk()) return;
    closeMenu(false);
    askFor = id;
    const prev = asks.map.get(id);
    const waiting = !!(prev && prev.status === "waiting");
    askEditing = waiting;
    setText($("#askTitle"), waiting ? t("askEdit") : t("askSend"));
    setText($("#askTask"), task.text);
    setText($("#askProjectK"), t("askProject"));
    setText($("#askNoteK"), t("askNote"));
    setText($("#askEffortK"), t("askEffort"));
    setText($("#askModelK"), t("askModel"));
    setText($("#askHint"), t("askHint"));
    setText($("#askBack"), t("askBack"));
    setText($("#askSend"), waiting ? t("askSave") : t("askSubmit"));
    setText($("#askCancel"), t("askCancel"));
    $("#askCancel").hidden = !waiting;
    $("#askClose").setAttribute("aria-label", t("askBack"));
    askProject.placeholder = t("askProjectPh");
    askNote.placeholder = t("askNotePh");
    askProject.value = waiting ? prev.project : ls.get(ASK_PROJECT_KEY, "");
    askNote.value = waiting ? prev.note : "";
    askEffort = waiting ? prev.effort : "medium";
    askModel = waiting ? prev.model : "auto";
    const pick = (v) => () => { askProject.value = v; paintAskChips(); };
    $("#askProjects").replaceChildren(...recentProjects().map((p) => { const b = el("button", "cd-chip", p); b.type = "button"; b.dataset.v = p; b.addEventListener("click", pick(p)); return b; }));
    $("#askProjects").hidden = !$("#askProjects").children.length;
    askChips("#askModel", ASK_MODELS, STR[lang].askModels, (v) => { askModel = v; });
    askChips("#askEffort", ASK_EFFORTS, STR[lang].askEfforts, (v) => { askEffort = v; });
    paintAskChips();
    try { askDlg.showModal(); } catch (e) { askDlg.setAttribute("open", ""); }
    if (motion()) askDlg.animate([{ opacity: 0, transform: "translateY(10px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE });
    // A phone keyboard would cover the form, so only a mouse or pen starts in the project field.
    if (matchMedia("(pointer: fine)").matches) askProject.focus(); else $("#askSend").focus();
  }
  function closeAsk() {
    if (askDlg.open) askDlg.close(); else askDlg.removeAttribute("open");
    const node = askFor && cardEls.get(askFor);
    askFor = null;
    if (node && node.isConnected) node.focus({ preventScroll: true });
  }
  async function sendAsk() {
    const task = askFor && state.tasks.get(askFor);
    if (!task || !canAsk()) { closeAsk(); return; }
    const id = task.id, prev = asks.map.get(id);
    // The form was opened on a waiting request that a session took meanwhile: saving would undo the pickup.
    if (askEditing && prev && prev.status === "taken") { closeAsk(); toast(t("toastAskTaken"), { warn: true }); return; }
    const project = askProject.value.trim().slice(0, 60);
    const data = { taskId: id, text: task.text, project, note: askNote.value.trim().slice(0, 600), effort: askEffort, model: askModel, status: "waiting", at: Date.now(), by: "user" };
    if (project) ls.set(ASK_PROJECT_KEY, project);
    asks.map.set(id, cleanAsk(data));
    closeAsk();
    render({ animate: false });
    sfx.play("start");
    try {
      await asks.store.set(askDocId(id), data);
      toast(prev && prev.status === "waiting" ? t("toastAskSaved") : t("toastAsked"));
    } catch (e) {
      if (prev) asks.map.set(id, prev); else asks.map.delete(id);
      render({ animate: false });
      toast(t("toastAskFail"), { warn: true });
    }
  }
  async function cancelAsk() {
    const id = askFor, prev = id && asks.map.get(id);
    closeAsk();
    if (!prev || prev.status !== "waiting") return;
    asks.map.delete(id);
    render({ animate: false });
    try {
      await asks.store.remove(askDocId(id));
      toast(t("toastAskCancelled"));
    } catch (e) {
      asks.map.set(id, prev);
      render({ animate: false });
      toast(t("toastAskFail"), { warn: true });
    }
  }
  $("#askForm").addEventListener("submit", (ev) => { ev.preventDefault(); sendAsk(); });
  $("#askBack").addEventListener("click", closeAsk);
  $("#askClose").addEventListener("click", closeAsk);
  $("#askCancel").addEventListener("click", cancelAsk);
  askProject.addEventListener("input", paintAskChips);
  askDlg.addEventListener("cancel", (ev) => { ev.preventDefault(); closeAsk(); });
  askDlg.addEventListener("click", (ev) => { if (ev.target === askDlg) closeAsk(); });
  askNote.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); sendAsk(); } });
