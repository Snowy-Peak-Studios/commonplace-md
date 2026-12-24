// The ```new-tasks block: a box of one-line ideas that a person's agent turns into tasks.
import { captureAttachment, captureAttachmentText, editNewTask, newTaskItems, newTasksBlock, replaceNewTasks } from "../vault.js";
import { icon } from "../icons.js";
import { isLocal } from "../local.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, APP_NAME, app, applyPreviewEdit, canWrite, fillImages, fillMedia, fullPath, h, linkEnv, md, renderHeader, renderPreview, sanitize, save, toast, treeChanged, wroteCommit;

export default {
  fences: ["new-tasks"],
  className: "newtasks",
  css: "new-tasks.css",
  // A ```new-tasks block: a box with its items, rendered like any line; the app adds the Add field, and Edit
  // and Remove on each item. `data-close` is its closing fence's line, where Add puts a new item; each item
  // has its own line and text (`data-line`, `data-item`).
  placeholder(token, { esc, md, env }) {
    const { owner, items, lines } = newTasksBlock(token.content);
    const offset = env.lineOffset ?? 0;
    const close = token.map ? offset + token.map[1] - 1 : -1;
    const said = owner ? `For ${owner} · ${items.length} item${items.length === 1 ? "" : "s"} · Your agent turns them into tasks`
      : "No owner: line, so no agent sorts these";
    const at = (i) => (token.map ? ` data-line="${offset + token.map[0] + 1 + lines[i]}" data-item="${esc(items[i])}"` : "");
    const list = items.length ? items.map((item, i) => `<li${at(i)}><span class="newtasks-text">${md.renderInline(item, env)}</span></li>`).join("")
      : '<li class="muted">Nothing yet.</li>';
    return `<section class="newtasks" aria-label="New tasks" data-owner="${esc(owner)}" data-start="${token.map ? offset + token.map[0] : -1}" data-close="${close}">`
      + `<div class="suggest-head"><span data-icon="todo"></span><strong>New tasks</strong><small class="muted">${esc(said)}</small></div>`
      + `<ul class="newtasks-list">${list}</ul></section>\n`;
  },
  inserts: [
    { id: "new-tasks", group: "Views", label: "New tasks", about: "A box for ideas, one per line, for a person's agent to turn into tasks.", text: "```new-tasks\nowner: Your name\n```", select: "Your name",
      sample: "**New tasks** · sorted by Your name's agent\n\n- Add a reading list\n\n*Add an idea…*" },
  ],
  fill: fillNewTasks,
};

