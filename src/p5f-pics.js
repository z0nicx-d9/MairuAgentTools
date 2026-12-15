
  // ---------- pictures on a task ----------
  // A task can carry pictures: their asset ids live in task.images, the files in this artifact's asset store
  // (served at /_blob/<id>). Only people who can edit the artifact get the store, so only they can add or remove.
  const PIC_MAX = 8, PIC_SHOWN = 4;
  const PIC_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  const PIC_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6" cy="6.6" r="1.2" fill="currentColor"/><path d="M2.6 11.6l3.3-3 2.4 2.1 2-1.6 3.1 2.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const pics = { assets: null, busy: new Map() };
  const taskPics = (task) => (Array.isArray(task.images) ? task.images.filter((v) => typeof v === "string" && /^[0-9a-f]{32}$/i.test(v)).slice(0, PIC_MAX) : []);
  const canAttach = () => !!pics.assets && !state.readOnly;
  const PICS_KEY = "todo-list:pic-previews";
  let picPreviews = ls.get(PICS_KEY) !== "off";
  const picInput = $("#picInput");
  let picFor = null;

  function paintPics(node, task) {
    const ids = taskPics(task);
    const busy = pics.busy.get(task.id) || 0;
    let strip = $(".card-pics", node);
    paintPicChip(node, task, ids, busy);
    if ((!ids.length && !busy) || !picPreviews) { if (strip) strip.remove(); return; }
    if (!strip) { strip = el("div", "card-pics"); node.insertBefore(strip, $(".card-foot", node)); }
    const key = ids.join(",") + "|" + busy + "|" + lang;
    if (strip.dataset.key === key) return;
    strip.dataset.key = key;
    const tiles = ids.slice(0, PIC_SHOWN).map((id, i) => {
      const b = el("button", "pic");
      b.type = "button";
      b.setAttribute("aria-label", t("picOpen", i + 1, ids.length));
      const im = Object.assign(document.createElement("img"), { src: "/_blob/" + id, alt: "", loading: "lazy", decoding: "async", draggable: false });
      b.append(im);
      if (i === PIC_SHOWN - 1 && ids.length > PIC_SHOWN) b.append(el("span", "pic-more", "+" + (ids.length - PIC_SHOWN)));
      b.addEventListener("click", (ev) => { ev.stopPropagation(); openTaskPics(task.id, i); });
      return b;
    });
    for (let i = 0; i < busy; i++) { const s = el("span", "pic is-busy"); s.setAttribute("aria-label", t("picUploading")); tiles.push(s); }
    strip.replaceChildren(...tiles);
  }

  // With previews off, a small chip says how many pictures there are and opens them.
  function paintPicChip(node, task, ids, busy) {
    const foot = $(".card-foot", node);
    let b = $(".pic-chip", foot);
    if (picPreviews || (!ids.length && !busy)) { if (b) b.remove(); return; }
    if (!b) {
      b = el("button", "chip pic-chip");
      b.type = "button";
      b.innerHTML = PIC_ICON + "<span></span>";
      b.addEventListener("click", (ev) => { ev.stopPropagation(); openTaskPics(node.dataset.id, 0); });
      foot.insertBefore(b, $(".tag", foot));
    }
    setText(b.lastElementChild, busy ? "…" : String(ids.length));
    b.setAttribute("aria-label", t("picOpen", 1, ids.length));
  }
  const picsBtn = $("#picsBtn");
  picsBtn.setAttribute("aria-checked", String(picPreviews));
  picsBtn.addEventListener("click", () => {
    picPreviews = !picPreviews;
    ls.set(PICS_KEY, picPreviews ? "on" : "off");
    picsBtn.setAttribute("aria-checked", String(picPreviews));
    flip($("#panel-tasks"), () => { for (const [id, node] of cardEls) { const task = state.tasks.get(id); if (task) paintPics(node, task); } });
    announce(t(picPreviews ? "picsOn" : "picsOff"));
  });

  // The lightbox shows a task's pictures the way it shows a run's snapshots.
  function openTaskPics(taskId, i) {
    const task = state.tasks.get(taskId);
    if (!task || !taskPics(task).length) return;
    lb.runId = null;
    lb.taskId = taskId;
    lb.i = Math.max(0, i);
    lb.opener = document.activeElement;
    paintLightbox();
    showLightbox();
  }
  function taskLightbox() {
    const task = state.tasks.get(lb.taskId);
    if (!task) return null;
    return { id: "", title: splitTask(task.text)[0], previews: taskPics(task).map((id) => ({ id, title: "", caption: "", before: "", after: "/_blob/" + id })) };
  }

  // ---------- adding ----------
  function pickPics(taskId) {
    if (!canAttach()) return;
    closeMenu(false);
    picFor = taskId;
    picInput.value = "";
    picInput.click();
  }
  picInput.addEventListener("change", () => { if (picFor) attachPics(picFor, [...picInput.files]); picFor = null; });

  async function attachPics(taskId, files) {
    if (!canAttach() || !state.tasks.get(taskId)) return;
    const imgs = files.filter((f) => PIC_TYPES.includes(f.type));
    if (!imgs.length) { if (files.length) toast(t("toastPicType"), { warn: true }); return; }
    const room = PIC_MAX - taskPics(state.tasks.get(taskId)).length;
    if (room <= 0) { toast(t("toastPicFull", PIC_MAX), { warn: true }); return; }
    const batch = imgs.slice(0, room);
    pics.busy.set(taskId, (pics.busy.get(taskId) || 0) + batch.length);
    render({ animate: false });
    let added = 0;
    for (const f of batch) {
      let id = null;
      try { id = (await pics.assets.upload(f)).id; } catch (e) {
        if (e && e.code === "store_unavailable") { try { id = (await pics.assets.upload(f)).id; } catch (e2) { /* told below */ } }
      }
      pics.busy.set(taskId, Math.max(0, (pics.busy.get(taskId) || 1) - 1));
      // Read the task again: another picture or device may have changed it while this one uploaded.
      // A full list (filled meanwhile by a paste, a drop or another device) can't take it either.
      const task = state.tasks.get(taskId);
      if (id && task && taskPics(task).length < PIC_MAX) {
        const images = [...taskPics(task), id];
        write(taskId, { ...task, images }, "update", { images });
        added++;
      } else if (id) {
        pics.assets.delete(id).catch(() => {});
      }
      render({ animate: false });
    }
    if (!pics.busy.get(taskId)) pics.busy.delete(taskId);
    render({ animate: false });
    if (added) { sfx.play("start"); toast(t("toastPicAdded", added)); }
    if (added < batch.length) toast(t("toastPicFail"), { warn: true });
  }

  // ---------- removing ----------
  // The file stays while the Undo toast is up; once the toast is gone without Undo, the store lets it go.
  function removePic() {
    const task = lb.taskId && state.tasks.get(lb.taskId);
    if (!task || !canAttach()) return;
    const ids = taskPics(task);
    const id = ids[lb.i];
    if (!id) return;
    const images = ids.filter((x) => x !== id);
    write(task.id, { ...task, images }, "update", { images });
    render({ animate: false });
    if (images.length) { lb.i = Math.min(lb.i, images.length - 1); paintLightbox(); } else closeLightbox();
    toast(t("toastPicRemoved"), {
      action: t("undo"),
      onAction: () => {
        const cur = state.tasks.get(task.id);
        const back = cur ? taskPics(cur) : [];
        if (!cur || back.length >= PIC_MAX) { toast(t("toastPicFull", PIC_MAX), { warn: true }); pics.assets.delete(id).catch(() => {}); return; }
        back.splice(Math.min(ids.indexOf(id), back.length), 0, id);
        write(task.id, { ...cur, images: back }, "update", { images: back });
        render({ animate: false });
      },
      onDrop: (acted) => { if (!acted) pics.assets.delete(id).catch(() => {}); },
    });
  }
  $("#lbDel").addEventListener("click", removePic);

  // ---------- paste and drop ----------
  // Paste a picture while a card has focus (or is open), or drop picture files on a card.
  const filesOf = (dt) => (dt ? [...dt.files] : []);
  document.addEventListener("paste", (ev) => {
    if (!canAttach()) return;
    const files = filesOf(ev.clipboardData).filter((f) => PIC_TYPES.includes(f.type));
    if (!files.length) return;
    const a = document.activeElement;
    // A paste into a text field (new task, search, a note) is for that field, not for a card.
    if (a && a.closest && a.closest("input, textarea, [contenteditable]")) return;
    if (askDlg.open) return;
    const card = (a && a.closest && a.closest("#panel-tasks .card:not(.is-agent)")) || $("#panel-tasks .card[data-expanded]:not(.is-agent)");
    if (!card) return;
    ev.preventDefault();
    attachPics(card.dataset.id, files);
  });
  const hasFiles = (ev) => ev.dataTransfer && [...ev.dataTransfer.types].includes("Files");
  let dropOn = null;
  const markDrop = (card) => {
    if (dropOn === card) return;
    if (dropOn) dropOn.classList.remove("is-drop");
    dropOn = card;
    if (card) card.classList.add("is-drop");
  };
  const dropCard = (ev) => ev.target.closest && ev.target.closest("#panel-tasks .card:not(.is-agent)");
  document.addEventListener("dragover", (ev) => {
    if (!hasFiles(ev) || !canAttach()) return;
    const card = dropCard(ev);
    markDrop(card);
    if (card) { ev.preventDefault(); ev.dataTransfer.dropEffect = "copy"; }
  });
  document.addEventListener("dragleave", (ev) => { if (!ev.relatedTarget) markDrop(null); });
  document.addEventListener("drop", (ev) => {
    const card = hasFiles(ev) && canAttach() ? dropCard(ev) : null;
    markDrop(null);
    if (!card) return;
    ev.preventDefault();
    attachPics(card.dataset.id, filesOf(ev.dataTransfer));
  });
