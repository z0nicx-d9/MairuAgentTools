  // ---------- calls ----------
  // An agent rings you when its work is done, stuck, or needs your yes: it writes `agentCalls/<id>` with what to
  // say and, if it has one, a voice clip uploaded as an asset. You answer by voice, by typing or with a
  // button; the answer goes back on the call and, while the run is live, as a note on the run. You can also call
  // the assistant yourself: it talks through `sample` and knows what the agents are doing.
  const CALL_REASONS = ["done", "stuck", "ask", "permission"];
  const CALL_STATUS = ["ringing", "answered", "replied", "declined", "missed"];
  const CALL_VOICES = [
    { id: "niwat", label: "Niwat", sub: { th: "ชาย · ไทย", en: "Male · Thai" } },
    { id: "premwadee", label: "Premwadee", sub: { th: "หญิง · ไทย", en: "Female · Thai" } },
    { id: "andrew", label: "Andrew", sub: { th: "ชาย · สำเนียงฝรั่ง", en: "Male · accented" } },
    { id: "brian", label: "Brian", sub: { th: "ชาย · สำเนียงฝรั่ง", en: "Male · accented" } },
    { id: "vivienne", label: "Vivienne", sub: { th: "หญิง · สำเนียงฝรั่ง", en: "Female · accented" } },
  ];
  const CALL_PREFS_KEY = "todo-list:call-prefs";
  const CALL_RING_MS = 15000;
  const CALL_FRESH_MS = 15 * 60000;
  const CS = {
    th: {
      callBtn: "สายโทร", callTitle: "สายโทร", callAssistant: (n) => `โทรหา ${n}`, callRecent: "สายจาก agent",
      callNone: "ยังไม่มีสายจาก agent", incoming: "Incoming call", answer: "รับสาย", decline: "วางสาย", hangUp: "วางสาย",
      reason: { done: "งานเสร็จแล้ว", stuck: "ติดปัญหา", ask: "มีคำถาม", permission: "ขออนุญาต" },
      status: { ringing: "ยังไม่รับ", answered: "รับแล้ว", replied: "ตอบแล้ว", declined: "ปฏิเสธ", missed: "ไม่ได้รับ" },
      allow: "อนุญาต", deny: "ไม่อนุญาต", typeReply: "พิมพ์คำตอบ…", send: "ส่ง", talk: "พูด", mute: "ปิดไมค์", unmute: "เปิดไมค์",
      listening: "กำลังฟัง…", thinking: "กำลังคิด…", speaking: "กำลังพูด…", connecting: "กำลังโทร…", tapToTalk: "แตะไมค์แล้วพูด หรือพิมพ์",
      replySent: "ส่งคำตอบให้ agent แล้ว", replyOnly: "บันทึกคำตอบแล้ว agent จะเห็นตอนอ่านสาย", replay: "ฟังอีกครั้ง", reply: "ตอบ",
      noSample: "คุยสดไม่ได้ในหน้านี้ (ต้องเปิดใน claude.ai และอนุญาตให้ถาม Claude)", busy: "Claude ไม่ว่าง ลองใหม่อีกครั้ง",
      noMic: "ใช้ไมค์ในหน้านี้ไม่ได้ พิมพ์แทนได้",
      micErr: { "not-allowed": "หน้านี้ไม่ได้รับสิทธิ์ใช้ไมค์", "service-not-allowed": "บราวเซอร์ไม่ให้หน้านี้ฟังเสียง", network: "ระบบแปลงเสียงของบราวเซอร์ต่อไม่ได้ในหน้านี้", "audio-capture": "ไม่เจอไมค์ในเครื่อง", none: "บราวเซอร์นี้ฟังเสียงไม่ได้ (ลอง Chrome หรือ Safari)" },
      micTail: "พิมพ์ตอบแทนได้",
      micWin: "claude.ai ไม่ให้หน้านี้ใช้ไมค์ กดปุ่มไมค์เพื่อเปิดหน้าต่างไมค์ (ต้องรันตัวช่วยไมค์ในเครื่องไว้)",
      talkLive: "คุยสด",
      micHelper: "ยังไม่เจอตัวช่วยไมค์ เปิดตัวช่วยโทรในเครื่องที่พอร์ต 8787 แล้วกดไมค์อีกครั้ง", setName: "ชื่อผู้ช่วย", setVoice: "เสียงตอน agent โทร",
      setVoiceNote: "agent ใช้เสียงนี้ทำคลิปตอนโทรมา ตอนคุยสดใช้เสียงในเครื่อง", noteSent: (n) => `ส่งโน้ตให้ ${n} แล้ว`,
    },
    en: {
      callBtn: "Calls", callTitle: "Calls", callAssistant: (n) => `Call ${n}`, callRecent: "Calls from agents",
      callNone: "No calls from agents yet", incoming: "Incoming call", answer: "Answer", decline: "Decline", hangUp: "Hang up",
      reason: { done: "Work is done", stuck: "Stuck", ask: "Has a question", permission: "Needs your OK" },
      status: { ringing: "Unanswered", answered: "Answered", replied: "Replied", declined: "Declined", missed: "Missed" },
      allow: "Allow", deny: "Don't allow", typeReply: "Type a reply…", send: "Send", talk: "Talk", mute: "Mute", unmute: "Unmute",
      listening: "Listening…", thinking: "Thinking…", speaking: "Speaking…", connecting: "Calling…", tapToTalk: "Tap the mic and talk, or type",
      replySent: "Reply sent to the agent", replyOnly: "Reply saved; the agent reads it from the call", replay: "Play again", reply: "Reply",
      noSample: "Live calls need claude.ai and your OK to ask Claude", busy: "Claude is busy, try again",
      noMic: "The mic is not available here; type instead",
      micErr: { "not-allowed": "This page has no mic permission", "service-not-allowed": "The browser won't let this page listen", network: "The browser's speech service can't be reached here", "audio-capture": "No microphone found", none: "This browser can't listen (try Chrome or Safari)" },
      micTail: "Type your reply instead",
      micWin: "claude.ai blocks the mic here. Tap the mic to open the mic window (the mic helper must be running)",
      talkLive: "Live talk",
      micHelper: "Mic helper not found. Start your local call hub on port 8787, then tap the mic again", setName: "Assistant name", setVoice: "Voice when agents call",
      setVoiceNote: "Agents use this voice for the clips they attach to calls; live calls use this device's voice", noteSent: (n) => `Note sent to ${n}`,
    },
  };
  const ct = (k, ...a) => { const v = CS[lang][k]; return typeof v === "function" ? v(...a) : v; };
  const calls = { store: null, prefsStore: null, list: [], seen: new Set(), prefs: { name: "Assistant", voice: "niwat" }, ui: null };
  try { Object.assign(calls.prefs, JSON.parse(ls.get(CALL_PREFS_KEY) || "{}")); } catch (e) { /* defaults */ }

  // The caller's face. To animate it, upload 96 px sprite sheets (10 frames a row, 30 fps) to the artifact's assets
  // and list them here, e.g. ring: { url: "/_blob/<asset id>", n: 72 }, with speak and idle alike. With none, the
  // face is a plain round mark that pulses while it rings or speaks.
  const AV_SHEETS = {};
  function avatar(size) {
    const a = el("span", "call-av");
    a.style.setProperty("--av", size + "px");
    let sheet = null, f = 0, timer = 0;
    const paint = () => { a.style.backgroundPosition = `${-(f % 10) * size}px ${-Math.floor(f / 10) * size}px`; };
    a.play = (state) => {
      const next = AV_SHEETS[state] || AV_SHEETS.idle;
      a.classList.toggle("is-plain", !next);
      a.dataset.state = state;
      if (!next) return;
      if (next === sheet) return;
      sheet = next;
      f = 0;
      a.style.backgroundImage = `url("${sheet.url}")`;
      a.style.backgroundSize = `${size * 10}px auto`;
      paint();
      clearInterval(timer);
      // Checked every frame, not once: a call that arrives while the tab is in the background must still move
      // when you switch to it. It moves whatever the reduced-motion setting, like a phone's call screen.
      timer = setInterval(() => {
        if (!a.isConnected) { clearInterval(timer); return; }
        if (document.visibilityState !== "visible") return;
        f = (f + 1) % sheet.n;
        paint();
      }, 1000 / 30);
    };
    a.stop = () => clearInterval(timer);
    a.play("idle");
    return a;
  }
  // "Lead agent" -> "LA": two to four letters.
  function shortName(name) {
    const n = String(name || "").trim();
    if ([...n].length <= 4) return n;
    const w = n.split(/[\s_-]+/).filter(Boolean);
    if (w.length >= 2) return w.slice(0, 4).map((x) => [...x][0].toUpperCase()).join("");
    return [...n].slice(0, 3).join("");
  }

  function cleanCall(d) {
    return {
      id: d.id, runId: clip(d.runId, 120), title: clip(d.title, 160), project: clip(d.project, 60), agent: clip(d.agent, 60),
      reason: CALL_REASONS.includes(d.reason) ? d.reason : "ask", text: clip(d.text, 1200),
      audio: typeof d.audio === "string" && /^[0-9a-f]{32}$/.test(d.audio) ? d.audio : "",
      status: CALL_STATUS.includes(d.status) ? d.status : "ringing", at: msOr0(d.at), reply: clip(d.reply, 400),
    };
  }
  function cleanPrefs(d) {
    const name = clip(d && d.name, 24).trim();
    // talkUrl: the local call hub's talk page as this device reaches it (an https *.ts.net address, for a phone).
    const url = clip(d && d.talkUrl, 200);
    return { name: name || "Assistant", voice: CALL_VOICES.some((v) => v.id === (d && d.voice)) ? d.voice : "niwat", talkUrl: /^https:\/\/[a-z0-9.-]+\.ts\.net\/talk$/.test(url) ? url : "" };
  }
  function startCalls(db) {
    calls.store = makeDbStore(db, "agentCalls");
    calls.prefsStore = makeDbStore(db, "callPrefs");
    const watch = (store, onDocs) => {
      let retry = 0;
      const sub = () => store.subscribe((docs) => { retry = 0; onDocs(docs); }, (e) => {
        const code = errCode(e);
        if (code === "revoked" || code === "not_granted" || code === "capability_disabled" || code === "capability_removed") return;
        setTimeout(sub, Math.min(30000, 2000 * 2 ** retry++));
      });
      sub();
    };
    watch(calls.store, (docs) => {
      calls.list = docs.filter((d) => d && typeof d.id === "string").map(cleanCall).sort((a, b) => b.at - a.at).slice(0, 40);
      callBadge();
      const ui = calls.ui;
      if (ui && ui.call) {
        // Answered or replied in another tab: this one stops ringing without writing.
        const fresh = calls.list.find((c) => c.id === ui.call.id);
        if (fresh && fresh.status !== ui.call.status && fresh.status !== "ringing") { ui.call.status = fresh.status; if (ui.mode === "incoming") closeCall(); }
      }
      if (calls.ui && calls.ui.mode === "home" && !calls.ui.root.contains(document.activeElement.closest(".call-list"))) callHome();
      ringNext();
    });
    watch(calls.prefsStore, (docs) => {
      const d = docs.find((x) => x.id === "main");
      if (d) { calls.prefs = cleanPrefs(d); ls.set(CALL_PREFS_KEY, JSON.stringify(calls.prefs)); paintCallPrefs(); }
    });
  }
  function ringNext() {
    if (calls.ui) return;
    const now = Date.now();
    const ring = calls.list.find((c) => c.status === "ringing" && now - c.at < CALL_FRESH_MS && !calls.seen.has(c.id));
    if (ring) { calls.seen.add(ring.id); callIncoming(ring); }
  }
  function saveCallPrefs(patch) {
    calls.prefs = cleanPrefs({ ...calls.prefs, ...patch });
    ls.set(CALL_PREFS_KEY, JSON.stringify(calls.prefs));
    if (calls.prefsStore && !state.readOnly) calls.prefsStore.set("main", { ...calls.prefs, updatedAt: Date.now() }).catch(runWriteFailed);
    paintCallPrefs();
  }
  function paintCallPrefs() {
    const n = $("#callName"), v = $("#callVoice");
    if (n && document.activeElement !== n) n.value = calls.prefs.name;
    if (v) {
      v.replaceChildren(...CALL_VOICES.map((x) => { const o = el("option", "", `${x.label} · ${x.sub[lang]}`); o.value = x.id; return o; }));
      v.value = calls.prefs.voice;
    }
    const lab = $("#callNameLabel"), vl = $("#callVoiceLabel"), vn = $("#callVoiceNote");
    if (lab) lab.textContent = ct("setName");
    if (vl) vl.textContent = ct("setVoice");
    if (vn) vn.textContent = ct("setVoiceNote");
    const b = $("#callBtn");
    if (b) b.setAttribute("aria-label", ct("callBtn"));
  }
  const unanswered = () => calls.list.filter((c) => (c.status === "ringing" || c.status === "missed") && Date.now() - c.at < 86400000);
  function callBadge() {
    const b = $("#callBtn");
    if (!b) return;
    b.hidden = !calls.store;
    const n = unanswered().length;
    b.dataset.count = n ? String(Math.min(n, 9)) : "";
  }
  function markCall(c, patch) {
    if (!calls.store || state.readOnly) return Promise.resolve();
    return calls.store.update(c.id, patch).then(() => Object.assign(c, patch), runWriteFailed);
  }

  // ----- the call screen -----
  const MIC_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 10.5V6a3 3 0 0 0-5.8-1.1M9 9v2a3 3 0 0 0 4.6 2.5M5.5 11a6.5 6.5 0 0 0 10.4 5.2M18.5 11a6.5 6.5 0 0 1-.6 2.7M12 17.5V21M4 4l16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.5h2.6l1.5 4-2 1.4a11 11 0 0 0 6.4 6.4l1.4-2 4 1.5v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" fill="currentColor"/></svg>';
  const HANG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14.2c4.9-4.3 13.1-4.3 18 0l-1.7 2.6-3.7-1.2-.4-2.4a10 10 0 0 0-6.4 0l-.4 2.4-3.7 1.2z" fill="currentColor"/></svg>';
  // The call is a small floating card, like a phone's call bar: the assistant's orb, its name, the time on the
  // call or what it is doing, then mute and hang up. The board stays usable underneath.
  function callShell(mode) {
    closeCall(true);
    const root = el("div", "call");
    root.setAttribute("role", "dialog");
    root.dataset.mode = mode;
    const row = el("div", "call-row");
    const orb = el("div", "call-orb");
    const av = avatar(40);
    orb.classList.add("has-av");
    orb.append(av);
    const head = el("div", "call-head");
    const title = el("b");
    const state_ = el("small", "call-state");
    head.append(title, state_);
    const x = el("button", "call-x");
    x.type = "button";
    x.innerHTML = ICON.x;
    x.setAttribute("aria-label", t("lbClose"));
    x.addEventListener("click", () => closeCall());
    row.append(orb, head, x);
    const cap = el("p", "call-cap");
    cap.setAttribute("aria-live", "polite");
    const body = el("div", "call-body");
    const acts = el("div", "call-acts");
    root.append(row, cap, body, acts);
    root.setAttribute("aria-label", mode);
    document.body.append(root);
    const ui = { root, title, orb, av, state: state_, cap, body, acts, mode, x, sub: "", stateText: "", t0: 0, audio: null, rec: null, timers: [], abort: null, turns: [], muted: false, quietN: 0, prevFocus: document.activeElement };
    calls.ui = ui;
    root.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); closeCall(); } });
    requestAnimationFrame(() => root.classList.add("is-in"));
    if (mode === "home" || mode === "live") x.focus();
    return ui;
  }
  // Start the call clock: "00:12 · Listening…".
  function connect(ui) {
    ui.t0 = Date.now();
    ui.timers.push(setInterval(() => paintState(ui), 1000));
    paintState(ui);
  }
  function paintState(ui) {
    const s = ui.t0 ? Math.floor((Date.now() - ui.t0) / 1000) : -1;
    const clock = s >= 0 ? `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : ui.sub;
    ui.state.textContent = [clock, ui.stateText].filter(Boolean).join(" · ");
  }
  function closeCall(instant) {
    const ui = calls.ui;
    if (!ui) return;
    calls.ui = null;
    for (const id of ui.timers) clearTimeout(id);
    if (ui.audio) { ui.audio.pause(); ui.audio.src = ""; }
    stopListening(ui);
    if (remoteUp() && ui.mode !== "home" && ui.mode !== "incoming") dropRemote(true);
    if (ui.abort) ui.abort.abort();
    if (ui.levelStop) ui.levelStop();
    if (ui.av) ui.av.stop();
    try { speechSynthesis.cancel(); } catch (e) { /* no speech */ }
    if (ui.mode === "incoming" && ui.call && ui.call.status === "ringing" && !ui.answering) markCall(ui.call, { status: "declined", answeredAt: Date.now() });
    const done = () => ui.root.remove();
    if (instant || !motion()) done();
    else { ui.root.classList.remove("is-in"); setTimeout(done, 260); }
    if (ui.root.contains(document.activeElement) && ui.prevFocus && ui.prevFocus.isConnected) ui.prevFocus.focus();
    callBadge();
    if (!instant) setTimeout(ringNext, 300);
  }
  function orbState(ui, s, text) {
    ui.orb.dataset.state = s;
    if (ui.av) ui.av.play(s === "ring" ? "ring" : s === "speak" ? "speak" : "idle");
    ui.root.dataset.state = s;
    ui.stateText = text || "";
    paintState(ui);
  }
  function callBtn(cls, icon, label, onClick) {
    const b = el("button", "call-btn " + cls);
    b.type = "button";
    b.innerHTML = icon;
    b.setAttribute("aria-label", label);
    b.title = label;
    if (cls.includes("has-label")) b.append(el("span", "", label));
    b.addEventListener("click", onClick);
    return b;
  }
  function headFor(ui, title, sub) {
    ui.title.textContent = title;
    ui.sub = sub;
    ui.root.setAttribute("aria-label", title);
    paintState(ui);
  }

  // Home: call the assistant, or look back at the calls agents made.
  function callHome() {
    const ui = calls.ui && calls.ui.mode === "home" ? calls.ui : callShell("home");
    headFor(ui, ct("callTitle"), "");
    orbState(ui, "idle", "");
    ui.cap.textContent = "";
    const list = el("ul", "call-list");
    const shown = calls.list.slice(0, 20);
    if (!shown.length) list.append(el("li", "call-empty", ct("callNone")));
    for (const c of shown) {
      const li = el("li");
      const b = el("button", "call-item");
      b.type = "button";
      const pill = el("span", "call-pill", ct("reason")[c.reason]);
      pill.dataset.reason = c.reason;
      const st = el("small", "", `${CS[lang].status[c.status]} · ${ago(c.at)}`);
      if (c.status === "ringing" || c.status === "missed") st.classList.add("is-miss");
      const tx = el("span", "call-item-t");
      const who = el("span", "call-tag", shortName(c.agent || "Agent"));
      who.title = c.agent || "Agent";
      tx.append(el("b", "", c.title || c.agent || "Agent"), st);
      if (c.reply) tx.append(el("span", "call-item-r", "↳ " + c.reply));
      b.append(who, pill, tx);
      b.addEventListener("click", () => { micUp(); callAgent(c, true); });
      li.append(b);
      list.append(li);
    }
    ui.body.replaceChildren(el("p", "call-sec", ct("callRecent")), list);
    // Live voice (Gemini Live) runs in the call hub's own page, which may use the mic.
    const talk = callBtn("has-label", PHONE, ct("talkLive"), () => { talkFocus = null; talkWin = window.open((calls.prefs.talkUrl || "http://localhost:8787/talk") + "#home-" + Date.now(), "todo-talk"); });
    ui.acts.replaceChildren(talk, callBtn("is-go has-label", PHONE, ct("callAssistant", calls.prefs.name), () => { micUp(); callLive(); }));
  }

  // Ringing: the ring repeats until you answer, decline or it times out.
  function callIncoming(c) {
    const ui = callShell("incoming");
    ui.call = c;
    headFor(ui, c.agent || "Agent", [c.project, ct("reason")[c.reason]].filter(Boolean).join(" · "));
    orbState(ui, "ring", ct("incoming"));
    ui.cap.textContent = c.title;
    sfx.unlock();
    const ring = () => sfx.play("ring");
    ring();
    ui.timers.push(setInterval(ring, 2400));
    ui.timers.push(setTimeout(() => { if (calls.ui === ui && c.status === "ringing") { markCall(c, { status: "missed" }); closeCall(); } }, CALL_RING_MS));
    ui.acts.replaceChildren(
      callBtn("is-stop", HANG, ct("decline"), () => closeCall()),
      callBtn("is-go", PHONE, ct("answer"), () => { ui.answering = true; micUp(); callAgent(c); }),
    );
  }

  // An agent's call: play what it says, then take your answer.
  function callAgent(c, fromList) {
    const ui = callShell("agent");
    ui.call = c;
    headFor(ui, c.agent || "Agent", [c.project, ct("reason")[c.reason]].filter(Boolean).join(" · "));
    if (c.status === "ringing" || c.status === "missed") markCall(c, { status: "answered", answeredAt: Date.now() });
    connect(ui);
    ui.cap.textContent = c.text;
    const play = () => speak(ui, c.text, c.audio, () => { if (!c.reply && c.status !== "replied") listen(ui, (txt) => sendReply(ui, c, txt)); else orbState(ui, "idle", ""); });
    const form = replyForm(ui, (txt) => sendReply(ui, c, txt));
    const quick = el("div", "call-quick");
    if (c.reason === "permission") {
      for (const k of ["allow", "deny"]) {
        const b = el("button", "btn-sec call-chip", ct(k));
        b.type = "button";
        b.addEventListener("click", () => sendReply(ui, c, ct(k)));
        quick.append(b);
      }
    }
    const again = el("button", "btn-sec call-chip", ct("replay"));
    again.type = "button";
    again.addEventListener("click", play);
    quick.append(again);
    ui.body.replaceChildren(quick, form);
    if (c.reply) ui.body.prepend(el("p", "call-said", "“" + c.reply + "”"));
    ui.acts.replaceChildren(micBtn(ui, (txt) => sendReply(ui, c, txt)), callBtn("is-stop", HANG, ct("hangUp"), () => closeCall()));
    if (!fromList || c.status !== "replied") play();
  }
  async function sendReply(ui, c, text) {
    text = String(text || "").replace(/\s+/g, " ").trim().slice(0, 400);
    if (!text || calls.ui !== ui || ui.sending) return;
    ui.sending = true;
    stopListening(ui);
    await markCall(c, { status: "replied", reply: text, repliedAt: Date.now() });
    const run = runs.list.find((r) => r.id === c.runId);
    let sent = false;
    if (run && run.status === "running" && runs.store && !state.readOnly && !pendingControl(run)) {
      try { await postNote(run, `Call reply: ${text}`, "now"); sent = true; } catch (e) { runWriteFailed(e); }
    }
    toast(sent ? ct("replySent") : ct("replyOnly"), { tone: "info" });
    sfx.play("sort", "done");
    if (calls.ui === ui) closeCall();
  }

  // A reply box: Enter sends.
  function replyForm(ui, onSend) {
    const f = el("form", "call-form");
    const inp = el("input", "call-input");
    inp.type = "text";
    inp.placeholder = ct("typeReply");
    inp.setAttribute("aria-label", ct("typeReply"));
    inp.maxLength = 400;
    const go = el("button", "btn-primary", ct("send"));
    go.type = "submit";
    f.append(inp, go);
    f.addEventListener("submit", (ev) => { ev.preventDefault(); const v = inp.value; inp.value = ""; onSend(v); });
    inp.addEventListener("focus", () => stopListening(ui));
    ui.input = inp;
    return f;
  }
  // Mute: the mic shows struck through while the call is not listening.
  function micBtn(ui, onText) {
    const b = callBtn("is-mic", MIC_OFF, ct("unmute"), () => {
      if (remote.wanted && !remoteUp()) { openRemote(); ui.muted = false; ui.quietN = 0; listen(ui, onText); return; }
      if (!speechRec() && !remoteUp()) { micFailed(ui, "none"); return; }
      if (ui.rec) { stopListening(ui); ui.muted = true; orbState(ui, "idle", ""); }
      else { ui.muted = false; ui.quietN = 0; listen(ui, onText); }
    });
    ui.mic = b;
    return b;
  }
  function setMic(ui, on) {
    if (!ui.mic) return;
    ui.mic.classList.toggle("is-on", on);
    ui.mic.innerHTML = on ? MIC : MIC_OFF;
    ui.mic.setAttribute("aria-label", on ? ct("mute") : ct("unmute"));
    ui.mic.title = ui.mic.getAttribute("aria-label");
  }
  // Say why listening failed, and turn the call over to typing.
  function micFailed(ui, code) {
    if ((code === "not-allowed" || code === "service-not-allowed") && !remote.blocked) {
      remote.wanted = true;
      ui.muted = true;
      stopListening(ui);
      orbState(ui, "idle", "");
      ui.cap.textContent = ct("micWin");
      ui.cap.classList.remove("is-warn");
      ui.root.dataset.typing = "";
      if (ui.mic) { ui.mic.disabled = false; ui.mic.focus(); }
      return;
    }
    ui.muted = true;
    stopListening(ui);
    const why = CS[lang].micErr[code] || `${ct("noMic")} (${code})`;
    orbState(ui, "idle", "");
    ui.cap.textContent = `${why} · ${ct("micTail")}`;
    ui.cap.classList.add("is-warn");
    ui.root.dataset.typing = "";
    if (ui.mic) ui.mic.disabled = code === "none" || code === "not-allowed" || code === "service-not-allowed";
    if (ui.input) ui.input.focus();
  }

  // ----- the mic window -----
  // claude.ai serves the board with "Permissions-Policy: microphone=()", and windows it opens inherit that, so the
  // board cannot listen. A call hub on this computer (not part of this repository) can serve a small page at
  // localhost that may use the mic; the board opens it as a window, it listens and speaks, and posts back here.
  const MIC_URL = "http://localhost:8787/mic";
  const MIC_ORIGINS = ["http://localhost:8787", "http://127.0.0.1:8787"];
  const REMOTE_REC = { abort() {} };
  const remote = { win: null, ready: false, wanted: false, blocked: false, onText: null, onHear: null, said: null, seq: 0, send(m) { if (remoteUp()) remote.win.postMessage({ todoMic: 1, ...m }, MIC_ORIGINS[0]); } };
  const remoteUp = () => !!(remote.win && !remote.win.closed);
  // Calls are in Thai first, whatever language the board is in.
  const recLang = () => "th-TH";
  // The window went away or gave up: the call goes back to "tap the mic".
  function dropRemote(close) {
    if (close) remote.send({ cmd: "close" });
    if (close || !remoteUp()) { remote.win = null; remote.ready = false; }
    remote.onText = null;
    // Closed while speaking: take the reply as said rather than reading it all again.
    if (remote.said) { const f = remote.said.f; remote.said = null; f(true); }
    const ui = calls.ui;
    if (ui && ui.rec === REMOTE_REC) { ui.rec = null; setMic(ui, false); orbState(ui, "idle", ct("tapToTalk")); }
  }
  // On claude.ai the page can never listen itself, so the mic window opens with the call (a click may open windows).
  const MIC_BLOCKED = /\.claudeusercontent\.com$/.test(location.hostname);
  function micUp() {
    if (!MIC_BLOCKED || remote.blocked) return;
    remote.wanted = true;
    openRemote();
  }
  function openRemote() {
    if (remoteUp()) { remote.win.focus(); return true; }
    const w = window.open(MIC_URL, "todo-mic", "popup,width=300,height=200");
    if (!w) { remote.blocked = true; return false; }
    remote.win = w;
    remote.ready = false;
    // No helper running: the window shows an error page and never says hello.
    clearTimeout(remote.wait);
    remote.wait = setTimeout(() => {
      if (remote.win !== w) return;
      try { w.close(); } catch (e) { /* gone */ }
      dropRemote(false);
      remote.win = null;
      const ui = calls.ui;
      if (ui) { ui.cap.textContent = ct("micHelper"); ui.cap.classList.add("is-warn"); ui.root.dataset.typing = ""; }
    }, 8000);
    return true;
  }
  // The talk window (Gemini Live, served by the call hub) asks the board what the agents are doing and hands
  // notes to them; the board does the reading and the writing.
  let talkWin = null;
  addEventListener("message", async (ev) => {
    const m = ev.data;
    if (!m || !m.todoTalk || !talkWin || ev.source !== talkWin || !MIC_ORIGINS.includes(ev.origin)) return;
    const win = talkWin;
    const reply = (data) => { if (!win.closed) try { win.postMessage({ todoBoard: 1, id: m.id, ...data }, ev.origin); } catch (e) { /* window gone */ } };
    if (m.ask === "hello") { reply({ name: calls.prefs.name, focus: talkFocus }); talkFocus = null; }
    if (m.ask === "board") reply({ result: { board: boardSummary() } });
    if (m.ask === "note") {
      const run = runs.list.find((r) => r.id === m.runId && r.status === "running");
      const text = String(m.text || "").replace(/\s+/g, " ").trim().slice(0, 400);
      if (!run || !text) return reply({ result: { ok: false, error: "No running run with that id" } });
      if (state.readOnly || !runs.store) return reply({ result: { ok: false, error: "The board is read-only here" } });
      if (pendingControl(run)) return reply({ result: { ok: false, error: "That agent has not read the last note yet" } });
      try {
        await postNote(run, text, "now");
        toast(ct("noteSent", run.agent || run.title), { tone: "info" });
        reply({ result: { ok: true } });
      } catch (e) { runWriteFailed(e); reply({ result: { ok: false, error: "Could not write the note" } }); }
    }
  });
  addEventListener("message", (ev) => {
    const m = ev.data;
    if (!m || !m.todoMicWin || !remote.win || ev.source !== remote.win || !MIC_ORIGINS.includes(ev.origin)) return;
    const ui = calls.ui;
    if (m.ready) { remote.ready = true; clearTimeout(remote.wait); if (ui && ui.rec === REMOTE_REC) remote.send({ cmd: "listen", lang: recLang() }); }
    if (m.said != null && remote.said && m.said === remote.said.id) { const f = remote.said.f; remote.said = null; f(!!m.ok); }
    if (m.gone) dropRemote(false);
    if (m.hear != null && remote.onHear) remote.onHear(String(m.hear).slice(0, 600));
    if (m.text != null && remote.onText) { const f = remote.onText; remote.onText = null; if (ui && ui.rec === REMOTE_REC) ui.rec = null; f(String(m.text).slice(0, 600)); }
    if (m.idle) dropRemote(false);
    if (m.err) { remote.blocked = true; dropRemote(true); if (ui) micFailed(ui, String(m.err).slice(0, 40)); }
  });

  // ----- voice in and out -----
  const speechRec = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
  function listen(ui, onText) {
    const SR = speechRec();
    if (calls.ui !== ui || ui.muted) { orbState(ui, "idle", ""); return; }
    if (MIC_BLOCKED && !remoteUp()) { micFailed(ui, "not-allowed"); return; }
    if (remoteUp()) {
      remote.onText = (txt) => { if (calls.ui === ui) { setMic(ui, false); onText(txt); } };
      remote.onHear = (txt) => { if (calls.ui === ui) ui.cap.textContent = txt; };
      remote.send({ cmd: "listen", lang: recLang() });
      ui.rec = REMOTE_REC;
      clearInterval(ui.watch);
      ui.watch = setInterval(() => { if (ui.rec !== REMOTE_REC) clearInterval(ui.watch); else if (!remoteUp()) { remote.win = null; dropRemote(false); } }, 500);
      ui.timers.push(ui.watch);
      ui.cap.classList.remove("is-warn");
      setMic(ui, true);
      orbState(ui, "listen", ct("listening"));
      return;
    }
    if (!SR) { micFailed(ui, "none"); return; }
    stopListening(ui);
    let rec;
    try { rec = new SR(); } catch (e) { micFailed(ui, "none"); return; }
    rec.lang = recLang();
    rec.interimResults = true;
    rec.continuous = false;
    let final = "";
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) final += ev.results[i][0].transcript; else interim += ev.results[i][0].transcript;
      }
      ui.cap.textContent = final + interim;
      ui.quietN = 0;
    };
    let quiet = false;
    rec.onerror = (ev) => {
      if (ui.rec !== rec) return;
      if (ev.error === "no-speech" || ev.error === "aborted") { quiet = true; return; }
      ui.rec = null;
      setMic(ui, false);
      micFailed(ui, ev.error || "unknown");
    };
    rec.onend = () => {
      if (ui.rec !== rec) return;
      ui.rec = null;
      setMic(ui, false);
      if (final.trim()) onText(final);
      // Silence: keep listening, as a phone call would, until you mute or hang up.
      else if (quiet && calls.ui === ui && !ui.muted && ++ui.quietN < 4) listen(ui, onText);
      else if (calls.ui === ui && !ui.muted) orbState(ui, "idle", ct("tapToTalk"));
    };
    try { rec.start(); } catch (e) { micFailed(ui, "none"); return; }
    ui.rec = rec;
    ui.cap.classList.remove("is-warn");
    setMic(ui, true);
    orbState(ui, "listen", ct("listening"));
  }
  function stopListening(ui) {
    const rec = ui.rec;
    if (!rec) return;
    if (rec === REMOTE_REC) { ui.rec = null; setMic(ui, false); remote.onText = null; remote.send({ cmd: "stop" }); return; }
    ui.rec = null;
    setMic(ui, false);
    try { rec.abort(); } catch (e) { /* stopped */ }
  }
  // Play the agent's clip when it has one, else read the text with the device's voice. The orb follows the level.
  function speak(ui, text, audioId, then) {
    stopListening(ui);
    if (ui.audio) { ui.audio.pause(); ui.audio = null; }
    if (ui.levelStop) ui.levelStop();
    try { speechSynthesis.cancel(); } catch (e) { /* no speech */ }
    orbState(ui, "speak", ct("speaking"));
    const tok = ui.speakTok = (ui.speakTok || 0) + 1;
    let ended = false;
    const end = () => {
      if (ended || calls.ui !== ui || ui.speakTok !== tok) return;
      ended = true;
      try { speechSynthesis.cancel(); } catch (e) { /* no speech */ }
      ui.quietN = 0;
      if (ui.levelStop) ui.levelStop();
      ui.orb.style.removeProperty("--lv");
      then && then();
    };
    const fallback = () => {
      if (calls.ui !== ui || ended || ui.speakTok !== tok) return;
      if (!("speechSynthesis" in window) || !text) { end(); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = /[฀-๿]/.test(text) ? "th-TH" : "en-US";
      const v = speechSynthesis.getVoices().find((x) => x.lang.replace("_", "-").startsWith(u.lang.slice(0, 2)));
      if (v) u.voice = v;
      u.rate = 1.05;
      u.onboundary = () => { ui.orb.style.setProperty("--lv", (0.35 + Math.random() * 0.5).toFixed(2)); };
      u.onend = end;
      u.onerror = end;
      speechSynthesis.speak(u);
      ui.timers.push(setTimeout(end, text.length * 120 + 3000));
    };
    if (!audioId && remoteUp() && remote.ready && text) {
      const id = ++remote.seq;
      remote.said = { id, f: (ok) => (ok ? end() : fallback()) };
      remote.send({ cmd: "say", text, voice: calls.prefs.voice, id });
      ui.timers.push(setTimeout(() => { if (remote.said && remote.said.id === id) { remote.said = null; fallback(); } }, 20000));
      return;
    }
    if (!audioId) { fallback(); return; }
    const a = new Audio("/_blob/" + audioId);
    ui.audio = a;
    a.onended = end;
    a.onerror = () => { if (ui.audio === a) { ui.audio = null; fallback(); } };
    a.play().then(() => meter(ui, a), () => { if (ui.audio === a) { ui.audio = null; fallback(); } });
  }
  let meterCtx = null;
  function meter(ui, a) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      meterCtx = meterCtx || new AC();
      const src = meterCtx.createMediaElementSource(a);
      const an = meterCtx.createAnalyser();
      an.fftSize = 256;
      src.connect(an).connect(meterCtx.destination);
      if (meterCtx.state === "suspended") meterCtx.resume().catch(() => {});
      const buf = new Uint8Array(an.fftSize);
      let raf = 0;
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        ui.orb.style.setProperty("--lv", Math.min(1, Math.sqrt(sum / buf.length) / 40).toFixed(2));
        raf = requestAnimationFrame(tick);
      };
      tick();
      ui.levelStop = () => { cancelAnimationFrame(raf); ui.levelStop = null; try { src.disconnect(); an.disconnect(); } catch (e) { /* gone */ } };
    } catch (e) { /* the CSS wobble stands in */ }
  }

  // ----- live call with the assistant -----
  // What the agents are doing, as plain lines for a voice assistant (Claude here, Gemini in the talk window).
  function runLine(r, now) {
    const n = r.steps.length, k = r.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
    const cur = r.steps.find((s) => s.status === "running");
    const needs = r.needs || (r.steps.find((s) => s.needs) || {}).needs || "";
    return `- id=${r.id} | ${r.title} | project ${r.project || "-"} | ${r.agent || "agent"} | ${r.status} ${k}/${n}` +
      (cur ? ` | now: ${cur.label}` : "") + (needs ? ` | NEEDS USER: ${needs}` : "") + (r.summary ? ` | summary: ${r.summary}` : "") +
      ` | updated ${Math.round((now - r.updatedAt) / 60000)} min ago`;
  }
  // A run card's call button: live talk with the assistant about that run. The talk page asks for it in its hello.
  let talkFocus = null;
  function callRun(run) {
    talkFocus = { runId: run.id, line: runLine(run, Date.now()), title: run.title || run.agent || "" };
    talkWin = window.open((calls.prefs.talkUrl || "http://localhost:8787/talk") + "#run-" + Date.now(), "todo-talk");
  }
  function boardSummary() {
    const now = Date.now();
    const live = runs.list.filter((r) => r.status === "running").slice(0, 10);
    const ended = runs.list.filter((r) => r.status !== "running" && r.status !== "planned").sort((a, b) => (b.finishedAt || b.updatedAt) - (a.finishedAt || a.updatedAt)).slice(0, 6);
    const line = (r) => runLine(r, now);
    const missed = unanswered().map((c) => `- ${c.agent}: ${ct("reason")[c.reason]} — ${c.text}`);
    return `Running:\n${live.map(line).join("\n") || "- none"}\nRecently ended:\n${ended.map(line).join("\n") || "- none"}` +
      (missed.length ? `\nCalls from agents still waiting for an answer:\n${missed.join("\n")}` : "");
  }
  function callContext() {
    return [
      `You are ${calls.prefs.name}, a voice assistant on a phone call with the owner of a To-Do board where Claude Code agents report their work.`,
      "Always speak Thai, even if the board or this prompt is in English; switch to English only if the caller speaks English to you. Be warm and brief: one to three short spoken sentences, no lists, no markdown, no emoji.",
      "Answer from the board below. If asked to pass something to an agent, call send_note with that run's id; confirm in one sentence.",
      `Board now:\n${boardSummary()}`,
    ].join("\n\n");
  }
  async function callLive() {
    const ui = callShell("live");
    headFor(ui, calls.prefs.name, "");
    orbState(ui, "think", ct("connecting"));
    const claude = window.claude;
    const sample = claude && typeof claude.use === "function" ? await claude.use("sample").catch(() => null) : null;
    if (calls.ui !== ui) return;
    if (!sample) { orbState(ui, "idle", ""); ui.cap.textContent = ct("noSample"); ui.cap.classList.add("is-warn"); ui.root.dataset.typing = ""; ui.acts.replaceChildren(callBtn("is-stop", HANG, ct("hangUp"), () => closeCall())); return; }
    ui.sample = sample;
    connect(ui);
    const say = (txt) => liveTurn(ui, txt);
    ui.body.replaceChildren(replyForm(ui, say));
    if (!speechRec()) ui.root.dataset.typing = "";
    ui.acts.replaceChildren(micBtn(ui, say), callBtn("is-stop", HANG, ct("hangUp"), () => closeCall()));
    const hello = `สวัสดีค่ะ ${calls.prefs.name} เองค่ะ มีอะไรให้ช่วยไหมคะ`;
    ui.turns.push({ role: "assistant", content: hello });
    ui.cap.textContent = hello;
    speak(ui, hello, "", () => listen(ui, say));
  }
  async function liveTurn(ui, text) {
    text = String(text || "").replace(/\s+/g, " ").trim().slice(0, 600);
    if (!text || calls.ui !== ui || !ui.sample) return;
    stopListening(ui);
    if (ui.abort) ui.abort.abort();
    try { speechSynthesis.cancel(); } catch (e) { /* no speech */ }
    const lastTurn = ui.turns[ui.turns.length - 1];
    if (lastTurn && lastTurn.role === "user") lastTurn.content += " " + text; else ui.turns.push({ role: "user", content: text });
    ui.turns = ui.turns.slice(-16);
    while (ui.turns.length && ui.turns[0].role !== "user") ui.turns.shift();
    ui.cap.textContent = "“" + text + "”";
    orbState(ui, "think", ct("thinking"));
    const ctrl = new AbortController();
    ui.abort = ctrl;
    const input = ui.turns.map((m, i) => (i === 0 ? { role: "user", content: callContext() + "\n\nCaller: " + m.content } : m));
    const tools = state.readOnly || !runs.store ? [] : [{
      name: "send_note",
      description: "Pass the caller's instruction to a running agent as a note it reads on its next update.",
      inputSchema: { type: "object", properties: { runId: { type: "string" }, text: { type: "string" } }, required: ["runId", "text"] },
      async execute(inp) {
        const run = runs.list.find((r) => r.id === inp.runId && r.status === "running");
        if (!run) throw new Error("No running run with that id");
        if (pendingControl(run)) throw new Error("That agent has not read the last note yet");
        await postNote(run, String(inp.text || "").slice(0, 400), "now");
        toast(ct("noteSent", run.agent || run.title), { tone: "info" });
        return { ok: true };
      },
    }];
    try {
      const res = await ui.sample(input, { signal: ctrl.signal, cache: false, modelTier: "quick", tools, onText: ({ text: s }) => { if (calls.ui === ui) ui.cap.textContent = s; } });
      if (calls.ui !== ui || ui.abort !== ctrl) return;
      const reply = (res.text || "").replace(/[*#_`>]/g, "").trim();
      ui.turns.push({ role: "assistant", content: reply || "…" });
      ui.cap.textContent = reply;
      speak(ui, reply, "", () => listen(ui, (s) => liveTurn(ui, s)));
    } catch (e) {
      if (calls.ui !== ui || ui.abort !== ctrl) return;
      ui.turns.pop();
      const code = e && e.code;
      if (code === "cancelled") return;
      orbState(ui, "idle", "");
      // Show what went wrong: on a live call the words are hidden until typing takes over.
      ui.cap.textContent = code === "not_granted" ? ct("noSample") : `${ct("busy")} (${code || (e && e.message) || "error"})`;
      ui.cap.classList.add("is-warn");
      ui.root.dataset.typing = "";
    }
  }
