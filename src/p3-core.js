
<script>
(() => {
  "use strict";

  // Due dates stay on each task (the `lane` field): today / this week / later.
  const LANES = ["today", "week", "later"];
  // Board columns are workflow statuses (the `status` field); Done is `done: true`.
  const COLS = ["next", "todo", "doing", "test", "done", "pending"];
  const OPEN_COLS = ["next", "todo", "doing", "test", "pending"];
  // The List view groups by what needs you first.
  const LIST_ORDER = ["next", "doing", "test", "todo", "pending"];
  const ALL = COLS;
  const DAY = 86400000;
  const DONE_WINDOW_DAYS = 7;
  const DONE_SHOWN = 4;
  const RM = window.matchMedia("(prefers-reduced-motion: reduce)");
  // A hidden tab never advances animations, so it skips them.
  const motion = () => !RM.matches && document.visibilityState === "visible";
  const settle = (anim, ms) => Promise.race([anim.finished.catch(() => {}), new Promise((r) => setTimeout(r, ms + 250))]);
  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
  const LANG_KEY = "todo-list:lang";
  const TAB_KEY = "todo-list:tab";
  const SOUND_KEY = "todo-list:sound";
  const VIEW_KEY = "todo-list:view";
  const AGVIEW_KEY = "todo-list:agview";
  const PAL_KEY = "todo-list:palette";
  const THEME_KEY = "todo-list:theme";
  const FOLD_KEY = "todo-list:folds";
  const DONEALL_KEY = "todo-list:done-all";
  const WIN_KEY = "todo-list:lanes-window";
  const RP_KEY = "todo-list:replay-span";
  const LANE_FOLD_KEY = "todo-list:folded-lanes";
  const STACK_KEY = "todo-list:open-stacks";
  const ls = {
    get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* kept for this visit */ } },
  };

  // ---------- sound ----------
  // Soft mallet plinks synthesised with Web Audio: short (~0.2 s), quiet, pitched around G4.
  // No files; the context starts on the first tap or key.
  const sfx = (() => {
    let ctx = null, out = null, last = 0;
    let on = ls.get(SOUND_KEY) !== "off";
    const PARTIALS = [[1, 1, 1], [2, 0.32, 0.55], [3.01, 0.12, 0.35], [4.17, 0.05, 0.22]];
    const N = { E4: 329.6, G4: 392, A4: 440, B4: 493.9, D5: 587.3, E5: 659.3, G5: 784, C4: 261.6, A3: 220, D4: 293.7 };
    const LANE_NOTE = { next: N.D5, todo: N.B4, doing: N.E5, test: N.A4, done: N.G5, pending: N.E4 };
    function unlock() {
      if (!on) return;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try { ctx = new AC(); } catch (e) { return; }
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 5200;
        out = ctx.createGain();
        out.gain.value = 0.2;
        out.connect(lp).connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    }
    function pluck(freq, at = 0, vel = 0.7, decay = 0.32, wave = "sine") {
      const t0 = ctx.currentTime + 0.005 + at;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vel, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      g.connect(out);
      for (const [ratio, amp, dk] of PARTIALS) {
        const o = ctx.createOscillator();
        o.type = wave;
        o.frequency.value = freq * ratio;
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(amp, t0);
        pg.gain.exponentialRampToValueAtTime(0.0001, t0 + decay * dk);
        o.connect(pg).connect(g);
        o.start(t0);
        o.stop(t0 + decay + 0.05);
      }
    }
    const DROP = [N.E4, N.G4, N.A4, N.B4, N.G4];
    let dropI = 0;
    // A streak landing on the Agent Graph plinks as a task landing in a lane does: a call as one landing in
    // In progress, an answer as one landing in Done, a failure as one landing in Pending. A little softer, and
    // never closer than GRAPH_GAP, so a busy graph patters rather than buzzes.
    const GRAPH_GAP = 110;
    let lastGraph = 0;
    function graphTick(kind) {
      const now = performance.now();
      if (now - lastGraph < GRAPH_GAP) return;
      lastGraph = now;
      pluck(LANE_NOTE[kind === "err" ? "pending" : kind === "res" ? "done" : "doing"], 0, 0.35, 0.24);
    }
    function play(kind, arg) {
      if (!on || !ctx || ctx.state !== "running" || document.visibilityState !== "visible") return;
      if (kind === "graph") { graphTick(arg); return; }
      const now = performance.now();
      if (now - last < 45) return;          // a burst of events makes one sound, not a buzz
      last = now;
      switch (kind) {
        case "drop": pluck(DROP[dropI++ % DROP.length], 0, 0.55, 0.3); break;
        case "sort": pluck(LANE_NOTE[arg] || N.B4, 0, 0.45, 0.24); break;
        case "done": pluck(N.G4, 0, 0.55, 0.42); pluck(N.D5, 0.09, 0.5, 0.5); pluck(N.G5, 0.18, 0.22, 0.6); break;
        case "agentDone": pluck(N.D5, 0, 0.35, 0.36); pluck(N.G5, 0.08, 0.25, 0.45); break;
        case "start": pluck(N.D5, 0, 0.3, 0.22); break;
        case "ring": pluck(N.E5, 0, 0.5, 0.45); pluck(N.G5, 0.15, 0.5, 0.45); pluck(N.E5, 0.3, 0.45, 0.45); pluck(N.G5, 0.45, 0.45, 0.6); break;
        case "undo": pluck(N.D5, 0, 0.45, 0.3); pluck(N.G4, 0.09, 0.4, 0.34); break;
        case "dup": pluck(N.D4, 0, 0.5, 0.18, "triangle"); pluck(N.C4, 0.11, 0.5, 0.26, "triangle"); break;
        case "remove": pluck(N.A3, 0, 0.45, 0.26, "triangle"); break;
        default: pluck(N.G4, 0, 0.4, 0.25);
      }
    }
    function setOn(v) {
      on = v;
      ls.set(SOUND_KEY, v ? "on" : "off");
      if (v) { unlock(); last = 0; setTimeout(() => play("sort", "next"), 60); }
    }
    return { play, unlock, setOn, get on() { return on; } };
  })();
  // A run that has said nothing for this long probably lost its session. Before that it stays in its lane and
  // its card says "quiet" (10 min) and then "may be stuck" (30 min) — moving to Pending is the last stage.
  // "Said nothing" counts its child runs too (`step.childRun`): a lead waiting on a busy subagent is not quiet.
  const STALE_MS = 6 * 3600000;
  const MAX_FINISHED = 30;
  // "planned": a phase laid out ahead of time. It shows only in the Plan tab until the agent sets it running.
  const RUN_STATUS = ["running", "done", "failed", "stopped", "planned"];
  const STEP_STATUS = ["queued", "running", "done", "failed", "skipped"];
  const AG_VIEWS = ["runs", "lanes", "tree", "graph", "trace", "queue", "ledger"];

  // ---------- strings ----------
  const STR = {
    th: {
      locale: "th-TH",
      title: "รายการสิ่งที่ต้องทำ",
      connecting: "กำลังเชื่อมต่อ",
      offline: "ขาดการเชื่อมต่อ · กำลังเชื่อมใหม่",
      sortingN: (n) => `กำลังเพิ่ม ${n} งาน`,
      summaryAria: "สรุปภาพรวม",
      boardAria: "บอร์ดงาน",
      progressLabel: "วันนี้",
      noteLoading: "กำลังโหลด…",
      noteEmpty: "ยังไม่มีงานที่ต้องทำวันนี้",
      noteAllDone: "เคลียร์งานวันนี้ครบแล้ว",
      noteLeft: (n) => `เหลืออีก ${n} งาน`,
      openLabel: "ค้างอยู่",
      openNote: (doing, test) => `กำลังทำ ${doing} · รอทดสอบ ${test}`,
      agentsLabel: "เอเจนต์",
      agentsIdle: "ไม่มีเอเจนต์ทำงาน",
      agentsNote: (runs, quiet) => quiet ? `${runs} งานวันนี้ · เงียบ ${quiet}` : `${runs} งานในวันนี้`,
      chartLabel: "เสร็จ · 14 วัน",
      chartTotal: (a, b) => `รวม <b>${a}</b> · 7 วัน <b>${b}</b>`,
      chartAriaEmpty: "ยังไม่มีงานที่เสร็จใน 14 วันล่าสุด",
      chartAria: (sum, best, bestDay, today) => `งานที่เสร็จ 14 วันล่าสุด รวม ${sum} งาน มากที่สุด ${best} งานเมื่อ ${bestDay} วันนี้ ${today} งาน`,
      barTitle: (label, n) => `${label} · ${n} งาน`,
      axisToday: "วันนี้",
      examplesText: (n) => `มีงานตัวอย่าง ${n} งานอยู่บนบอร์ด งานที่คุณเพิ่มเองจะไม่ถูกลบ`,
      examplesClear: "ลบงานตัวอย่าง",
      examplesCleared: (n) => `ลบงานตัวอย่าง ${n} งานแล้ว`,
      example: "ตัวอย่าง",
      inputLabel: "งานใหม่",
      inputPlaceholder: "เพิ่มงาน · #แท็ก · “พรุ่งนี้” “เดือนหน้า”",
      readOnlyPlaceholder: "เปิดแบบอ่านอย่างเดียว",
      whenLegend: "กำหนดเมื่อไร",
      whenAuto: "อัตโนมัติ",
      sortButton: "เพิ่ม",
      hint: "วางหลายบรรทัดเพื่อเพิ่มทีละหลายงาน · อัตโนมัติอ่านคำอย่าง “พรุ่งนี้” “ศุกร์” “เดือนหน้า”",
      viewBoard: "บอร์ด",
      viewList: "รายการ",
      viewAria: "มุมมองงาน",
      lane: { today: "วันนี้", week: "สัปดาห์นี้", later: "ภายหลัง", done: "เสร็จแล้ว" },
      col: { next: "ถัดไป", todo: "ต้องทำ", doing: "กำลังทำ", test: "ทดสอบ", done: "เสร็จแล้ว", pending: "รอดำเนินการ" },
      empty: {
        next: "งานใหม่ที่ต้องทำวันนี้ลงที่นี่",
        todo: "งานอื่นในรายการ วันกำหนดอยู่บนการ์ด",
        doing: "ลากการ์ดมาที่นี่เมื่อเริ่มทำ",
        test: "ทำแล้ว รอตรวจหรือทดสอบ",
        done: "ติ๊กงานที่เสร็จ แล้วจะมาอยู่ที่นี่",
        pending: "งานที่ติดอยู่หรือรอคนอื่น",
      },
      laneToggle: (l, n) => `${l} ${n} ใบ`,
      dueTo: (due) => `กำหนด: ${due}`,
      loading: "กำลังโหลดงาน…",
      doneSub: `${DONE_WINDOW_DAYS} วันล่าสุด`,
      showAll: (n) => `ดูทั้งหมด ${n}`,
      showLess: "ย่อ",
      doneMore: (n) => `เก่ากว่า ${DONE_WINDOW_DAYS} วันอีก ${n} งาน`,
      pruneOld: "ลบงานเก่าเหล่านี้",
      toastPruned: (n) => `ลบงานที่เสร็จเก่า ${n} งานแล้ว`,
      doneChip: "เสร็จ",
      checkAria: (s) => `ทำเสร็จแล้ว: ${s}`,
      moreAria: (s) => `ตัวเลือกของ ${s}`,
      cardIn: (s, lane) => `${s} อยู่ใน ${lane}`,
      cardDone: (s) => `${s} เสร็จแล้ว`,
      moreText: "ดูเพิ่ม",
      lessText: "ย่อ",
      menuAria: "ตัวเลือกการ์ด",
      moveTo: (lane) => `ย้ายไป ${lane}`,
      here: "อยู่ที่นี่",
      markDone: "ทำเสร็จแล้ว",
      markOpen: "ยังไม่เสร็จ",
      edit: "แก้ไขข้อความ",
      editAria: "แก้ไขงาน",
      remove: "ลบงาน",
      cdCreated: (a) => `สร้าง ${a}`,
      cdDoneAt: (a) => `เสร็จ ${a}`,
      cdOpenRun: "เปิดในแท็บเอเจนต์",
      cdSteps: "ขั้นล่าสุด",
      toastDup: (s, lane) => `มี "${s}" อยู่แล้วใน${lane}`,
      toastDeleted: (s) => `ลบ "${s}" แล้ว`,
      toastDone: (s) => `เสร็จ: ${s}`,
      undo: "เลิกทำ",
      dismiss: "ปิด",
      toastReadOnly: "บอร์ดนี้เปิดแบบอ่านอย่างเดียวสำหรับคุณ การแก้ไขจึงไม่ถูกบันทึก",
      toastStale: "งานนี้ถูกแก้หรือลบจากที่อื่นไปแล้ว บอร์ดแสดงข้อมูลล่าสุดแทน",
      toastQuota: "ที่เก็บงานเต็มแล้ว ลบงานที่เสร็จเก่า ๆ ออกบ้างแล้วลองใหม่",
      toastFailed: "บันทึกไม่สำเร็จ ตรวจการเชื่อมต่อแล้วลองใหม่",
      toastLost: "การเชื่อมต่อกับที่เก็บงานหลุด รีเฟรชหน้าเพื่อเชื่อมใหม่",
      saySorted: (s, lane) => `เพิ่ม "${s}" ใน ${lane}`,
      sayDup: (s, lane) => `"${s}" ซ้ำกับงานใน ${lane} จึงไม่ถูกเพิ่ม`,
      sayDone: (s) => `ทำ "${s}" เสร็จแล้ว`,
      sayMoved: (s, lane) => `ย้าย "${s}" ไป ${lane}`,
      keysAria: "ปุ่มลัด",
      keys: [["N", "เพิ่มงาน"], ["1–6", "ย้ายการ์ดที่เลือก"], ["X", "เสร็จ / ยกเลิก"], ["E", "แก้ไข"], ["Del", "ลบ"], ["Z", "เลิกทำการลบ"], ["V", "สลับบอร์ด/รายการ"]],
      storeDb: "บันทึกอัตโนมัติ ซิงก์ทุกอุปกรณ์",
      storeLocal: "บันทึกไว้ในเบราว์เซอร์นี้เท่านั้น",
      langLabel: "ภาษา",
      settings: "ตั้งค่า",
      settingsAria: "ตั้งค่า",
      setPalette: "ชุดสี",
      setTheme: "ธีม",
      palNavy: "กรมท่า",
      palGraphite: "กราไฟต์",
      themeAuto: "อัตโนมัติ",
      themeLight: "สว่าง",
      themeDark: "มืด",
      export: "ส่งออก",
      exportAria: "ส่งออกงานเป็นไฟล์",
      exportJson: "JSON · สำรองทั้งหมด",
      exportCsv: "CSV · Excel / Sheets",
      exported: (f) => `บันทึก ${f} แล้ว`,
      exportBusy: "มีหน้าต่างบันทึกไฟล์เปิดอยู่ ลองใหม่อีกครั้ง",
      exportFailed: "ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง",
      exportUnavailable: "หน้านี้ส่งออกไฟล์ไม่ได้ในมุมมองนี้",
      exportFormatOff: (f) => `ส่งออกเป็น ${f} ไม่ได้ในมุมมองนี้`,
      exportTooLarge: "ไฟล์ใหญ่เกินกว่าที่ปลายทางรับได้",
      csvHead: ["งาน", "แท็ก", "กำหนด", "คอลัมน์", "สถานะ", "สร้างเมื่อ", "เสร็จเมื่อ"],
      csvOpen: "ค้าง",
      csvDone: "เสร็จ",
      tabsAria: "มุมมองบอร์ด",
      tabTasks: "งาน",
      tabAgents: "เอเจนต์",
      tabPlan: "แผนงาน",
      agentPill: (n) => `เอเจนต์ทำงานอยู่ ${n}`,
      agentsRunning: "กำลังทำงาน",
      agentsStale: "ต้องดู",
      agentsFinished: "จบแล้ว",
      agentsNoneRunning: "ตอนนี้ไม่มีเอเจนต์ทำงานอยู่",
      agentsEmpty: "ยังไม่มีงานของเอเจนต์",
      agentsLoading: "กำลังโหลดงานของเอเจนต์…",
      agentsHint: "เอเจนต์รายงานความคืบหน้าที่นี่ระหว่างทำงานหลายขั้นตอน งานที่จบแล้วจะอยู่จนกว่าคุณจะล้าง",
      clearFinished: "ล้างที่จบแล้ว",
      runsOlder: (n) => `มีรายการเก่ากว่านี้อีก ${n} รายการ`,
      untitled: "ไม่มีชื่อ",
      runStatus: { running: "กำลังทำ", done: "เสร็จ", failed: "ล้มเหลว", stopped: "หยุดแล้ว", planned: "วางแผนไว้" },
      runStale: "ไม่มีอัปเดต",
      staleChip: (a) => `ไม่มีอัปเดต · ${a}`,
      staleWhy: (a) => `เงียบมา ${a} เซสชันน่าจะจบไปแล้ว ทำเครื่องหมายว่าหยุดแล้วเพื่อย้ายไปกลุ่มจบแล้ว`,
      markStopped: "ทำเครื่องหมายว่าหยุดแล้ว",
      toastMarkedStopped: (s) => `หยุดแล้ว: ${s}`,
      stoppedSummary: "ทำเครื่องหมายว่าหยุดจากบอร์ด (เงียบเกิน 2 ชม.)",
      hOk: (ago) => `ทำงานอยู่ · ${ago}`,
      hSlow: (m) => `เงียบ ${m} นาที`,
      hStuck: "อาจค้าง",
      hLoop: (n) => `วนซ้ำ ×${n}`,
      hOkTitle: "เอเจนต์ส่งสัญญาณล่าสุดไม่นาน ยังทำงานปกติ",
      hSlowTitle: "ไม่มีสัญญาณเกิน 10 นาที หรือขั้นนี้ใช้เวลานานกว่าที่ประเมิน",
      hStuckTitle: "ไม่มีสัญญาณเกิน 30 นาที หรือใช้เวลาเกิน 3 เท่าของที่ประเมิน น่าจะค้าง ลองให้เอเจนต์หลักตรวจ",
      hLoopTitle: "ขั้นนี้ลองซ้ำหลายรอบแล้ว อาจติดลูป",
      stepFor: (m) => `${m} นาที`,
      stepOf: (m, e) => `${m}/${e} นาที`,
      stepTries: (n) => `ลอง ${n} ครั้ง`,
      pillAlert: (n) => `เอเจนต์อาจค้าง ${n}`,
      actCheck: "ให้ตรวจ",
      actSkip: "ข้ามขั้นนี้",
      actStop: "หยุดงาน",
      actNote: "โน้ต",
      actCopy: "คัดลอกข้อความแจ้ง Claude",
      actCopied: "คัดลอกแล้ว วางในแชต Claude Code ได้เลย",
      actCopyFail: "คัดลอกไม่ได้ ลองเลือกข้อความเอง",
      actSent: (what) => `ส่งคำขอ "${what}" แล้ว`,
      reqWaiting: (what, ago) => `ส่งคำขอ "${what}" ${ago} · รอเอเจนต์รับ (ถ้าเอเจนต์ค้างจริงจะไม่ตอบ ให้คัดลอกข้อความแจ้ง Claude แล้ววางในแชต)`,
      reqAnswered: (what, reply) => `เอเจนต์รับคำขอ "${what}" แล้ว: ${reply}`,
      whyLoop: (agent, step, n, mins) => `${agent} ลองขั้น "${step}" ซ้ำ ${n} ครั้งใน ${mins} นาที`,
      whyStuck: (agent, step, mins) => `${agent} ไม่ส่งสัญญาณมา ${mins} นาที ขณะทำ "${step}"`,
      whyOver: (agent, step, m, e) => `${agent} ทำ "${step}" มา ${m} นาที เกินที่ประเมินไว้ ${e} นาที`,
      whySlow: (agent, step, mins) => `${agent} เงียบไป ${mins} นาที ขณะทำ "${step}"`,
      tryLine: (n, time, err) => `ครั้งที่ ${n} · ${time}${err ? " · " + err : ""}`,
      alertsTitle: (n) => `มีงานที่ต้องดู ${n} งาน`,
      alertOpen: "ดู",
      copyMsg: (agent, title, step, why, err) => `เอเจนต์มีปัญหา: ${agent} ในงาน "${title}" ขั้น "${step}" — ${why}${err ? ". error ล่าสุด: " + err : ""}. ช่วยตรวจและแก้ให้หน่อย`,
      unknownStep: "ไม่ระบุขั้น",
      runStaleTitle: "ไม่มีอัปเดตเกิน 2 ชั่วโมง เซสชันอาจจบไปแล้ว",
      stepStatus: { queued: "รอคิว", running: "กำลังทำ", done: "เสร็จ", failed: "ล้มเหลว", skipped: "ข้าม" },
      stackMore: (n) => `+${n} ถัดไป · แตะเพื่อกาง`,
      stackLess: (n) => `${n} ถัดไป · แตะเพื่อพับ`,
      stackNow: "ตอนนี้",
      stackFold: "พับกลับเป็นกอง",
      stackShow: (n) => `ดูขั้นถัดไป ${n} ขั้น`,
      stackExpect: (m) => `ประมาณ ${m} นาที`,
      stackNext: (k) => `ถัดไป ${k}`,
      stackAfter: (label) => `รอ: ${label}`,
      runStarted: (time) => `เริ่ม ${time}`,
      runBy: "รันโดย ",
      modelTitle: (m, e) => [m ? `โมเดล: ${m}` : "", e ? `ความพยายาม: ${e}` : ""].filter(Boolean).join(" · "),
      soundLabel: "เสียง",
      picsLabel: "แสดงภาพบนการ์ด",
      picsOn: "แสดงภาพบนการ์ดแล้ว",
      picsOff: "ซ่อนภาพบนการ์ดแล้ว",
      soundOn: "เปิดเสียงแล้ว",
      soundOff: "ปิดเสียงแล้ว",
      agentCardAria: (label, agent, status, run) => `${label} · ${agent || "เอเจนต์"} · ${status} · ${run}`,
      agentRunSteps: (f, n) => `${f}/${n} ขั้น`,
      runUpdated: (ago) => `อัปเดต ${ago}`,
      justNow: "เมื่อสักครู่",
      runTook: (d) => `ใช้เวลา ${d}`,
      dur: (h, m) => [h ? `${h} ชม.` : "", m || !h ? `${m} นาที` : ""].filter(Boolean).join(" "),
      durShort: "ไม่ถึงนาที",
      runSteps: (a, b) => `เสร็จ ${a} จาก ${b} ขั้นตอน`,
      runRemove: (s) => `ลบ ${s} ออกจากรายการ`,
      runCall: (s) => `โทรคุยเรื่อง ${s}`,
      toastRunRemoved: (s) => `ลบ "${s}" แล้ว`,
      toastRunsCleared: (n) => `ล้างงานที่จบแล้ว ${n} รายการ`,
      toastRunEnded: (s, st) => `${st}: ${s}`,
      askSend: "ส่งให้ agent",
      askEdit: "แก้คำขอ agent",
      askOpenRun: "ดูงานของ agent",
      askProject: "โปรเจกต์ (ชื่อโฟลเดอร์)",
      askProjectPh: "เช่น artifacts · เว้นว่างให้ agent ถาม",
      askNote: "สั่งเพิ่ม",
      askNotePh: "ไม่ใส่ก็ได้ เช่น แค่หาข้อมูล ยังไม่ต้องแก้ไฟล์",
      askEffort: "ความละเอียด",
      askEfforts: { low: "เร็ว", medium: "ปกติ", high: "ละเอียด", xhigh: "ละเอียดมาก", max: "สูงสุด" },
      askModel: "โมเดล",
      askModels: { auto: "อัตโนมัติ", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" },
      askModelHints: {
        auto: "ให้ agent เลือกเองตามงาน",
        opus: "งานออกแบบ อัลกอริทึมยาก ความปลอดภัย",
        sonnet: "งานตามขั้นตอน แก้ตามรีวิว เอกสาร",
        haiku: "งานเล็กและเร็ว ค้นหา สรุป",
        fable: "งานยากที่สุด วางแผน ตัดสินใจ",
      },
      askHint: "agent จะเริ่มเมื่อคุณพิมพ์ \"รับงานจากบอร์ด\" ใน Claude Code",
      askSubmit: "ส่ง",
      askSave: "บันทึก",
      askBack: "ปิด",
      askCancel: "ยกเลิกคำขอ",
      askWaiting: "รอ agent",
      askWaitingModel: (m) => `รอ agent · ${m}`,
      askTaken: "agent รับแล้ว",
      askWorking: (k, n) => `agent ทำอยู่ ${k}/${n}`,
      askNeeds: "agent ถามคุณ",
      askDone: "agent เสร็จ · รอตรวจ",
      askFailed: "agent ไม่สำเร็จ",
      askStopped: "agent หยุดแล้ว",
      askChipRun: (s) => `${s} · เปิดดูงาน`,
      askChipEdit: (s) => `${s} · แก้คำขอ`,
      toastAsked: "ส่งให้ agent แล้ว",
      toastAskSaved: "บันทึกคำขอแล้ว",
      toastAskCancelled: "ยกเลิกคำขอแล้ว",
      toastAskFail: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
      toastAskTaken: "agent รับงานนี้ไปแล้ว คำขอจึงแก้ไม่ได้",
      picAdd: "แนบภาพ",
      picOpen: (i, n) => `ดูภาพ ${i} จาก ${n}`,
      picUploading: "กำลังอัปโหลดภาพ",
      picRemove: "เอาภาพนี้ออก",
      toastPicAdded: (n) => `แนบภาพแล้ว ${n} ภาพ`,
      toastPicRemoved: "เอาภาพออกแล้ว",
      toastPicFail: "อัปโหลดภาพไม่สำเร็จ ลองอีกครั้ง",
      toastPicType: "แนบได้เฉพาะไฟล์ภาพ PNG, JPG, WebP หรือ GIF",
      toastPicFull: (n) => `แนบได้สูงสุด ${n} ภาพต่องาน`,
      view: "ดู",
      previews: "ผลงาน",
      previewsCount: (n) => `${n} ภาพ`,
      previewOpen: (s) => `เปิดดู ${s}`,
      before: "ก่อน",
      after: "หลัง",
      modeSlide: "เลื่อนเทียบ",
      modeSide: "วางคู่กัน",
      lbPrev: "ภาพก่อนหน้า",
      lbNext: "ภาพถัดไป",
      lbClose: "ปิด",
      lbPos: (i, n) => `${i} / ${n}`,
      lbSlider: "เลื่อนเพื่อเทียบก่อนกับหลัง",
      zoomIn: "ซูมเข้า (+)",
      zoomOut: "ซูมออก (−)",
      zoomReset: "กลับขนาดพอดี (0)",
      fullEnter: "เต็มจอ (F)",
      fullExit: "ออกจากเต็มจอ (F)",
      pfLabel: "โปรเจกต์",
      pfAll: "ทั้งหมด",
      pfOther: "อื่น ๆ",
      pfCounts: (open, live) => `(${open}${live ? ` · ${live} กำลังทำ` : ""})`,
      pfPanel: "โปรเจกต์ที่จะแสดง",
      pfSelectAll: "เลือกทั้งหมด",
      pfClear: "ล้าง",
      pfNSelected: (n) => `เลือก ${n} รายการ`,
      pfNote: "ไม่ติ๊กเลยหรือติ๊กครบ = แสดงทั้งหมด",
      pfNoRuns: "ยังไม่มีงานของเอเจนต์ในโปรเจกต์ที่เลือก",
      pfHiddenNew: "เพิ่มงานแล้ว แต่ซ่อนอยู่เพราะตัวกรองโปรเจกต์",
      pfShowAll: "แสดงทั้งหมด",
      planHint: "การ์ดของเอเจนต์ที่กำลังทำงาน (สั่งเพิ่มระหว่างทางได้) และงานที่วางแผนไว้เป็น phase · กดหัวการ์ดเพื่อย่อหรือขยาย",
      planEmpty: "ยังไม่มีแผนงาน เอเจนต์หลักจะลงแผนเป็น phase ไว้ที่นี่ก่อนเริ่มทำ",
      planPhase: (n) => `Phase ${n}`,
      planWaits: (w) => `รอ: ${w}`,
      planGroup: (g) => `Group ${g}`,
      planTasks: "งาน",
      planCount: (left) => `${left} phase ยังไม่เสร็จ`,
      steerTitle: "สั่งเอเจนต์ระหว่างทาง",
      steerPh: "บอกเอเจนต์ว่าควรทำอะไรต่างไป…",
      steerNext: "ขั้นถัดไป",
      steerNow: "ขัดจังหวะทันที",
      steerSend: "ส่งให้ขั้นถัดไป",
      steerWaiting: "รอเอเจนต์รับ",
      steerQueued: (m) => (m === "now" ? "ขัดจังหวะ" : "ขั้นถัดไป"),
      steerSent: "ส่งโน้ตให้เอเจนต์แล้ว",
      steerCancel: "ยกเลิกโน้ตนี้",
      steerCancelled: "ยกเลิกโน้ตแล้ว",
      steerYou: "คุณ",
      steerReply: (r) => `เอเจนต์: ${r}`,
      steerStep: (a, b) => `ขั้น ${a} จาก ${b}`,
      steerBusy: "มีโน้ตรอเอเจนต์รับอยู่ ส่งโน้ตใหม่ได้เมื่อเอเจนต์รับแล้ว หรือยกเลิกอันเดิมก่อน",
      foldShow: (s) => `ขยาย ${s}`,
      foldHide: (s) => `ย่อ ${s}`,
      agView: { runs: "รายการ", lanes: "เลน", tree: "ผังทีม", graph: "กราฟ", trace: "ไทม์ไลน์", queue: "คิว", ledger: "บันทึก" },
      agViewAria: "มุมมองเอเจนต์",
      win: { "30m": "30 นาที", "2h": "2 ชม.", "8h": "8 ชม.", "24h": "24 ชม." },
      winAria: "ช่วงเวลา",
      lanesTitle: "เอเจนต์",
      nRunning: (n) => `${n} กำลังทำ`,
      nNeeds: (n) => `${n} ต้องดู`,
      idle: "ว่าง",
      needsYou: "ต้องดู",
      nowTag: "ตอนนี้",
      lanesEmpty: "ไม่มีงานเอเจนต์ในช่วงเวลานี้",
      lanesFoot: (n) => n ? `${n} งานรอคุณ` : "ไม่มีงานรอคุณ",
      estimated: "ประมาณ",
      treeTitle: "ใครสั่งใคร",
      treeAgents: (n) => `${n} เอเจนต์`,
      treeShow: (n, who) => `แสดงเอเจนต์ย่อย ${n} ตัวของ ${who}`,
      treeSteps: (n, who) => `แสดง ${n} ขั้นของ ${who}`,
      treeEmpty: "ยังไม่มีเอเจนต์ทำงานในช่วงนี้",
      graphTitle: "กราฟเอเจนต์",
      graphStats: (a, p, c) => `${a} เอเจนต์ · ${p} โปรเจกต์ · ${c} ขั้น/ชม.`,
      you: "คุณ",
      lgCall: "เริ่มขั้น",
      lgBack: "ส่งงานกลับ",
      lgBusy: "เส้นที่ใช้บ่อย",
      lgWait: "ต้องดู",
      gStatus: { idle: "ว่าง", working: "กำลังทำ", waiting: "ต้องดู", error: "ล้มเหลว", done: "เพิ่งเสร็จ" },
      gDoing: "กำลังทำ",
      gRuns: "งานใน 24 ชม.",
      gSteps: "ขั้นที่เสร็จ",
      gLast: "ล่าสุด",
      graphEmpty: "ยังไม่มีเอเจนต์ใน 24 ชั่วโมงล่าสุด",
      traceTitle: "ไทม์ไลน์",
      tDuration: "ระยะเวลา",
      tSteps: "ขั้น",
      tAgents: "เอเจนต์",
      tRetries: "ลองซ้ำ",
      tFailed: "ล้มเหลว",
      tQueued: "รอคิว",
      tSpan: "ขั้นตอน",
      tPick: "เลือกงาน",
      tSlowest: "ช้าสุด",
      tNoTimes: "งานนี้ไม่มีเวลาของแต่ละขั้น เวลาที่เห็นเป็นค่าประมาณ",
      traceEmpty: "ยังไม่มีงานของเอเจนต์",
      queueTitle: "คิว",
      qWaiting: "รอคิว",
      qRunning: "กำลังทำ",
      qThroughput: "ขั้น/ชม.",
      qAvg: "เฉลี่ยต่อขั้น",
      qQueue: "คิว",
      qWorkers: "เอเจนต์",
      qDone: "เสร็จ",
      qFailed: "ล้มเหลว",
      qEmpty: "ไม่มีงานรอ",
      qDepth: "ขั้นที่รอ · 2 ชม. ล่าสุด",
      qAgo: "2 ชม. ก่อน",
      ledgerTitle: "บันทึก",
      ledgerSub: "สิ่งที่เอเจนต์เปลี่ยน 24 ชม. ล่าสุด",
      lgN: (n) => `${n} รายการ`,
      lStarted: "เริ่ม",
      lFinished: "เสร็จ",
      lFailed: "ล้มเหลว",
      lSkipped: "ข้าม",
      lRetried: "ลองใหม่",
      lRunStarted: "เริ่มงาน",
      lRunDone: "จบงาน",
      lRunFailed: "งานล้มเหลว",
      lRunStopped: "หยุดงาน",
      lYouAsked: "คุณขอ",
      lAgentReplied: "เอเจนต์ตอบ",
      lCancel: "ยกเลิก",
      lCancelled: "ยกเลิกคำขอแล้ว",
      lTry: (n) => `ครั้งที่ ${n}`,
      lMore: "ดูเพิ่ม",
      ledgerEmpty: "ยังไม่มีการเปลี่ยนแปลงใน 24 ชั่วโมงล่าสุด",
      gAgentsW: "เอเจนต์",
      rpBtn: "เล่นย้อนหลัง",
      gWorking: "กำลังทำ",
      gFails: (a, n) => n > 1 ? `${n} เอเจนต์ล้มเหลว` : `${a} ล้มเหลว`,
      gYouDesc: (n) => n ? `งานที่คุณสั่งและยังทำอยู่ ${n} งาน` : "ตอนนี้ไม่มีงานที่ทำอยู่",
      gToolDesc: (w) => `ใช้โดย ${w}`,
      gLastDid: (l, a) => `ล่าสุด: ${l} · ${a}`,
      gNothing: "ยังไม่มีงานใน 24 ชม.",
      gFrom: "รับมาจาก",
      gTo: "ส่งไปที่",
      gCallsHour: (n) => `${n} ขั้นใน 1 ชม. ล่าสุด`,
      nFailed: (n) => `${n} ล้มเหลว`,
      rpLive: "กลับไปสด",
      rpPlay: "เล่น",
      rpPause: "หยุดชั่วคราว",
      rpAt: (s) => `ย้อนหลัง · ${s}`,
      rpNotYet: "งานนี้ยังไม่เริ่ม ณ เวลานี้",
      rpScrub: "เวลาที่เล่นย้อนหลัง",
      rpSpeed: "ความเร็ว",
      rpSpan: "ช่วงที่เล่น",
      gWaits: (a, n) => n > 1 ? `${n} เอเจนต์รอคุณ` : `${a} รอคุณ`,
      gToolsW: "เครื่องมือ",
      gPerHour: "ขั้น/ชม.",
      modelLabel: "โมเดล",
      nNeedsYou: (n) => `${n} ต้องดู`,
      winLast: (w) => `ล่าสุด ${w}`,
      tLlm: "ขั้นโมเดล",
      tTool: "ขั้นเครื่องมือ",
      tErrors: "ผิดพลาด",
      qAll: "ทุกโปรเจกต์",
      qQuiet: "เงียบ",
      qPerH: "ชม.",
      qRate: "ความเร็ว",
      lgChanges: "รายการ",
      today: "วันนี้",
      yesterday: "เมื่อวาน",
    },
    en: {
      locale: "en-GB",
      title: "To-Do List",
      connecting: "Connecting",
      offline: "Offline · reconnecting",
      sortingN: (n) => `Adding ${n} ${n === 1 ? "task" : "tasks"}`,
      summaryAria: "Summary",
      boardAria: "Task board",
      progressLabel: "Today",
      noteLoading: "Loading…",
      noteEmpty: "Nothing due today",
      noteAllDone: "Today is all done",
      noteLeft: (n) => `${n} left`,
      openLabel: "Open",
      openNote: (doing, test) => `${doing} in progress · ${test} in test`,
      agentsLabel: "Agents",
      agentsIdle: "No agents running",
      agentsNote: (runs, quiet) => quiet ? `${runs} runs today · ${quiet} quiet` : `${runs} ${runs === 1 ? "run" : "runs"} today`,
      chartLabel: "Done · 14 days",
      chartTotal: (a, b) => `<b>${a}</b> total · 7 days <b>${b}</b>`,
      chartAriaEmpty: "Nothing done in the last 14 days yet",
      chartAria: (sum, best, bestDay, today) => `Done in the last 14 days: ${sum} in total, most on ${bestDay} with ${best}, ${today} today`,
      barTitle: (label, n) => `${label} · ${n} done`,
      axisToday: "Today",
      examplesText: (n) => `${n} example ${n === 1 ? "task is" : "tasks are"} on the board to show how it works. Tasks you add stay put.`,
      examplesClear: "Remove examples",
      examplesCleared: (n) => `Removed ${n} example ${n === 1 ? "task" : "tasks"}`,
      example: "example",
      inputLabel: "New task",
      inputPlaceholder: "Add a task · #tag · “tomorrow”, “next month”",
      readOnlyPlaceholder: "Read-only for you",
      whenLegend: "When is it due",
      whenAuto: "Auto",
      sortButton: "Add",
      hint: "Paste several lines to add many at once · Auto reads words like “tomorrow”, “Friday”, “next month”",
      viewBoard: "Board",
      viewList: "List",
      viewAria: "Task view",
      lane: { today: "Today", week: "This week", later: "Later", done: "Done" },
      col: { next: "Up Next", todo: "Todo", doing: "In progress", test: "Test", done: "Done", pending: "Pending" },
      empty: {
        next: "What you'll pick up next. New tasks due today land here",
        todo: "Everything else on your list. Each card keeps its due date",
        doing: "Drag a card here when you start it",
        test: "Done, waiting to be checked or tested",
        done: "Tick a task and it lands here",
        pending: "Blocked, or waiting on someone",
      },
      laneToggle: (l, n) => `${l}, ${n} ${n === 1 ? "card" : "cards"}`,
      dueTo: (due) => `Due: ${due}`,
      loading: "Loading tasks…",
      doneSub: `Last ${DONE_WINDOW_DAYS} days`,
      showAll: (n) => `Show all ${n}`,
      showLess: "Show less",
      doneMore: (n) => `${n} more older than ${DONE_WINDOW_DAYS} days`,
      pruneOld: "Delete them",
      toastPruned: (n) => `Deleted ${n} old done ${n === 1 ? "task" : "tasks"}`,
      doneChip: "done",
      checkAria: (s) => `Done: ${s}`,
      moreAria: (s) => `Options for ${s}`,
      cardIn: (s, lane) => `${s}, in ${lane}`,
      cardDone: (s) => `${s}, done`,
      moreText: "More",
      lessText: "Less",
      menuAria: "Card options",
      moveTo: (lane) => `Move to ${lane}`,
      here: "here now",
      markDone: "Mark as done",
      markOpen: "Mark as not done",
      edit: "Edit text",
      editAria: "Edit task",
      remove: "Delete task",
      cdCreated: (a) => `Added ${a}`,
      cdDoneAt: (a) => `Done ${a}`,
      cdOpenRun: "Open in Agents",
      cdSteps: "Last steps",
      toastDup: (s, lane) => `"${s}" is already in ${lane}`,
      toastDeleted: (s) => `Deleted "${s}"`,
      toastDone: (s) => `Done: ${s}`,
      undo: "Undo",
      dismiss: "Dismiss",
      toastReadOnly: "This board is read-only for you, so changes are not saved",
      toastStale: "This task changed somewhere else. The board now shows the latest version",
      toastQuota: "Storage is full. Delete some old done tasks and try again",
      toastFailed: "Could not save. Check your connection and try again",
      toastLost: "Lost the connection to your tasks. Reload the page to reconnect",
      saySorted: (s, lane) => `Added "${s}" to ${lane}`,
      sayDup: (s, lane) => `"${s}" duplicates a task in ${lane}, so it was not added`,
      sayDone: (s) => `Done: "${s}"`,
      sayMoved: (s, lane) => `Moved "${s}" to ${lane}`,
      keysAria: "Keyboard shortcuts",
      keys: [["N", "new task"], ["1–6", "move the selected card"], ["X", "done / undo"], ["E", "edit"], ["Del", "delete"], ["Z", "undo delete"], ["V", "board / list"]],
      storeDb: "Saved automatically, synced across devices",
      storeLocal: "Saved in this browser only",
      langLabel: "Language",
      settings: "Settings",
      settingsAria: "Settings",
      setPalette: "Colours",
      setTheme: "Theme",
      palNavy: "Navy",
      palGraphite: "Graphite",
      themeAuto: "Auto",
      themeLight: "Light",
      themeDark: "Dark",
      export: "Export",
      exportAria: "Export tasks to a file",
      exportJson: "JSON · full backup",
      exportCsv: "CSV · Excel / Sheets",
      exported: (f) => `Saved ${f}`,
      exportBusy: "A save prompt is already open. Try again in a moment",
      exportFailed: "Could not export. Try again",
      exportUnavailable: "Export is not available in this view",
      exportFormatOff: (f) => `${f} export is not available in this view`,
      exportTooLarge: "The file is too large for that destination",
      csvHead: ["Task", "Tag", "Due", "Column", "Status", "Created", "Done at"],
      csvOpen: "Open",
      csvDone: "Done",
      tabsAria: "Board views",
      tabTasks: "Tasks",
      tabAgents: "Agents",
      tabPlan: "Plan",
      agentPill: (n) => `${n} ${n === 1 ? "agent" : "agents"} running`,
      agentsRunning: "Running",
      agentsStale: "Needs a look",
      agentsFinished: "Finished",
      agentsNoneRunning: "No agents are running right now",
      agentsEmpty: "No agent runs yet",
      agentsLoading: "Loading agent runs…",
      agentsHint: "Agents post their progress here while they work through a multi-step job. Finished runs stay until you clear them.",
      clearFinished: "Clear finished",
      runsOlder: (n) => `${n} older ${n === 1 ? "run" : "runs"} not shown`,
      untitled: "Untitled run",
      runStatus: { running: "Running", done: "Done", failed: "Failed", stopped: "Stopped", planned: "Planned" },
      runStale: "No updates",
      staleChip: (a) => `No update · ${a}`,
      staleWhy: (a) => `Quiet for ${a}. The session has probably ended; mark it as stopped to move it to Finished.`,
      markStopped: "Mark as stopped",
      toastMarkedStopped: (s) => `Stopped: ${s}`,
      stoppedSummary: "Marked as stopped from the board (quiet for over 2 hours)",
      hOk: (ago) => `Working · ${ago}`,
      hSlow: (m) => `Quiet ${m} min`,
      hStuck: "May be stuck",
      hLoop: (n) => `Retrying ×${n}`,
      hOkTitle: "The agent checked in recently and is working normally",
      hSlowTitle: "No check-in for over 10 minutes, or this step is taking longer than estimated",
      hStuckTitle: "No check-in for over 30 minutes, or over 3× the estimate. Probably stuck; ask the lead agent to check",
      hLoopTitle: "This step has been retried several times; it may be looping",
      stepFor: (m) => `${m} min`,
      stepOf: (m, e) => `${m}/${e} min`,
      stepTries: (n) => `${n} tries`,
      pillAlert: (n) => `${n} ${n === 1 ? "agent" : "agents"} may be stuck`,
      actCheck: "Ask to check",
      actSkip: "Skip this step",
      actStop: "Stop run",
      actNote: "Note",
      actCopy: "Copy message for Claude",
      actCopied: "Copied. Paste it into your Claude Code chat",
      actCopyFail: "Couldn't copy. Select the text yourself",
      actSent: (what) => `Sent "${what}" request`,
      reqWaiting: (what, ago) => `Sent "${what}" ${ago} · waiting for the agent (a truly stuck agent can't answer: copy the message for Claude and paste it into the chat)`,
      reqAnswered: (what, reply) => `The agent took "${what}": ${reply}`,
      whyLoop: (agent, step, n, mins) => `${agent} has retried "${step}" ${n} times in ${mins} min`,
      whyStuck: (agent, step, mins) => `${agent} hasn't checked in for ${mins} min while on "${step}"`,
      whyOver: (agent, step, m, e) => `${agent} has spent ${m} min on "${step}", estimated ${e} min`,
      whySlow: (agent, step, mins) => `${agent} has been quiet for ${mins} min on "${step}"`,
      tryLine: (n, time, err) => `Try ${n} · ${time}${err ? " · " + err : ""}`,
      alertsTitle: (n) => `${n} ${n === 1 ? "run needs" : "runs need"} attention`,
      alertOpen: "View",
      copyMsg: (agent, title, step, why, err) => `Agent problem: ${agent} in run "${title}", step "${step}" — ${why}${err ? ". Last error: " + err : ""}. Please check and fix it.`,
      unknownStep: "unknown step",
      runStaleTitle: "No update for over 2 hours. The session may have ended.",
      stepStatus: { queued: "Queued", running: "In progress", done: "Done", failed: "Failed", skipped: "Skipped" },
      stackMore: (n) => `+${n} next · tap to expand`,
      stackLess: (n) => `${n} next · tap to collapse`,
      stackNow: "Now",
      stackFold: "Collapse",
      stackShow: (n) => `Show the next ${n} steps`,
      stackExpect: (m) => `~${m} min`,
      stackNext: (k) => `Next ${k}`,
      stackAfter: (label) => `after: ${label}`,
      runStarted: (time) => `started ${time}`,
      runBy: "Run by ",
      modelTitle: (m, e) => [m ? `Model: ${m}` : "", e ? `Effort: ${e}` : ""].filter(Boolean).join(" · "),
      soundLabel: "Sound",
      picsLabel: "Picture previews on cards",
      picsOn: "Picture previews on",
      picsOff: "Picture previews off",
      soundOn: "Sound on",
      soundOff: "Sound off",
      agentCardAria: (label, agent, status, run) => `${label} · ${agent || "Agent"} · ${status} · ${run}`,
      agentRunSteps: (f, n) => `${f}/${n} steps`,
      runUpdated: (ago) => `updated ${ago}`,
      justNow: "just now",
      runTook: (d) => `took ${d}`,
      dur: (h, m) => [h ? `${h} h` : "", m || !h ? `${m} min` : ""].filter(Boolean).join(" "),
      durShort: "under a minute",
      runSteps: (a, b) => `${a} of ${b} steps done`,
      runRemove: (s) => `Remove ${s} from the list`,
      runCall: (s) => `Call about ${s}`,
      toastRunRemoved: (s) => `Removed "${s}"`,
      toastRunsCleared: (n) => `Cleared ${n} finished ${n === 1 ? "run" : "runs"}`,
      toastRunEnded: (s, st) => `${st}: ${s}`,
      askSend: "Send to agent",
      askEdit: "Edit agent request",
      askOpenRun: "View agent run",
      askProject: "Project (folder name)",
      askProjectPh: "e.g. artifacts · blank and the agent asks",
      askNote: "Extra instructions",
      askNotePh: "Optional, e.g. research only, don't edit files yet",
      askEffort: "Effort",
      askEfforts: { low: "Quick", medium: "Normal", high: "Thorough", xhigh: "Extra thorough", max: "Max" },
      askModel: "Model",
      askModels: { auto: "Auto", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" },
      askModelHints: {
        auto: "The agent picks to suit the task",
        opus: "Design, hard algorithms, security",
        sonnet: "Routine work: review fixes, docs",
        haiku: "Quick jobs: lookups, summaries",
        fable: "Hardest work: planning, judgment",
      },
      askHint: "An agent starts when you type \"pick up the board\" in Claude Code",
      askSubmit: "Send",
      askSave: "Save",
      askBack: "Close",
      askCancel: "Cancel request",
      askWaiting: "Waiting for agent",
      askWaitingModel: (m) => `Waiting · ${m}`,
      askTaken: "Agent took it",
      askWorking: (k, n) => `Agent working ${k}/${n}`,
      askNeeds: "Agent needs you",
      askDone: "Agent done · check it",
      askFailed: "Agent failed",
      askStopped: "Agent stopped",
      askChipRun: (s) => `${s} · open the run`,
      askChipEdit: (s) => `${s} · edit the request`,
      toastAsked: "Sent to an agent",
      toastAskSaved: "Request saved",
      toastAskCancelled: "Request cancelled",
      toastAskFail: "Couldn't save. Try again.",
      toastAskTaken: "An agent already took this request, so it can't be changed.",
      picAdd: "Add picture",
      picOpen: (i, n) => `Open picture ${i} of ${n}`,
      picUploading: "Uploading picture",
      picRemove: "Remove this picture",
      toastPicAdded: (n) => `Added ${n} ${n === 1 ? "picture" : "pictures"}`,
      toastPicRemoved: "Picture removed",
      toastPicFail: "Couldn't upload the picture. Try again.",
      toastPicType: "Only PNG, JPG, WebP or GIF pictures",
      toastPicFull: (n) => `Up to ${n} pictures per task`,
      view: "View",
      previews: "Results",
      previewsCount: (n) => `${n} ${n === 1 ? "snapshot" : "snapshots"}`,
      previewOpen: (s) => `Open ${s}`,
      before: "Before",
      after: "After",
      modeSlide: "Slider",
      modeSide: "Side by side",
      lbPrev: "Previous snapshot",
      lbNext: "Next snapshot",
      lbClose: "Close",
      lbPos: (i, n) => `${i} / ${n}`,
      lbSlider: "Drag to compare before and after",
      zoomIn: "Zoom in (+)",
      zoomOut: "Zoom out (−)",
      zoomReset: "Fit to frame (0)",
      fullEnter: "Full screen (F)",
      fullExit: "Exit full screen (F)",
      pfLabel: "Project",
      pfAll: "All",
      pfOther: "Other",
      pfCounts: (open, live) => `(${open}${live ? ` · ${live} running` : ""})`,
      pfPanel: "Projects to show",
      pfSelectAll: "Select all",
      pfClear: "Clear",
      pfNSelected: (n) => `${n} selected`,
      pfNote: "None or all ticked shows everything",
      pfNoRuns: "No agent runs for the chosen projects yet",
      pfHiddenNew: "Added, but hidden by the project filter",
      pfShowAll: "Show all",
      planHint: "Agents at work, which you can steer while they run, and work laid out ahead as phases. Click a card's header to fold or open it.",
      planEmpty: "No plan yet. The lead agent lays out phased work here before it starts.",
      planPhase: (n) => `Phase ${n}`,
      planWaits: (w) => `Waits for: ${w}`,
      planGroup: (g) => `Group ${g}`,
      planTasks: "Steps",
      planCount: (left) => `${left} ${left === 1 ? "phase" : "phases"} not done`,
      steerTitle: "Steer while it runs",
      steerPh: "Steer the agent…",
      steerNext: "next step",
      steerNow: "interrupt now",
      steerSend: "Queue for the next step",
      steerWaiting: "Waiting for the agent",
      steerQueued: (m) => (m === "now" ? "interrupt" : "next step"),
      steerSent: "Note sent to the agent",
      steerCancel: "Cancel this note",
      steerCancelled: "Note cancelled",
      steerYou: "You",
      steerReply: (r) => `Agent: ${r}`,
      steerStep: (a, b) => `Step ${a} of ${b}`,
      steerBusy: "A note is still waiting for the agent. Send a new one once it is picked up, or cancel the old one",
      foldShow: (s) => `Open ${s}`,
      foldHide: (s) => `Fold ${s}`,
      agView: { runs: "Runs", lanes: "Lanes", tree: "Tree", graph: "Graph", trace: "Trace", queue: "Queue", ledger: "Ledger" },
      agViewAria: "Agent views",
      win: { "30m": "30m", "2h": "2h", "8h": "8h", "24h": "24h" },
      winAria: "Time window",
      lanesTitle: "Agents",
      nRunning: (n) => `${n} running`,
      nNeeds: (n) => `${n} need${n === 1 ? "s" : ""} a look`,
      idle: "Idle",
      needsYou: "Needs you",
      nowTag: "now",
      lanesEmpty: "No agent work in this window",
      lanesFoot: (n) => n ? `${n} ${n === 1 ? "run waits" : "runs wait"} for you` : "Nothing waits for you",
      estimated: "estimated",
      treeTitle: "Who started whom",
      treeAgents: (n) => `${n} ${n === 1 ? "agent" : "agents"}`,
      treeShow: (n, who) => `Show ${n} sub-agents of ${who}`,
      treeSteps: (n, who) => `Show the ${n} steps of ${who}`,
      treeEmpty: "No agents at work in this window",
      graphTitle: "Agent graph",
      graphStats: (a, p, c) => `${a} agents · ${p} projects · ${c} steps/h`,
      you: "You",
      lgCall: "Step started",
      lgBack: "Handed back",
      lgBusy: "Busier link",
      lgWait: "Needs you",
      gStatus: { idle: "Idle", working: "Working", waiting: "Needs a look", error: "Failed", done: "Just finished" },
      gDoing: "Doing",
      gRuns: "Runs in 24 h",
      gSteps: "Steps done",
      gLast: "Last",
      graphEmpty: "No agents in the last 24 hours",
      traceTitle: "Trace",
      tDuration: "Duration",
      tSteps: "Steps",
      tAgents: "Agents",
      tRetries: "Retries",
      tFailed: "Failed",
      tQueued: "Queued",
      tSpan: "Span",
      tPick: "Pick a run",
      tSlowest: "Slowest",
      tNoTimes: "This run has no step times, so the bars are estimates",
      traceEmpty: "No agent runs yet",
      queueTitle: "Queue",
      qWaiting: "Waiting",
      qRunning: "Running",
      qThroughput: "steps/h",
      qAvg: "Avg step",
      qQueue: "Queue",
      qWorkers: "Agents",
      qDone: "Done",
      qFailed: "Failed",
      qEmpty: "Nothing waiting",
      qDepth: "Steps waiting · last 2 h",
      qAgo: "2 h ago",
      ledgerTitle: "Ledger",
      ledgerSub: "What agents changed in the last 24 hours",
      lgN: (n) => `${n} ${n === 1 ? "change" : "changes"}`,
      lStarted: "Started",
      lFinished: "Finished",
      lFailed: "Failed",
      lSkipped: "Skipped",
      lRetried: "Retried",
      lRunStarted: "Started run",
      lRunDone: "Finished run",
      lRunFailed: "Run failed",
      lRunStopped: "Run stopped",
      lYouAsked: "You asked",
      lAgentReplied: "Agent replied",
      lCancel: "Cancel",
      lCancelled: "Request cancelled",
      lTry: (n) => `try ${n}`,
      lMore: "Show more",
      ledgerEmpty: "No changes in the last 24 hours",
      gAgentsW: "agents",
      rpBtn: "Replay",
      gWorking: "Working",
      gFails: (a, n) => n > 1 ? `${n} agents failed` : `${a} failed`,
      gYouDesc: (n) => n ? `${n} ${n === 1 ? "run" : "runs"} you started still going` : "Nothing running right now",
      gToolDesc: (w) => `Used by ${w}`,
      gLastDid: (l, a) => `Last: ${l} · ${a}`,
      gNothing: "No work in the last 24 hours",
      gFrom: "From",
      gTo: "To",
      gCallsHour: (n) => `${n} ${n === 1 ? "step" : "steps"} in the last hour`,
      nFailed: (n) => `${n} failed`,
      rpLive: "Back to live",
      rpPlay: "Play",
      rpPause: "Pause",
      rpAt: (s) => `Replay · ${s}`,
      rpNotYet: "This run hasn't started yet at this point",
      rpScrub: "Replay time",
      rpSpeed: "Speed",
      rpSpan: "Replay span",
      gWaits: (a, n) => n > 1 ? `${n} agents need you` : `${a} needs you`,
      gToolsW: "tools",
      gPerHour: "steps/h",
      modelLabel: "Model",
      nNeedsYou: (n) => `${n} need${n === 1 ? "s" : ""} you`,
      winLast: (w) => `Last ${w}`,
      tLlm: "LLM steps",
      tTool: "Tool steps",
      tErrors: "Errors",
      qAll: "All projects",
      qQuiet: "Quiet",
      qPerH: "h",
      qRate: "Throughput",
      lgChanges: "changes",
      today: "Today",
      yesterday: "Yesterday",
    },
  };

  let lang = (() => { const saved = ls.get(LANG_KEY); return saved === "th" || saved === "en" ? saved : "en"; })();
  const t = (key, ...args) => { const v = STR[lang][key]; return typeof v === "function" ? v(...args) : v; };
  const laneName = (l) => STR[lang].lane[LANES.includes(l) || l === "done" ? l : "today"];
  const colName = (c) => STR[lang].col[COLS.includes(c) ? c : "todo"];
  // Older tasks have no status yet: due today means Up Next, anything else Todo.
  const statusOf = (task) => (OPEN_COLS.includes(task.status) ? task.status : task.lane === "today" ? "next" : "todo");
  let fmtLong, fmtShort, fmtTime, fmtRel, fmtDay;
  function makeFormatters() {
    const loc = STR[lang].locale;
    fmtLong = new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long" });
    fmtShort = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short" });
    fmtTime = new Intl.DateTimeFormat(loc, { hour: "2-digit", minute: "2-digit" });
    fmtDay = new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "short" });
    fmtRel = new Intl.RelativeTimeFormat(loc, { numeric: "always" });
  }
  makeFormatters();

  // Ordered rules: the first match wins, and anything unmatched lands in today.
  const RULES = [
    [/สัปดาห์หน้า|อาทิตย์หน้า|เดือนหน้า|ปีหน้า|next\s*(week|month|year)/i, "later"],
    [/วันนี้|ด่วน|เดี๋ยวนี้|ตอนนี้|เช้านี้|บ่ายนี้|เย็นนี้|คืนนี้|\btoday\b|\btonight\b|\burgent\b|\basap\b/i, "today"],
    [/พรุ่งนี้|มะรืน|สัปดาห์นี้|อาทิตย์นี้|วีคนี้|ภายในสัปดาห์|จันทร์|อังคาร|พุธ|พฤหัส|ศุกร์|เสาร์|อาทิตย์|\btomorrow\b|this\s*week|\b(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b/i, "week"],
    [/ภายหลัง|ทีหลัง|สักวัน|ว่าง\s?ๆ|ไว้ก่อน|\blater\b|\bsomeday\b|\beventually\b/i, "later"],
  ];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, motion() ? ms : 0));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const boardLists = Object.fromEntries(ALL.map((l) => [l, $(`[data-board="${l}"]`)]));
  const counts = Object.fromEntries(ALL.map((l) => [l, $(`[data-count="${l}"]`)]));
  const empties = Object.fromEntries(ALL.map((l) => [l, $(`[data-empty="${l}"]`)]));
  const tpl = $("#cardTpl");
  const input = $("#taskInput");
  const menu = $("#menu");

  const state = {
    tasks: new Map(),
    inflight: new Map(),
    lastDocs: [],
    hidden: new Set(),
    checking: new Map(),
    fresh: new Map(),
    expanded: new Set(),
    live: true,
    lastUndo: null,
    downloads: null,
    inViewer: false,
    loaded: false,
    readOnly: false,
    store: null,
    queue: [],
    sorting: false,
    doneAll: ls.get(DONEALL_KEY) === "1",
  };
  const cardEls = new Map();
  let drag = null;   // the card being pressed or dragged (see drag and drop)
  let view = ls.get(VIEW_KEY) === "list" ? "list" : "board";

  // List view sections: built once, the same card elements move between Board and List.
  const inboxEl = $("#inbox");
  const inboxLists = {};
  const inboxCounts = {};
  const SPARKLE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.4 4.1 4.1 1.4-4.1 1.4L8 12.5 6.6 8.4 2.5 7l4.1-1.4z" fill="currentColor"/></svg>';
  for (const c of LIST_ORDER) {
    const sec = el("section", "ib-sec");
    sec.dataset.lane = c;
    sec.id = "ib-" + c;
    const h = el("h3", "ib-head");
    h.innerHTML = SPARKLE;
    const name = el("span");
    name.dataset.i18nCol = c;
    const n = el("span", "ib-n", "0");
    h.append(name, n);
    const ul = el("ul", "cards");
    ul.dataset.inbox = c;
    sec.setAttribute("aria-labelledby", "ibh-" + c);
    name.id = "ibh-" + c;
    sec.append(h, ul);
    inboxEl.append(sec);
    inboxLists[c] = ul;
    inboxCounts[c] = n;
  }
  const listFor = (c) => (view === "list" && c !== "done" ? inboxLists[c] : boardLists[c]);

  // ---------- segmented control ----------
  // A gray tray with a raised pill (or text tabs on a hairline with a sliding line). The pill glides to the picked
  // option and its leading edge runs ahead, so it stretches a little and settles; it can be dragged across the options.
  function Seg(host, { options, value, variant, size, kind = "radio", label, onChange, onCard }) {
    host.classList.add("seg");
    if (onCard) host.classList.add("on-card");
    if (variant) host.dataset.variant = variant;
    if (size) host.dataset.size = size;
    host.innerHTML = `<div class="seg-scroll"><div class="seg-track" role="${kind === "tabs" ? "tablist" : "radiogroup"}"><span class="seg-pill" aria-hidden="true"></span></div></div>`;
    const scroll = host.firstElementChild, track = scroll.firstElementChild, pill = track.firstElementChild;
    if (label) track.setAttribute("aria-label", label);
    const btns = new Map();
    let cur = value != null ? value : options[0].value, ready = false, gliding = false, gTimer = 0, press = null, frame = 0;
    function setLabel(v, text) { const b = btns.get(v); if (b) for (const s of b.querySelectorAll(".seg-t")) s.textContent = text; }
    function setCount(v, n, cls) {
      const b = btns.get(v); if (!b) return;
      const c = b.querySelector(".seg-n");
      if (n == null || n === "" || n === 0) { if (c) c.remove(); return; }
      if (c && c.textContent === String(n)) { c.className = "seg-n" + (cls ? " " + cls : ""); return; }
      const nc = el("span", "seg-n" + (cls ? " " + cls : ""), String(n));
      if (c) c.replaceWith(nc); else b.firstElementChild.append(nc);
    }
    for (const o of options) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "seg-opt"; b.dataset.value = o.value;
      b.setAttribute("role", kind === "tabs" ? "tab" : "radio");
      if (o.id) b.id = o.id;
      if (o.controls) b.setAttribute("aria-controls", o.controls);
      if (o.lang) b.lang = o.lang;
      if (o.title) b.title = o.title;
      b.innerHTML = `<span class="seg-c">${o.icon || ""}<span class="seg-l"><span class="seg-t"></span><span class="seg-t seg-b" aria-hidden="true"></span></span></span>`;
      track.append(b);
      btns.set(o.value, b);
      setLabel(o.value, o.label || "");
      if (o.count != null) setCount(o.value, o.count);
      b.addEventListener("click", () => select(o.value));
    }
    function sync() {
      for (const [v, b] of btns) {
        const on = v === cur;
        b.toggleAttribute("data-active", on);
        b.setAttribute(kind === "tabs" ? "aria-selected" : "aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
      }
    }
    function place(animate) {
      const b = btns.get(cur);
      if (!b || !b.offsetWidth) { pill.style.opacity = "0"; ready = false; return; }
      let x = b.offsetLeft, w = b.offsetWidth;
      if (host.dataset.variant === "underline") { const c = b.firstElementChild; x += c.offsetLeft; w = c.offsetWidth; }
      const instant = !ready || !motion() || (!animate && !gliding);
      const prev = parseFloat(pill.style.left) || 0;
      if (!instant && x !== prev) pill.dataset.dir = x > prev ? "right" : "left";
      if (instant) pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.left = x + "px";
      pill.style.right = Math.max(0, track.clientWidth - x - w) + "px";
      if (instant) { void pill.offsetWidth; pill.style.transition = ""; ready = true; }
    }
    function fades() {
      const max = scroll.scrollWidth - scroll.clientWidth;
      host.toggleAttribute("data-overflow", max > 1);
      scroll.style.setProperty("--fl", scroll.scrollLeft > 1 ? "20px" : "0px");
      scroll.style.setProperty("--fr", scroll.scrollLeft < max - 1 ? "20px" : "0px");
    }
    function reveal(smooth) {
      const b = btns.get(cur);
      if (!b || scroll.scrollWidth <= scroll.clientWidth + 1) return;
      const left = track.offsetLeft + b.offsetLeft - (scroll.clientWidth - b.offsetWidth) / 2;
      scroll.scrollTo({ left: Math.max(0, left), behavior: smooth && motion() ? "smooth" : "auto" });
    }
    function select(v, opts = {}) {
      if (v == null || v === cur || !btns.has(v) || btns.get(v).disabled) return;
      cur = v; sync();
      gliding = true; clearTimeout(gTimer); gTimer = setTimeout(() => { gliding = false; }, 440);
      place(opts.animate !== false); reveal(opts.animate !== false);
      if (!opts.silent && onChange) onChange(v);
    }
    track.addEventListener("keydown", (e) => {
      const vals = [...btns.keys()].filter((v) => !btns.get(v).disabled); const i = vals.indexOf(cur); let to;
      if (e.key === "ArrowRight" || (kind !== "tabs" && e.key === "ArrowDown")) to = vals[(i + 1) % vals.length];
      else if (e.key === "ArrowLeft" || (kind !== "tabs" && e.key === "ArrowUp")) to = vals[(i - 1 + vals.length) % vals.length];
      else if (e.key === "Home") to = vals[0];
      else if (e.key === "End") to = vals[vals.length - 1];
      if (to == null) return;
      e.preventDefault(); e.stopPropagation(); select(to); btns.get(to).focus();
    });
    const at = (x) => {
      let best = null, d = Infinity;
      for (const [v, b] of btns) { if (b.disabled) continue; const r = b.getBoundingClientRect(); const dd = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (dd < d) { d = dd; best = v; } }
      return best;
    };
    track.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const touch = e.pointerType === "touch", v = at(e.clientX), drag = !touch || v === cur;
      press = { id: e.pointerId, touch, drag, x: e.clientX, moved: false };
      if (drag) host.setAttribute("data-pressed", "");
      if (!touch) { select(v); try { track.setPointerCapture(e.pointerId); } catch (err) { /* a nicety */ } }
    });
    track.addEventListener("pointermove", (e) => {
      if (!press || press.id !== e.pointerId) return;
      if (!press.moved && Math.abs(e.clientX - press.x) < (press.touch ? 8 : 3)) return;
      press.moved = true;
      if (press.drag) select(at(e.clientX));
    });
    const end = () => { press = null; host.removeAttribute("data-pressed"); };
    track.addEventListener("pointerup", (e) => { if (!press || press.id !== e.pointerId) return; if (press.touch && !press.moved) select(at(e.clientX)); end(); });
    track.addEventListener("pointercancel", end);
    track.addEventListener("lostpointercapture", end);
    scroll.addEventListener("scroll", fades, { passive: true });
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { place(false); fades(); }); });
    ro.observe(scroll); ro.observe(track);
    sync();
    requestAnimationFrame(() => { place(false); fades(); });
    return {
      el: host, get value() { return cur; }, select, setLabel, setCount, place,
      setAria(l) { track.setAttribute("aria-label", l); },
      button(v) { return btns.get(v); },
      disable(v, off) { const b = btns.get(v); if (b) b.disabled = !!off; },
    };
  }

  // ---------- motion helpers ----------
  const rowIn = (node, delay = 0) => motion() && node.animate(
    [{ opacity: 0, transform: "translateY(8px)", filter: "blur(3px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
    { duration: 640, easing: EASE, delay, fill: "backwards" });
  // Glides everything marked data-flip inside scope from where it was to where it lands; newcomers fade up.
  function flip(scope, mutate) {
    if (!motion()) { mutate(); return; }
    const before = new Map();
    for (const n of $$("[data-flip]", scope)) { const r = n.getBoundingClientRect(); if (r.width) before.set(n, r); }
    mutate();
    for (const n of $$("[data-flip]", scope)) {
      const b = n.getBoundingClientRect();
      if (!b.width) continue;
      const a = before.get(n);
      if (!a) { rowIn(n); continue; }
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 460, easing: EASE });
    }
  }
  // Numbers roll in from below when they grow and from above when they shrink.
  function roll(node, n) {
    const s = String(n);
    if (node.textContent === s && node.dataset.ready) return;
    const was = node.dataset.ready ? Number(node.textContent || 0) : null;
    node.dataset.ready = "1";
    if (was === null || !motion()) { node.textContent = s; return; }
    const sp = el("span", "roll" + (Number(s) >= was ? "" : " down"), s);
    node.replaceChildren(sp);
  }
  function shine(node) { if (!motion()) return; node.classList.remove("go"); void node.offsetWidth; node.classList.add("go"); }

  // ---------- project filter ----------
  // Agent runs carry a `project`, tasks carry #tags; items with neither sit under "Other".
  // Several projects can be ticked; a task shows when any of its tags is ticked. Nothing ticked, or
  // everything ("*", which also covers projects that turn up later), shows the whole board.
  // The choice is kept per viewer in this browser.
  const PF_KEY = "todo-list:projects";
  const PF_OLD_KEY = "todo-list:project";   // the single choice the earlier dropdown saved
  const PF_OTHER = " other";                // tags and projects never start with a space, so this cannot collide
  const PF_ALL = "*";
  const pfClean = (a) => new Set((Array.isArray(a) ? a : []).filter((v) => typeof v === "string" && v.length > 0 && v.length <= 60).slice(0, 200));
  let pf = (() => {
    try {
      const raw = localStorage.getItem(PF_KEY);
      if (raw !== null) return pfClean(JSON.parse(raw));
      const old = localStorage.getItem(PF_OLD_KEY);
      if (old !== null) {
        const moved = pfClean(old ? [old] : []);
        try { localStorage.setItem(PF_KEY, JSON.stringify([...moved])); localStorage.removeItem(PF_OLD_KEY); } catch (e) { /* kept for this visit */ }
        return moved;
      }
    } catch (e) { /* storage blocked or unreadable: show everything */ }
    return new Set();
  })();
  const projKey = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 60) : "");
  const tagNames = (task) => String((task && task.tag) || "").split(/\s+/).map((x) => x.replace(/^#+/, "").trim()).filter(Boolean);
  const pfOn = () => pf.size > 0 && !pf.has(PF_ALL);
  const pfTask = (task) => {
    if (!pfOn()) return true;
    const keys = tagNames(task).map(projKey);
    return keys.length ? keys.some((k) => pf.has(k)) : pf.has(PF_OTHER);
  };
  const pfRun = (run) => {
    if (!pfOn()) return true;
    return pf.has(projKey(run && run.project) || PF_OTHER);
  };
  let pfItems = [];   // the rows last drawn: { key, name, open, live }
  function setFilter(next) {
    let s = pfClean([...next]);
    // Ticking every row means everything, including projects that turn up later.
    if (s.size && !s.has(PF_ALL) && pfItems.length && pfItems.every((it) => s.has(it.key))) s = new Set([PF_ALL]);
    if (s.size === pf.size && [...s].every((k) => pf.has(k))) return;
    pf = s;
    ls.set(PF_KEY, JSON.stringify([...pf]));
    closeMenu(false);
    render();
    renderRuns({ animate: false });
  }
  function pfToggle(key, on) {
    const next = pf.has(PF_ALL) ? new Set(pfItems.map((it) => it.key)) : new Set(pf);
    if (on) next.add(key); else next.delete(key);
    setFilter(next);
  }
  function pfSummary() {
    if (!pfOn()) return t("pfAll");
    const names = pfItems.filter((it) => pf.has(it.key)).map((it) => it.name);
    const joined = names.join(", ");
    return names.length && names.length <= 2 && joined.length <= 28 ? joined : t("pfNSelected", names.length || pf.size);
  }
  const pfRows = new Map();
  function renderFilter() {
    const bar = $("#pfilter");
    const now = Date.now();
    const names = new Map();
    const open = new Map(), live = new Map();
    const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    let other = false, allOpen = 0, allLive = 0, otherOpen = 0, otherLive = 0;
    if (runs.enabled) for (const r of runs.list) {
      if (runs.hidden.has(r.id)) continue;
      const k = projKey(r.project);
      const on = r.status === "running" && now - (r.seenAt || r.updatedAt) <= STALE_MS;
      if (on) allLive++;
      if (!k) { other = true; if (on) otherLive++; continue; }
      if (!names.has(k)) names.set(k, r.project.trim());
      if (on) bump(live, k);
    }
    for (const task of state.tasks.values()) {
      if (state.hidden.has(task.id)) continue;
      const tags = tagNames(task);
      const isOpen = !task.done;
      if (isOpen) allOpen++;
      if (!tags.length) { other = true; if (isOpen) otherOpen++; continue; }
      for (const k of new Set(tags.map(projKey))) {
        if (!names.has(k)) names.set(k, tags.find((x) => projKey(x) === k));
        if (isOpen) bump(open, k);
      }
    }
    // Ticked choices keep their row even when nothing matches them any more.
    for (const k of pf) {
      if (k === PF_ALL) continue;
      if (k === PF_OTHER) other = true; else if (!names.has(k)) names.set(k, k);
    }
    const items = [...names].sort((a, b) => a[1].localeCompare(b[1], STR[lang].locale, { sensitivity: "base" }))
      .map(([k, name]) => ({ key: k, name, open: open.get(k) || 0, live: live.get(k) || 0 }));
    if (other) items.push({ key: PF_OTHER, name: t("pfOther"), open: otherOpen, live: otherLive });
    pfItems = items;
    bar.hidden = items.length < 2 && !pfOn();
    if (bar.hidden) pfOpen(false, { focus: false });
    syncBoardHead();
    const summary = pfSummary();
    setText($("#pfBtnV"), summary);
    pfBtn.classList.toggle("is-on", pfOn());
    pfBtn.title = `${t("pfLabel")}: ${summary} ${t("pfCounts", allOpen, allLive)}`;
    // Rows are kept and updated in place, so focus stays put while the board refreshes.
    const list = $("#pfList");
    const keep = new Set();
    items.forEach((it, i) => {
      keep.add(it.key);
      let row = pfRows.get(it.key);
      if (!row) {
        row = document.createElement("label");
        row.className = "pf-row";
        const cb = Object.assign(document.createElement("input"), { type: "checkbox" });
        const key = it.key;
        cb.addEventListener("change", () => pfToggle(key, cb.checked));
        const dot = el("span", "pf-dot");
        dot.setAttribute("aria-hidden", "true");
        row.append(cb, dot, el("span", "pf-name"), el("span", "pf-n"));
        pfRows.set(it.key, row);
      }
      row.classList.toggle("is-other", it.key === PF_OTHER);
      if (it.key !== PF_OTHER) row.style.setProperty("--h", agentHue(it.key));
      setText($(".pf-name", row), it.name);
      const n = $(".pf-n", row);
      setText(n, t("pfCounts", it.open, it.live));
      n.classList.toggle("is-live", it.live > 0);
      $("input", row).checked = pf.has(PF_ALL) || pf.has(it.key);
      row.title = it.name;
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] || null);
    });
    for (const [k, row] of pfRows) if (!keep.has(k)) { row.remove(); pfRows.delete(k); }
    $("#pfAllBtn").disabled = pf.has(PF_ALL);
    $("#pfClearBtn").disabled = pf.size === 0;
  }
  function syncBoardHead() { $("#boardHead").hidden = $("#tabSeg").hidden && $("#pfilter").hidden; }
  const pfBtn = $("#pfBtn");
  const pfPanel = $("#pfPanel");
  function pfOpen(open, { focus = true } = {}) {
    if (open === !pfPanel.hidden) return;
    pfPanel.hidden = !open;
    pfBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      closeMenu(false);
      closeSettings(false);
      const first = pfPanel.querySelector(".pf-row input");
      if (focus && first) first.focus({ preventScroll: true });
    } else if (focus) pfBtn.focus({ preventScroll: true });
  }
  pfBtn.addEventListener("click", () => pfOpen(pfPanel.hidden));
  $("#pfAllBtn").addEventListener("click", () => setFilter([PF_ALL]));
  $("#pfClearBtn").addEventListener("click", () => setFilter([]));
  $("#pfilter").addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !pfPanel.hidden) { ev.preventDefault(); ev.stopPropagation(); pfOpen(false); return; }
    if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") && pfPanel.contains(ev.target)) {
      const items = $$("input, button", pfPanel).filter((x) => !x.disabled);
      const i = items.indexOf(ev.target);
      ev.preventDefault();
      items[(i + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    } else if (ev.key === "ArrowDown" && ev.target === pfBtn && pfPanel.hidden) { ev.preventDefault(); pfOpen(true); }
  });
  // Tabbing out of the panel, or a click anywhere else, closes it.
  $("#pfilter").addEventListener("focusout", (ev) => { if (ev.relatedTarget && !$("#pfilter").contains(ev.relatedTarget)) pfOpen(false, { focus: false }); });
  document.addEventListener("click", (ev) => { if (!pfPanel.hidden && !$("#pfilter").contains(ev.target)) pfOpen(false, { focus: false }); });

  // ---------- dates ----------
  const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  // ---------- parsing ----------
  function parseLine(raw) {
    const line = String(raw || "").replace(/\s+/g, " ").trim();
    if (!line) return null;
    const tags = [];
    const text = line.replace(/(^|\s)#([^\s#]+)/g, (_, pre, tag) => { tags.push(tag); return pre; }).replace(/\s+/g, " ").trim();
    if (!text) return null;
    return { text: text.slice(0, 240), tag: tags.slice(0, 2).map((x) => "#" + x).join(" ") };
  }
  const norm = (s) => String(s || "").toLowerCase().replace(/[\s"'“”‘’.,!?;:()\[\]{}\-_/]+/g, " ").trim();
  function classify(text) {
    for (const [re, lane] of RULES) if (re.test(text)) return lane;
    return "today";
  }
  function findDuplicate(text) {
    const key = norm(text);
    for (const task of state.tasks.values()) if (!task.done && !state.hidden.has(task.id) && norm(task.text) === key) return task;
    return null;
  }

  // ---------- stores ----------
  function errCode(e) { return (e && e.code) || "unavailable"; }

  function makeDbStore(db, name = "tasks") {
    const col = db.collection(name);
    const chains = new Map();
    const run = (id, fn) => {
      const prev = chains.get(id) || Promise.resolve();
      const next = prev.catch(() => {}).then(fn);
      chains.set(id, next);
      next.finally(() => { if (chains.get(id) === next) chains.delete(id); }).catch(() => {});
      return next;
    };
    const withRetry = async (fn) => {
      try { return await fn(); } catch (e) {
        if (errCode(e) !== "unavailable") throw e;
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
        return fn();
      }
    };
    return {
      kind: "db",
      newId: () => col.doc().id,
      set: (id, data) => run(id, () => withRetry(() => col.doc(id).set(data))),
      update: (id, patch) => run(id, () => withRetry(() => col.doc(id).update(patch))),
      remove: (id) => run(id, () => withRetry(() => col.doc(id).delete())),
      exists: (id) => col.doc(id).get().then((s) => s.exists, () => false),
      subscribe: (next, fail) => col.onSnapshot((snap) => next(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), fail),
    };
  }

  function makeLocalStore() {
    const KEY = "todo-list:v1";
    const docs = new Map();
    let listener = null;
    let blocked = false;
    // Every write re-reads storage first, so another tab's documents survive.
    const readAll = () => {
      if (blocked) return null;
      try {
        const all = JSON.parse(localStorage.getItem(KEY) || "{}");
        return all && typeof all === "object" ? all : {};
      } catch (e) { blocked = true; return null; }
    };
    const fill = (all) => { docs.clear(); for (const [k, v] of Object.entries(all)) docs.set(k, v); };
    const commit = (id, value) => {
      const all = readAll();
      if (all) {
        if (value === null) delete all[id]; else all[id] = value;
        try { localStorage.setItem(KEY, JSON.stringify(all)); fill(all); return; } catch (e) { blocked = true; }
      }
      if (value === null) docs.delete(id); else docs.set(id, value);
    };
    const emit = () => queueMicrotask(() => listener && listener([...docs].map(([id, d]) => ({ id, ...d }))));
    const initial = readAll();
    if (initial) fill(initial);
    window.addEventListener("storage", (ev) => {
      if (ev.key !== KEY) return;
      const all = readAll();
      if (all) { fill(all); emit(); }
    });
    return {
      kind: "local",
      newId: () => "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      set: async (id, data) => { commit(id, { ...data }); emit(); },
      update: async (id, patch) => {
        const all = readAll();
        if (all) fill(all);
        const cur = docs.get(id);
        if (!cur) throw { code: "invalid_argument", message: "missing" };
        commit(id, { ...cur, ...patch });
        emit();
      },
      remove: async (id) => { commit(id, null); emit(); },
      exists: async (id) => docs.has(id),
      subscribe: (next) => { listener = next; emit(); return () => { listener = null; }; },
    };
  }

  // ---------- writes (optimistic, one at a time per document) ----------
  function body(value) {
    const copy = { ...value };
    delete copy.id;
    return copy;
  }
  // An update sends only the fields the action changed, so it cannot undo
  // another device's change to the other fields.
  async function write(id, value, op, patch) {
    if (state.readOnly) return;
    const local = value === null ? null : { ...value, id };
    state.inflight.set(id, local);
    if (local === null) state.tasks.delete(id); else state.tasks.set(id, local);
    try {
      if (op === "set") await state.store.set(id, body(value));
      else if (op === "update") await state.store.update(id, patch || body(value));
      else if (op === "remove") await state.store.remove(id);
      if (state.inflight.get(id) === local) state.inflight.delete(id);
    } catch (e) {
      if (state.inflight.get(id) === local) state.inflight.delete(id);
      await handleWriteError(e, op, id);
      rebuild();
      render();
    }
  }
  async function handleWriteError(e, op, id) {
    const code = errCode(e);
    let refused = code === "not_granted" || code === "revoked";
    if (!refused && code === "invalid_argument" && state.store.kind === "db") {
      refused = op === "set" || (await state.store.exists(id));
    }
    if (refused) {
      setReadOnly(true);
      toast(t("toastReadOnly"), { warn: true });
    } else if (code === "invalid_argument") {
      toast(t("toastStale"));
    } else if (code === "quota_exceeded") {
      toast(t("toastQuota"), { warn: true });
    } else {
      toast(t("toastFailed"), { warn: true });
    }
  }

  function rebuild() {
    const next = new Map();
    for (const d of state.lastDocs) if (d && typeof d.text === "string") next.set(d.id, d);
    for (const [id, v] of state.inflight) { if (v === null) next.delete(id); else next.set(id, v); }
    state.tasks = next;
  }
  function onSnapshot(docs) {
    state.lastDocs = docs;
    state.live = true;
    const known = new Set(state.tasks.keys());
    rebuild();
    const wasLoaded = state.loaded;
    state.loaded = true;
    if (wasLoaded) dripNew([...state.tasks.keys()].filter((id) => !known.has(id)));
    render({ cascade: !wasLoaded });
    if (lightbox.open && lb.taskId) paintLightbox();
    if (!wasLoaded) pump();
  }

  // ---------- toasts: a stack where only the front one reads, the others peek above it ----------
  const toasts = [];
  let toastHover = false;
  const TICON = {
    ok: ["p-green", '<svg viewBox="0 0 16 16"><path d="M4.4 8.2l2.3 2.3 4.9-5.1"/></svg>'],
    undo: ["p-gray", '<svg viewBox="0 0 16 16"><path d="M5.5 5.5L3 8l2.5 2.5M3.4 8h6.1a3 3 0 0 1 0 6H8"/></svg>'],
    warn: ["p-red", '<svg viewBox="0 0 16 16"><path d="M8 4.5v4.2M8 11.4v.1"/></svg>'],
    info: ["p-blue", '<svg viewBox="0 0 16 16"><path d="M8 7.5v4M8 4.6v.1"/></svg>'],
  };
  function layoutToasts() {
    toasts.forEach((tt, i) => {
      tt.el.classList.toggle("is-front", i === 0);
      tt.el.style.transform = i ? `translateY(${-9 * i}px) scale(${1 - 0.05 * i})` : "none";
      tt.el.style.opacity = i > 2 ? "0" : "1";
      tt.el.style.zIndex = String(20 - i);
      tt.el.inert = i !== 0;
    });
  }
  function dropToast(tt) {
    const i = toasts.indexOf(tt);
    if (i < 0) return;
    clearTimeout(tt.timer);
    toasts.splice(i, 1);
    if (tt.onDrop) tt.onDrop(!!tt.acted);
    if (motion()) {
      tt.el.style.transition = "transform 280ms cubic-bezier(.4,0,1,1), opacity 220ms ease";
      tt.el.style.transform = "translateY(30%) scale(.98)";
      tt.el.style.opacity = "0";
      setTimeout(() => tt.el.remove(), 300);
    } else tt.el.remove();
    layoutToasts();
  }
  function armToast(tt) { clearTimeout(tt.timer); if (!toastHover) tt.timer = setTimeout(() => dropToast(tt), tt.ms); }
  // onDrop(acted) runs once the toast is gone, whether its action was taken or it timed out.
  function toast(message, { action, onAction, onDrop, warn = false, tone } = {}) {
    const box = $("#toasts");
    const node = el("div", "toast");
    node.setAttribute("role", "status");
    const [cls, svg] = TICON[tone || (warn ? "warn" : action ? "undo" : "ok")];
    const ico = el("span", "t-ico " + cls);
    ico.setAttribute("aria-hidden", "true");
    ico.innerHTML = svg;
    const msg = el("p", "t-msg", message);
    msg.title = message;
    node.append(ico, msg);
    const tt = { el: node, timer: 0, ms: action ? 6000 : 3600, onDrop, acted: false };
    if (action) {
      const b = el("button", "t-act", action);
      b.type = "button";
      b.addEventListener("click", () => { tt.acted = true; dropToast(tt); onAction && onAction(); });
      node.append(b);
    }
    const x = el("button", "t-x");
    x.type = "button";
    x.setAttribute("aria-label", t("dismiss"));
    x.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>';
    x.addEventListener("click", () => dropToast(tt));
    node.append(x);
    box.append(node);
    toasts.unshift(tt);
    layoutToasts();
    if (motion()) node.animate([{ transform: "translateY(110%)", opacity: 0, filter: "blur(4px)" }, { transform: "none", opacity: 1, filter: "blur(0)" }], { duration: 460, easing: EASE });
    armToast(tt);
    while (toasts.length > 4) dropToast(toasts[toasts.length - 1]);
    return { close: () => dropToast(tt) };
  }
  $("#toasts").addEventListener("pointerenter", () => { toastHover = true; toasts.forEach((tt) => clearTimeout(tt.timer)); });
  $("#toasts").addEventListener("pointerleave", () => { toastHover = false; toasts.forEach(armToast); });
  $("#toasts").addEventListener("focusin", () => { toastHover = true; toasts.forEach((tt) => clearTimeout(tt.timer)); });
  $("#toasts").addEventListener("focusout", () => { toastHover = false; toasts.forEach(armToast); });
  function announce(msg) {
    const a = $("#announcer");
    a.textContent = "";
    requestAnimationFrame(() => { a.textContent = msg; });
  }