function fillNewTasks(root, f, context) {
  ({ APP_NAME, app, applyPreviewEdit, canWrite, fillImages, fillMedia, fullPath, h, linkEnv, md, renderHeader, renderPreview, sanitize, save, toast, treeChanged, wroteCommit } = ctx = context);
  if (!canWrite(f.repo) || f.locked) return;
  const boxes = [...root.querySelectorAll("section.newtasks")].filter((el) => !el.closest(".embed-page"));
  const boxAt = (n) => [...f.dom.preview.querySelectorAll("section.newtasks")].filter((el) => !el.closest(".embed-page"))[n];
  f.newTaskDrafts ||= new Map();
  context.eachBlock(boxes, (el, n) => {
    const start = Number(el.dataset.start), close = Number(el.dataset.close);
    if (!(start >= 0 && close > start)) return;
    const source = f.text.split("\n").slice(start + 1, close).join("\n");
    const draft = f.newTaskDrafts.get(n) ?? { text: "", mode: "add", source };
    f.newTaskDrafts.set(n, draft);
    if (draft.mode === "add") draft.source = source;
    const focus = () => boxAt(n)?.querySelector(".newtasks-add textarea")?.focus();
    const begin = (mode, index = -1) => {
      if (f.imageUpload) return toast("Wait for the upload to finish.", "info");
      if (draft.text.trim()) return toast("Add or clear your current draft before editing another item.", "info");
      Object.assign(draft, { mode, source, index, text: mode === "list"
        ? newTasksBlock(source).items.map((item) => "- " + item).join("\n") : newTasksBlock(source).items[index] });
      draft.initial = draft.text;
      renderPreview();
      focus();
    };
    for (const [index, li] of [...el.querySelectorAll(".newtasks-list li[data-line]")].entries()) {
      const line = Number(li.dataset.line), was = li.dataset.item;
      li.append(h("span", { class: "newtasks-tools" },
        h("button", { class: "icon-btn", type: "button", title: "Change this task", "aria-label": "Change this task", onclick: () => begin("item", index) }, icon("edit")),
        h("button", { class: "icon-btn", type: "button", title: "Take this task out", "aria-label": "Take this task out", onclick: () => {
          if (app.saving || f.imageUpload) return toast("Wait for the current save or upload to finish.", "info");
          applyPreviewEdit(f, editNewTask(f.text, line, was, ""));
        } }, icon("x"))));
    }
    const input = h("textarea", { class: "input", rows: 4, placeholder: "Write ideas here, one per line. Bullets are optional.",
      "aria-label": draft.mode === "add" ? "New tasks" : draft.mode === "list" ? "Edit new tasks" : "Change this task",
      oninput: () => { draft.text = input.value; },
    }, draft.text);
    const reset = () => {
      if (f.imageUpload) return toast("Wait for the upload to finish.", "info");
      f.newTaskDrafts.delete(n);
      renderPreview();
      focus();
    };
    const attachments = h("div", { class: "newtasks-attachments" });
    const status = h("p", { class: "newtasks-hint", role: "status" });
    const paintAttachments = () => {
      const links = (draft.files ?? []).filter((file) => input.value.includes(file.link)).map((file) => file.link);
      attachments.innerHTML = sanitize(md.renderInline(links.join(" "), linkEnv(f.repo, f.path)));
      fillImages(attachments, f.repo, f.path);
      fillMedia(attachments, f.repo);
      status.textContent = draft.upload ? "Uploading attachment…" : draft.error || "";
      status.setAttribute("role", draft.error ? "alert" : "status");
    };
    const upload = async (file, at = input.selectionStart) => {
      if (!file || app.file !== f || !canWrite(f.repo)) return;
      if (app.saving || f.imageUpload) return toast("Wait for the current save or upload to finish.", "info");
      if (!isLocal(f.repo) && navigator.onLine === false) {
        draft.error = "Connect to GitHub before adding an attachment. Your text is kept.";
        draft.failed = file;
        renderPreview();
        return;
      }
      draft.upload = true;
      draft.error = "";
      f.imageUpload = { at: 0, capture: true };
      for (const control of form.querySelectorAll("textarea, button, input")) control.disabled = true;
      paintAttachments();
      renderHeader();
      try {
        const tree = app.trees.get(f.repo.id);
        const attachment = captureAttachment(file, f.path, f.repo.attachments, tree?.files.keys() ?? []);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const saved = await ctx.gh.writeBytes(f.repo, fullPath(f.repo, attachment.path), bytes, `Add ${attachment.path} from ${APP_NAME}`);
        wroteCommit(f.repo, saved);
        treeChanged(f.repo, attachment.path, saved.sha);
        const inserted = captureAttachmentText(draft.text, at, attachment.link);
        draft.text = inserted.text;
        (draft.files ||= []).push(attachment);
        draft.failed = null;
      } catch (e) {
        draft.error = `Attachment not added: ${e.message} Your text is kept. Retry or choose another file.`;
        draft.failed = file;
      } finally {
        draft.upload = false;
        f.imageUpload = null;
        renderHeader();
        if (app.file === f) { renderPreview(); focus(); }
      }
    };
    let attachmentAt = input.value.length;
    const picker = h("input", { type: "file", hidden: true, "aria-label": "Choose an attachment", onchange: () => {
      const file = picker.files[0];
      picker.value = "";
      upload(file, attachmentAt);
    } });
    input.addEventListener("paste", (event) => {
      const transfer = event.clipboardData;
      const file = transfer?.files?.[0] || [...(transfer?.items ?? [])].find((item) => item.kind === "file")?.getAsFile();
      if (!file) return;
      event.preventDefault();
      upload(file);
    });
    input.addEventListener("input", paintAttachments);

    /** Add saves the note at once, by the normal Save: if it fails, the ideas stay in the list as an unsaved change. */
    const saveAdded = async () => {
      const field = document.activeElement;
      await save();
      // Combining with a newer version draws the note again, and the box it was typed in is gone.
      if (app.file === f && field && !field.isConnected && document.activeElement === document.body) focus();
    };
    const form = h("form", { class: "note-add newtasks-add", onsubmit: (e) => {
      e.preventDefault();
      if (app.file !== f || !canWrite(f.repo)) return;
      if (app.saving || f.imageUpload) return toast("Wait for the current save or upload to finish.", "info");
      const entered = newTaskItems(input.value);
      if (draft.mode === "add" && !entered.length) return;
      const current = f.text.split("\n").slice(start + 1, close).join("\n");
      if (current !== draft.source) return toast("The list changed. Your text is kept; reopen the list before applying it.", "error");
      const items = newTasksBlock(current).items;
      if (draft.mode === "add") items.push(...entered);
      else if (draft.mode === "list") items.splice(0, items.length, ...entered);
      else items.splice(draft.index, 1, ...entered);
      const next = replaceNewTasks(f.text, start, close, current, items);
      if (next == null) {
        return toast("Close the New tasks block in Edit before changing its list.", "error");
      }
      f.newTaskDrafts.delete(n);
      const changed = applyPreviewEdit(f, next);
      if (!changed) renderPreview();
      focus();
      if (changed && draft.mode === "add") saveAdded();
    } }, input, picker, attachments, status, h("p", { class: "newtasks-hint" }, draft.mode === "add" ? "One idea per line. Add saves the note at once." : "One idea per line. Keep your changes, then Save the note."),
    h("div", { class: "newtasks-actions" },
      h("button", { class: "btn small", type: "submit" }, icon(draft.mode === "add" ? "plus" : "check"), draft.mode === "add" ? "Add" : "Keep changes"),
      h("button", { class: "btn small ghost", type: "button", onclick: () => { attachmentAt = input.selectionStart; picker.click(); } }, icon("image"), "Attach file"),
      draft.failed ? h("button", { class: "btn small ghost", type: "button", onclick: () => upload(draft.failed) }, "Retry attachment") : null,
      draft.mode === "add" ? h("button", { class: "btn small ghost", type: "button", onclick: () => begin("list") }, "Edit list") : null,
      h("button", { class: "btn small ghost", type: "button", onclick: reset }, draft.mode === "add" ? "Clear" : "Cancel")));
    if (draft.mode === "list") el.querySelector(".newtasks-list").hidden = true;
    if (draft.upload) for (const control of form.querySelectorAll("textarea, button, input")) control.disabled = true;
    paintAttachments();
    el.append(form);
  });
}
