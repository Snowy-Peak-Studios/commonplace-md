// The app: routing, the sidebar, one view per kind of file, saving, drafts, dialogs and settings.

import { DOMPurify, yamlLoad } from "../vendor/vendor.js";
import { GitHub, GitHubError, newTokenUrl, blobSha, isGarbled, withMark, withSafeText } from "./github.js";
import { LocalSource, withLocal, isLocal, canPickFolder, isBrave, fetchExample, emptyVault, EXAMPLE_VAULTS, hasWorkLoop, withoutWorkLoop, packedFiles, readZip, restoredSettings, nameFromZip, ZIP_LIMITS } from "./local.js";
import { Mirror, UnsentError, unreachable } from "./mirror.js";
import { mergeLines, mergeNotes } from "./merge.js";
import {
  LinkIndex, localOnlyRoot, pictureTarget, findWikilinks, findNavBlock, isImagePath, imageAttachment, isMediaPath, isMediaFile, mediaKind,
  mediaType, mediaAttachment, MEDIA_ACCEPT, isPdfFile, PDF_ACCEPT, captureAttachment, imageInsertion, IMAGE_ACCEPT, defaultNote, fillTemplate, withWritingRoom, writingStart, isoDate,
  splitFrontMatter, titleProblem, foldersOf, folderProblem, HIDDEN_CHARS, leadsOut, plainFolder, sameText, toLf, inboxCandidates, isInboxPath, ownInboxPath, isTaskPath, MARKER, parseMarker, mergeMarker,
  reposToCheck, repoKey, CUSTOM_KINDS, ESTIMATE_UNITS, taskSetup, setupIn, taskSetupJson, taskSetupProblem, isSetupTask,
  withProps, linkName, fieldValue, newTaskProps, taskFieldGroups, withReviewer, suggestTasks, riceScore, claimedTasks, waitingTasks,
  waitingReady, taskState, claimTask, setProps, taskAreas, PRIORITIES, parentTarget, fieldProp, linkTarget,
  isDoneStatus, isFinishedStatus, lacksResult, withDecision, finishedTaskStatus, subtasksOf, parentProblem, findTask, sprints, sprintChoices, nextSprint,
  sprintTasks, sprintTime, sprintCapacity, sprintBacklogPlan, workSprintProps, workAssigneeProps, githubFileUrl, assetList, assetOptions,
  taskAssets, assetConflicts, occupies, boardLanes, boardLaneEdits, sprintSuggestions, taskCommitLinks, linkList,
  relationFields, taskRelations, blockedTasks, hasBlock, withBlocks, SPRINT_BLOCKS, relativeLink, githubFileLink, sharedFile, sharedHash, sharedUrl, LOCAL_ONLY,
  localOnlyLinks, questionTasks, taskAnswer, findMentions, mentionsOf, vaultPeople, vaultAgents, vaultGroups, addComment, commentReply,
  blockContents, SEEN_MENTIONS, sortMentions, withSeenMentions, mentionTaskIds, pickSprint, NOTE_SECTIONS, fenceLanguage,
  withTaskLayout, assigneeOptions, foldName, assignmentTasks, reviewTasks, reviewDoneProps, taskReview, reviewPictures,
  sortAssignments, withSeenAssignments, SEEN_ASSIGNMENTS, ASSIGNMENT_ID, SEEN_RESOLVED, shownSeen, resolveAllSeen,
  keptResolved, noteTags, tagKey, noteRating, withRating, RATING_MAX, tagCounts, findNotes, findParams, findHref,
  backlogTasks, backlogParams, backlogHref, taskIds, taskIdsByPath, taskIdMatch, agentWorks } from "./vault.js";
import { createMarkdown, renderNote, TOP_TASKS_COUNT, TOP_TASKS_FIELDS, attentionOptions, pixelArt } from "./markdown.js";
import { createEditor, createCommentEditor, setEditorText, createMergeView, languageFor, hasLanguage, colourCode, formatEditor, editorLineTop, editorLineAt, editorCursorTo, editorPads, setEditorPads } from "./editor.js";
import { ALIGN_MODES, alignMode, anchorPoints, lineAt, yOfLine, readingPoints, scrollFor, slideFor, padToLines, clearPads } from "./align.js";
import { parseCsv, serializeCsv } from "./csv.js";
import { parseBase, candidatePaths, runView, usesFileMtime, noteProps, carryProps, reviveDates } from "./bases.js";
import { store, readDrafts, packDrafts, upgradeRepo, withOwnFolder, moveIntoFolder, sameRepo, samePlace, joinRepos, upgradeInboxOverview, artFor, keepArt, readArt, keptTaskFields, keepTaskFields, pruneTaskFields } from "./store.js";
import { icon, fillIcons } from "./icons.js";
import { createPrintView, clearPrintView } from "./print.js";
import { exportPdf } from "./pdf-export.js";
import { readHtmlPage, missesText } from "./html-page.js";
import { noteCopy, saveNoteCopy } from "./note-export.js";
import { aiTimeSamples, aiTimeEstimate, aiTimeLabel, aiMinutes } from "./ai-time.js";
import { isPaused, isPausedStatus, canPause, pauseEdits, pauseClears, pausedMinutes, epicPaused, PAUSED } from "./task-pause.js";
import { excerpt, findWords } from "./search.js";
import { linkMover } from "./move.js";
import { BLOCKS, BLOCK_CLASSES, BLOCK_STYLESHEETS } from "./blocks/index.js";
import { loadTaskHistory, historyValue, storedTaskHistory, mergeTaskHistory, hasOwnTaskHistory, lastEntry, agentSign, agoText } from "./task-history.js";
import { FORMAT_ACTIONS } from "./formatting.js";
import { FONT_CHOICES, upgradeFonts, fontStack, fontInstalled, LINE_LENGTH, readLineLength, NOTE_WIDTH, readNoteWidth } from "./fonts.js";
import { readVaultFolders, cleanFolderName, folderNameProblem, addFolder, renameFolder, removeFolder, moveVault, forgetVaults, groupVaults, FOLDER_NAME_LENGTH } from "./vault-folders.js";
import { ownPicture, readPicture, keepPicture, forgetPicture, shownAs } from "./own-art.js";
import { APP_COLOURS, appColoursFor, keepAppColours, applyAppColours, pageIsDark } from "./app-colours.js";
import { CODE_COLOURS, codeColoursId, applyCodeColours as putCodeColours } from "./code-colours.js";
import { INSERTS, INSERT_GROUPS, filterInserts, insertSample, insertion } from "./inserts.js";
import { focusIn, followFocus, placeOf, putBack, toPlace } from "./keep-focus.js";
import { keepStill } from "./keep-still.js";
import { SETTINGS_TABS, settingsTab, tabForKey } from "./settings-tabs.js";
import { createBanners } from "./banner.js";
import { HELP_TOPICS, SOURCE_URL, helpFile, helpTopic, helpHref, helpLink, helpAsset, helpSlug, helpMarkdown, loadHelp } from "./help.js";

// ================================================================
// Helpers
// ================================================================

// Each block's own stylesheet (src/blocks/*.css), linked after the shared ones in src/styles/ and before src/print.css.
// The app starts once they are in (or failed), so a block never shows without its look.
const blockStylesLoaded = (() => {
  const print = document.querySelector('link[href="src/print.css"]');
  return Promise.all(BLOCK_STYLESHEETS.map((href) => new Promise((done) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: done, onerror: done });
    if (print) print.before(link); else document.head.append(link);
  })));
})();

const APP_NAME = "Commonplace.md";

// ---- which version: released (the main branch) or in development (the dev branch, served under dev/) ----

/** This is the development version, served under dev/ beside the released one, on the same origin. */
const DEV_BUILD = /\/dev\/(index\.html)?$/.test(location.pathname);
/**
 * The download to try it out, opened from the disk: its build packs the example notes into a script. It opens
 * them as a vault in this browser and never talks to GitHub (its page allows no network at all).
 */
const DOWNLOAD = !!packedFiles();
const SETUP_URL = "https://github.com/Snowy-Peak-Studios/commonplace-md/blob/main/docs/getting-started.md#set-it-up-with-github";
/** The name in the tab's title: the development version says so. Commit messages keep APP_NAME. */
const SHOWN_APP = DEV_BUILD ? `${APP_NAME} (dev)` : APP_NAME;
/** The address of the released (`dev` false) or development version, at the same page. */
const versionHref = (dev) =>
  new URL(DEV_BUILD ? (dev ? "./" : "../") : (dev ? "dev/" : "./"), location.href).pathname + location.hash;
/** Set in this tab just before the released version sends it on to the development one. */
const TO_DEV = "commonplace:to-dev";
/** Opens the released or the development version at the same note; this device keeps opening that one. */
function switchVersion(dev) {
  store.set("version", dev ? "dev" : "main");
  if (dev !== DEV_BUILD) location.assign(versionHref(dev));
}

// ---- the fonts notes are read and edited in: this device's choice (Settings › Look › Fonts) ----

const fontPrefs = () => upgradeFonts(store.get("fonts"));
/** Puts this device's fonts on the page (tokens.css --read-font and --edit-font); a note's text never changes. */
function applyFonts(prefs = fontPrefs()) {
  const root = document.documentElement.style;
  root.setProperty("--read-font", fontStack(prefs.read));
  root.setProperty("--edit-font", fontStack(prefs.edit));
  app.file?.editor?.requestMeasure?.();
}

// ---- the colours code is shown in on this device (Settings › Look › Code colours) ----

const codeColours = () => codeColoursId(store.get("codeColours", "app"));
/** Puts this device's code colours on the page (src/code-colours.js; preview.css and editor.css use them). */
function applyCodeColours(id = codeColours()) {
  putCodeColours(document.documentElement, id);
}

// ---- how wide a note is on this device (Settings › Look › Note width) ----

/**
 * "full": a note uses the whole width beside the side list (the default); "column": the old column in the middle;
 * "custom": a column as wide as the person set it (store key "noteWidthCustom", in pixels; src/fonts.js).
 */
const noteWidth = () => { const w = store.get("noteWidth", "full"); return w === "column" || w === "custom" ? w : "full"; };
const customNoteWidth = () => readNoteWidth(store.get("noteWidthCustom", NOTE_WIDTH.usual));
/**
 * Puts this device's note width on the page (document.css: html.note-column keeps the middle column, html.note-custom
 * a column --note-w wide; base-files.css keeps base files wider), and on the handle at a note's edge.
 */
function applyNoteWidth(width = noteWidth(), px = customNoteWidth()) {
  const root = document.documentElement;
  root.classList.toggle("note-column", width === "column");
  root.classList.toggle("note-custom", width === "custom");
  if (width === "custom") root.style.setProperty("--note-w", `${px}px`);
  else root.style.removeProperty("--note-w");
  app.file?.editor?.requestMeasure?.();
  showNoteWidthValue(app.file);
}

// ---- which of the app's own pictures show, for the person signed in on this device (Settings › Look › Art) ----

/** The GitHub login this device is signed in with, whose art choice is used; "" with no token. */
const artLogin = () => store.get("user")?.login || "";
/**
 * Puts the signed-in person's art choice on the page (sidebar.css: html.art-strip-hide hides the night strip;
 * document.css: html.art-loading-plain shows only the words while a note loads; page.css: html.art-scenes-hide leaves
 * the words of an empty screen without its scene). Nothing saved: all show.
 */
function applyArt(art = artFor(artLogin())) {
  const root = document.documentElement;
  root.classList.toggle("art-strip-hide", art.strip === "hide");
  root.classList.toggle("art-loading-plain", art.loading === "plain");
  root.classList.toggle("art-scenes-hide", art.scenes === "hide");
  for (const name of OWN_ART) applyOwnArt(name, art[name] === "own");
}

/** The pictures someone can choose their own for (src/own-art.js). */
const OWN_ART = ["strip", "loading"];
/** What is on the page now, or being read for it: `login` whose picture (null: none), `url` its address, `turn` the last change. */
const ownShown = Object.fromEntries(OWN_ART.map((name) => [name, { login: null, url: "", turn: 0 }]));
/** Puts the person's own picture on the page, or takes it off. When none is kept here (any more), the app's own shows. */
async function applyOwnArt(name, on, again = false) {
  const root = document.documentElement, login = artLogin(), now = ownShown[name];
  if (on && now.login === login && !again) return;
  root.classList.toggle(`art-${name}-own`, on);
  const turn = ++now.turn;
  const props = [`--own-${name}`, `--own-${name}-as`, `--own-${name}-w`, `--own-${name}-h`];
  const clear = () => { for (const p of props) root.style.removeProperty(p); if (now.url) URL.revokeObjectURL(now.url); now.url = ""; };
  if (!on) { now.login = null; return clear(); }
  if (now.login !== login) clear(); // never someone else's, not even for a moment
  now.login = login;
  const picture = await ownPicture(login, name);
  if (now.turn !== turn) return; // changed again meanwhile
  clear();
  if (!picture) { now.login = null; root.classList.remove(`art-${name}-own`); return; }
  now.url = URL.createObjectURL(picture.blob);
  const as = shownAs(name, picture.w, picture.h);
  [`url("${now.url}")`, as.sharp ? "pixelated" : "auto", as.w && `${as.w}px`, `${as.h}px`].forEach((v, i) => { if (v) root.style.setProperty(props[i], v); });
}

/** Puts the signed-in person's colour scheme on the page (src/app-colours.js); diagrams are drawn again in its light or dark. */
function applyColours(id = appColoursFor(artLogin())) {
  const dark = pageIsDark();
  applyAppColours(id);
  if (pageIsDark() !== dark) redrawDiagrams();
}
const redrawDiagrams = () => { if ($(".mermaid-diagram")) redrawNote(); };

// ---- how long a note's lines of text are in Read mode on this device (Settings › Look › Line length) ----

const lineLength = () => readLineLength(store.get("lineLength", LINE_LENGTH.usual));
/** Puts this device's line length on the page (preview.css: html.line-limit stops a note's text at --line-length). */
function applyLineLength(chars = lineLength()) {
  const root = document.documentElement;
  root.classList.toggle("line-limit", chars > 0);
  if (chars > 0) root.style.setProperty("--line-length", `${chars}ch`);
  else root.style.removeProperty("--line-length");
}

const $ = (sel, root = document) => root.querySelector(sel);

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false && c !== ""));
  return el;
}

/** replaceChildren, skipping null, false and "" (which replaceChildren would print as text). */
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((c) => c != null && c !== false && c !== ""));

const debounce = (fn, ms) => {
  let id;
  return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); };
};

let toastTimer;
/** A short message at the bottom; `type` is "info", "ok" or "error". */
function toast(message, type = "info", ms = 3200) {
  const el = $("#toast");
  fill(el, icon(type === "ok" ? "success" : type === "error" ? "warning" : "info"), h("span", {}, message));
  el.className = `show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), type === "error" ? Math.max(ms, 6000) : ms);
}

/**
 * A note's HTML, safe to show: a note may come from someone else, so besides scripts it also loses what could change or
 * cover the app: style code, forms and their fields (a task's checkbox stays), dialogs and pop-ups, ids the app uses,
 * and inline styles that place things or fetch pictures. The words inside stay. preview.css keeps the rest in its page.
 */
const sanitize = (html) => DOMPurify.sanitize(html, {
  ADD_ATTR: ["open"],
  FORBID_TAGS: ["style", "form", "button", "select", "option", "optgroup", "datalist", "textarea", "fieldset", "dialog"],
  FORBID_ATTR: ["popover", "popovertarget", "popovertargetaction", "command", "commandfor", "autofocus", "for", "overflow", "data-waits", "data-later", "data-stand-in"],
});
// Text, boxes, columns, page breaks and the colours of drawings; not position, transform, z-index or pictures.
const NOTE_STYLES = new RegExp("^(color|background-color|opacity|text-(align|transform|indent|anchor|decoration.*)|vertical-align|white-space.*|line-height"
  + "|letter-spacing|font-.*|list-style-(type|position)|(min-|max-)?(width|height)|float|clear|display|flex-.*|(row-|column-)?gap|column-(count|width)"
  + "|(align|justify)-.*|grid-template-columns|break-(before|after|inside)|(border|padding)-(?!image).*|margin-.*|fill.*|stroke.*|stop-.*)$");
/** Values that fetch something, hide what they are, or pull a box out over its neighbours; url(#id) is a drawing's own. */
const badStyle = (name, value) => /url\((?!["']?#)|image|gradient|attr\(|\\|var\((?!\s*--[\w-]+\s*\))/i.test(value)
  || (name.startsWith("margin") && !value.trim().split(/\s+/).every((part) => /^(auto|[\d.]+[a-z%]*|var\(--[\w-]+\))$/i.test(part)));
const styleReader = document.createElement("i").style; // on no page, so nothing it reads is applied or fetched
/** The inline styles a note may have, out of the ones it gives. */
function noteStyle(text) {
  styleReader.cssText = text;
  const kept = new Map();
  for (const long of styleReader) {
    if (!NOTE_STYLES.test(long)) continue;
    // `border-left: 1px solid var(--line)` has its value in a short name only.
    const [a, b] = long.split("-");
    const name = [long, `${a}-${b}`, `${a}-radius`, a].find((x) => styleReader.getPropertyValue(x));
    const value = name && styleReader.getPropertyValue(name);
    if (value && !badStyle(name, value)) kept.set(name, value);
  }
  return [...kept].map(([name, value]) => `${name}: ${value};`).join(" ");
}
/** Ids of parts the app makes only when needed, so they may not be on the page yet when a note is read. */
const APP_IDS = /^(print-note|title-menu|insert-list|note-copy-format|note-width-range|font-names|rel-task-list|repo-owners|owner-tokens|local-.*|welcome-.*|side-.*|settings-.*|board-edit-.*|help-.*|tf-.*|tfgroup-.*)$/;
DOMPurify.addHook("uponSanitizeElement", (node, data) => {
  if (data.tagName === "input" && node.getAttribute("type")?.toLowerCase() !== "checkbox") node.remove();
});
DOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
  if (data.attrName === "style") {
    data.attrValue = noteStyle(data.attrValue);
    data.keepAttr = data.attrValue !== "";
  } else if (data.attrName === "id") {
    const own = document.getElementById(data.attrValue);
    if (APP_IDS.test(data.attrValue) || (own && !own.closest(".preview"))) data.keepAttr = false;
  } else if (/^(fill|stroke|filter|mask|clip-path|marker.*)$/.test(data.attrName) && badStyle(data.attrName, data.attrValue)) data.keepAttr = false;
});
const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
const dirName = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const shownName = (path) => baseName(path).replace(/\.md$/i, "");
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const isPhone = () => !matchMedia("(min-width: 861px)").matches;
const isWide = () => matchMedia("(min-width: 1180px)").matches;

const TEXT_KINDS = { md: "md", markdown: "md", csv: "csv", tsv: "csv", base: "base", pdf: "pdf", html: "html", htm: "html" };
// Files that aren't text: offered as a download. Anything else opens as text (and turns out binary if it holds a NUL).
const BINARY = new RegExp("\\.(zip|7z|rar|gz|tgz|bz2|xz|tar|jar|apk|dmg|iso|msi|exe|dll|so|dylib|bin|wasm|class|pyc"
  + "|mp3|m4a|aac|flac|wav|ogg|opus|mid|mp4|m4v|mov|webm|mkv|avi|wmv|ttf|otf|woff2?|eot"
  + "|doc|docx|xls|xlsx|xlsm|ppt|pptx|odt|ods|odp|epub|psd|ai|sketch|fig|xcf|kra|blend|fbx|glb|ico|sqlite|db|pck)$", "i");
function kindOf(path) {
  if (isImagePath(path)) return "image";
  if (isMediaPath(path)) return "media";
  if (BINARY.test(path)) return "binary";
  return TEXT_KINDS[(/\.(\w+)$/.exec(path)?.[1] || "").toLowerCase()] || "text";
}
function iconFor(path) {
  const kind = kindOf(path);
  if (isCode(kind)) return hasLanguage(path) ? "code" : "file";
  return { md: "file", csv: "table", base: "table", image: "image", pdf: "file" }[kind] || "blank";
}
/** Files whose source is edited as text with colours: any text file, and an HTML page. */
const isCode = (kind) => kind === "text" || kind === "html";
/** Files the app shows but never edits. */
const viewOnly = (kind) => kind === "image" || kind === "media" || kind === "binary" || kind === "pdf" || kind === "base";

function emptyState(iconName, title, text, ...actions) {
  return h("div", { class: "empty" }, icon(iconName, "big"), h("h2", {}, title), text ? h("p", {}, text) : null, ...actions);
}

/** A small moving picture, only for show: its strip and size are in page.css (.scene-<name>). */
const scene = (name) => h("div", { class: `scene scene-${name}`, "aria-hidden": "true" });

/** A place with nothing to show: a scene, what it means and what to do next, in real text. Settings › Look › Art can hide the scene. */
function sceneState(name, title, text, ...actions) {
  return h("div", { class: "scene-state" }, scene(name), h("p", { class: "scene-title" }, title), h("p", { class: "scene-text" }, text), ...actions);
}

const skeleton = () => h("div", { class: "skeleton", role: "status", "aria-live": "polite" },
  h("div", { class: "loading-cabin", "aria-hidden": "true" }), h("span", { class: "loading-label" }, "Loading…"));

// ================================================================
// Dialogs (instead of the browser's prompt and confirm)
// ================================================================

/**
 * Opens a modal, named by its title for screen readers. Each button is { label, kind, icon, value, onclick }; an
 * `onclick` returning false keeps the dialog open. While an `onclick` works, the answers and buttons are locked and the
 * dialog stays open, so nothing is done twice or left half way. With `canLeave`, Cancel and Escape still close it, until
 * the work calls `work.hold()`, which is false when they did already; `work.open()` says whether the dialog is still
 * there. When the work ends, `ready` sets the buttons as the answers allow. `problem`, from `problemLine()`, stays in
 * sight beside the buttons. Resolves with the chosen button's value (null when dismissed).
 */
function modal({ title, text, body = [], wide = false, cls = "", problem = null, buttons, onOpen, ready = null }) {
  return new Promise((resolve) => {
    const dlg = h("dialog", { class: `modal${wide ? " wide" : ""}${cls ? ` ${cls}` : ""}`, "aria-label": title }); // not by an id, which a note's own HTML can use too
    let result = null, locked = null, held = false; // locked: what a button's work turned off, while it runs
    const foot = h("div", { class: "modal-foot" });
    const lock = (controls) => { for (const x of controls) if (!x.disabled) { x.disabled = true; locked.push(x); } };
    const work = {
      open: () => dlg.open,
      hold: () => {
        if (!dlg.open) return false;
        held = true;
        if (locked) lock(foot.querySelectorAll("button"));
        return true;
      },
    };
    const run = async (b, el) => {
      const at = dlg.contains(document.activeElement) && document.activeElement.matches("input, select, textarea") ? document.activeElement : el; // Enter in a field
      const doing = b.onclick(work); // at once: a file picker opens only from the press itself
      // An answer that's wrong is told at once: nothing to lock, and the focus stays.
      const early = typeof doing?.then !== "function" ? { said: doing }
        : await Promise.race([doing.then((said) => ({ said })), Promise.resolve().then(() => {}).then(() => {}).then(() => null)]);
      if (early) { held = false; return early.said; }
      held ||= !b.canLeave;
      locked = [];
      lock([...dlg.querySelectorAll(".modal-body :is(input, select, textarea, button)"), ...els.filter((x, i) => buttons[i].onclick || (held && !buttons[i].spacer))]);
      dlg.focus(); // what had it can't have it now
      try { return await doing; } finally {
        for (const x of locked) x.disabled = false;
        locked = null;
        held = false;
        ready?.();
        if (dlg.open && (document.activeElement === dlg || !dlg.contains(document.activeElement)))
          (at.disabled ? dlg.querySelector(".modal-body :is(input, select):enabled") ?? dlg : at).focus();
      }
    };
    const els = buttons.map((b) => {
      if (b.spacer) return foot.appendChild(h("span", { class: "spacer" }));
      const el = h("button", {
        type: "button",
        class: `btn ${b.kind || ""}`,
        onclick: async () => {
          if (locked && (held || b.onclick)) return;
          if (b.onclick) {
            const r = await run(b, el);
            if (r === false) return;
            result = r === undefined ? b.value ?? true : r;
          } else result = b.value ?? null;
          dlg.close();
        },
      }, b.icon ? icon(b.icon) : null, b.label);
      foot.append(el);
      return el;
    });
    dlg.append(h("div", { class: "modal-body" }, h("h2", {}, title), text ? h("p", {}, text) : null, ...body), ...(problem ? [problem] : []), foot);
    dlg.tabIndex = -1;
    keepOpen(dlg, () => held);
    if (problem) dlg.addEventListener("input", () => clearProblem(problem));
    // The browser gives the focus back to what opened the dialog; when the note was drawn again meanwhile, that is gone.
    const preview = document.activeElement?.closest(".preview"), place = preview && document.activeElement !== preview ? placeOf(preview, document.activeElement) : null;
    dlg.addEventListener("close", () => {
      dlg.remove();
      if (place && preview.isConnected && document.activeElement === document.body) toPlace(preview, place);
      resolve(result);
    });
    document.body.append(dlg);
    dlg.showModal();
    onOpen?.({ dlg, buttons: els });
  });
}

/** What stops a dialog's main button, in red, or what it's doing (`busy`). It takes no room while it's empty. */
const problemLine = () => h("p", { class: "modal-problem bad", role: "alert" });
const sayProblem = (line, text, busy = false) => {
  line.classList.toggle("bad", !busy);
  line.setAttribute("role", busy ? "status" : "alert"); // progress doesn't interrupt a screen reader
  line.textContent = text;
};
/** An answer changed: what was wrong may not be any more. What the dialog is doing stays. */
const clearProblem = (line) => { if (line.classList.contains("bad")) line.textContent = ""; };

/** Escape doesn't close the dialog while `held()`. */
function keepOpen(dlg, held) {
  dlg.addEventListener("cancel", (e) => { if (held()) e.preventDefault(); });
  dlg.addEventListener("keydown", (e) => { if (e.key === "Escape" && held()) e.preventDefault(); }); // Chrome closes it on a second Esc all the same
}

const confirmDialog = (title, text, okLabel, danger = false) => modal({
  title, text,
  buttons: [{ label: "Cancel", value: false }, { label: okLabel, kind: danger ? "danger" : "primary", value: true }],
}).then(Boolean);

// ================================================================
// State
// ================================================================

const md = createMarkdown();

const app = {
  token: store.get("token", ""),
  repos: store.get("repos") || [],
  trees: new Map(), // repo id -> { files: Map(path -> sha), index, truncated, version }
  repo: null,
  file: null, // { repo, path, kind, sha, saved, text, dirty, editor, csv, dom }; saved is as read, text has plain line endings like the editor
  mode: store.get("mode", "read"),
  openFolders: new Set(store.get("openFolders", [])),
  nav: 0,
  saving: false,
  pageTitle: "",
  access: new Map(), // repo id -> whether this token's user can save there
};

/** False only when GitHub said this person can read the repo but not change it. */
const canWrite = (repo = app.repo) => app.access.get(repo?.id) !== false;
/** Whether an open file's text can be changed: not in one that isn't UTF-8, whose letters a save would damage. */
const canEdit = (f) => canWrite(f?.repo ?? app.repo) && !f?.locked;

async function loadAccess(repo) {
  if (app.access.has(repo.id)) return;
  try {
    const info = await gh.repo(repo);
    app.access.set(repo.id, info.permissions ? !!info.permissions.push : true);
  } catch { /* unknown: let saving say what's wrong */ }
}
/**
 * This device's tokens for other owners, beside the main token: { owner in lower case: { token, login } }.
 * A fine-grained token opens one owner's repos, so a personal account's vault and an organization's each
 * need their own; the GitHub client picks the one for each repo's owner.
 */
const ownerTokens = () => store.get("tokens", {}) || {};
const tokenMap = () => Object.fromEntries(Object.entries(ownerTokens()).map(([o, t]) => [o, t.token]));
/** The account actually used by a source; local vaults have no GitHub identity. */
const loginFor = (repo) => isLocal(repo) ? "" : ownerTokens()[String(repo?.owner || "").toLowerCase()]?.login ?? store.get("user")?.login ?? "";
/** The local vaults' files (`src/local.js`): `gh` sends every call about a local vault there, never to GitHub. */
const local = new LocalSource();
/** Each GitHub vault's copy on this device (`src/mirror.js`): its reads and saves go through it. */
const mirror = new Mirror();
const client = (token, tokens = {}) => withSafeText(withLocal(new GitHub(token, tokens), local, mirror));
mirror.onChange = (r) => {
  const tree = app.trees.get(r.id);
  if (tree) {
    const prefix = r.folder ? r.folder.replace(/\/+$/, "") + "/" : "";
    tree.changed = new Set([...mirror.changedPaths(r)].filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length)));
    if (!mirror.info(r).offline) tree.offline = false;
  }
  if (app.repo?.id === r.id) { renderHeader(); renderTree(); }
};
/** Where a GitHub vault's file stands in its copy: "waiting", "conflict", "gone", "changed" or "". */
const copyStatus = (repo, path) => (repo && !isLocal(repo) ? mirror.status(repo, fullPath(repo, path)) : "");
const COPY_BADGE = {
  waiting: ["Waiting to upload", "Saved on this device; it goes to GitHub when the connection is back."],
  conflict: ["Changed on GitHub too", "Saved on this device while the note changed on GitHub too. The line above the note compares them."],
  gone: ["Deleted on GitHub", "Saved on this device while the note was deleted or moved on GitHub. The line above the note can save it as a new note."],
  changed: ["Not on GitHub", "Changed on this device (by another tool or agent), not on GitHub. Upload sends it; the app never overwrites it."],
};
/** A file changed here and not saved to GitHub can be uploaded with Save (as Upload), even with no unsaved changes; also a picture or a PDF. */
const uploadable = (f) => !!f && ["changed", "waiting", "gone"].includes(copyStatus(f.repo, f.path));
let gh = client(app.token, tokenMap());
/** Whether the app can open a repo: one on GitHub needs a token, a local vault doesn't. */
const usable = (repo = app.repo) => !!app.token || isLocal(repo);
/** Where a repo's notes are saved, for the messages: GitHub, or this device. */
const savedOn = (repo = app.repo) => (isLocal(repo) ? "this device" : "GitHub");

// Older settings: vault mode also put new notes in Notes/. Those are the repo's own fields now.
if (app.repos.some((r) => upgradeRepo(r) !== r)) {
  app.repos = app.repos.map(upgradeRepo);
  store.set("repos", app.repos);
}

/** The list of vaults as this tab last read or stored it: what differs in the storage now is another tab's doing. */
let knownRepos = structuredClone(app.repos);

/** Vaults whose files are read again when they open next, although one was being read when its settings changed. */
const staleTrees = new Set();

/** Takes a joined list. An unchanged vault stays the same object; a changed one is read again when it opens. */
function takeRepos(list, had = app.repos) {
  const next = list.map((r) => had.find((x) => x.id === r.id && sameRepo(x, r)) ?? r);
  const changed = app.repos.filter((r) => !next.includes(r)).map((r) => r.id);
  const added = next.filter((r) => mirror.deleted.has(r.id) && !app.repos.some((x) => x.id === r.id)).map((r) => r.id);
  for (const id of changed) staleTrees.add(id);
  forgetTrees(changed);
  app.repos = next;
  pruneTaskFields(next);
  keepAgain(added);
}

/** These vaults are kept on this device again after their notes were deleted: added or connected anew, or not deleted after all. */
function keepAgain(ids = [...mirror.deleted.keys()]) {
  for (const id of ids) {
    mirror.wanted(id, true);
    staleTrees.add(id);
  }
  forgetTrees(ids); // a list read without the copy doesn't know what the copy has
  if (readingVault() && ids.includes(app.repo.id)) loadTree(app.repo, true).catch(() => {});
}

/** Reads what other tabs did to the list of vaults meanwhile. */
function syncRepos() {
  const stored = store.get("repos");
  if (!Array.isArray(stored)) return;
  const list = joinRepos(knownRepos, app.repos, stored);
  // The vault being read keeps its object while its files are the same ones, so the open note stays as it is.
  const reading = app.file?.repo ?? app.repo;
  const i = list.findIndex((r) => r.id === reading?.id);
  if (i >= 0 && app.repos.includes(reading) && list[i] !== reading && samePlace(list[i], reading)) {
    for (const k of Object.keys(reading)) delete reading[k];
    list[i] = Object.assign(reading, list[i]);
  }
  takeRepos(list);
  knownRepos = structuredClone(stored.filter((r) => typeof r?.id === "string")); // app.repos can hold the stored objects, and change them
}

/**
 * Keeps a changed list of vaults, with what other tabs did to it meanwhile. `from`: the list it was made from, when
 * that isn't the one this tab last read. Resolves to whether the browser could store it.
 */
function keepRepos(repos, from = knownRepos) {
  const stored = store.get("repos");
  const next = joinRepos(from, repos, Array.isArray(stored) ? stored : from);
  const kept = store.set("repos", next);
  takeRepos(next, [...repos, ...app.repos]);
  if (kept) knownRepos = structuredClone(next);
  const gone = from.filter((r) => !next.some((x) => x.id === r.id)).map((r) => r.id), places = vaultFolders();
  if (kept && gone.some((id) => Object.hasOwn(places.of, id))) store.set("vaultFolders", forgetVaults(places, gone));
  redrawVaultFolders();
  return kept;
}

const fullPath = (repo, path) => (repo.folder ? `${repo.folder.replace(/\/+$/, "")}/${path}` : path);

function hrefFor(repo, path = "", heading = null) {
  const segs = [repo.id, ...path.split("/").filter(Boolean)].map(encodeURIComponent);
  return "#/" + segs.join("/") + (heading ? "?h=" + encodeURIComponent(heading) : "");
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const q = raw.indexOf("?");
  const parts = (q >= 0 ? raw.slice(0, q) : raw).split("/").filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
  return { parts, heading: params.get("h"), params };
}

const linkEnv = (repo, fromPath, depth = 0) => {
  const tree = app.trees.get(repo.id);
  return {
    fromPath,
    depth,
    resolve: (target) => tree?.index.resolve(target, fromPath) ?? null,
    href: (path, heading) => hrefFor(repo, path, heading),
  };
};

// ================================================================
// The sidebar: shortcuts, recent files, the tree, search
// ================================================================

// Goes up whenever a tree's files change, so work done for an older tree (base views) is done again.
let treeVersion = 0;
let textSearchRun = 0;
const SEARCHABLE_TEXT = /\.(md|markdown|txt|csv|tsv|base|json|ya?ml|canvas)$/i;

async function loadTree(repo, force = false, { readOnly = false, current = () => true } = {}) {
  if (!readOnly && !force && app.trees.has(repo.id)) return app.trees.get(repo.id);
  if (!readOnly) mirror.wanted(repo.id);
  // The branch's latest commit first, so the tree is that commit's and newer ones can be told apart later.
  let head = null;
  try { head = await gh.headSha(repo); } catch { /* the tree still loads by the branch's name */ }
  if (!current()) throw new Error("The source selection changed.");
  const data = await gh.tree(repo, head?.sha || repo.branch, { readOnly, current });
  const prefix = repo.folder ? repo.folder.replace(/\/+$/, "") + "/" : "";
  const files = new Map();
  for (const e of data.tree) {
    if (e.type !== "blob" || !e.path.startsWith(prefix)) continue;
    const rel = e.path.slice(prefix.length);
    if (rel.split("/").some((seg) => seg.startsWith("."))) continue; // dot-folders and files: .git, .trash, .gitkeep
    files.set(rel, e.sha);
  }
  const tree = {
    files, index: new LinkIndex([...files.keys()]), truncated: data.truncated, version: ++treeVersion,
    head: head?.sha || null, etag: head?.etag || null, newer: false,
    // From the copy on this device (src/mirror.js): opened with no connection, and the files changed here.
    offline: !!data.offline, syncedAt: data.syncedAt ?? null,
    changed: new Set([...(data.changed || [])].filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length))),
  };
  if (!readOnly) { app.trees.set(repo.id, tree); findOwnInbox(repo, tree); }
  return tree;
}

/** The path from the vault's folder, for one that still starts with that folder ("Wiki/Home.md"); "" for any other. */
function pathInFolder(repo, tree, path) {
  const prefix = repo.folder ? `${repo.folder}/` : "";
  const inside = prefix && path.startsWith(prefix) ? path.slice(prefix.length) : "";
  return inside && !tree.files.has(path) && tree.files.has(inside) ? inside : "";
}

/** Vaults already said to wait for their own folder, so it's said once. */
const saidOutside = new Set();

/** Vaults being opened: a second page asked for meanwhile waits too, so none opens by a path that is about to change. */
const openingTrees = new Map();

/** The files of the vault to open. */
function openTree(repo) {
  if (openingTrees.has(repo)) return openingTrees.get(repo);
  if (repo.local !== "folder" || app.trees.has(repo.id)) return loadTree(repo);
  const load = openFolderTree(repo).finally(() => openingTrees.delete(repo));
  openingTrees.set(repo, load);
  return load;
}

/**
 * The files of a vault in a folder on this device. A folder on this device opened before the app read its own .commonplace.json is
 * corrected first: a repo's clone whose notes are in a folder gets that folder, or its tasks aren't known as tasks.
 */
async function openFolderTree(repo) {
  const tree = await loadTree(repo);
  if (repo.folder) { // a tab that still had the old paths can have kept a draft by one
    moveIntoFolder(repo.id, repo.folder, { keys: store.keys(), moves: (p) => !!pathInFolder(repo, tree, p) });
    return tree;
  }
  const own = await local.ownSettings(repo);
  // Not under an open note, whose path is the old one; and another tab may have changed the vault meanwhile.
  if (!own?.folder || app.file?.repo === repo || repo.folder || !app.repos.includes(repo)) return tree;
  const { repo: next, outside } = withOwnFolder(repo, own, { files: [...tree.files.keys()], keys: store.keys() });
  if (!next) {
    if (!saidOutside.has(repo.id)) toast(`${repo.label}: its ${MARKER} says the notes are in ${own.folder}, but ${inWords(outside)} ${outside.length > 1 ? "are" : "is"} outside it. Save or discard drafts there, or change the page in Settings, then reload.`, "info", 12000);
    saidOutside.add(repo.id);
    return tree;
  }
  Object.assign(repo, next);
  if (keepRepos(app.repos) && store.get("repos")?.find((r) => r.id === repo.id)?.folder === repo.folder) { // drafts move only with the vault
    moveIntoFolder(repo.id, repo.folder, { keys: store.keys() });
    for (const dir of [...app.openFolders]) if (dir.startsWith(`${repo.folder}/`)) app.openFolders.add(dir.slice(repo.folder.length + 1));
    store.set("openFolders", [...app.openFolders]);
  }
  app.trees.delete(repo.id);
  setups.delete(repo.id);
  toast(`${repo.label} shows its ${repo.folder} folder now, as its ${MARKER} says.`, "ok", 6000);
  return loadTree(repo);
}

// ---- newer notes on GitHub ----

const CHECK_EVERY = 3 * 60 * 1000;
let checking = false;

/** Asks GitHub whether the open repo's branch has commits this tree doesn't, and shows the nudge if so. */
async function checkForNewer() {
  const repo = app.repo;
  const tree = repo && app.trees.get(repo.id);
  if (!tree?.head || checking || document.hidden || !app.token) return;
  checking = true;
  try {
    const { sha, etag } = await gh.headSha(repo, tree.etag);
    if (app.trees.get(repo.id) !== tree || !sha) return;
    tree.etag = etag;
    tree.newer = sha !== tree.head;
    renderNudge();
  } catch { /* offline or refused: ask again later */ } finally {
    checking = false;
  }
}

/** Tries the saves that wait again: a connection that was only weak never tells the browser it's back. */
function uploadWaiting() {
  for (const r of app.repos) {
    if (isLocal(r) || !app.trees.has(r.id)) continue;
    if ([...mirror.changedPaths(r)].some((p) => mirror.status(r, p) === "waiting")) mirror.flush(r).catch(() => {});
  }
}

/** A save of ours moved the branch on: the tree is still up to date when ours was the only new commit. */
function wroteCommit(repo, res) {
  const tree = app.trees.get(repo.id);
  if (tree?.head && res?.commit && res.parent === tree.head) tree.head = res.commit;
}

function renderNudge() {
  const tree = app.repo && app.trees.get(app.repo.id);
  $("#nudge").hidden = !tree?.newer;
}

/** Reads the repo again from GitHub, asking first, once, when the open note has text that would be lost. */
async function reloadFromGitHub() {
  if (app.file?.imageUpload) return toast("Wait for the upload to finish.", "info");
  const lost = [
    app.file?.dirty && "your unsaved changes to this note",
    hasCaptureDraft(app.file) && "the text in the New tasks box that isn't added yet",
    hasCommentDraft(app.file) && "your comment that isn't posted yet",
  ].filter(Boolean);
  const text = `This will be lost: ${new Intl.ListFormat("en").format(lost)}.`;
  if (lost.length && !(await confirmDialog(isLocal(app.repo) ? "Reload the notes?" : "Reload from GitHub?", text, "Reload", true))) return;
  if (app.file) dropDraft(app.file);
  if (app.repo) {
    app.trees.delete(app.repo.id);
    setups.delete(app.repo.id);
  }
  closeFile();
  app.repo = null;
  $("#nudge").hidden = true;
  route();
}

/** The Inbox button's page: the signed-in person's own inbox once it's found, else the repo's Inbox page. */
const inboxOf = (repo) => (repo && app.trees.get(repo.id)?.ownInbox) || repo?.inbox || "";

/**
 * Finds the signed-in person's own inbox (its `github` property is their login) among the repo's Inbox
 * page and the notes in its inboxes folder, reading only those few (cached by sha, like the bases' notes).
 * It runs in the background: the Inbox button and shortcut switch to it when it's found.
 */
async function findOwnInbox(repo, tree) {
  const login = loginFor(repo);
  const paths = inboxCandidates([...tree.files.keys()], repo.inbox, repo.inboxes || "");
  if (!login || !paths.some((p) => p !== repo.inbox)) return;
  try {
    const own = ownInboxPath(await baseNotes(repo, tree, paths), login, repo.inbox);
    if (app.trees.get(repo.id) !== tree || own === (tree.ownInbox || repo.inbox)) return;
    tree.ownInbox = own;
    if (app.repo === repo) { renderShortcuts(); renderHeader(); }
  } catch { /* the repo's Inbox page stays */ }
}

function treeChanged(repo, path, sha) {
  const tree = app.trees.get(repo.id);
  if (!tree) return;
  const isNew = !tree.files.has(path);
  tree.files.set(path, sha);
  tree.version = ++treeVersion;
  if (isNew) {
    tree.index = new LinkIndex([...tree.files.keys()]);
    renderTree();
  }
}

/** A text with the searched words marked, as parts for `h()`. */
function marked(text, words) {
  const parts = [];
  let from = 0;
  for (const [start, end] of findWords(text, words)) {
    parts.push(text.slice(from, start), h("mark", {}, text.slice(start, end)));
    from = end;
  }
  return parts.length ? [...parts, text.slice(from)].filter(Boolean) : [text];
}

/** A page in the file list. `words` are the searched ones, to mark in its name and in `sub`, the line under it. */
const fileRow = (repo, path, iconName = iconFor(path), label = shownName(path), sub = null, dot = "", words = []) => {
  const wait = !dot && COPY_BADGE[copyStatus(repo, path)]?.[0];
  const id = sideTaskIds(repo)?.get(path);
  return h("a", { class: "row file", href: hrefFor(repo, path), "data-path": path, "data-repo": repo.id, title: dot ? `${path}: ${dot}` : wait ? `${path}: ${wait}` : path },
    icon(iconName), h("span", { class: "name" }, id ? sideTaskId(id, words) : null, marked(label, words), sub ? h("small", {}, marked(sub, words)) : null),
    dot ? h("span", { class: "inbox-dot", role: "img", "aria-label": dot }) : null,
    wait ? h("span", { class: "wait-dot", role: "img", "aria-label": wait }) : null);
};

// ---- task IDs in the file list ----

// The space after the ID is inside its span, so a screen reader reads the ID and the name as two words.
// A search finds an ID by its start only, so only that is marked.
const sideTaskId = (id, words = []) => {
  const hit = words.length === 1 && taskIdMatch(id, words[0]) ? words[0].length : 0;
  return h("span", { class: "task-id", "data-id": id }, hit ? h("mark", {}, id.slice(0, hit)) : null, `${id.slice(hit)} `);
};
const sideIdMaps = new WeakMap();
const sideIdWaits = new WeakSet();

/**
 * Each task's ID by path for the file list (`taskIdsByPath`), from the task notes' properties that the task links and
 * boxes read too (`taskNotes`: once per tree version, cached by blob sha). Null until they're in: the list is drawn at
 * once, and the IDs are added when they arrive (`paintSideTaskIds`). Only the open repo's tasks.
 */
function sideTaskIds(repo) {
  if (!repo || repo !== app.repo || !app.trees.has(repo.id)) return null;
  const setup = taskSetupOf(repo);
  if (!setup) {
    const load = loadTaskSetup(repo);
    if (!sideIdWaits.has(load)) { sideIdWaits.add(load); load.then(() => paintSideTaskIds(repo)); }
    return null;
  }
  const entry = taskNotes(repo, setup);
  if (entry.load && !sideIdWaits.has(entry.load)) {
    sideIdWaits.add(entry.load);
    // A failed read paints nothing, so it isn't tried again until the list is drawn again.
    entry.load.then(() => { if (entry.notes) paintSideTaskIds(repo); });
  }
  if (!entry.notes) return null;
  if (!sideIdMaps.has(entry.notes)) sideIdMaps.set(entry.notes, taskIdsByPath(taskIds(entry.notes)));
  return sideIdMaps.get(entry.notes);
}

/** Once the task IDs are in, each row gets its ID in place; a search runs again when they changed, as an ID may match now. */
let matchedIds = null;
function paintSideTaskIds(repo) {
  if (app.repo !== repo) return;
  const ids = sideTaskIds(repo);
  if (!ids) return;
  const same = (a, b) => a === b || (!!a && !!b && a.size === b.size && [...a].every(([p, id]) => b.get(p) === id));
  if ($("#filter").value.trim() && !same(ids, matchedIds)) return renderTree();
  for (const row of document.querySelectorAll("#side a.row.file")) {
    if (row.dataset.repo !== repo.id) continue;
    const id = ids.get(row.dataset.path) ?? "";
    const tag = row.querySelector(":scope > .name > .task-id");
    if ((tag?.dataset.id ?? "") === id) continue;
    tag?.remove();
    if (id) row.querySelector(":scope > .name")?.prepend(sideTaskId(id));
  }
}

// ---- the Inbox dot: something in your own inbox needs you ----

const INBOX_DOT_SAID = "Something needs you";

/**
 * Whether the signed-in person's own inbox (its `github` is their login) has something waiting, as its
 * ```needs-attention blocks would show it: a question with no answer yet, or a mention with no reply under
 * it that isn't marked seen. It runs in the background, once per tree version, and reuses the box's look-ups
 * (the notes are read once, then cached by sha). The dot follows `tree.attention`.
 */
async function checkInboxDot(repo) {
  const tree = app.trees.get(repo.id);
  const inbox = inboxOf(repo);
  const login = loginFor(repo);
  if (!tree || !usable(repo) || (!isLocal(repo) && !login) || !inbox || !tree.files.has(inbox)) return;
  const key = `${tree.version}:${inbox}:${login}`;
  if (tree.attentionKey === key) return;
  tree.attentionKey = key;
  let waits = false;
  try {
    const [note] = await baseNotes(repo, tree, [inbox]);
    if (isLocal(repo) ? !!String(note.props.owner ?? "").trim() : String(note.props.github ?? "").trim().replace(/^@/, "").toLowerCase() === login.toLowerCase()) {
      for (const b of await inboxAttention(repo, tree, inbox)) {
        if (isLocal(repo) && foldName(b.owner) !== foldName(note.props.owner)) continue;
        if (b.show.includes("reviews") && (b.owner || b.login)
          && (await loadReviews(repo, b.owner, b.login, b.reviewStatuses)).length) waits = true;
        if (!waits && b.show.includes("questions") && b.owner && [...tree.files.keys()].some(isTaskPath)
          && (await loadQuestions(repo, b.owner, b.login)).some((t) => !t.answer)) waits = true;
        if (!waits && b.show.includes("assignments") && (b.owner || b.login)
          && sortAssignments(await loadAssignments(repo, b.owner, b.login), note.props[SEEN_ASSIGNMENTS]).open.length) waits = true;
        if (!waits && b.show.includes("mentions") && b.login
          && sortMentions((await loadMentions(repo, b.login)).found, note.props[SEEN_MENTIONS]).open.length) waits = true;
        if (waits) break;
      }
    }
  } catch { /* no dot when the notes can't be read */ }
  if (app.trees.get(repo.id) !== tree || tree.attentionKey !== key || !!tree.attention === waits) return;
  tree.attention = waits;
  if (app.repo === repo) { paintInboxDot(); renderShortcuts(); }
}

/** The options of each ```needs-attention block in the inbox, read once per version of it (cached by sha). */
async function inboxAttention(repo, tree, inbox) {
  const cache = baseCache("attentionBlocks", repo);
  const sha = tree.files.get(inbox);
  if (!Object.hasOwn(cache, sha)) {
    const text = (await readNotes(repo, tree, [inbox])).get(inbox);
    if (text == null) return [];
    for (const k of Object.keys(cache)) delete cache[k];
    cache[sha] = blockContents(text, "needs-attention").map(attentionOptions);
    keepBaseCache("attentionBlocks", repo, (k) => k === sha);
  }
  return cache[sha];
}

/** The header's Inbox button shows the dot, on the desktop and the phone. */
function paintInboxDot() {
  const btn = $("#inbox-btn");
  const on = !!(app.repo && app.trees.get(app.repo.id)?.attention);
  btn.classList.toggle("has-dot", on);
  btn.title = on ? `Inbox: ${INBOX_DOT_SAID.toLowerCase()}` : "Inbox";
  btn.setAttribute("aria-label", btn.title);
}

function rememberRecent(repo, path) {
  const list = store.get("recent", []).filter((r) => !(r.repo === repo.id && r.path === path));
  list.unshift({ repo: repo.id, path });
  store.set("recent", list.slice(0, 20));
}

function renderShortcuts() {
  const host = $("#shortcuts");
  const repo = app.repo;
  const tree = repo && app.trees.get(repo.id);
  if (!tree) return fill(host);
  const fixed = [];
  const overview = overviewPrefs();
  const dashboard = app.repos.find((r) => r.id === overview.repo && r.local === "browser");
  if (overview.enabled && dashboard) fixed.push(fileRow(dashboard, overview.path, "inbox", "All inboxes"));
  const inbox = inboxOf(repo);
  if (inbox && tree.files.has(inbox)) fixed.push(fileRow(repo, inbox, "inbox", "Inbox", null, tree.attention ? INBOX_DOT_SAID : ""));
  if (repo.home && tree.files.has(repo.home) && repo.home !== inbox) fixed.push(fileRow(repo, repo.home, "home"));
  const skip = new Set([inbox, repo.home]);
  const recent = store.get("recent", [])
    .filter((r) => r.repo === repo.id && tree.files.has(r.path) && !skip.has(r.path)).slice(0, 5);
  fill(host, ...fixed,
    recent.length ? h("div", { class: "side-label" }, "Recent") : null,
    ...recent.map((r) => fileRow(repo, r.path)));
  markActive();
}

function renderTree() {
  const run = ++textSearchRun;
  const host = $("#tree");
  const repo = app.repo;
  const tree = repo && app.trees.get(repo.id);
  if (!tree) return fill(host);
  const q = $("#filter").value.trim().toLowerCase();
  document.body.classList.toggle("filtering", !!q);
  const shared = q && githubFileLink($("#filter").value); // a pasted GitHub link: that file, here or in another vault
  if (shared) return fill(host, h("div", { class: "side-label" }, "Shared link"),
    h("a", { class: "row file", href: sharedHash(shared.url), title: shared.url }, icon("link"), h("span", { class: "name" }, `Open ${shownName(shared.rest)}`)));
  if (q) return renderMatches(host, repo, tree, q, run);

  const root = { dirs: new Map(), files: [], count: 0 };
  for (const path of tree.files.keys()) {
    let node = root;
    node.count++;
    for (const seg of path.split("/").slice(0, -1)) {
      if (!node.dirs.has(seg)) node.dirs.set(seg, { dirs: new Map(), files: [], count: 0 });
      node = node.dirs.get(seg);
      node.count++;
    }
    node.files.push(path);
  }
  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  const build = (node, prefix) => [
    ...[...node.dirs.keys()].sort(byName).map((name) => {
      const folder = prefix + name;
      const sub = node.dirs.get(name);
      const el = h("details", { class: "folder", "data-folder": folder, open: app.openFolders.has(folder) },
        h("summary", { class: "row" }, icon("chevron", "chev"), icon("folder"), h("span", { class: "name" }, name),
          h("span", { class: "count" }, String(sub.count))),
        h("div", { class: "children" }, build(sub, folder + "/")));
      el.addEventListener("toggle", () => {
        el.open ? app.openFolders.add(folder) : app.openFolders.delete(folder);
        store.set("openFolders", [...app.openFolders]);
      });
      return el;
    }),
    ...node.files.sort((a, b) => byName(baseName(a), baseName(b))).map((path) => fileRow(repo, path)),
  ];
  fill(host, ...build(root, ""));
  if (tree.truncated) host.prepend(h("p", { class: "side-empty" }, "GitHub sent only part of the file list."));
  markActive();
}

function renderMatches(host, repo, tree, q, run) {
  // A task's ID counts as part of its name: the whole ID first, then IDs and names that start with what's typed.
  const ids = matchedIds = sideTaskIds(repo);
  const idHit = (p) => taskIdMatch(ids?.get(p), q);
  const score = (p) => {
    const name = baseName(p).toLowerCase();
    const hit = idHit(p);
    return hit === 2 ? -1 : hit || name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2;
  };
  const byId = (a, b) => (idHit(a) && idHit(b) ? ids.get(b).localeCompare(ids.get(a), undefined, { numeric: true }) : !!idHit(b) - !!idHit(a));
  const nameMatches = [...tree.files.keys()].filter((p) => p.toLowerCase().includes(q) || idHit(p))
    .sort((a, b) => score(a) - score(b) || byId(a, b) || a.localeCompare(b));
  const namePaths = new Set(nameMatches);
  const matches = nameMatches.slice(0, 100);
  const status = h("div", { class: "side-empty search-progress", role: "status", "aria-live": "polite" }, "Searching page text…");
  const results = h("div", { class: "search-results" });
  // What goes away when neither a name nor a text matches: the lantern then stands alone.
  const parts = [h("div", { class: "side-label" }, "Page names"),
    matches.length ? null : h("p", { class: "side-empty" }, "No page names match."),
    h("div", { class: "side-label" }, "Page text")];
  fill(host,
    parts[0],
    ...matches.map((path) => fileRow(repo, path, iconFor(path), shownName(path), dirName(path) || null, "", [q])),
    parts[1],
    parts[2],
    status,
    results,
  );
  fillIcons(host);
  markActive();
  searchText(repo, tree, q, namePaths, status, results, run, () => {
    for (const part of parts) if (part) part.hidden = true;
    fill(status, sceneState("lantern", "Nothing found.", "Try another word."));
  });
}

async function searchText(repo, tree, query, namePaths, status, host, run, nothing) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const candidates = [...tree.files].filter(([path]) => SEARCHABLE_TEXT.test(path) && !namePaths.has(path));
  const matches = [];
  const show = () => {
    fill(host, ...matches.map(({ path, line }) => fileRow(repo, path, iconFor(path), shownName(path), line, "", words)));
    markActive();
  };
  let next = 0;
  let done = 0;
  let failed = 0;
  const worker = async () => {
    while (run === textSearchRun) {
      const at = next++;
      if (at >= candidates.length || matches.length >= 100) return;
      const [path, sha] = candidates[at];
      try {
        // Saved edits waiting on this device are newer than their tree SHA; other blobs are pinned to
        // the open tree, so searches never fall back to GitHub's default-branch index.
        const text = tree.changed.has(path)
          ? (await gh.readText(repo, fullPath(repo, path))).text
          : await gh.readBlobText(repo, sha);
        const lower = text.toLowerCase();
        if (matches.length < 100 && words.every((word) => lower.includes(word))) {
          const line = excerpt(text, words);
          if (line) matches.push({ path, line });
        }
      } catch { failed++; }
      done++;
      if (done % 20 === 0 && run === textSearchRun) {
        status.textContent = `Searching page text… ${done} of ${candidates.length}`;
        show();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, candidates.length) }, worker));
  if (run !== textSearchRun) return;
  show();
  if (!matches.length && !failed && !namePaths.size) return nothing();
  status.textContent = matches.length ? `${matches.length}${matches.length === 100 ? "+" : ""} matching page${matches.length === 1 ? "" : "s"}`
    : failed ? `No matches found; ${failed} page${failed === 1 ? " could" : "s could"} not be read.` : "No text matches.";
}

function markActive(path = app.file?.path) {
  for (const a of document.querySelectorAll("#side a.file")) a.classList.toggle("active", a.dataset.path === path);
  if (!path || $("#filter").value.trim()) return;
  const segs = path.split("/");
  for (let i = 1; i < segs.length; i++) {
    const el = document.querySelector(`#tree details[data-folder="${CSS.escape(segs.slice(0, i).join("/"))}"]`);
    if (el && !el.open) el.open = true;
  }
  document.querySelector("#tree a.file.active")?.scrollIntoView({ block: "nearest" });
}

/** The folders the vaults are in, in the list at the top of the files (src/vault-folders.js). */
const vaultFolders = () => readVaultFolders(store.get("vaultFolders"));

/** Settings › Vault folders follows a change made elsewhere: another tab, or a vault that was found. */
const redrawVaultFolders = () => $("#main .vault-folders")?.dispatchEvent(new Event("redraw"));

/** The list of vaults: those without a folder, then each folder with its own. An empty folder shows in Settings only. */
function renderRepoPicker() {
  const option = (r) => h("option", { value: r.id, selected: r.id === app.repo?.id }, isLocal(r) ? `${r.label} · on this device` : r.label);
  const { loose, folders } = groupVaults(app.repos, vaultFolders());
  fill($("#repo-select"), ...loose.map(option), ...folders.filter((f) => f.repos.length).map((f) => h("optgroup", { label: f.name }, ...f.repos.map(option))));
  if (app.repo && !app.repos.some((r) => r.id === app.repo.id)) $("#repo-select").selectedIndex = -1; // removed in another tab
}

function renderWho() {
  const u = store.get("user");
  applyArt(); // each person keeps their own art and colours
  applyColours();
  fill($("#who"), 
    u?.avatar ? h("img", { src: u.avatar, alt: "" }) : h("span", { class: "avatar" }),
    h("span", {}, u?.login || "Not connected"));
}

async function refreshUser() {
  try {
    const u = await gh.user();
    const before = store.get("user")?.login;
    store.set("user", { login: u.login, avatar: u.avatar_url ? `${u.avatar_url}${u.avatar_url.includes("?") ? "&" : "?"}s=64` : "" });
    renderWho();
    const tree = app.repo && app.trees.get(app.repo.id);
    if (tree && u.login !== before) { findOwnInbox(app.repo, tree); checkInboxDot(app.repo); }
  } catch { /* shown in Settings when it matters */ }
}

function closeSideOnPhone() {
  if (isPhone()) closeSide();
}
/** Closes the file list that lies over the page; the focus goes from it to the button that opens it. */
function closeSide() {
  if (isPhone() && $("#side").contains(document.activeElement)) $("#menu-btn").focus();
  document.body.classList.remove("side-open");
}

// ================================================================
// The toolbar
// ================================================================

/** The page above a note: the one its `parent` property links to, when that page exists. */
function parentPath(f) {
  if (f?.kind !== "md") return null;
  const target = parentTarget(f.text);
  const up = target && app.trees.get(f.repo.id)?.index.resolve(target, f.path);
  return up && up !== f.path ? up : null;
}

function renderHeader() {
  const f = app.file;
  const reload = $("#reload-btn");
  reload.hidden = !app.repo || !usable();
  reload.title = isLocal(app.repo) ? "Reload: read the notes on this device again" : "Reload from GitHub";
  reload.setAttribute("aria-label", reload.title);
  $("#more-reload").hidden = reload.hidden;
  $("#more-reload").title = reload.title;
  renderLocalNote();
  renderNudge();
  const up = parentPath(f);
  const upBtn = $("#up-btn");
  upBtn.hidden = !up;
  upBtn.title = up ? `Up to ${shownName(up)}` : "Up";
  upBtn.setAttribute("aria-label", upBtn.title);
  $("#inbox-btn").hidden = !inboxOf(app.repo) || !usable();
  $("#inbox-btn").classList.toggle("on", !!f && f.path === inboxOf(app.repo));
  paintInboxDot();
  if (app.repo) checkInboxDot(app.repo);
  const title = $("#title");
  const writable = canWrite();
  $("#new-btn").hidden = !writable;
  $("#export-note-btn").hidden = f?.kind !== "md";
  $("#banner-btn").hidden = f?.kind !== "md" || !canEdit(f);
  $("#move-note-btn").hidden = !writable || f?.kind !== "md";
  $("#side-new").hidden = !writable;
  $("#side-new-folder").hidden = !writable;
  if (f) {
    const dir = dirName(f.path);
    fill(title, dir ? h("span", { class: "crumbs" }, dir.split("/").join(" / ") + " /") : null,
      h("span", { class: "name" }, shownName(f.path)), f.dirty ? h("span", { class: "dirty", title: "Not saved yet" }) : null,
      writable ? null : h("span", { class: "badge", title: "You can read this repo but not change it" }, "Read only"),
      writable && f.locked ? h("span", { class: "badge locked-badge", title: "This file isn't saved as UTF-8, so changing it here would damage some of its letters" }, "Read only") : null,
      COPY_BADGE[copyStatus(f.repo, f.path)]
        ? h("span", { class: "badge", title: COPY_BADGE[copyStatus(f.repo, f.path)][1] }, COPY_BADGE[copyStatus(f.repo, f.path)][0])
        : null);
    title.title = `${f.path}\nRight-click to copy its link or path`;
  } else {
    fill(title, h("span", { class: "name" }, app.pageTitle));
    title.title = "";
  }
  const modes = f?.kind === "html" ? [["read", "Read"], ["edit", canEdit(f) ? "Edit" : "Source"]] : f?.kind === "md" ? [["read", "Read"], ["edit", "Edit"]] : f?.kind === "csv" ? [["table", "Table"], ["file", "Text"]] : null;
  const seg = $("#mode");
  seg.hidden = !modes || (!canEdit(f) && f.kind !== "html");
  if (modes) {
    [...seg.children].forEach((b, i) => {
      fill(b, icon(modes[i][1] === "Source" ? "code" : modes[i][0]), h("span", { class: "label" }, modes[i][1]));
      const on = (f.kind === "html" ? inEdit(f) : app.mode === "edit") === (i === 1);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      b.title = modes[i][1];
    });
  }
  // Editing controls stay in their own row, without taking room from the title.
  $("#edit-tools").hidden = !(f?.kind === "md" && f.editor && app.mode === "edit" && canEdit(f));
  const image = $("#image-btn");
  image.disabled = !!f?.imageUpload;
  const formatControls = [...$("#edit-tools").querySelectorAll("button, select")].filter((b) => !b.disabled);
  if (!formatControls.some((b) => b.tabIndex === 0) && formatControls.length) formatControls[0].tabIndex = 0;

  image.classList.toggle("busy", !!f?.imageUpload);
  fill(image, icon(f?.imageUpload ? "spinner" : "image"), h("span", { class: "label" }, f?.imageUpload ? "Uploading…" : "Add media"));
  image.title = f?.imageUpload ? "Uploading the file…" : "Add an image, audio, video or a PDF at the cursor";
  const save = $("#save-btn");
  save.hidden = !f || !writable || ((f.locked || viewOnly(f.kind)) && !uploadable(f));
  save.disabled = !(f?.dirty || uploadable(f)) || app.saving || !!f?.imageUpload;
  save.classList.toggle("busy", app.saving);
  const [ic, label] = app.saving ? ["spinner", "Saving"] : f?.dirty ? ["upload", "Save"] : uploadable(f) ? ["upload", "Upload"] : ["check", "Saved"];
  fill(save, icon(ic), h("span", { class: "label" }, label));
  save.title = label; // a phone shows the icon only
  document.title = f ? `${f.dirty ? "• " : ""}${shownName(f.path)} · ${SHOWN_APP}` : app.pageTitle ? `${app.pageTitle} · ${SHOWN_APP}` : SHOWN_APP;
}

// ================================================================
// Routing
// ================================================================

/**
 * How many of this app's pages lie behind the current one in the tab's history. Each history entry
 * keeps its number in `history.state`, so it survives a reload; a new entry is the last one + 1. The
 * browser's own `history.length` can't tell this app's pages from other sites', or back from forward.
 */
let navDepth = 0;
let navTop = 0;
let navSeen = false;
function trackHistory() {
  const n = history.state?.navDepth;
  if (Number.isInteger(n) && n >= 0) {
    navDepth = n;
    // Only the current entry's saved bound is needed after reload. Older entries may describe a discarded branch.
    if (!navSeen) navTop = Number.isInteger(history.state?.navTop) ? Math.max(n, history.state.navTop) : n;
    else navTop = Math.max(navTop, n);
  } else {
    navDepth = navSeen ? navDepth + 1 : 0;
    navTop = navDepth; // a new page discards the browser's forward branch
  }
  try { history.replaceState({ ...(history.state ?? {}), navDepth, navTop }, ""); } catch { /* navigation still works for the entries known in this view */ }
  navSeen = true;
  $("#back-btn").hidden = navDepth === 0;
  $("#forward-btn").disabled = $("#more-forward").disabled = navDepth >= navTop;
}

/** Goes to `href` in place of the current page (no new history entry), keeping its place in the history. */
function redirect(href) {
  try { history.replaceState({ ...(history.state ?? {}), navDepth, navTop }, "", href); } catch { return void location.replace(href); }
  return route();
}

/** Back to the page before, or the start page when this app has none behind it. */
function goBack() {
  if (navDepth > 0) history.back();
  else location.hash = "#/";
}

/** Set while the history is moved back to where it was, so that move doesn't route again. */
let skipRoute = false;
/** Set while the unsaved-changes question is open. */
let askingLeave = false;

/** Whether a vault's page is on screen or loading: one of its files, Find or Backlog. */
function readingVault() {
  const page = parseHash().parts[0];
  return !!app.repo && (page === app.repo.id || page === "find" || page === "backlog");
}

/** These repos' files are read again when they open next. Not the vault being read now: its page needs its list. */
function forgetTrees(ids = [...app.trees.keys()]) {
  const reading = readingVault() ? app.repo.id : null;
  for (const id of ids) if (id !== reading) app.trees.delete(id);
}

async function route() {
  // Only for this move: when it's refused or goes elsewhere, the note opens like any other later.
  const made = app.newNote;
  app.newNote = null;
  if (skipRoute) {
    skipRoute = false;
    trackHistory();
    return;
  }
  const depthBefore = navDepth;
  trackHistory();
  if (!(await mayLeave(depthBefore))) return;
  flushDraft();
  closeSideOnPhone();
  const { parts, heading, params } = parseHash();
  // Any other page than the open file's: whatever still loads for the page before (a note, a slow button) is late now.
  if (!(app.file && parts[0] === app.file.repo.id && parts.slice(1).join("/") === app.file.path)) ++app.nav;
  if (parts[0] === "join") {
    return DOWNLOAD ? showProblem("Invite links need the app online", "This is the download to try it out: it can't open notes on GitHub. Open the link in the app online instead.") : join(params);
  }
  // Help works before anything is set up: it's how to set it up.
  if (parts[0] === "help") return showHelp(parts[1], heading);
  // #/open/github.com/<owner>/<repo>/blob/<branch>/<path>: a file on GitHub, in the vault here that has it.
  if (parts[0] === "open" && parts[1] === "github.com") return openShared(sharedUrl(parts.slice(1), heading, params.get("q")));
  if (!app.token && !app.repos.some(isLocal)) return showWelcome(store.get("join"));
  document.body.classList.remove("no-token");
  if (parts[0] === "settings") {
    // #/settings?fields opens the Task fields of the repo the person was in (a note can link to it);
    // #/settings?fields=<repo id> names the repo.
    const fieldsOf = params.has("fields")
      ? app.repos.find((r) => r.id === params.get("fields")) || app.repo || app.repos.find((r) => r.id === store.get("lastRepo")) || app.repos[0]
      : null;
    // #/settings?tab=look opens one of its tabs.
    showSettings(params.get("add") === "1", params.get("token") || "", { tab: params.get("tab") || "", fields: !!fieldsOf });
    if (fieldsOf) editTaskFields(fieldsOf);
    return;
  }
  // #/find?vault=<id>&tag=…&stars=…: the Find page, in a vault (the one in the address, else the current one).
  // #/backlog?vault=<id>&status=…&done=1: the Backlog page, every task of a vault, the same way.
  const finding = parts[0] === "find" || parts[0] === "backlog";
  const repo = finding
    ? app.repos.find((r) => r.id === params.get("vault")) || app.repo || app.repos.find((r) => r.id === store.get("lastRepo")) || app.repos[0]
    : app.repos.find((r) => r.id === parts[0]);
  if (!repo) {
    const last = app.repos.find((r) => r.id === store.get("lastRepo")) || app.repos[0];
    if (!last) {
      closeFile();
      app.pageTitle = APP_NAME;
      renderHeader();
      return showMain(emptyState("folder", "No notes repo yet",
        "Add the GitHub repo that holds your notes in Settings, or open an invite link someone sent you.",
        h("a", { class: "btn primary", href: "#/settings?add=1" }, icon("plus"), "Add a repo in Settings")));
    }
    return redirect(hrefFor(last));
  }
  const path = finding ? "" : parts.slice(1).join("/");
  if (!finding && app.file && app.file.repo === repo && app.file.path === path) {
    if (heading) scrollToHeading(heading);
    return;
  }
  const nav = ++app.nav;
  const switched = app.repo !== repo;
  if (switched && staleTrees.delete(repo.id)) { // its settings changed in another tab: nothing read with the old ones stays
    app.trees.delete(repo.id);
    app.access.delete(repo.id);
    setups.delete(repo.id);
  }
  if (switched) {
    app.repo = repo;
    store.set("lastRepo", repo.id);
    $("#filter").value = "";
    document.body.classList.remove("filtering");
    renderRepoPicker();
    fill($("#shortcuts"));
    fill($("#tree"), h("p", { class: "side-empty" }, "Loading the files…"));
  }
  closeFile();
  app.pageTitle = "";
  renderHeader();
  showMain(skeleton());
  let tree;
  try {
    const hadTree = app.trees.has(repo.id);
    [tree] = await Promise.all([openTree(repo), loadAccess(repo)]);
    if (switched || !hadTree) { renderTree(); renderShortcuts(); }
  } catch (e) {
    if (app.repo === repo && !app.trees.has(repo.id)) fill($("#tree"));
    if (nav === app.nav) {
      if (isLocal(repo)) return showLocalProblem(repo, e);
      // GitHub answers 404 both for a repo that doesn't exist and for one this token may not see.
      const hint = e.status === 404
        ? `GitHub won't show it to this token. A token opens one owner's repos: if this device's token is for another owner, add one for ${repo.owner}. If you just made it, it may still be waiting for ${repo.owner} to approve it: reload once they have. Otherwise, check on GitHub that the token's resource owner is ${repo.owner} and that ${repo.repo} is selected.`
        : e.message;
      const addToken = e.status === 404 || e.status === 401 || e.status === 403
        ? h("a", { class: "btn primary", href: `#/settings?token=${encodeURIComponent(repo.owner)}` }, icon("key"), `Add a token for ${repo.owner}`) : null;
      showProblem(`Couldn't open ${repo.owner}/${repo.repo}`, hint, e, addToken);
    }
    return;
  }
  if (nav !== app.nav) return;
  const inFolder = !finding && repo.local === "folder" && pathInFolder(repo, tree, path);
  if (inFolder) return redirect(hrefFor(repo, inFolder, heading)); // an address from before the vault had its folder
  if (finding) return parts[0] === "backlog" ? showBacklog(repo, params, nav) : showFind(repo, params, nav);
  if (!path) {
    // No start page (a folder opened as a vault, say): its first note at the top, else its first note anywhere.
    const notes = [...tree.files.keys()].filter((p) => /\.md$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
    const home = [repo.home, repo.inbox, "Home.md", "README.md"].find((p) => p && tree.files.has(p)) || notes[0];
    if (home) return redirect(hrefFor(repo, home));
    app.pageTitle = repo.label;
    renderHeader();
    return showMain(emptyState("note", "No notes yet", `${repo.label} is empty. Start with a first note.`,
      h("button", { class: "btn primary", onclick: newNote }, icon("plus"), "New note")));
  }
  await openFile(repo, tree, path, heading, nav);
  if (nav === app.nav && made?.id === repo.id && made.path === path && app.file?.path === path) startWriting(app.file);
}

/**
 * Moving away from a file with unsaved changes (a link, Back, Settings, another repo) asks first: Save,
 * Keep as a draft (kept on this device, offered back when the file is opened again), or Discard. Stay, or
 * Escape, puts the address back. Resolves to whether the move goes on.
 */
async function mayLeave(depthBefore) {
  const f = app.file;
  if (!f) return true;
  const { parts } = parseHash();
  if (parts[0] === f.repo.id && parts.slice(1).join("/") === f.path && app.repos.includes(f.repo)) return true;
  if (f.imageUpload) {
    toast("Wait for the upload to finish.", "info");
    return restoreNoteRoute(f, depthBefore);
  }
  if (hasBoxText(f)) {
    const leave = await confirmDialog(...(!hasCommentDraft(f)
      ? ["Leave unapplied ideas?", "Use Add or Keep changes before leaving to keep the text in the New tasks box. Leaving now discards that text.", "Leave without adding"]
      : hasCaptureDraft(f)
        ? ["Leave without adding or posting?", "The text in the New tasks box isn't added yet, and your comment isn't posted yet. Leaving now discards both.", "Leave anyway"]
        : ["Leave without posting?", "Press Post before leaving to keep your comment. Leaving now discards it.", "Leave without posting"]), true);
    if (!leave) return restoreNoteRoute(f, depthBefore);
  }
  if (!f.dirty) return true;
  if (askingLeave) return false;
  askingLeave = true;
  let choice;
  try {
    choice = await modal({
      title: "Leave without saving?",
      text: `${shownName(f.path)} has changes that aren't saved to ${savedOn(f.repo)} yet.`,
      buttons: [
        { label: "Stay", kind: "ghost", value: "stay" },
        { spacer: true },
        { label: "Discard", kind: "danger", value: "discard" },
        { label: "Keep as a draft", value: "draft" },
        { label: "Save", kind: "primary", icon: "upload", value: "save" },
      ],
    });
  } finally {
    askingLeave = false;
  }
  if (app.file !== f) return true;
  if (choice === "save") await save();
  else if (choice === "discard") {
    dropDraft(f);
  } else if (choice === "draft" && !flushDraft()) {
    toast("Not kept: this browser has no room for the draft. Save the note, or copy your changes.", "error");
    choice = "stay";
  }
  // Saved, discarded or kept as a draft: on to the new page. Stay, or a save that didn't go through
  // (refused, or someone else's change to sort out first): back to the file.
  if ((choice === "save" && !f.dirty) || choice === "discard" || choice === "draft") return true;
  return restoreNoteRoute(f, depthBefore);
}

function restoreNoteRoute(f, depthBefore) {
  if (navDepth !== depthBefore) {
    skipRoute = true;
    if (navDepth > depthBefore) history.back();
    else history.forward();
  } else {
    try { history.replaceState({ ...(history.state ?? {}), navDepth, navTop }, "", hrefFor(f.repo, f.path)); } catch { /* the address stays */ }
  }
  return false;
}

function closeFile() {
  clearPrintView();
  app.file?.editor?.destroy();
  app.file?.commentEditors?.forEach((editor) => editor?.view.destroy());
  app.file = null;
}

function showMain(...children) {
  fill($("#main"), ...children);
  $("#main").scrollTop = 0;
}

function showProblem(title, message, error, action = null) {
  closeFile();
  app.pageTitle = title;
  renderHeader();
  markActive(); // the last page isn't open any more
  // No connection, and this device has no copy to show instead.
  if (error?.offline) {
    return showMain(h("div", { class: "empty scene-page" }, sceneState("cabin-snow", "You're offline.", "Your notes are safe here; they'll sync when you're back.",
      h("p", { class: "scene-why" }, `${title}: ${message}`),
      h("button", { class: "btn", type: "button", onclick: () => route() }, icon("history"), "Try again"))));
  }
  const toSettings = error?.status === 401 || error?.status === 403 || error?.status === 404;
  showMain(emptyState("warning", title, message, action,
    toSettings ? h("a", { class: "btn", href: "#/settings" }, icon("settings"), "Check the token and repos") : null));
}

// ================================================================
// Opening a file
// ================================================================

/** The vault's list of files as it is now. With no connection it's only what this device keeps: the fuller list from before stays. */
async function freshTree(repo, knownPath = "") {
  const before = app.trees.get(repo.id), now = await loadTree(repo, true).catch(() => null);
  if (now?.offline && before && !before.offline) {
    app.trees.set(repo.id, before);
    if (knownPath && now.files.has(knownPath)) treeChanged(repo, knownPath, now.files.get(knownPath));
    return before;
  }
  return now;
}

/**
 * A shared GitHub link to a file opens that file in the vault on this device that has it. When none has it, or it
 * can't be opened, a page says why and keeps the link: nothing else is opened instead, and no vault or branch is changed.
 */
async function openShared(url) {
  const nav = ++app.nav, link = githubFileLink(url);
  closeFile();
  app.pageTitle = "Shared link";
  renderHeader();
  markActive();
  // Before anything is set up it's shown like the first page, with no top bar or file list, as Help is.
  const settingUp = !app.token && !app.repos.some(isLocal);
  document.body.classList.toggle("no-token", settingUp);
  const said = (title, text, ...actions) => {
    if (nav !== app.nav) return;
    if (!settingUp) ensureSidebar(); // the link can be the first page opened
    actions.push(h("a", { class: "btn", href: "#/" }, icon("home"), settingUp ? "Set up the app" : "Go to Home"));
    showMain(emptyState("link", title, text, link ? h("p", { class: "shared-link" }, link.url) : null, h("div", { class: "btn-row" }, ...actions,
      link ? h("a", { class: "btn", href: link.url, target: "_blank", rel: "noopener noreferrer" }, icon("external"), "Open it on GitHub") : null)));
  };
  if (!link) return said("This link isn't to a file", "The app opens links to one file on GitHub. Check that the whole link was copied.");
  const found = sharedFile(link, app.repos, app.repo), { repo } = found, name = `${link.owner}/${link.repo}`;
  if (found.why === "repo") return said("No vault here has this file", `It's in ${name} on GitHub, and no vault on this device reads that repo. Add it in Settings, or ask for an invite link.`,
    h("a", { class: "btn primary", href: "#/settings?add=1" }, icon("plus"), "Add a repo in Settings"));
  if (found.why === "branch") return said("The link is for another version", `${repo.label} reads the branch ${repo.branch || "main"} of ${name}. ${link.rest.startsWith("HEAD/") ? "This link doesn't name a branch." : "This link is for another branch, or for one older version."}`);
  if (found.why === "folder") return said("The file is outside the vault", `${repo.label} reads the folder ${repo.folder} of ${name}. This link is to a file outside it.`);
  if (found.why === "local") return said("The file is kept on one device", `A file in a ${LOCAL_ONLY} folder stays on its own device, so it isn't in ${repo.label}.`);
  showMain(skeleton());
  const { path } = found, had = app.trees.has(repo.id), there = async (tree) => !!tree && (tree.files.has(path) || await outsideList(repo, tree, path));
  let tree, unsure = false;
  try {
    tree = await loadTree(repo);
    if (!(await there(tree)) && had && nav === app.nav) { // it may be newer than the list
      const now = await freshTree(repo, path);
      unsure = !now;
      tree = now ?? tree;
      if (app.repo === repo) renderTree();
      await there(tree);
    }
  } catch (e) {
    return said(`Couldn't open ${repo.label}`, `${e.message} The file may still open on GitHub.`, h("a", { class: "btn", href: "#/settings" }, icon("settings"), "Check the token and repos"));
  }
  if (nav !== app.nav) return;
  if (tree.files.has(path)) return redirect(hrefFor(repo, path, found.address ? `#${found.address}` : null));
  if (unsure || tree.offline || mirror.info(repo).offline) return said("This file isn't on this device", `GitHub can't be reached now, and the copy of ${repo.label} on this device has no ${path}. It may be newer than the copy: try again when you're online.`);
  const instead = pageInstead(repo, tree, path);
  said("This file isn't in the vault", `There's no ${path} in ${repo.label}. It may have been moved, renamed or deleted.` + (instead ? ` A page called “${shownName(instead)}” is at ${instead}.` : ""),
    instead ? h("a", { class: "btn primary", href: hrefFor(repo, instead, found.address ? `#${found.address}` : null) }, icon("file"), "Open that page") : null);
}

/** Whether a note can be made at this address: a .md file with a name New note would take, in a folder that's there or could be. */
function canBeNote(tree, path) {
  if (!/\.md$/i.test(path) || HIDDEN_CHARS.test(path)) return false;
  const good = (part) => part === part.trim() && !titleProblem(part), dir = dirName(path);
  return good(shownName(path)) && (!dir || [...tree.files.keys()].some((p) => p.startsWith(dir + "/")) || dir.split("/").every(good));
}

/** Whether this file is there though the list doesn't have it, as GitHub sent only part of the list. It's put in the list then. */
async function outsideList(repo, tree, path) {
  if (!tree.truncated || path.split("/").some((part) => !part || part.startsWith("."))) return false;
  try {
    // Read only: kept on this device as text, a picture or a PDF would be damaged.
    const { sha } = await gh.readText(repo, fullPath(repo, path), { readOnly: true });
    if (app.trees.get(repo.id) === tree) treeChanged(repo, path, sha);
    else tree.files.set(path, sha);
    return true;
  } catch (e) {
    if (e.status === 404) return false;
    throw e;
  }
}

/** The path with its folders written as the ones that are there: `ideas/New.md` goes in `Ideas`, not in a second folder. */
function inFoldersThere(tree, path) {
  const parts = path.split("/"), name = parts.pop(), dirs = new Set([...tree.files.keys()].flatMap((p) => {
    const all = p.split("/").slice(0, -1);
    return all.map((_, i) => all.slice(0, i + 1).join("/"));
  }));
  let at = "";
  for (const part of parts) {
    const next = at + part;
    at = (dirs.has(next) ? next : [...dirs].find((d) => d.toLowerCase() === next.toLowerCase()) ?? next) + "/";
  }
  return at + name;
}

/** The page to open instead of a missing one: written with other capitals or, when vault rules allow one page of a name, elsewhere. */
const pageInstead = (repo, tree, path) => (tree.index.has(path) ? tree.index.resolve(path)
  : repo.vault && /\.md$/i.test(path) ? tree.index.resolve(shownName(path)) : null);

/**
 * An address with no file behind it: an old link, or a note that was renamed or deleted. It offers Home and, for a note
 * this person can add here, to create it; or the page there is instead of it.
 */
function showMissing(repo, tree, path) {
  const home = h("a", { class: "btn", href: hrefFor(repo) }, icon("home"), "Go to Home");
  const there = pageInstead(repo, tree, path);
  const text = `There's no ${path} in ${repo.label}.` + (there ? ` A page called “${shownName(there)}” is at ${there}.` : "");
  const said = h("p", { class: "missing-said bad", role: "alert" });
  let first = null;
  if (there) first = h("a", { class: "btn primary", href: hrefFor(repo, there) }, icon("file"), "Open that page");
  else if (canWrite(repo) && canBeNote(tree, path)) {
    // Kept focusable while it works, so the keyboard stays where it is.
    first = h("button", { class: "btn primary", type: "button", onclick: async () => {
      if (first.getAttribute("aria-disabled")) return;
      const nav = app.nav, title = shownName(path);
      first.setAttribute("aria-disabled", "true");
      sayProblem(said, "Creating…", true);
      // The list as it is now: the page may have been made or moved since. True once that's shown instead.
      const isThere = async () => {
        tree = await freshTree(repo, path) ?? tree;
        if (app.repo === repo) renderTree();
        if (!tree.files.has(path) && !pageInstead(repo, tree, path) && !(await outsideList(repo, tree, path))) return false;
        toast(`${title} is there already.`, "info");
        if (nav === app.nav) await openFile(repo, tree, path, null, nav);
        return true;
      };
      try {
        if (await isThere()) return;
        const at = inFoldersThere(tree, path);
        await createNote(repo, tree, { path: at, title, kind: "md" });
        if (nav === app.nav || (!app.file && location.hash === hrefFor(repo, path))) openNew(repo, at);
        toast(`Created ${title}`, "ok");
      } catch (e) {
        if ((e.status === 409 || e.status === 422) && await isThere().catch(() => false)) return;
        first.removeAttribute("aria-disabled");
        if (nav === app.nav) sayProblem(said, `It wasn't created: ${e.message}`);
        else toast(`${title} wasn't created: ${e.message}`, "error");
      }
    } }, icon("plus"), "Create this note");
  }
  showProblem("No such file", text, null, h("div", {}, h("div", { class: "btn-row" }, first, home), said));
}

async function openFile(repo, tree, path, heading, nav) {
  if (!tree.files.has(path) && tree.truncated) {
    try { await outsideList(repo, tree, path); } catch (e) {
      return nav === app.nav ? showProblem(`Couldn't open ${shownName(path)}`, e.message, e) : undefined;
    }
    if (nav !== app.nav) return;
  }
  if (!tree.files.has(path)) return showMissing(repo, tree, path);
  const kind = kindOf(path);
  markActive(path);
  if (kind === "image" || kind === "media" || kind === "binary" || kind === "pdf") {
    app.file = { repo, path, kind, sha: tree.files.get(path) };
    renderHeader();
    if (kind === "media") return showMain(h("div", { class: "media-wrap" }, mediaPlayer(repo, path, mediaKind(path))));
    if (kind !== "image") return showMain(fileView(repo, path, tree.files.get(path), kind));
    const img = h("img", { class: "image-view", alt: path });
    showMain(h("div", { class: "image-wrap" }, img));
    blobUrl(repo, tree.files.get(path), path).then((url) => { img.src = url; }, (e) => toast(e.message, "error"));
    return;
  }
  let data;
  try {
    while (taskTurn(repo, path)) await taskTurn(repo, path).last; // a field changed just before still goes in
    if (nav !== app.nav) return;
    data = await gh.readText(repo, fullPath(repo, path));
  } catch (e) {
    if (nav === app.nav) showProblem(`Couldn't open ${shownName(path)}`, e.message, e);
    return;
  }
  if (nav !== app.nav) return;
  // A file with an unknown name that turns out not to be text: offer it as a download instead.
  if (isCode(kind) && data.text.includes("\u0000")) {
    app.file = { repo, path, kind: "binary", sha: data.sha };
    renderHeader();
    return showMain(fileView(repo, path, data.sha, "binary"));
  }
  app.file = { repo, path, kind, sha: data.sha, saved: data.text, text: toLf(data.text), dirty: false, locked: isGarbled(data.sha) };
  if (tree.files.get(path) !== data.sha) {
    tree.files.set(path, data.sha);
    tree.version = ++treeVersion;
  }
  if (kind === "md") baseCache("baseProps", repo)[data.sha] ??= noteProps(data.text); // boards and lists needn't read it again
  rememberRecent(repo, path);
  renderShortcuts();
  renderFile();
  checkDraft();
  if (heading) scrollToHeading(heading, "instant"); // the page may be drawn again soon, which would stop a smooth scroll
}

/** Opens a file that was just made: a note in Edit mode, ready to type in (route then calls startWriting). */
function openNew(repo, path) {
  if (kindOf(path) === "md") {
    app.mode = "edit";
    store.set("mode", "edit");
    app.newNote = { id: repo.id, path };
  }
  const before = location.hash;
  location.hash = hrefFor(repo, path);
  if (location.hash === before) route(); // its address was open already, saying there's no such file
}

/** Puts the cursor under a new note's title. Someone who went on to type in another box meanwhile stays there. */
function startWriting(f) {
  if (!f.editor) return;
  f.editor.dispatch({ selection: { anchor: writingStart(f.text) }, scrollIntoView: true });
  if (!document.activeElement?.matches("input, textarea, select")) f.editor.focus();
}

/**
 * A PDF shows in the browser's own viewer where it has one in a page (not on phones, whose browsers
 * only open or download it); any other file the app can't show is offered as a download.
 */
function fileView(repo, path, sha, kind) {
  const name = baseName(path);
  const download = h("a", { class: "btn primary", download: name, "aria-disabled": "true" }, icon("download"), "Download");
  const open = kind === "pdf"
    ? h("a", { class: "btn", target: "_blank", rel: "noopener", "aria-disabled": "true" }, icon("external"), "Open in a new tab")
    : null;
  const frame = kind === "pdf" && navigator.pdfViewerEnabled && !isPhone() ? h("iframe", { class: "pdf-view", title: name }) : null;
  blobUrl(repo, sha, path).then((url) => {
    for (const a of [download, open]) if (a) { a.href = url; a.removeAttribute("aria-disabled"); }
    if (frame) frame.src = url;
  }, (e) => toast(`Couldn't load ${name}: ${e.message}`, "error"));
  if (frame) return h("div", { class: "pdf-wrap" }, h("div", { class: "file-actions" }, open, download), frame);
  const text = kind === "pdf"
    ? "This browser can't show a PDF inside the page. Open it in a new tab, or download it."
    : "The app can't show this kind of file. Download it to open it on this device.";
  return emptyState(kind === "pdf" ? "file" : "blank", name, text, h("div", { class: "file-actions" }, open, download));
}

/** Downloads the open file as it is, every byte the same. */
async function downloadFile(f) {
  try {
    const blob = await gh.readBlob(f.repo, f.sha);
    if (await blobSha(await blob.arrayBuffer()) !== f.sha) throw new Error("another program changed it meanwhile. Press Reload first.");
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: baseName(f.path), hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { toast(`Not downloaded: ${e.message}`, "error"); }
}

/** Says why a file that isn't UTF-8 can't be changed here. */
function showLocked(f, now = false) {
  f.dom.locked?.remove();
  f.dom.locked = !f.locked ? null : h("div", { class: "banner warn locked-file", role: now ? "status" : null }, icon("warning"),
    h("span", { class: "text" }, "This file isn't saved as UTF-8, so some letters show as \uFFFD. It's read only here, to keep those letters safe. To change it, download it, save it as UTF-8 in another program, and put it back in the vault."),
    h("span", { class: "actions" }, h("button", { class: "btn small", type: "button", onclick: () => downloadFile(f) }, icon("download"), "Download")));
  if (f.dom.locked) f.dom.banners.append(f.dom.locked);
}

function renderFile() {
  const f = app.file;
  // A code file (a text file with colours) wears this device's code colours in the editor (editor.css).
  const view = h("div", { class: `doc kind-${f.kind}${isCode(f.kind) && hasLanguage(f.path) ? " code-file" : ""}` });
  f.dom = {
    view,
    banners: h("div", { class: "banners" }),
    editorPane: h("div", { class: "editor-pane" }),
    preview: h(f.kind === "md" ? "article" : "div", { class: f.kind === "md" || f.kind === "base" ? "preview" : "table-pane" }),
    linkWarn: h("div", { class: "banner warn link-warn", hidden: true }),
  };
  f.dom.banners.append(f.dom.linkWarn);
  showLocked(f);
  if (f.kind === "md" && canEdit(f)) setupImageTools(f);
  view.append(f.dom.banners, h("div", { class: "panes" }, f.dom.editorPane, f.dom.preview));
  // Notes and text files get a handle on their right edge to set their width; tables and base files keep their own.
  if (f.kind === "md" || isCode(f.kind)) view.append(f.dom.widthHandle = noteWidthHandle(f));
  showMain(view);
  f.dom.preview.addEventListener("click", onPreviewClick);
  if (!app.alignWatch) {
    app.alignWatch = true;
    $("#main").addEventListener("scroll", () => { if (sideBySide(app.file) && alignChoice() === "scroll") alignLater(); }, { passive: true });
  }
  // Wide tables are fitted again when the window changes size, and when a base view's rows arrive.
  app.wideWatch?.disconnect();
  if (f.kind === "md" && "ResizeObserver" in window) {
    app.wideWatch = new ResizeObserver(() => { fitWide(f); alignLater(); showNoteWidthValue(f); });
    app.wideWatch.observe($("#main"));
    app.wideWatch.observe(f.dom.preview);
  }
  applyMode();
  showNoteWidthValue(f);
}

/**
 * The custom note width (in pixels, as Settings shows it) that gives a file's column this width on the page: as
 * document.css draws it, a text file's column is 140 px wider, and in Edit mode with the reading view beside the
 * editor it holds two of them (twice the width, less 20).
 */
const noteWidthFor = (f, columnWidth) => (isCode(f?.kind) ? columnWidth - 140 : sideBySide(f) ? (columnWidth + 20) / 2 : columnWidth);

/** The handle's range and value for screen readers: from the narrowest to the room there is, and the width now. */
function showNoteWidthValue(f) {
  const handle = f?.dom?.widthHandle;
  if (!handle?.isConnected) return;
  const room = Math.max(NOTE_WIDTH.min, Math.round(noteWidthFor(f, $("#main").clientWidth)));
  const now = Math.min(room, Math.max(NOTE_WIDTH.min, Math.round(noteWidthFor(f, f.dom.view.getBoundingClientRect().width))));
  handle.setAttribute("aria-valuemin", String(NOTE_WIDTH.min));
  handle.setAttribute("aria-valuemax", String(room));
  handle.setAttribute("aria-valuenow", String(now));
  handle.setAttribute("aria-valuetext", noteWidth() === "full" ? "Whole width" : `${now} pixels`);
}

/**
 * The handle on the right edge of a note's column, on a computer (document.css hides it on a phone): dragging it sets
 * a custom note width (Settings › Look › Note width), and so do the arrow keys on it (Shift for bigger steps); a
 * double-click or Home goes back to the whole width. The column stays in the middle, so it grows on both sides.
 */
function noteWidthHandle(f) {
  const handle = h("div", { class: "note-resize", role: "separator", "aria-orientation": "vertical", "aria-label": "Width of the note",
    tabindex: "0", title: "Drag to change the note's width; double-click for the whole width" });
  const room = () => noteWidthFor(f, $("#main").clientWidth);
  const columnWidth = () => f.dom.view.getBoundingClientRect().width;
  const keep = (width, px) => {
    const ok = width === "full" ? store.set("noteWidth", "full") : store.set("noteWidthCustom", px) && store.set("noteWidth", "custom");
    if (!ok) toast("Can't keep this setting in this browser.", "error");
  };
  // The width asked for, within the room beside the file list and the limits; shown at once, and kept when asked.
  const set = (px, save = false) => {
    const w = readNoteWidth(Math.min(room(), px));
    applyNoteWidth("custom", w);
    if (save) keep("custom", w);
    return w;
  };
  const whole = () => { applyNoteWidth("full"); keep("full"); };
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || isPhone()) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = columnWidth();
    let moved = false;
    let last = null;
    const to = (ev) => noteWidthFor(f, w0 + 2 * (ev.clientX - x0));
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      document.body.classList.add("note-resizing");
      last = set(to(ev));
    };
    let done = false;
    const end = (ev) => {
      if (done) return;
      done = true;
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      handle.removeEventListener("lostpointercapture", end);
      document.removeEventListener("lostpointercapture", end, true);
      document.body.classList.remove("note-resizing");
      // A click without a drag changes nothing, so a double-click can go back to the whole width.
      if (moved) set(ev.type === "pointerup" ? to(ev) : last, true);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    // The capture can also go when the page is drawn again mid-drag: end the drag then too, so the page doesn't stay in resizing.
    handle.addEventListener("lostpointercapture", end);
    document.addEventListener("lostpointercapture", end, true);
  });
  handle.addEventListener("dblclick", whole);
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 100 : 20;
    const now = Math.min(room(), noteWidthFor(f, columnWidth()));
    if (e.key === "Home") { e.preventDefault(); whole(); return; }
    if (e.key === "ArrowRight" && noteWidth() === "full") { e.preventDefault(); return; }
    const to = { ArrowLeft: now - step, ArrowRight: now + step }[e.key];
    if (to == null) return;
    e.preventDefault();
    set(to, true);
  });
  return handle;
}

/**
 * Shows the current file in the current mode, making the editor the first time it's needed.
 * The editor takes the focus only when asked to, so opening a note doesn't pop up a phone's keyboard.
 * `draw` draws the preview: redrawNote waits while someone is busy with a task's form.
 */
function applyMode(focus = false, draw = renderPreview) {
  const f = app.file;
  if (!f?.dom) return;
  const editing = f.kind === "text" || (f.kind !== "base" && inEdit(f));
  f.dom.view.classList.toggle("editing", editing);
  if (editing && !f.editor) {
    const tree = app.trees.get(f.repo.id);
    f.editor = createEditor(f.dom.editorPane, f.text, {
      onChange: onTextChanged,
      resolve: (target) => tree.index.resolve(target, f.path),
      isMarkdown: f.kind === "md",
      language: isCode(f.kind) ? languageFor(f.path) : null,
      vault: f.repo.vault && f.kind === "md",
      readOnly: !canEdit(f),
      people: () => loadMentionable(f.repo),
      tasks: () => loadTaskIds(f.repo),
      onGeometry: () => alignLater(),
    });
  }
  if (f.editor) setEditorText(f.editor, f.text);
  if (f.kind === "md" && (!editing || isWide())) draw();
  if (f.kind === "csv" && !editing) renderTable();
  if (f.kind === "html" && !editing) renderHtmlPage(f);
  if (f.kind === "base") fill(f.dom.preview, h("h1", { class: "inline-title" }, baseName(f.path)), baseView(f.repo, f.path));
  if (editing && focus) f.editor.focus();
  updateLinkWarning();
  renderHeader();
  alignPanes(f);
}

/** Whether a file shows its text. A page's source can be read in a read-only repo too, without turning Edit on for the other files. */
const inEdit = (f) => (canEdit(f) ? app.mode === "edit" : f.kind === "html" && !!f.source);

/** An HTML file as a page, in a frame that can do nothing but show it (src/html-page.js). Never a blob address: that would be the app's own. */
function renderHtmlPage(f) {
  if (f.dom.pageText === f.text) return; // drawn already: it keeps its place
  f.dom.pageText = f.text;
  const page = readHtmlPage(f.text), misses = missesText(page);
  fill(f.dom.preview,
    misses ? h("p", { class: "fine html-misses" }, misses) : null,
    page.html === null ? null : h("iframe", { class: "html-view", title: baseName(f.path), sandbox: "", referrerpolicy: "no-referrer", srcdoc: page.html }));
}

function setMode(mode) {
  if (app.file?.kind === "html" && !canEdit(app.file)) {
    app.file.source = mode === "edit";
    return applyMode(true);
  }
  if (mode === "edit" && !canWrite()) return toast("You can read this repo but not change it.");
  if (mode === "edit" && !canEdit(app.file)) return toast("This file isn't saved as UTF-8, so it can't be changed here.");
  const line = topLine(app.file);
  app.mode = mode;
  store.set("mode", mode);
  applyMode(true);
  keepLine(app.file, line);
}

// Edit and Read on the same part of a note (src/align.js; Settings › Look › Edit and Read side by side).
const alignChoice = () => alignMode(store.get("alignViews"));
const editorShown = (f) => !!(f?.editor && f.dom?.view.classList.contains("editing"));
const sideBySide = (f) => f?.kind === "md" && editorShown(f) && isWide();
const mainTop = () => $("#main").getBoundingClientRect().top;
const notePoints = (f) => readingPoints(f.dom.preview, { shift: f.align?.shift ?? 0, lines: f.editor ? f.editor.state.doc.lines : f.text.split("\n").length });

/** The source line at the top of the note's view (with the part of it above), or null at the top of the page. */
function topLine(f) {
  if (f?.kind !== "md" || !f.dom?.view.isConnected || $("#main").scrollTop <= 0) return null;
  return editorShown(f) ? editorLineAt(f.editor, mainTop()) : lineAt(notePoints(f), mainTop());
}

/** After a switch, scrolls so that `line` is at the top again, and puts the cursor there if it's out of sight. */
function keepLine(f, line) {
  if (line == null || f?.kind !== "md") return;
  const go = () => {
    if (app.file !== f || !f.dom?.view.isConnected) return;
    const y = editorShown(f) ? editorLineTop(f.editor, line) : yOfLine(notePoints(f), line);
    if (y != null) $("#main").scrollTop += y - mainTop();
  };
  go();
  // The editor measures its lines once it's drawn: then the place is put right.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    go();
    if (app.file !== f || !editorShown(f)) return;
    const top = mainTop();
    editorCursorTo(f.editor, line, top, top + $("#main").clientHeight);
    alignPanes(f);
  }));
}

/**
 * Side by side, the reading view follows the editor: slid to stay level with the top editor line ("scroll"), or each
 * block padded to its line, with space above editor lines where the reading view is taller ("lines"). Otherwise both
 * are put back as they were.
 */
function alignPanes(f = app.file) {
  if (f?.kind !== "md" || !f.dom) return;
  const mode = sideBySide(f) ? alignChoice() : "";
  if (mode !== "lines") {
    clearPads(f.dom.preview);
    if (f.editor) setEditorPads(f.editor, new Map());
  }
  if (mode === "scroll") {
    const top = mainTop();
    slideReading(f, slideFor(slidePoints(f), top, top, $("#main").scrollTop));
  } else {
    slideReading(f, 0);
    if (mode === "lines") setEditorPads(f.editor, padToLines(f.dom.preview, (line) => editorLineTop(f.editor, line), editorPads(f.editor)));
  }
}

// Heights in the editor against heights in the reading view, so the top line is level however lines wrap.
const slidePoints = (f) => anchorPoints(notePoints(f).map((p) => ({ line: editorLineTop(f.editor, p.line), y: p.y })));

/**
 * Scrolls to something in the reading view that slides along beside the editor. At once: a smooth scroll would aim at
 * where it was before the slide. The editor measures the lines there once they are drawn, so then it's put right.
 */
function scrollSliding(f, el) {
  const main = $("#main");
  const go = () => {
    const y = el.getBoundingClientRect().top - (f.align?.shift ?? 0);
    main.scrollTop = scrollFor(slidePoints(f), y, { top: mainTop(), at: main.scrollTop, max: main.scrollHeight - main.clientHeight });
    alignPanes(f);
    return main.scrollTop;
  };
  let at = go(), left = 3;
  const again = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    if (app.file !== f || !el.isConnected || !sideBySide(f) || Math.abs(main.scrollTop - at) > 1) return; // or someone scrolled on
    const before = at;
    at = go();
    if (--left && at !== before) again();
  }));
  again();
}

// The pane's contents slide (its border stays): document.css, .preview[data-slide].
function slideReading(f, shift) {
  f.align = { shift };
  const pane = f.dom.preview;
  if (shift) { pane.dataset.slide = ""; pane.style.setProperty("--slide", `${shift}px`); }
  else { delete pane.dataset.slide; pane.style.removeProperty("--slide"); }
}

// Once a frame at most, for the note open by then.
let alignFrame = 0;
function alignLater() {
  if (alignFrame) return;
  alignFrame = requestAnimationFrame(() => { alignFrame = 0; alignPanes(app.file); });
}

function onTextChanged(text, changes) {
  const f = app.file;
  if (f?.imageUpload && !f.imageUpload.capture && changes) f.imageUpload.at = changes.mapPos(f.imageUpload.at, -1);
  if (!f || f.text === text) return;
  f.text = text;
  if (f.kind === "csv") f.csv = null;
  updateDirty();
  if (f.kind === "md" && isWide()) previewLater();
  warnLater();
}

/**
 * The chooser (**Add media** in the editing row), the clipboard and an editor drop all go through the same action,
 * for an image, an audio or a video file, or a PDF. Here: the paste and the drop on the editor.
 */
function setupImageTools(f) {
  if (f.dom.imageTools) return;
  f.dom.imageTools = true;
  const pane = f.dom.editorPane;
  const media = (type) => /^(image|audio|video)\/|^application\/pdf$/.test(type);
  const imageFile = (transfer) => transfer && ([...transfer.files].find((file) => media(file.type) || isImagePath(file.name) || isMediaFile(file) || isPdfFile(file))
    || [...(transfer.items ?? [])].find((item) => item.kind === "file" && media(item.type))?.getAsFile());
  const handle = (event, transfer, at) => {
    const file = imageFile(transfer);
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    addImage(f, file, at);
  };
  pane.addEventListener("paste", (event) => handle(event, event.clipboardData), true);
  pane.addEventListener("dragover", (event) => {
    if ([...(event.dataTransfer?.items ?? [])].some((item) => item.kind === "file" && (!item.type || media(item.type)))) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  }, true);
  pane.addEventListener("drop", (event) => handle(event, event.dataTransfer,
    f.editor?.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined), true);
}

const upper = (word) => word[0].toUpperCase() + word.slice(1);

/** Saves a picked file in the vault, for a note; `named` (from src/vault.js) checks it and gives its name, path and link. */
async function saveAttachment(f, file, named) {
  const made = named(file, f.path, f.repo.attachments, app.trees.get(f.repo.id)?.files.keys() ?? []);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const saved = await gh.writeBytes(f.repo, fullPath(f.repo, made.path), bytes, `Add ${made.path} from ${APP_NAME}`);
  wroteCommit(f.repo, saved);
  treeChanged(f.repo, made.path, saved.sha);
  return made;
}

async function addImage(f, file, at = f.editor?.state.selection.main.head) {
  if (app.file !== f || app.mode !== "edit" || !canEdit(f) || at == null) return;
  if (f.imageUpload || app.saving) return toast("Wait for the current save or upload to finish.", "info");
  // An image, or an audio or video file: each is named and embedded the same way. A PDF gets a link, which opens it.
  const what = isPdfFile(file) ? "PDF" : !isImagePath(file.name) && !file.type.startsWith("image/") && isMediaFile(file)
    ? mediaKind(file.name) || file.type.split("/")[0] : "image";
  const a = what === "image" ? "an image" : `a ${what} file`;
  if (!isLocal(f.repo) && navigator.onLine === false) return toast(`Connect to GitHub before adding ${a}.`, "error");
  const nav = f.repo.vault && findNavBlock(f.text);
  if (nav && at >= nav.from && at <= nav.to) return toast(`Move the cursor outside the navigation box to add ${a}.`, "info");

  f.imageUpload = { at };
  renderHeader();
  try {
    const image = await saveAttachment(f, file, what === "image" ? imageAttachment : what === "PDF" ? captureAttachment : mediaAttachment);
    if (app.file !== f) return toast(`${upper(what)} saved to ${image.path}.`, "ok");
    const gap = what === "PDF" && /[^\s([{*_~"'>|]/.test(f.text[f.imageUpload.at - 1] ?? "") ? " " : ""; // a link in the line's text, not glued to the word before it
    // In a table's row, the | before the shown name would start a new cell.
    const inTable = what === "PDF" && /^\s*\|/.test(f.text.slice(f.text.lastIndexOf("\n", f.imageUpload.at - 1) + 1));
    const { at: cursor, insert } = imageInsertion(f.text, f.imageUpload.at, gap + (inTable ? image.link.replace(/\|[^\]]*/, "") : image.link));
    const currentNav = f.repo.vault && findNavBlock(f.text);
    if (currentNav && cursor >= currentNav.from && cursor <= currentNav.to) {
      // Keep the protected box on its original lines when insertion falls at its edge.
      const line = insert.endsWith("\n") ? insert : insert + "\n";
      f.editor.dispatch({ changes: { from: currentNav.from, insert: line }, filter: false });
    } else {
      f.editor.dispatch({ changes: { from: cursor, insert }, selection: { anchor: cursor + insert.length }, scrollIntoView: true });
    }
    if (app.mode === "edit") f.editor.focus();
    else renderPreview();
    toast(`${upper(what)} added. Save the note to keep the link.`, "ok");
  } catch (e) {
    toast(`${upper(what)} not added: ${e.message}`, "error");
  } finally {
    f.imageUpload = null;
    renderHeader();
  }
}

// ---- Markdown formatting ----

/** A stable row of selection-aware formatting, beside Insert and Add media. */
function setupFormattingTools() {
  const tools = $("#edit-tools"), controls = [];
  for (const a of FORMAT_ACTIONS) {
    controls.push(h("button", { type: "button", class: `icon-btn format-control format-${a.id}`, "data-format": a.id,
      title: a.label + (a.shortcut ? ` (Ctrl/Cmd+${a.id === "bold" ? "B" : "I"})` : ""), "aria-label": a.label },
    a.mark ? h("span", { "aria-hidden": "true" }, a.mark) : icon(a.icon)));
    if (a.id === "italic") controls.push(h("select", { class: "format-heading", "aria-label": "Heading style", title: "Heading style",
      onchange: (e) => { applyFormatting(e.target.value); e.target.value = ""; } },
    h("option", { value: "" }, "Heading"), h("option", { value: "paragraph" }, "Paragraph"),
    h("option", { value: "h1" }, "Heading 1"), h("option", { value: "h2" }, "Heading 2"), h("option", { value: "h3" }, "Heading 3")));
  }
  tools.prepend(...controls, h("span", { class: "format-separator", role: "separator", "aria-orientation": "vertical" }));
  tools.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
  tools.addEventListener("click", (e) => { const b = e.target.closest("[data-format]"); if (b) applyFormatting(b.dataset.format); });
  const items = () => [...tools.querySelectorAll("button, select")].filter((b) => !b.disabled && !b.hidden);
  const activate = (item) => { for (const b of items()) b.tabIndex = b === item ? 0 : -1; };
  activate(items()[0]);
  tools.addEventListener("focusin", (e) => { if (e.target.matches("button, select")) activate(e.target); });
  tools.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.matches("select") && ["Home", "End"].includes(e.key)) return;
    const list = items(), i = list.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length;
    activate(list[next]); list[next].focus();
    list[next].scrollIntoView({ block: "nearest", inline: "nearest" }); // whole, also in a phone's scrolling row
  });
}

function applyFormatting(action) {
  const f = app.file;
  if (!f?.editor || f.kind !== "md" || app.mode !== "edit" || !canEdit(f)) return;
  if (!formatEditor(f.editor, action)) toast("Move the cursor into note text outside properties and the navigation box.", "info");
}

// ---- the Insert menu ----

/**
 * Insert: a searchable list of Markdown and app blocks, each with a small read-mode preview. Hovering an entry
 * previews it; a click or a tap selects it (and previews it, on touch too); Insert, Enter or a double-click puts it
 * in the note at the cursor. The arrow keys move through the list while the search box keeps the focus.
 */
async function openInsertMenu(f) {
  if (app.file !== f || app.mode !== "edit" || !f.editor || !canEdit(f)) return;
  const sel = f.editor.state.selection.main;
  let shown = INSERTS;
  let chosen = INSERTS[0];
  const search = h("input", { type: "search", class: "input insert-search", placeholder: "Search: list, table, sprint…", autocomplete: "off", spellcheck: "false",
    role: "combobox", "aria-expanded": "true", "aria-controls": "insert-list", "aria-autocomplete": "list", "aria-label": "Search what to insert" });
  // A phone's keyboard would cover the list, so there the list has the focus, not the search box. A dialog gives it to
  // its first field as it opens, unless something in it asks for it (autofocus).
  const touch = matchMedia("(pointer: coarse)").matches;
  const list = h("div", { class: "insert-list", id: "insert-list", role: "listbox", "aria-label": "What to insert", tabindex: "-1", autofocus: touch });
  const about = h("p", { class: "insert-about" });
  const sample = h("div", { class: "preview insert-sample", inert: true });
  const source = h("pre", { class: "insert-source", "aria-label": "What goes into the note" });
  const preview = h("div", { class: "insert-preview", "aria-live": "polite" },
    h("div", { class: "insert-label" }, "Preview"), about, sample, h("div", { class: "insert-label" }, "Adds"), source);
  let insertBtn = null;
  const optionId = (e) => `insert-${e.id}`;

  const showPreview = (e) => {
    if (!e) {
      about.textContent = "Nothing matches. Try another word.";
      fill(sample);
      source.textContent = "";
      return;
    }
    about.textContent = e.about;
    const body = h("div", { class: "note-body" });
    body.innerHTML = sanitize(renderNote(md, insertSample(e), linkEnv(f.repo, f.path)).html);
    fillIcons(body);
    fillDiagrams(body);
    fill(sample, body);
    source.textContent = e.text;
  };
  const choose = (e, scroll = false) => {
    chosen = e;
    for (const el of list.querySelectorAll("[role=option]")) el.setAttribute("aria-selected", String(el.id === (e && optionId(e))));
    for (const el of [search, list]) {
      if (e) el.setAttribute("aria-activedescendant", optionId(e));
      else el.removeAttribute("aria-activedescendant");
    }
    if (insertBtn) insertBtn.disabled = !e;
    showPreview(e);
    if (scroll && e) list.querySelector(`#${optionId(e)}`)?.scrollIntoView({ block: "nearest" });
  };
  const draw = () => {
    shown = filterInserts(search.value);
    fill(list, INSERT_GROUPS.map((group) => {
      const items = shown.filter((e) => e.group === group);
      if (!items.length) return null;
      return h("div", { class: "insert-group", role: "group", "aria-label": group }, h("div", { class: "insert-group-name", "aria-hidden": "true" }, group),
        items.map((e) => h("div", { class: "insert-option", id: optionId(e), role: "option", "aria-selected": "false",
          onmouseenter: () => showPreview(e),
          onclick: () => { choose(e); if (!touch) search.focus(); },
          ondblclick: () => { choose(e); insertBtn?.click(); } },
        h("span", { class: "insert-name" }, e.label), e.inline ? h("span", { class: "insert-kind" }, "in a line") : null)));
    }));
    if (!shown.length) list.append(h("p", { class: "muted insert-none" }, "Nothing matches."));
    choose(shown.includes(chosen) ? chosen : shown[0] ?? null);
  };
  list.addEventListener("mouseleave", () => showPreview(chosen));
  search.addEventListener("input", draw);
  const onKey = (event) => {
    const i = shown.indexOf(chosen);
    const moves = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: shown.length - 1, PageDown: i + 5, PageUp: i - 5 };
    if (event.key in moves && shown.length && !(event.key in { Home: 1, End: 1 } && event.target === search && search.value)) {
      event.preventDefault();
      choose(shown[Math.max(0, Math.min(shown.length - 1, moves[event.key]))], true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (chosen) insertBtn?.click();
    }
  };
  for (const el of [search, list]) el.addEventListener("keydown", onKey);

  const picked = await modal({
    title: "Insert",
    text: "Pick what to add at the cursor. The preview shows how it looks in Read mode.",
    cls: "insert-modal",
    body: [search, h("div", { class: "insert-panes" }, list, preview)],
    buttons: [{ label: "Cancel", value: null }, { label: "Insert", kind: "primary", icon: "plus", onclick: () => chosen ?? false }],
    onOpen: ({ buttons }) => {
      insertBtn = buttons[1];
      draw();
      if (!touch) search.focus();
    },
  });
  if (!picked || app.file !== f || !f.editor) return;
  insertEntry(f, picked, sel.from, sel.to);
}

/** Puts an Insert menu entry into the note, with its placeholder selected so typing replaces it. */
function insertEntry(f, entry, from, to) {
  const text = f.editor.state.doc.toString();
  const end = Math.min(text.length, Math.max(from, to));
  const c = insertion(text, Math.min(from, end), end, entry);
  const nav = f.repo.vault && findNavBlock(text);
  if (nav && c.from <= nav.to && c.to >= nav.from) {
    f.editor.focus();
    return toast("Move the cursor outside the navigation box to insert there.", "info");
  }
  f.editor.dispatch({ changes: { from: c.from, to: c.to, insert: c.insert }, selection: { anchor: c.anchor, head: c.head }, scrollIntoView: true, userEvent: "input" });
  f.editor.focus();
}

function updateDirty() {
  const f = app.file;
  const was = f.dirty;
  f.dirty = !sameText(f.text, f.saved);
  saveDraftLater();
  if (was !== f.dirty) renderHeader();
}

// ================================================================
// The Markdown preview
// ================================================================

const previewLater = debounce(() => renderPreview(), 250);

/**
 * What a block in src/blocks/ gets to draw with: the app's helpers (live, so `gh` is the client of the moment)
 * and this render's task setup. A block that needs another helper adds it here. Made on first use, since some
 * helpers are defined further down this file.
 */
let blockHelpers = null;

/** What stands in for a part of a note that couldn't be drawn. */
function drawFailed(what, e, line = null) {
  console.error(e);
  return h("p", { class: "draw-failed", "data-src-line": line }, icon("warning"),
    h("span", {}, `This ${what} couldn't be shown. `, h("small", { class: "muted" }, e?.message || String(e))));
}

/** Draws one part of a note; when that fails, the rest of the note goes on with what `instead` gives. */
function drawPart(draw, instead = (e) => { console.error(e); return null; }) {
  try { return draw(); } catch (e) { return instead(e); }
}

/** What a block is called in a note: the name of its fence. */
const blockName = (el) => `${el.dataset.block || el.dataset.kind || BLOCKS.find((b) => el.classList.contains(b.className))?.fences[0] || "part"} block`;

/** Draws the blocks of one kind one by one; one that fails leaves a message in its place, and the others are drawn. */
function eachBlock(elements, draw, name = blockName) {
  [...elements].forEach((el, n) => {
    const { parentNode: parent, previousSibling: before, nextSibling: after } = el, what = name(el);
    try { draw(el, n); } catch (e) {
      if (!parent || [before, after].some((x) => x && x.parentNode !== parent)) return console.error(e); // its place is gone
      // What stands between its neighbours now goes: the block, or what had taken its place already.
      const next = () => (before ? before.nextSibling : parent.firstChild);
      while (next() && next() !== after) next().remove();
      parent.insertBefore(drawFailed(what, e, el.dataset.srcLine), after);
    }
  });
}

const blockContext = (render) => Object.assign(Object.create(blockHelpers ??= {
  app, md, mirror, h, fill, eachBlock, drawPart, drawFailed, sanitize, isLocal, shownName, dirName, cleanDir, fullPath, hrefFor, linkEnv, loginFor,
  loadTree, redrawNote, readNotes, readMarker, baseCache, keepBaseCache, chunks, BLOBS_PER_QUERY, IS_SHA,
  notesWithProps, taskNotes, taskSetupOf, taskAssetsOf, sprintField, sprintNotes, taskStates,
  overviewPrefs, loadOverviewModule, fillFolds, reviewSummary, taskBoard, moveTaskSprint, suggestBox, attentionBox,
  baseView, subtasksBox, relationsBox, commitsBox, taskHistoryBox, historyContent, copyOut, sprintBox, assetsBox, ratingRow, otherTaskBox, otherSprintBox,
  APP_NAME, toast, canWrite, renderHeader, renderPreview, applyPreviewEdit, fillImages, fillMedia, treeChanged, wroteCommit, save,
  get gh() { return gh; },
}), render);

function renderPreview() {
  const f = app.file;
  if (f?.kind !== "md") return;
  const focused = focusIn(f.dom.preview), focusPlace = focused && placeOf(f.dom.preview, focused);
  // Its blocks carry their source lines, so Edit and Read can stay on the same part (alignPanes).
  const env = { ...linkEnv(f.repo, f.path), sourceLines: true };
  const { html, frontMatter } = renderNote(md, f.text, env);
  const body = h("div", { class: "note-body" });
  body.innerHTML = sanitize(html);
  // A note without a title of its own shows its file name.
  if (!body.querySelector("h1:not(.note-section h1)")) body.prepend(h("h1", { class: "inline-title" }, shownName(f.path)));
  const history = '.note-body > details[data-section="work-history"]';
  const previous = f.dom.preview.querySelectorAll(history);
  body.querySelectorAll(':scope > details[data-section="work-history"]').forEach((section, i) => { section.open = previous[i]?.open ?? false; });
  decorate(body, f.repo, f.path);
  if (!canEdit(f)) for (const box of body.querySelectorAll("input.task")) box.disabled = true;
  fillEmbeds(body, f.repo, f.path);
  fillBases(body, f.repo, f.path);
  const commentFocus = drawPart(() => fillComments(body, f));
  // A task shows its project's fields as a form, and the other properties in the box below it.
  const setup = usable(f.repo) ? taskSetupOf(f.repo) : null;
  if (setup) loadTaskSetup(f.repo); // read again when it couldn't be
  else if (usable(f.repo)) {
    loadTaskSetup(f.repo).then(() => { if (app.file === f && f.dom?.preview.isConnected && f.kind === "md") renderPreview(); });
  }
  // Without the setup the task blocks can't be drawn yet: they show their code until it's read.
  const setupToCome = !setup && usable(f.repo) ? boxToCome("This vault's task fields") : null;
  const isTask = setup && isSetupTask(setup, f.path);
  let formFailed = null;
  const form = isTask && canEdit(f) ? drawPart(() => taskForm(f, setup), (e) => { formFailed = drawFailed("task's form", e); }) : null;
  // A task with a ```commits block shows its commits there, not again among its properties.
  const ownCommits = isTask && (hasBlock(f.text, "commits") || hasOwnTaskHistory(f.text));
  const inForm = isTask ? new Set([ASSIGNMENT_ID, ...(ownCommits ? ["commits"] : []), ...(form ? setup.fields.filter((x) => x.on).map((x) => x.prop.toLowerCase()) : [])]) : null;
  let props = null;
  if (isTask && frontMatter) try { props = yamlLoad(frontMatter); } catch { /* the properties box shows what's wrong */ }
  const isSprint = setup && !isTask && isSprintNote(setup, f.path);
  // The blocks in src/blocks/ draw their own boxes.
  const ctx = blockContext({ setup, isTask, isSprint, props });
  for (const block of BLOCKS) {
    drawPart(() => block.fill?.(body, f, ctx), (e) => { // before its first block: none of them can be drawn
      const left = [...body.querySelectorAll(`.${block.className}`)].filter((el) => !el.parentElement.closest(".embed-page"));
      if (!left.length) console.error(e);
      for (const el of left) el.replaceWith(drawFailed(blockName(el), e, el.dataset.srcLine));
    });
  }
  // Boards keep where they were scrolled to.
  const boards = () => [...f.dom.preview.querySelectorAll(".task-board")].map((board) => [board.dataset.board, board.querySelector(".board-columns")])
    .filter(([, scroller]) => scroller); // an empty board has no columns
  f.boardsAt ??= new Map(); // by the block's place in the note; one still loading or folded away keeps the place it had
  for (const [at, scroller] of boards()) if (scroller.getClientRects().length) f.boardsAt.set(at, scroller.scrollLeft);
  // A task opens with its title, then its fields, the AI estimate and its Properties, closed until opened.
  // An inbox's Properties (owner, github, what was seen) start closed too, so its tasks come first.
  const banner = drawPart(() => banners.draw(f, body));
  const title = isTask && !banner ? taskTitle(body) : null;
  drawPart(() => fillFolds(body, f.repo, f.path));
  const aiEstimate = isTask ? drawPart(() => aiEstimateField(f, setup)) : null;
  const agentLine = isTask ? drawPart(() => agentSignLine(f.repo, setup, f.path, props, true)) : null;
  const startsClosed = isTask || isInboxPath(f.path, f.repo.inbox, f.repo.inboxes || "");
  const propsOpen = startsClosed ? f.dom.preview.querySelector(":scope > details.props")?.open ?? false : undefined;
  const pauseInfo = isTask && !form ? drawPart(() => taskPauseControls(f, setup, props ?? {})) : null;
  const properties = frontMatter ? drawPart(() => propertiesBox(frontMatter, env, banner ? new Set([...(inForm ?? []), "banner"]) : inForm, f.repo, propsOpen), (e) => drawFailed("note's Properties box", e)) : "";
  const still = keepStill(f.dom.preview, () => { fitWide(f); alignLater(); });
  fill(f.dom.preview, banner, title, formFailed ?? form, isTask && !form ? drawPart(() => parentTaskLink(f, setup, props)) : null, pauseInfo, agentLine, aiEstimate, properties, body, setupToCome);
  still();
  for (const [at, scroller] of boards()) if (f.boardsAt.get(at)) scroller.scrollLeft = f.boardsAt.get(at);
  if (focusPlace) toPlace(f.dom.preview, focusPlace);
  commentFocus?.focus();
  fitWide(f);
  alignLater();
}

/** Takes a task's title out of its body, to show above its fields: the note's first heading, when it's an h1. */
function taskTitle(body) {
  const first = body.querySelector(":scope > :is(h1, h2, h3, h4, h5, h6)");
  if (first?.tagName !== "H1") return null;
  first.classList.add("task-title");
  first.remove();
  return first;
}

// AI history stays in this vault and shares the existing task-property cache.
function aiEstimateField(f, setup) {
  const entry = taskNotes(f.repo, setup);
  if (!entry.notes) return null;
  const samples = aiTimeSamples(entry.notes, setup);
  // Vaults without AI records or an explicitly configured work_time field need no AI UI.
  if (!samples.length && !setup.fields.some((field) => field.prop === "work_time")) return null;
  const estimate = aiTimeEstimate(samples, noteProps(f.text), setup, f.path);
  if (!estimate) return null;
  // One small line; what it counts is in its tooltip, and read out after it.
  const note = "Recorded AI work only, never human time. A guide, not a promised finish time.";
  return h("div", { class: "ai-time-estimate", "aria-label": "AI time estimate", title: note },
    h("strong", {}, "AI time estimate: "), estimate.reason || `${aiTimeLabel(estimate.mean)} average`,
    estimate.count ? ` · ${estimate.count} completed task${estimate.count === 1 ? "" : "s"} · observed ${aiTimeLabel(estimate.min)}–${aiTimeLabel(estimate.max)}${estimate.count === 1 ? " · provisional: one sample" : ""}` : null,
    h("span", { class: "ai-time-note" }, ` ${note}`));
}

/** How wide a table or base view may grow on a big screen. */
const WIDE_MAX = 1400;

/**
 * On a big screen, a table or base view too wide for the note's column grows out of it, centered, as far as the
 * page has room (up to WIDE_MAX); one that fits stays as it is. On a phone there's no room beside the column, so
 * it scrolls inside its own box. Only those right in the note (not in an embedded page, a callout or a list), and
 * not while the editor is beside the preview.
 */
function fitWide(f) {
  const body = f?.dom?.preview?.querySelector(":scope > .note-body");
  if (!body?.isConnected) return;
  const items = [...body.querySelectorAll(":scope > table, :scope > .base-view")];
  for (const el of items) Object.assign(el.style, { width: "", maxWidth: "", marginLeft: "" });
  if (f.dom.view.classList.contains("editing")) return;
  const col = body.clientWidth;
  const doc = getComputedStyle(f.dom.view);
  const room = Math.min(WIDE_MAX, $("#main").clientWidth - parseFloat(doc.paddingLeft) - parseFloat(doc.paddingRight));
  if (!(col > 0) || room <= col + 1) return;
  for (const el of items) {
    // A Markdown table whose text wraps fits, and stays; one that can't fit (it scrolls) grows. A base view grows
    // once its rows are in. Either takes the width its columns want (a base's long cells stop at their max-width).
    if (el.matches("table") ? el.scrollWidth <= el.clientWidth + 1 : !el.querySelector(".base-scroll")) continue;
    Object.assign(el.style, { width: "max-content", maxWidth: "none" });
    const need = Math.ceil(el.offsetWidth);
    Object.assign(el.style, { width: "", maxWidth: "" });
    if (need <= col + 1) continue;
    const width = Math.min(need, room);
    Object.assign(el.style, { width: `${width}px`, maxWidth: "none", marginLeft: `${Math.round((col - width) / 2)}px` });
  }
}

/** The task kinds of block that can name another task with `task:`. */
const TASK_BOX_KINDS = ["subtasks", "relations", "commits", "task-history"];

/**
 * A ```subtasks, ```relations or ```commits block's box for the task its `task:` line names (an ID, a name or a
 * link), on any page. On another page it only reads: adding and taking out are on the task's own page. A name
 * that leads to no task says so. Undefined for a kind that takes no `task:`, so the block is drawn as before.
 */
function otherTaskBox(f, setup, kind, input, ownProps) {
  if (!TASK_BOX_KINDS.includes(kind) || !input) return undefined;
  const entry = taskNotes(f.repo, setup);
  if (!entry.notes) return h("div", { class: "subtasks none" }, h("span", { class: "muted", "data-waits": true }, "Looking for the task…"));
  const t = findTask(entry.notes, input);
  if (!t) return h("div", { class: "subtasks none" }, h("span", { class: "muted" }, `No task is called “${linkName(input)}”, so this ${kind} block shows nothing.`));
  if (kind === "task-history") return taskHistoryBox(f, t.path === f.path ? null : { path: t.path, props: t.props });
  if (t.path === f.path) {
    return kind === "subtasks" ? subtasksBox(f, setup) : kind === "relations" ? relationsBox(f, setup) : commitsBox(f, ownProps ?? t.props);
  }
  const of = { path: t.path, props: t.props };
  return kind === "subtasks" ? subtasksBox(f, setup, of) : kind === "relations" ? relationsBox(f, setup, of) : commitsBox(f, t.props, of);
}

/** The task a box on another page is about, after its title: "of C-49 Agile tasks", linking to it. */
const ofTask = (repo, of) => (of ? h("a", { class: "st-of", href: hrefFor(repo, of.path), title: `Open ${shownName(of.path)}` },
  "of ", String(of.props.id ?? "").trim() ? h("span", { class: "st-id" }, String(of.props.id).trim()) : null, shownName(of.path)) : null);

/** An empty box for another task, so the page says there's nothing rather than showing nothing. */
const noneFor = (repo, title, of, said) => h("section", { class: "subtasks", "aria-label": title },
  h("div", { class: "st-head" }, h("span", { class: "st-title" }, title), ofTask(repo, of)), h("p", { class: "muted st-none" }, said));

// ---- a task's fields as a form (the project's task setup) ----

/** Each repo's task setup, read once from its .commonplace.json: repo id -> { setup, load, place, failed }. */
const setups = new Map();
/** Where a vault's files are: one that moved to another repo takes nothing along that was read at the old place. */
const vaultPlace = (repo) => JSON.stringify([repo.owner, repo.repo, repo.branch, repo.folder, repo.local]);
const knownSetup = (repo) => (setups.get(repo.id)?.place === vaultPlace(repo) ? setups.get(repo.id) : null);
/** The repo's task setup if it's been read, else null (and `loadTaskSetup` reads it). */
const taskSetupOf = (repo) => knownSetup(repo)?.setup ?? null;
const SETUP_AGAIN = 30000;

/** A marker's `tasks`, with the folder they're inside: what is kept for when it can't be read. */
const keptTasks = (marker) => (marker?.folder && marker.tasks && typeof marker.tasks === "object" && !Array.isArray(marker.tasks) ? { ...marker.tasks, vault_folder: marker.folder } : marker?.tasks ?? null);
/** The setup from those, its folders named as this vault shows them: its Folder setting can be another one, or empty. */
const setupOf = (repo, tasks, folder = tasks?.vault_folder) => setupIn(taskSetup(tasks ?? null), folder, repo.folder);

/**
 * Reads a repo's task setup; with no file, or no `tasks` in it, the fields repos always had. When it can't be read (no
 * connection), the ones last read on this device; `failed` is when that was. A while later it's read again, and nobody
 * waits for that: the setup known so far is given at once, and the note is drawn again when the new one is different.
 */
function loadTaskSetup(repo, force = false) {
  const known = knownSetup(repo);
  if (known && !force && !(known.failed && Date.now() - known.failed > SETUP_AGAIN)) return known.load;
  const entry = { setup: known?.setup ?? null, load: null, place: vaultPlace(repo), failed: 0 };
  const current = () => setups.get(repo.id) === entry;
  const read = readMarker(repo)
    .then((m) => {
      let marker = null;
      try { marker = m.text ? JSON.parse(m.text) : null; } catch { return taskSetup(null); } // not valid JSON
      const tasks = keptTasks(marker);
      if (current() && app.repos.some((r) => r.id === repo.id && vaultPlace(r) === entry.place) && !isLocal(repo)) keepTaskFields(repo, tasks);
      return setupOf(repo, tasks, marker?.folder); // a marker with no `tasks` can name the folder too
    }, () => {
      entry.failed = Date.now();
      return known?.setup ?? setupOf(repo, isLocal(repo) ? null : keptTaskFields(repo));
    })
    .then((s) => {
      entry.setup = s;
      if (!known?.setup || !current() || JSON.stringify(known.setup) === JSON.stringify(s)) return s;
      entry.load = Promise.resolve(s);
      forgetTaskNotes(repo);
      if (app.file?.repo === repo) redrawNote();
      paintSideTaskIds(repo);
      return s;
    });
  entry.load = known?.setup ? Promise.resolve(known.setup) : read;
  if (known?.setup) read.catch((e) => console.error(e));
  setups.set(repo.id, entry);
  return entry.load;
}

/** The setups that couldn't be read are read again: the connection may be back. */
function readFailedSetups() {
  for (const r of app.repos) if (knownSetup(r)?.failed) loadTaskSetup(r, true);
}

/** A marker saved from Task fields has the setup to use from now on. */
function useTaskSetup(repo, marker) {
  const tasks = keptTasks(marker), setup = setupOf(repo, tasks);
  setups.set(repo.id, { setup, load: Promise.resolve(setup), place: vaultPlace(repo) });
  if (!isLocal(repo)) keepTaskFields(repo, tasks);
  forgetTaskNotes(repo);
}

/** Other fields can mean another tasks folder, so which notes are tasks is worked out again. */
function forgetTaskNotes(repo) {
  for (const what of ["tasks", "sprints"]) {
    const entry = propLoads.get(`${repo.id}:${what}`);
    if (entry) entry.version = null; // the fields known so far stay until it's read
  }
  for (const k of suggestLoads.keys()) if (k.startsWith(`${repo.id}:`)) suggestLoads.delete(k);
}

/**
 * Some notes' properties (every task, or every sprint), read once per tree version from the bases' cache:
 * `${repo id}:${what}` -> { version, notes, load }. Until a new version is read, the notes known already are shown,
 * and the last version's for the others; the open note is drawn again when it's in. `unread`: the notes that aren't
 * read, or (once `at` is set: the load is over) couldn't be. They keep the fields last known until readMissed gets
 * them. `place`: a vault moved to another repo starts anew.
 */
const propLoads = new Map();
const READ_AGAIN = { first: 5000, longest: 300000 };
function notesWithProps(repo, what, wanted) {
  const tree = app.trees.get(repo.id);
  const key = `${repo.id}:${what}`, place = vaultPlace(repo);
  const known = propLoads.get(key)?.place === place ? propLoads.get(key) : null;
  if (!tree) return { notes: null };
  if (known?.version === tree.version) {
    if (known.notes && known.unread.length) readMissed(repo, tree, key, known);
    return known;
  }
  const paths = [...tree.files.keys()].filter(wanted);
  const entry = { version: tree.version, place, paths, notes: null, unread: [], loading: true, at: 0, wait: READ_AGAIN.first };
  if (known?.notes) Object.assign(entry, knownFields(repo, tree, paths, known.notes, false));
  entry.load = baseNotes(repo, tree, paths)
    .then(() => {
      Object.assign(entry, knownFields(repo, tree, paths, entry.notes, true), { loading: false, at: Date.now() });
      redrawNote();
    }, () => { if (propLoads.get(key) === entry) propLoads.delete(key); });
  propLoads.set(key, entry);
  return entry;
}

/** These notes' fields as far as they are read: { notes, unread }. The others are as in `last`; `all`: or else with none. */
function knownFields(repo, tree, paths, last, all) {
  const cache = baseCache("baseProps", repo), before = new Map(last?.map((n) => [n.path, n])), unread = [];
  const notes = paths.flatMap((path) => {
    const sha = tree.files.get(path);
    if (Object.hasOwn(cache, sha)) return { path, props: reviveDates(cache[sha]) };
    unread.push(path);
    return before.get(path) ?? (all ? { path, props: {} } : []);
  });
  return { notes, unread };
}

/**
 * The notes of a load that aren't read: one that was opened since is taken in at once, with no request. Those that
 * couldn't be read are asked for again, only they and one time after another, waiting longer each time.
 */
function readMissed(repo, tree, key, entry) {
  const takeIn = () => {
    const cache = baseCache("baseProps", repo);
    if (!entry.unread.some((p) => Object.hasOwn(cache, tree.files.get(p)))) return false;
    Object.assign(entry, knownFields(repo, tree, entry.paths, entry.notes, !!entry.at));
    return true;
  };
  takeIn();
  if (entry.loading || !entry.unread.length || Date.now() - entry.at < entry.wait) return;
  entry.loading = true;
  baseNotes(repo, tree, entry.unread).catch(() => {}).then(() => {
    const changed = takeIn();
    Object.assign(entry, { loading: false, at: Date.now(), wait: Math.min(entry.wait * 2, READ_AGAIN.longest) });
    if (changed && propLoads.get(key) === entry) redrawNote();
  });
}
const taskNotes = (repo, setup) => notesWithProps(repo, "tasks", (p) => isSetupTask(setup, p));
const sprintNotes = (repo, setup) => notesWithProps(repo, "sprints", (p) => isSprintNote(setup, p));

/**
 * Every task with its planned assets (`taskAssets`, from its ```assets block): [{ path, props, assets }], read once
 * per tree version (each note's assets cached by blob sha, like `taskStates`). `tasks` is null until they're in;
 * the open note is drawn again then. Only this repo's tasks: another vault's never count.
 */
const assetLoads = new Map();
function taskAssetsOf(repo, setup) {
  const tree = app.trees.get(repo.id);
  const notes = taskNotes(repo, setup).notes;
  if (!tree || !notes) return { tasks: null };
  const known = assetLoads.get(repo.id);
  if (known?.version === tree.version && known.notes === notes) return known;
  const entry = { version: tree.version, notes, tasks: known?.tasks ?? null };
  entry.load = readTaskAssets(repo, tree, notes.map((n) => n.path))
    .then((byPath) => { entry.tasks = notes.map((n) => ({ ...n, assets: ownRepoAssets(repo, byPath.get(n.path)) })); redrawNote(); },
      () => { assetLoads.delete(repo.id); });
  assetLoads.set(repo.id, entry);
  return entry;
}

/** A `repo:` line naming the vault's own repo is the same project as no line at all: both become "". */
const ownRepoAssets = (repo, assets) => (assets && repo.owner && assets.repo === `${repo.owner}/${repo.repo}`.toLowerCase()
  ? { ...assets, repo: "" } : assets);

/** Each task's planned assets (`taskAssets`), from its whole text: cached by blob sha, like `taskStates`. */
async function readTaskAssets(repo, tree, paths) {
  const cache = baseCache("taskAssets", repo);
  const missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
  if (missing.length) {
    for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = taskAssets(text);
    const live = new Set(tree.files.values());
    keepBaseCache("taskAssets", repo, (sha) => live.has(sha));
  }
  return new Map(paths.map((p) => [p, cache[tree.files.get(p)] ?? null]));
}

/** The setup's sprint field, when sprints are on (or there's no setup, and the folder is `Sprints`). */
function sprintField(setup) {
  const field = setup?.fields.find((f) => f.key === "sprint");
  return field && (field.on || !setup.configured) ? field : null;
}
/** A sprint note: a Markdown note in the setup's sprints folder. */
function isSprintNote(setup, path) {
  const field = sprintField(setup);
  return !!field && /\.md$/i.test(path) && path.toLowerCase().startsWith(`${field.folder.toLowerCase()}/`);
}

/**
 * Whether someone is busy with the task's form: taking a field away then would save half a word, lose the click that
 * comes next, or show the old value while the new one is being saved.
 */
let pressing = false, savingField = 0, redrawTimer = 0;
const usingForm = () => pressing || savingField > 0 || (!putBack() && !!document.activeElement?.closest(".preview .task-form"));

/** Saves a task's field; from its first step on, a redraw of the form waits for it. */
async function whileSaving(save) {
  savingField++;
  try { return await save(); } finally {
    savingField--;
    if (redrawTimer) redrawNote(); // one that waited for this comes now
  }
}

const taskTurns = new Map(); // a note's changes under way: the last one's promise and how many there are
const taskTurn = (repo, path) => taskTurns.get(`${repo.id}:${path}`);

/**
 * Changes of one task are saved one after another, each on the version the one before it left: two at the same time
 * would both start from the same version, and the second would be refused. The control waits, greyed out, with its new value.
 */
async function inTurn(repo, path, control, change) {
  const key = `${repo.id}:${path}`;
  const turn = taskTurns.get(key) ?? { last: null, count: 0 };
  taskTurns.set(key, turn);
  const before = turn.last, client = gh;
  turn.count++;
  if (before) control.disabled = true;
  const mine = (async () => {
    await before;
    if (before) control.disabled = false;
    if (gh !== client) return void toast(`Not changed: the account changed before ${shownName(path)} was saved.`, "error");
    return change();
  })();
  turn.last = mine.catch(() => {}); // one that fails doesn't stop the next
  try { return await mine; } finally {
    if (!--turn.count) taskTurns.delete(key);
  }
}

/** Draws the open note's preview again, where it was scrolled to; when its form is in use, right after that. */
function redrawNote() {
  clearTimeout(redrawTimer);
  redrawTimer = 0;
  const f = app.file;
  if (f?.kind !== "md" || !f.dom?.preview.isConnected) return;
  if (f.dom.preview.querySelector(".task-form") && usingForm()) {
    redrawTimer = setTimeout(() => { redrawTimer = 0; if (app.file === f) redrawNote(); }, 200);
    return;
  }
  const scroll = $("#main").scrollTop;
  renderPreview();
  $("#main").scrollTop = scroll;
}

/** Stands, unseen, where a box with nothing to show yet will be: an export waits for it, and names it when it doesn't come. */
const boxToCome = (name) => h("div", { hidden: true, "data-waits": name });

/** A task's subtasks, each with its status, and a bar of how many are done; Add subtask makes a new one under it. */
function subtasksBox(f, setup, of = null) {
  const entry = taskNotes(f.repo, setup);
  if (!entry.notes) return boxToCome("Subtasks");
  const tree = app.trees.get(f.repo.id);
  const { tasks, done, total } = subtasksOf(entry.notes, of?.path ?? f.path,
    { prop: fieldProp(setup, "part_of"), resolve: (t, from) => tree.index.resolve(t, from), setup });
  // On another page it only reads: Add subtask is on the task's own page.
  const add = !of && canEdit(f) ? h("button", { class: "btn small ghost", onclick: () => addSubtask(f, setup) }, icon("plus"), "Add subtask") : null;
  if (!total) return of ? noneFor(f.repo, "Subtasks", of, "No subtasks yet.") : add ? h("div", { class: "subtasks none" }, add) : null;
  return h("section", { class: "subtasks", "aria-label": "Subtasks" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Subtasks"), ofTask(f.repo, of), h("span", { class: "st-count" }, `${done} of ${total} done`), add),
    h("div", { class: "st-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(done),
      "aria-label": `${done} of ${total} subtasks done` }, h("span", { style: `width: ${Math.round((done / total) * 100)}%` })),
    h("ul", { class: "st-list" }, tasks.map((t) => h("li", { class: t.done ? "done" : null },
      h("a", { href: hrefFor(f.repo, t.path) }, t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path)),
      t.status ? h("span", { class: "st-status" }, t.status) : null))));
}

// ---- a task's relations ----

/**
 * A task's relations both ways, grouped: Blocked by, Blocks, Comes after, Comes before, Related; each task
 * with its status. The task's own links can be taken out here, and Add relation links another task.
 */
function relationsBox(f, setup, of = null) {
  const fields = relationFields(setup);
  if (!fields.length) return null;
  const entry = taskNotes(f.repo, setup);
  if (!entry.notes) return boxToCome("Relations");
  const tree = app.trees.get(f.repo.id);
  const groups = taskRelations(entry.notes, of?.path ?? f.path, of ? of.props : noteProps(f.text), { setup, resolve: (t, from) => tree.index.resolve(t, from) });
  // On another page it only reads: adding and taking out are on the task's own page.
  const editable = !of && canEdit(f);
  const add = editable ? h("button", { class: "btn small ghost", type: "button", onclick: () => addRelation(f, setup, fields) }, icon("plus"), "Add relation") : null;
  if (!groups.length) return of ? noneFor(f.repo, "Relations", of, "No relations yet.") : add ? h("div", { class: "subtasks none" }, add) : null;
  const remove = (t, button) => {
    const field = setup.fields.find((x) => x.key === t.key);
    setTaskField(f, field, ({ prop }, props) => linkList(props[prop]).filter((n) => n.toLowerCase() !== t.name.toLowerCase()), button);
  };
  const name = (t) => (t.path ? shownName(t.path) : t.name);
  return h("section", { class: "subtasks relations", "aria-label": "Relations" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Relations"), ofTask(f.repo, of), add),
    groups.map((g) => h("div", { class: "rel-group" },
      h("div", { class: "rel-label" }, g.label),
      h("ul", { class: "st-list" }, g.tasks.map((t) => h("li", { class: t.done ? "done" : null },
        t.path
          ? h("a", { href: hrefFor(f.repo, t.path) }, t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path))
          : h("span", { class: "rel-missing", title: "No page has this name" }, t.name),
        t.status ? h("span", { class: "st-status" }, t.status) : null,
        editable && t.own ? h("button", { class: "icon-btn", type: "button", title: `Take ${name(t)} out of ${g.label}`,
          "aria-label": `Take ${name(t)} out of ${g.label}`, onclick: (e) => remove(t, e.currentTarget) }, icon("x")) : null))))));
}

/** Links another task to this one: how they're related, and which task (by its ID or name). One commit. */
async function addRelation(f, setup, fields) {
  const tree = app.trees.get(f.repo.id);
  const notes = taskNotes(f.repo, setup).notes || [];
  const resolve = (n) => tree.index.resolve(n, f.path);
  const kind = h("select", { class: "input", "aria-label": "How they're related" }, fields.map((x) => h("option", { value: x.key }, x.label)));
  const options = notes.filter((n) => n.path !== f.path)
    .map((n) => { const tid = String(n.props.id ?? "").trim(); return tid ? `${tid} ${shownName(n.path)}` : shownName(n.path); })
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const task = h("input", { class: "input", list: "rel-task-list", autocomplete: "off", spellcheck: "false", placeholder: "A task's ID or name",
    "aria-label": "The other task" });
  const hint = h("small", {});
  const pick = () => {
    const s = task.value.trim();
    if (!s) return { error: "" };
    const found = findTask(notes, s);
    if (!found) return { error: `No task is called “${linkName(s)}”.` };
    if (found.path === f.path) return { error: "A task can't be related to itself." };
    const field = setup.fields.find((x) => x.key === kind.value);
    const now = linkList(noteProps(f.text)[field.prop]);
    if (now.some((n) => resolve(n) === found.path)) return { error: `${shownName(found.path)} is already under ${field.label}.` };
    return { found, field, now };
  };
  const update = () => {
    const p = pick();
    hint.textContent = p.error || (p.found ? `${shownName(f.path)}: ${p.field.label.toLowerCase()} ${shownName(p.found.path)}` : "");
    hint.classList.toggle("bad", !!p.error);
  };
  task.addEventListener("input", update);
  kind.addEventListener("change", update);
  const ok = await modal({
    title: "Add relation",
    text: `How ${shownName(f.path)} is related to another task. It shows on that task too, the other way round.`,
    body: [h("div", { class: "rel-add" }, kind, task), h("datalist", { id: "rel-task-list" }, options.map((v) => h("option", { value: v }))), hint],
    buttons: [{ label: "Cancel", value: false }, { label: "Add", kind: "primary", icon: "plus", value: true }],
    onOpen: () => task.focus(),
  });
  if (!ok) return;
  const p = pick();
  if (!p.found) return p.error && toast(p.error, "error");
  await setTaskField(f, p.field, ({ prop }, props) => [...linkList(props[prop]), shownName(p.found.path)], h("button"));
}

// ---- sprint charts from saved task history ----


// ---- a task's committed field history ----

/** A piece of a task's saved history, drawn to read only: its checkboxes don't change the note, and a block in it is code. */
function historyContent(repo, path, markdown) {
  const content = h("div", { class: "history-content" });
  content.innerHTML = sanitize(md.render(markdown, { ...linkEnv(repo, path), inNoteSection: true, blocksAsCode: true }));
  for (const checkbox of content.querySelectorAll('input[type="checkbox"]')) {
    checkbox.disabled = true;
    checkbox.removeAttribute("data-line");
  }
  decorate(content, repo, path);
  return content;
}

/** Only explicit blocks read history. Pages are pinned to this tree's head and live only in this view. */
function taskHistoryBox(f, of = null) {
  const path = of?.path ?? f.path, status = h("p", { class: "muted", role: "status" });
  const list = h("ol", { class: "task-history-list" });
  const box = h("section", { class: "task-history", "aria-label": "Task history" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Task history"), ofTask(f.repo, of)),
    h("p", { class: "muted" }, "Work notes and commit links from this note, with saved GitHub field changes. Unsaved and queued field changes are not included."), list, status);
  const stored = storedTaskHistory(of ? "" : f.text, of?.props);
  const local = isLocal(f.repo);
  const renderRow = row => {
    if (row.kind) {
      return h("li", { class: `history-${row.kind}` }, h("div", { class: "muted" }, row.kind === "commit" ? "Commit" : "Work note"), historyContent(f.repo, path, row.markdown));
    }
    const time = h("time", { datetime: row.date }, row.date ? new Date(row.date).toLocaleString() : "Unknown date");
    return h("li", {}, h("div", { class: "muted" }, time, " \u00b7 ", row.who, " \u00b7 ",
      h("a", { href: row.url, target: "_blank", rel: "noopener noreferrer" }, row.sha.slice(0, 7))),
      row.field === null ? h("p", {}, "Text changed") : h("p", {}, h("strong", {}, row.field), ": ",
        h("span", { class: "history-old" }, historyValue(row.before)), " \u2192 ", h("span", {}, historyValue(row.after))));
  };
  if (local && !of) {
    list.replaceChildren(...stored.map(renderRow));
    status.textContent = "Local vaults show saved work notes and commit links; local vaults have no GitHub commits or field history.";
    return box;
  }
  const source = gh, tree = app.trees.get(f.repo.id), ref = tree?.head ?? null, version = tree?.version;
  const key = JSON.stringify([path, ref, version]);
  const cache = f.taskHistories ??= new Map();
  if (!cache.has(key) || cache.get(key).source !== source) cache.set(key, { source, ref, rows: [], stored: null,
    page: 1, more: !local, loaded: local, load: null, error: null, storedError: null, views: new Set() });
  const entry = cache.get(key);
  // A resize redraws the preview; keep its pages and in-flight read without retaining old DOM nodes.
  const current = () => app.file === f && gh === source && app.trees.get(f.repo.id) === tree && tree?.version === version;
  const button = h("button", { class: "btn", type: "button", onclick: load }, "Load older");
  box.append(button);
  const due = () => !entry.error && !entry.storedError && (!entry.loaded || of && entry.stored === null);
  function draw() {
    const rows = mergeTaskHistory(entry.stored ?? stored, entry.rows);
    const error = entry.storedError || entry.error;
    list.replaceChildren(...rows.map(renderRow));
    status.toggleAttribute("data-waits", !!entry.load && !error || due());
    status.textContent = error ? "History unavailable. " + error + " Check the connection and this repository's read access, then retry."
      : entry.load || due() ? "Loading task history…" : local ? "Local vaults show saved work notes and commit links; local vaults have no GitHub commits or field history."
      : !entry.rows.length ? "No field or text changes available for this path."
        : entry.more ? "Newest changes first; more commits are available." : "All available changes for this path are shown.";
    button.disabled = !!entry.load; button.hidden = !error && (local || entry.loaded && !entry.more);
    button.textContent = error ? "Retry history" : "Load older";
  }
  entry.views.add({ box, draw });
  function refresh() {
    for (const view of entry.views) {
      if (view.box.isConnected) drawPart(view.draw, (e) => view.box.replaceWith(drawFailed("task history", e))); else entry.views.delete(view);
    }
  }
  function load() {
    if (entry.load || !current() || !box.isConnected) return;
    const readChanges = !local && (!entry.loaded || entry.more && (!entry.storedError || entry.error));
    entry.error = null;
    entry.storedError = null;
    const saved = of && entry.stored === null && readNotes(f.repo, tree, [path]).then(texts => {
      if (!current()) return;
      if (!texts.has(path)) throw Error("The task's saved work notes could not be read.");
      entry.stored = storedTaskHistory(texts.get(path), of.props);
      refresh();
    }).catch(e => { if (current()) entry.storedError = e.message; });
    const changes = readChanges && (async () => {
      if (!entry.ref) entry.ref = (await source.headSha(f.repo)).sha;
      if (!entry.ref) throw Error("The branch revision could not be read.");
      if (!current()) throw Error("History view changed.");
      return loadTaskHistory(source, f.repo, fullPath(f.repo, path), { ref: entry.ref, page: entry.page, current });
    })()
      .then(result => { if (!current()) return; entry.rows.push(...result.rows); entry.page++; entry.more = result.more; entry.loaded = true; })
      .catch(e => { if (current()) entry.error = e.message; });
    entry.load = Promise.all([saved, changes]).finally(() => { entry.load = null; if (current()) refresh(); });
    refresh();
  }
  draw();
  // The preview attaches the box synchronously before this callback runs.
  if (due()) setTimeout(load, 0);
  return box;
}

// ---- a task's commits ----

/**
 * The commits made for a task, from its `commits` property: the Task commits Action adds each pushed commit
 * whose message starts with the task's ID. Nothing is asked of GitHub; links open the commits there.
 */
function commitsBox(f, props, of = null) {
  const list = taskCommitLinks(props?.commits);
  if (!list.length) return of ? noneFor(f.repo, "Commits", of, "No commits yet.") : null;
  const own = `${f.repo.owner}/${f.repo.repo}`.toLowerCase();
  return h("section", { class: "commits", "aria-label": "Commits" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Commits"), ofTask(f.repo, of),
      h("span", { class: "st-count" }, `${list.length} ${list.length === 1 ? "commit" : "commits"}`)),
    h("ul", { class: "st-list" }, list.map((c) => h("li", {},
      h("a", { href: c.url, target: "_blank", rel: "noopener noreferrer", title: c.title || c.short },
        h("span", { class: "st-id" }, c.short), c.title || c.url),
      c.repo !== own ? h("span", { class: "st-status" }, c.repo.slice(c.repo.indexOf("/") + 1)) : null))));
}

/**
 * A task's ```assets block as a box: the files and assets the task expects to occupy (planned, written by the person
 * or the agent), each linked to the page in the vault, or to the file on GitHub, when it can be. What the task really
 * changed is in its Commits.
 */
function assetsBox(f, src, setup = null) {
  const list = assetList(src);
  // Other tasks that occupy the same assets now, as a warning before anyone starts: from the saved tasks.
  const all = setup ? taskAssetsOf(f.repo, setup).tasks : null;
  const mine = ownRepoAssets(f.repo, { repo: assetOptions(src).repo.toLowerCase(), items: list });
  const conflicts = all ? assetConflicts({ path: f.path, assets: mine }, all, setup) : [];
  const taskRef = (t) => h("a", { href: hrefFor(f.repo, t.path), title: `${shownName(t.path)}: ${t.props.status ?? ""}, ${t.props.assignee ?? ""}` },
    String(t.props.id ?? "").trim() || shownName(t.path));
  const taken = (a) => {
    const c = conflicts.find((x) => x.asset.path === a.path);
    return c ? h("span", { class: "chip asset-taken", title: "Another task that's in progress plans to change this too" },
      icon("warning"), "Also ", ...c.tasks.flatMap((t, i) => [i ? ", " : null, taskRef(t)])) : null;
  };
  // `repo: owner/name` puts the paths in another GitHub repo (and `branch:` on its branch; left out, its default, HEAD).
  const opts = assetOptions(src);
  const [owner, name] = opts.repo.split("/");
  const elsewhere = !!opts.repo && opts.repo.toLowerCase() !== `${f.repo.owner}/${f.repo.repo}`.toLowerCase();
  const tree = app.trees.get(f.repo.id);
  const folder = (f.repo.folder || "").replace(/\/+$/, "");
  const inVault = (p) => (!folder ? p : p.startsWith(folder + "/") ? p.slice(folder.length + 1) : null);
  const link = (a) => {
    if (elsewhere) return h("a", { href: githubFileUrl({ owner, repo: name, branch: opts.branch || "HEAD" }, a.path), target: "_blank", rel: "noopener noreferrer", title: `Open it in ${opts.repo} on GitHub` }, a.path + (a.folder ? "/" : ""));
    const v = inVault(a.path);
    if (v != null && !a.folder && tree?.files.has(v)) return h("a", { href: hrefFor(f.repo, v) }, a.path);
    if (!isLocal(f.repo)) return h("a", { href: githubFileUrl(f.repo, a.path), target: "_blank", rel: "noopener noreferrer", title: "Open it on GitHub" }, a.path + (a.folder ? "/" : ""));
    return h("span", {}, a.path + (a.folder ? "/" : ""));
  };
  return h("section", { class: "assets", "aria-label": "Occupied assets" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Occupied assets"),
      elsewhere ? h("span", { class: "st-of" }, `in ${opts.repo}${opts.branch ? ` (${opts.branch})` : ""}`) : null,
      h("span", { class: "st-count" }, list.length ? `${list.length} planned` : "None yet")),
    conflicts.length ? h("p", { class: "asset-warning", role: "note" }, icon("warning"),
      `${conflicts.length} of these ${conflicts.length === 1 ? "is" : "are"} occupied by another task in progress. Check with it before you change ${conflicts.length === 1 ? "it" : "them"}.`) : null,
    list.length
      ? h("ul", { class: "st-list" }, list.map((a) => h("li", {}, icon(a.folder ? "folder" : "file"), link(a),
        a.note ? h("span", { class: "st-status" }, a.note) : null, taken(a))))
      : h("p", { class: "muted sprint-empty" }, "List the files and assets this task will use, one per line in its ```assets block, from the repo's root (a folder ends with /)."),
    h("p", { class: "muted assets-hint" }, "Planned, before the work. What the task really changed is in its Commits."));
}

/** A new task under this one, in the tasks folder: linked to it, with its area and sprint, from the note template. */
async function addSubtask(parent, setup) {
  const { repo } = parent;
  const tree = await loadTree(repo);
  const folder = setup.configured ? setup.folder : dirName(parent.path);
  const name = h("input", { class: "input", autocomplete: "off", placeholder: "What's to be done?" });
  const hint = h("small", { role: "status" });
  let createBtn;
  const plan = () => {
    const title = name.value.trim();
    if (!title) return {};
    const problem = titleProblem(title);
    if (problem) return { error: problem };
    const path = `${folder ? folder + "/" : ""}${title}.md`;
    if (tree.index.has(path)) return { error: `${path} already exists.` };
    const existing = repo.vault && tree.index.resolve(title);
    if (existing) return { error: `A page called “${title}” already exists: ${existing}` };
    return { path, title, kind: "md" };
  };
  const update = () => {
    const p = plan();
    hint.textContent = p.error || (p.path ? `It will be ${p.path}, under ${shownName(parent.path)}` : "");
    hint.classList.toggle("bad", !!p.error);
    if (createBtn) createBtn.disabled = !p.path;
  };
  name.addEventListener("input", update);
  name.addEventListener("keydown", (e) => { if (e.key === "Enter" && !createBtn.disabled) { e.preventDefault(); createBtn.click(); } });
  const props = noteProps(parent.text);
  const inherit = ["area", "sprint"].map((k) => fieldProp(setup, k)).filter((k) => String(props[k] ?? "").trim());
  const created = await modal({
    title: "Add subtask",
    text: `A new task under ${shownName(parent.path)}${inherit.length ? `, with the same ${inherit.join(" and ")}` : ""}.`,
    body: [h("label", { class: "field" }, h("span", {}, "Title"), name, hint)],
    buttons: [
      { label: "Cancel", value: null },
      { label: "Add subtask", kind: "primary", icon: "plus", canLeave: true, onclick: async (work) => {
        const p = plan();
        if (!p.path) return false;
        hint.textContent = "Adding it…";
        hint.classList.remove("bad");
        try {
          // In the tree of pages it sits where its parent task does, whatever the note template says.
          const place = typeof props.parent === "string" && props.parent.trim() ? [["parent", props.parent.trim()]] : [];
          const own = [...place, [fieldProp(setup, "part_of"), `[[${shownName(parent.path)}]]`], ...inherit.map((k) => [k, String(props[k]).trim()])];
          const text = withProps(await startingText(repo, tree, p), own);
          if (!work.hold()) return false;
          const id = String(props.id ?? "").trim();
          const res = await gh.writeText(repo, fullPath(repo, p.path), text, null,
            `${id ? id + ": add" : "Add"} ${p.path} as a subtask of ${shownName(parent.path)} from ${APP_NAME}`);
          wroteCommit(repo, res);
          baseCache("baseProps", repo)[res.sha] = noteProps(text);
          treeChanged(repo, p.path, res.sha);
          return p.path;
        } catch (e) {
          hint.textContent = `It wasn't added: ${e.message}`;
          hint.classList.add("bad");
          return false;
        }
      } },
    ],
    onOpen: ({ buttons }) => { createBtn = buttons[1]; update(); name.focus(); },
  });
  if (!created) return;
  openNew(repo, created);
  toast(`Added ${shownName(created)} under ${shownName(parent.path)}`, "ok");
}

// ---- sprints ----

const shortDay = (day, year = false) => (day
  ? new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: year ? "numeric" : undefined, timeZone: "UTC" })
  : "");
const WHEN = { now: "Now", next: "Next", later: "Later", past: "Ended" };
/** "1 point", "3 points", "0.5 days": an estimate with its unit. */
const amount = (n, unit = "") => `${n} ${n === 1 ? unit.replace(/s$/, "") : unit}`.trim();

/**
 * A sprint's page: its dates and where it stands, its tasks by status, how many are done (and how much of
 * the estimate), and on the latest sprint, Start the next sprint.
 */
/**
 * A ```sprint block's box for the sprint its `sprint:` line names (`current`, `next`, a name or a link), on any
 * page, naming it and linking to it. When there's no such sprint it says so; Start the next sprint stays on the
 * sprint's own page. Undefined without a `sprint:` line, so the block is drawn as before.
 */
function otherSprintBox(f, setup, input, opts = {}) {
  if (!input) return undefined;
  const none = (said) => h("section", { class: "sprint-box", "aria-label": "Sprint" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Sprint")), h("p", { class: "muted sprint-empty" }, said));
  if (!sprintField(setup)) return none("Sprints are off in this repo's Task fields.");
  const tasks = taskNotes(f.repo, setup).notes;
  const all = sprintNotes(f.repo, setup).notes;
  if (!tasks || !all) return h("div", { class: "subtasks none" }, h("span", { class: "muted", "data-waits": true }, "Looking for the sprint…"));
  const tree = app.trees.get(f.repo.id);
  const pick = pickSprint(sprints(all, isoDate()), input, (t) => tree.index.resolve(t, f.path));
  if (!pick) {
    const word = linkName(input).toLowerCase();
    return none(word === "current" || word === "now" ? "No sprint is going on today."
      : word === "next" ? "No sprint is planned after this one yet." : `No sprint is called “${linkName(input)}”.`);
  }
  return sprintBox(f, setup, pick.path, opts);
}

/**
 * A sprint's box: its head, goal, progress and tasks by status. From the block's options (`opts`, its dataset):
 * `show: progress` leaves out the task list (and Start the next sprint), for an inbox or a Home; `owner` (and
 * `login`) adds a line with that person's share of the sprint. The sprint note's `capacity` adds each person's.
 */
function sprintBox(f, setup, path = null, opts = {}) {
  const tasks = taskNotes(f.repo, setup).notes;
  const all = sprintNotes(f.repo, setup).notes;
  if (!tasks || !all) return boxToCome("Sprint");
  const tree = app.trees.get(f.repo.id);
  const list = sprints(all, isoDate());
  // `path` is another sprint's, from a `sprint:` line: then the box names it, and only reads.
  const away = !!path && path !== f.path;
  const me = list.find((s) => s.path === (path ?? f.path));
  if (!me) return null;
  const progressOnly = opts.show === "progress";
  const owner = opts.owner || opts.login ? { name: opts.owner ?? "", login: opts.login ?? "" } : null;
  const s = sprintTasks(tasks, me.path, { setup, resolve: (t, from) => tree.index.resolve(t, from), owner,
    capacity: all.find((n) => n.path === me.path)?.props.capacity });
  const start = !progressOnly && !away && canWrite(f.repo) && list[0]?.path === f.path
    ? h("button", { class: "btn small", onclick: () => startNextSprint(f, setup, me, s.open, tasks, all) }, icon("plus"), "Start the next sprint") : null;
  const dates = me.start ? `${shortDay(me.start)} – ${shortDay(me.end, true) || "?"}` : "No dates yet: set start and end";
  const count = (x) => `${x.done} of ${x.total} task${x.total === 1 ? "" : "s"} done`
    + (x.points ? ` · ${x.points.done} of ${amount(x.points.total, x.points.unit)}` : "");
  const done = count(s);
  // How much of the sprint's time is gone, in its own colour under the tasks' bar, so the two can be compared.
  const t = sprintTime(me.start, me.end, isoDate());
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const timeText = !t ? null : t.startsIn ? `Starts in ${plural(t.startsIn, "day")}`
    : t.left === 0 ? `Ended · ${plural(t.days, "day")}`
    : `Day ${t.day} of ${t.days} · ${t.left === 1 ? "the last day" : `${t.left} days left`}`;
  const time = t ? [
    h("div", { class: "st-count sprint-time-text" }, timeText),
    h("div", { class: "st-bar sprint-time", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(t.days),
      "aria-valuenow": String(t.days - t.left), "aria-label": `Time: ${timeText}` }, h("span", { style: `width: ${Math.round(t.share * 100)}%` })),
  ] : [];
  const who = opts.owner || "@" + opts.login;
  const mine = s.mine && s.total
    ? h("div", { class: "st-count sprint-mine" }, `${who}: `, s.mine.total ? count(s.mine) : "no tasks in this sprint") : null;
  const tasksList = progressOnly ? [] : s.groups.map((g) => h("div", { class: "sprint-group" },
    h("div", { class: "sprint-status" }, g.status || "No status", h("span", { class: "muted" }, ` ${g.tasks.length}`)),
    h("ul", { class: "st-list" }, g.tasks.map((t) => h("li", { class: t.done ? "done" : null },
      h("a", { href: hrefFor(f.repo, t.path) }, t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path)),
      t.points != null ? h("span", { class: "st-status" }, amount(t.points, s.points?.unit)) : null)))));
  return h("section", { class: progressOnly ? "sprint-box sprint-progress" : "sprint-box", "aria-label": "Sprint" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Sprint"),
      away ? h("a", { class: "st-of", href: hrefFor(f.repo, me.path), title: `Open ${me.name}` }, me.name) : null,
      h("span", { class: `sprint-when ${me.when}` }, WHEN[me.when]),
      h("span", { class: "st-count" }, dates), start),
    me.goal ? h("p", { class: "sprint-goal" }, h("strong", {}, "Goal: "), me.goal) : null,
    s.paused ? h("p", { class: "muted sprint-paused" }, `${s.paused} paused ${s.paused === 1 ? "task" : "tasks"} excluded from progress`) : null,
    s.total ? [
      h("div", { class: "st-count sprint-done" }, done),
      h("div", { class: "st-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(s.total), "aria-valuenow": String(s.done),
        "aria-label": done }, h("span", { style: `width: ${Math.round((s.done / s.total) * 100)}%` })),
      ...time,
      mine,
      progressOnly ? null : capacityList(s.load),
      ...tasksList,
    ] : [...time, h("p", { class: "muted sprint-empty" }, "No tasks in this sprint yet. Pick it in a task's Sprint field."),
      progressOnly ? null : capacityList(s.load)]);
}

/** Each person's planned estimate against their capacity in a sprint (`load` from `sprintTasks`), saying who is over. */
function capacityList(load) {
  if (!load) return null;
  return h("div", { class: "sprint-capacity" }, h("div", { class: "capacity-head" }, "Capacity"),
    load.people.length ? h("ul", { class: "st-list", role: "list", "aria-label": "Planned work and capacity per person" }, load.people.map((p) => h("li", {},
      h("span", { class: "capacity-name" }, p.name),
      p.over ? h("span", { class: "capacity-over" }, icon("warning"), `Over by ${amount(p.over, load.unit)}`) : null,
      h("span", { class: "st-count" }, (p.capacity == null ? `${amount(p.planned, load.unit)}, no capacity set` : `${p.planned} planned of ${amount(p.capacity, load.unit)}`)
        + (p.unestimated ? ` · ${p.unestimated} task${p.unestimated === 1 ? "" : "s"} without an estimate` : ""))))) : null,
    load.bad.length ? h("p", { class: "st-note capacity-bad" }, `Can't read in capacity: ${load.bad.map((x) => `“${x}”`).join(", ")}. Write each person once, with a number, like “Alex 8” or “Alex 7.5”.`) : null);
}

/**
 * Makes the sprint after this one (its name counted on, its dates from the setup's length) and moves the
 * unfinished tasks the person keeps ticked into it: all in one commit.
 */
async function startNextSprint(f, setup, current, open, tasks, sprintList) {
  const { repo } = f;
  const field = sprintField(setup);
  const tree = await loadTree(repo);
  const plan = nextSprint(current, field.length_days, isoDate());
  const resolve = (target, from) => tree.index.resolve(target, from);
  const sprintProp = fieldProp(setup, "sprint"), statusProp = fieldProp(setup, "status");
  const estimateProp = fieldProp(setup, "estimate"), assigneeProp = fieldProp(setup, "assignee");
  const capacity = sprintCapacity(sprintList, tasks, { today: isoDate(), sprintProp, statusProp, estimateProp, resolve, setup });
  const unassignedDone = tasks.filter((n) => isDoneStatus(n.props[statusProp], setup)
    && !linkTarget(n.props[sprintProp]) && String(n.props[fieldProp(setup, "type")] ?? "").toLowerCase() !== "epic").length;
  const carried = open.map((t) => tasks.find((n) => n.path === t.path)).filter(Boolean);
  const backlog = sprintBacklogPlan(tasks, { capacity, sprintProp, statusProp, assigneeProp, estimateProp,
    typeProp: fieldProp(setup, "type"), priorityProp: fieldProp(setup, "priority"), setup, carried });
  const name = h("input", { class: "input", value: plan.name, autocomplete: "off" });
  const start = h("input", { class: "input", type: "date", value: plan.start });
  const end = h("input", { class: "input", type: "date", value: plan.end });
  const goal = h("input", { class: "input", autocomplete: "off", placeholder: "What should this sprint get done?" });
  const hint = h("small", { role: "status" });
  const boxes = [...open.map((t) => ({ ...t, recommended: true, carried: true })), ...backlog]
    .map((t) => h("input", { type: "checkbox", checked: t.recommended, value: t.path }));
  const total = h("small", { class: "muted" });
  let createBtn;
  const pathOf = () => `${field.folder}/${name.value.trim()}.md`;
  const problem = () => {
    const title = name.value.trim();
    if (!title) return "Give it a name.";
    if (titleProblem(title)) return titleProblem(title);
    if (tree.index.has(pathOf())) return `${pathOf()} already exists.`;
    if (repo.vault && tree.index.resolve(title)) return `A page called “${title}” already exists.`;
    if (!start.value || !end.value || end.value < start.value) return "The end has to be on or after the start.";
    return "";
  };
  const update = () => {
    const p = problem();
    hint.textContent = p || `It will be ${pathOf()}, ${shortDay(start.value)} – ${shortDay(end.value, true)}`;
    hint.classList.toggle("bad", !!p);
    if (createBtn) createBtn.disabled = !!p;
  };
  for (const el of [name, start, end]) el.addEventListener("input", update);
  const selectedTasks = () => boxes.map((box, i) => box.checked ? (i < open.length ? carried[i] : backlog[i - open.length]) : null).filter(Boolean);
  const pickedSize = (task) => capacity && capacity.unit !== "tasks" && String(task.props[estimateProp] ?? "").trim() && Number.isFinite(Number(task.props[estimateProp]))
    ? Number(task.props[estimateProp]) : 1;
  const updateTotal = () => {
    const selected = selectedTasks();
    const size = selected.reduce((sum, task) => sum + pickedSize(task), 0);
    total.textContent = capacity && capacity.unit !== "tasks"
      ? `Selected: ${amount(Number(size.toFixed(1)), capacity.unit)} across ${selected.length} task${selected.length === 1 ? "" : "s"}`
      : `Selected: ${selected.length} task${selected.length === 1 ? "" : "s"}`;
  };
  boxes.forEach((box) => box.addEventListener("change", updateTotal));
  const historyText = capacity
    ? `About ${amount(Number(capacity.average.toFixed(1)), capacity.unit)}: the last ${capacity.samples.length} finished sprint${capacity.samples.length === 1 ? "" : "s"} did ${capacity.samples.map((x) => amount(x.value, capacity.unit)).join(", ")}.`
    : "No finished sprints to learn from yet, so no backlog tasks are suggested.";
  const body = [
    h("label", { class: "field" }, h("span", {}, "Name"), name),
    h("div", { class: "sprint-dates" }, h("label", { class: "field" }, h("span", {}, "Start"), start), h("label", { class: "field" }, h("span", {}, "End"), end)),
    h("label", { class: "field" }, h("span", {}, "Goal"), goal),
    h("div", { class: "field" }, hint),
    h("div", { class: "field sprint-plan" }, h("p", { class: "muted" }, historyText),
      unassignedDone ? h("p", { class: "bad" }, `${unassignedDone} completed task${unassignedDone === 1 ? " has" : "s have"} no sprint. This estimate only counts assigned work; check completion history before using it as capacity.`) : null, total),
  ];
  if (open.length) {
    body.push(h("div", { class: "field" }, h("span", {}, `Move the unfinished tasks from ${current.name}`),
        h("div", { class: "sprint-move" }, open.map((t, i) => h("label", { class: "check-line" }, boxes[i],
        t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path), t.status ? h("span", { class: "muted" }, ` · ${t.status}`) : null)))));
  }
  if (backlog.length) {
    body.push(h("div", { class: "field" }, h("span", {}, "Free backlog tasks"),
      h("div", { class: "sprint-move" }, backlog.map((t, i) => h("label", { class: "check-line" }, boxes[open.length + i],
        t.props.id ? h("span", { class: "st-id" }, String(t.props.id)) : null, shownName(t.path),
        t.props.priority ? h("span", { class: "muted" }, ` · ${t.props.priority}`) : null,
        capacity && capacity.unit !== "tasks" ? h("span", { class: "muted" }, ` · ${pickedSize(t)} ${capacity.unit}`) : null)))));
  }
  const created = await modal({
    title: "Start the next sprint",
    text: `It starts after ${current.name} and lasts ${field.length_days} days, the task setup's sprint length. Change anything before you start it.`,
    body,
    buttons: [
      { label: "Cancel", value: null },
      { label: "Start sprint", kind: "primary", icon: "plus", canLeave: true, onclick: async (work) => {
        if (problem()) return false;
        hint.textContent = "Starting it…";
        hint.classList.remove("bad");
        let files = [];
        try {
          const title = name.value.trim();
          const parent = noteProps(f.text).parent;
          const props = [...(typeof parent === "string" && parent.trim() ? [["parent", parent.trim()]] : []),
            ["start", start.value], ["end", end.value], ["goal", goal.value.trim()]];
          files = [{ path: pathOf(), sha: null, text: withProps(withBlocks(defaultNote(title), SPRINT_BLOCKS), props) }];
          for (const box of boxes.filter((b) => b.checked)) {
            const { text, sha } = await gh.readText(repo, fullPath(repo, box.value));
            files.push({ path: box.value, sha, text: withProps(text, [[field.prop, `[[${title}]]`]]) });
          }
          if (!work.hold()) return false;
          const moved = files.length - 1;
          const res = await gh.commitFiles(repo, files.map((x) => ({ path: fullPath(repo, x.path), text: x.text, sha: x.sha })),
            `Start ${title}${moved ? `, with ${moved} unfinished task${moved === 1 ? "" : "s"} from ${current.name}` : ""} from ${APP_NAME}`);
          wroteCommit(repo, res);
          for (const x of files) {
            const sha = res.shas[fullPath(repo, x.path)];
            baseCache("baseProps", repo)[sha] = noteProps(x.text);
            treeChanged(repo, x.path, sha);
          }
          return pathOf();
        } catch (e) {
          const stale = files.filter((x) => e.paths?.includes(fullPath(repo, x.path))).map((x) => x.path);
          const names = (paths) => paths.map(shownName).join(", "), both = e.onDevice ? [] : stale.filter((p) => copyStatus(repo, p));
          hint.textContent = stale.length
            ? [`Not started${e.onDevice && !isLocal(repo) ? "" : ", and nothing was saved"}. Changed on ${e.onDevice ? "this device" : "GitHub"} meanwhile: ${names(stale)}.`,
              both.length ? `Also changed on this device: ${names(both)}. Open and save ${both.length === 1 ? "it" : "them"} first.` : "",
              e.onDevice ? "Reload and start the sprint again." : `${both.length ? "Then reload" : "Reload"} from GitHub and start the sprint again.`].filter(Boolean).join(" ")
            : e.status === 422 || e.status === 409 ? (isLocal(repo) ? "Not started: the notes changed on this device. Reload and try again." : "Not started: GitHub has newer changes. Reload from GitHub and try again.")
            : `Not started: ${e.message}`;
          hint.classList.add("bad");
          return false;
        }
      } },
    ],
    onOpen: ({ buttons }) => { createBtn = buttons[1]; update(); updateTotal(); name.focus(); },
  });
  if (!created) return;
  location.hash = hrefFor(repo, created);
  toast(`Started ${shownName(created)}`, "ok");
}

/** The sprint picker's list: the current sprint first, then the next, then the rest, the latest first. */
function sprintList(f, field, setup, paths, lists) {
  const id = `tf-list-${field.prop}`;
  const known = sprintNotes(f.repo, setup).notes;
  const options = known
    ? sprintChoices(sprints(known, isoDate())).map((s) => h("option", { value: s.name, label: s.when === "now" || s.when === "next"
      ? `${WHEN[s.when]}${s.start ? `: ${shortDay(s.start)} – ${shortDay(s.end)}` : ""}` : s.start ? shortDay(s.start, true) : "" }))
    : paths.filter((p) => isSprintNote(setup, p)).map((p) => h("option", { value: shownName(p) }));
  lists.push(h("datalist", { id }, options));
  return id;
}

/** The value of a property as a control shows it. */
function shownValue(raw) {
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  if (Array.isArray(raw)) return raw.join(", ");
  return raw == null ? "" : String(raw);
}

/** Link only to a saved parent task in this vault, including values saved as a task ID. */
function parentTaskLink(f, setup, props) {
  const field = setup.fields.find(x => x.key === "part_of" && x.on);
  const value = field && props?.[field.prop];
  if (!String(value ?? "").trim()) return null;
  const tree = app.trees.get(f.repo.id), known = taskNotes(f.repo, setup).notes ?? [];
  const target = findTask(known, value)?.path || tree?.index.resolve(linkTarget(value), f.path);
  if (!target || target === f.path || !tree?.files.has(target) || !isSetupTask(setup, target)) return null;
  return h("a", { class: "btn ghost small task-parent-link", href: hrefFor(f.repo, target),
    "aria-label": "Open parent task " + shownName(target), title: "Open " + shownName(target) }, icon("up"), "Open parent");
}

/** The setup's fields that are on, as pickers and inputs in named groups over a task's text. Each change saves that one line. */
function taskForm(f, setup) {
  const props = noteProps(f.text);
  const tree = app.trees.get(f.repo.id);
  const notes = tree ? [...tree.files.keys()].filter((p) => /\.md$/i.test(p) && p !== f.path) : [];
  const login = store.get("user")?.login || "";
  const lists = [];
  const listFor = (field, values) => {
    const id = `tf-list-${field.prop}`;
    lists.push(h("datalist", { id }, [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b)).map((v) => h("option", { value: v }))));
    return id;
  };
  // Relations are added and taken out in their own box, which shows them both ways.
  const cells = (field) => {
    const cur = shownValue(props[field.prop]).trim();
    const id = `tf-${field.prop}`;
    let control;
    if (field.kind === "choice") {
      const known = field.values.some((v) => v.toLowerCase() === cur.toLowerCase());
      const options = cur && !known ? [cur, ...field.values] : field.values;
      control = h("select", { class: "input", id },
        h("option", { value: "", selected: !cur }, "—"),
        options.map((o) => h("option", { value: o, selected: o.toLowerCase() === cur.toLowerCase() }, o)));
    } else {
      const link = ["task", "sprint", "link"].includes(field.kind);
      let list = null;
      if (field.kind === "task") list = parentList(f, field, setup, notes, lists);
      else if (field.kind === "sprint") list = sprintList(f, field, setup, notes, lists);
      else if (field.kind === "link") list = listFor(field, notes.map(shownName));
      else if (field.key === "assignee") {
        list = "tf-list-" + field.prop;
        lists.push(assigneeList(f.repo, list));
      } else if (field.kind === "person") list = listFor(field, [login, cur]);
      control = h("input", {
        class: "input", id, list,
        type: field.kind === "date" ? "date" : field.kind === "number" ? "number" : "text",
        step: field.kind === "number" ? "any" : null,
        value: link ? linkName(cur) : cur,
        placeholder: link ? "A page's name" : field.kind === "person" ? "Who" : "",
        autocomplete: "off", spellcheck: "false",
      });
    }
    control.addEventListener("change", () => setTaskField(f, field, control.value, control));
    const unit = field.kind === "number" && field.unit ? h("small", { class: "muted" }, ` (${field.unit})`) : null;
    const parentLink = field.key === "part_of" ? parentTaskLink(f, setup, props) : null;
    return [h("label", { class: "tf-label", for: id }, field.label, unit), parentLink ? h("div", { class: "tf-parent-control" }, control, parentLink) : control];
  };
  const groups = taskFieldGroups(setup);
  if (!groups.length) return null;
  // One grid for all the groups, so their columns line up.
  const grid = h("div", { class: "tf-grid" }, groups.map((group, i) => h("div", { class: "tf-group", role: "group", "aria-labelledby": `tfgroup-${i}` },
    h("div", { class: "tf-group-name", id: `tfgroup-${i}` }, group.name), group.fields.flatMap(cells))));
  return h("section", { class: "task-form", "aria-label": "Task fields" }, grid, taskPauseControls(f, setup, props), lists);
}

/** Pause is task-field chrome. It records a single note, keeping its assignee and child notes as saved. */
function taskPauseControls(f, setup, props) {
  const statusKey = fieldProp(setup, "status"), status = String(props[statusKey] ?? "").trim().toLowerCase();
  const paused = isPaused(props, statusKey), active = canPause(props, { statusKey, done: value => isDoneStatus(value, setup) });
  const children = taskNotes(f.repo, setup).notes ?? [];
  const tree = app.trees.get(f.repo.id);
  const derived = !paused && String(props[fieldProp(setup, "type")] ?? "").toLowerCase() === "epic" && epicPaused(
    [{ path: f.path, props }, ...children.filter(n => n.path !== f.path)], f.path,
    { statusKey, typeKey: fieldProp(setup, "type"), parentKey: fieldProp(setup, "part_of"), target: linkTarget,
      resolve: (target, from) => tree.index.resolve(target, from), done: value => isDoneStatus(value, setup) });
  let total;
  try { total = pausedMinutes(props); } catch (e) { total = e.message; }
  const recorded = aiMinutes(props.work_time);
  if (!paused && !active && !derived && !total && recorded == null) return null;
  return h("div", { class: "task-pause" },
    derived ? h("span", { class: "chip task-effective-status" }, "Paused: all open parts are paused") : null,
    derived ? h("small", { class: "muted" }, "Resume a part to restart that work; this epic keeps its own saved status.") : null,
    canEdit(f) && (paused || active) ? h("button", { class: "btn small task-pause-action", type: "button",
      disabled: !!f.dirty || !!f.imageUpload, onclick: event => saveTaskPause(f, setup, event.currentTarget, paused ? "resume" : "pause") }, paused ? "Resume" : "Pause") : null,
    paused || total ? h("span", { class: "muted task-paused-time" }, typeof total === "number" ? `Paused time: ${aiTimeLabel(total)}` : total) : null,
    recorded != null ? h("span", { class: "muted task-active-time" }, `Recorded AI work: ${aiTimeLabel(recorded)}`) : null);
}

/** A fresh revision and one write keep pause fields atomic; typing while a write finishes stays in the editor. */
const saveTaskPause = (f, setup, control, action) => whileSaving(() => inTurn(f.repo, f.path, control, () => pauseTask(f, setup, control, action)));
async function pauseTask(f, setup, control, action, targetStatus = null) {
  if (!canEdit(f)) return;
  const stopped = () => app.file !== f || f.dirty;
  const sayStopped = () => toast(`Not changed: ${shownName(f.path)} was ${app.file !== f ? "closed" : "edited"} before its pause state was saved.`, "error");
  if (app.file !== f) return sayStopped();
  if (f.dirty || f.imageUpload || hasCaptureDraft(f)) return toast("Save your edits and ideas before changing the pause state.", "info");
  control.disabled = true;
  try {
    const data = await gh.readText(f.repo, fullPath(f.repo, f.path), { fresh: true, readOnly: true });
    if (stopped()) return sayStopped();
    if (data.sha !== f.sha || toLf(data.text) !== toLf(f.saved)) throw Error("This task changed. Reload it before changing the pause state.");
    const statusKey = fieldProp(setup, "status");
    const entries = pauseEdits(noteProps(data.text), { statusKey, action, done: value => isDoneStatus(value, setup) });
    if (targetStatus != null) entries[0] = [statusKey, targetStatus];
    const next = await withWorkSprint(f.repo, f.path, withProps(data.text, entries));
    const sprintKey = fieldProp(setup, "sprint");
    if (noteProps(next)[sprintKey] !== noteProps(data.text)[sprintKey]) entries.push([sprintKey, noteProps(next)[sprintKey]]);
    if (stopped()) return sayStopped();
    const id = String(noteProps(data.text).id ?? "").trim();
    const result = await gh.writeText(f.repo, fullPath(f.repo, f.path), next, data.sha,
      `${id ? id + ": " : ""}${action === "pause" ? "paused" : "pause ended"} from ${APP_NAME}`);
    wroteCommit(f.repo, result);
    baseCache("baseProps", f.repo)[result.sha] = noteProps(next);
    treeChanged(f.repo, f.path, result.sha);
    keepWritten(f, result.sha, next, (text) => withProps(text, entries));
    if (app.file === f) {
      if (f.editor) setEditorText(f.editor, f.text);
      updateDirty();
      if (!f.dirty) flushDraft();
      if (taskTurn(f.repo, f.path)?.count > 1) redrawNote(); // once the changes that wait are saved too
      else renderPreview();
    }
    checkInboxDot(f.repo);
    toast(action === "pause" ? "Task paused." : `Pause ended${resultNote(setup, noteProps(next)[statusKey], next)}.`, "ok");
  } catch (e) {
    toast(e.isConflict ? "This task changed. Reload it before changing the pause state." : `Not changed: ${e.message}`, "error");
  } finally { if (control.isConnected) { control.disabled = false; if (control.tagName === "SELECT") control.value = String(noteProps(f.text)[fieldProp(setup, "status")] ?? ""); } }
}

/**
 * The parent picker's list: every task by its ID and name ("C-12 Pick a name"), leaving out this task
 * and the ones under it, which can't be its parent. Until the tasks' properties are read, just their names.
 */
function parentList(f, field, setup, paths, lists) {
  const id = `tf-list-${field.prop}`;
  const tree = app.trees.get(f.repo.id);
  const known = taskNotes(f.repo, setup).notes;
  const notes = known ?? paths.filter((p) => isSetupTask(setup, p)).map((p) => ({ path: p, props: {} }));
  const resolve = (t, from) => tree.index.resolve(t, from);
  const options = notes
    .filter((n) => n.path !== f.path && (!known || !parentProblem(known, f.path, n.path, { prop: field.prop, resolve })))
    .map((n) => { const tid = String(n.props.id ?? "").trim(); return tid ? `${tid} ${shownName(n.path)}` : shownName(n.path); })
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  lists.push(h("datalist", { id }, options.map((v) => h("option", { value: v }))));
  return id;
}

/** A field's new value in words: a page's name, or the names in a list; `none` when it's empty. */
const saidValue = (v, none) => (Array.isArray(v) ? (v.length ? v.map(linkName).join(", ") : none) : v ? linkName(v) : none);

/** What was just written is the saved version now, also of a note left meanwhile: the next change waiting for it starts from there. */
function keepWritten(f, sha, next, change) {
  f.sha = sha;
  f.saved = next;
  // Typed into the editor meanwhile: those edits stay, with the new properties in them.
  f.text = f.dirty ? change(f.text) : next;
}

/**
 * One field changed on the open task. With no unsaved edits it's one commit of that one line, at once;
 * with some, the line changes in the text and Save keeps it with the rest. `input` can be a function that
 * makes the value when its turn comes, from what the change before it left (a list of relations).
 */
const setTaskField = (f, field, input, control) => whileSaving(() => inTurn(f.repo, f.path, control, () => saveTaskField(f, field, input, control)));
async function saveTaskField(f, field, input, control) {
  // The form can be older than the fields: the value goes where the field is kept now.
  const label = field.label;
  field = taskSetupOf(f.repo)?.fields.find((x) => x.key === field.key);
  if (!field) return toast(`Not changed: tasks have no field “${label}” any more.`, "error");
  // A note left while its change waited: its unsaved edits are a draft, so the field goes into the saved version.
  const left = app.file !== f, before = left ? toLf(f.saved) : f.text;
  if (typeof input === "function") input = input(field, noteProps(before));
  if (field.key === "status") {
    const setup = taskSetupOf(f.repo), current = noteProps(before), status = String(input).trim().toLowerCase();
    if (isPausedStatus(status) && !isPaused(current, field.prop)) return pauseTask(f, setup, control, "pause", input);
    if (isPaused(current, field.prop) && !isPausedStatus(status)) return pauseTask(f, setup, control, "resume", input);
  }
  // A parent task is picked by its ID or name, and can't be the task itself or one under it.
  if (field.kind === "task" && String(input ?? "").trim()) {
    const setup = taskSetupOf(f.repo);
    const notes = setup ? taskNotes(f.repo, setup).notes : null;
    if (notes) {
      const tree = app.trees.get(f.repo.id);
      const undo = () => { control.value = linkTarget(noteProps(f.text)[field.prop]); };
      const task = findTask(notes, input);
      if (!task) { undo(); return toast(`${field.label}: no task is called “${linkName(input)}”.`, "error"); }
      const problem = parentProblem(notes, f.path, task.path, { prop: field.prop, resolve: (t, from) => tree.index.resolve(t, from) });
      if (problem) { undo(); return toast(problem, "error"); }
      input = shownName(task.path);
      control.value = input;
    }
  }
  const value = fieldValue(field, input);
  if (value == null) return toast(`${field.label}: that isn't a ${field.kind === "date" ? "date" : "number"}.`, "error");
  const assigned = field.key === "assignee" && value !== shownValue(noteProps(before)[field.prop]).trim();
  const entries = [[field.prop, value], ...(assigned ? assignmentEdits(value) : [])];
  let next;
  try {
    next = await withWorkSprint(f.repo, f.path, withProps(before, entries));
    for (const prop of [fieldProp(taskSetupOf(f.repo), "sprint"), fieldProp(taskSetupOf(f.repo), "assignee"), ASSIGNMENT_ID]) {
      if (noteProps(next)[prop] !== noteProps(before)[prop]) entries.push([prop, noteProps(next)[prop]]);
    }
  } catch (e) { return toast(`Not changed: ${e.message}`, "error"); }
  if (next === toLf(before)) return;
  return writeProperty(f, { label, next, before, left, control, change: (text) => withProps(text, entries), said: saidValue(value, "cleared"),
    note: field.key === "status" ? resultNote(taskSetupOf(f.repo), value, next) : "",
    message: field.key === "assignee" ? field.prop + " updated" : field.prop + " set to " + saidValue(value, "nothing"), written: () => { if (assigned) checkInboxDot(f.repo); } });
}

/** What a task's new status says more when the task is finished and its Review section holds no test result: it's still allowed. */
const resultNote = (setup, status, text) => (isFinishedStatus(status, setup) && lacksResult(text) ? " \u00b7 no test result saved" : "");

/**
 * Keeps a changed property of a note (`next`, made by `change` from the text `before`): in one commit of its own, or in
 * the text when it has other unsaved edits. `left`: the note was closed already when the change began.
 */
async function writeProperty(f, { label, said, message, next, before, left, change, control, written = null, note = "" }) {
  // Typed, or left, meanwhile.
  if (!left && app.file !== f) next = change(f.saved);
  else if (!left && f.text !== before) next = change(f.text);
  if (app.file !== f && !f.sha) return toast(`Not changed: ${shownName(f.path)} was closed before it was saved.`, "error");
  // Now, unless another field is being typed in or waits for its turn: then after that.
  const redraw = () => {
    const now = document.activeElement;
    if (taskTurn(f.repo, f.path)?.count > 1 || (now !== control && now?.matches(".preview .task-form input:not([type=checkbox])"))) {
      control.disabled = false;
      return redrawNote();
    }
    const scroll = $("#main").scrollTop;
    renderPreview();
    $("#main").scrollTop = scroll;
  };
  if (app.file === f && (f.dirty || !f.sha)) {
    f.text = next;
    if (f.editor) setEditorText(f.editor, next);
    updateDirty();
    redraw();
    return toast(`${label} changed${note}. Save keeps it with your other changes.`);
  }
  control.disabled = true;
  try {
    const id = String(noteProps(next).id ?? "").trim();
    const res = await gh.writeText(f.repo, fullPath(f.repo, f.path), next, f.sha,
      `${id ? id + ": " : ""}${message} from ${APP_NAME}`);
    wroteCommit(f.repo, res);
    baseCache("baseProps", f.repo)[res.sha] = noteProps(next);
    treeChanged(f.repo, f.path, res.sha);
    written?.();
    keepWritten(f, res.sha, next, change);
    if (app.file === f) {
      if (f.editor) setEditorText(f.editor, f.text);
      updateDirty();
      if (!f.dirty) flushDraft();
      redraw();
    }
    toast(`${label}: ${said}${note}`, "ok");
  } catch (e) {
    toast(e.isConflict ? `Not changed: ${shownName(f.path)} changed on ${savedOn(f.repo)}. Reload it first.` : `Not changed: ${e.message}`, "error");
    if (control.isConnected) {
      control.disabled = false;
      if (document.activeElement === document.body) control.focus(); // what was typed stays, for another try
    }
  }
}

/** Changes one property that isn't a task's field, saved in the same way; `right` says whether the new text's properties are as meant. */
const setProperty = (f, { change, right, ...rest }, control = h("button")) => whileSaving(() => inTurn(f.repo, f.path, control, async () => {
  if (!canEdit(f)) return;
  const left = app.file !== f, before = left ? toLf(f.saved) : f.text, next = change(before);
  if (!right(next)) return toast("Not changed: this note's properties can't be read. Correct them in Edit mode first.", "error");
  if (next !== toLf(before)) await writeProperty(f, { ...rest, change, next, before, left, control });
}));

/** Save the current source, including unsaved edits, as a separate file. */
async function exportNote() {
  const f = app.file;
  if (f?.kind !== "md") return;
  const native = typeof globalThis.showSaveFilePicker === "function";
  const format = h("select", { id: "note-copy-format", class: "input" },
    h("option", { value: "md" }, "Markdown (.md)"), h("option", { value: "txt" }, "Plain text (.txt)"),
    h("option", { value: "pdf" }, "PDF (.pdf)"));
  const status = h("p", { role: "status", class: "muted" });
  const destination = h("p", { class: "muted" });
  let active = true;
  const updateDestination = () => {
    destination.textContent = format.value === "pdf" ? "PDF downloads a formatted, expanded copy. PDF text cannot be selected or searched."
      : native ? "Choose a name and destination in the next dialog."
      : "Your browser will download the copy. Its download settings decide where it is saved.";
  };
  format.addEventListener("change", updateDestination);
  updateDestination();
  await modal({ title: "Export", cls: "export-modal", body: [
    h("p", {}, f.dirty ? "This copy includes your unsaved edits. Your note and its draft stay as they are." : "Your note stays as it is."),
    h("p", {}, "Markdown and plain text keep the complete note source, including properties. Images stay as links."),
    h("label", { for: "note-copy-format" }, "File format"), format,
    destination, status,
  ], buttons: [{ label: "Cancel", value: false }, { label: "Export", kind: "primary", icon: "download", canLeave: true, onclick: async () => {
    if (app.file !== f) { status.textContent = "The open note changed. Close this dialog and try again."; return false; }
    const menuButton = $("#export-note-btn");
    menuButton.disabled = true;
    try {
      if (format.value === "pdf") {
        // Flush unsaved edits into the preview without saving the note or its draft.
        renderPreview();
        status.textContent = "Preparing PDF...";
        const blob = await exportPdf({ preview: f.dom.preview, title: shownName(f.path), isCurrent: () => active && app.file === f, drawDiagram: src => diagramSvg(src, "pdf") });
        if (!active || app.file !== f) return false;
        await saveNoteCopy({ name: shownName(f.path) + ".pdf", blob }, { picker: null });
        toast("PDF download started. Your note is unchanged.", "ok");
        return true;
      }
      // This call reaches the native picker before awaiting anything, preserving the click's user activation.
      const result = await saveNoteCopy(noteCopy(f.path, f.text, format.value));
      if (result === "cancelled") { status.textContent = "Cancelled. Your note and draft are unchanged."; return false; }
      toast(result === "saved" ? "Copy saved. Your note is unchanged." : "Copy download started. Your note is unchanged.", "ok");
      return true;
    } catch (error) { status.textContent = "Copy not saved: " + error.message; return false; }
    finally { menuButton.disabled = false; }
  } }], onOpen: ({ dlg }) => {
    dlg.addEventListener("close", () => { active = false; });
    format.focus();
  } });
}

// ---- the top tasks to start: in a ```top-tasks block, on an inbox or any other page ----

/** A deferred task can be shown as free before any change is written to the note. */
const returnFromWaiting = (note, days, today) => waitingReady(note.props, days, today)
  ? { ...note, props: { ...note.props, status: "To Do" }, backFromWaiting: true }
  : note;

/** A paused task coming back clears what its pause wrote. */
const clearWaitingDate = (props) => pauseClears(props);

/** One look-up per tree version and options, so typing in the inbox doesn't redo it. */
const suggestLoads = new Map();
function loadSuggestions(repo, areas, who, count, sprintMode, order, waitDays) {
  const tree = app.trees.get(repo.id);
  const today = isoDate();
  const key = `${repo.id}:${tree.version}:${areas.join(",")}:${who}:${count}:${sprintMode}:${order}:${today}:${waitDays}`;
  if (!suggestLoads.has(key)) {
    for (const k of suggestLoads.keys()) if (k.startsWith(`${repo.id}:`)) suggestLoads.delete(k);
    const load = baseNotes(repo, tree, [...tree.files.keys()].filter(isTaskPath))
      .then(async (notes) => {
        // `sprint: off` (or no sprint line) takes from every task, sprints or not.
        const sprint = sprintMode === "off" ? null : await suggestSprints(repo, tree).catch(() => null);
        const resolve = (t, from) => tree.index.resolve(t, from);
        // A task blocked by an open task waits for it: it isn't suggested.
        const setup = await loadTaskSetup(repo).catch(() => null);
        const blocked = blockedTasks(notes, { setup, resolve });
        // `current-only` never reaches into the next sprint, and with no sprint running it has nothing to show.
        const only = sprintMode === "current-only";
        const available = notes.map((note) => returnFromWaiting(note, waitDays, today));
        const fromSprint = !sprint ? null : only && !sprint.now ? []
          : sprintSuggestions(available, { areas, count, prop: sprint.prop, now: sprint.now?.path, next: only ? null : sprint.next?.path, resolve, blocked, order });
        const free = fromSprint ?? suggestTasks(available, { areas, count, blocked, order });
        const returned = new Set(free.filter((note) => note.backFromWaiting).map((note) => note.path));
        const people = who ? await loadPeople(repo).catch(() => []) : [];
        const whoLogin = people.find((person) => foldName(person.name) === foldName(who))?.login ?? "";
        const shown = {
          mine: claimedTasks(notes, who, whoLogin), whoLogin, free,
          waiting: waitingTasks(notes, { areas, owner: who, login: whoLogin, order }).filter((note) => !returned.has(note.path)), allAreas: taskAreas(notes),
          sprint: fromSprint && (sprint.now || sprint.next) ? sprint : null,
          noSprintNow: !!fromSprint && only && !sprint.now, setup,
        };
        // Only the tasks shown are read whole, to tell whether each can be started now.
        const paths = [...shown.mine, ...shown.free, ...shown.waiting].map((n) => n.path);
        shown.states = await taskStates(repo, tree, paths).catch(() => new Map());
        return shown;
      });
    suggestLoads.set(key, load);
    load.catch(() => suggestLoads.delete(key));
  }
  return suggestLoads.get(key);
}

/** Include the current person and today's sprint in the same save as active task work. */
async function withWorkSprint(repo, path, text) {
  if (!text) return text;
  const setup = await loadTaskSetup(repo), props = noteProps(text);
  if (!isSetupTask(setup, path)
    || String(props[fieldProp(setup, "status")] ?? "").trim().toLowerCase() !== "in progress"
    || String(props[fieldProp(setup, "type")] ?? "").trim().toLowerCase() === "epic") return text;
  let edits = [];
  if (workAssigneeProps(props, { setup, person: "check" }).length) {
    const login = loginFor(repo);
    let person = "";
    if (login) {
      const people = await loadPeople(repo).catch(() => []);
      person = people.find((p) => p.login.toLowerCase() === login.toLowerCase())?.name || "@" + login;
    } else if (isLocal(repo)) {
      // A local vault has no account; its configured own inbox supplies the explicit owner.
      const inbox = inboxOf(repo);
      const notes = inbox ? await loadInboxNotes(repo) : [];
      person = String(notes.find((n) => n.path === inbox)?.props.owner ?? "").trim();
    }
    edits = workAssigneeProps(props, { setup, person });
    if (edits.length) edits.push(...assignmentEdits(person));
  }
  if (sprintField(setup)) {
    const tree = app.trees.get(repo.id) ?? await loadTree(repo);
    const sprint = await suggestSprints(repo, tree);
    edits.push(...workSprintProps(props, { setup, current: sprint?.now }));
  }
  return withProps(text, edits);
}

/** The sprint property and current/next sprints; no current choice when dates overlap. */
async function suggestSprints(repo, tree) {
  const setup = await loadTaskSetup(repo);
  const field = sprintField(setup);
  if (!field) return null;
  const paths = [...tree.files.keys()].filter((p) => isSprintNote(setup, p));
  if (!paths.length) return null;
  const list = sprints(await baseNotes(repo, tree, paths), isoDate());
  const active = list.filter((s) => s.when === "now");
  return { prop: field.prop, now: active.length === 1 ? active[0] : null, next: list.find((s) => s.when === "next") ?? null };
}

/** One look-up per tree version and owner, so typing in the inbox doesn't redo it. */
const questionLoads = new Map();
function loadQuestions(repo, who, login) {
  const tree = app.trees.get(repo.id);
  const key = `${repo.id}:${tree.version}:${who}:${login}`;
  if (!questionLoads.has(key)) {
    for (const k of questionLoads.keys()) if (k.startsWith(`${repo.id}:`)) questionLoads.delete(k);
    const load = baseNotes(repo, tree, [...tree.files.keys()].filter(isTaskPath)).then(async (notes) => {
      const tasks = questionTasks(notes, who, login);
      // Only the tasks with a question are read whole, to see whether an answer is written on them yet.
      const inboxes = await loadInboxNotes(repo);
      const person = vaultPeople(inboxes).find((p) => foldName(p.name) === foldName(who) && (!login || p.login.toLowerCase() === login.toLowerCase()));
      const agent = vaultAgents(inboxes).find((a) => a.path === person?.path)?.login || "";
      const answers = await taskAnswers(repo, tree, tasks.map((t) => t.path), { login: person?.login || login, agent }).catch(() => new Map());
      return tasks.map((t) => ({ ...t, answer: answers.get(t.path) ?? "" }));
    });
    questionLoads.set(key, load);
    load.catch(() => questionLoads.delete(key));
  }
  return questionLoads.get(key);
}

// ---- mentions: `@login` ----

/** The vault's people, from its inboxes' `github` and `owner`: one look-up per tree version. */
const peopleLoads = new Map();
const collaboratorLoads = new WeakMap();

function loadCollaborators(repo) {
  if (isLocal(repo) || !canWrite(repo) || !app.token) return Promise.resolve([]);
  if (!collaboratorLoads.has(gh)) collaboratorLoads.set(gh, new Map());
  const known = collaboratorLoads.get(gh);
  const key = (repo.owner + "/" + repo.repo).toLowerCase();
  if (!known.has(key)) known.set(key, gh.collaborators(repo).catch(() => []));
  return known.get(key);
}

/** An assignee suggestion list that updates while the input remains usable. */
function assigneeList(repo, id) {
  const list = h("datalist", { id });
  const login = loginFor(repo);
  let people = [];
  let collaborators = [];
  const draw = () => fill(list, assigneeOptions(people, collaborators, login)
    .map(({ value, label }) => h("option", { value, label: label || null })));
  draw();
  loadPeople(repo).then((known) => { people = known; draw(); }).catch(() => {});
  loadCollaborators(repo).then((known) => { collaborators = known; draw(); });
  return list;
}
/** The vault's inbox notes, read once per tree version: the people and their agents come from them. */
function loadInboxNotes(repo) {
  const tree = app.trees.get(repo.id);
  if (!tree) return Promise.resolve([]);
  const key = `${repo.id}:${tree.version}`;
  if (!peopleLoads.has(key)) {
    for (const k of peopleLoads.keys()) if (k.startsWith(`${repo.id}:`)) peopleLoads.delete(k);
    const paths = inboxCandidates([...tree.files.keys()], repo.inbox, repo.inboxes || "");
    const load = paths.length ? baseNotes(repo, tree, paths) : Promise.resolve([]);
    peopleLoads.set(key, load);
    load.catch(() => peopleLoads.delete(key));
  }
  return peopleLoads.get(key);
}
function loadPeople(repo) {
  return loadInboxNotes(repo).then(vaultPeople);
}
/** Everyone `@` can mention: the people, then their agents (`agent_mention`), then the groups (`@all`). Not for assignees. */
function loadMentionable(repo) {
  return loadInboxNotes(repo).then((notes) => [...vaultPeople(notes), ...vaultAgents(notes), ...vaultGroups(notes)]);
}

/** The repo's tasks that have an ID ([{ id, path, name }], `taskIds`), once they're read: for task links and the task picker. */
async function loadTaskIds(repo) {
  const entry = taskNotes(repo, await loadTaskSetup(repo));
  if (!entry.notes) await entry.load;
  return taskIds(entry.notes);
}

/**
 * Each task ID in a task's sections (`C-42`, a `span.task-ref` from src/markdown.js) becomes a link to that task,
 * with its name as the tooltip; an ID no task has stays plain text. The note's text isn't changed.
 */
function fillTaskRefs(root, repo) {
  const spans = [...root.querySelectorAll("span.task-ref")];
  if (!spans.length) return;
  loadTaskIds(repo).then((tasks) => {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    for (const span of spans) {
      const t = byId.get(span.dataset.taskId);
      if (!t || !span.isConnected) continue;
      span.replaceWith(h("a", { class: "wikilink task-ref", href: hrefFor(repo, t.path), "data-path": t.path, title: t.name }, span.textContent));
    }
  }, () => {});
}

/**
 * Each `@login` of a person with an inbox becomes a link to that inbox, and each `@name` of their agent
 * (`agent_mention`) a link to the same inbox, which the agent sorts. A group (`@all`) has no page of its own: it
 * says who is in it, also when pressed. Any other stays plain text.
 */
function fillMentions(root, repo) {
  const spans = [...root.querySelectorAll("span.mention")];
  if (!spans.length) return;
  loadMentionable(repo).then((people) => {
    const byLogin = new Map(people.map((p) => [p.login.toLowerCase(), p]));
    for (const span of spans) {
      const p = byLogin.get(String(span.dataset.login).toLowerCase());
      if (!p || !span.isConnected) continue;
      if (p.group) {
        // Not a <button>: the PDF export leaves those out.
        const said = `${p.name}: ${p.members.map((m) => m.name).join(", ")}`, tell = () => toast(said, "info", 6000);
        span.replaceWith(h("span", { class: "mention group", role: "button", tabindex: "0", title: said, onclick: tell,
          onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tell(); } } }, span.textContent));
        continue;
      }
      const title = p.agent ? `${p.name}: it finds this when it sorts ${p.owner}'s inbox` : `${p.name}'s inbox`;
      span.replaceWith(h("a", { class: p.agent ? "mention agent" : "mention", href: hrefFor(repo, p.path), title }, `@${span.dataset.login}`));
    }
  }, () => {});
}

/** Every mention in a note (`findMentions`), from its whole text: cached by blob sha, like `taskStates`. */
async function noteMentions(repo, tree, paths) {
  // Older scans missed mentions in named sections, then replies posted as dated comments, then who wrote an `@all`: they're rebuilt.
  for (const old of ["mentions", "mentions2", "mentions3", "mentions4"]) store.remove(`${old}:${repo.id}`);
  const cache = baseCache("mentions5", repo);
  const missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
  if (missing.length) {
    for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = findMentions(text);
    const live = new Set(tree.files.values());
    keepBaseCache("mentions5", repo, (sha) => live.has(sha));
  }
  return new Map(paths.map((p) => [p, cache[tree.files.get(p)] ?? []]));
}

/** One look-up per tree version and login: every note is read once (then cached), and the notes with a mention get their dates. */
const mentionLoads = new Map();
function loadMentions(repo, login) {
  const tree = app.trees.get(repo.id);
  const key = `${repo.id}:${tree.version}:${login.toLowerCase()}`;
  if (!mentionLoads.has(key)) {
    for (const k of mentionLoads.keys()) if (k.startsWith(`${repo.id}:`)) mentionLoads.delete(k);
    const paths = [...tree.files.keys()].filter((p) => /\.md$/i.test(p));
    const load = Promise.all([noteMentions(repo, tree, paths), loadInboxNotes(repo)]).then(async ([all, inboxes]) => {
      const groups = vaultGroups(inboxes);
      const found = [];
      for (const [path, list] of all) for (const m of mentionsOf(list, login, groups)) found.push({ ...m, path });
      const dates = await lastCommitDates(repo, tree, [...new Set(found.map((m) => m.path))]).catch(() => new Map());
      for (const m of found) m.date = dates.get(m.path) ?? null;
      found.sort((a, b) => (b.date ?? 0) - (a.date ?? 0) || a.path.localeCompare(b.path) || a.line - b.line);
      return { found, read: paths.length };
    });
    mentionLoads.set(key, load);
    load.catch(() => mentionLoads.delete(key));
  }
  return mentionLoads.get(key);
}

/** `loadMentions`, each mention on a task note with its task's ID (`mentionTaskIds`), for the Needs attention rows. */
async function loadMentionsWithIds(repo, login) {
  const tasks = loadTaskSetup(repo).then(async (setup) => {
    const entry = taskNotes(repo, setup);
    await entry.load;
    return entry.notes ?? [];
  }).catch(() => []);
  const [loaded, notes] = await Promise.all([loadMentions(repo, login), tasks]);
  return { ...loaded, found: mentionTaskIds(loaded.found, notes) };
}

/** Apply a change from an inline note control and keep the reader's place. */
function applyPreviewEdit(f, next) {
  if (app.file !== f || next === f.text || f.locked) return false;
  f.text = next;
  if (f.editor) setEditorText(f.editor, f.text);
  updateDirty();
  const scroll = $("#main").scrollTop;
  renderPreview();
  $("#main").scrollTop = scroll;
  return true;
}

function noteAddForm(field, className, label, onAdd, read = () => field.value) {
  return h("form", { class: `note-add ${className}`, onsubmit: (e) => {
    e.preventDefault();
    const text = read().trim();
    if (text) onAdd(text);
  } }, field, h("button", { class: "btn small", type: "submit" }, icon("plus"), label));
}

// ---- new tasks: a ```new-tasks block's box ----

/** A multiline composer adds several ideas or edits one item/the whole list without changing its owner. */
function hasCaptureDraft(f) {
  return [...(f?.newTaskDrafts?.values() ?? [])].some((draft) => draft.text.trim() && draft.text !== (draft.initial ?? ""));
}


// ---- comments: inline posting in a Markdown note ----

/** Whether a comment is typed but not posted; the mention the box starts a reply with doesn't count. */
function hasCommentDraft(f) {
  return !!f?.commentEditors?.some((c) => {
    const typed = c?.view.state.doc.toString().trim();
    return typed && typed !== c.suggested.trim();
  });
}

/** Text typed in the note's boxes: it's in neither the note nor its draft, so it goes when the note closes. */
const hasBoxText = (f) => hasCaptureDraft(f) || hasCommentDraft(f);

function fillComments(root, f) {
  const previous = f.commentEditors ?? [];
  const boxes = canEdit(f)
    ? root.querySelectorAll(':scope > section.note-section[data-section="comments"][data-start][data-close]') : [];
  previous.slice(boxes.length).forEach((editor) => editor?.view.destroy());
  f.commentEditors = [];
  if (!boxes.length) return null;

  const source = f.text;
  const lines = source.split("\n");
  const login = isLocal(f.repo) ? "" : ownerTokens()[f.repo.owner.toLowerCase()]?.login || store.get("user")?.login || "";
  let focused = null;
  boxes.forEach((box, index) => drawPart(() => {
    const start = Number(box.dataset.start), close = Number(box.dataset.close);
    const suggested = commentReply(lines.slice(start + 1, close).join("\n"), login);
    const old = previous[index];
    const field = old?.field ?? h("div", { class: "input comment-input" });
    const view = old?.view ?? createCommentEditor(field, suggested, () => loadMentionable(f.repo), () => loadTaskIds(f.repo));
    if (old && view.state.doc.toString() === old.suggested) setEditorText(view, suggested);
    if (view.hasFocus) focused = view;
    f.commentEditors[index] = { field, view, suggested };
    box.append(noteAddForm(field, "comment-add", "Post", (message) => {
      if (app.file !== f || !canEdit(f) || message === suggested.trim()) return;
      if (app.saving) return toast("Wait for the note to finish saving.", "info");
      if (f.text !== source) {
        renderPreview();
        return toast("The note changed. Review your comment and post it again.", "info");
      }
      const next = addComment(source, start, close, message, login);
      if (next === source) return toast("Close the Comments block in Edit before posting.", "info");
      const wasDirty = f.dirty;
      setEditorText(view, suggested);
      if (!applyPreviewEdit(f, next)) return;
      if (wasDirty) toast("Comment added to your draft. Save the note to post it.", "info");
      else save();
    }, () => view.state.doc.toString()));
  }, (e) => {
    f.commentEditors[index] ??= previous[index]; // what was typed there comes back with the next draw
    box.append(drawFailed("comment field", e));
  }));
  return focused;
}

// ---- optional private inbox overview: no source reads until explicitly enabled ----
const overviewPrefs = () => upgradeInboxOverview(store.get("inboxOverview"));
let overviewModule = null;
function loadOverviewModule() {
  return overviewModule ||= import("./inbox-overview-view.js").catch((e) => { overviewModule = null; throw e; });
}

function overviewSettings() {
  const prefs = overviewPrefs();
  const toggle = h("input", { type: "checkbox", checked: prefs.enabled, "aria-label": "Enable inbox overview" });
  toggle.addEventListener("change", async () => {
    if (toggle.checked && !prefs.repo) {
      toggle.checked = false;
      try { await openOverviewSetup(); } catch (e) { toast(e.message, "error"); }
      return;
    }
    if (!store.set("inboxOverview", { ...overviewPrefs(), enabled: toggle.checked })) {
      toggle.checked = !toggle.checked; toast("Can't keep this setting in this browser.", "error"); return;
    }
    if (!toggle.checked) store.remove("inboxOverviewSourceSettings");
    renderShortcuts();
  });
  return h("div", { class: "field overview-setting" }, h("label", { class: "checkline" }, toggle, "Inbox overview"),
    h("small", { class: "hint" }, "Off by default. A private read-only view of vaults you select. Open or refresh it to read those sources; act on each item in its original vault."),
    h("div", { class: "btn-row" }, h("button", { class: "btn small", type: "button", onclick: () => openOverviewSetup().catch((e) => toast(e.message, "error")) }, "Set up inbox overview"),
      prefs.enabled && prefs.repo ? h("a", { class: "btn small", href: hrefFor({ id: prefs.repo }, prefs.path) }, "Open overview") : null));
}

// ---- Settings › Look › Fonts ----

/** Fonts many devices have, offered while typing a font of your own; any installed font's name works. */
const COMMON_FONTS = ["Arial", "Calibri", "Cambria", "Consolas", "Courier New", "Garamond", "Georgia", "Helvetica",
  "Palatino Linotype", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana"];
let fontCanvas = null;
const fontFound = (name) => fontInstalled(name, (fontCanvas ||= document.createElement("canvas")).getContext("2d"));

/** The reading and editing fonts, each with its own choice, a font of your own, and a sample in that font. */
function fontSettings() {
  let prefs = fontPrefs();
  const VIEWS = [
    { view: "read", label: "Reading", sample: () => h("div", { class: "font-sample preview" },
      h("p", {}, h("strong", {}, "Notes for the week"), ": the quick brown fox jumps over the lazy dog. ",
        h("em", {}, "Italic"), ", ", h("code", {}, "code"), " and 0123456789.")) },
    { view: "edit", label: "Editing", sample: () => h("div", { class: "font-sample font-sample-edit" },
      "## Notes for the week\nThe quick brown fox jumps over the lazy dog. **Bold**, *italic*, `code`, 0123456789.") },
  ];
  const rows = VIEWS.map(({ view, label, sample: makeSample }) => {
    const now = prefs[view];
    const select = h("select", { class: "input", "aria-label": `${label} font` },
      ...FONT_CHOICES.map((c) => h("option", { value: c.id, selected: c.id === now.choice }, c.label)));
    const custom = h("input", { class: "input font-custom", type: "text", value: now.custom, list: "font-names",
      placeholder: "Font name, as installed", autocomplete: "off", spellcheck: "false", "aria-label": `${label}: the name of a font on this device`,
      hidden: now.choice !== "custom" });
    const sample = makeSample();
    const hint = h("small", { class: "hint font-found", "aria-live": "polite" });
    const show = () => {
      const typed = custom.value.trim();
      const pick = select.value === "custom" ? { choice: "custom", custom: typed } : { choice: select.value, custom: "" };
      sample.style.fontFamily = fontStack(pick);
      hint.classList.remove("bad");
      if (select.value !== "custom") { hint.textContent = ""; hint.hidden = true; return; }
      hint.hidden = false;
      if (!typed) hint.textContent = "Type the name of a font installed on this device. Until then, the app's default font shows.";
      else if (fontFound(typed)) hint.textContent = `${typed} is on this device.`;
      else { hint.textContent = `${typed} isn't on this device, so the app's default font shows instead.`; hint.classList.add("bad"); }
    };
    const save = () => {
      const value = select.value === "custom" ? { choice: "custom", custom: custom.value } : { choice: select.value, custom: custom.value };
      const next = upgradeFonts({ ...prefs, [view]: value });
      if (!store.set("fonts", next)) { toast("Can't keep this setting in this browser.", "error"); return; }
      prefs = next;
      applyFonts(prefs);
    };
    select.addEventListener("change", () => {
      custom.hidden = select.value !== "custom";
      if (!custom.hidden && !custom.value.trim()) custom.focus();
      save(); show();
    });
    const typed = debounce(() => { save(); show(); }, 250);
    custom.addEventListener("input", () => { show(); typed(); });
    show();
    return h("div", { class: "font-view" }, h("div", { class: "font-view-head" }, h("b", {}, label), select, custom), sample, hint);
  });
  return h("div", { class: "field font-setting" }, h("span", {}, "Fonts"), ...rows,
    h("datalist", { id: "font-names" }, ...COMMON_FONTS.map((n) => h("option", { value: n }))),
    h("small", { class: "hint" }, "Kept on this device only. Your notes don't change: only how they look here."));
}

/** A sample of code in every colour, shown under the choice, in the colours chosen. */
const CODE_SAMPLE = [
  [["comment", "// The tasks that are done"]],
  [["keyword", "const"], " ", ["function", "done"], " = (tasks: ", ["type", "Task"], "[]) =>"],
  ["  tasks.", ["function", "filter"], "((t) => t.", ["property", "status"], " === ", ["string", '"Done"'], ");"],
  [["keyword", "if"], " (", ["function", "done"], "(list).", ["property", "length"], " > ", ["number", "10"], ") ", ["function", "archive"], "();"],
];

/** The colours of the whole app: its own, or a scheme, kept for the person signed in on this device (src/app-colours.js). */
function appColourSettings() {
  const login = artLogin(), now = appColoursFor(login);
  const option = (s) => h("option", { value: s.id, selected: s.id === now }, s.label);
  const select = h("select", { class: "input app-colours-pick", id: "app-colours" },
    option(APP_COLOURS[0]),
    h("optgroup", { label: "Dark" }, ...APP_COLOURS.filter((s) => s.dark).map(option)),
    h("optgroup", { label: "Light" }, ...APP_COLOURS.filter((s) => s.dark === false).map(option)));
  select.addEventListener("change", () => {
    if (!keepAppColours(login, select.value)) { toast("Can't keep this setting in this browser.", "error"); select.value = appColoursFor(login); return; }
    applyColours(select.value);
  });
  return h("div", { class: "field app-colours-setting" }, h("span", {}, h("label", { for: "app-colours" }, "Colour scheme")), select,
    h("small", { class: "hint" }, "For the whole app. The app's own colours follow your device's light or dark; any other scheme stays the same in both. "
      + (login ? `Kept for ${login} on this device only.` : "Kept on this device only.")));
}

/** Which colours code is shown in: the app's own, or a scheme known from code editors, with a sample. */
function codeColourSettings() {
  const now = codeColours();
  const option = (s) => h("option", { value: s.id, selected: s.id === now }, s.label);
  const select = h("select", { class: "input code-colours-pick", id: "code-colours" },
    option(CODE_COLOURS[0]),
    h("optgroup", { label: "Dark code box" }, ...CODE_COLOURS.filter((s) => s.dark).map(option)),
    h("optgroup", { label: "Light code box" }, ...CODE_COLOURS.filter((s) => s.colours && !s.dark).map(option)));
  const sample = h("pre", { class: "code-sample", "aria-hidden": "true" },
    ...CODE_SAMPLE.flatMap((line, i) => [i ? "\n" : "",
      ...line.map((part) => (typeof part === "string" ? part : h("span", { class: `code-${part[0]}` }, part[1])))]));
  select.addEventListener("change", () => {
    if (!store.set("codeColours", select.value)) { toast("Can't keep this setting in this browser.", "error"); return; }
    applyCodeColours(select.value);
  });
  return h("div", { class: "field code-colours-setting" }, h("span", {}, h("label", { for: "code-colours" }, "Code colours")), select, sample,
    h("small", { class: "hint" }, "For code blocks in notes and for code files in the editor. The app's own colours go with the colour scheme above; any other choice brings its own background. Kept on this device only."));
}

/**
 * Whole width, the middle column or a custom width (a slider, or the handle on a note's right edge), for every note,
 * text file and base file on this device.
 */
function noteWidthSettings() {
  const CHOICES = [["full", "Whole width"], ["column", "Middle column"], ["custom", "Custom"]];
  const hint = h("small", { class: "hint" });
  const buttons = CHOICES.map(([value, label]) => h("button", { type: "button", "data-width": value }, label));
  // The slider goes from a narrow column to the room a note has beside the file list now.
  const room = () => {
    const w = $("#main")?.clientWidth || innerWidth;
    return Math.max(NOTE_WIDTH.min, Math.min(NOTE_WIDTH.max, Math.floor(w / NOTE_WIDTH.step) * NOTE_WIDTH.step));
  };
  // A width set in a wider window stays on the slider, so it isn't cut down just by opening Settings.
  const widest = () => Math.max(room(), customNoteWidth());
  const slider = h("input", { type: "range", id: "note-width-range", class: "line-length-range", min: String(NOTE_WIDTH.min), max: String(widest()),
    step: String(NOTE_WIDTH.step), value: String(customNoteWidth()), "aria-label": "Note width in pixels" });
  const value = h("output", { class: "line-length-value", for: "note-width-range", "aria-live": "polite" });
  const reset = h("button", { type: "button", class: "btn small ghost" }, "Back to whole width");
  const row = h("div", { class: "line-length-row note-width-row" }, slider, value, reset);
  const show = (now) => {
    for (const b of buttons) { const on = b.dataset.width === now; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
    row.hidden = now !== "custom";
    value.textContent = `${slider.value} px`;
    hint.textContent = now === "full"
      ? "A note uses all the room beside the file list. Kept on this device only."
      : now === "column"
        ? "A note stays in a column in the middle, with shorter lines. Kept on this device only."
        : "A note stays in a column in the middle, as wide as you set it. On a computer you can also drag the note's right edge; double-click it for the whole width. Text files are a little wider, and Edit mode with the reading view beside the editor has two columns this wide. On a phone a note uses the whole width. Kept on this device only.";
  };
  const choose = (width) => {
    if (!store.set("noteWidth", width)) { toast("Can't keep this setting in this browser.", "error"); return; }
    if (width === "custom") { slider.max = String(widest()); slider.value = String(customNoteWidth()); }
    applyNoteWidth(width);
    show(width);
  };
  for (const b of buttons) b.addEventListener("click", () => choose(b.dataset.width));
  reset.addEventListener("click", () => { choose("full"); buttons[0].focus(); });
  // The page follows the slider at once; the width is kept when it's let go (and from the keyboard, a moment later).
  const kept = debounce(() => {
    if (!store.set("noteWidthCustom", readNoteWidth(slider.value))) toast("Can't keep this setting in this browser.", "error");
  }, 250);
  slider.addEventListener("input", () => { value.textContent = `${slider.value} px`; applyNoteWidth("custom", readNoteWidth(slider.value)); kept(); });
  show(noteWidth());
  return h("div", { class: "field note-width-setting" }, h("span", {}, "Note width"),
    h("div", { class: "seg note-width-pick", role: "group", "aria-label": "Note width" }, ...buttons), row, hint);
}

/**
 * The night strip under the file list, the picture while a note loads (each the app's, the person's own, or none) and
 * the scenes on empty screens and above Settings (Show or Hide), kept for the person signed in on this device
 * (src/store.js: artFor, keepArt; src/own-art.js: their own pictures).
 */
function artSettings() {
  const ROWS = [
    ["strip", "Night strip under the file list", [["show", "Night sky"], ["own", "Your own"], ["hide", "Hide"]]],
    ["loading", "While a note loads", [["cabin", "The cabin"], ["own", "Your own"], ["plain", "Plain"]]],
    ["scenes", "On empty screens and in Settings", [["show", "Show"], ["hide", "Hide"]]],
  ];
  const login = artLogin();
  const keep = (change) => {
    const art = { ...artFor(login), ...change };
    if (!keepArt(login, art)) { toast("Can't keep this setting in this browser.", "error"); return false; }
    applyArt(art);
    show(art);
    return true;
  };
  const groups = ROWS.map(([key, label, choices]) => {
    const id = `art-${key}-label`;
    const buttons = choices.map(([value, text]) => h("button", { type: "button", "data-value": value }, text));
    const row = h("div", { class: "art-row" }, h("b", { id }, label),
      h("div", { class: `seg art-pick art-${key}-pick`, role: "group", "aria-labelledby": id }, ...buttons));
    return { key, label, buttons, row, own: OWN_ART.includes(key) ? ownRow(key, label, id) : null };
  });

  /** The picture chosen, under its row, and the button to pick another. */
  function ownRow(key, label, labelId) {
    const input = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif,image/avif", hidden: true, "aria-label": `Your own picture: ${label}` });
    const img = h("img", { alt: "Your picture", class: key === "strip" ? "fills" : null });
    const change = h("button", { class: "btn small", type: "button", "aria-describedby": labelId, onclick: () => input.click() }, icon("image"), "Change picture");
    const box = h("div", { class: "art-own", hidden: true }, img, change,
      h("small", { class: "hint" }, key === "strip" ? "It fills the strip, so a wide picture fits best." : "Shown whole, up to 240 × 160 pixels. A moving GIF stands still."));
    const mine = { row: h("div", {}, box, input), kept: false, pick: () => input.click() };
    let turn = 0, busy = false;
    mine.look = async (on) => {
      const n = ++turn, picture = await ownPicture(login, key);
      if (n !== turn) return; // chosen again meanwhile
      mine.kept = !!picture;
      if (picture && on) {
        const url = URL.createObjectURL(picture.blob);
        img.onload = img.onerror = () => URL.revokeObjectURL(url);
        img.src = url;
        img.style.imageRendering = shownAs(key, picture.w, picture.h).sharp ? "pixelated" : "";
      } else img.removeAttribute("src");
      img.hidden = !picture;
      box.hidden = !on;
      change.lastChild.textContent = picture ? "Change picture" : "Pick a picture";
    };
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file || busy) return;
      busy = true;
      try {
        await keepPicture(login, key, await readPicture(file, key));
        store.set("artPictures", Date.now()); // other tabs show it too
        if (artLogin() !== login) return void toast(`Your picture is kept for ${login || "this device"}.`, "ok");
        if (!keep({ [key]: "own" })) return;
        await applyOwnArt(key, true, true);
        toast("Your picture is kept in this browser.", "ok");
      } catch (e) { toast(e.message, "error", 8000); } finally { busy = false; }
    });
    return mine;
  }

  const reset = h("button", { class: "btn small art-reset", type: "button", onclick: async () => {
    const kept = []; // read again: another tab may have added one
    for (const name of OWN_ART) if (await ownPicture(login, name)) kept.push(name);
    const had = kept.length > 0;
    if (had && !(await modal({ title: "Go back to the app's art?",
      text: "Your pictures are removed from this browser, and all the app's own art shows again. The files you picked them from stay.",
      buttons: [{ label: "Cancel", value: false }, { label: "Remove my pictures", kind: "danger", value: true }] }))) return;
    try {
      for (const name of kept) await forgetPicture(login, name);
      if (!keep(readArt(null))) return;
      store.set("artPictures", Date.now());
      toast(had ? "The app's art is back, and your pictures are removed from this browser." : "The app's art is back.", "ok", 6000);
      groups[0].buttons[0].focus(); // the button pressed goes away
    } catch (e) { toast(e.message, "error", 8000); }
  } }, "Back to the app's art");
  const show = async (art) => {
    for (const { key, buttons } of groups) {
      for (const b of buttons) { const on = b.dataset.value === art[key]; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
    }
    await Promise.all(groups.map(({ key, own }) => own?.look(art[key] === "own")));
    const usual = readArt(null), now = artFor(login);
    reset.hidden = !groups.some((g) => g.own?.kept) && Object.keys(usual).every((k) => now[k] === usual[k]);
  };
  for (const { key, buttons, own } of groups) {
    for (const b of buttons) b.addEventListener("click", () => {
      // With no picture yet, Your own asks for one first, and is chosen once there is one.
      if (b.dataset.value === "own" && !own.kept) own.pick();
      else keep({ [key]: b.dataset.value });
    });
  }
  show(artFor(login));
  return h("div", { class: "field art-setting" }, h("span", {}, "Art"), ...groups.flatMap((g) => [g.row, g.own?.row]),
    reset,
    h("small", { class: "hint" }, "Plain shows only the word Loading. Your own picture stays in this browser and is never uploaded. "
      + (login ? `Kept for ${login} on this device only; someone else signed in here keeps their own.` : "Kept on this device only.")));
}

/** How the reading view follows the editor beside it, in a wide window in Edit mode (src/align.js). */
function alignSettings() {
  const hint = h("small", { class: "hint" });
  const buttons = ALIGN_MODES.map(([value, label]) => h("button", { type: "button", "data-align": value }, label));
  const show = (now) => {
    for (const b of buttons) { const on = b.dataset.align === now; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
    hint.textContent = (now === "lines"
      ? "In a wide window in Edit mode, each block of the reading view starts level with its line in the editor. Where the reading view is taller, the editor leaves space above the next line."
      : "In a wide window in Edit mode, the reading view slides as you scroll, so the part beside the top line of the editor stays level with it.")
      + " Switching Read and Edit keeps the same part of the note at the top, on every screen. Kept on this device only.";
  };
  for (const b of buttons) b.addEventListener("click", () => {
    if (!store.set("alignViews", b.dataset.align)) { toast("Can't keep this setting in this browser.", "error"); return; }
    show(b.dataset.align);
  });
  show(alignChoice());
  return h("div", { class: "field align-setting" }, h("span", {}, "Edit and Read side by side"),
    h("div", { class: "seg align-pick", role: "group", "aria-label": "Edit and Read side by side" }, ...buttons), hint);
}

/** How many characters a line of a note's text may have in Read mode, or no limit; tables, blocks and code keep the width. */
function lineLengthSettings() {
  const saved = lineLength();
  const slider = h("input", { type: "range", class: "line-length-range", min: String(LINE_LENGTH.min), max: String(LINE_LENGTH.max),
    step: String(LINE_LENGTH.step), value: String(saved || LINE_LENGTH.usual), "aria-label": "Characters per line" });
  const value = h("output", { class: "line-length-value", "aria-live": "polite" });
  const none = h("input", { type: "checkbox", checked: saved === 0 });
  const usual = h("button", { type: "button", class: "btn small ghost" }, `Usual (${LINE_LENGTH.usual})`);
  const show = () => {
    const chars = none.checked ? 0 : Number(slider.value);
    slider.disabled = none.checked;
    value.textContent = chars ? `${chars} characters` : "No limit";
    usual.hidden = chars === LINE_LENGTH.usual;
    return chars;
  };
  const save = () => {
    const chars = show();
    if (!store.set("lineLength", chars)) { toast("Can't keep this setting in this browser.", "error"); return; }
    applyLineLength(chars);
  };
  // The page follows the slider at once; the choice is kept when it's let go (and from the keyboard, a moment later).
  const kept = debounce(save, 250);
  slider.addEventListener("input", () => { applyLineLength(show()); kept(); });
  none.addEventListener("change", save);
  usual.addEventListener("click", () => { none.checked = false; slider.value = String(LINE_LENGTH.usual); save(); });
  show();
  return h("div", { class: "field line-length-setting" }, h("span", {}, "Line length"),
    h("div", { class: "line-length-row" }, slider, value, usual),
    h("label", { class: "check-line" }, none, "No limit: text uses the whole width"),
    h("small", { class: "hint" }, "In Read mode, a note's text stops at this many characters a line, so your eyes find the next line easily: about 60 to 75 is comfortable. Tables, boards, pictures and code keep the whole width. Kept on this device only."));
}

async function openOverviewSetup() {
  const mod = await loadOverviewModule();
  return mod.showOverviewSetup({ h, fill, modal, problemLine, sayProblem, preferences: overviewPrefs, repos: () => app.repos, login: loginFor,
    existing: async (prefs) => {
      const repo = app.repos.find((r) => r.id === prefs.repo && r.local === "browser");
      if (!repo) throw new Error("Choose a private dashboard kept in this browser.");
      const data = await gh.readText(repo, prefs.path);
      const blocks = mod.overviewContents(data.text);
      return { ...data, block: blocks.length === 1 ? blocks[0] : "" };
    },
    inspect: async (repo, inbox, current = () => true) => {
      const check = () => { if (!current()) throw new Error("The inbox check was cancelled."); };
      check();
      if (app.repos.find((r) => r.id === repo.id) !== repo) throw new Error("This source changed in Settings. Reopen setup.");
      const path = mod.overviewPath(inbox);
      if (!path.toLowerCase().endsWith(".md")) throw new Error("Choose an inbox Markdown page.");
      if (!isLocal(repo) && !gh.tokenFor(repo.owner)) throw new Error("Connect this source's owner in Settings first.");
      try {
        const marker = await readMarker(repo);
        check();
        if (marker.text && JSON.parse(marker.text).modules?.inboxes === false) throw new Error("This source has its inbox module turned off.");
        const data = await gh.readText(repo, fullPath(repo, path), { fresh: true, readOnly: true });
        check();
        if (app.repos.find((r) => r.id === repo.id) !== repo) throw new Error("This source changed in Settings. Reopen setup.");
        const props = noteProps(data.text);
        return { owner: props.owner, github: typeof props.github === "string" ? props.github : "" };
      } catch (e) {
        if (e.need === "folder" || e.need === "permission" || e.need === "stuck") throw new Error("Open this source and allow its folder, then check the inbox again.");
        if (e.status === 404) throw new Error(`The inbox ${path} was not found or this account cannot read it. Check the path and source access.`);
        throw e;
      }
    },
    save: async ({ target, path, options }) => {
      let repo = target ? app.repos.find((r) => r.id === target) : null;
      if (target && (!repo || repo.local !== "browser")) throw new Error("Use a private vault kept in this browser.");
      const fresh = !repo;
      if (fresh) repo = { id: `inbox-${crypto.randomUUID()}`, label: options.context, local: "browser", owner: "", repo: "", branch: "", folder: "", home: path, inbox: "", inboxes: "", notes: "", template: "", vault: false };
      let existing = { text: "# Inbox overview\n", sha: null };
      if (!fresh) {
        try { existing = await gh.readText(repo, path); } catch (e) { if (e.status !== 404) throw e; }
      }
      const text = mod.writeOverviewNote(existing.text, options);
      if (fresh) {
        if (!(await local.create(repo, { seed: [{ path, bytes: new TextEncoder().encode(text) }] }))) throw new Error("This dashboard already has files. Choose another one.");
        const before = app.repos;
        if (!keepRepos([...app.repos, repo])) { app.repos = before; await local.remove(repo); throw new Error("Can't keep the dashboard settings in this browser."); }
      } else await gh.writeText(repo, path, text, existing.sha, "Update private inbox overview");
      if (!store.set("inboxOverview", { version: 1, enabled: true, repo: repo.id, path })) throw new Error("The private note was saved, but the overview switch could not be kept. Check browser storage.");
      app.trees.delete(repo.id);
      store.remove("inboxOverviewSourceSettings");
      renderRepoPicker(); renderShortcuts();
      location.hash = hrefFor(repo, path);
      if (app.file?.repo.id === repo.id && app.file.path === path) {
        const nav = ++app.nav;
        const tree = await loadTree(repo, true);
        if (nav === app.nav) await openFile(repo, tree, path, null, nav);
      }
      toast("Private overview saved. Its source notes stay in their vaults.", "ok");
    },
  });
}

window.addEventListener("storage", (event) => {
  if (event.key === "commonplace:repos") {
    const had = app.repos, none = !had.length;
    syncRepos();
    renderRepoPicker();
    if (none && app.repos.length && !$("#main .settings-page")) route(); // the first vault: no more "nothing here yet"
    const open = app.file?.repo;
    if (open && had.some((r) => r.id === open.id) && !app.repos.some((r) => r.id === open.id)) {
      toast(`${open.label} was removed in another tab. ${app.file.dirty || hasBoxText(app.file) ? "Copy the text you haven't saved before you leave this note." : app.repos.length ? "Pick another vault to go on." : ""}`, "error", 12000);
    }
  }
  if (event.key === "commonplace:vaultFolders") renderRepoPicker();
  if (event.key === "commonplace:repos" || event.key === "commonplace:vaultFolders") redrawVaultFolders();
  if (event.key === "commonplace:copyDeleted" && event.newValue) { mirror.stop(JSON.parse(event.newValue), true); app.openFolders.clear(); }
  if (event.key === "commonplace:copyKept" && event.newValue) keepAgain(JSON.parse(event.newValue));
  if (event.key === "commonplace:fonts") applyFonts();
  if (event.key === "commonplace:noteWidth" || event.key === "commonplace:noteWidthCustom") applyNoteWidth();
  if (event.key === "commonplace:codeColours") applyCodeColours();
  if (event.key === "commonplace:lineLength") applyLineLength();
  if (event.key === "commonplace:user" || event.key === "commonplace:art" || event.key?.startsWith("commonplace:art:")) applyArt();
  if (event.key === "commonplace:artPictures") for (const name of OWN_ART) applyOwnArt(name, artFor(artLogin())[name] === "own", true); // another tab changed one
  if (event.key === "commonplace:user" || event.key?.startsWith("commonplace:appColours")) {
    applyColours();
    if ($("#app-colours")) $("#app-colours").value = appColoursFor(artLogin()); // Settings open here says so too
  }
  if (event.key === "commonplace:alignViews") alignLater();
  if (["commonplace:token", "commonplace:tokens", "commonplace:user"].includes(event.key)) { app.token = store.get("token", ""); gh = client(app.token, tokenMap()); }
  if (event.key === "commonplace:token" && app.token) keepAgain(); // connected again
  if (["commonplace:inboxOverview", "commonplace:token", "commonplace:tokens", "commonplace:user"].includes(event.key)) {
    if (!overviewPrefs().enabled) store.remove("inboxOverviewSourceSettings");
    if (app.file) app.file.overview = null;
    if (app.file?.kind === "md") renderPreview();
    renderShortcuts();
  }
});

// ---- needs your attention: questions and mentions ----

/** Each kind of box: its name, and the icon in its head. */
function assignmentEdits(value) {
  return value ? [[ASSIGNMENT_ID, crypto.randomUUID()]] : [];
}

async function loadAssignments(repo, name, login) {
  const setup = await loadTaskSetup(repo);
  const entry = taskNotes(repo, setup);
  await entry.load;
  return assignmentTasks(entry.notes ?? [], setup, { name, login });
}

async function loadReviews(repo, name, login, statuses, withSummary = false) {
  const setup = await loadTaskSetup(repo);
  const entry = taskNotes(repo, setup);
  await entry.load;
  const reviews = reviewTasks(entry.notes ?? [], setup, { name, login }, statuses);
  const tree = app.trees.get(repo.id);
  if (!withSummary || !reviews.length || !tree) return reviews;
  const byPath = await readTaskReviews(repo, tree, reviews.map((t) => t.path));
  return reviews.map((t) => ({ ...t, review: byPath.get(t.path) ?? null }));
}

/** Close a reviewed task from its row, refusing stale rows and concurrent saves. */
async function finishReview(repo, task, identity, statuses, button) {
  if (!canWrite(repo) || !usable(repo)) return;
  button.disabled = true;
  try {
    const setup = await loadTaskSetup(repo);
    const done = finishedTaskStatus(setup), login = loginFor(repo);
    if (!await confirmDialog(`Mark ${task.id || shownName(task.path)} as Done?`,
      `${task.review && !task.review.result.length ? "No test result is saved on this task. " : ""}Its status becomes ${done}.${task.review && !task.review.decision.length ? ` An empty Decision line gets ${login ? "your name and " : ""}today's date.` : ""} This saves the task to ${savedOn(repo)}.`, "Mark as Done")) return;
    const { text, sha } = await gh.readText(repo, fullPath(repo, task.path), { fresh: true });
    const props = noteProps(text);
    const entries = reviewDoneProps({ path: task.path, props }, setup, identity, statuses);
    // On this device the file list has its own shas until the app reads or saves a note, so ask for the file's again.
    const same = sha === task.sha || (isLocal(repo) && await local.listedSha(repo, fullPath(repo, task.path)) === task.sha);
    if (!canWrite(repo) || !usable(repo) || !task.sha || !same || !entries) {
      toast(`${shownName(task.path)} changed since this review was shown. Reload it first.`, "error");
      return;
    }
    // Who pressed it, which isn't always whose inbox it is; on this device nobody is signed in, so only the date is known.
    const people = login ? await loadPeople(repo).catch(() => []) : [];
    const who = (login ? people.find((p) => p.login.toLowerCase() === login.toLowerCase())?.name ?? login : "").replace(/[^\p{L}\p{N} .'\u2019-]/gu, "").slice(0, 80).trim(); // plain words: a note's name can't bring Markdown along
    const next = setProps(withDecision(text, `Accepted${who ? ` by ${who}` : ""}, ${isoDate()}`), entries);
    if (!next) throw Error("The task has no properties to change.");
    const res = await gh.writeText(repo, fullPath(repo, task.path), next, sha,
      `${task.id ? task.id + ": " : ""}marked as ${done} from ${APP_NAME}`);
    wroteCommit(repo, res);
    baseCache("baseProps", repo)[res.sha] = noteProps(next);
    treeChanged(repo, task.path, res.sha);
    checkInboxDot(repo);
    if (app.file?.repo === repo && app.file.dom?.preview.isConnected) {
      const scroll = $("#main").scrollTop;
      renderPreview();
      $("#main").scrollTop = scroll;
    }
    toast(`${task.id || shownName(task.path)} marked as Done`, "ok");
  } catch (e) {
    toast(e.isConflict ? `${shownName(task.path)} changed before it could be saved. Reload it first.` : `Not changed: ${e.message}`, "error");
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

/** Each task's review summary (`taskReview`), from its whole text: cached by blob sha, like `taskAssets`. One kept before `result:` was read is read again. */
async function readTaskReviews(repo, tree, paths) {
  const cache = baseCache("taskReview", repo);
  const kept = (p) => { const review = cache[tree.files.get(p)]; return review === null || !!review?.result; };
  const missing = paths.filter((p) => !kept(p));
  if (missing.length) {
    for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = taskReview(text);
    const live = new Set(tree.files.values());
    keepBaseCache("taskReview", repo, (sha) => live.has(sha));
  }
  return new Map(paths.filter((p) => Object.hasOwn(cache, tree.files.get(p))).map((p) => [p, cache[tree.files.get(p)]]));
}

/** How many lines of each review list a For review row shows; the rest are on the task. */
const REVIEW_SHOWN = 3;

/**
 * A For review row's summary: where to find the work, its screenshots (small), what changed, what to test, the commit and the test result, from the
 * task's ```review block (`taskReview`), the first few of each, and a link to the task for the rest. A task without the block says its summary is
 * missing (older tasks have none), never a made-up one. Also used by the inbox overview.
 */
function reviewSummary(review, repo, path) {
  const href = hrefFor(repo, path);
  if (!review || !["where", "screenshot", "changed", "test", "commit", "result"].some((part) => review[part].length)) {
    return h("span", { class: "attention-text review-missing" },
      review ? "Its review summary is empty: " : "No review summary on this task: ", h("a", { href }, "open the task"), " and read its work history.");
  }
  const part = (label, items) => h("div", { class: "review-part" }, h("strong", {}, label),
    items.length
      ? h("ul", {}, items.slice(0, REVIEW_SHOWN).map((t) => h("li", {}, t)),
        items.length > REVIEW_SHOWN ? h("li", { class: "muted" }, `and ${items.length - REVIEW_SHOWN} more on the task`) : null)
      : h("span", { class: "muted" }, " Not written yet."));
  const where = review.where.map((t) => reviewWhere(t, repo, path));
  const line = (label, items) => (items.length ? h("div", { class: "review-part" }, h("strong", {}, `${label}: `), items.slice(0, REVIEW_SHOWN).flatMap((t, i) => [i ? " \u00b7 " : null, reviewWhere(t, repo, path)]),
    items.length > REVIEW_SHOWN ? h("span", { class: "muted" }, ` and ${items.length - REVIEW_SHOWN} more on the task`) : null) : null);
  return h("div", { class: "attention-text review-summary" },
    where.length === 1 ? h("div", { class: "review-part" }, h("strong", {}, "Where to find it: "), where[0]) : where.length ? part("Where to find it", where) : null,
    reviewShots(review, repo, path),
    part("What changed", review.changed), part("What to test", review.test), line("Commit", review.commit), line("Test result", review.result),
    review.result.length ? null : h("div", { class: "review-part" }, h("strong", {}, "Test result: "), h("span", { class: "muted" }, "Not written yet.")), h("a", { href, class: "review-more" }, "Full details on the task"));
}

/** A For review row's screenshots, small, each a link to the picture in full size. Read only once they come near the screen: an inbox can have many. */
function reviewShots(review, repo, path) {
  const tree = app.trees.get(repo.id);
  const all = review.screenshot.flatMap(reviewPictures);
  if (!tree || !all.length) return null; // another vault's row, in the inbox overview: its task shows them
  const shots = all.slice(0, REVIEW_SHOWN).map(({ path: target }) => {
    const image = imageAt(tree, target, path);
    if (!image || !tree.files.has(image)) return h("span", { class: "muted" }, `Missing image: ${target}`);
    const link = fullSizeLink(repo, image);
    link.dataset.later = baseName(image); // until it's read: an export asks for it with "loadnow" and waits (src/print.js)
    let asked = false;
    const read = () => {
      if (asked) return;
      asked = true;
      near.disconnect();
      blobUrl(repo, tree.files.get(image), image).then((url) => link.append(h("img", { alt: "", src: url })),
        () => { link.textContent = `Couldn't load ${baseName(image)}`; link.removeAttribute("aria-label"); })
        .then(() => link.removeAttribute("data-later"));
    };
    const near = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) read(); }, { rootMargin: "300px" });
    near.observe(link);
    link.addEventListener("loadnow", read);
    return link;
  });
  return h("div", { class: "review-pictures" }, shots, all.length > REVIEW_SHOWN ? h("span", { class: "muted" }, `and ${all.length - REVIEW_SHOWN} more on the task`) : null);
}

/** A `where:` line with its links to press; only their names when the vault isn't open, as in the inbox overview. */
function reviewWhere(text, repo, path) {
  if (!app.trees.has(repo.id)) return text.slice(0, 2000).replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1");
  const line = h("span");
  line.innerHTML = sanitize(md.renderInline(text.replace(/!\[/g, "["), linkEnv(repo, path))); // a link, never a picture or a page
  decorate(line, repo, path);
  return line;
}

const ATTENTION_TITLES = { both: ["Needs your attention", "info"], questions: ["Questions for you", "question"], mentions: ["Mentions of you", "info"], assignments: ["Assigned to you", "check"], reviews: ["For review", "check"] };

/**
 * What waits on someone, as one box or one of its halves (`show`): the questions waiting on `owner` (tasks with
 * a `question` property they asked for, review or whose agent has them), waiting for an answer first, then
 * answered; then the places that mention `@login`, newest first. Each row says which it is and links to the
 * task, or to the heading the mention is under; a row about a task shows its ID first. The head says whose,
 * and what's missing from the block.
 * A mention with a reply right under it is left out (the head counts them); one marked **Seen** folds under
 * *Seen*. The seen list is the `seen_mentions` property of `note`, the open note the box is in.
 */
function attentionBox(repo, { owner = "", login = "", show = ["questions", "mentions"], showSet = true, reviewStatuses = ["Testing"], note = null }) {
  const tree = app.trees.get(repo.id);
  if (!tree) return null;
  const wantQ = show.includes("questions"), wantM = show.includes("mentions"), wantA = show.includes("assignments"), wantR = show.includes("reviews");
  const [title, iconName] = ATTENTION_TITLES[show.length === 1 ? show[0] : "both"] || ATTENTION_TITLES.both;
  const parts = () => [
    wantR ? (owner || login ? `For review by ${owner || "@" + login} · ${reviewStatuses.join(", ")}` : "Add owner or login to show reviews") : "",
    wantQ ? (owner ? `Questions for ${owner}` : "No owner: line, so no questions") : "",
    wantM ? (login ? `Mentions of @${login}` : "No login: line, so no mentions") : "",
    wantA ? (owner || login ? "Assigned to " + (owner || "@" + login) : "Add owner or login to show assignments") : "",
    showSet ? "" : "Questions and mentions (the block sets no show)",
  ].filter(Boolean);
  const head = h("small", { class: "muted" }, parts().join(" · "));
  const list = h("ol", { class: "attention-list" }, h("li", { class: "muted", "data-waits": true }, "Looking…"));
  const box = h("section", { class: "attention", "aria-label": title },
    h("div", { class: "suggest-head" }, icon(iconName), h("strong", {}, title), head), list);
  const askQ = wantQ && owner, askM = wantM && login, askA = wantA && (owner || login), askR = wantR && (owner || login);
  if (!askQ && !askM && !askA && !askR) {
    list.replaceChildren(h("li", { class: "muted" }, "Add owner: (your name) or login: (your GitHub login) for the items this block shows."));
    return box;
  }
  const hasTasks = [...tree.files.keys()].some(isTaskPath);
  const kind = (k) => h("span", { class: `chip kind kind-${k}` }, ({ review: "Review", question: "Question", mention: "Mention", assignment: "Assignment" })[k]);
  const state = (t) => t.answer
    ? h("span", { class: "chip state state-ready", title: `Answered: ${t.answer.slice(0, 200)}` }, "Answered, waiting for the agent")
    : h("span", { class: "chip state state-decision", title: "Open the task and write your answer under Answer:" }, "Waiting for your answer");
  const questionRow = (t) => h("li", {}, show.length > 1 ? kind("question") : null,
    h("a", { href: hrefFor(repo, t.path), class: "suggest-name" }, t.props.id ? h("span", { class: "muted" }, `${t.props.id} `) : null, shownName(t.path)),
    h("span", { class: "suggest-tags" }, state(t)), h("span", { class: "attention-text" }, t.question));
  const seenNow = note ? noteProps(note.text)[SEEN_MENTIONS] : [];
  const canMark = !!note && canEdit(note) && usable(repo);
  let allFound = [], allAssignments = [];
  const markSeen = (mentions, assignments = []) => markInboxSeen(note, mentions, allFound, assignments, allAssignments);
  const assignmentRow = (task, seen = false) => h("li", {}, show.length > 1 ? kind("assignment") : null,
    h("a", { href: hrefFor(repo, task.path), class: "suggest-name" }, task.id ? h("span", { class: "muted" }, task.id + " ") : null, shownName(task.path)),
    !seen && canMark ? h("button", { class: "btn small ghost attention-seen-btn", type: "button", title: "Mark assignment as seen", onclick: () => markSeen([], [task]) }, icon("check"), "Seen") : null);
  const mentionRow = (m, seen = false) => h("li", {}, show.length > 1 ? kind("mention") : null,
    h("a", { href: hrefFor(repo, m.path, m.heading || null), class: "suggest-name" }, m.taskId ? h("span", { class: "muted" }, `${m.taskId} `) : null,
      shownName(m.path), m.heading ? h("span", { class: "muted" }, ` › ${m.heading}`) : null),
    m.date ? h("span", { class: "chip", title: m.date.toLocaleString() }, m.date.toLocaleDateString()) : null,
    !seen && canMark ? h("button", { class: "btn small ghost attention-seen-btn", type: "button", title: "Mark it as seen: it folds under Seen, and the Inbox dot stops counting it", onclick: () => markSeen([m]) }, icon("check"), "Seen") : null,
    h("span", { class: "attention-text" }, m.text));
  // How many of the notes this block looks through couldn't be read: with those missing, "All done" could be wrong.
  const unreadNow = () => {
    const mentions = baseCache("mentions5", repo), props = baseCache("baseProps", repo), setup = taskSetupOf(repo);
    return [...tree.files].filter(([p, sha]) => (askM && /\.md$/i.test(p) && !Object.hasOwn(mentions, sha))
      || (((askQ && isTaskPath(p)) || ((askR || askA) && isSetupTask(setup, p))) && !Object.hasOwn(props, sha))).length;
  };
  Promise.all([
    askR ? loadReviews(repo, owner, login, reviewStatuses, true) : [],
    askQ && hasTasks ? loadQuestions(repo, owner, login) : [],
    askM ? loadMentionsWithIds(repo, login) : { found: [], read: 0 },
    askA ? loadAssignments(repo, owner, login) : [],
  ]).then(([reviews, tasks, { found, read }, assignments]) => {
    if (app.trees.get(repo.id) !== tree) return;
    allFound = found; allAssignments = assignments;
    const reviewPaths = new Set(reviews.map((t) => t.path));
    const questions = tasks.filter((t) => !reviewPaths.has(t.path));
    // An answered question no longer waits on you: it folds away until the agent acts on the answer and clears it.
    const asked = questions.filter((t) => !t.answer), answered = questions.filter((t) => t.answer);
    const ms = sortMentions(found, seenNow);
    const assigned = sortAssignments(assignments.filter((t) => !reviewPaths.has(t.path)), note && noteProps(note.text)[SEEN_ASSIGNMENTS]);
    const visible = shownSeen({ mentions: ms.seen, assignments: assigned.seen }, note && noteProps(note.text)[SEEN_RESOLVED]);
    head.textContent = [
      askR ? `${reviews.length} for review · ${reviewStatuses.join(", ")}` : wantR ? "Add owner or login to show reviews" : "",
      askQ ? `${asked.length} question${asked.length === 1 ? "" : "s"} for ${owner} · Answer on the task` + (answered.length ? `, ${answered.length} answered` : "") : wantQ ? "No owner: line, so no questions" : "",
      askM ? `${ms.open.length} new mention${ms.open.length === 1 ? "" : "s"} of @${login} in ${read} notes` + (visible.mentions.length ? `, ${visible.mentions.length} seen` : "") + (ms.answered.length ? `, ${ms.answered.length} answered` : "") : wantM ? "No login: line, so no mentions" : "",
      askA ? assigned.open.length + " new assignment" + (assigned.open.length === 1 ? "" : "s") : "",
      showSet ? "" : "Questions and mentions (the block sets no show)",
    ].filter(Boolean).join(" · ");
    if (canMark && ms.open.length + assigned.open.length > 1) head.after(h("button", { class: "btn small ghost attention-all", type: "button", title: "Mark every new assignment and mention as seen", onclick: () => markSeen(ms.open, assigned.open) }, icon("check"), "All seen"));
    const reviewRow = (t) => {
      const expectedSha = tree.files.get(t.path);
      return h("li", { class: "attention-review" }, kind("review"),
        h("a", { href: hrefFor(repo, t.path), class: "suggest-name" }, t.id ? h("span", { class: "muted" }, `${t.id} `) : null, shownName(t.path)),
        h("span", { class: "chip" }, t.status),
        canWrite(repo) && usable(repo) ? h("button", { class: "btn small review-done", type: "button",
          onclick: (event) => finishReview(repo, { ...t, sha: expectedSha }, { name: owner, login }, reviewStatuses, event.currentTarget) }, "Mark as Done") : null,
        tasks.find((q) => q.path === t.path)?.question ? h("span", { class: "attention-text" }, tasks.find((q) => q.path === t.path).question) : null,
        reviewSummary(t.review, repo, t.path));
    };
    const rows = [
      reviews.length && show.length > 1 ? h("li", { class: "attention-section" }, h("strong", {}, "For review")) : null,
      ...reviews.map(reviewRow), ...asked.map(questionRow),
      ...assigned.open.map((t) => assignmentRow(t)), ...ms.open.map((m) => mentionRow(m)),
    ].filter(Boolean);
    const unread = rows.length ? 0 : unreadNow();
    if (unread) rows.push(h("li", { class: "muted", role: "status" }, `${unread} ${unread === 1 ? "note" : "notes"} couldn't be read just now, so something may be missing. Reload to try again.`));
    else if (!rows.length) rows.push(h("li", { class: "attention-done" }, sceneState("cat", "All done.", "Nothing needs you right now.")));
    if (answered.length) rows.push(h("li", { class: "attention-answered" }, h("details", {}, h("summary", { class: "muted", title: "Your answers are on these tasks. Each leaves the list once the agent acts on it." }, `Answered, waiting for the agent (${answered.length})`), h("ol", { class: "attention-list" }, answered.map(questionRow)))));
    const seenRows = [...visible.assignments.map((t) => assignmentRow(t, true)), ...visible.mentions.map((m) => mentionRow(m, true))];
    // Resolve all takes them all out of the fold, as other apps resolve a thread; they stay seen, so they never come back as new.
    const resolve = canMark ? h("button", { class: "btn small ghost attention-resolve", type: "button",
      title: "Mark every seen item as resolved: it leaves this list and doesn't come back as new",
      onclick: () => resolveInboxSeen(note, askM ? allFound : null, askA ? allAssignments : null) }, icon("check"), "Resolve all") : null;
    if (seenRows.length) rows.push(h("li", { class: "attention-seen" }, h("details", {}, h("summary", { class: "muted" }, `Seen (${seenRows.length})`), resolve, h("ol", { class: "attention-list" }, seenRows))));
    list.replaceChildren(...rows);
  }, () => list.replaceChildren(h("li", { class: "muted" }, "The notes couldn't be read.")))
    .catch((e) => box.replaceWith(drawFailed("needs-attention block", e)));
  return box;
}

/**
 * Saves the inbox's seen lists in one commit, or with its existing draft.
 */
function markInboxSeen(f, mentions, found, assignments, allAssignments) {
  if (app.file !== f || (!mentions.length && !assignments.length)) return;
  const props = noteProps(f.text);
  const entries = [];
  if (mentions.length) entries.push([SEEN_MENTIONS, withSeenMentions(props[SEEN_MENTIONS], mentions, found)]);
  if (assignments.length) entries.push([SEEN_ASSIGNMENTS, withSeenAssignments(props[SEEN_ASSIGNMENTS], assignments, allAssignments)]);
  // The seen lists drop what's gone; the resolved list follows them.
  if (props[SEEN_RESOLVED] != null) {
    const now = Object.fromEntries(entries);
    entries.push([SEEN_RESOLVED, keptResolved(props[SEEN_RESOLVED], now[SEEN_MENTIONS] ?? props[SEEN_MENTIONS], now[SEEN_ASSIGNMENTS] ?? props[SEEN_ASSIGNMENTS])]);
  }
  writeInboxProps(f, entries, "Marked as seen: Save to keep it");
}

/**
 * **Resolve all**: every seen item is resolved and leaves the Seen fold for good, in one commit (or with the existing draft). The seen
 * lists of the kinds the box read keep only what still exists; `found` or `tasks` is null for a kind it didn't read.
 */
function resolveInboxSeen(f, found, tasks) {
  if (app.file !== f) return;
  writeInboxProps(f, resolveAllSeen(noteProps(f.text), { found, tasks }), "Resolved: Save to keep it");
}

/** Writes properties into the open inbox and saves it, or keeps them with its unsaved changes and says so. */
function writeInboxProps(f, entries, unsaved) {
  if (f.locked) return;
  const was = f.dirty;
  const next = setProps(f.text, entries);
  if (!next || next === f.text) return;
  f.text = next;
  if (f.editor) setEditorText(f.editor, f.text);
  updateDirty();
  const scroll = $("#main").scrollTop;
  renderPreview();
  $("#main").scrollTop = scroll;
  if (!was) save();
  else toast(unsaved, "info");
}

/** How the box's head says each sprint choice. */
const SPRINT_SAID = { "current-only": "Current sprint only", "current-then-next": "Current sprint, then the next", off: "" };
/** How the box's head says each order. */
const ORDER_SAID = { "priority-newest": "By priority, newest first", "priority-oldest": "By priority, oldest first", newest: "Newest first", oldest: "Oldest first", rice: "By RICE score, unscored last" };

/**
 * The top free tasks (`count` of them): the notes in a `Tasks` folder with no assignee, in `order` (`TASK_ORDERS`),
 * only in `areas` (lower case) when given; `shown` is how the areas are written, for the head. With `sprintMode`
 * (`current-only`, `current-then-next`), from the sprints. Above them, the tasks `who` has claimed and not
 * finished: waiting for their agent, or with an agent on it. Without `who`, nothing can be claimed, and the head
 * says to add an owner. The head says every option in use, and when the range or the order is the default.
 */
function suggestBox(repo, { areas = [], shown = [], who = "", waitDays = 7, count = TOP_TASKS_COUNT, countSet = true, order = "priority-newest", orderSet = true, sprintMode = "off",
  fields = TOP_TASKS_FIELDS, fieldsSet = true }) {
  const tree = app.trees.get(repo.id);
  if (!tree || ![...tree.files.keys()].some(isTaskPath)) return null;
  const list = h("ol", { class: "suggest-list" }, h("li", { class: "muted", "data-waits": true }, "Looking for free tasks…"));
  list.style.setProperty("--suggest-columns", `minmax(10rem, 1fr) ${fields.map(() => "minmax(0, max-content)").join(" ")} minmax(0, 12rem)`);
  const fieldsSaid = fields.length ? `Shows ${fields.join(", ")}` : "Shows the names only";
  const said = [areas.length ? `Areas: ${shown.join(", ")}` : "All areas", countSet ? `Top ${count}` : `Top ${count} (the block sets no range)`,
    orderSet ? ORDER_SAID[order] : `${ORDER_SAID[order]} (the block sets no order)`, SPRINT_SAID[sprintMode],
    fieldsSet ? fieldsSaid : `${fieldsSaid} (the block sets no fields)`, who ? `For ${who}` : "No owner in the block, so nothing can be claimed"].filter(Boolean);
  const box = h("section", { class: "suggest", "aria-label": "Tasks for today" },
    h("div", { class: "suggest-head" }, icon("todo"), h("strong", {}, "Tasks for today"),
      h("small", { class: "muted" }, said.join(" · "))),
    list);
  const editable = canWrite(repo) && usable(repo);
  let allAreas = [];
  const restore = (props) => waitingReady(props, waitDays) ? [["status", "To Do"], ...clearWaitingDate(props)] : [];
  /** A property as a chip, or as a chip-like picker that saves the task when it changes. */
  const tag = (path, t, key, options, cls = "", backFromWaiting = false) => {
    const value = String(t[key] ?? "").trim();
    if (!editable) return value ? h("span", { class: `chip ${cls}` }, value) : null;
    const list = value && !options.some((o) => o.toLowerCase() === value.toLowerCase()) ? [value, ...options] : options;
    const label = key === "priority" ? "Priority" : "Area";
    const pick = h("select", { class: `chip pick ${cls}`, "aria-label": `${label} of ${shownName(path)}`, title: `Change its ${label.toLowerCase()}` },
      value ? null : h("option", { value: "", selected: true, disabled: true }, label),
      list.map((o) => h("option", { value: o, selected: o.toLowerCase() === value.toLowerCase() }, o)));
    pick.addEventListener("change", () => changeTask(repo, path, key, pick.value, pick, backFromWaiting ? { also: restore } : {}));
    return pick;
  };
  let states = new Map();
  const STATE_LABEL = { ready: "Ready", decision: "Needs a decision", placeholder: "Placeholder" };
  /** Whether the task can be started now: a chip whose tooltip (or a tap, on a phone) says why. */
  const stateChip = (path) => {
    const s = states.get(path);
    if (!s) return null;
    return h("button", { type: "button", class: `chip state state-${s.state}`, title: s.reason,
      onclick: () => toast(`${shownName(path)}: ${s.reason}`, "info", 6000) }, STATE_LABEL[s.state]);
  };
  let setup = null;
  /** The task's parent task (`part_of`, or the property the setup keeps it in), as a link to it. */
  const parentChip = (path, t) => {
    const target = linkTarget(t[fieldProp(setup, "part_of")]);
    if (!target) return null;
    const to = tree.index.resolve(target, path);
    return to ? h("a", { class: "chip parent-chip", href: hrefFor(repo, to), title: `Part of ${shownName(to)}` }, icon("up"), h("span", { class: "suggest-parent-name" }, shownName(to)))
      : h("span", { class: "chip parent-chip", title: `Part of ${target}: no such page` }, h("span", { class: "suggest-parent-name" }, target));
  };
  /** Any other property, as a chip with its value (links by their page's name); nothing when it's empty. */
  const valueChip = (t, name) => {
    const raw = t[fieldProp(setup, name)];
    const parts = (Array.isArray(raw) ? raw : [raw]).map((v) => (v instanceof Date ? isoDate(v) : linkName(v) || String(v ?? "").trim())).filter(Boolean);
    return parts.length ? h("span", { class: "chip", title: `${name}: ${parts.join(", ")}` }, parts.join(", ")) : null;
  };
  /** The RICE score as a chip, when the task has all four values; the tooltip shows them. */
  const riceChip = (t) => {
    const score = riceScore(t);
    if (score == null) return null;
    const { reach, impact, confidence, effort } = t;
    return h("span", { class: "chip rice-chip", title: `RICE: reach ${reach} x impact ${impact} x confidence ${confidence}% / effort ${effort}` }, String(Math.round(score * 10) / 10));
  };
  /** What each task shows besides its name and Claim: the block's `fields`, in its order. */
  const fieldChip = ({ path, props: t, backFromWaiting }, name) => name === "state" ? stateChip(path)
    : name === "parent" ? parentChip(path, t)
    : name === "rice" ? riceChip(t)
    : name === "priority" ? tag(path, t, "priority", PRIORITIES, t.priority ? `prio-${String(t.priority).trim().toLowerCase()}` : "", backFromWaiting)
    : name === "area" ? tag(path, t, "area", allAreas, "", backFromWaiting)
    : valueChip(t, name);
  const row = (note, extra) => {
    const { path, props: t } = note;
    return h("li", { class: "suggest-row" },
      h("a", { href: hrefFor(repo, path), class: "suggest-name" }, t.id ? h("span", { class: "muted" }, `${t.id} `) : null, shownName(path)),
      h("span", { class: "suggest-tags" }, fields.map((name) =>
        h("span", { class: "suggest-field", "data-field": name }, fieldChip(note, name)))),
      h("span", { class: "suggest-actions" }, extra));
  };
  const canDefer = (path, props) => suggestTasks([returnFromWaiting({ path, props }, waitDays)]).length > 0;
  // Not now pauses a free task; with no assignee, it comes back by itself after the waiting days.
  const defer = (path, button) => changeTask(repo, path, "status", PAUSED, button, {
    said: "paused", allow: (props) => canDefer(path, props),
  });
  const bringBack = (path, button) => changeTask(repo, path, "status", RESUME, button, {
    said: "resumed", allow: (props) => isPaused(props),
  });
  const WAIT_TITLE = `Pause it: it comes back by itself in ${waitDays} ${waitDays === 1 ? "day" : "days"}`;
  loadSuggestions(repo, areas, who, count, sprintMode, order, waitDays).then(({ mine, whoLogin, free, waiting, allAreas: found, states: told, sprint, noSprintNow, setup: s }) => {
    allAreas = found;
    states = told;
    setup = s;
    /**
     * Putting a task off. With sprints, it's pushed to the next sprint (one commit of its sprint line); when
     * there's no sprint after the one it's in, the button says so and offers to pause it instead.
     */
    const notNow = (n) => {
      if (!editable) return null;
      if (!sprint) return h("button", { class: "btn small ghost", type: "button", title: WAIT_TITLE,
        onclick: (e) => defer(n.path, e.currentTarget) }, "Not now");
      const next = sprint.now && sprint.next && !n.nextSprint && linkName(String(n.props[sprint.prop] ?? "")) !== sprint.next.name
        ? sprint.next : null;
      const latest = sprint.next ?? sprint.now;
      return h("button", { class: "btn small ghost", type: "button",
        title: next ? `Move it into ${next.name}: it leaves ${sprint.now.name}'s top tasks`
          : `There's no sprint after ${latest.name} yet: pause it instead`,
        onclick: async (e) => {
          const button = e.currentTarget;
          if (next) return changeTask(repo, n.path, sprint.prop, `[[${next.name}]]`, button, {
            said: `pushed to ${next.name}`, allow: (props) => canDefer(n.path, props), also: restore,
          });
          if (await confirmDialog(`No sprint after ${latest.name} yet`,
            `Pause ${shownName(n.path)} instead? It comes back after the waiting period. `
            + `To push tasks to a new sprint, open ${latest.name} and press Start the next sprint.`, "Not now")) {
            defer(n.path, button);
          }
        } }, "Push to the next sprint");
    };
    // With sprints, the free tasks are the current sprint's, or the next one's when it has none left.
    const sprintName = sprint ? (sprint.now ?? sprint.next).name : "";
    if (sprint) box.querySelector(".suggest-head").append(h("span", { class: "chip sprint-chip", title: sprint.now
      ? `The free tasks in the current sprint, ${sprint.now.name}${free.some((n) => n.nextSprint) ? `, which has none left, so ${sprint.next.name}'s` : ""}`
      : `No sprint is running, so the free tasks in the next one, ${sprint.next.name}` }, sprintName));
    /** Claiming a task from the next sprint moves it into the current one, in the same commit. */
    const moveTo = (n) => (n.nextSprint && sprint?.now ? { prop: sprint.prop, name: sprint.now.name } : null);
    const nextChip = (n) => (n.nextSprint ? h("span", { class: "chip next-sprint",
      title: sprint.now ? `From ${sprint.next.name}: ${sprint.now.name} has no free tasks left. Claiming it moves it into ${sprint.now.name}.`
        : `From ${sprint.next.name}, which starts on ${sprint.next.start}` }, "Next sprint") : null);
    const none = noSprintNow ? "No sprint is running now, and this box shows the current sprint only."
      : sprint ? `No free tasks in ${sprint.now ? sprint.now.name : sprint.next.name}${sprint.now && sprint.next ? ` or ${sprint.next.name}` : ""}.`
      : "No free tasks right now.";
    const claimed = mine.map((n) => row(n, editable && !n.agent
      ? h("button", { class: "chip claimed unclaim", type: "button",
        "aria-label": `Claimed task. Unclaim ${shownName(n.path)}`,
        onclick: (e) => unclaimSuggested(repo, n.path, who, whoLogin, e.currentTarget),
      }, h("span", { class: "claim-state", "aria-hidden": "true" }, "Claimed"),
      h("span", { class: "claim-action", "aria-hidden": "true" }, "Unclaim"))
      : h("span", { class: `chip claimed${n.agent ? " working" : ""}`,
        title: n.agent ? `${n.props.assignee}: an agent is working on it` : `Claimed by ${who}: your agent starts with it`,
      }, n.agent ? `${n.agent} is on it` : "Claimed")));
    const waitingList = waiting.length ? h("details", { class: "suggest-waiting" },
      h("summary", {}, icon("chevron"), `Paused (${waiting.length})`),
      h("ol", { class: "suggest-list" }, waiting.map((n) => row(n,
        editable ? h("button", { class: "btn small ghost", type: "button",
          title: "Resume it: it goes back to the status it had before the pause", onclick: (e) => bringBack(n.path, e.currentTarget),
        }, "Resume") : null)))) : null;
    if (!claimed.length && !free.length) return fill(list, h("li", { class: "muted" }, none), waitingList);
    fill(list, claimed, free.map((n) => row(n, [
      nextChip(n),
      n.backFromWaiting ? h("span", { class: "chip" }, "Back from pause") : null,
      editable && who
        ? h("button", { class: "btn small", type: "button", title: `Set its status to In Progress and its assignee to ${who}${
          moveTo(n) ? `, and move it into ${moveTo(n).name}` : ""}`,
          onclick: (e) => claimSuggested(repo, n.path, who, e.currentTarget, moveTo(n), waitDays) }, icon("check"), "Claim")
        : null,
      notNow(n)])),
    !free.length ? h("li", { class: "muted" }, none) : null, waitingList);
  }, () => fill(list, h("li", { class: "muted" }, "The tasks couldn't be read.")))
    .catch((e) => box.replaceWith(drawFailed("top-tasks block", e)));
  return box;
}

/**
 * What the Claim dialog adds when the task's planned assets are occupied by other tasks in progress: who has which,
 * so the person (or their agent) can check before starting. A warning only: nothing is locked. "" when there's none.
 * Reads what isn't known yet, and only the tasks that matter; throws when some couldn't be read and nothing was found.
 */
async function claimWarning(repo, path) {
  const setup = await loadTaskSetup(repo);
  const tree = app.trees.get(repo.id) ?? await loadTree(repo);
  // What could be read is in the caches, so a note that failed is tried again by the next Claim.
  const known = (name, p) => Object.hasOwn(baseCache(name, repo), tree.files.get(p));
  const own = (await readTaskAssets(repo, tree, [path])).get(path);
  if (known("taskAssets", path) && !own?.items.length) return ""; // it plans no files, so none can be shared
  const notes = (await baseNotes(repo, tree, [...tree.files.keys()].filter((p) => isSetupTask(setup, p))))
    .filter((n) => n.path === path || occupies(n.props, setup) || !known("baseProps", n.path));
  const assets = await readTaskAssets(repo, tree, notes.map((n) => n.path));
  const tasks = notes.map((n) => ({ ...n, assets: ownRepoAssets(repo, assets.get(n.path)) }));
  const conflicts = assetConflicts({ path, assets: ownRepoAssets(repo, assets.get(path)) }, tasks, setup);
  const partly = tree.truncated || notes.some((n) => !known("baseProps", n.path) || !known("taskAssets", n.path));
  if (!conflicts.length && partly) throw Error("Some tasks couldn't be read.");
  if (!conflicts.length) return "";
  const said = (t) => `${String(t.props.id ?? "").trim() || shownName(t.path)} (${t.props.status ?? ""}, ${t.props.assignee ?? ""})`;
  const lines = conflicts.slice(0, 3).map((c) => `${c.asset.path}${c.asset.folder ? "/" : ""}: ${c.tasks.map(said).join(", ")}`);
  return `Careful: other tasks in progress plan to change the same ${conflicts.length === 1 ? "asset" : "assets"}. ${lines.join("; ")}`
    + `${conflicts.length > 3 ? `; and ${conflicts.length - 3} more` : ""}.${partly ? " Some tasks couldn't be read, so there may be more." : ""}`;
}

/** How long the Claim dialog waits for the other tasks' files before it lets the person decide without them. */
const CLAIM_CHECK_MS = 8000;

/**
 * The Claim dialog. It opens at once and looks up the files other tasks plan to change (`claimWarning`). Claim pressed
 * before the answer waits for it, and a warning that comes then keeps the dialog open, so it's read first.
 */
function confirmClaim(repo, path, text) {
  const status = h("p", { class: "claim-check", role: "status" }, "Checking which files other tasks plan to change…");
  let timer, answered = false;
  const say = (said) => { answered = true; status.textContent = said; status.hidden = !said; return said; };
  const unknown = "The files other tasks plan to change couldn't be checked. Look at the task's Occupied assets before you start.";
  const looked = claimWarning(repo, path).catch(() => unknown).then(say);
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(answered ? "" : say(unknown)), CLAIM_CHECK_MS); });
  const checked = Promise.race([looked, late]);
  return modal({
    title: `Claim ${shownName(path)}?`, text, body: [status],
    buttons: [{ label: "Cancel", value: false },
      { label: "Claim", kind: "primary", canLeave: true, onclick: async (work) => answered || (!(await checked) && work.open()) }], // Cancel while it waits wins
  }).then((ok) => { clearTimeout(timer); return Boolean(ok); });
}

const taskMissing = (repo, path) => `${shownName(path)} wasn't found on ${savedOn(repo)}: it was moved or deleted${isLocal(repo) ? "" : ", or your token can't open it"}.`;
const changedTwice = (path) => `${shownName(path)} changed on this device and on GitHub. Open it to compare the two versions first.`;

/** How many times a claim is tried while the task changes under it. */
const CLAIM_TRIES = 3;

/**
 * Claims a task for `who`: one commit that sets its status and assignee, unless someone took it first.
 * `move` ({ prop, name }) also puts it in that sprint, in the same commit. When the task changed since it was read, the
 * save is refused: then the newest version says who has it, or is claimed when it's still free.
 */
async function claimSuggested(repo, path, who, button, move = null, waitDays = 7) {
  if (!await confirmClaim(repo, path,
    `Its status becomes In Progress and its assignee ${who}${move ? `, and it moves into ${move.name}` : ""}. Active work joins the current sprint when one exists. This saves the task to ${savedOn(repo)}.`)) return;
  button.disabled = true;
  const name = shownName(path);
  // The newest version of a task that also changed here would drop that change: it's only read, to say who has the task.
  let changedHere = "";
  try {
    for (let tries = 1; ; tries++) {
      const again = tries > 1;
      changedHere ||= copyStatus(repo, path); // each time: another tab may have saved the task meanwhile
      const { text, sha } = await gh.readText(repo, fullPath(repo, path), { fresh: again, readOnly: again && !!changedHere });
      const now = noteProps(text);
      const taken = String(now.assignee ?? "").trim();
      const eligible = suggestTasks([returnFromWaiting({ path, props: now }, waitDays)]).length > 0;
      // What was just read or written is known, so the list needn't read the task again.
      const known = baseCache("baseProps", repo);
      if (!eligible) {
        if (!again || !changedHere) {
          known[sha] = now;
          treeChanged(repo, path, sha);
        }
        toast(taken ? `${name} is already taken by ${taken}.` : `${name} is no longer available to claim.`, "error");
        break;
      }
      if (again && changedHere) throw Error(changedTwice(path));
      const extra = move ? [[move.prop, `[[${move.name}]]`]] : [];
      const next = await withWorkSprint(repo, path, claimTask(text, who, [...extra, ...clearWaitingDate(now), ...assignmentEdits(who)]));
      if (!next) throw Error(`${name} has no properties to change.`);
      const id = String(now.id ?? "").trim();
      let res;
      try {
        res = await gh.writeText(repo, fullPath(repo, path), next, sha, `${id ? id + ": c" : "C"}laimed by ${who}${move ? `, moved into ${move.name}` : ""} from ${APP_NAME}`);
      } catch (e) {
        if (!e.isConflict || e.onDevice) throw e; // the file on this device changed: the message says so
        if (tries === CLAIM_TRIES) throw Error(`${name} keeps changing on ${savedOn(repo)}. Try again in a moment.`);
        continue;
      }
      wroteCommit(repo, res);
      known[res.sha] = noteProps(next);
      treeChanged(repo, path, res.sha);
      toast(`Claimed ${name}`, "ok");
      break;
    }
  } catch (e) {
    toast(`Not claimed: ${e.status === 404 ? taskMissing(repo, path) : e.message}`, "error");
  }
  if (!refreshInboxBox(repo)) button.disabled = false;
}

async function unclaimSuggested(repo, path, who, login, button) {
  if (!await confirmDialog(`Unclaim ${shownName(path)}?`,
    "This clears its assignee and returns it to To Do.", "Unclaim")) return;
  return changeTask(repo, path, "status", "To Do", button, {
    said: `unclaimed by ${who}`,
    also: () => [["assignee", ""]],
    allow: (props) => claimedTasks([{ path, props }], who, login).some((task) => !task.agent),
  });
}

/** Draws the open page again (its top tasks box re-sorts), keeping the scroll. False when no page of `repo` with one is open. */
function refreshInboxBox(repo) {
  if (!(app.file?.repo === repo && app.file.dom?.preview.isConnected && app.file.dom.preview.querySelector(".suggest"))) return false;
  const scroll = $("#main").scrollTop;
  renderPreview();
  $("#main").scrollTop = scroll;
  return true;
}

/** Asks changeTask for the status a paused task had before its pause. */
const RESUME = Symbol("resume");

/**
 * Updates a task from a top tasks box in one commit. `said` (e.g.
 * "pushed to Sprint 2") is what the commit and the message say instead of "<key> set to <value>".
 * When the task changed meanwhile, `newest` gets its newest properties, for a control that isn't drawn again.
 */
const changeTask = (repo, path, key, wanted, picker, options) => inTurn(repo, path, picker, () => changeTaskNow(repo, path, key, wanted, picker, options));
async function changeTaskNow(repo, path, key, wanted, picker, { said = "", also = () => [], allow = null, fresh = false, newest = null } = {}) {
  picker.disabled = true;
  let saved = false, before = null;
  try {
    let data;
    try { data = await gh.readText(repo, fullPath(repo, path), { fresh, readOnly: true }); }
    catch (e) {
      if (!fresh || isLocal(repo) || !unreachable(e)) throw e;
      data = await gh.readText(repo, fullPath(repo, path)); // cached offline edits still queue normally
    }
    const { text, sha } = data;
    const now = before = noteProps(text);
    const known = baseCache("baseProps", repo);
    const changed = allow && !allow(now);
    const setup = taskSetupOf(repo), statusKey = fieldProp(setup, "status"), done = (v) => isDoneStatus(v, setup);
    // RESUME means the status the pause left.
    const value = wanted !== RESUME ? wanted : isPaused(now, statusKey) ? pauseEdits(now, { statusKey, action: "resume", done })[0][1] : String(now[statusKey] ?? "");
    let pause = [];
    if (!changed && key === statusKey && !(isPausedStatus(value) && isPaused(now, statusKey)) && String(value).trim().toLowerCase() !== String(now[key] ?? "").trim().toLowerCase()) {
      if (isPausedStatus(value)) pause = pauseEdits(now, { statusKey, action: "pause", done }).slice(1);
      else if (isPaused(now, statusKey)) pause = pauseEdits(now, { statusKey, action: "resume", done }).slice(1);
    }
    const next = !changed && await withWorkSprint(repo, path, setProps(text, [[key, value], ...also(now), ...pause]));
    if (!next || next === toLf(text)) {
      known[sha] = now;
      treeChanged(repo, path, sha);
      if (changed) {
        newest?.(now);
        toast(`${shownName(path)} changed since this box was drawn.`, "error");
      }
      else if (!next) toast(`${shownName(path)} has no properties to change.`, "error");
    } else {
      const id = String(now.id ?? "").trim();
      const res = await gh.writeText(repo, fullPath(repo, path), next, sha, `${id ? id + ": " : ""}${said || `${key} set to ${value}`} from ${APP_NAME}`);
      wroteCommit(repo, res);
      known[res.sha] = noteProps(next);
      treeChanged(repo, path, res.sha);
      checkInboxDot(repo);
      const note = key === statusKey ? resultNote(setup, value, next) : "";
      toast(said ? `${shownName(path)}: ${said}${note}` : key === "status" && isPausedStatus(value) ? `${shownName(path)}: paused`
        : `${shownName(path)}: ${key} is now ${value}${note}`, "ok");
    }
    saved = !!next;
  } catch (e) {
    const why = e.isConflict ? await changedMeanwhile(repo, path, e, { before, allow, newest }) : e.status === 404 ? taskMissing(repo, path) : e.message;
    toast(`Not changed: ${why}`, "error");
  }
  if (!refreshInboxBox(repo)) picker.disabled = false;
  return saved;
}

/**
 * Why a task's save was refused, in plain words. The app then knows its newest version, so what's drawn next shows that.
 * It isn't saved again on that version: the person hasn't seen it yet. A task that also changed on this device is left alone.
 */
async function changedMeanwhile(repo, path, refused, { before = null, allow = null, newest = null } = {}) {
  const name = shownName(path);
  // The copy's file changed on this device, not the task on GitHub.
  if (refused.onDevice && !isLocal(repo)) return `${name} changed on this device meanwhile. Open it to see.`;
  if (copyStatus(repo, path)) return changedTwice(path);
  try {
    const { text, sha } = await gh.readText(repo, fullPath(repo, path), { fresh: true, readOnly: true });
    if (copyStatus(repo, path)) return changedTwice(path); // it changed here while it was read
    const now = noteProps(text);
    baseCache("baseProps", repo)[sha] = now;
    treeChanged(repo, path, sha);
    newest?.(now); // before `allow`: a control that shows the newest values can be used again
    const changed = `${name} changed on ${savedOn(repo)} meanwhile`;
    // With another status or assignee it may be gone from the box now, so the message says how it is.
    const setup = taskSetupOf(repo), valueOf = (props, field) => shownValue(props?.[fieldProp(setup, field)]).trim();
    const status = valueOf(now, "status"), who = valueOf(now, "assignee");
    const state = status ? ` Its status is ${status}${who ? `, assigned to ${who}` : ""}.` : "";
    if (allow && !allow(now)) return `${changed}, so this no longer fits.${state}`;
    if (state && (status !== valueOf(before, "status") || who !== valueOf(before, "assignee"))) return `${changed}.${state} Try again if you still want to.`;
    return `${changed}. You see its newest state now; try again if you still want to.`;
  } catch (e) {
    return e.status === 404 ? taskMissing(repo, path) : `${name} changed on ${savedOn(repo)} meanwhile. Reload to see its newest state.`;
  }
}

/** Icons, external links, images and the colours of code: what the sanitized HTML still needs. */
function decorate(root, repo, fromPath) {
  for (const a of root.querySelectorAll('a[href^="http"]')) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener noreferrer"); } // a drawing's links have no such properties to set
  for (const part of [fillIcons, fillLinks, fillImages, fillMedia, fillDiagrams, fillMentions, fillTaskRefs, colourCode]) drawPart(() => part(root, repo, fromPath));
}

/**
 * Plain Markdown links to other files in the repo, `[Add a vault](Add%20a%20vault.md)`, open that file in the
 * app, as they do on GitHub, and `[Goals](#goals)` goes to that heading of the same file. A link to a file the repo
 * doesn't have is left as it is. A GitHub link to a file of a vault on this device opens in the app too, also when
 * it's another vault or isn't there any more (`openShared` then says so, with the link).
 */
function fillLinks(root, repo, fromPath) {
  const tree = app.trees.get(repo.id);
  if (!tree) return;
  for (const a of root.querySelectorAll("a[href]:not(.wikilink)")) {
    const link = relativeLink(a.getAttribute("href"), fromPath);
    const shared = !link && !a.closest(".assets") && githubFileLink(a.getAttribute("href")), found = shared && sharedFile(shared, app.repos, repo);
    if (found?.path) {
      const here = found.repo === repo && tree.files.has(found.path);
      a.dataset.github = shared.url; // for a printed or exported copy: its reader may not have the vault
      a.setAttribute("href", here ? hrefFor(repo, found.path, found.address ? `#${found.address}` : null) : sharedHash(shared.url));
      a.removeAttribute("target");
      if (!a.title) a.title = `Opens in ${found.repo.label}: ${found.path}`;
      if (here && found.path === fromPath) Object.assign(a.dataset, { path: fromPath, heading: found.address ? `#${found.address}` : "" });
      continue;
    }
    if (!link || !tree.files.has(link.path)) continue;
    const heading = link.address ? `#${link.address}` : "";
    a.setAttribute("href", hrefFor(repo, link.path, heading));
    if (link.path === fromPath) Object.assign(a.dataset, { path: fromPath, heading });
  }
}

// ---- folding headings, blocks and list subpoints ----

const foldButtons = new WeakSet(); // the arrows made here, to tell them from a note's own HTML

/** Fold state stays on this device, scoped to a repo and note. */
function foldsOf(repo, path) {
  const saved = store.get(`folds:${repo.id}:${path}`, []);
  return new Set(Array.isArray(saved) ? saved.filter((x) => typeof x === "string") : []);
}

function saveFolds(repo, path, folds) {
  store.set(`folds:${repo.id}:${path}`, [...folds]);
}

/** A list item's own text (without its subpoints) and the page it's from: what a fold is remembered by, so typing above it doesn't move it. */
function listItemKey(li, fromPath) {
  const own = li.cloneNode(true);
  for (const x of own.querySelectorAll(":scope > ul, :scope > ol, .fold")) x.remove();
  return `${fromPath}\n${own.textContent.replace(/\s+/g, " ").trim().slice(0, 120)}`;
}

/**
 * A block with nothing in it but buttons and fold arrows: no text, picture, table or control to fold away. A block
 * still loading (a base's grey bars) isn't empty: it fills in after the arrows are made, and keeps its own.
 */
function emptyBlock(block) {
  if (block.matches(".base-view") || block.querySelector(".sk, [aria-busy='true']")) return false;
  const copy = block.cloneNode(true);
  for (const el of copy.querySelectorAll("button")) el.remove();
  return !copy.textContent.trim() && !copy.querySelector("img, svg, table, canvas, iframe, video, audio, input, select, textarea");
}

/**
 * Each list item with subpoints gets an arrow that folds them all away, or shows them again. It only changes
 * the view: the note's text stays as it is. A bullet's arrow takes the bullet's place; a numbered or task
 * item's sits at the start of its line. The inbox overview draws its lists by itself, also while the page stays, so
 * it asks for their arrows each time, with a `scope` that keeps its folds apart; the page's own pass leaves them alone.
 */
function fillFolds(root, repo, fromPath, scope = "") {
  const folds = foldsOf(repo, fromPath);
  // The page and the overview share one saved list, so a change goes into what is saved now, not over it.
  const change = (edit) => { const saved = foldsOf(repo, fromPath); edit(folds); edit(saved); saveFolds(repo, fromPath, saved); };
  const mine = (el) => scope || !el.closest(".inbox-overview");
  const headings = [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(mine);
  const headingCounts = new Map();
  const headingRows = headings.map((heading) => {
    const level = Number(heading.tagName.slice(1));
    const text = heading.dataset.heading || heading.textContent.trim();
    const name = `${level}:${text}`;
    const occurrence = headingCounts.get(name) || 0;
    headingCounts.set(name, occurrence + 1);
    const hidden = [];
    for (let node = heading.nextElementSibling; node && !( /^H[1-6]$/.test(node.tagName) && Number(node.tagName.slice(1)) <= level); node = node.nextElementSibling) hidden.push(node);
    return { heading, level, text, key: `${scope}heading:${name}:${occurrence}`, hidden };
  });
  // The blocks in src/blocks/ and the note's own parts each fold as one piece.
  const blockSelector = [...BLOCK_CLASSES.map((c) => `.${c}`), ".note-section", ".mermaid-diagram", ".callout", "pre", ".base-view"].join(", ");
  const blocks = [...root.querySelectorAll(blockSelector)].filter((el) => !el.parentElement.closest(blockSelector));
  // One arrow a section: a block that opens with its own heading (a task's Description, its Comments), or that is all
  // there is under a heading, folds with that heading's arrow, so it gets none of its own. A block with nothing in it
  // but buttons (an empty Subtasks) gets none either. A <details> block keeps its arrow: it opens on its own.
  const quiet = new Set(blocks.filter((block) => block.tagName !== "DETAILS" && emptyBlock(block)));
  for (const row of headingRows) {
    const parent = row.heading.parentElement;
    const own = parent !== root && blocks.includes(parent) && parent.firstElementChild === row.heading ? parent : null;
    const only = row.hidden.length === 1 && blocks.includes(row.hidden[0]) ? row.hidden[0] : null;
    for (const block of [own, only]) if (block && block.tagName !== "DETAILS") quiet.add(block);
  }
  const blockCounts = new Map();
  const blockRows = blocks.map((block) => {
    // A kept block still has the classes its fold gave it.
    const type = [...block.classList].filter((c) => !["has-fold", "fold-block", "folded"].includes(c)).sort().join(".") || block.tagName.toLowerCase();
    const occurrence = blockCounts.get(type) || 0;
    blockCounts.set(type, occurrence + 1);
    return { block, key: `block:${type}:${occurrence}` };
  });
  const buttonFor = (key, label, count, apply) => {
    const badge = h("span", { class: "fold-count", "aria-hidden": "true" });
    const button = h("button", { type: "button", class: "fold fold-part" }, icon("chevron"), badge);
    foldButtons.add(button);
    const show = (folded) => {
      button.setAttribute("aria-expanded", String(!folded));
      button.setAttribute("aria-label", folded ? `Show ${label} (${count} ${count === 1 ? "item" : "items"} hidden)` : `Fold ${label} (${count} ${count === 1 ? "item" : "items"})`);
      button.title = button.getAttribute("aria-label");
      badge.textContent = folded ? `${count} hidden` : "";
      apply(folded);
    };
    button.showFoldState = show;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      const folded = !folds.has(key);
      change((x) => (folded ? x.add(key) : x.delete(key)));
      show(folded);
      refreshHidden();
    });
    show(folds.has(key));
    return button;
  };
  for (const row of headingRows) {
    row.heading.classList.add("has-fold");
    row.heading.prepend(buttonFor(row.key, `section ${row.text}`, row.hidden.length, (folded) => row.heading.classList.toggle("folded", folded)));
  }
  for (const row of blockRows) {
    if (quiet.has(row.block)) continue;
    if (row.block.tagName === "DETAILS" && !folds.has(row.key) && !folds.has(`open:${row.key}`) && !row.block.open) folds.add(row.key);
    const callout = row.block.matches(".callout");
    // The overview's box is kept when the page is drawn again, with the arrow it had.
    for (const old of row.block.querySelectorAll(":scope > .fold")) if (foldButtons.has(old)) old.remove();
    // A folded callout keeps its title, so what it hides is what's in its body.
    const count = [...((callout && row.block.querySelector(":scope > .callout-body")) || row.block).children].length;
    // A callout with a title alone has nothing to fold.
    if (callout && !count) continue;
    row.block.classList.add("has-fold", "fold-block");
    const button = buttonFor(row.key, callout ? "callout" : "block", count, (folded) => {
      row.block.classList.toggle("folded", folded);
      if (row.block.tagName === "DETAILS") row.block.open = !folded;
    });
    // A callout's arrow starts its title line, so the callout doesn't open with an empty line. A folding callout
    // (`[!tip]-`) has its own arrow on its title, the summary, so it gets no second one.
    const summary = row.block.tagName === "DETAILS" && row.block.querySelector(":scope > summary");
    if (summary) { if (!callout) summary.after(button); }
    else ((callout && row.block.querySelector(":scope > .callout-title")) || row.block).prepend(button);
    if (row.block.tagName === "DETAILS") {
      button.showFoldState(folds.has(row.key));
      row.block.addEventListener("toggle", () => {
        const folded = !row.block.open;
        change((x) => { x[folded ? "add" : "delete"](row.key); x[folded ? "delete" : "add"](`open:${row.key}`); });
        row.block.classList.toggle("folded", folded);
        button.showFoldState(folded);
        refreshHidden();
      });
    }
  }
  for (const li of [...root.querySelectorAll("li")].filter(mine)) {
    if (![...li.children].some((c) => c.tagName === "UL" || c.tagName === "OL") || li.querySelector(":scope > .fold, :scope > p > .fold")) continue;
    const key = scope + listItemKey(li, fromPath);
    const button = h("button", { type: "button", class: "fold" }, icon("chevron"));
    foldButtons.add(button);
    const show = (folded) => {
      li.classList.toggle("folded", folded);
      button.setAttribute("aria-expanded", String(!folded));
      button.setAttribute("aria-label", folded ? "Show the subpoints" : "Fold the subpoints");
      button.title = folded ? "Show the subpoints" : "Fold the subpoints";
    };
    button.addEventListener("click", (e) => {
      e.preventDefault();
      const folded = !li.classList.contains("folded");
      change((x) => (folded ? x.add(key) : x.delete(key)));
      show(folded);
    });
    li.classList.add("has-fold");
    show(folds.has(key));
    // In a loose list the line is a paragraph: the arrow goes inside it, so it stays on the same line.
    const line = li.firstElementChild?.tagName === "P" ? li.firstElementChild : li;
    const box = line.querySelector(":scope > input.task");
    // A checkbox sits in the margin, so the arrow goes after it, in place of the space before the text.
    if (box?.nextSibling?.nodeType === Node.TEXT_NODE) box.nextSibling.textContent = box.nextSibling.textContent.replace(/^\s+/, "");
    if (box) box.after(button); else line.prepend(button);
  }
  function refreshHidden() {
    for (const el of root.querySelectorAll(".heading-fold-hidden")) if (mine(el)) el.classList.remove("heading-fold-hidden");
    for (const row of headingRows) if (folds.has(row.key)) row.hidden.forEach((el) => el.classList.add("heading-fold-hidden"));
  }
  refreshHidden();
}

// ---- Mermaid diagrams: ```mermaid blocks ----

// Mermaid is ~3.5 MB, so it's a file of its own, loaded only when a page has a diagram.
let mermaidLoad = null;
function loadMermaid() {
  mermaidLoad ||= new Promise((resolve, reject) => {
    const script = h("script", { src: "vendor/mermaid.min.js" });
    script.onload = () => (window.mermaid ? resolve(window.mermaid) : reject(new Error("Mermaid didn't start")));
    script.onerror = () => { script.remove(); reject(new Error("Couldn't load Mermaid")); };
    document.head.append(script);
  }).catch((e) => { mermaidLoad = null; throw e; });
  return mermaidLoad;
}

const diagramSvgs = new Map(); // theme + source -> SVG, so the preview doesn't redraw while typing
let mermaidTheme = "", diagramCount = 0;

function diagramSvg(src, theme = pageIsDark() ? "dark" : "default") {
  const key = `${theme}\n${src}`;
  if (!diagramSvgs.has(key)) {
    diagramSvgs.set(key, loadMermaid().then(async (mermaid) => {
      if (mermaidTheme !== theme) {
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme: theme === "pdf" ? "default" : theme,
          htmlLabels: theme !== "pdf", flowchart: { htmlLabels: theme !== "pdf" } });
        mermaidTheme = theme;
      }
      // suppressErrorRendering: on bad syntax render() just throws, leaving no error graphic in the page.
      return (await mermaid.render(`mermaid-${++diagramCount}`, src)).svg;
    }).catch((e) => { diagramSvgs.delete(key); throw e; }));
  }
  return diagramSvgs.get(key);
}

/** Draws each diagram placeholder (Mermaid's strict mode sanitizes the SVG); on a failure its code stays, with a note. */
function fillDiagrams(root) {
  for (const el of root.querySelectorAll(".mermaid-diagram")) {
    const src = el.querySelector("code")?.textContent;
    if (!src) continue;
    el.dataset.diagramSource = src;
    diagramSvg(src).then((svg) => {
      el.innerHTML = svg;
      el.classList.add("drawn");
      // Mermaid shrinks a wide diagram to fit the page. Below 70% of its size (about 11px labels) the box scrolls instead.
      const drawn = el.querySelector("svg");
      const natural = parseFloat(drawn?.style.maxWidth);
      if (natural) drawn.style.minWidth = `${Math.round(natural * 0.7)}px`;
    }, () => el.append(h("p", { class: "note diagram-error" }, "This diagram couldn't be drawn; its code is shown instead.")));
  }
}

/** The front matter as a Properties box; `skip` (lower-case keys) leaves out what a task's form already shows. */
/** The note's properties, folded open or closed: as last left on notes, or `open` when given (a task's start closed). */
function propertiesBox(raw, env, skip = null, repo = null, open = undefined) {
  let data;
  try { data = yamlLoad(raw); } catch { return h("pre", { class: "props-raw" }, raw); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return h("pre", { class: "props-raw" }, raw);
  const show = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const entries = Object.entries(data).filter(([key]) => !skip?.has(key.toLowerCase()));
  if (!entries.length) return "";
  const cells = entries.flatMap(([key, value]) => {
    // Tags are chips that open the Find page with that tag.
    if (repo && ["tags", "tag"].includes(key.toLowerCase())) {
      const tags = noteTags({ tags: value });
      if (tags.length) return [h("div", { class: "prop-key" }, key), h("div", { class: "prop-vals" }, tags.map((t) => tagChip(repo, t)))];
    }
    const vals = h("div", { class: "prop-vals" });
    vals.innerHTML = sanitize((Array.isArray(value) ? value : [value]).filter((v) => v !== "" && v != null)
      .map((v) => `<span class="prop-val">${md.renderInline(show(v), env)}</span>`).join(""));
    return [h("div", { class: "prop-key" }, key), vals];
  });
  const box = h("details", { class: "props", open: open ?? store.get("propsOpen", true) },
    h("summary", {}, icon("chevron"), "Properties"), h("div", { class: "prop-list" }, cells));
  if (open === undefined) box.addEventListener("toggle", () => store.set("propsOpen", box.open));
  return box;
}

const blobUrls = new Map();
function blobUrl(repo, sha, path = "") {
  // GitHub sends the bytes untyped; browsers guess PNG or JPEG, but draw an SVG (or show a PDF) only when it says it is one.
  // Audio and video need their type too, or some browsers won't play them.
  const type = /\.svg$/i.test(path) ? "image/svg+xml" : /\.pdf$/i.test(path) ? "application/pdf" : mediaType(path);
  const key = `${repo.id}:${sha}:${type}`; // the same bytes can have two names
  const typed = (b) => (type ? new Blob([b], { type }) : b);
  if (!blobUrls.has(key)) {
    blobUrls.set(key, gh.readBlob(repo, sha).then((b) => URL.createObjectURL(typed(b)), (e) => { blobUrls.delete(key); throw e; }));
  }
  return blobUrls.get(key);
}

/** The path of a picture named in a note: beside the note first, then as a link finds it. */
const imageAt = (tree, rel, fromPath) => pictureTarget(tree.index, rel, fromPath);

/** The note's banner, with its name on it, and its chooser (src/banner.js). */
const banners = createBanners({ app, h, fill, icon, modal, problemLine, sayProblem, canEdit, isLocal, shownName, imageAt, blobUrl, saveAttachment,
  setProperty, redrawNote, renderHeader, packed: packedFiles() });

/** A small picture as a link to its own page, where it's in full size. */
const fullSizeLink = (repo, path, img = null) => h("a", { class: "review-picture", href: hrefFor(repo, path), title: "Open in full size", "aria-label": `Screenshot ${baseName(path)}: open in full size` }, img);

/** Images live in a private repo, so each is fetched with the token and shown from a blob. A review's screenshots are small links. */
function fillImages(root, repo, fromPath) {
  const tree = app.trees.get(repo.id);
  const show = (img, path, holder) => {
    const sha = path && tree.files.get(path);
    if (!sha) { holder.textContent = `Missing image: ${img.alt}`; holder.classList.add("missing"); return; }
    if (img.closest('[data-section="review"]')) { const link = fullSizeLink(repo, path); img.replaceWith(link); link.append(img); }
    blobUrl(repo, sha, path).then((url) => { img.src = url; }, () => { holder.textContent = `Couldn't load ${img.alt}`; });
  };
  for (const el of root.querySelectorAll(".embed-img")) {
    const img = h("img", { alt: el.dataset.alt, loading: "lazy" });
    if (el.dataset.width) img.style.width = `${el.dataset.width}px`;
    el.append(img);
    if (el.dataset.pixel) { img.dataset.pixel = "1"; img.dataset.width = el.dataset.width; pixelArt(img); } // on the picture, so that an export's copy has them too
    show(img, el.dataset.path, el);
  }
  // Plain Markdown images with a relative path: ![](Attachments/x.png)
  for (const img of root.querySelectorAll("img[src]")) {
    const src = img.getAttribute("src");
    if (+img.dataset.width) img.style.width = `${+img.dataset.width}px`;
    if (/^(https?:|data:|blob:)/i.test(src)) { if (img.dataset.pixel) pixelArt(img); continue; }
    let rel;
    try { rel = decodeURIComponent(src); } catch { rel = src; }
    const path = imageAt(tree, rel, fromPath);
    // ![](Attachments/lesson.mp3): a player, as for ![[lesson.mp3]].
    if (isMediaPath(rel)) { img.replaceWith(mediaPlayer(repo, path, mediaKind(rel), img.alt || rel)); continue; }
    img.removeAttribute("src");
    if (img.dataset.pixel) pixelArt(img);
    show(img, path, img.parentElement);
  }
}

// ---- audio and video: ![[lesson.mp3]] and ![[clip.mp4]] ----

const SPEEDS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2];
const SKIP_SECONDS = 5;

/** Puts a player where each audio or video embed is. */
function fillMedia(root, repo) {
  for (const el of root.querySelectorAll(".embed-media")) {
    if (el.firstChild) continue;
    el.append(mediaPlayer(repo, el.dataset.path, el.dataset.kind, el.dataset.alt));
  }
}

/**
 * A small player for an audio or video file in the vault: the browser's own controls (play, pause, the time bar,
 * the volume), and what helps when learning from a recording: 5 seconds back or on, the speed (remembered on this
 * device) and Repeat. The file is fetched with the token, like an image, when the player comes into view. If the
 * browser can't play it (a codec it lacks), a line says so and Download stays.
 */
function mediaPlayer(repo, path, kind, label) {
  label ||= baseName(path || "");
  const sha = path && app.trees.get(repo.id)?.files.get(path);
  const box = h("span", { class: `player player-${kind}`, role: "group", "aria-label": `${kind === "video" ? "Video" : "Audio"}: ${label}` });
  if (!sha) {
    box.classList.add("missing");
    box.append(`Missing ${kind}: ${label}`);
    return box;
  }
  const media = h(kind, { controls: true, preload: "metadata", playsinline: kind === "video", title: label });
  const note = h("span", { class: "player-note", role: "status" });
  const setRate = (rate) => { media.defaultPlaybackRate = rate; media.playbackRate = rate; };
  const speed = Number(store.get("mediaSpeed", 1));
  const speedPick = h("select", { class: "player-speed", title: "Speed", "aria-label": "Speed" },
    SPEEDS.map((s) => h("option", { value: String(s), selected: s === speed }, `${s}×`)));
  speedPick.addEventListener("change", () => {
    const rate = Number(speedPick.value) || 1;
    setRate(rate);
    store.set("mediaSpeed", rate);
  });
  media.addEventListener("loadedmetadata", () => setRate(Number(speedPick.value) || 1));
  media.addEventListener("error", () => {
    if (!media.getAttribute("src")) return;
    note.textContent = "This browser can't play this file. Download it to play it in another app.";
  });
  // One recording at a time: starting one pauses the others on the page.
  media.addEventListener("play", () => {
    for (const other of document.querySelectorAll(".player audio, .player video")) if (other !== media) other.pause();
  });
  const skip = (by) => {
    if (!Number.isFinite(media.duration)) return;
    media.currentTime = Math.min(Math.max(0, media.currentTime + by), media.duration);
  };
  const button = (text, title, onclick, extra = {}) =>
    h("button", { type: "button", class: "btn small player-btn", title, "aria-label": title, onclick, ...extra }, text);
  const repeat = button("Repeat", "Repeat: play it again and again", () => {
    media.loop = !media.loop;
    repeat.setAttribute("aria-pressed", String(media.loop));
    repeat.classList.toggle("on", media.loop);
  }, { "aria-pressed": "false" });
  const download = h("a", { class: "btn small player-btn", download: baseName(path), "aria-disabled": "true",
    title: `Download ${label}`, "aria-label": `Download ${label}` }, icon("download"));
  const tools = h("span", { class: "player-tools" },
    button(`−${SKIP_SECONDS} s`, `Back ${SKIP_SECONDS} seconds`, () => skip(-SKIP_SECONDS)),
    button(`+${SKIP_SECONDS} s`, `On ${SKIP_SECONDS} seconds`, () => skip(SKIP_SECONDS)),
    speedPick, repeat, download, h("span", { class: "player-name" }, label));
  box.append(media, tools, note);
  let loading = false;
  const load = () => {
    if (loading) return;
    loading = true;
    blobUrl(repo, sha, path).then((url) => {
      media.src = url;
      download.href = url;
      download.removeAttribute("aria-disabled");
    }, (e) => { note.textContent = `Couldn't load ${label}: ${e.message}`; });
  };
  if ("IntersectionObserver" in window) {
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((entry) => entry.isIntersecting)) { watch.disconnect(); load(); }
    }, { rootMargin: "300px" });
    watch.observe(box);
    // A keyboard user can reach it before it scrolls into view.
    box.addEventListener("focusin", () => { watch.disconnect(); load(); }, { once: true });
  } else load();
  return box;
}

// ---- embedded pages: ![[Page]] and ![[Page#Heading]] ----

const pageTexts = new Map();
function pageText(repo, path) {
  const key = `${repo.id}:${app.trees.get(repo.id).files.get(path)}`;
  if (!pageTexts.has(key)) {
    pageTexts.set(key, gh.readText(repo, fullPath(repo, path)).then((d) => d.text, (e) => { pageTexts.delete(key); throw e; }));
  }
  return pageTexts.get(key);
}

/** The part of a note an embed shows: one heading's section, or the whole note without its front matter and nav box. */
function embeddedPart(text, heading) {
  let src = toLf(text);
  const fm = splitFrontMatter(src);
  if (fm) src = src.slice(fm.length);
  const nav = findNavBlock(src);
  if (nav) src = src.slice(0, nav.from) + src.slice(nav.to);
  if (!heading) return src;
  const want = norm(heading);
  const headings = [];
  for (const token of md.parse(src, {})) {
    if (token.level !== 0) continue;
    if (token.type === "heading_open") {
      const [line, after] = token.map;
      headings.push({ name: token.attrGet("data-heading"), level: Number(token.tag[1]), line, after });
    } else if (token.type === "fence") {
      const kind = fenceLanguage(token.info);
      if (Object.hasOwn(NOTE_SECTIONS, kind)) headings.push({ name: NOTE_SECTIONS[kind], level: 2, line: token.map[0], content: token.content });
    }
  }
  const at = headings.findIndex(({ name }) => norm(name) === want);
  if (at < 0) return null;
  const { content, level, after } = headings[at];
  if (content !== undefined) return content;
  const end = headings.slice(at + 1).find((next) => next.level <= level)?.line;
  return src.split("\n").slice(after, end).join("\n");
}

function fillEmbeds(root, repo, fromPath) {
  eachBlock(root.querySelectorAll(".embed-page"), (el) => {
    const { path, heading } = el.dataset;
    const head = el.querySelector(".embed-head");
    head.prepend(icon("file"));
    const body = el.querySelector(".embed-body");
    if (path === fromPath && !heading) { body.remove(); return; }
    fill(body, h("div", { class: "sk" }), h("div", { class: "sk" }));
    pageText(repo, path).then((text) => {
      const part = embeddedPart(text, heading);
      if (part == null) { fill(body, h("p", { class: "note" }, `No heading “${heading}” on that page.`)); return; }
      body.innerHTML = sanitize(renderNote(md, part, linkEnv(repo, path, 1)).html);
      // Its checkboxes belong to the other page, so they can't be ticked from here.
      for (const box of body.querySelectorAll("input.task")) box.disabled = true;
      decorate(body, repo, path);
    }).catch((e) => fill(body, h("p", { class: "note error" }, `Couldn't load it: ${e.message}`)));
  }, () => "embedded page");
}

// ---- Bases: ![[X.base]] embeds and .base files, shown as tables ----

const BLOBS_PER_QUERY = 100;
const HISTORIES_PER_QUERY = 50; // each one searches the branch's commits, so fewer per request
const IS_SHA = /^[0-9a-f]{40}$/;

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Runs `fn` on every item, at most `n` at a time. */
async function inParallel(items, n, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

/**
 * Caches kept in this browser per repo: front matter by blob sha (`baseProps`), last commit dates by
 * path@sha (`baseDates`). A changed note has a new sha, so it's read again by itself.
 */
const baseCaches = new Map();
function baseCache(name, repo) {
  const key = `${name}:${repo.id}`;
  if (!baseCaches.has(key)) {
    const kept = store.get(key, {});
    baseCaches.set(key, kept && typeof kept === "object" ? kept : {});
  }
  return baseCaches.get(key);
}

/** Drops what the tree no longer has, then saves. Full or blocked storage only means reading again next time. */
function keepBaseCache(name, repo, keep) {
  const cache = baseCache(name, repo);
  for (const k of Object.keys(cache)) if (!keep(k)) delete cache[k];
  if (!mirror.deleted.has(repo.id)) store.set(`${name}:${repo.id}`, cache);
}

/** The texts of many notes: up to 100 per GraphQL request, and the REST API for whatever that didn't bring. */
async function readNotes(repo, tree, paths) {
  const texts = new Map();
  const bySha = paths.filter((p) => IS_SHA.test(tree.files.get(p)));
  if (!isLocal(repo)) await inParallel(chunks(bySha, BLOBS_PER_QUERY), 3, async (batch) => {
    const fields = batch.map((p, i) => `b${i}: object(oid: "${tree.files.get(p)}") { ... on Blob { text } }`).join("\n");
    try {
      const data = await gh.graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {\n${fields}\n} }`,
        { owner: repo.owner, name: repo.repo });
      batch.forEach((p, i) => {
        const text = data.repository?.[`b${i}`]?.text;
        if (text != null) texts.set(p, text);
      });
    } catch { /* GraphQL refused: the REST API reads these one by one below */ }
  });
  await inParallel(paths.filter((p) => !texts.has(p)), 6, async (p) => {
    const sha = tree.files.get(p);
    try {
      texts.set(p, IS_SHA.test(sha) ? await gh.readBlobText(repo, sha) : (await gh.readText(repo, fullPath(repo, p))).text);
    } catch { /* that note shows without properties, and isn't cached */ }
  });
  return texts;
}

/** The notes a base can show, as [{ path, props }], reading only those not cached yet. */
async function baseNotes(repo, tree, paths) {
  const cache = baseCache("baseProps", repo);
  const missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
  if (missing.length) {
    for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = noteProps(text);
    const live = new Set(tree.files.values());
    keepBaseCache("baseProps", repo, (sha) => live.has(sha));
  }
  return paths.map((p) => ({ path: p, props: reviveDates(cache[tree.files.get(p)] ?? {}) }));
}

/** Whether each task can be started now (`taskState`), from its whole text: cached by blob sha, like the bases' properties. */
async function taskStates(repo, tree, paths) {
  store.remove(`taskState:${repo.id}`);
  const cache = baseCache("taskState2", repo);
  const missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
  if (missing.length) {
    for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = taskState(text);
    const live = new Set(tree.files.values());
    keepBaseCache("taskState2", repo, (sha) => live.has(sha));
  }
  return new Map(paths.map((p) => [p, cache[tree.files.get(p)] ?? null]));
}

/** The answer written on each task (`taskAnswer`), from its whole text: cached by blob sha, like `taskStates`. */
async function taskAnswers(repo, tree, paths, identity) {
  const cacheName = `taskAnswer3:${identity.login}:${identity.agent}`;
  const cache = baseCache(cacheName, repo);
  const missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
  if (missing.length) {
    for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = taskAnswer(text, identity);
    const live = new Set(tree.files.values());
    keepBaseCache(cacheName, repo, (sha) => live.has(sha));
  }
  return new Map(paths.map((p) => [p, cache[tree.files.get(p)] ?? ""]));
}

/** Each vault's agents at work: repo id -> { tree, version, key, load, retry }, `load` a promise of a Map path -> { entry, committed, sure }. */
const signLoads = new Map();
/** What was last read of each task (vault, place and path), shown at once when the page is drawn again. */
const lastSigns = new Map();
let signReads = 0, forgottenReads = 0; // each read has its number
const forgetSigns = () => { forgottenReads = signReads; signLoads.clear(); lastSigns.clear(); };
/** A commit date GitHub didn't give is asked for again after this long. */
const SIGN_RETRY = 5 * 60000;
function agentSigns(repo, setup, path) {
  const tree = app.trees.get(repo.id);
  if (!tree) return Promise.resolve(new Map());
  // The notes' fields can be a version behind the tree, so the tasks are part of what is known, and the asked one is always read.
  const working = (taskNotes(repo, setup).notes ?? []).filter((n) => agentWorks(n.props, setup)).map((n) => n.path);
  const paths = [...new Set([...working, path])].filter((p) => tree.files.has(p)).sort(), key = paths.join("\n");
  const known = signLoads.get(repo.id);
  if (known?.tree === tree && known.version === tree.version && known.key === key && Date.now() < known.retry) return known.load;
  const entry = { tree, version: tree.version, key, load: null, retry: Infinity };
  const nr = ++signReads;
  const read = async () => {
    const cache = baseCache("agentEntry2", repo), missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
    const [dates] = await Promise.all([lastCommitDates(repo, tree, paths), missing.length && readNotes(repo, tree, missing).then((texts) => {
      for (const [p, text] of texts) cache[tree.files.get(p)] = lastEntry(text);
      const live = new Set(tree.files.values());
      keepBaseCache("agentEntry2", repo, (sha) => live.has(sha));
    })]);
    const signs = new Map(paths.map((p) => [p, { entry: cache[tree.files.get(p)] ?? null, committed: dates.get(p) ?? null, sure: isLocal(repo) || dates.has(p), nr }]));
    if ([...signs.values()].some((x) => !x.sure)) entry.retry = Date.now() + SIGN_RETRY;
    return signs;
  };
  entry.load = read().catch((e) => { console.error(e); entry.retry = Date.now() + SIGN_RETRY; return new Map(); });
  signLoads.set(repo.id, entry);
  return entry.load;
}

/**
 * When an agent's task in progress was last updated, and its last step; marked when that is too long ago, but never
 * while GitHub's date for it is missing. Null for any other task. What was read before shows at once, and its time goes
 * on (`drawSigns`); the status never changes. `full` adds the exact time.
 */
function agentSignLine(repo, setup, path, props, full = false) {
  if (!agentWorks(props, setup)) return null;
  const line = h("div", { class: "agent-sign" }), key = `${repo.id}\n${vaultPlace(repo)}\n${path}`;
  const draw = (read) => {
    const sign = agentSign(read.entry, read.committed), { at, day, step } = sign, quiet = sign.quiet && read.sure;
    const exact = at != null && full ? ` (${new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})` : "";
    const when = at != null ? agoText(at) + exact : day ? `on ${day}` : "";
    line.hidden = !when && !step;
    line.classList.toggle("quiet", quiet);
    line.title = at != null ? new Date(at).toLocaleString() : "";
    fill(line, quiet ? [icon("warning"), h("strong", {}, "Check this: ")] : null, h("span", { class: "agent-when" }, when ? `last update ${when}` : "last step"),
      step ? [h("span", { class: "agent-dot" }, when ? " \u00b7 " : ": "), h("span", { class: "agent-step" }, step)] : null);
  };
  const load = () => agentSigns(repo, setup, path).then((signs) => {
    const read = signs.get(path);
    if (read?.nr > forgottenReads && !(lastSigns.get(key)?.nr > read.nr)) lastSigns.set(key, read); // a slow older read never replaces a newer one
    if (lastSigns.has(key)) draw(lastSigns.get(key)); else line.hidden = true;
  });
  line.drawSign = () => {
    const read = lastSigns.get(key);
    if (read) draw(read);
    if (!read?.sure) load();
  };
  if (lastSigns.has(key)) draw(lastSigns.get(key)); else line.textContent = "Last update: loading\u2026";
  load();
  return line;
}
/** The times on the page go on counting without a redraw. */
const drawSigns = () => { for (const line of document.querySelectorAll(".agent-sign")) line.drawSign?.(); };

/** "Last modified" is the date of the last commit that changed the note: a Map path -> Date. Failures leave gaps. */
async function lastCommitDates(repo, tree, paths) {
  const cache = baseCache("baseDates", repo);
  const key = (p) => `${p}@${tree.files.get(p)}`;
  if (isLocal(repo)) return new Map(); // no commits on this device
  const missing = paths.filter((p) => !Object.hasOwn(cache, key(p)));
  await inParallel(chunks(missing, HISTORIES_PER_QUERY), 3, async (batch) => {
    const fields = batch.map((p, i) => `h${i}: history(first: 1, path: ${JSON.stringify(fullPath(repo, p))}) { nodes { committedDate } }`).join("\n");
    try {
      const data = await gh.graphql(`query($owner: String!, $name: String!, $ref: String!) { repository(owner: $owner, name: $name) {
        ref(qualifiedName: $ref) { target { ... on Commit {\n${fields}\n} } } } }`,
      { owner: repo.owner, name: repo.repo, ref: `refs/heads/${repo.branch}` });
      const target = data.repository?.ref?.target;
      batch.forEach((p, i) => {
        const date = target?.[`h${i}`]?.nodes?.[0]?.committedDate;
        if (date) cache[key(p)] = date;
      });
    } catch { /* the column stays empty for these */ }
  });
  if (missing.length) {
    const live = new Set([...tree.files].map(([p, sha]) => `${p}@${sha}`));
    keepBaseCache("baseDates", repo, (k) => live.has(k));
  }
  return new Map(paths.filter((p) => cache[key(p)]).map((p) => [p, new Date(cache[key(p)])]));
}

/** One load per base and tree version, shared by every embed of it: { base, notes, tree, dates }. */
const baseLoads = new Map();
function loadBase(repo, path, source = null) {
  const tree = app.trees.get(repo.id);
  // A ```base block's view is its own text, so the text is part of the key: an edit to it is a new view.
  const prefix = `${repo.id}:${path}:${source == null ? "" : `block:${source}:`}`;
  const key = prefix + tree.version;
  if (!baseLoads.has(key)) {
    // Typing in a block makes a new key each time: the page's older block loads go (its notes stay cached by sha).
    const old = source == null ? prefix : `${repo.id}:${path}:block:`;
    for (const k of baseLoads.keys()) if (k.startsWith(old)) baseLoads.delete(k);
    const load = (async () => {
      const base = parseBase(source ?? await pageText(repo, path));
      const notes = await baseNotes(repo, tree, candidatePaths(base, [...tree.files.keys()]));
      return { base, notes, tree, dates: null, datesLoading: null };
    })();
    baseLoads.set(key, load);
    load.catch(() => baseLoads.delete(key));
  }
  return baseLoads.get(key);
}

function fillBases(root, repo, fromPath = "") {
  // An embed alone in its paragraph: the table takes the paragraph's place.
  const places = [...root.querySelectorAll(".embed-base")].map((el) => {
    const p = el.parentElement;
    return p?.tagName === "P" && p.childNodes.length === 1 ? p : el;
  });
  eachBlock(places, (el) => {
    const embed = el.matches(".embed-base") ? el : el.querySelector(".embed-base");
    el.replaceWith(baseView(repo, embed.dataset.path));
  }, () => "embedded base");
}

/** A board. `partly`: some notes couldn't be read, so no card doesn't mean there's no task. */
function taskBoard(f, columns, setup, options, index, identity, partly = false) {
  const writable = canWrite(f.repo), mode = options.swimlanes || "";
  const editableFields = setup.fields.filter(field => field.on && ["priority", "assignee"].includes(field.key));
  const login = loginFor(f.repo), mine = login ? h("input", { type: "checkbox", checked: !!identity }) : null;
  mine?.addEventListener("change", async () => {
    if (!f.myBoards) f.myBoards = new Map();
    if (mine.checked) {
      const people = await loadPeople(f.repo).catch(() => []);
      if (!mine.isConnected || !mine.checked) return;
      const name = people.find(person => person.login.toLowerCase() === login.toLowerCase())?.name ?? login;
      f.myBoards.set(index, { name, login });
    } else f.myBoards.delete(index);
    redrawNote();
    f.dom.preview.querySelector(`.task-board[data-board="${index}"] .board-mine input`)?.focus({ preventScroll: true });
  });
  const key = fieldProp(setup, "status"), notes = taskNotes(f.repo, setup).notes ?? [];
  const resolve = (target, from) => app.trees.get(f.repo.id).index.resolve(target, from);
  const lanes = boardLanes(columns, notes, mode, setup, resolve);
  let dragged = null;
  const move = async (card, status, picker, from, to = from) => {
    if (picker.disabled || status === card.status && from.key === to.key) return;
    let edits;
    try { edits = boardLaneEdits(card, mode, from, to, setup, notes, resolve); }
    catch (e) { toast(e.message, "error"); redrawNote(); return; }
    const laneProp = fieldProp(setup, mode === "epic" ? "part_of" : mode);
    await changeTask(f.repo, card.path, key, status, picker, {
      fresh: true,
      said: edits.length ? "board status and lane updated" : "",
      also: () => [...edits, ...(mode === "assignee" && edits.length ? assignmentEdits(to.value) : [])],
      allow: current => String(current[key] ?? "").trim() === card.status && (!mode || JSON.stringify(current[laneProp] ?? "") === JSON.stringify(card.laneRaw ?? "")),
    });
    if (picker.isConnected) redrawNote();
  };
  const limitFor = status => Object.hasOwn(options.limits ?? {}, status.toLowerCase()) ? options.limits[status.toLowerCase()] : undefined;
  const over = status => limitFor(status) !== undefined && columns.find(c=>c.status===status).cards.length > limitFor(status);
  // A column's name with its number of cards, and its limit.
  const nameOf = (status, count, props) => h("div", { ...props, role: "heading", "aria-level": "3" }, status, h("span", { class: "board-muted" }, String(count))); // no h3: it would get an arrow to fold it
  const heading = (status, count) => {
    const limit = limitFor(status), total = columns.find(c=>c.status===status).cards.length;
    return [mode ? nameOf(status, count, { class: "board-name" }) : h("h3", {}, status, h("span", { class: "board-muted" }, String(count))),
      limit !== undefined ? h("p", { class: over(status) ? "bad board-wip" : "board-muted board-wip", role: over(status) ? "status" : null }, `${total} / ${limit} across all lanes${over(status) ? " · Over limit" : ""}`) : null];
  };
  const rows = [], nothing = !partly && columns.every(({ cards }) => !cards.length);
  // With no card at all the empty columns say nothing: the mug does, with a way to add a task. A board that filters
  // its tasks gets no button, as the new task might not be one it shows.
  const canAdd = writable && columns.length && !options.areas.length && !options.types.length && !options.assignee && !options.sprint && !identity;
  if (nothing) rows.push(sceneState("mug", "Nothing on the board.", canAdd ? "Take a break, or add the first task." : "Take a break.",
    canAdd ? h("button", { class: "btn primary", type: "button", onclick: () => newTask(f.repo, setup, columns.map((c) => c.status)) }, icon("plus"), "Add task") : null));
  for (const lane of nothing ? [] : lanes) {
    const scroller = h("div", mode ? { class: "board-row" } : { class: "board-columns", tabindex: "0", "aria-label": "Status columns" });
    for (const { status, cards } of lane.columns) {
      // In a lane the names are above all lanes; the column's own is for paper, where nothing stands above it.
      const column = h("section", { class: "board-column" + (!mode && over(status) ? " board-over-limit" : "") + (cards.length ? "" : " board-empty"), "aria-label": mode ? lane.label + " · " + status : status, "data-status": status },
        mode ? nameOf(status, cards.length, { class: "board-name board-paper-name" }) : heading(status, cards.length));
      if (writable) {
        column.addEventListener("dragover", event => {
          if (!dragged || dragged.card.status === status && dragged.lane.key === lane.key) return;
          event.preventDefault(); event.dataTransfer.dropEffect = "move";
        });
        column.addEventListener("drop", event => {
          if (!dragged) return;
          event.preventDefault(); const { card, picker, lane: from } = dragged; dragged = null;
          move(card, status, picker, from, lane);
        });
      }
      for (const card of cards) {
        const title = shownName(card.path), label = card.id || title;
        const picker = writable ? h("select", { "aria-label": "Status of " + label }, columns.map(target=>h("option", { value: target.status, selected: target.status === status }, target.status))) : null;
        picker?.addEventListener("change", () => move(card, picker.value, picker, lane));
        const lanePicker = writable && mode ? h("select", { "aria-label": "Lane of " + label }, lanes.map(target=>h("option", { value: target.key, selected: target.key === lane.key }, target.label))) : null;
        lanePicker?.addEventListener("change", () => move(card, card.status, lanePicker, lane, lanes.find(target=>target.key === lanePicker.value)));
        const tile = h("article", { class: "board-card", "data-path": card.path },
          h("a", { href: hrefFor(f.repo, card.path) }, card.id && h("span", { class: "board-muted" }, card.id), title),
          h("div", { class: "board-card-meta" }, [card.priority, card.assignee, ...card.area].filter(Boolean).join(" · ")),
          agentSignLine(f.repo, setup, card.path, notes.find((n) => n.path === card.path)?.props),
          writable && editableFields.length ? h("div", { class: "board-card-actions" }, picker,
            h("button", { class: "icon-btn board-edit", type: "button", title: "Edit card", "aria-label": "Edit card " + label, onclick: () => editBoardCard(f, card, editableFields) }, icon("edit"))) : picker, lanePicker);
        if (writable) {
          tile.draggable = true;
          tile.addEventListener("dragstart", event => {
            if (picker.disabled) { event.preventDefault(); return; }
            dragged = { card, picker, lane }; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.path);
          });
          tile.addEventListener("dragend", () => { dragged = null; });
        }
        column.append(tile);
      }
      scroller.append(column);
    }
    const inLane = lane.columns.reduce((n, c) => n + c.cards.length, 0);
    rows.push(mode ? h("section", { class: "board-lane", "aria-label": lane.label, "data-lane": lane.key }, h("h3", { "data-count": String(inLane) }, lane.label), scroller) : scroller);
  }
  if (mode && !nothing) {
    // One row of names for all the lanes. It stays at the top of the page, so it's outside the lanes' own sideways scroll and follows it.
    const head = h("div", { class: "board-head" }, h("div", { class: "board-row" },
      columns.map(({ status, cards }) => h("div", { class: "board-head-cell" + (over(status) ? " board-over-limit" : "") }, heading(status, cards.length)))));
    const scroller = h("div", { class: "board-columns board-lanes", tabindex: "0", role: "group", "aria-label": "Lanes, in status columns" }, rows.splice(0));
    scroller.addEventListener("scroll", () => { head.scrollLeft = scroller.scrollLeft; }, { passive: true });
    for (const el of [head, scroller]) el.style.setProperty("--board-n", columns.length);
    rows.push(head, scroller);
  }
  return h("section", { class: "task-board", "aria-label": "Task board", "data-board": index },
    !options.columns.length && h("p", { class: "board-muted" }, "Columns use the statuses from Task fields."),
    options.limits && h("p", { class: "board-muted" }, "Limits count visible tasks once across all lanes. Over-limit moves are allowed."),
    mine && h("label", { class: "board-mine" }, mine, "Assigned to me"), rows);
}

/**
 * Saves one task's sprint from a block (the delivery plan), in one commit, only if its sprint and status are still
 * what the block drew (`card.sprintRaw`, `card.status`). `edits` come from deliveryMoveEdits in src/vault.js.
 */
async function moveTaskSprint(repo, card, edits, control, said) {
  const setup = taskSetupOf(repo), field = sprintField(setup), status = fieldProp(setup, "status");
  const [[prop, value] = []] = edits;
  if (!field || prop !== field.prop) { toast("Sprints are off in this repo's Task fields.", "error"); return false; }
  const saved = await changeTask(repo, card.path, prop, value, control, { fresh: true, said,
    allow: (now) => linkName(String(now[prop] ?? "")) === linkName(String(card.sprintRaw ?? "")) && String(now[status] ?? "").trim() === card.status });
  // Also when the block was drawn again meanwhile: that still showed the old sprint.
  if (app.file?.repo === repo) redrawNote();
  return saved;
}

/** Keep both fields in one card action; each field saves independently. */
function editBoardCard(f, card, fields) {
  const controls = [], refresh = [];
  let pending = null;
  const rows = fields.map((field) => {
    let current = card[field.key];
    const list = field.key === "assignee" ? assigneeList(f.repo, "board-assignee-options") : null;
    const control = list
      ? h("input", { type: "text", class: "input", list: list.id, value: current, autocomplete: "off", spellcheck: "false" })
      : h("select", { class: "input" }, [...new Set(["", ...field.values, current])]
        .map((value) => h("option", { value, selected: value === current }, value || "—")));
    control.id = "board-edit-" + field.key;
    controls.push(control);
    // The task changed meanwhile: the card shows what it holds now, and the next try starts from there.
    refresh.push((props) => {
      current = shownValue(props[field.prop]).trim();
      if (!list && ![...control.options].some((o) => o.value === current)) control.append(h("option", { value: current }, current));
      control.value = current;
    });
    control.addEventListener("change", () => {
      const value = fieldValue(field, control.value);
      if (pending || value === current) return;
      controls.forEach((input) => { input.disabled = true; });
      pending = changeTask(f.repo, card.path, field.prop, value, control, {
        said: list ? "assignee updated" : "",
        also: () => list ? assignmentEdits(value) : [],
        allow: (props) => shownValue(props[field.prop]).trim() === current,
        newest: (props) => refresh.forEach((show) => show(props)),
      }).then((saved) => {
        if (saved) current = value;
        control.value = current;
        controls.forEach((input) => { input.disabled = false; });
        pending = null;
        if (app.file === f) redrawNote();
      });
    });
    return h("label", { class: "field" }, h("span", {}, field.label), control, list);
  });
  modal({ title: shownName(card.path), body: rows,
    buttons: [{ label: "Done", kind: "primary", canLeave: true, onclick: async () => { await pending; } }] });
}

/** A base's views as tabs over one table. The last tab chosen is remembered per base. */
function baseView(repo, path, block = null) {
  // A ```base block is known by its page and its place on it; a .base file by its path.
  const tabKey = `baseTab:${repo.id}:${path}${block ? `#base${block.n}` : ""}`;
  const tabs = h("div", { class: "base-tabs", role: "tablist", "aria-label": "Views" });
  const count = h("span", { class: "base-count" });
  const body = h("div", { class: "base-body" }, h("div", { class: "sk" }), h("div", { class: "sk" }), h("div", { class: "sk" }));
  const view = h("div", { class: "base-view", "data-path": path }, h("div", { class: "base-head" }, tabs, count), body);
  let loaded = null;
  let tab = 0;

  const show = () => {
    const { base } = loaded;
    const v = base.views[tab];
    fill(tabs, base.views.map((x, i) => h("button", {
      type: "button", role: "tab", class: "base-tab", "aria-selected": String(i === tab), tabindex: i === tab ? "0" : "-1",
      onclick: () => choose(i),
    }, x.name)));
    const left = body.querySelector(".base-scroll")?.scrollLeft || 0;
    count.textContent = "";
    count.removeAttribute("data-waits");
    if (v.type !== "table") return fill(body, h("p", { class: "note" }, `“${v.name}” is a ${v.type} view. The app shows only table views.`));
    let result;
    try {
      result = runView(base, tab, loaded.notes, loaded.dates);
    } catch (e) {
      return fill(body, h("p", { class: "note error" }, `This view can't be shown here: ${e.message}`));
    }
    count.textContent = `${result.count} ${result.count === 1 ? "note" : "notes"}`;
    const scroller = baseTable(repo, path, result);
    fill(body, scroller);
    // On a big screen, a view too wide for the note's column grows out of it now that its rows are in.
    if (view.isConnected && app.file?.kind === "md") fitWide(app.file);
    scroller.scrollLeft = left;
    if (usesFileMtime(base, tab) && !loaded.dates) { count.dataset.waits = `${count.textContent}. Their dates`; loadDates(); }
  };

  // The table shows at once; the dates fill in when they come.
  const loadDates = () => {
    const shared = loaded;
    shared.datesLoading ??= lastCommitDates(repo, shared.tree, shared.notes.map((n) => n.path))
      .catch(() => new Map())
      .then((dates) => { shared.dates = dates; });
    shared.datesLoading.then(() => { if (view.isConnected && loaded === shared) show(); });
  };

  const choose = (i, focus = false) => {
    tab = i;
    store.set(tabKey, i);
    show();
    if (focus) tabs.children[i]?.focus();
  };
  tabs.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step || !loaded) return;
    e.preventDefault();
    const n = loaded.base.views.length;
    choose((tab + step + n) % n, true);
  });

  if (!app.trees.get(repo.id)) {
    fill(body, h("p", { class: "note error" }, "The file list isn't loaded."));
    return view;
  }
  loadBase(repo, path, block?.source).then((l) => {
    loaded = l;
    if (!l.base.views.length) return fill(body, h("p", { class: "note" }, "This base has no views."));
    const saved = Number(store.get(tabKey, 0));
    tab = Number.isInteger(saved) && saved >= 0 && saved < l.base.views.length ? saved : 0;
    show();
  }).catch((e) => fill(body, h("p", { class: "note error" }, `${block ? "This base block can't be read" : "Couldn't load this view"}: ${e.message}`)));
  return view;
}

const cellText = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? JSON.stringify(v) : String(v));

/** One value, shown the way the Properties box shows it. */
const isNameKey = (key) => key === "file.name" || key === "file.basename";

function baseCell(repo, row, key) {
  const v = row.values[key];
  const td = h("td", { "data-key": key });
  if (isNameKey(key)) {
    td.className = "base-name";
    td.append(h("a", { class: "wikilink", href: hrefFor(repo, row.path), "data-path": row.path, "data-heading": "", "data-target": shownName(row.path) },
      shownName(row.path)));
    return td;
  }
  if (v == null || v === "") return td;
  if (typeof v === "boolean") {
    td.textContent = v ? "✓" : "";
    return td;
  }
  if (typeof v === "number" || v instanceof Date) {
    td.className = "base-plain";
    td.textContent = cellText(v);
    return td;
  }
  const env = linkEnv(repo, row.path);
  if (Array.isArray(v)) {
    const vals = h("div", { class: "prop-vals" });
    vals.innerHTML = sanitize(v.filter((x) => x !== "" && x != null)
      .map((x) => `<span class="prop-val">${md.renderInline(cellText(x), env)}</span>`).join(""));
    td.append(vals);
    return td;
  }
  // Long texts (a card's ability) get a wider column, so rows stay a few lines tall.
  if (cellText(v).length > 80) td.className = "base-long";
  td.innerHTML = sanitize(md.renderInline(cellText(v), env));
  return td;
}

function baseTable(repo, path, result) {
  const span = result.columns.length;
  // The note's name (or else the first column) stays in view while the table scrolls sideways.
  const sticky = (result.columns.find((c) => isNameKey(c.key)) || result.columns[0])?.key;
  const head = h("tr", {}, result.columns.map((c) => h("th", {
    style: c.width ? `min-width: ${c.width}px` : null, "data-key": c.key, class: c.key === sticky ? "base-sticky" : null,
  }, c.label)));
  const rows = [];
  for (const g of result.groups) {
    if (g.label != null) {
      const name = h("span"); // its links and Markdown show, as in the cells
      name.innerHTML = sanitize(md.renderInline(g.label, linkEnv(repo, g.rows[0]?.path ?? path)));
      rows.push(h("tr", { class: "base-group" }, h("td", { colspan: span },
        h("span", { class: "base-group-label" }, name, h("span", { class: "base-group-count" }, String(g.rows.length))))));
    }
    for (const row of g.rows) {
      const cells = result.columns.map((c) => baseCell(repo, row, c.key));
      cells[result.columns.findIndex((c) => c.key === sticky)]?.classList.add("base-sticky");
      rows.push(h("tr", { "data-path": row.path }, cells));
    }
  }
  if (!result.count) rows.push(h("tr", {}, h("td", { colspan: span, class: "base-none" }, "No notes match this view.")));
  const scroller = h("div", { class: "base-scroll" }, h("table", { class: "base-table" }, h("thead", {}, head), h("tbody", {}, rows)));
  decorate(scroller, repo, path);
  return scroller;
}

function onPreviewClick(e) {
  const box = e.target.closest("input.task");
  if (box) {
    if (box.closest(".embed-page")) return e.preventDefault();
    return toggleTask(box);
  }
  const a = e.target.closest("a.wikilink, a[data-path]");
  if (!a) return;
  if (!a.matches(".wikilink")) { // a Markdown link to a heading of the page it's on; in an embedded page, it opens that page
    if (a.dataset.path !== app.file.path || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const { heading } = a.dataset;
    if (heading && scrollToHeading(heading)) return;
    if (heading && norm(heading) !== "top") return toast(`This page has no heading “${heading.slice(1)}”.`, "error");
    return $("#main").scrollTo({ top: 0, behavior: "smooth" });
  }
  e.preventDefault();
  if (!a.dataset.path) return toast(`No page is called “${a.dataset.target}”.`, "error");
  if (a.dataset.path === app.file.path) return scrollToHeading(a.dataset.heading);
  location.hash = a.getAttribute("href");
}

/**
 * Shows a heading of the open note: by its text (`[[Page#What's new?]]`), or, for `#whats-new`, by the address GitHub
 * gives it, `#goals-1` being the second “Goals”. Either way the other is tried next. False when there's none.
 */
function scrollToHeading(heading, behavior = "smooth") {
  if (!heading || !app.file?.dom) return false;
  const address = heading.startsWith("#") ? heading.slice(1).toLowerCase() : null;
  const text = address == null ? heading : address.replace(/-/g, " ");
  const all = [...app.file.dom.preview.querySelectorAll(":is(h1, h2, h3, h4, h5, h6, .note-section)[data-heading]")].filter((x) => !x.closest(".embed-page, [data-stand-in]"));
  const seen = new Map(), addressOf = new Map(all.filter((x) => !x.matches(".note-section")).map((x) => [x, helpSlug(x.dataset.heading, seen)]));
  const bare = (slug) => slug.replace(/^-+|-+$/g, "");
  const el = all.find((x) => address != null && addressOf.get(x) === address)
    ?? all.find((x) => norm(text) && norm(x.dataset.heading) === norm(text) && x.matches(".preview > *, .note-body > *, .banner-name > *"))
    ?? all.find((x) => norm(text) && norm(x.dataset.heading) === norm(text))
    ?? all.find((x) => bare(helpSlug(text)) && bare(addressOf.get(x) ?? "") === bare(helpSlug(text)));
  if (!el) return false;
  unfoldTo(el);
  if (sideBySide(app.file) && alignChoice() === "scroll") scrollSliding(app.file, el);
  else el.scrollIntoView({ block: "start", behavior });
  return true;
}

/** Opens what is folded around a heading: the callout, block or list item it's in, and the sections of the headings above. */
function unfoldTo(el) {
  // Only the app's own arrows: a note's HTML can hold anything.
  const open = (x) => x.classList.contains("folded") && [...x.querySelectorAll(".fold")].find((b) => foldButtons.has(b) && b.closest(".folded") === x)?.click();
  for (let x = el; x && !x.matches(".preview, .note-body"); x = x.parentElement) {
    if (x.tagName === "DETAILS") {
      x.open = true;
      x.classList.remove("folded"); // its arrow follows with the toggle event, too late to scroll to what it hides
    } else if (x !== el) open(x);
    let level = /^H[1-6]$/.test(x.tagName) ? Number(x.tagName[1]) : 7;
    for (let above = x.previousElementSibling; above; above = above.previousElementSibling) {
      const n = /^H[1-6]$/.test(above.tagName) ? Number(above.tagName[1]) : 7;
      if (n >= level) continue;
      level = n;
      open(above);
    }
  }
}

/** Ticking a checkbox in the preview changes its line; Save commits it. */
function toggleTask(box) {
  const f = app.file;
  const line = Number(box.dataset.line);
  const lines = f.text.split("\n");
  if (!(line >= 0 && line < lines.length)) return;
  const next = lines[line].replace(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/, (_m, a, c, b) => a + (c === " " ? "x" : " ") + b);
  if (next === lines[line]) return;
  lines[line] = next;
  f.text = lines.join("\n");
  if (f.editor) setEditorText(f.editor, f.text);
  updateDirty();
  const scroll = $("#main").scrollTop;
  renderPreview();
  $("#main").scrollTop = scroll;
}

// ---- links that lead nowhere ----

const warnLater = debounce(() => updateLinkWarning(), 400);

function updateLinkWarning() {
  const f = app.file;
  if (!f?.dom) return;
  const el = f.dom.linkWarn;
  if (f.kind !== "md" || (!f.dirty && app.mode !== "edit")) { el.hidden = true; return; }
  const tree = app.trees.get(f.repo.id);
  const local = localOnlyLinks(f.text, f.path, (t, from) => tree.index.resolve(t, from));
  const missing = [...new Set(findWikilinks(f.text).filter((l) => l.target && !tree.index.resolve(l.target, f.path)
    && !local.some((o) => o.raw === l.raw)).map((l) => l.target))];
  el.hidden = !missing.length && !local.length;
  if (missing.length || local.length) {
    fill(el, icon("warning"), h("span", { class: "text" },
      missing.length ? [`${missing.length === 1 ? "This link leads" : "These links lead"} to no page: `,
        ...missing.flatMap((t, i) => [i ? ", " : "", h("b", {}, `[[${t}]]`)]),
        f.repo.vault ? ". This repo's vault rules say every link must lead to a page." : ". "] : [],
      local.length ? [`${local.length === 1 ? "This link leads" : "These links lead"} into ${LOCAL_ONLY}, which stays on one device: `,
        ...local.flatMap((l, i) => [i ? ", " : "", h("b", {}, l.raw), ` (line ${l.line} → ${l.target})`]),
        ". Others get a link to nothing: link to a shared note instead, or move the note out of the folder."] : []));
  }
}

// ================================================================
// Tags and star ratings, and the Find page
// ================================================================

/** A tag as a chip that opens the Find page with it. */
const tagChip = (repo, tag, extra = null) => h("a", { class: "tag-chip", href: findHref(repo.id, { tags: [tag] }), title: `Find the notes tagged ${tag}` },
  icon("tag"), tag, extra);

/** Stars to look at (not to click): `n` of 5 filled; "Not rated" when there's no rating. */
function starsShown(n) {
  if (n == null) return h("span", { class: "stars-shown muted" }, "Not rated");
  return h("span", { class: "stars-shown", role: "img", "aria-label": `${n} of ${RATING_MAX} stars`, title: `${n} of ${RATING_MAX} stars` },
    Array.from({ length: RATING_MAX }, (_, i) => icon("star", i < n ? "on" : "")));
}

/**
 * A note's stars (its `rating` property, 0 to 5), where its ```rating block is, in Read mode. A star sets the rating; the same one
 * again takes it out, as does 0 when it's 0. Like ticking a checkbox, it changes the note, and Save keeps it.
 * A read-only vault shows the stars without changing them. The arrow keys move between them.
 */
function ratingRow(f) {
  const rating = noteRating(noteProps(f.text));
  const writable = canEdit(f);
  const set = (n) => {
    if (!writable || app.file !== f) return;
    const next = withRating(f.text, n === rating ? null : n);
    if (next === f.text) return;
    f.text = next;
    if (f.editor) setEditorText(f.editor, f.text);
    updateDirty();
    const scroll = $("#main").scrollTop;
    renderPreview();
    $("#main").scrollTop = scroll;
    f.dom?.preview.querySelector(`.note-rating [data-stars="${n}"]`)?.focus();
  };
  const label = rating == null ? "Not rated" : `${rating} of ${RATING_MAX} stars`;
  const choices = Array.from({ length: RATING_MAX + 1 }, (_, n) => h("button", {
    type: "button", class: n === 0 ? "star-zero" : `star${rating != null && n <= rating ? " on" : ""}`, role: "radio",
    "data-stars": String(n), "aria-checked": String(n === rating), disabled: !writable,
    "aria-label": n === 0 ? "No stars" : `${n} ${n === 1 ? "star" : "stars"}`,
    title: !writable ? label : n === rating ? "Take the rating out" : n === 0 ? "No stars" : `${n} of ${RATING_MAX} stars`,
    onclick: () => set(n),
  }, n === 0 ? "0" : icon("star")));
  const row = h("div", { class: "note-rating", role: "radiogroup", "aria-label": `Rating: ${label}` },
    choices, h("span", { class: "rating-text muted" }, label));
  row.addEventListener("keydown", (e) => {
    const i = choices.indexOf(document.activeElement);
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (i < 0 || !step) return;
    e.preventDefault();
    choices[Math.max(0, Math.min(RATING_MAX, i + step))].focus();
  });
  return row;
}

/**
 * The Find page: every tag in the vault (pick one or more: notes with all of them) and a minimum of stars (or not
 * rated), with the notes that pass, the best rated first. The filter is in the address (`findHref`), so it can be
 * linked, and Back undoes a click.
 */
function showFind(repo, params, nav) {
  const filter = findParams(params);
  app.pageTitle = "Find";
  renderHeader();
  const entry = notesWithProps(repo, "notes", (p) => /\.md$/i.test(p));
  const draw = (notes) => {
    if (nav !== app.nav) return;
    if (!notes) return showProblem("Couldn't read the notes", "Their properties couldn't be read. Reload, and try again.");
    const go = (next) => { location.hash = findHref(repo.id, { ...filter, ...next }); };
    const picked = new Set(filter.tags.map(tagKey));
    const counts = tagCounts(notes);
    // A tag from a link that no note has (any more) still shows, picked, so it can be taken off.
    for (const t of filter.tags) if (!counts.some((c) => tagKey(c.tag) === tagKey(t))) counts.push({ tag: t, count: 0 });
    const tagButtons = counts.map(({ tag, count }) => {
      const on = picked.has(tagKey(tag));
      return h("button", {
        type: "button", class: `tag-chip${on ? " on" : ""}`, "aria-pressed": String(on),
        onclick: () => go({ tags: on ? filter.tags.filter((t) => tagKey(t) !== tagKey(tag)) : [...filter.tags, tag] }),
      }, icon("tag"), tag, h("span", { class: "count" }, String(count)));
    });
    const starChoices = [[null, "Any"], [1, "1+"], [2, "2+"], [3, "3+"], [4, "4+"], [5, "5"], ["unrated", "Not rated"]];
    const starButtons = starChoices.map(([value, label]) => h("button", {
      type: "button", class: filter.stars === value ? "on" : "", "aria-pressed": String(filter.stars === value),
      "aria-label": typeof value === "number" ? (value === 5 ? "5 stars" : `At least ${value} ${value === 1 ? "star" : "stars"}`) : label,
      onclick: () => go({ stars: value }),
    }, typeof value === "number" ? icon("star") : null, label));
    const found = findNotes(notes, filter);
    const filtered = filter.tags.length || filter.stars != null;
    showMain(h("div", { class: "page find" },
      h("div", { class: "page-head" }, h("h1", {}, icon("tag"), "Find"), h("span", { class: "muted" }, repo.label)),
      h("section", { class: "find-filter" },
        h("h2", {}, "Tags"),
        counts.length
          ? h("div", { class: "find-tags", role: "group", "aria-label": "Tags: pick one or more" }, tagButtons)
          : h("p", { class: "muted" }, "No note has tags yet. Give a note a tags property, like tags: [vegan, quick]."),
        h("h2", {}, "Stars"),
        h("div", { class: "seg find-stars", role: "group", "aria-label": "Stars" }, starButtons)),
      h("p", { class: "find-count", role: "status" }, `${found.length} ${found.length === 1 ? "note" : "notes"}`,
        filtered ? [" · ", h("a", { href: findHref(repo.id) }, "Show all")] : null),
      found.length
        ? h("ul", { class: "find-results" }, found.map((n) => h("li", {},
          h("a", { class: "find-name", href: hrefFor(repo, n.path) }, icon("file"), shownName(n.path)),
          dirName(n.path) ? h("span", { class: "find-folder muted" }, dirName(n.path)) : null,
          starsShown(n.rating),
          n.tags.length ? h("span", { class: "find-note-tags" }, n.tags.map((t) => tagChip(repo, t))) : null)))
        : h("p", { class: "muted" }, "No note matches. Take a tag off, or pick fewer stars.")));
  };
  if (entry.notes) return draw(entry.notes);
  showMain(skeleton());
  (entry.load ?? Promise.resolve()).then(() => draw(entry.notes));
}

/**
 * The Backlog page: every task of a vault in one list, with no task board on a page. The open ones by
 * default, by status, then priority, then the newest first (`backlogTasks`). Pick statuses, or show the finished
 * tasks too: that filter is in the address (`backlogHref`), so it can be linked and Back undoes a click. The text
 * box narrows the list as you type, by name, ID, assignee, area or type.
 */
async function showBacklog(repo, params, nav) {
  const filter = backlogParams(params);
  app.pageTitle = "Backlog";
  renderHeader();
  showMain(skeleton());
  const setup = await loadTaskSetup(repo);
  if (nav !== app.nav) return;
  const entry = taskNotes(repo, setup);
  let q = "";
  const draw = (notes) => {
    if (nav !== app.nav) return;
    if (!notes) return showProblem("Couldn't read the tasks", "Their properties couldn't be read. Reload, and try again.");
    const go = (next) => { location.hash = backlogHref(repo.id, { ...filter, ...next }); };
    const all = backlogTasks(notes, setup, { done: filter.done });
    // The setup's statuses in their order, then any other a task has, then a picked one no task has (so it can be taken off).
    const order = [];
    for (const s of [...(setup?.fields.find((f) => f.key === "status")?.values ?? []), ...all.map((t) => t.status), ...filter.statuses]) {
      if (s && !order.some((x) => x.toLowerCase() === s.toLowerCase())) order.push(s);
    }
    const picked = new Set(filter.statuses.map((s) => s.toLowerCase()));
    const count = (s) => all.filter((t) => t.status.toLowerCase() === s.toLowerCase()).length;
    const statusButtons = order.filter((s) => count(s) || picked.has(s.toLowerCase())).map((s) => {
      const on = picked.has(s.toLowerCase());
      return h("button", {
        type: "button", class: `tag-chip${on ? " on" : ""}`, "aria-pressed": String(on),
        onclick: () => go({ statuses: on ? filter.statuses.filter((x) => x.toLowerCase() !== s.toLowerCase()) : [...filter.statuses, s] }),
      }, s, h("span", { class: "count" }, String(count(s))));
    });
    const shows = [[false, "Open"], [true, "All, with finished"]].map(([done, label]) => h("button", {
      type: "button", class: filter.done === done ? "on" : "", "aria-pressed": String(filter.done === done),
      onclick: () => go({ done }),
    }, label));
    const status = h("p", { class: "find-count", role: "status" });
    const list = h("div");
    const row = (t) => h("li", {},
      t.id ? h("span", { class: "backlog-id muted" }, t.id) : null,
      h("a", { class: "find-name", href: hrefFor(repo, t.path) }, icon("file"), t.name),
      h("span", { class: "backlog-fields" },
        t.status ? h("span", { class: `chip${t.done ? " done" : ""}` }, t.status) : null,
        t.priority ? h("span", { class: "chip" }, t.priority) : null,
        t.type ? h("span", { class: "muted" }, t.type) : null,
        t.area ? h("span", { class: "muted" }, t.area) : null,
        t.assignee ? h("span", { class: "backlog-assignee" }, t.assignee) : null));
    const drawList = () => {
      const shown = backlogTasks(notes, setup, { ...filter, q });
      const filtered = filter.statuses.length || filter.done || q;
      fill(status, `${shown.length} ${shown.length === 1 ? "task" : "tasks"}`,
        filter.statuses.length || filter.done ? [" · ", h("a", { href: backlogHref(repo.id) }, "Show the open tasks")] : null);
      fill(list, shown.length
        ? h("ul", { class: "find-results backlog-results" }, shown.map(row))
        : h("p", { class: "muted" }, notes.length
          ? (filtered ? "No task matches. Take a status off, or change the text." : "No open tasks: everything is finished.")
          : `No tasks yet. A task is a note in the ${setup?.folder || "Tasks"} folder.`));
    };
    const search = h("input", {
      type: "search", class: "backlog-search", placeholder: "Filter by name, ID, person or area", value: q,
      "aria-label": "Filter the tasks by name, ID, person, area or type", autocomplete: "off", spellcheck: "false",
    });
    search.addEventListener("input", () => { q = search.value; drawList(); });
    drawList();
    showMain(h("div", { class: "page find backlog" },
      h("div", { class: "page-head" }, h("h1", {}, icon("todo"), "Backlog"), h("span", { class: "muted" }, repo.label)),
      h("section", { class: "find-filter" },
        h("h2", {}, "Show"),
        h("div", { class: "seg", role: "group", "aria-label": "Show" }, shows),
        statusButtons.length ? [h("h2", {}, "Status"),
          h("div", { class: "find-tags", role: "group", "aria-label": "Status: pick one or more" }, statusButtons)] : null,
        h("label", { class: "search backlog-filter", "data-icon": "search" }, search)),
      status, list));
    fillIcons($("#main"));
  };
  if (entry.notes) return draw(entry.notes);
  (entry.load ?? Promise.resolve()).then(() => draw(entry.notes));
}

// ================================================================
// CSV as a table
// ================================================================

const columnName = (c) => {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/** A big table shows this many rows at first, and as many more at each press of Show more. */
const TABLE_ROWS = 500;

function renderTable() {
  const f = app.file;
  f.csv ??= parseCsv(f.text, /\.tsv$/i.test(f.path) ? "\t" : null);
  const data = f.csv;
  if (!data.rows.length) data.rows.push(["Column 1"]);
  f.tableRows ??= TABLE_ROWS;
  const shown = Math.min(data.rows.length, f.tableRows);
  const showMore = () => { f.tableRows += TABLE_ROWS; renderTable(); };
  const width = data.rows.reduce((w, r) => Math.max(w, r.length), 1);
  const pane = f.dom.preview;
  const keepScroll = pane.querySelector(".table-scroll");
  const scroll = keepScroll ? [keepScroll.scrollLeft, keepScroll.scrollTop] : null;
  const commit = () => {
    f.text = serializeCsv(data.rows, data);
    updateDirty();
  };
  const rerender = () => { commit(); renderTable(); };
  const ro = !canEdit(f);
  const cell = (r, c) => {
    const td = h("td", { "data-r": r, "data-c": c });
    td.textContent = data.rows[r][c] ?? "";
    if (ro) return td;
    td.setAttribute("spellcheck", "false");
    td.contentEditable = "plaintext-only";
    if (td.contentEditable !== "plaintext-only") td.contentEditable = "true";
    td.addEventListener("input", () => {
      const row = data.rows[r];
      while (row.length <= c) row.push("");
      row[c] = td.innerText.replace(/\n$/, "");
      commit();
    });
    td.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      if (r + 1 >= data.rows.length) return addRow(true);
      if (r + 1 >= f.tableRows) showMore();
      pane.querySelector(`td[data-r="${r + 1}"][data-c="${c}"]`)?.focus();
    });
    return td;
  };
  const addRow = (focus) => {
    const allShown = shown === data.rows.length;
    data.rows.push(Array(width).fill(""));
    // The new row is at the end: shown at once when the whole table is, else with a note.
    if (allShown) f.tableRows = Math.max(f.tableRows, data.rows.length);
    rerender();
    if (!allShown) return toast(`Row ${data.rows.length} added at the end of the table`, "ok");
    if (focus) pane.querySelector(`td[data-r="${data.rows.length - 1}"][data-c="0"]`)?.focus();
  };
  const addColumn = () => {
    data.rows.forEach((row) => { while (row.length < width) row.push(""); row.push(""); });
    rerender();
  };
  const xButton = (title, onclick) => (ro ? null : h("button", { class: "x", title, "aria-label": title, onclick }, icon("x")));
  const head = h("tr", {}, h("th", { class: "rownum" }), Array.from({ length: width }, (_, c) => h("th", {},
    h("div", { class: "cellhead" }, columnName(c), width > 1 ? xButton(`Delete column ${columnName(c)}`, async () => {
      if (!(await confirmDialog(`Delete column ${columnName(c)}?`, "Its cells in every row go too.", "Delete column", true))) return;
      data.rows.forEach((row) => row.splice(c, 1));
      rerender();
    }) : null))));
  const body = data.rows.slice(0, shown).map((_, r) => h("tr", { class: r === 0 ? "header-row" : "" },
    h("th", { class: "rownum" }, h("span", { class: "num" }, String(r + 1)), xButton(`Delete row ${r + 1}`, async () => {
      if (!(await confirmDialog(`Delete row ${r + 1}?`, null, "Delete row", true))) return;
      data.rows.splice(r, 1);
      rerender();
    })),
    Array.from({ length: width }, (_, c) => cell(r, c))));
  const scroller = h("div", { class: "table-scroll" }, h("table", { class: `csv${ro ? " readonly" : ""}` }, h("thead", {}, head), h("tbody", {}, body)));
  fill(pane, 
    h("div", { class: "table-tools" },
      ro ? null : h("button", { class: "btn small", onclick: () => addRow(true) }, icon("rows"), "Add row"),
      ro ? null : h("button", { class: "btn small", onclick: addColumn }, icon("columns"), "Add column"),
      h("span", { class: "note" }, `${data.rows.length} rows · ${width} columns`)),
    scroller,
    shown < data.rows.length ? h("button", { class: "btn small more-rows", onclick: showMore },
      `Show ${Math.min(TABLE_ROWS, data.rows.length - shown)} more rows (${data.rows.length - shown} not shown yet)`) : null);
  if (scroll) [scroller.scrollLeft, scroller.scrollTop] = scroll;
}

// ================================================================
// Saving
// ================================================================

/**
 * Recover only a verified original, including the original SHA of a restored or offline draft. A text that isn't on
 * GitHub yet (a waiting save, another tool's edit) counts as the person's side: its original is the GitHub version it
 * came from, else combining would take it for something GitHub removed.
 */
async function mergeBaseText(client, f, sha, saved) {
  if (sha && !isLocal(f.repo)) sha = mirror.baseOf(f.repo, fullPath(f.repo, f.path), sha);
  if (!sha) return null;
  if (await blobSha(withMark(saved, sha)) === sha) return saved;
  if (!isLocal(f.repo)) {
    try {
      const original = await client.blobTextAt(f.repo, sha);
      if (await blobSha(withMark(original, sha)) === sha) return original;
    } catch { /* Missing originals go to the comparison view instead of an automatic merge. */ }
  }
  return null;
}

/** The version this note was opened from. After combining, `sha` is GitHub's version instead, and the copy's file still the opened one. */
const openedSha = (f) => (f.combined?.sha === f.sha ? f.combined.opened : f.sha);

/** Retry at most twice against freshly read revisions, and never write again after the open draft changes. */
async function writeWithMerge(client, f, text, current) {
  const opened = openedSha(f);
  let sha = f.sha, saved = f.saved, merged = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!current()) return null;
    try {
      const res = await client.writeText(f.repo, fullPath(f.repo, f.path), text, sha, `Edit ${f.path} from ${APP_NAME}`, opened);
      return { res, text, merged };
    } catch (e) {
      if (!e.isConflict || attempt === 2) throw e;
      const latest = await client.readText(f.repo, fullPath(f.repo, f.path), { fresh: true });
      if (isGarbled(latest.sha)) throw e;
      const base = await mergeBaseText(client, f, sha, saved);
      if (!current()) return null;
      const result = mergeNotes(base, text, latest.text, { frontMatter: f.kind === "md" });
      if (result.conflicts || result.limited) throw e;
      text = result.parts.map(p => p.text).join("");
      sha = latest.sha; saved = latest.text; merged = true;
      // GitHub has all of it already: the copy gets that, and nothing waits any more.
      if (text === latest.text && !isLocal(f.repo)) await mirror.settle(f.repo, fullPath(f.repo, f.path), latest.text, latest.sha, opened);
      if (text === latest.text) return { res: { sha, commit: null, parent: null }, text, merged };
    }
  }
}

/** What an upload says when the file still isn't on GitHub though nothing waits. */
const CHANGED_MEANWHILE = "it was removed from this device, or changed by another tool just now. Press Reload to see.";

/** Uploads the open file, changed here by another tool, byte for byte: its text can't give its bytes back. */
async function uploadAsIs(f) {
  app.saving = true;
  renderHeader();
  try {
    const path = fullPath(f.repo, f.path);
    await mirror.upload(f.repo, path, `Edit ${f.path} from ${APP_NAME}`);
    const left = copyStatus(f.repo, f.path); // other files that waited can have gone up in the same go
    const name = shownName(f.path); // another file can be open by now
    if (!left) return toast(`${name} is saved to ${savedOn(f.repo)}`, "ok");
    const error = (await mirror.waitingList(f.repo).catch(() => [])).find((w) => w.path === path)?.error;
    if (left === "conflict") toast(`${name} isn't uploaded: it changed on GitHub too. Press Compare to choose.`, "info");
    else if (left === "gone") toast(`${name} isn't uploaded: it was deleted or moved on GitHub.`, "info");
    else if (left === "changed") toast(`${name} isn't uploaded: ${CHANGED_MEANWHILE}`, "info");
    else toast(`${name} isn't uploaded yet. ${error || "It waits on this device."}`, "info");
  } catch (e) {
    toast(`Not uploaded: ${e.message}`, "error");
  } finally {
    app.saving = false;
    renderHeader();
  }
}

async function save() {
  const f = app.file;
  // A field being saved gives the note a new version: Save goes after it, on that one.
  while (f && taskTurn(f.repo, f.path)) await taskTurn(f.repo, f.path).last;
  if (app.file !== f) return;
  if (!(f?.dirty || uploadable(f)) || app.saving) return;
  if (f.imageUpload) return toast("Wait for the upload to finish.", "info");
  const held = isLocal(f.repo) ? "" : mirror.heldFor(f.repo, fullPath(f.repo, f.path));
  if (held) {
    const yes = await confirmDialog("Upload it here?", `${shownName(f.path)} was saved for ${held}. This vault is ${f.repo.owner}/${f.repo.repo} (${f.repo.branch || "main"}) now.`, "Upload here", true);
    if (!yes || app.file !== f || app.saving) return;
    await mirror.release(f.repo, fullPath(f.repo, f.path), openedSha(f));
    if (app.file !== f || app.saving) return;
  }
  if (f.locked || viewOnly(f.kind)) return uploadable(f) && canWrite(f.repo) ? uploadAsIs(f) : undefined;
  const before = f.text, originalSha = f.sha, client = gh;
  const current = () => app.file === f && gh === client && f.text === before && f.sha === originalSha;
  app.saving = true;
  renderHeader();
  try {
    const prepared = f.kind === "md" ? await withWorkSprint(f.repo, f.path, toLf(before)) : toLf(before);
    const outcome = await writeWithMerge(client, f, prepared, current);
    if (!outcome) {
      if (app.file === f && gh === client) toast("The note changed while saving. Your edits are still here; save again.", "info");
      return;
    }
    const { res, text, merged } = outcome;
    wroteCommit(f.repo, res);
    if (app.file !== f || gh !== client) return;
    if (f.kind === "md") baseCache("baseProps", f.repo)[res.sha] = noteProps(text); // boards and lists needn't read it
    // Saving can add the current sprint and the assignee: the editor gets them too, or the next save would drop them.
    const changed = merged || text !== toLf(before);
    let next = f.text === before ? text : f.text;
    if (changed && !merged && f.text !== before) next = carryProps(before, text, f.text, fieldProp(taskSetupOf(f.repo), "assignee"));
    else if (merged && f.text !== before) {
      const carried = mergeNotes(before, f.text, text, { frontMatter: f.kind === "md" });
      if (carried.conflicts || carried.limited) {
        // The accepted save is safe, but rebasing an ambiguous newer draft would let its next save overwrite it.
        treeChanged(f.repo, f.path, res.sha);
        flushDraft();
        toast("Combined version saved. Your newer edits still need comparison.", "info");
        resolveConflict(f);
        return;
      }
      next = carried.parts.map(p => p.text).join("");
    }
    f.sha = res.sha;
    f.restored = null;
    f.saved = text;
    f.text = next;
    if (changed) afterOutsideChange(f, { undo: merged });
    updateDirty();
    flushDraft();
    treeChanged(f.repo, f.path, res.sha);
    updateLinkWarning();
    if (res.waiting) toast(merged ? "Combined changes and saved on this device. They go to GitHub when the connection is back."
      : "Saved on this device. It goes to GitHub when the connection is back.", "ok", 5000);
    else if (merged) toast(f.dirty ? "Combined changes saved. Your newer edits are still unsaved."
      : `Combined changes from ${savedOn(f.repo)} and saved.`, "ok", 6000);
    else toast(`Saved to ${savedOn(f.repo)}`, "ok");
  } catch (e) {
    if (app.file !== f || gh !== client) return;
    if (e.isConflict) resolveConflict(f);
    else toast(`Not saved: ${e.message}`, "error");
  } finally {
    app.saving = false;
    renderHeader();
  }
}

/** Review a combined result; every overlapping region needs an explicit choice before Save is enabled. */
async function combineConflict(base, mine, theirs, f) {
  const local = isLocal(f.repo);
  const merged = mergeLines(base, mine, theirs), chosen = new Map();
  const preview = h("div", { class: "combined-text", role: "group", "aria-label": "Combined version" });
  const status = h("p", { role: "status" });
  let saveButton, resultEditor, opened = false;
  const update = () => {
    const left = merged.conflicts - chosen.size;
    status.textContent = left ? `Choose a version for ${left} overlapping ${left === 1 ? "section" : "sections"}.`
      : "Both versions are combined. Review or edit the result, then save.";
    if (left) preview.textContent = "Resolve the overlapping sections to see the combined version.";
    else if (opened) {
      const text = merged.parts.map((p, i) => p.text ?? chosen.get(i)).join("");
      if (resultEditor) setEditorText(resultEditor, text);
      else {
        fill(preview);
        resultEditor = createEditor(preview, text, {
          isMarkdown: f.kind === "md", vault: f.repo.vault && f.kind === "md",
          resolve: target => app.trees.get(f.repo.id)?.index.resolve(target, f.path),
          // Once the result is edited, keep those edits; further changes are made in that editor.
          onChange: () => { for (const card of cards) for (const button of card.querySelectorAll("button")) button.disabled = true; },
        });
      }
    }
    if (saveButton) saveButton.disabled = left > 0;
  };
  const cards = merged.parts.flatMap((part, i) => {
    if (part.text !== undefined) return [];
    const buttons = [];
    const select = (value, button) => {
      chosen.set(i, value);
      for (const b of buttons) b.setAttribute("aria-pressed", String(b === button));
      update();
    };
    const mineButton = h("button", { class: "btn small", type: "button", "aria-pressed": "false", onclick: () => select(part.mine, mineButton) }, "Keep mine");
    const savedButton = h("button", { class: "btn small", type: "button", "aria-pressed": "false", onclick: () => select(part.theirs, savedButton) }, "Keep saved");
    buttons.push(mineButton, savedButton);
    return [h("section", { class: "merge-overlap" }, h("h3", {}, "Overlapping section"),
      h("div", { class: "merge-options" },
        h("div", {}, h("b", {}, "Yours"), h("pre", {}, part.mine || "(deleted)"), mineButton),
        h("div", {}, h("b", {}, local ? "Saved on this device" : "On GitHub"), h("pre", {}, part.theirs || "(deleted)"), savedButton)))];
  });
  // Number the cards independently of the choices, which are still empty when the cards are built.
  cards.forEach((card, i) => { card.querySelector("h3").textContent = `Overlapping section ${i + 1}`; });
  update();
  try { return await modal({ wide: true, cls: "combine-modal", title: "Combine both versions",
    text: base == null ? "The original version isn't available. Compare both versions and choose before editing the result."
      : merged.limited ? "This change is large. Some sections need your review rather than an automatic merge."
        : "Edits on different lines are kept together. Nothing is saved until you choose Save combined version.",
    body: [status, ...cards, h("section", { class: "field" }, h("b", {}, "Combined version"), preview)],
    buttons: [{ label: "Decide later", kind: "ghost", value: null }, { spacer: true },
      { label: "Save combined version", kind: "primary", onclick: () => resultEditor && merged.conflicts === chosen.size ? { mine: toLf(resultEditor.state.doc.toString()) } : false }],
    onOpen: ({ buttons }) => { saveButton = buttons.at(-1); opened = true; update(); },
  }); } finally { resultEditor?.destroy(); }
}

/** Someone else saved first: preserve the base, compare both versions, and check the revision again on save. */
async function resolveConflict(f) {
  if (f.resolving || app.file !== f) return;
  f.resolving = true;
  const client = gh, originalSha = f.sha, originalText = f.text, saved = f.saved;
  const current = () => app.file === f && gh === client && f.sha === originalSha && f.text === originalText;
  try {
    const latest = await client.readText(f.repo, fullPath(f.repo, f.path), { fresh: true });
    if (!current()) return;
    const host = h("div", { class: "merge-host" });
    let mv, choice;
    const whole = viewOnly(f.kind); // a picture or a PDF: one version or the other
    const garbled = whole || f.locked || isGarbled(latest.sha); // its text can't be saved, so there's nothing to combine
    try {
      choice = await modal({
        wide: !whole,
        title: `This file changed on ${savedOn(f.repo)} since you opened it`,
        text: whole ? "Nothing is lost until you choose. To keep yours, download it first, then add it again under another name."
          : garbled ? `${f.locked && isGarbled(latest.sha) ? "These versions aren't" : f.locked ? "Your version isn't" : "The other version isn't"} saved as UTF-8, so they can't be combined here. Nothing is lost until you choose. To keep yours, ${f.locked ? "download" : "copy"} it first.`
          : "Nothing is lost until you choose. Edit your side, or Combine to keep edits from both versions.",
        body: whole ? [] : [h("div", { class: "merge-labels" }, h("span", {}, isLocal(f.repo) ? "On this device now" : "On GitHub now"), h("span", {}, "Yours")), host],
        buttons: [
          { label: "Decide later", kind: "ghost", value: null }, { spacer: true },
          ...f.locked || whole ? [{ label: "Download yours", icon: "download", canLeave: true, onclick: async () => { await downloadFile(f); return false; } }]
            : garbled ? [{ label: "Copy yours", canLeave: true, onclick: async () => { await copyOut(originalText); return false; } }] : [],
          { label: isLocal(f.repo) ? "Use the saved version" : "Use the GitHub version", value: "theirs" },
          ...garbled ? [] : [{ label: "Combine", onclick: () => ({ combine: mv.b.state.doc.toString() }) },
          { label: "Save my version", kind: "primary", icon: "upload", onclick: () => ({ mine: mv.b.state.doc.toString() }) }],
        ],
        onOpen: () => { if (!whole) mv = createMergeView(host, latest.text, originalText, { vault: f.repo.vault && f.kind === "md", readOnly: garbled }); },
      });
    } finally { mv?.destroy(); }
    if (!choice || !current()) return;
    if (typeof choice === "object" && "combine" in choice) {
      const base = await mergeBaseText(client, f, originalSha, saved);
      if (!current()) return;
      choice = await combineConflict(base, choice.combine, latest.text, f);
      if (!choice || !current()) return;
    }
    if (whole) {
      const kept = await mirror.settle(f.repo, fullPath(f.repo, f.path), latest.text, latest.sha, originalSha);
      if (kept) treeChanged(f.repo, f.path, latest.sha);
      toast(kept ? "Showing the version from GitHub" : "The file on this device was not replaced: GitHub's version didn't arrive, or another tool changed yours. It's marked as not on GitHub.", kept ? "ok" : "info");
      if (app.file === f) route();
      return;
    }
    const opened = openedSha(f);
    f.sha = latest.sha;
    f.restored = null;
    f.combined = { sha: latest.sha, opened };
    if (choice === "theirs") {
      f.saved = latest.text;
      f.text = toLf(latest.text);
      if (f.locked !== isGarbled(latest.sha)) {
        f.locked = !f.locked;
        f.editor?.destroy(); // a new one, which can or can't be typed in
        f.editor = null;
        showLocked(f, true);
        if (f.kind === "md" && !f.locked) setupImageTools(f);
      }
      const kept = isLocal(f.repo) || await mirror.settle(f.repo, fullPath(f.repo, f.path), latest.text, latest.sha, opened);
      afterOutsideChange(f);
      flushDraft();
      if (kept) f.combined = null; // the copy has GitHub's version too
      if (kept) toast(`Showing the version from ${savedOn(f.repo)}`, "ok");
      else toast("Showing the version from GitHub. The file on this device was not replaced: another tool may have changed it. It's marked as not on GitHub.", "info", 9000);
    } else {
      f.saved = latest.text;
      f.text = choice.mine;
      afterOutsideChange(f);
      flushDraft();
      f.resolving = false;
      await save();
    }
  } catch (e) {
    toast(`Not saved, and the versions couldn't be compared: ${e.message}`, "error");
  } finally { f.resolving = false; }
}

function afterOutsideChange(f, { undo = true } = {}) {
  if (app.file !== f) return;
  f.csv = null;
  if (f.editor) setEditorText(f.editor, f.text, { undo });
  updateDirty();
  applyMode();
}

// ================================================================
// Drafts
// ================================================================

const draftKey = (f) => `draft:${f.repo.id}:${f.path}`;
const saveDraftLater = debounce(() => flushDraft(), 400);

const newDraftId = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("-");
/** The open note's unsaved text as a draft. */
const draftOf = (f) => ({ id: f.draftId, text: f.text, sha: f.sha, at: Date.now(), ...(openedSha(f) !== f.sha ? { opened: openedSha(f) } : {}) });
/** The version the file itself has: a restored draft gives the note its own, older one until it's saved. */
const fileSha = (f) => (f.restored?.sha === f.sha ? f.restored.file : f.sha);
const storedDrafts = (f) => readDrafts(store.get(draftKey(f)));

/** Stores a note's drafts, newest first; false when the browser has no room, and what was stored before then stays. */
function storeDrafts(f, list) {
  const drafts = packDrafts(list);
  if (drafts) return store.set(draftKey(f), drafts);
  store.remove(draftKey(f));
  return true;
}

/**
 * Keeps the open note's unsaved text, beside the drafts that still wait for Restore or Discard. What is stored is
 * read again each time and only this note's own draft changes: the note can be open in another tab too.
 * False when the browser has no room; the note then says so until it's saved or there is room.
 */
function flushDraft() {
  const f = app.file;
  if (!f || f.text == null || !f.draftId) return true;
  const stored = storedDrafts(f), others = stored.filter((d) => d.id !== f.draftId);
  const own = stored.find((d) => d.id === f.draftId), mine = f.dirty ? draftOf(f) : null;
  const same = mine ? own && own.text === mine.text && own.sha === mine.sha && own.opened === mine.opened : !own;
  f.draftFailed = !same && !storeDrafts(f, mine ? [mine, ...others] : others);
  f.offered = f.offered.filter((d) => others.some((o) => o.id === d.id)); // answered in another tab
  showDraftFailed(f);
  showDrafts(f);
  return !f.draftFailed;
}

/** The unsaved text is given up: only the drafts still waiting for an answer stay. */
function dropDraft(f) {
  f.text = toLf(f.saved ?? "");
  f.dirty = false;
  flushDraft();
}

function showDraftFailed(f) {
  if (!f.draftFailed) { f.dom.draftFailed?.remove(); f.dom.draftFailed = null; return; }
  if (f.dom.draftFailed) return;
  f.dom.draftFailed = h("div", { class: "banner warn", role: "alert" }, icon("warning"),
    h("span", { class: "text" }, "This browser has no room to keep your unsaved changes as a draft. Save the note before you leave it."));
  f.dom.banners.prepend(f.dom.draftFailed);
}

/** Offers what is stored for the note just opened: not a text the file has already, and each text once. */
function checkDraft() {
  const f = app.file, stored = storedDrafts(f);
  f.draftId = newDraftId();
  f.offered = stored.filter((d, i) => !sameText(d.text, f.saved) && stored.findIndex((o) => sameText(o.text, d.text)) === i);
  if (f.offered.length !== stored.length) storeDrafts(f, f.offered);
  showDrafts(f);
}

/** One banner for each draft waiting for an answer, newest first. */
function showDrafts(f) {
  const state = JSON.stringify([fileSha(f), f.offered.map((d) => d.id)]);
  if (state === f.dom.draftState) return;
  f.dom.draftState = state;
  f.dom.drafts?.forEach((el) => el.remove());
  f.dom.drafts = f.offered.map((d) => {
    const when = new Date(d.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    // Typed while the file wasn't UTF-8 yet: the letters that show as "\uFFFD" would go into the file.
    const copyOnly = f.locked || (d.text.includes("\uFFFD") && !f.saved.includes("\uFFFD"));
    return h("div", { class: "banner info draft" }, icon("history"),
      h("span", { class: "text" }, `You have changes from ${when} that weren't saved.`
        + (copyOnly ? " They can't be put back in this file, but you can copy them." : d.sha !== fileSha(f) ? ` The file has changed on ${savedOn(f.repo)} since then, so saving will show both versions.` : "")),
      h("span", { class: "actions" },
        h("button", { class: "btn small", onclick: async () => {
          if (!(await confirmDialog("Discard the unsaved changes?", `The changes from ${when} will be gone.`, "Discard", true)) || app.file !== f) return;
          storeDrafts(f, storedDrafts(f).filter((o) => o.id !== d.id));
          flushDraft();
        } }, "Discard"),
        copyOnly ? h("button", { class: "btn small primary", onclick: () => copyOut(d.text) }, "Copy them")
          : h("button", { class: "btn small primary", onclick: () => restoreDraft(f, d) }, "Restore them")));
  });
  f.dom.banners.prepend(...f.dom.drafts);
}

/** Puts a waiting draft in the note. Text typed since then isn't lost: it waits in the draft's place. */
function restoreDraft(f, offered) {
  // The version just saved must not become the draft's: Save would then write over what the draft never saw.
  if (app.saving || taskTurn(f.repo, f.path)) return toast("Wait for the current save to finish.", "info");
  if (!flushDraft()) return toast("Not restored: this browser has no room to keep what you typed since then. Save the note first.", "error");
  const stored = storedDrafts(f), typed = stored.find((d) => d.id === f.draftId);
  const d = stored.find((o) => o.id === offered.id) ?? offered; // another tab may have written more in it
  // Under a new id: a tab that still has this draft open goes on keeping its own.
  f.draftId = newDraftId();
  const moved = storeDrafts(f, [{ ...d, id: f.draftId }, ...stored.filter((o) => o.id !== d.id)]);
  f.offered = [...(typed ? [typed] : []), ...f.offered.filter((o) => moved ? o.id !== d.id : true)];
  f.text = toLf(d.text);
  if (sameText(d.text, f.saved)) f.sha = fileSha(f);
  else {
    f.restored = { sha: d.sha, file: fileSha(f) };
    f.sha = d.sha;
    f.combined = d.opened ? { sha: d.sha, opened: d.opened } : null;
  }
  // A fresh editor: undo must not bring the earlier text back beside this draft's version.
  f.editor?.destroy();
  f.editor = null;
  afterOutsideChange(f);
  flushDraft();
}

// ================================================================
// New notes
// ================================================================

/** A folder path as typed in Settings (`plainFolder`). */
const cleanDir = (s) => plainFolder(String(s ?? ""));

/**
 * What a new file starts with: a CSV gets two columns; a note starts from the repo's note template
 * (with {{title}} and {{date}} filled in) when it has one, else with its title as a heading.
 */
async function startingText(repo, tree, p) {
  if (p.kind === "csv") return "Column 1,Column 2\n";
  const template = cleanDir(repo.template);
  const sha = template && tree.files.get(template);
  if (sha) {
    try {
      return withWritingRoom(await asNewTask(repo, tree, p, fillTemplate(await gh.readBlobText(repo, sha), { title: p.title, date: isoDate() })));
    } catch { /* the template couldn't be read: start plain */ }
  }
  return asNewTask(repo, tree, p, defaultNote(p.title));
}

/**
 * A new task gets its box blocks, the writing sections if its body is blank, and the fields that are on
 * once a setup is saved. A sprint gets the ```sprint block.
 * With Reviewer on, its reviewer is who asked for it (Requested by), else whoever makes it. With sprints on, it goes on the next sprint, if there is one, so the current sprint's plan stays as agreed;
 * a sprint the template already sets stays, and Add subtask then gives it its parent's.
 */
async function asNewTask(repo, tree, p, text) {
  const setup = await loadTaskSetup(repo);
  // A new sprint note shows its sprint box where the block is.
  if (!isSetupTask(setup, p.path)) return isSprintNote(setup, p.path) ? withBlocks(text, SPRINT_BLOCKS) : text;
  text = withTaskLayout(text);
  if (!setup.configured) return text;
  const out = withReviewer(setup, withProps(text, newTaskProps(setup), { keep: true }), store.get("user")?.login);
  const sprint = sprintField(setup) ? await suggestSprints(repo, tree).catch(() => null) : null;
  if (!sprint?.next || String(noteProps(out)[sprint.prop] ?? "").trim()) return out;
  return setProps(out, [[sprint.prop, `[[${sprint.next.name}]]`]]) ?? out;
}

/**
 * Saves a new file, `p` = `{ path, title, kind }`, with what it starts with; `p.also` can change that text. Fails when
 * there's one already; false when `work`, a dialog's, was cancelled before the save.
 */
async function createNote(repo, tree, p, work = null) {
  const start = await startingText(repo, tree, p), text = p.also ? p.also(start) : start;
  if (work && !work.hold()) return false;
  const res = await gh.writeText(repo, fullPath(repo, p.path), text, null, `Add ${p.path} from ${APP_NAME}`);
  wroteCommit(repo, res);
  if (p.kind === "md") baseCache("baseProps", repo)[res.sha] = noteProps(text);
  treeChanged(repo, p.path, res.sha);
  return true;
}

async function newNote() {
  const repo = app.repo;
  if (!repo) return;
  if (!canWrite(repo)) return toast("You can read this repo but not add notes to it.");
  const tree = await loadTree(repo);
  const notesDir = cleanDir(repo.notes);
  const name = h("input", { class: "input", autocomplete: "off", placeholder: notesDir ? "What's it about?" : "Name" });
  const hint = h("small", { role: "status" });
  let kind = "md";
  let folder = null;
  const body = [h("label", { class: "field" }, h("span", {}, notesDir ? "Title" : "Name"), name, hint)];
  if (!notesDir) {
    const choice = h("div", { class: "choice", role: "group", "aria-label": "Kind" });
    const pick = (k) => { kind = k; [...choice.children].forEach((b) => { b.classList.toggle("on", b.dataset.k === k); b.setAttribute("aria-pressed", String(b.dataset.k === k)); }); update(); };
    choice.append(
      h("button", { type: "button", "data-k": "md", class: "on", "aria-pressed": "true", onclick: () => pick("md") }, icon("file"), "Note"),
      h("button", { type: "button", "data-k": "csv", "aria-pressed": "false", onclick: () => pick("csv") }, icon("table"), "Table (CSV)"));
    const folders = [...new Set([...tree.files.keys()].map(dirName))].sort((a, b) => a.localeCompare(b));
    if (!folders.includes("")) folders.unshift("");
    folder = h("select", { class: "input", onchange: () => update() },
      folders.map((d) => h("option", { value: d, selected: d === dirName(app.file?.path || "") }, d || "Top level")));
    body.push(h("div", { class: "field" }, h("span", {}, "Kind"), choice), h("label", { class: "field" }, h("span", {}, "Folder"), folder));
  }
  const plan = () => {
    const title = name.value.trim();
    if (!title) return {};
    const problem = titleProblem(title);
    if (problem) return { error: problem };
    const path = notesDir ? `${notesDir}/${title}.md` : (folder.value ? folder.value + "/" : "") + title + (kind === "csv" ? ".csv" : ".md");
    if (tree.index.has(path)) return { error: `${path} already exists.` };
    const taken = nameTaken(repo, tree, path, title);
    return taken ? { error: taken } : { path, title, kind: kindOf(path) };
  };
  const { update, done } = createDialog(repo, tree, { title: "New note", body, plan, hint, names: [name], idle: notesDir ? `New notes go in ${notesDir}/.` : "" });
  await done;
}

/** A new task, from an empty board: a note in the vault's tasks folder, in the first of the board's `statuses` when it would start in none of them. */
async function newTask(repo, setup, statuses) {
  const tree = await loadTree(repo).catch((e) => { toast(e.message, "error"); });
  if (!tree) return;
  const dir = cleanDir(setup?.folder) || "Tasks";
  const key = fieldProp(setup, "status");
  const onBoard = (text) => {
    const status = String(noteProps(text)[key] ?? "").trim().toLowerCase();
    return statuses.some((s) => s.toLowerCase() === status) ? text : withProps(text, [[key, statuses[0]]]);
  };
  const name = h("input", { class: "input", autocomplete: "off", placeholder: "What needs doing?" });
  const hint = h("small", { role: "status" });
  const plan = () => {
    const title = name.value.trim();
    if (!title) return {};
    const problem = titleProblem(title);
    if (problem) return { error: problem };
    const path = `${dir}/${title}.md`;
    if (tree.index.has(path)) return { error: `${path} already exists.` };
    const taken = nameTaken(repo, tree, path, title);
    return taken ? { error: taken } : { path, title, kind: "md", also: onBoard };
  };
  await createDialog(repo, tree, { title: "Add task", plan, hint, names: [name], idle: `New tasks go in ${dir}/.`,
    body: [h("label", { class: "field" }, h("span", {}, "Title"), name, hint)] }).done;
}

/** With vault rules a bare [[Title]] link must lead to one page, so a new note's name must be new: why it isn't, or "". */
function nameTaken(repo, tree, path, title) {
  const existing = repo.vault && kindOf(path) === "md" && tree.index.resolve(title);
  return existing ? `A page called “${title}” already exists: ${existing}` : "";
}

/** A new folder, from the file list. Git keeps no empty folders, so it's saved with its first note, in one commit. */
async function newFolder() {
  const repo = app.repo;
  if (!repo) return;
  if (!canWrite(repo)) return toast("You can read this repo but not add folders to it.");
  const tree = await loadTree(repo);
  const name = h("input", { class: "input", autocomplete: "off", placeholder: "Name" });
  const inside = h("select", { class: "input", onchange: () => dialog.update() },
    h("option", { value: "" }, "Top level"), foldersOf(tree.files.keys()).map((d) => h("option", { value: d }, d)));
  const first = h("input", { class: "input", autocomplete: "off", placeholder: "What's it about?" });
  const hint = h("small", { role: "status" });
  const plan = () => {
    const folder = name.value.trim(), title = first.value.trim();
    if (!folder) return {};
    const problem = folderProblem(folder, inside.value, tree.files.keys(), { shared: !isLocal(repo) }) || (title ? titleProblem(title) : "");
    if (problem) return { error: problem };
    if (!title) return {};
    const path = `${inside.value ? inside.value + "/" : ""}${folder}/${title}.md`;
    const taken = nameTaken(repo, tree, path, title);
    return taken ? { error: taken } : { path, title, kind: "md" };
  };
  const dialog = createDialog(repo, tree, {
    title: "New folder", plan, hint, names: [name, first], idle: "A folder is saved with its first note: an empty one can't be kept.",
    body: [h("label", { class: "field" }, h("span", {}, "Folder name"), name), h("label", { class: "field" }, h("span", {}, "Inside"), inside),
      h("label", { class: "field" }, h("span", {}, "Its first note"), first, hint)],
  });
  await dialog.done;
}

// ---- moving a note to another folder ----

/** What would be lost if the open note was drawn again, when it's this one; else "". */
function unsavedIn(repo, path) {
  const f = app.file;
  if (f?.repo.id !== repo.id || f.path !== path) return "";
  if (f.imageUpload) return "an upload under way";
  if (f.dirty) return "unsaved changes";
  if (hasCaptureDraft(f)) return "ideas in its New tasks box that aren't added yet";
  return hasCommentDraft(f) ? "a comment that isn't posted yet" : "";
}

/** Why a note can't be moved, or "". The pages the vault's settings name by their path stay where the settings say. */
function staysPut(repo, tree, path) {
  if (!canWrite(repo)) return "You can read this repo but not move notes in it.";
  const overview = overviewPrefs();
  const role = path === repo.home ? "Home page" : path === repo.inbox || path === tree.ownInbox ? "Inbox" : path === cleanDir(repo.template) ? "note template"
    : overview.repo === repo.id && overview.path === path ? "overview of all inboxes" : "";
  if (role) return `${shownName(path)} is this vault's ${role}. Choose another one in Settings before you move it.`;
  if (isInboxPath(path, repo.inbox, repo.inboxes || "")) return `${shownName(path)} is someone's inbox, and the app finds it by its folder, ${cleanDir(repo.inboxes)}. It has to stay there.`;
  if (!isLocal(repo) && localOnlyRoot(path)) return "A note in a _local_only folder isn't on GitHub. Move it in the folder on this device.";
  if (tree.truncated) return "GitHub sent only part of the file list, so the links to this note can't all be checked. Move it on GitHub.";
  const unsaved = unsavedIn(repo, path), open = app.file?.repo.id === repo.id && app.file.path === path;
  if (unsaved) return `This note has ${unsaved}. ${unsaved.includes("upload") ? "Wait for it to finish" : "Save or remove that first"}, then move it.`;
  return (open && app.saving) || taskTurn(repo, path) ? "Wait for the current save to finish." : "";
}

/**
 * Moves a note to another folder of its vault, in one save with the notes whose links change. The dialog asks which
 * folder; a drag in the file list has chosen it already (`folder`), and the person still says yes.
 */
async function moveNote(repo, path, folder = null) {
  let tree;
  try { tree = await loadTree(repo); } catch (e) { return toast(e.message, "error"); }
  const stays = tree.files.has(path) ? staysPut(repo, tree, path) : `There's no ${path} any more.`;
  if (stays) return toast(stays, "info");
  const setup = await loadTaskSetup(repo).catch(() => null);
  const here = dirName(path), title = shownName(path), named = (dir) => dir || "Top level";
  const folders = ["", ...foldersOf(tree.files.keys())];
  const pick = h("select", { class: "input", onchange: () => update() }, folders.map((d) => h("option", { value: d, selected: d === (folder ?? here) }, named(d))));
  const hint = h("small", {});
  const same = (s) => s.normalize("NFC").toLowerCase();
  const plan = () => {
    const to = (pick.value ? `${pick.value}/` : "") + baseName(path);
    if (pick.value === here) return { idle: `It's in ${here || "the top level"} now.` };
    if (!isLocal(repo) && localOnlyRoot(to) !== localOnlyRoot(path)) return { error: "A _local_only folder is for notes that stay on one device, and this vault is on GitHub." };
    if (HIDDEN_CHARS.test(to)) return { error: "That folder's name has an invisible character in it." };
    const there = [...tree.files.keys()].find((p) => same(p) === same(to)); // the note itself, in "notes" for "Notes": one folder on Windows and macOS
    if (there) return { error: `${there} already exists.` };
    return { to, note: isSetupTask(setup, path) && !isSetupTask(setup, to) ? " It's a task: outside its tasks folder it won't show on boards and lists any more." : "" };
  };
  let moveBtn, saving = false;
  const update = () => {
    const p = plan();
    hint.textContent = p.error || p.idle || `It will be ${p.to}. Links to it keep working.${p.note}`;
    hint.classList.toggle("bad", !!p.error);
    moveBtn.disabled = !p.to;
  };
  const problem = problemLine();
  await modal({
    title: "Move note", text: `Which folder should ${title} be in?`, problem,
    body: [h("label", { class: "field" }, h("span", {}, "Folder"), pick, hint)],
    ready: update, // the file list can be another one now
    buttons: [
      { label: "Cancel", value: null },
      { label: "Move", kind: "primary", icon: "folder", canLeave: true, onclick: async (work) => {
        const { to } = plan();
        if (!to) return false;
        saving = false;
        sayProblem(problem, "Checking the links…", true);
        try {
          tree = await newestTree(repo, tree);
          const now = plan(); // the list can be a newer one
          if (!tree.files.has(path) || now.to !== to) throw new Error(now.error || `there's no ${path} any more.`);
          const move = await plannedMove(repo, tree, path, to);
          if (!work.hold()) return false; // cancelled meanwhile
          saving = true;
          sayProblem(problem, "Moving…", true);
          const res = await gh.moveFile(repo, { ...move, from: fullPath(repo, path), to: fullPath(repo, to), files: move.files.map((x) => ({ ...x, path: fullPath(repo, x.path) })) },
            `Move ${path} to ${pick.value || "the top level"} from ${APP_NAME}`);
          noteMoved(repo, path, to, move, res);
          const n = move.files.length;
          toast(`Moved ${title} to ${pick.value || "the top level"}${n ? `, and updated the links in ${n} other note${n === 1 ? "" : "s"}` : ""}`, "ok");
          return true;
        } catch (e) {
          const names = e.paths?.map((p) => shownName(p)).join(", ");
          sayProblem(problem, names ? `Not moved: changed on ${e.onDevice || isLocal(repo) ? "this device" : "GitHub"} meanwhile: ${names}. Reload, then move it again.`
            : (e.status === 409 || e.status === 422) && !isLocal(repo) ? "Not moved: someone saved to GitHub at the same moment. Try again."
            : saving && !isLocal(repo) && unreachable(e) ? "GitHub didn't answer, so the note may have moved or not. Reload to see where it is."
            : `Not moved: ${e.message}`);
          return false;
        }
      } },
    ],
    onOpen: ({ buttons }) => {
      moveBtn = buttons[1];
      update();
      (moveBtn.disabled ? pick : moveBtn).focus();
    },
  });
}

/** The file list as it is now: a note added since could link to the one that moves. */
async function newestTree(repo, tree) {
  if (!isLocal(repo)) {
    const { sha } = await gh.headSha(repo);
    if (sha && sha === tree.head && !tree.offline) return tree;
  }
  const now = await loadTree(repo, true);
  if (now.offline || (!isLocal(repo) && !now.head)) throw new Error("GitHub can't be reached, and a move doesn't wait to upload.");
  if (app.repo === repo) renderTree();
  if (now.truncated) throw new Error("GitHub sent only part of the file list, so the links can't all be checked.");
  return now;
}

/** What a move saves: the note's version, its text when its own links change, and the other notes with changed links. Nothing is saved yet. */
async function plannedMove(repo, tree, from, to) {
  const paths = [...tree.files.keys()];
  const mover = linkMover({ from, to, before: tree.index, after: new LinkIndex(paths.map((p) => (p === from ? to : p))), folder: repo.folder });
  // A _local_only note beside a GitHub vault isn't part of a commit: its links stay as they are.
  const notes = paths.filter((p) => p !== from && kindOf(p) === "md" && (isLocal(repo) || !localOnlyRoot(p)));
  const texts = await readNotes(repo, tree, notes);
  const unread = notes.filter((p) => !texts.has(p));
  if (unread.length) throw new Error(`${unread.length === 1 ? shownName(unread[0]) : `${unread.length} notes`} couldn't be read, so the links can't be checked. Try again.`);
  const linking = notes.filter((p) => mover(texts.get(p), p).text !== texts.get(p));
  const read = async (path) => {
    while (taskTurn(repo, path)) await taskTurn(repo, path).last;
    const unsaved = unsavedIn(repo, path);
    if (unsaved) throw new Error(`${shownName(path)} links to this note and has ${unsaved}. Finish that first.`);
    const { text, sha } = await gh.readText(repo, fullPath(repo, path)); // as it is now, with the version a save goes on
    const next = mover(text, path).text;
    return { path, sha, text: next === text ? null : next };
  };
  const own = await read(from);
  const files = [];
  await inParallel(linking, 6, async (p) => { files.push(await read(p)); });
  return { head: tree.head, sha: own.sha, text: own.text, files: files.filter((x) => x.text !== null).sort((a, b) => a.path.localeCompare(b.path)) };
}

/** After a move: the file list, and what this browser keeps by a note's path, follow the note. */
function noteMoved(repo, from, to, move, res) {
  const tree = app.trees.get(repo.id);
  wroteCommit(repo, res);
  const cache = baseCache("baseProps", repo);
  for (const x of move.files) {
    const sha = res.shas[fullPath(repo, x.path)];
    cache[sha] = noteProps(x.text);
    tree?.files.set(x.path, sha);
  }
  const sha = res.shas[fullPath(repo, to)];
  if (move.text !== null) cache[sha] = noteProps(move.text);
  if (tree) {
    tree.files.delete(from);
  }
  store.set("recent", store.get("recent", []).map((r) => (r.repo === repo.id && r.path === from ? { ...r, path: to } : r)));
  for (const kind of ["draft", "folds"]) {
    const old = `${kind}:${repo.id}:${from}`, at = `${kind}:${repo.id}:${to}`, kept = store.get(old), there = store.get(at);
    // Drafts can wait at the new place too, from when the note was there before: all of them stay.
    const drafts = kind === "draft" && there ? [...readDrafts(kept), ...readDrafts(there)].sort((a, b) => b.at - a.at) : null;
    if (kept != null && store.set(at, drafts ? packDrafts(drafts.filter((d, i) => drafts.findIndex((o) => o.id === d.id) === i)) : kept)) store.remove(old);
  }
  for (let dir = dirName(to); dir; dir = dirName(dir)) app.openFolders.add(dir);
  store.set("openFolders", [...app.openFolders]);
  if (tree) treeChanged(repo, to, sha);
  const f = app.file;
  if (f?.repo.id !== repo.id) return;
  if (f.path === from) {
    closeFile(); // else leaving it would keep a draft at its old place
    location.replace(hrefFor(repo, to));
  } else if (move.files.some((x) => x.path === f.path)) {
    closeFile();
    route();
  } else {
    redrawNote();
    renderShortcuts();
  }
}

/** Drags a note in the file list to a folder there, or to the top level: the list's empty part and its Files label. */
function dragNotes() {
  const side = $("#side"), list = $("#tree"), label = $(".side-files");
  let dragged = null, over = null, timer = null;
  const show = (el) => {
    if (el === over) return;
    over?.classList.remove("drop-here");
    clearTimeout(timer);
    over = el;
    over?.classList.add("drop-here");
    // A closed folder opens when the drag rests on it, to reach the folders inside.
    if (over?.matches("details:not([open])")) timer = setTimeout(() => { over.open = true; }, 700);
  };
  const end = () => { show(null); dragged = null; };
  side.addEventListener("dragstart", (e) => {
    end();
    const row = e.target.closest?.("a.row.file[data-path]");
    if (!row || kindOf(row.dataset.path) !== "md" || row.dataset.repo !== app.repo?.id || !canWrite()) return;
    dragged = { repo: app.repo, path: row.dataset.path };
  });
  document.addEventListener("dragend", end); // the row itself can be drawn again during its drag
  for (const zone of [list, label]) {
    const target = (e) => (zone === list && e.target.closest?.("details.folder")) || list;
    zone.addEventListener("dragover", (e) => {
      if (!dragged || document.body.classList.contains("filtering")) return;
      const el = target(e);
      if ((el.dataset.folder ?? "") === dirName(dragged.path)) return show(null);
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      show(el);
    });
    zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) show(null); });
    zone.addEventListener("drop", (e) => {
      if (!dragged || !over) return;
      e.preventDefault();
      const { repo, path } = dragged, folder = over.dataset.folder ?? "";
      end();
      moveNote(repo, path, folder);
    });
  }
}

/**
 * The dialog that makes a note, and with it any new folder in its path: `plan()` says what the fields make, `{ path, title, kind }`,
 * or why they can't, `{ error }`. Enter in one of `names` makes it, or goes on to the next empty one. It opens once it's made.
 */
function createDialog(repo, tree, { title, body, plan, hint, names, idle }) {
  let createBtn;
  function update() {
    const p = plan();
    hint.textContent = p.error || (p.path ? `It will be ${p.path}` : idle);
    hint.classList.toggle("bad", !!p.error);
    if (createBtn) createBtn.disabled = !p.path;
  }
  for (const name of names) {
    name.addEventListener("input", update);
    name.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      if (!createBtn.disabled) createBtn.click();
      else names.find((x) => !x.value.trim())?.focus();
    });
  }
  const done = modal({
    title,
    body,
    buttons: [
      { label: "Cancel", value: null },
      { label: "Create", kind: "primary", icon: "plus", canLeave: true, onclick: async (work) => {
        const p = plan();
        if (!p.path) return false;
        createBtn.lastChild.textContent = "Creating…";
        try {
          return (await createNote(repo, tree, p, work)) && p.path;
        } catch (e) {
          hint.textContent = `It wasn't created: ${e.message}`;
          hint.classList.add("bad");
          createBtn.lastChild.textContent = "Create";
          return false;
        }
      } },
    ],
    onOpen: ({ buttons }) => { createBtn = buttons[1]; update(); names[0].focus(); },
  }).then((created) => {
    if (!created) return;
    openNew(repo, created);
    toast(`Created ${shownName(created)}`, "ok");
  });
  return { update, done };
}

// ================================================================
// First run and settings
// ================================================================

function tokenSteps() {
  return h("ol", { class: "steps" },
    h("li", {}, h("span", {}, "Open ", h("a", { href: newTokenUrl(), target: "_blank", rel: "noopener" }, "GitHub › New fine-grained token"),
      ". The link fills in the name, ", h("b", {}, "Contents"), " set to ", h("b", {}, "Read and write"), ", and a year.")),
    h("li", {}, h("span", {}, "Set ", h("b", {}, "Resource owner"), " to whoever owns your notes repo (you, or an organization). Under ",
      h("b", {}, "Repository access"), ", choose ", h("b", {}, "Only select repositories"), " and pick your notes repos.")),
    h("li", {}, h("span", {}, "Generate the token, copy it, and paste it here.")));
}

const TOKEN_NOTE = "The token stays in this browser on this device and is sent only to GitHub. Anyone using this browser profile could read it, so revoke it on GitHub if the device is lost.";

async function connect(token, out) {
  fill(out, h("li", {}, icon("spinner"), "Checking the token…"));
  const probe = new GitHub(token);
  try {
    const u = await probe.user();
    app.token = token;
    gh = client(token, tokenMap());
    store.set("token", token);
    lookSoon();
    store.set("user", { login: u.login, avatar: u.avatar_url ? `${u.avatar_url}${u.avatar_url.includes("?") ? "&" : "?"}s=64` : "" });
    forgetTrees();
    keepAgain();
    if (!readingVault()) app.repo = null;
    renderWho();
    return true;
  } catch (e) {
    fill(out, h("li", { class: "bad" }, icon("failure"), e.message));
    return false;
  }
}

/**
 * Keeps a token for one owner's repos on this device, after GitHub says it works; the repos of that owner
 * are read again with it. With `check`, also says whether it opens that repo. Resolves to whether it was kept.
 */
async function saveOwnerToken(owner, token, out, check = null) {
  const key = String(owner).trim().toLowerCase();
  if (!key || !token) return false;
  fill(out, h("li", {}, icon("spinner"), "Checking the token…"));
  try {
    const u = await new GitHub(token).user();
    if (check) await new GitHub(token).repo(check);
    store.set("tokens", { ...ownerTokens(), [key]: { token, login: u.login } });
    lookSoon();
    gh = client(app.token, tokenMap());
    ownerTokenChanged(key);
    fill(out, h("li", { class: "ok" }, icon("success"), `The token for ${owner} works (made by ${u.login}).`));
    return true;
  } catch (e) {
    fill(out, h("li", { class: "bad" }, icon("failure"), e.status === 404 && check
      ? `The token works, but it can't open ${check.owner}/${check.repo}: check that its resource owner is ${check.owner} and that ${check.repo} is picked.`
      : e.message));
    return false;
  }
}

/** Takes this device's token for an owner off it: that owner's repos go back to the main token. */
function removeOwnerToken(owner) {
  const all = { ...ownerTokens() };
  delete all[owner];
  store.set("tokens", all);
  gh = client(app.token, tokenMap());
  ownerTokenChanged(owner);
}

/** Another token opens this owner's repos now: what they hold and whether they can be saved to is asked again. */
function ownerTokenChanged(owner) {
  const repos = app.repos.filter((r) => r.owner.toLowerCase() === owner);
  forgetTrees(repos.map((r) => r.id));
  for (const r of repos) app.access.delete(r.id);
  if (readingVault() && repos.includes(app.repo)) loadAccess(app.repo).then(() => (app.file?.dom ? applyMode() : renderHeader()));
}

/** The link that brings someone to one shared repo: #/join?owner=…&repo=…&branch=…&label=… */
function inviteLink(r) {
  const p = new URLSearchParams({ owner: r.owner, repo: r.repo, branch: r.branch || "main", label: r.label || r.repo });
  if (r.folder) p.set("folder", r.folder);
  if (r.vault) p.set("vault", "1");
  if (r.inbox) p.set("inbox", r.inbox);
  if (r.inboxes) p.set("inboxes", r.inboxes);
  if (r.home && r.home !== "README.md") p.set("home", r.home);
  if (r.notes) p.set("notes", r.notes);
  if (r.template) p.set("template", r.template);
  if (r.attachments) p.set("attachments", r.attachments);
  return `${location.origin}${location.pathname}#/join?${p}`;
}

function joinRepo(params) {
  const owner = (params.get("owner") || "").trim();
  const repo = (params.get("repo") || "").trim();
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null;
  const path = (name) => cleanDir(params.get(name));
  if ([owner, repo, ...["folder", "inbox", "inboxes", "home", "notes", "template", "attachments"].map(path)].some(leadsOut)) return null;
  return {
    owner, repo,
    branch: (params.get("branch") || "").trim() || "main",
    folder: path("folder"),
    label: (params.get("label") || "").trim() || repo,
    vault: params.get("vault") === "1",
    inbox: path("inbox"), inboxes: path("inboxes"),
    home: path("home") || "README.md",
    notes: path("notes"), template: path("template"), attachments: path("attachments"),
  };
}

/** Adds a shared repo to this device (or finds it there) and returns it. */
function addRepo(r) {
  syncRepos();
  const same = app.repos.find((x) => x.owner.toLowerCase() === r.owner.toLowerCase() && x.repo.toLowerCase() === r.repo.toLowerCase());
  if (same) return same;
  let id = r.repo.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "repo";
  while (app.repos.some((x) => x.id === id)) id += "-2";
  const added = { id, ...r };
  keepRepos([...app.repos, added]);
  renderRepoPicker();
  return added;
}

// ---- Vaults found on GitHub: repos with a .commonplace.json show up by themselves ----

const DISCOVER_EVERY = 60 * 60 * 1000;
let discovering = null;

/**
 * Looks through the repos this token can save to for a marker file and adds the vaults it finds, so
 * a member needs no invite link for each one. Cheap: one listing of the repos, then one GraphQL request
 * per 40 repos that are new or changed since the last look; at most once an hour unless `now`.
 * A token GitHub refuses (it expired, say) doesn't stop the others. Resolves to the repos it added and the tokens
 * that failed: { added, failed: [{ owner: "" for the main token, error }] }.
 */
function discoverVaults(now = false) {
  if (!app.token) return Promise.resolve({ added: [], failed: [] });
  return (discovering ||= (async () => {
    const state = store.get("discovery") || {};
    if (!now && Date.now() - (state.at || 0) < DISCOVER_EVERY) return { added: [], failed: [] };
    const seen = { ...(state.seen || {}) };
    const found = [], failed = [];
    // A token sees its own owner's repos: look with every token this device has.
    for (const [owner, token] of [["", app.token], ...Object.entries(tokenMap())]) {
      try {
        await lookWith(new GitHub(token), seen, state.removed || [], found);
      } catch (error) {
        if (!(error instanceof GitHubError)) throw error;
        failed.push({ owner, error });
        if (!error.status) break; // no connection: the other tokens would only wait too
      }
    }
    // With no connection, or GitHub down, the next look comes as soon as it can; a refused token waits an hour like the rest.
    const at = failed.some((x) => unreachable(x.error)) ? state.at : Date.now();
    store.set("discovery", { ...(store.get("discovery") || {}), at, seen });
    return { added: found.map(addRepo), failed };
  })().finally(() => { discovering = null; }));
}

/** A new token may open more vaults, so the next look doesn't wait for the hour to pass. */
const lookSoon = () => store.set("discovery", { ...(store.get("discovery") || {}), at: 0 });

/** One token's look: the repos it can save to that are new or changed since the last look, read for a marker file. */
async function lookWith(client, seen, removed, found) {
  const known = [...app.repos, ...found].map(repoKey);
  const todo = reposToCheck(await client.listRepos(), { seen, known, removed });
  for (let i = 0; i < todo.length; i += 40) {
    const part = todo.slice(i, i + 40);
    const vars = {};
    const fields = part.map((x, j) => {
      vars[`o${j}`] = x.owner;
      vars[`n${j}`] = x.repo;
      return `r${j}: repository(owner: $o${j}, name: $n${j}) { object(expression: "HEAD:${MARKER}") { ... on Blob { text } } }`;
    });
    const args = part.map((_, j) => `$o${j}: String!, $n${j}: String!`).join(", ");
    const data = await client.graphql(`query(${args}) {\n${fields.join("\n")}\n}`, vars);
    part.forEach((x, j) => {
      seen[repoKey(x)] = x.pushed;
      const text = data[`r${j}`]?.object?.text;
      const r = text != null ? parseMarker(text, x.owner, x.repo) : null;
      if (r) found.push({ ...r, branch: r.branch || x.branch });
    });
  }
}

/**
 * Looks for new vaults (at once when `now`) and says which were added. Quiet when there's none. When GitHub can't be
 * reached or refuses a token it's quiet too, unless `loud`: then it says why, and which token. Resolves to the vaults
 * added, or to null when a loud look added none and failed.
 */
async function lookForVaults(now = false, loud = now) {
  try {
    const { added, failed } = await discoverVaults(now);
    const news = added.length ? `Found on GitHub: ${added.map((r) => r.label).join(", ")}. ${added.length === 1 ? "It's" : "They're"} in the list of repos now.` : "";
    const problem = loud && failed.length ? lookProblem(failed) : "";
    if (news || problem) toast([news, problem].filter(Boolean).join(" "), problem ? "error" : "ok", problem ? 9000 : 6000);
    return loud && failed.length && !added.length ? null : added;
  } catch (e) {
    if (!loud) return [];
    toast(e.message, "error");
    return null;
  }
}

/** Why a look for vaults didn't read them all, in words. Only a token GitHub refused is one to change: not when it's busy or has a fault. */
function lookProblem(failed) {
  const down = failed.find((x) => !x.error.status);
  if (down) return down.error.message;
  const named = (list) => inWords(list.map((x) => (x.owner ? `the token for ${x.owner}` : "the main token")));
  const refused = failed.filter(({ error: e }) => e.status === 401 || (e.status === 403 && !/rate limit/i.test(e.message)));
  const parts = refused.length ? [`GitHub didn't accept ${named(refused)}. Change ${refused.length === 1 ? "it" : "them"} in Settings › GitHub.`] : [];
  const reason = ({ error: e }) => (e.status >= 500 || !e.message ? `GitHub has a fault right now (${e.status}). Try again later.` : `GitHub says: ${e.message}`);
  const others = failed.filter((x) => !refused.includes(x));
  for (const why of new Set(others.map(reason))) parts.push(`With ${named(others.filter((x) => reason(x) === why))}: ${why}`);
  return `Not every vault could be looked for. ${parts.join(" ")}`;
}

/**
 * A repo's marker file as it is on GitHub: `at` is where it lives (the default branch, where GitHub's
 * GraphQL reads it from), `text` and `sha` are null when there's none yet. GraphQL answers a missing file
 * with null rather than a 404. `toSave`: its bytes are read too, so a save over it knows whether it's UTF-8.
 */
async function readMarker(r, toSave = false) {
  if (isLocal(r)) {
    try {
      const { text, sha } = await gh.readText(r, MARKER);
      return { at: r, text, sha };
    } catch (e) {
      if (e.status === 404) return { at: r, text: null, sha: null };
      throw e;
    }
  }
  const data = await gh.graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {
    defaultBranchRef { name } object(expression: "HEAD:${MARKER}") { ... on Blob { text oid } } } }`, { owner: r.owner, name: r.repo });
  const info = data.repository;
  if (!info) throw new Error(`${r.owner}/${r.repo} wasn't found, or the token can't see it.`);
  const at = { owner: r.owner, repo: r.repo, branch: info.defaultBranchRef?.name || r.branch };
  const sha = info.object?.oid ?? null;
  return { at, text: sha && toSave ? await gh.blobTextAt(at, sha) : info.object?.text ?? null, sha };
}

/** Saves the marker file to a repo, so everyone who can save to it gets it with these settings. */
async function shareRepoSettings(r) {
  if (!(await confirmDialog("Share these settings with everyone?",
    `This saves ${MARKER} in ${r.owner}/${r.repo} (one commit). Then everyone who can save to the repo gets it in ${APP_NAME} by themselves, with these settings, without an invite link.`,
    "Share"))) return;
  try {
    const m = await readMarker(r, true);
    await gh.writeText(m.at, MARKER, mergeMarker(m.text, { repo: r }), m.sha, `Share settings in ${MARKER} from ${APP_NAME}`);
    toast(`Shared. Everyone who can save to ${r.repo} gets it in ${APP_NAME} within the hour.`, "ok", 6000);
  } catch (e) {
    toast(e.message, "error");
  }
}

// ---- Task fields: a project's task setup, kept in its marker file ----

/** Says that these folders, from settings, aren't used, and why. */
const notUsed = (paths) => `${paths.join(" and ")} ${paths.length > 1 ? "aren't" : "isn't"} used: a path with .. in it can lead out of the vault.`;

/** The editor for a repo's task setup; saving is one commit to its marker file. */
async function editTaskFields(r) {
  let m;
  let saved = null;
  try {
    m = await readMarker(r);
    if (m.text) saved = JSON.parse(m.text).tasks ?? null;
  } catch (e) {
    return toast(e instanceof SyntaxError ? `${MARKER} in ${r.repo || r.label} isn't valid JSON. Fix it ${isLocal(r) ? "in the vault" : "on GitHub"} first.` : e.message, "error");
  }
  // A repo without a setup starts from a new project's fields, every one on.
  const setup = taskSetup(saved ?? {});
  const fields = setup.fields.map((f) => ({ ...f, values: f.values ? [...f.values] : undefined }));
  const list = h("div", { class: "task-fields" });
  const problem = problemLine();
  const folder = h("input", { class: "input", value: setup.folder, spellcheck: "false", autocapitalize: "off", "aria-label": "Tasks folder" });
  const values = (f) => h("input", { class: "input", value: (f.values || []).join(", "), spellcheck: "false",
    placeholder: "Values, split by commas", "aria-label": `${f.label}: values`,
    oninput: (e) => { f.values = e.target.value.split(",").map((v) => v.trim()).filter(Boolean); } });
  const row = (f) => {
    const extra = [];
    if (f.custom) {
      extra.push(h("select", { class: "input", "aria-label": `${f.label}: kind`, onchange: (e) => { f.kind = e.target.value; render(); } },
        ...CUSTOM_KINDS.map((k) => h("option", { value: k, selected: k === f.kind }, k))));
    }
    if (f.kind === "choice") extra.push(values(f));
    if (f.kind === "sprint") {
      extra.push(h("input", { class: "input", value: f.folder, "aria-label": "Sprints folder", title: "The folder the sprint notes are in",
        oninput: (e) => { f.folder = cleanDir(e.target.value) || "Sprints"; } }));
      extra.push(h("label", { class: "task-days" }, h("input", { class: "input", type: "number", min: "1", max: "90", value: String(f.length_days),
        "aria-label": "Sprint length in days", oninput: (e) => { f.length_days = Math.min(90, Math.max(1, parseInt(e.target.value, 10) || 14)); } }), "days"));
    }
    if (f.kind === "tasks") {
      extra.push(h("small", { class: "muted" }, `Links to tasks; the other task shows “${relationFields().find((x) => x.key === f.key)?.reverse}”`));
    }
    if (f.kind === "number") {
      extra.push(h("select", { class: "input", "aria-label": "Estimate unit", onchange: (e) => { f.unit = e.target.value; } },
        ...ESTIMATE_UNITS.map((u) => h("option", { value: u, selected: u === f.unit }, u))));
    }
    return h("div", { class: `task-field${f.on ? "" : " off"}` },
      h("label", { class: "task-on" }, h("input", { type: "checkbox", checked: f.on, onchange: (e) => { f.on = e.target.checked; render(); } }),
        f.custom
          ? h("input", { class: "input", value: f.label, "aria-label": "Field name", oninput: (e) => { f.label = e.target.value.trim(); } })
          : h("span", {}, f.label)),
      h("input", { class: "input mono", value: f.prop, spellcheck: "false", autocapitalize: "off", "aria-label": `${f.label}: property`,
        title: "The property the field is kept in, in each task's front matter", oninput: (e) => { f.prop = e.target.value.trim(); } }),
      h("div", { class: "task-extra" }, ...extra),
      f.custom ? h("button", { class: "icon-btn", type: "button", title: "Remove this field", "aria-label": `Remove ${f.label}`,
        onclick: () => { fields.splice(fields.indexOf(f), 1); render(); } }, icon("trash")) : h("span"));
  };
  const render = () => { clearProblem(problem); fill(list,
    h("div", { class: "task-field head" }, h("span", {}, "Field"), h("span", {}, "Property"), h("span", {}, "Choices and options"), h("span")),
    ...fields.map(row)); };
  render();
  const addField = () => {
    let n = 1;
    while (fields.some((f) => f.prop === `field_${n}`)) n++;
    fields.push({ key: `field_${n}`, label: `Field ${n}`, kind: "text", on: true, prop: `field_${n}`, custom: true });
    render();
  };
  await modal({
    title: `Task fields: ${r.label || r.repo}`,
    wide: true,
    text: saved
      ? `Every task in ${isLocal(r) ? r.label : `${r.owner}/${r.repo}`} gets these fields. They're kept in its ${MARKER}, so everyone on the project shares them.`
      : `${r.repo || r.label} has no task setup yet, so its tasks have status, priority, area, assignee and requested by. Saving keeps the fields ticked below in its ${MARKER}, for everyone on the project.`,
    body: [
      h("label", { class: "field" }, h("span", {}, "Tasks folder"), folder, h("small", {}, "The folder the tasks are in, inside the repo's folder.")),
      setup.refused ? h("p", { class: "error refused-folder", role: "status" }, notUsed(setup.refused), " The usual folder is used instead.", canWrite(r) ? " Save to correct it." : "") : null,
      list,
      h("button", { class: "btn small", type: "button", onclick: addField }, icon("plus"), "Add a field"),
    ],
    problem,
    buttons: [
      { label: "Cancel", value: false },
      { spacer: true },
      canWrite(r) ? { label: "Save to the repo", kind: "primary", onclick: async () => {
        const next = { folder: cleanDir(folder.value) || "Tasks", fields: fields.map((f) => ({ ...f, key: f.custom ? f.prop : f.key })) };
        const wrong = next.fields.find((f) => f.custom && !f.label) ? "Every field of your own needs a name." : taskSetupProblem(next);
        if (wrong) { sayProblem(problem, wrong); return false; }
        sayProblem(problem, "Saving…", true);
        try {
          const latest = await readMarker(r, true);
          const text = mergeMarker(latest.text, { repo: latest.text || isLocal(r) ? null : r, tasks: taskSetupJson(next) });
          await gh.writeText(latest.at, MARKER, text, latest.sha, `Set up task fields in ${MARKER} from ${APP_NAME}`);
          useTaskSetup(r, JSON.parse(text));
          toast(`Task fields saved in ${r.repo || r.label}.`, "ok");
          return true;
        } catch (e) {
          sayProblem(problem, e.message);
          return false;
        }
      } } : null,
    ].filter(Boolean),
  });
}

/** Someone opened an invite link. */
async function join(params) {
  const r = joinRepo(params);
  if (!r) return showProblem("This invite link is broken", "It doesn't say which repo to open, or names a folder that isn't in it. Ask for a new link.");
  if (!app.token) {
    store.set("join", r);
    return showWelcome(r);
  }
  // A device already connected: its token may be for another owner. Then it needs one for this owner too.
  if (!ownerTokens()[r.owner.toLowerCase()]) {
    const nav = app.nav;
    closeFile();
    app.pageTitle = "";
    renderHeader();
    showMain(skeleton());
    try { await gh.repo(r); } catch (e) {
      if ([401, 403, 404].includes(e.status)) return nav === app.nav ? showOwnerToken(r) : undefined;
    }
    if (nav !== app.nav) return void addRepo(r);
  }
  redirect(hrefFor(addRepo(r)));
}

/**
 * This device's token can't open the repo an invite link (or a repo in the list) is for: a fine-grained
 * token opens one owner's repos. This page adds a token for that owner, with GitHub's form filled in.
 */
function showOwnerToken(r) {
  closeFile();
  app.pageTitle = "";
  renderHeader();
  const input = h("input", { class: "input", type: "password", placeholder: "github_pat_…", autocomplete: "off", spellcheck: "false" });
  const out = h("ul", { class: "checks" });
  const go = async () => {
    if (!input.value.trim()) return input.focus();
    const nav = app.nav;
    if (!(await saveOwnerToken(r.owner, input.value.trim(), out, r))) return;
    const added = addRepo(r);
    if (nav === app.nav) redirect(hrefFor(added));
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  showMain(h("div", { class: "welcome" },
    h("h1", {}, `A token for ${r.owner}`),
    h("p", { class: "lead" }, "This device's token can't open ", h("b", {}, `${r.owner}/${r.repo}`),
      `. A token opens one owner's repos, so add one for ${r.owner}: this device keeps both, and each repo uses its owner's.`),
    h("div", { class: "card" },
      h("h2", {}, icon("key"), `Add a token for ${r.owner}`),
      guestSteps(r),
      h("div", { class: "inline-form" }, input, h("button", { class: "btn primary", onclick: go }, "Save token")),
      out,
      h("p", { class: "fine" }, TOKEN_NOTE, " ", h("a", { href: "#/settings" }, "Settings"), " lists this device's tokens."))));
}

function guestSteps(r) {
  const tokenUrl = newTokenUrl({ owner: r.owner, name: `${APP_NAME} - ${r.repo}` });
  return h("ol", { class: "steps" },
    h("li", {}, h("span", {}, "If you were invited on GitHub, accept the invitation first. It came by email; you can also open ",
      h("a", { href: `https://github.com/${r.owner}/${r.repo}/invitations`, target: "_blank", rel: "noopener" }, "the repo's invitation"), " or ",
      h("a", { href: `https://github.com/orgs/${r.owner}/invitation`, target: "_blank", rel: "noopener" }, "the organization's invitation"),
      " while signed in to GitHub.")),
    h("li", {}, h("span", {}, "Open ", h("a", { href: tokenUrl, target: "_blank", rel: "noopener" }, "GitHub › New fine-grained token"),
      ": it sets ", h("b", {}, "Resource owner"), " to ", h("b", {}, r.owner), " for you. Under ", h("b", {}, "Repository access"),
      ", choose ", h("b", {}, "Only select repositories"), " › ", h("b", {}, r.repo), ".")),
    h("li", {}, h("span", {}, "The link has filled in the rest: the name, ", h("b", {}, "Contents"), " set to ", h("b", {}, "Read and write"),
      ", and a year. If you were only asked to read, set ", h("b", {}, "Contents"), " to ", h("b", {}, "Read-only"), ".")),
    h("li", {}, h("span", {}, "Click ", h("b", {}, "Generate token"), " (for an organization it may say ", h("b", {}, "Generate token and request access"),
      "), copy the token, and paste it here. If ", r.owner, " has to approve tokens, it starts working once they do; until then the app says it can't find the notes.")));
}

/** The first page's heading: the studio's cabin, which has the app's name in it. Without the picture, the name is there as text. */
const welcomeArt = () => h("h1", { class: "welcome-art" }, h("img", { src: "icons/cabin.png", width: 384, height: 108, alt: APP_NAME }));

function showWelcome(joining = null) {
  closeFile();
  document.body.classList.add("no-token");
  app.pageTitle = "";
  renderHeader();
  const input = h("input", { class: "input", type: "password", placeholder: "github_pat_…", autocomplete: "off", spellcheck: "false" });
  const out = h("ul", { class: "checks" });
  const go = async () => {
    if (!input.value.trim()) return input.focus();
    const nav = app.nav;
    if (!(await connect(input.value.trim(), out))) return;
    // The welcome page takes no place in the history: Back must not lead to it once connected.
    // A new device without an invite has no repos yet: the next step is adding one.
    if (!joining) {
      await lookForVaults(true, false);
      if (nav === app.nav) redirect(app.repos.length ? "#/" : "#/settings?add=1");
      return;
    }
    const r = addRepo(joining);
    store.remove("join");
    if (nav === app.nav) redirect(hrefFor(r));
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  const connectCard = h("div", { class: "card", id: "welcome-github", hidden: !joining },
      h("h2", {}, icon("key"), "Connect this device"),
      h("p", {}, joining
        ? "You need a GitHub account and a token that lets this page open the shared notes. You make the token once per device."
        : "You need a GitHub repo for your notes (a private one is fine) and a token that can read and write it. You make the token once per device; after that you add the repo in Settings."),
      joining ? guestSteps(joining) : tokenSteps(),
      h("div", { class: "inline-form" }, input, h("button", { class: "btn primary", onclick: go }, "Connect")),
      out,
      h("p", { class: "fine" }, TOKEN_NOTE));
  if (joining) {
    return showMain(h("div", { class: "welcome" },
      welcomeArt(),
      h("p", { class: "lead" }, "You're invited to the notes in ", h("b", {}, joining.label), ` (${joining.owner}/${joining.repo}). They live on GitHub, and this page reads them from there.`),
      connectCard));
  }
  // No invite: where the notes live is the first choice, and both ways are equal. GitHub's steps show only once picked.
  const folders = canPickFolder();
  const githubBtn = h("button", { class: "btn primary", type: "button", "data-choice": "github", "aria-expanded": "false", "aria-controls": "welcome-github", onclick: () => {
    connectCard.hidden = false;
    githubBtn.setAttribute("aria-expanded", "true");
    githubBtn.classList.add("on");
    connectCard.scrollIntoView({ block: "start", behavior: "smooth" });
    input.focus({ preventScroll: true });
  } }, icon("key"), "Connect GitHub");
  showMain(h("div", { class: "welcome wide" },
    welcomeArt(),
    h("p", { class: "lead" }, "Your notes in plain Markdown, with links, tasks and a board. Where should they live?"),
    h("div", { class: "welcome-choices" },
      h("section", { class: "card choice" },
        h("h2", {}, icon("device"), "On this device"),
        h("p", {}, "No account and no token: start right away. Good for your own notes on one computer or phone."),
        h("ul", { class: "choice-facts" },
          folders
            ? h("li", {}, "Kept in a folder you pick, as real files, or in this browser.")
            : h("li", {}, "Kept in this browser. It's lost if the browser's data is cleared, so use ", h("b", {}, "Download a copy"), " now and then."),
          h("li", {}, "Not on your other devices. You can connect GitHub later.")),
        h("div", { class: "choice-actions" },
          h("button", { class: "btn primary", type: "button", "data-choice": "device", onclick: async () => {
            const r = await addLocalVault();
            if (r) redirect(hrefFor(r));
          } }, icon("plus"), "Start on this device"),
          h("button", { class: "btn ghost small", type: "button", "data-choice": "restore", onclick: async () => {
            const r = await addLocalVault({ startWith: "copy" });
            if (r) redirect(hrefFor(r));
          } }, icon("upload"), "Restore a copy you downloaded"))),
      h("section", { class: "card choice" },
        h("h2", {}, icon("folder"), "On GitHub"),
        h("p", {}, "Your notes in your own GitHub repo (a private one is fine): on every device, shared with others if you like, and every save is a commit."),
        h("ul", { class: "choice-facts" },
          h("li", {}, "Needs a free GitHub account and a repo for the notes."),
          h("li", {}, "You make a token once on each device: the steps are next.")),
        githubBtn)),
    connectCard,
    h("p", { class: "fine welcome-help" }, icon("question"), "Not sure yet? ", h("a", { href: helpHref() }, "Read the help and FAQ"), ".")));
}

// ================================================================
// Help: the app's guides in docs/, read in the app (src/help.js)
// ================================================================

let helpReader = null;
let helpRun = 0;

/** The Help page: a guide from docs/ with the list of topics above it; `heading` scrolls to one of its headings. */
async function showHelp(name, heading) {
  const topic = helpTopic(name);
  const run = ++helpRun;
  closeFile();
  app.pageTitle = "Help";
  renderHeader();
  // Before anything is set up, Help is shown like the first page (no top bar or file list), with its own Back.
  const settingUp = !app.token && !app.repos.some(isLocal);
  document.body.classList.toggle("no-token", settingUp);
  if (!settingUp) ensureSidebar();
  const text = h("article", { class: "preview help-text", "aria-busy": "true" }, h("p", { class: "fine" }, icon("spinner"), "Loading the help…"));
  const topics = h("nav", { class: "help-topics", "aria-label": "Help topics" },
    HELP_TOPICS.map((t) => h("a", { href: helpHref(t.name), class: t.name === topic ? "on" : "", "aria-current": t.name === topic ? "page" : null }, t.title)));
  showMain(h("div", { class: "page help-page" },
    h("div", { class: "page-head" },
      h("button", { class: "icon-btn", title: "Back", "aria-label": "Back", onclick: goBack }, icon("back")),
      h("h1", {}, "Help")),
    topics, text,
    h("p", { class: "fine help-source" }, "This page is ",
      h("a", { href: SOURCE_URL + helpFile(topic), target: "_blank", rel: "noopener noreferrer" }, helpFile(topic)),
      " from the app's guides: plain Markdown, the same text on GitHub and for AI agents.")));
  let source;
  try {
    source = await loadHelp(topic, { packed: packedFiles() });
  } catch (e) {
    if (run !== helpRun) return;
    text.removeAttribute("aria-busy");
    fill(text, h("p", {}, icon("warning"), e.message),
      h("button", { class: "btn", type: "button", onclick: () => showHelp(topic, heading) }, icon("reload"), "Try again"));
    return;
  }
  if (run !== helpRun || !text.isConnected) return;
  helpReader ||= helpMarkdown();
  text.innerHTML = sanitize(helpReader.render(source));
  text.removeAttribute("aria-busy");
  // Headings get GitHub's ids (with a prefix, so they can't clash with the app's own), for the guides' #links.
  const seen = new Map();
  for (const el of text.querySelectorAll("h1, h2, h3, h4, h5, h6")) el.id = `help-${helpSlug(el.textContent, seen)}`;
  for (const a of text.querySelectorAll("a[href]")) {
    const link = helpLink(a.getAttribute("href"), topic);
    a.setAttribute("href", link.href);
    if (link.external) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
  }
  for (const img of text.querySelectorAll("img[src]")) img.setAttribute("src", helpAsset(img.getAttribute("src")));
  fillIcons(text);
  fillDiagrams(text);
  const target = heading && text.querySelector(`#${CSS.escape(`help-${heading}`)}`);
  if (target) target.scrollIntoView({ block: "start" });
  else $("#main").scrollTop = 0;
}

// ================================================================
// Local vaults: notes only on this device (src/local.js)
// ================================================================

/** Whether a note must stay as it is: something in it isn't saved, is being saved, or is being typed or chosen now. */
const inUse = (f) => f.dirty || hasBoxText(f) || !!f.imageUpload || app.saving || savingField > 0 || !!taskTurn(f.repo, f.path)
  || !!$("dialog[open]") || !!document.activeElement?.closest("#main :is(input, textarea, select, [contenteditable])");

/**
 * Reads the vault's files again now that its folder is allowed, around the open note: that one keeps what's typed in it.
 * Only a note nobody is using is opened again, when its file is another version now.
 */
async function readCopy(r) {
  renderHeader(); // the folder isn't asked for any more
  const open = app.file, sha = open?.sha;
  let tree;
  try { tree = await loadTree(r, true); } catch (e) { return toast(`The folder is allowed, but the files couldn't be read again: ${e.message}`, "error"); }
  if (app.repo !== r) return;
  renderTree();
  renderShortcuts();
  const f = app.file;
  // With no connection the folder can be behind what's open, and so can the list when a save ended meanwhile: the note stays.
  if (f?.repo === r && f === open && f.sha === sha && !tree.offline && tree.files.get(f.path) !== f.sha && !inUse(f)) {
    closeFile();
    return route();
  }
  renderHeader();
  redrawNote();
}

/**
 * The line under the toolbar: a local vault is only here (and, kept in the browser, how to keep a copy); a GitHub
 * vault opened from its copy says so, and a copy in a folder that waits for the browser's OK asks for it.
 */
function renderLocalNote() {
  const el = $("#local-note");
  const r = app.repo;
  const tree = r && app.trees.get(r.id);
  const copy = r && !isLocal(r) ? mirror.info(r) : null;
  const here = app.file && app.file.repo === r ? copyStatus(r, app.file.path) : "";
  const waits = copy ? [...mirror.changedPaths(r)].map((p) => mirror.status(r, p)) : [];
  const count = (st) => waits.filter((w) => w === st).length;
  const kind = isLocal(r) ? "local" : copy?.needsAllow ? "allow" : here === "conflict" || here === "gone" ? here
    : tree?.offline ? `offline:${tree.syncedAt}:${count("waiting")}` : count("conflict") || count("gone") ? `trouble:${count("conflict")}:${count("gone")}`
      : count("waiting") ? `waiting:${count("waiting")}` : "";
  el.hidden = !kind;
  const key = `${r?.id}|${app.file?.path}|${kind}|${!!app.file?.locked}`;
  if (!kind || el.dataset.key === key) return;
  el.dataset.key = key;
  const upload = async () => {
    const { uploaded, waiting } = await mirror.flush(r);
    if (uploaded) toast(`Uploaded ${uploaded} ${uploaded === 1 ? "save" : "saves"} to GitHub.`, "ok");
    const held = waiting ? (await mirror.waitingList(r)).find((w) => w.error) : null;
    if (held) toast(`${shownName(held.path)} still waits here. ${held.error}`, "error", 9000);
    else if (!uploaded && waiting) toast("Not uploaded: GitHub can't be reached yet, or it refused. They keep waiting here.", "error");
  };
  if (kind === "conflict") {
    return fill(el, h("span", {}, icon("warning"), h("span", {}, h("b", {}, "Changed on GitHub too: "),
      `this ${viewOnly(app.file.kind) ? "file" : "note"} was saved here while it changed on GitHub. Compare them and pick${app.file.locked || viewOnly(app.file.kind) ? " one" : ", or merge"}.`)),
    h("button", { class: "btn small", onclick: () => resolveConflict(app.file) }, icon("columns"), "Compare"));
  }
  if (kind === "gone") {
    return fill(el, h("span", {}, icon("warning"), h("span", {}, h("b", {}, "Deleted on GitHub: "),
      `this ${viewOnly(app.file.kind) ? "file" : "note"} was deleted or moved on GitHub while your save waited here.`)),
    h("button", { class: "btn small", onclick: async () => {
      await mirror.recreate(r, fullPath(r, app.file.path));
      toast(copyStatus(r, app.file.path) ? "Not saved yet: GitHub can't be reached, or it refused." : `Saved to GitHub as a new ${viewOnly(app.file?.kind) ? "file" : "note"}.`, copyStatus(r, app.file.path) ? "error" : "ok");
    } }, icon("upload"), `Save it as a new ${viewOnly(app.file.kind) ? "file" : "note"}`));
  }
  if (kind.startsWith("trouble:")) {
    const first = [...mirror.changedPaths(r)].find((p) => ["conflict", "gone"].includes(mirror.status(r, p)));
    const rel = first && r.folder ? first.slice(r.folder.replace(/\/+$/, "").length + 1) : first;
    return fill(el, h("span", {}, icon("warning"), h("span", {}, h("b", {}, `${count("conflict") + count("gone")} saved here `),
      "couldn't go to GitHub: their notes changed or were deleted there meanwhile.")),
    rel ? h("a", { class: "btn small", href: hrefFor(r, rel) }, icon("file"), `Open ${shownName(rel)}`) : null);
  }
  if (kind.startsWith("waiting:")) {
    return fill(el, h("span", {}, icon("upload"), h("span", {}, h("b", {}, `${count("waiting")} ${count("waiting") === 1 ? "save" : "saves"} waiting `),
      "to upload to GitHub. They're only on this device until then.")),
    h("button", { class: "btn small", onclick: upload }, icon("upload"), "Upload now"));
  }
  if (kind === "allow") {
    return fill(el, h("span", {}, icon("folder"), h("span", {}, "This vault's copy is in the folder ", h("b", {}, copy.needsAllow),
      ". The browser asks for your OK each time it's opened.")),
    h("button", { class: "btn small", onclick: async () => {
      const nav = app.nav;
      if (!(await mirror.allow(r))) return toast("The browser didn't allow the folder.", "error");
      if (app.repo !== r) return forgetTrees([r.id]);
      if (app.file || nav !== app.nav || parseHash().parts[0] === "settings") return readCopy(r); // Settings keeps what's typed in it
      app.trees.delete(r.id);
      el.dataset.key = "";
      app.repo = null;
      route();
    } }, icon("folder"), "Allow the folder"));
  }
  if (kind !== "local") {
    const when = tree.syncedAt ? new Date(tree.syncedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
    const n = count("waiting");
    return fill(el, h("span", {}, icon("device"), h("span", {}, h("b", {}, "Offline:"),
      ` showing the copy on this device${when ? ` from ${when}` : ""}. Saves wait here and go to GitHub when the connection is back`,
      n ? ` (${n} waiting).` : ".")),
    h("button", { class: "btn small", onclick: async () => {
      const nav = app.nav;
      await upload();
      if (nav === app.nav) reloadFromGitHub();
    } }, icon("reload"), "Try again"));
  }
  const browser = r.local === "browser";
  // On a phone the button is its icon alone (phone.css), so the words keep the room; its name stays for screen readers.
  const download = h("button", { class: "btn small local-download", "aria-label": "Download a copy", title: "Download a copy", onclick: () => downloadCopy(r) },
    icon("download"), h("span", { class: "label" }, "Download a copy"));
  if (DOWNLOAD) {
    return fill(el, h("span", {}, icon("device"), h("span", {}, h("b", {}, "Trying it out:"),
      " these are example notes. Your changes stay in this browser and never go to GitHub. To keep your own notes, ",
      h("a", { href: SETUP_URL, target: "_blank", rel: "noopener noreferrer" }, "set it up with GitHub"), ".")),
    browser ? download : null);
  }
  // One short line on a computer: where the notes are, and (kept in the browser) the risk and the way to keep a copy.
  fill(el, h("span", {}, icon("device"), browser
    ? h("span", {}, h("b", {}, "Only in this browser:"), " not on GitHub, and lost if the browser's data is cleared.")
    : h("span", {}, h("b", {}, "Only on this device:"), " not on GitHub, not on your other devices.")),
  browser ? download : null);
}

const formatSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

let leavingCopy = false;
/**
 * Drops or moves a repo's copy (`leave`, given the saves the person agreed to lose). When saves in it aren't on GitHub
 * yet, it names them and asks first. Resolves to whether it's done.
 * One question at a time: looking through a big copy takes a moment.
 */
async function leaveCopy(r, title, leave) {
  if (leavingCopy) { toast("Still looking through a copy. Try again in a moment."); return false; }
  leavingCopy = true;
  try { return await askToLeave(r, title, leave); } finally { leavingCopy = false; }
}

async function askToLeave(r, title, leave) {
  const SHOWN = 6;
  for (let agreed = []; ;) {
    try {
      await leave(agreed);
      return true;
    } catch (e) {
      if (!(e instanceof UnsentError)) { toast(e.message, "error"); return false; }
      const paths = [...new Set(e.saves.map((s) => s.path))], n = paths.length, one = n === 1;
      const sure = await modal({
        title,
        text: `${one ? "1 note has a save that isn't" : `${n} notes have saves that aren't`} on GitHub yet. ` + (e.folder
          ? `${one ? "Its file stays" : "Their files stay"} in ${e.folder}, but the app will no longer upload ${one ? "it" : "them"}.`
          : `If you go on, ${one ? "that save is" : "those saves are"} deleted and can't be brought back.`),
        body: [
          h("ul", {}, paths.slice(0, SHOWN).map((p) => h("li", {}, shownName(inRepo(r, p)))), n > SHOWN ? h("li", {}, `and ${n - SHOWN} more`) : null),
          h("p", {}, `To upload ${one ? "it" : "them"} first, press Cancel and ${app.repos.some((x) => x.id === r.id) ? "open the vault" : "add the vault again"}${mirror.info(r).needsAllow ? ", press Allow the folder" : ""}. Settings › This device then lists what waits.`),
        ],
        buttons: [{ label: "Cancel", value: false }, { label: e.folder ? "Go on without uploading" : `Go on and lose ${one ? "it" : "them"}`, kind: "danger", value: true }],
      });
      if (!sure) return false;
      agreed = e.saves;
    }
  }
}

/** Those of these repos whose notes this browser keeps. A copy in a folder isn't one: its files stay on the disk. */
async function keptHere(repos) {
  const kept = await Promise.all(repos.map(async (r) => !isLocal(r) && !!(await mirror.size(r))?.files));
  return repos.filter((r, i) => kept[i]);
}

/** The vaults removed from the list whose notes are still in this browser. Only their id is known. */
const leftHere = async () => keptHere((await mirror.leftovers(app.repos).catch(() => [])).map((id) => ({ id, label: id })));

/** Deletes what the app keeps in this browser from these repos' notes, beside the notes: note names, tasks, folded parts. Not the drafts. */
function forgetValues(repos) {
  const ids = new Set(repos.map((r) => r.id));
  for (const key of baseCaches.keys()) if (ids.has(key.split(":")[1])) baseCaches.delete(key);
  forgetSigns();
  try {
    for (const k of Object.keys(localStorage)) { // each vault's are under `<name>:<repo id>`, some with more after it
      const [name, id] = k.startsWith(store.prefix) ? k.slice(store.prefix.length).split(":") : [];
      if (ids.has(id) && name !== "draft" && name !== "art") localStorage.removeItem(k); // art's id is a GitHub login
    }
  } catch { /* storage blocked: nothing is kept there */ }
  store.set("recent", store.get("recent", []).filter((x) => !ids.has(x.repo)));
  app.openFolders.clear(); // folder names, of all vaults together
  store.remove("openFolders");
}

/** Shows what the app is doing, with nothing else to press, until `work` is done. Its result is `work`'s. */
async function whileBusy(title, text, work) {
  let box;
  modal({ title, text, cls: "busy", buttons: [], onOpen: ({ dlg }) => {
    box = dlg;
    keepOpen(dlg, () => true);
  } });
  try { return await work(); } finally { box.close(); }
}

/**
 * Deletes the notes of these repos from this browser, and what the app worked out from them. Unsaved drafts stay.
 * The questions about saves that aren't on GitHub come before the first deletion. Resolves to whether it's done.
 */
function deleteCopies(repos) {
  const title = (r) => `Delete ${r.label}'s notes from this browser?`, lost = new Map();
  return whileBusy("Deleting the notes…", "This can take a moment.", async () => {
    for (const r of repos) {
      if (!(await leaveCopy(r, title(r), async (agreed) => { await mirror.mayLeave(r, agreed); lost.set(r, agreed); }))) return false;
    }
    const pass = (key, value) => { store.set(key, value); store.remove(key); }, told = []; // the other tabs see it pass
    for (const r of repos) {
      const tell = () => { told.push(r.id); pass("copyDeleted", r.id); };
      if (!(await leaveCopy(r, title(r), (agreed) => mirror.remove(r, [...lost.get(r), ...agreed], tell)))) {
        pass("copyKept", told); // these vaults stay in the list, so every tab keeps them again
        keepAgain(told);
        return false;
      }
      app.trees.delete(r.id);
    }
    forgetValues(repos);
    return true;
  });
}

/** Labels in a sentence: "A", "A and B", "A, B and C". */
const inWords = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

/** A repo's full path as the vault shows it: without the repo's own folder. */
function inRepo(r, path) {
  const folder = (r.folder || "").replace(/\/+$/, "");
  return folder && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path;
}

/** A GitHub repo's copy on this device, on its card in Settings: where it's kept, and a folder instead of the browser. */
function copyField(r) {
  const text = h("small", {}, "…");
  const actions = h("div", { class: "card-actions" });
  const changed = () => {
    forgetTrees([r.id]);
    if (app.repo?.id === r.id && !readingVault()) app.repo = null;
    refreshSettings();
  };
  const toFolder = async () => {
    const handle = await pickCopyFolder(r);
    if (!handle || !(await leaveCopy(r, `Move the copy to ${handle.name}?`, (agreed) => mirror.useFolder(r, handle, agreed)))) return;
    toast(`The copy is kept in ${handle.name} now.`, "ok");
    changed();
  };
  (async () => {
    const { folder, clone } = await mirror.place(r);
    if (folder) {
      fill(text, `Kept in the folder ${folder}: its files are the notes, so other tools and agents read them too. Each commit updates them; a file changed there by another tool shows as Not on GitHub and is never overwritten.`,
        clone ? h("span", {}, " It's a git clone: pull with ", h("code", {}, "git pull --rebase --autostash"),
          ", since the app's commits reach it as changed files until it pulls (a plain git pull can stop).") : null);
      fill(actions,
        canPickFolder() ? h("button", { class: "btn small", type: "button", onclick: toFolder }, icon("folder"), "Pick another folder") : null,
        h("button", { class: "btn small", type: "button", onclick: async () => {
          if (!(await leaveCopy(r, "Keep the copy in this browser?", (agreed) => mirror.useBrowser(r, agreed)))) return;
          toast(`The copy is kept in this browser now. ${folder} and its files stay on the disk.`, "ok", 6000);
          changed();
        } }, icon("device"), "Keep it in this browser instead"));
    } else {
      fill(text, "Kept in this browser, so the vault opens with no connection. ",
        canPickFolder() ? "It can be a folder on the disk instead, like the repo's clone: other tools and agents then read the same files, and each commit updates them."
          : isBrave() ? noFolderText("it stays in this browser. Once it's on, it can be a folder on the disk instead, like the repo's clone.") : null);
      fill(actions, canPickFolder() ? h("button", { class: "btn small", type: "button", onclick: toFolder }, icon("folder"), "Keep it in a folder") : null);
    }
  })();
  return h("div", { class: "field full copy-field" }, h("span", {}, "Copy on this device"), text, actions);
}

/**
 * The folder for a repo's copy: the repo's top folder (a clone, with .git) or an empty one. The vault's own folder
 * inside a clone (e.g. its Wiki) is refused, since the copy keeps the repo's paths.
 */
async function pickCopyFolder(r) {
  const handle = await pickFolder();
  if (!handle || !r.folder) return handle;
  let clone = false;
  try { await handle.getDirectoryHandle(".git"); clone = true; } catch { /* not a clone */ }
  if (!clone && handle.name.toLowerCase() === baseName(r.folder.replace(/\/+$/, "")).toLowerCase()) {
    toast(`That looks like the ${r.folder} folder itself. Pick the folder above it (the repo's own, with .git in it), or an empty folder.`, "error", 9000);
    return null;
  }
  return handle;
}

/** Every file of a local vault as one zip, downloaded: the way to keep a copy of a vault kept in the browser. */
async function downloadCopy(r) {
  try {
    const url = URL.createObjectURL(new Blob([await local.zip(r)], { type: "application/zip" }));
    const a = h("a", { href: url, download: `${r.label.replace(/[\\/:*?"<>|]+/g, "-")} ${isoDate()}.zip`, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    toast(e.message, "error");
  }
}

/** Brave's own switch for opening folders, which it turns off by default. */
const BRAVE_FLAG = "brave://flags/#file-system-access-api";

/**
 * Why a folder can't be opened here, then `rest`: in Brave, how to turn it on (Brave keeps it off by default);
 * in other browsers, which ones can.
 */
const noFolderText = (rest) => (isBrave()
  ? h("span", {}, "Brave turns off opening folders by default. To turn it on, open ", h("code", {}, BRAVE_FLAG),
    " (copy it into the address bar), set it to ", h("b", {}, "Enabled"), " and restart Brave. Until then, ", rest)
  : h("span", {}, "This browser doesn't let pages open a folder on the disk (Chrome, Edge and Brave on a computer do), so ", rest));

/** Chrome's and Edge's folder picker; null when it's closed or refused. */
async function pickFolder() {
  try {
    return await showDirectoryPicker({ id: "commonplace-local", mode: "readwrite" });
  } catch (e) {
    if (e?.name !== "AbortError") toast(e?.message || "The browser refused that folder.", "error");
    return null;
  }
}

/** A local vault that can't open yet: its folder needs the browser's OK again, or picking again. */
function showLocalProblem(repo, e) {
  closeFile();
  app.pageTitle = repo.label;
  renderHeader();
  const nav = app.nav;
  const retry = () => {
    forgetTrees([repo.id]);
    if (nav === app.nav) route();
  };
  const pickAgain = (label, primary) => (canPickFolder() ? h("button", { class: `btn ${primary ? "primary" : "ghost"}`, onclick: async () => {
    const handle = await pickFolder();
    if (handle) { await local.create(repo, { handle }); retry(); }
  } }, icon("folder"), label) : null);
  if (e.need === "permission") {
    return showMain(emptyState("folder", `Open ${repo.label}`,
      `${e.message} Press Allow the folder, then Allow (or Allow on every visit, if the browser offers it). If nothing happens, pick the same folder again.`,
      h("button", { class: "btn primary", onclick: async () => {
        if (await local.allow(repo)) retry();
        else toast("The browser didn't allow the folder.", "error");
      } }, icon("folder"), "Allow the folder"),
      pickAgain("Pick the folder again", false)));
  }
  if (e.need === "stuck") {
    return showMain(emptyState("folder", `Pick ${repo.label}'s folder again`, e.message, pickAgain("Pick the folder again", true)));
  }
  if (e.need === "folder") {
    return showMain(emptyState("folder", `Pick ${repo.label}'s folder`, e.message, pickAgain("Pick the folder", true)));
  }
  showProblem(`Couldn't open ${repo.label}`, e.message, e);
}

/**
 * Adds a vault on this device, as other Markdown apps do: **Create a new vault** (a name, a location the person picks, where
 * a new folder of that name is made, and what it starts with) or **Open a folder as a vault** (any folder of notes,
 * opened as it is). Where the browser can't open folders (Firefox, Safari, phones) only a new vault kept in the
 * browser is offered, and the dialog says why. Resolves to the new repo, or null.
 */
/** The dialog for a new vault on this device; `startWith` picks what it starts with ("empty", "example" or "copy"). */
async function addLocalVault({ startWith = "empty" } = {}) {
  const folderOk = canPickFolder();
  let location = null; // where a new vault's folder is made
  let opened = null; // the folder opened as a vault
  const name = h("input", { class: "input", value: "My notes", spellcheck: "false", autocomplete: "off", "aria-label": "Name" });
  let named = false;
  name.addEventListener("input", () => { named = true; sync(); });
  const choice = (group, value, label, hint, checked = false) => h("label", { class: "check-line" },
    h("input", { type: "radio", name: group, value, checked }),
    h("span", {}, h("b", {}, label), hint ? [h("br"), h("small", { class: "muted" }, hint)] : null));
  const picked = (handle, none) => (handle ? h("span", {}, icon("folder"), " ", h("b", {}, handle.name)) : h("span", { class: "muted" }, none));
  const where = h("small", { class: "hint" });
  const locationText = h("span", { class: "picked" });
  const openedText = h("span", { class: "picked" });
  const mode = h("div", { class: "choices" },
    choice("local-mode", "create", "Create a new vault", "A new folder for it, in a place you pick.", true),
    choice("local-mode", "open", "Open a folder as a vault", "A folder that already holds notes, like another app's vault or a repo's clone. It opens as it is."));
  const keep = h("div", { class: "choices" },
    choice("local-keep", "folder", "In a folder on this device", "Real .md files your agent and other tools can read and change.", true),
    choice("local-keep", "browser", "In this browser", "No folder: lost if the browser's data is cleared, so download a copy now and then."));
  const start = h("div", { class: "choices" },
    choice("local-start", "empty", "Empty", "One note to start from.", startWith === "empty"),
    choice("local-start", "example", "An example vault", "Try a set of notes you can edit and keep. Needs the connection this once.", startWith === "example"),
    choice("local-start", "copy", "A copy you downloaded", "A .zip from Download a copy, restored as a new vault. Nothing in it is sent anywhere.", startWith === "copy"));
  // A copy to restore: read and checked as soon as it's picked, so the dialog can say what it holds before anything is written.
  let copy = null;
  const copyInput = h("input", { type: "file", accept: ".zip,application/zip", hidden: true, "aria-label": "Choose the copy" });
  const copyText = h("span", { class: "picked" });
  const copyHint = h("small", { class: "hint" });
  const pickCopy = h("button", { class: "btn small", type: "button", onclick: () => copyInput.click() }, icon("upload"), "Choose the .zip");
  copyInput.addEventListener("change", async () => {
    const file = copyInput.files[0];
    copyInput.value = "";
    if (!file) return;
    copy = null;
    fill(copyText, h("span", { class: "muted" }, `Reading ${file.name}…`));
    try {
      if (file.size > ZIP_LIMITS.archive) throw new Error(`${file.name} is ${formatSize(file.size)}: copies up to ${formatSize(ZIP_LIMITS.archive)} can be restored.`);
      const files = await readZip(new Uint8Array(await file.arrayBuffer()));
      if (!files.length) throw new Error(`${file.name} has no files in it.`);
      copy = { fileName: file.name, files, settings: restoredSettings(files), size: files.reduce((n, f) => n + f.bytes.length, 0) };
      if (!named) name.value = nameFromZip(file.name);
    } catch (e) {
      fill(copyText, h("span", { class: "bad" }, e.message));
      return void sync(false);
    }
    sync();
  });
  const copyField = h("div", { class: "field" }, h("span", {}, "The copy"), h("div", { class: "pick-line" }, pickCopy, copyInput, copyText), copyHint);
  const examplePicker = h("select", { class: "input", "aria-label": "Example vault" },
    EXAMPLE_VAULTS.map((example) => h("option", { value: example.key }, example.label)));
  const selectedExample = () => EXAMPLE_VAULTS.find((example) => example.key === examplePicker.value);
  // The starter's agent rules suggest the work loop; it's on unless unticked, and then its skill and rules are left out.
  const workLoop = h("input", { type: "checkbox", name: "work-loop", checked: true });
  const workLoopLine = h("label", { class: "check-line" }, workLoop,
    h("span", {}, h("b", {}, "The work loop for AI agents"), h("br"),
      h("small", { class: "muted" }, "Rules and a skill for your agent to take the tasks one after another, until you say stop. Untick to leave them out.")));
  const pickLocation = h("button", { class: "btn small", type: "button", onclick: async () => {
    const handle = await pickFolder();
    if (handle) { location = handle; sync(); }
  } }, icon("folder"), "Pick a location");
  const pickOpened = h("button", { class: "btn small", type: "button", onclick: async () => {
    const handle = await pickFolder();
    if (!handle) return;
    opened = handle;
    if (!named) name.value = handle.name;
    sync();
  } }, icon("folder"), "Pick the folder");
  const value = (group) => (group.querySelector("input:checked") || {}).value;
  const locationField = h("div", { class: "field" }, h("span", {}, "Location"), h("div", { class: "pick-line" }, pickLocation, locationText), where);
  const openedField = h("div", { class: "field" }, h("span", {}, "Folder"), h("div", { class: "pick-line" }, pickOpened, openedText),
    h("small", { class: "hint" }, "Nothing is added to it. An empty folder starts with no notes."));
  const keepField = h("div", { class: "field" }, h("span", {}, "Where it's kept"), keep);
  const startField = h("div", { class: "field" }, h("span", {}, "Start with"), start, examplePicker, workLoopLine, copyField);
  const fine = h("p", { class: "fine" }, folderOk
    ? "The browser shows the app only the folder's name, not its whole path on the disk."
    : noFolderText("a new vault is kept in the browser. It's lost if the browser's data is cleared, so download a copy now and then (Settings, Download a copy)."));
  const problem = problemLine();
  function sync(showCopy = true) {
    const opening = folderOk && value(mode) === "open";
    const inFolder = folderOk && !opening && value(keep) === "folder";
    keepField.hidden = !folderOk || opening;
    locationField.hidden = !inFolder;
    openedField.hidden = !opening;
    startField.hidden = opening;
    examplePicker.hidden = value(start) !== "example";
    workLoopLine.hidden = examplePicker.hidden || !hasWorkLoop(selectedExample());
    copyField.hidden = value(start) !== "copy";
    if (!opening && !named) name.value = !examplePicker.hidden ? selectedExample().name : !copyField.hidden && copy ? nameFromZip(copy.fileName) : "My notes";
    if (showCopy) {
      const into = inFolder ? (location ? `a new folder, ${cleanName(name.value) || "My notes"}, inside ${location.name}` : "a new folder, inside the location you pick") : "this browser";
      fill(copyText, copy ? h("span", {}, icon("file"), " ", h("b", {}, copy.fileName), `: ${copy.files.length} ${copy.files.length === 1 ? "file" : "files"}, ${formatSize(copy.size)}`)
        : h("span", { class: "muted" }, "No copy picked yet"));
      copyHint.textContent = (copy ? `It becomes a new vault, ${name.value.trim() || "Restored notes"}, in ${into}. No other vault or file is changed.` : "Only zips made by Download a copy are read.")
        + (folderOk ? " On a computer you can also unzip it and choose Open a folder as a vault." : "");
    }
    fill(locationText, picked(location, "No location picked yet"));
    fill(openedText, picked(opened, "No folder picked yet"));
    fill(where, location ? `The vault is made as a new folder, ${cleanName(name.value) || "My notes"}, inside ${location.name}.` : "The vault is made as a new folder with its name, inside the location you pick.");
    clearProblem(problem);
  }
  // A name typed while creating doesn't stick to a folder opened afterwards: the folder names it, unless typed again.
  mode.addEventListener("change", () => { named = false; sync(); });
  keep.addEventListener("change", sync);
  start.addEventListener("change", sync);
  examplePicker.addEventListener("change", sync);
  sync();
  return modal({
    title: "Add a vault on this device",
    text: "Its notes stay only on this device: not on GitHub, not on your other devices. Save keeps them here, and nothing is sent anywhere.",
    // Opened to restore a copy: its chooser is at the dialog's end, so it's brought into view.
    onOpen: () => { if (startWith === "copy") pickCopy.focus(); },
    body: [folderOk ? h("div", { class: "field" }, h("span", {}, "What"), mode) : null,
      h("label", { class: "field" }, h("span", {}, "Name"), name), keepField, locationField, openedField, startField, fine],
    problem,
    buttons: [
      { label: "Cancel", value: null },
      { label: "Add vault", kind: "primary", canLeave: true, onclick: async (work) => {
        const opening = folderOk && value(mode) === "open";
        const kind = opening || (folderOk && value(keep) === "folder") ? "folder" : "browser";
        const label = name.value.trim() || opened?.name || "My notes";
        const example = !opening && value(start) === "example" ? selectedExample() : null;
        const place = location;
        const folderName = !opening && kind === "folder" ? cleanName(label) : "";
        if (!opening && kind === "folder" && (!place || !folderName)) {
          sayProblem(problem, place ? "The name needs letters or numbers, to name its folder." : "Pick a location first: the vault's folder is made inside it.");
          return false;
        }
        let starter;
        if (!opening && value(start) === "copy") {
          if (!copy) { sayProblem(problem, "Choose the .zip to restore first."); return false; }
          starter = { files: copy.files, settings: copy.settings };
        } else if (example) {
          sayProblem(problem, "Getting the example notes…", true);
          try { starter = await fetchExample(example); }
          catch (e) { sayProblem(problem, e.message); return false; }
          if (hasWorkLoop(example) && !workLoop.checked) starter = { ...starter, files: withoutWorkLoop(starter.files) };
        }
        const restoring = !opening && value(start) === "copy";
        let handle = null;
        let madeFolder = false;
        if (opening) {
          if (!opened) { sayProblem(problem, "Pick the vault's folder first."); return false; }
          handle = opened;
        } else if (kind === "folder") {
          try {
            let there = null;
            try { there = await place.getDirectoryHandle(folderName); } catch { /* not there yet: made below */ }
            if (there) {
              for await (const [entry] of there.entries()) {
                if (!entry.startsWith(".") || starter?.files.some((file) => file.path.split("/")[0] === entry)) {
                  sayProblem(problem, `${place.name} already has a folder ${folderName} with files in it. Open it instead (Open a folder as a vault), or pick another name.`);
                  return false;
                }
              }
            }
            if (!work.hold()) return false;
            madeFolder = !there;
            handle = there || await place.getDirectoryHandle(folderName, { create: true });
          } catch (e) {
            sayProblem(problem, `The folder couldn't be made in ${location.name}: ${e?.message || e}`);
            return false;
          }
        }
        if (!work.hold()) return false; // cancelled while the example came: nothing is made
        sayProblem(problem, restoring ? `Restoring ${starter.files.length} files…` : "Setting it up…", true);
        let made = null, release = null;
        try {
          const seed = opening ? [] : starter?.files ?? emptyVault(label, kind);
          let id = `local-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "vault"}`;
          for (;;) { // another tab may have the name, or be making a vault with it right now
            syncRepos();
            if (!app.repos.some((x) => x.id === id) && (release = await holdName(id))) {
              syncRepos();
              if (!app.repos.some((x) => x.id === id)) break;
              release();
            }
            id += "-2";
          }
          const r = {
            id, local: kind, owner: "", repo: "", branch: "", folder: "",
            home: "Home.md", inbox: "", inboxes: "", notes: "", template: "", vault: false, ...starter?.settings, label,
          };
          made = r;
          const seeded = await local.create(r, { handle, seed });
          if (!seeded) made = null; // the files there aren't this vault's: they stay as they are
          // A copy goes only into an empty place: never mixed with files already there.
          if (restoring && !seeded) {
            throw new Error("There are notes there already, so the copy wasn't restored. Pick another name or place.");
          }
          // The settings are those of the files that are there: their own .commonplace.json's, or none.
          if (opening || !seeded) Object.assign(r, { home: "", inbox: "", inboxes: "", notes: "", template: "", vault: false }, await local.ownSettings(r));
          keepRepos([...app.repos, r]);
          renderRepoPicker();
          return r;
        } catch (e) {
          // Nothing half-made stays: a vault that failed leaves no files it wrote, so it can be tried again.
          if (!opening && made && !app.repos.includes(made)) {
            if (made.local === "browser") await local.remove(made).catch(() => {});
            else {
              await local.remove(made).catch(() => {});
              if (madeFolder) await place.removeEntry(folderName, { recursive: true }).catch(() => {});
            }
          }
          sayProblem(problem, e.message);
          return false;
        } finally {
          release?.();
        }
      } },
    ],
  });
}

/** Holds a new vault's id while its files are made, for every tab. Resolves to what lets it go, or null when it's held. */
function holdName(id) {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    navigator.locks.request(`commonplace:vault:${id}`, { ifAvailable: true }, (lock) => (lock ? new Promise((letGo) => resolve(letGo)) : resolve(null)))
      .catch(() => resolve(() => {}));
  });
}

/** A vault's name as a folder's name: without the characters folders can't have on Windows and elsewhere. */
const cleanName = (s) => String(s).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "");

/** Removes a local vault from the list, at once: a browser vault's notes are deleted, a folder's stay on the disk. */
async function removeLocalVault(r) {
  const ok = await confirmDialog(`Remove ${r.label}?`, r.local === "folder"
    ? "The app forgets it. The folder and its notes stay on the disk, so you can add it again."
    : "Its notes are deleted from this browser and can't be brought back. Download a copy first to keep them.", "Remove", true);
  if (!ok) return;
  syncRepos();
  if (!app.repos.includes(r)) { // another tab changed it, or made a new vault with its name
    toast(`${r.label} changed in another tab, so nothing was removed. Look at the list again.`, "error");
    return refreshSettings();
  }
  if (app.file?.repo.id === r.id && (app.file.dirty || hasBoxText(app.file))) return toast(`Not removed: ${shownName(app.file.path)} has unsaved changes. Save or discard them first.`, "error");
  try { await local.remove(r); } catch (e) { toast(e.message, "error"); }
  keepRepos(app.repos.filter((x) => x.id !== r.id));
  const open = readingVault() && app.repo.id === r.id;
  app.trees.delete(r.id);
  if (app.repo?.id === r.id) app.repo = null;
  renderRepoPicker();
  if (open) { // its page can't stay, and nothing typed since can be saved there
    if (app.file) dropDraft(app.file);
    closeFile();
    route();
  } else refreshSettings();
}

/** Opened straight from a link (or after Settings), the sidebar still shows the last repo's files. */
async function ensureSidebar() {
  if (app.repo) return;
  const repo = app.repos.find((r) => r.id === store.get("lastRepo")) || app.repos[0];
  if (!repo || !usable(repo)) return;
  app.repo = repo;
  renderRepoPicker();
  try {
    await openTree(repo);
    if (app.repo === repo) { renderTree(); renderShortcuts(); }
  } catch { /* Settings shows what's wrong when access is checked */ }
}

/** The Settings tab shown last, so redrawing the page after a change stays on it. */
let settingsTabNow = "";

/** Draws Settings again after a change, only while it's on screen: a slow button must not bring it back later. */
function refreshSettings() {
  if ($("#main .settings-page")) showSettings();
  else if (!app.repo) ensureSidebar(); // Help, say: its file list was forgotten with the change
}

function showSettings(adding = false, tokenOwner = "", { tab = "", fields = false } = {}) {
  settingsTabNow = settingsTab({ asked: tab, adding, fields, tokenOwner, last: settingsTabNow });
  closeFile();
  app.pageTitle = "Settings";
  renderHeader();
  ensureSidebar();
  const user = store.get("user");

  // ---- GitHub ----
  const tokenInput = h("input", { class: "input", type: "password", autocomplete: "off", spellcheck: "false", placeholder: "github_pat_…", "aria-label": "Main token", value: app.token });
  const reveal = h("button", { class: "icon-btn", title: "Show the token", "aria-label": "Show the token", onclick: () => {
    tokenInput.type = tokenInput.type === "password" ? "text" : "password";
  } }, icon("eye"));
  const out = h("ul", { class: "checks" });
  const checkAccess = async () => {
    fill(out, h("li", {}, icon("spinner"), "Checking…"));
    const items = [];
    if (!app.token) items.push(h("li", {}, "Main token: none saved"));
    else try {
      const u = await gh.user();
      items.push(h("li", { class: "ok" }, icon("success"), `Main token: works for ${u.login}`));
    } catch (e) {
      items.push(h("li", { class: "bad" }, icon("failure"), `Main token: ${e.message}`));
    }
    for (const [owner, t] of Object.entries(ownerTokens())) {
      try {
        const u = await new GitHub(t.token).user();
        items.push(h("li", { class: "ok" }, icon("success"), `Saved token for ${owner}: works for ${u.login}`));
      } catch (e) {
        items.push(h("li", { class: "bad" }, icon("failure"), h("span", {}, `Saved token for ${owner}: ${e.message}`, h("br"),
          h("button", { class: "btn", type: "button", "aria-label": `Update token for ${owner}`, onclick: () => showSettings(false, owner) }, "Update token"))));
      }
    }
    for (const r of app.repos) {
      if (isLocal(r)) {
        items.push(h("li", { class: "ok" }, icon("success"), `${r.label}: on this device; no GitHub token used`));
        continue;
      }
      const source = ownerTokens()[String(r.owner).toLowerCase()]?.token ? `saved token for ${r.owner}` : "main token";
      try {
        const info = await gh.repo(r);
        await gh.branch(r);
        const canWrite = info.permissions ? info.permissions.push : true;
        items.push(h("li", { class: canWrite ? "ok" : "bad" }, icon(canWrite ? "success" : "failure"),
          `${r.label} (${r.owner}/${r.repo}, ${r.branch}; ${source}): ${canWrite ? "can read and save" : "read only, so saving will fail"}`));
      } catch (e) {
        items.push(h("li", { class: "bad" }, icon("failure"),
          `${r.label} (${r.owner}/${r.repo}, ${r.branch}; ${source}): ${e.status === 404 ? "not found, or the token can't see it" : e.message}`));
      }
    }
    fill(out, ...items);
  };
  const github = h("section", { class: "card" },
    h("h2", {}, icon("key"), "GitHub"),
    h("p", {}, user ? `Connected as ${user.login}.` : "Not connected."),
    h("div", { class: "inline-form" }, tokenInput, reveal,
      h("button", { class: "btn primary", onclick: async () => {
        const t = tokenInput.value.trim();
        if (!t) return tokenInput.focus();
        if (await connect(t, out)) { toast("Token saved on this device", "ok"); refreshSettings(); }
      } }, "Save token")),
    h("p", { class: "fine" }, Object.keys(ownerTokens()).length
      ? `Saved owner tokens remain in use for: ${Object.keys(ownerTokens()).join(", ")}. Saving the main token keeps them. Update an owner token below if its check fails.`
      : "The main token opens repos without a saved owner token."),
    h("div", { class: "card-actions" },
      h("button", { class: "btn", onclick: checkAccess }, icon("success"), "Check access"),
      h("button", { class: "btn danger", onclick: async (e) => {
        const button = e.currentTarget;
        button.disabled = true; // while it looks at what is kept
        const kept = [...await keptHere(app.repos), ...await leftHere()], login = artLogin(), pictures = [];
        if (login) for (const name of OWN_ART) if (await ownPicture(login, name)) pictures.push(name);
        button.disabled = false;
        const answer = await modal({
          title: "Disconnect this device?",
          text: `Its tokens ${pictures.length ? "and your own pictures (Settings › Look › Art) " : ""}are removed from this browser. Unsaved drafts stay.` + (kept.length
            ? ` The notes of ${inWords(kept.map((r) => r.label))} are kept in this browser too. On a computer others use, delete them. What is on GitHub stays there.` : ""),
          buttons: [{ label: "Cancel", value: false },
            { label: kept.length ? "Disconnect, keep notes" : "Disconnect", kind: kept.length ? "" : "danger", value: "keep" },
            ...(kept.length ? [{ label: "Disconnect and delete notes", kind: "danger", value: "delete" }] : [])],
        });
        if (!answer || (answer === "delete" && !(await deleteCopies(kept)))) return;
        if (answer === "delete") forgetValues(app.repos.filter((r) => !isLocal(r)));
        let left = false; // the tokens go in any case
        for (const name of pictures) await forgetPicture(login, name).catch(() => { left = true; });
        app.token = "";
        store.remove("token");
        store.remove("tokens");
        store.remove("user");
        store.remove("taskFields");
        gh = client("");
        app.trees.clear();
        setups.clear();
        forgetSigns();
        app.repo = null;
        renderWho();
        location.hash = "#/";
        route();
        if (left) toast("Disconnected, but this browser couldn't remove your own pictures. Clear this site's data to remove them.", "error", 10000);
      } }, "Disconnect")),
    out,
    h("details", { class: "fine" }, h("summary", {}, "How to make a new token"), tokenSteps()),
    h("p", { class: "fine" }, TOKEN_NOTE));

  // ---- tokens for other owners ----
  const others = ownerTokens();
  const ownerInput = h("input", { class: "input", list: "repo-owners", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
    placeholder: "The owner: your-name or your-organization", value: tokenOwner, "aria-label": "Owner" });
  const repoOwners = [...new Set(app.repos.filter((r) => !isLocal(r)).map((r) => r.owner))].filter((o) => o && !others[o.toLowerCase()]);
  const makeLink = h("a", { class: "btn", target: "_blank", rel: "noopener" }, icon("key"), "Make it on GitHub");
  const syncLink = () => {
    const o = ownerInput.value.trim();
    makeLink.href = newTokenUrl({ owner: o, name: `${APP_NAME} - ${o || "notes"}` });
    makeLink.title = o ? `GitHub's new token page, filled in for ${o}` : "GitHub's new token page";
  };
  ownerInput.addEventListener("input", syncLink);
  syncLink();
  const ownerTokenInput = h("input", { class: "input", type: "password", autocomplete: "off", spellcheck: "false", placeholder: "github_pat_…",
    "aria-label": "The token for that owner" });
  const ownerOut = h("ul", { class: "checks" });
  const saveOther = async () => {
    const o = ownerInput.value.trim();
    if (!o) return ownerInput.focus();
    if (!ownerTokenInput.value.trim()) return ownerTokenInput.focus();
    const check = app.repos.find((r) => !isLocal(r) && r.owner.toLowerCase() === o.toLowerCase()) || null;
    if (await saveOwnerToken(o, ownerTokenInput.value.trim(), ownerOut, check)) { toast(`Token for ${o} saved on this device`, "ok"); refreshSettings(); }
  };
  ownerTokenInput.addEventListener("keydown", (e) => { if (e.key === "Enter") saveOther(); });
  const ownersCard = h("section", { class: "card", id: "owner-tokens" },
    h("h2", {}, icon("key"), "Tokens for other owners"),
    h("p", {}, "A token opens one owner's repos. To open another owner's too, say your own account beside an organization, add a token for it: each repo then uses its owner's token, and the token above opens the rest."),
    Object.keys(others).length
      ? h("ul", { class: "checks owner-tokens" }, Object.entries(others).map(([o, t]) => h("li", {}, icon("key"),
        h("span", {}, h("b", {}, o), t.login ? h("small", { class: "muted" }, ` · made by ${t.login}`) : null),
        h("button", { class: "btn small danger", type: "button", onclick: async () => {
          if (!(await confirmDialog(`Remove the token for ${o}?`, `${o}'s repos go back to the main token, which may not open them.`, "Remove", true))) return;
          removeOwnerToken(o);
          refreshSettings();
        } }, "Remove"))))
      : null,
    h("h3", { class: "owner-tokens-add" }, "Add a token for an owner"),
    h("ol", { class: "steps" },
      h("li", {}, h("span", {}, "Type the owner, as in github.com/owner/repo.")),
      h("li", {}, h("span", {}, "Press ", h("b", {}, "Make it on GitHub"), ": the owner, ", h("b", {}, "Contents"), " (read and write) and a year are filled in. Pick the repos under ",
        h("b", {}, "Only select repositories"), ", and press ", h("b", {}, "Generate token"), ".")),
      h("li", {}, h("span", {}, "Paste it here and press ", h("b", {}, "Save"), "."))),
    h("div", { class: "inline-form" }, ownerInput, makeLink),
    h("datalist", { id: "repo-owners" }, repoOwners.map((o) => h("option", { value: o }))),
    h("div", { class: "inline-form" }, ownerTokenInput, h("button", { class: "btn primary", type: "button", onclick: saveOther }, "Save")),
    ownerOut);

  // ---- repos ----
  const forms = h("div", {});
  const field = (label, name, value, hint, full) => h("label", { class: `field${full ? " full" : ""}` }, h("span", {}, label),
    h("input", { class: "input", name, value: value ?? "", spellcheck: "false", autocapitalize: "off", autocomplete: "off" }),
    hint ? h("small", {}, hint) : null);
  const repoCard = (r, open = false) => {
    const loc = isLocal(r);
    // From the shared settings, where it was left out, or kept here from before the app looked.
    const refused = [...new Set([...(Array.isArray(r.refused) ? r.refused : []), ...["folder", "home", "inbox", "inboxes", "notes", "template", "attachments"].map((k) => r[k]).filter(leadsOut)])];
    const whereText = h("span", { class: "repo-where" }, loc ? `On this device · ${r.local === "folder" ? "a folder" : "in this browser"}`
      : r.repo ? `${r.owner}/${r.repo} · ${r.branch}${r.folder ? ` · ${r.folder}/` : ""}` : "Fill in the fields below");
    if (r.local === "folder") local.folderName(r).then((n) => { if (n) whereText.textContent = `On this device · the folder ${n}${r.folder ? ` · ${r.folder}/` : ""}`; });
    return h("details", { class: "repo-card", "data-id": r.id || "", "data-local": r.local || null, open: open || refused.length > 0 },
    h("summary", {}, icon(loc ? "device" : r.vault ? "home" : "folder"),
      h("span", {}, h("span", { class: "repo-name" }, r.label || "New repo"), h("br"), whereText),
      icon("chevron", "chev")),
    h("div", { class: "repo-fields" },
      refused.length ? h("p", { class: "full error refused-folder" }, notUsed(refused), " Correct it below, then press Save repos.") : null,
      loc ? h("p", { class: "full fine local-about" }, r.local === "folder"
        ? "Only on this device: not on GitHub, not on your other devices. The notes are the files in the folder you picked: your agent and other tools can read and change them, and Reload shows their changes. Each time the browser is opened again, it asks once before it lets the app into the folder."
        : "Only on this device, kept in this browser: not on GitHub, not on your other devices. It's lost if the browser's data is cleared (clearing the site's data, some private windows, or the browser making room), so download a copy now and then.") : null,
      field("Name shown", "label", r.label, loc ? "What the vault is called in the list at the top of the files." : "What the repo is called in the list at the top of the files. Empty: owner/repo.", true),
      loc ? null : [
        field("Owner", "owner", r.owner, "The GitHub user or organization the repo belongs to, as in github.com/owner/repo."),
        field("Repo", "repo", r.repo, "The repo's name, as in github.com/owner/repo."),
        field("Branch", "branch", r.branch, "The branch to read and save to. Empty: main."),
        field("Folder", "folder", r.folder, "Show only this folder of the repo, e.g. notes. Empty: the whole repo. The paths below are inside it."),
      ],
      !loc && r.repo && r.id ? copyField(r) : null,
      field("Start page", "home", r.home, "The note that opens first, e.g. Home.md."),
      field("Inbox page", "inbox", r.inbox, "A note for quick notes and tasks, e.g. Notes/Inbox.md. It gets an Inbox button. Empty: no button."),
      field("Inboxes folder", "inboxes", r.inboxes, "A folder with one inbox per person, e.g. Notes/Inboxes. The Inbox button opens the note whose github property is your GitHub login."),
      field("New notes folder", "notes", r.notes, "e.g. Notes. New note then asks only for a title and puts the note here. Empty: you pick the folder and kind each time."),
      field("Note template", "template", r.template, "A note new notes start from, e.g. Templates/Note.md; {{title}} and {{date}} are filled in. Empty: a new note starts with its title."),
      field("Attachments folder", "attachments", r.attachments, "Where added images go inside this vault, e.g. Attachments. Empty: next to the note."),
      h("label", { class: "check-line full" }, h("input", { type: "checkbox", name: "vault", checked: !!r.vault }),
        h("span", {}, "Vault rules: the generated navigation box (between %% nav: … %% and %% /nav %%) is folded and can't be edited, and links that lead to no page are warned about")),
      h("div", { class: "full card-actions" },
        loc ? h("button", { class: "btn small", type: "button", title: "Every file of this vault in one zip", onclick: () => downloadCopy(r) },
          icon("download"), "Download a copy") : null,
        loc ? h("button", { class: "btn small", type: "button", title: "The fields every task in this vault has: type, parent, sprint, estimate, your own",
          onclick: () => editTaskFields(r) }, icon("todo"), "Task fields") : null,
        r.repo ? h("button", { class: "btn small", type: "button", onclick: async () => {
          try {
            await navigator.clipboard.writeText(inviteLink(r));
            toast("Invite link copied. Send it with the GitHub invitation.", "ok");
          } catch {
            toast(inviteLink(r), "info", 15000);
          }
        } }, icon("external"), "Copy invite link") : null,
        r.repo ? h("button", { class: "btn small", type: "button", title: `Saves ${MARKER} in the repo, so everyone who can save to it gets it by themselves`,
          onclick: () => shareRepoSettings(r) }, icon("upload"), "Share with everyone") : null,
        r.repo ? h("button", { class: "btn small", type: "button", title: "The fields every task in this repo has: type, parent, sprint, estimate, your own",
          onclick: () => editTaskFields(r) }, icon("todo"), "Task fields") : null,
        h("button", { class: "btn small danger", type: "button", onclick: (e) => (loc ? removeLocalVault(r) : e.target.closest("details").remove()) },
          icon("trash"), loc ? "Remove this vault" : "Remove this repo"))));
  };
  const newCard = () => repoCard({ owner: store.get("user")?.login || "", branch: "main", home: "README.md" }, true);
  forms.append(...app.repos.map((r) => repoCard(r)));
  const drawn = structuredClone(app.repos); // as the form shows them: another tab may change the list while it's open
  if (adding || !app.repos.length) forms.append(newCard());
  const saveRepos = async () => {
    const named = (i) => ["owner", "repo"].includes(i.name), paths = [...forms.querySelectorAll("details.repo-card input:not([type=checkbox], [name=label], [name=branch])")];
    const out = paths.find((i) => (named(i) ? i.value.trim() && (!/^[\w.-]+$/.test(i.value.trim()) || leadsOut(i.value.trim())) : leadsOut(cleanDir(i.value))));
    if (out) {
      out.closest("details").open = true;
      out.focus();
      return toast(named(out) ? `${out.value.trim()} can't be ${out.name === "repo" ? "a repo's" : "an owner's"} name on GitHub.` : notUsed([out.value.trim()]), "error", 8000);
    }
    const ids = new Set();
    const repos = [...forms.querySelectorAll("details.repo-card")].map((card) => {
      const v = (n) => card.querySelector(`[name=${n}]`).value.trim();
      if (card.dataset.local) {
        const old = drawn.find((x) => x.id === card.dataset.id);
        if (!old) return null;
        ids.add(old.id);
        return {
          ...old, refused: undefined, label: v("label") || old.label, inbox: cleanDir(v("inbox")), inboxes: cleanDir(v("inboxes")), home: cleanDir(v("home")),
          notes: cleanDir(v("notes")), template: cleanDir(v("template")), attachments: cleanDir(v("attachments")), vault: card.querySelector("[name=vault]").checked,
        };
      }
      const r = {
        label: v("label"), owner: v("owner"), repo: v("repo"), branch: v("branch") || "main",
        folder: cleanDir(v("folder")), inbox: cleanDir(v("inbox")), inboxes: cleanDir(v("inboxes")), home: cleanDir(v("home")),
        notes: cleanDir(v("notes")), template: cleanDir(v("template")), attachments: cleanDir(v("attachments")),
        vault: card.querySelector("[name=vault]").checked,
      };
      let id = card.dataset.id || r.repo.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "repo";
      while (ids.has(id)) id += "-2";
      ids.add(id);
      return { id, ...r, label: r.label || `${r.owner}/${r.repo}` };
    }).filter((r) => r && (isLocal(r) || (r.owner && r.repo)));
    const gone = drawn.filter((r) => !isLocal(r) && !repos.some((x) => x.id === r.id)), left = await keptHere(gone);
    if (left.length) {
      const names = inWords(left.map((r) => r.label)), one = left.length === 1;
      const answer = await modal({
        title: `Remove ${names}?`,
        text: `${one ? "Its notes are" : "Their notes are"} kept in this browser too. Delete them here as well? What is on GitHub stays there, and unsaved drafts stay here.`,
        buttons: [{ label: "Cancel", value: false }, { label: "Remove, keep notes", value: "keep" }, { label: "Remove and delete notes", kind: "danger", value: "delete" }],
      });
      if (!answer || (answer === "delete" && !(await deleteCopies(left)))) return;
      if (answer === "delete") forgetValues(gone);
    }
    keepRepos(repos, drawn);
    // A repo removed by hand (in any tab) isn't added back by the look for vaults on GitHub; one added again is.
    const kept = new Set(app.repos.map(repoKey));
    const discovery = store.get("discovery") || {};
    const removed = new Set((discovery.removed || []).filter((k) => !kept.has(k)));
    for (const r of drawn) if (!isLocal(r) && !kept.has(repoKey(r))) removed.add(repoKey(r));
    store.set("discovery", { ...discovery, removed: [...removed] });
    app.trees.clear();
    app.repo = null;
    renderRepoPicker();
    toast("Repos saved", "ok");
    refreshSettings();
  };
  const repos = h("section", { class: "card" },
    h("h2", {}, icon("folder"), "Notes repos"),
    h("p", {}, app.repos.length
      ? "The GitHub repos and the vaults on this device the app opens. Switch between them at the top of the file list, and group them in Vault folders, below."
      : "No repos yet. Fill in the one that holds your notes (Owner and Repo are enough to start), then press Save repos."),
    h("p", { class: "fine" }, `Repos you can save to that have a ${MARKER} at the top are added by themselves. To share a repo's settings with everyone who can save to it, open it below and press Share with everyone.`),
    forms,
    h("div", { class: "card-actions" },
      h("button", { class: "btn", onclick: () => forms.append(newCard()) }, icon("plus"), "Add a repo"),
      h("button", { class: "btn", title: "A vault only on this device: in a folder, or in this browser. No GitHub needed.", onclick: async () => {
        const r = await addLocalVault();
        if (r) location.hash = hrefFor(r);
      } }, icon("device"), "Add a vault on this device"),
      h("button", { class: "btn", title: `Adds the repos you can save to that have a ${MARKER}`, onclick: async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        const added = await lookForVaults(true);
        if (added?.length) return refreshSettings();
        button.disabled = false;
        if (added) toast("No new vaults found on GitHub.");
      } }, icon("search"), "Look for vaults"),
      h("button", { class: "btn primary", onclick: async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try { await saveRepos(); } finally { button.disabled = false; }
      } }, "Save repos")));

  // ---- this device ----
  const draftKeys = () => Object.keys(localStorage).filter((k) => k.startsWith(store.prefix + "draft:"));
  let drafts = 0;
  try { drafts = draftKeys().reduce((n, k) => n + readDrafts(store.get(k.slice(store.prefix.length))).length, 0); } catch { /* storage blocked */ }
  const copies = h("ul", { class: "checks copies" });
  const copyRepos = app.repos.filter((r) => !isLocal(r));
  const copiesBox = h("div", { class: "field", hidden: !copyRepos.length }, h("span", {}, "Copies of the vaults"),
    h("small", { class: "hint" }, "Each vault on GitHub is kept on this device too, so it opens with no connection. GitHub keeps the main copy, so dropping one here loses nothing that is on GitHub; the app asks first when a save still waits to upload."),
    copies);
  for (const r of copyRepos) {
    const li = h("li", {}, icon("device"), h("span", {}, h("b", {}, r.label), " …"));
    copies.append(li);
    Promise.all([mirror.place(r), mirror.size(r)]).then(([{ folder }, size]) => {
      fill(li, icon("device"), h("span", {}, h("b", {}, r.label), folder ? ` · in the folder ${folder}`
        : size?.files ? ` · in this browser, ${size.files} files, ${formatSize(size.bytes)}` : " · in this browser, nothing kept yet"),
      !folder && size?.files ? h("button", { class: "btn small", type: "button", title: "It's downloaded again the next time the vault opens", onclick: async () => {
        if (!(await leaveCopy(r, `Drop the copy of ${r.label}?`, (agreed) => mirror.drop(r, agreed)))) return;
        forgetTrees([r.id]);
        toast(`${r.label}'s copy is dropped from this browser.`, "ok");
        refreshSettings();
      } }, icon("trash"), "Drop the copy") : null);
    });
  }
  // Vaults removed from the list whose notes are still here: nothing else shows them.
  leftHere().then(async (left) => {
    for (const r of left) {
      const size = await mirror.size(r);
      if (!size?.files) continue;
      copies.append(h("li", {}, icon("device"), h("span", {}, h("b", {}, r.label), ` · removed from the list, still in this browser, ${size.files} ${size.files === 1 ? "file" : "files"}, ${formatSize(size.bytes)}`),
        h("button", { class: "btn small", type: "button", onclick: async () => {
          syncRepos();
          if (app.repos.some((x) => x.id === r.id)) return refreshSettings(); // added again in another tab
          if (!(await deleteCopies([r]))) return;
          toast(`${r.label}'s notes are deleted from this browser. Unsaved drafts stay.`, "ok");
          refreshSettings();
        } }, icon("trash"), "Delete the notes")));
      copiesBox.hidden = false;
    }
  }).catch(() => {});
  const waitingBox = h("div", { class: "field", hidden: true }, h("span", {}, "Waiting to upload"),
    h("small", { class: "hint" }, "Saved on this device and not on GitHub yet. Saves made with no connection go by themselves when it's back; files changed by other tools go only when you press Upload. Until then they're only here: clearing the browser's data loses the list (a copy in a folder keeps the files)."));
  const waitingList = h("ul", { class: "checks copies" });
  waitingBox.append(waitingList);
  const WAIT_TEXT = { waiting: "waiting", conflict: "changed on GitHub too: open it to compare", gone: "deleted or moved on GitHub: open it to save it as a new note", changed: "changed by another tool" };
  for (const r of copyRepos) {
    mirror.waitingList(r).then((items) => {
      for (const w of items) {
        const rel = inRepo(r, w.path);
        waitingList.append(h("li", {}, icon(w.state === "waiting" || w.state === "changed" ? "upload" : "warning"),
          h("span", {}, h("a", { href: hrefFor(r, rel) }, `${r.label}: ${shownName(rel)}`), ` · ${WAIT_TEXT[w.state]}${w.error ? ` (${w.error})` : ""}`),
          w.state === "waiting" || w.state === "changed" ? h("button", { class: "btn small", type: "button", onclick: async (e) => {
            e.currentTarget.disabled = true;
            await mirror.upload(r, w.path, `Edit ${rel} from ${APP_NAME}`);
            // About this file only: others that waited go up in the same go, or it can be the one that couldn't.
            const left = mirror.status(r, w.path), error = left && (await mirror.waitingList(r)).find((x) => x.path === w.path)?.error;
            toast(!left ? `${shownName(rel)} is on GitHub now.` : `${shownName(rel)} isn't uploaded: ${error || (left === "waiting" ? "it waits on this device." : left === "changed" ? CHANGED_MEANWHILE : `${WAIT_TEXT[left]}.`)}`, left ? "error" : "ok");
            refreshSettings();
          } }, icon("upload"), "Upload") : null));
        waitingBox.hidden = false;
      }
    }).catch(() => {});
  }
  const device = h("section", { class: "card" },
    h("h2", {}, icon("history"), "This device"),
    overviewSettings(),
    waitingBox,
    copiesBox,
    h("div", { class: "field" },
      h("span", {}, "App version"),
      h("div", { class: "seg version-pick", role: "group", "aria-label": "App version" },
        h("button", { type: "button", class: DEV_BUILD ? "" : "on", "aria-pressed": String(!DEV_BUILD), onclick: () => switchVersion(false) }, "Released"),
        h("button", { type: "button", class: DEV_BUILD ? "on" : "", "aria-pressed": String(DEV_BUILD), onclick: () => switchVersion(true) }, "In development")),
      h("small", { class: "hint" }, DEV_BUILD
        ? "You're on the version in development: the newest work, not released yet, so things may break. This device opens it from now on, also from the usual address."
        : "You're on the released version. The version in development has the newest work before it's released, and things may break there.")),
    h("p", {}, drafts ? `${drafts} unsaved ${drafts === 1 ? "draft is" : "drafts are"} kept in this browser.` : "No unsaved drafts are kept in this browser."),
    drafts ? h("button", { class: "btn small danger", onclick: async () => {
      if (!(await confirmDialog("Discard every unsaved draft?", "Changes you never saved will be gone.", "Discard all", true))) return;
      try { draftKeys().forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
      refreshSettings();
    } }, icon("trash"), "Discard all drafts") : null);

  // The download can't reach GitHub: no tokens, no GitHub repos, no app versions to switch between.
  if (DOWNLOAD) {
    for (const el of [...repos.querySelectorAll(".card-actions > .btn")].filter((b) => ["Add a repo", "Look for vaults"].includes(b.textContent))) el.remove();
    repos.querySelector("p.fine")?.remove();
    repos.querySelector("h2 + p").textContent = "The vaults in this browser. Switch between them at the top of the file list.";
    device.querySelector(".version-pick")?.closest(".field")?.remove();
  }
  const downloadCard = DOWNLOAD ? h("section", { class: "card" },
    h("h2", {}, icon("key"), "GitHub"),
    h("p", {}, "This is the download to try it out: it works with no account, no token and no internet, and never talks to GitHub. Notes kept here stay in this browser."),
    h("p", {}, "To keep your notes on GitHub and use them on every device, ", h("a", { href: SETUP_URL, target: "_blank", rel: "noopener noreferrer" }, "set it up with GitHub"),
      ". For a team, an organization or a developer, we recommend that.")) : null;
  const look = h("section", { class: "card" },
    h("h2", {}, icon("read"), "Look"),
    h("p", {}, "How the app and its notes look on this device. Kept on this device only; the notes don't change."),
    appColourSettings(),
    noteWidthSettings(),
    lineLengthSettings(),
    alignSettings(),
    fontSettings(),
    codeColourSettings(),
    artSettings());
  const about = h("section", { class: "card" },
    h("h2", {}, "Support Commonplace.md"),
    h("a", { class: "btn", href: "https://ko-fi.com/jansnieg", target: "_blank", rel: "noopener noreferrer" }, "Support on Ko-fi"));
  const panels = { vaults: [repos, vaultFolderSettings()], look: [look], github: DOWNLOAD ? [downloadCard] : [github, ownersCard], device: [device], about: [about] };
  showMain(h("div", { class: "page settings-page" },
    h("div", { class: "page-head settings-head" },
      h("button", { class: "icon-btn", title: "Back to the notes", "aria-label": "Back to the notes", onclick: goBack }, icon("back")),
      h("div", { class: "settings-title" }, scene("workbench"), h("h1", {}, "Settings"), h("p", { class: "scene-text" }, "Make Commonplace yours."))),
    settingsTabs(panels)));
  showTab($(".settings-tabs [aria-selected=true]")); // the row is on the page only now
  // #/settings?token=<owner> opens straight to adding a token for that owner.
  if (tokenOwner) { ownersCard.scrollIntoView({ block: "start" }); ownerTokenInput.focus(); }
}

/** Scrolls the tab row sideways, on a phone, so that this tab is in view. */
const showTab = (tab) => tab.scrollIntoView({ block: "nearest", inline: "nearest" });

/**
 * Settings › Vaults › Vault folders: folders for the list of vaults, and which vault is in which. Every change is kept
 * at once, apart from the form above it, and changes only the list on this device.
 */
function vaultFolderSettings() {
  const folderRows = h("ul", { class: "folder-rows" }), vaultRows = h("div", { class: "vault-places", role: "group", "aria-label": "Folder for each vault" });
  const keep = (state, said, places = true) => {
    if (!store.set("vaultFolders", state)) { toast("Can't keep this in this browser.", "error"); draw(); return false; }
    renderRepoPicker();
    draw(places);
    if (said) toast(said, "ok");
    return true;
  };
  /** Asks for a folder's name. `use(name)` keeps it, from the press itself; it resolves once the dialog is gone. */
  const askName = (title, label, use, old = "") => {
    const problem = problemLine();
    const input = h("input", { class: "input", value: old, maxlength: String(FOLDER_NAME_LENGTH), autocomplete: "off", placeholder: "For example Work" });
    let yes;
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); yes.click(); } });
    return modal({ title, problem, body: [h("label", { class: "field" }, h("span", {}, "Folder name"), input)],
      buttons: [{ label: "Cancel", value: null }, { label, kind: "primary", onclick: () => {
        const wrong = folderNameProblem(vaultFolders(), input.value, old);
        if (!wrong) return void use(cleanFolderName(input.value));
        sayProblem(problem, wrong);
        input.focus();
        return false;
      } }],
      onOpen: ({ buttons }) => { yes = buttons[1]; input.focus(); input.select(); } });
  };
  const focusOn = (find) => section.querySelector(find)?.focus();
  /** After a dialog whose button was drawn again meanwhile: the focus goes to its new one, unless someone moved on. */
  const focusBack = (find) => { if (!document.activeElement || document.activeElement === document.body) focusOn(find); };
  const add = h("button", { class: "btn", type: "button", onclick: () => askName("New folder", "Add",
    (name) => keep(addFolder(vaultFolders(), name), `${name} is added. Put vaults in it below.`)) }, icon("plus"), "Add a folder");
  /** `places` false: only the folders. The choice someone is in stays as it is, so the next key goes on from there. */
  function draw(places = true) {
    const active = document.activeElement?.closest?.(".vault-folders") && document.activeElement.dataset.at;
    const state = vaultFolders(), { folders } = groupVaults(app.repos, state);
    fill(folderRows, ...folders.map(({ name, repos }) => h("li", {}, icon("folder"),
      h("span", { class: "folder-said" }, h("b", {}, name), ` · ${repos.length === 1 ? "1 vault" : `${repos.length || "no"} vaults`}`),
      h("button", { class: "btn small", type: "button", "data-at": `rename ${name}`, "aria-label": `Rename ${name}`, onclick: async () => {
        let now = name;
        await askName(`Rename ${name}`, "Rename", (to) => {
          if (to === name) return;
          if (!vaultFolders().folders.includes(name)) { draw(); return toast(`${name} was changed in another tab.`, "error"); }
          if (keep(renameFolder(vaultFolders(), name, to), `Renamed to ${to}.`)) now = to;
        }, name);
        focusBack(`[data-at="${CSS.escape(`rename ${now}`)}"]`);
      } }, "Rename"),
      h("button", { class: "btn small", type: "button", "data-at": `remove ${name}`, "aria-label": `Remove ${name}`, onclick: async () => {
        if (repos.length && !(await confirmDialog(`Remove the folder ${name}?`,
          `${inWords(repos.map((r) => r.label))} ${repos.length === 1 ? "stays" : "stay"} in the list, without a folder. No vault or note is removed.`, "Remove the folder"))) return;
        if (!vaultFolders().folders.includes(name)) { draw(); return toast(`${name} was changed in another tab.`, "error"); }
        if (keep(removeFolder(vaultFolders(), name), `The folder ${name} is removed.${repos.length ? " Its vaults stay." : ""}`)) add.focus();
      } }, icon("trash"), "Remove"))));
    section.hidden = !app.repos.length;
    if (!places) return;
    folderRows.hidden = vaultRows.hidden = !folders.length; // with no folder there's nothing to choose
    fill(vaultRows, h("p", { class: "fine" }, "Choose a folder for each vault:"), ...app.repos.map((r) => {
      const now = Object.hasOwn(state.of, r.id) ? state.of[r.id] : "";
      return h("label", { class: "vault-place" }, h("span", {}, r.label),
        h("select", { class: "input", "data-at": `vault ${r.id}`, onchange: (e) => {
          const { value } = e.target;
          keep(moveVault(vaultFolders(), r.id, value.slice(1)), value === "/" ? `${r.label} has no folder now.` : `${r.label} is in ${value.slice(1)}.`, false);
        } }, h("option", { value: "/", selected: !now }, "No folder"), ...state.folders.map((f) => h("option", { value: `/${f}`, selected: f === now }, f))));
    }));
    if (active) focusOn(`[data-at="${CSS.escape(active)}"]`);
  }
  const section = h("section", { class: "card vault-folders" },
    h("h2", {}, icon("folder"), "Vault folders"),
    h("p", {}, "Group your vaults in the list at the top of the files. ", h("b", {}, "Changes here are kept at once: no need to press Save repos."), " They are on this device only; your vaults and notes stay as they are."),
    folderRows, h("div", { class: "card-actions" }, add), vaultRows);
  section.addEventListener("redraw", draw);
  draw();
  return section;
}

/**
 * Settings' tab row and its panels: one panel shows at a time. The tabs follow the usual pattern for tabs: Tab
 * reaches the chosen one, Left and Right (Home, End) move between them and show the one moved to.
 */
function settingsTabs(panels) {
  const tabs = new Map(), shown = new Map();
  const choose = (id, focus = false) => {
    settingsTabNow = id;
    for (const [key, tab] of tabs) {
      const on = key === id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      tab.classList.toggle("on", on);
      shown.get(key).hidden = !on;
    }
    if (focus) tabs.get(id).focus();
    showTab(tabs.get(id));
  };
  const row = h("div", { class: "settings-tabs", role: "tablist", "aria-label": "Settings" });
  for (const t of SETTINGS_TABS) {
    const tab = h("button", {
      type: "button", role: "tab", id: `settings-tab-${t.id}`, class: "settings-tab", "aria-controls": `settings-panel-${t.id}`,
      onclick: () => choose(t.id),
      onkeydown: (e) => {
        const next = tabForKey(t.id, e.key);
        if (!next) return;
        e.preventDefault();
        choose(next, true);
      },
    }, icon(t.icon), h("span", {}, t.label));
    tabs.set(t.id, tab);
    row.append(tab);
    shown.set(t.id, h("div", { class: "settings-panel", role: "tabpanel", id: `settings-panel-${t.id}`, "aria-labelledby": tab.id, tabindex: "-1" }, panels[t.id]));
  }
  choose(settingsTabNow);
  return [row, ...shown.values()];
}

// ================================================================
// Start
// ================================================================

/** Copies text and says so. */
const copyOut = async (text) => ((await copyText(text)) ? toast("Copied", "ok") : toast("This browser didn't allow copying.", "error"));

/** Puts text on the clipboard, with the older way as a fallback; false when neither works. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = h("textarea", { style: "position: fixed; opacity: 0; pointer-events: none" });
    area.value = text;
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* nothing more to try */ }
    area.remove();
    return ok;
  }
}

/** The open file's addresses: in the app, on GitHub (null for a vault on this device) and its path in the repo or folder. */
function fileAddresses(f) {
  const { repo, path } = f;
  const inRepo = fullPath(repo, path);
  return {
    // On GitHub it names the repo, not this device's ID for the vault: it opens on any device that has the vault.
    app: `${location.origin}${location.pathname}${isLocal(repo) || localOnlyRoot(path) ? hrefFor(repo, path) : sharedHash(githubFileUrl(repo, inRepo))}`,
    github: isLocal(repo) ? null : githubFileUrl(repo, inRepo),
    path: inRepo,
  };
}

/**
 * The open page's title menu (a right-click on the title at the top, a long press on a touch screen, or the menu key):
 * Copy link (the app's address for this page), Copy GitHub link (for a GitHub vault) and Copy file path.
 */
function titleMenu(x, y) {
  const f = app.file;
  if (!f) return;
  $("#title-menu")?.remove();
  const at = fileAddresses(f);
  const close = () => {
    menu.remove();
    removeEventListener("pointerdown", outside, true);
    removeEventListener("keydown", onKey, true);
    removeEventListener("scroll", close, true);
    removeEventListener("blur", close);
  };
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); $("#title").focus(); }
    const items = [...menu.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    }
  };
  const item = (glyph, label, text, done, hint) => h("button", { role: "menuitem", title: hint, onclick: async () => {
    close();
    if (await copyText(text)) toast(done, "ok");
    else toast("The browser didn't allow copying. Select it here instead: " + text, "error");
  } }, icon(glyph), label);
  const menu = h("div", { id: "title-menu", class: "menu title-menu", role: "menu", "aria-label": `Copy or move ${shownName(f.path)}` },
    item("link", "Copy link", at.app, "Copied the link",
      isLocal(f.repo) ? "Opens this page in the app, in this browser only: the vault is on this device" : "Opens this page in the app, for anyone with this vault"),
    at.github ? item("external", "Copy GitHub link", at.github, "Copied the GitHub link", "The file on GitHub: opens in any browser, for anyone who can see the repo") : null,
    item("file", "Copy file path", at.path, "Copied the file path", at.path),
    f.kind === "md" && canWrite(f.repo) ? h("button", { role: "menuitem", title: "Put this note in another folder of the vault", onclick: () => { close(); moveNote(f.repo, f.path); } }, icon("folder"), "Move to a folder") : null);
  document.body.append(menu);
  const w = menu.offsetWidth, hgt = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - hgt - 8))}px`;
  menu.querySelector("button").focus();
  addEventListener("pointerdown", outside, true);
  addEventListener("keydown", onKey, true);
  addEventListener("scroll", close, true);
  addEventListener("blur", close);
}

/** The title at the top opens its menu on a right-click, the menu key or Shift+F10, and a long press on a touch screen. */
function titleMenuEvents() {
  const title = $("#title");
  title.tabIndex = 0;
  title.setAttribute("aria-haspopup", "menu");
  const openAt = (e) => {
    const r = title.getBoundingClientRect();
    const fromKeys = !e.clientX && !e.clientY;
    titleMenu(fromKeys ? r.left + 12 : e.clientX, fromKeys ? r.bottom + 4 : e.clientY);
  };
  title.addEventListener("contextmenu", (e) => {
    if (!app.file) return;
    e.preventDefault();
    openAt(e);
  });
  // From the keyboard on the focused title: the menu key, Shift+F10 or Enter.
  title.addEventListener("keydown", (e) => {
    if (!app.file || !(e.key === "ContextMenu" || (e.shiftKey && e.key === "F10") || e.key === "Enter")) return;
    e.preventDefault();
    openAt({ clientX: 0, clientY: 0 });
  });
  // Long press: phones that don't send a contextmenu event of their own (iOS Safari).
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  title.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || !app.file) return;
    cancel();
    timer = setTimeout(() => { timer = null; titleMenu(e.clientX, e.clientY); }, 550);
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave", "pointermove"]) {
    title.addEventListener(type, (e) => { if (type !== "pointermove" || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) cancel(); });
  }
}

/** The files sidebar's usual width and the narrowest it goes, in pixels (the widest is half the window, up to 600). */
const SIDE_WIDTH = { usual: 280, min: 200 };

/**
 * The files sidebar on a computer: its width, changed by dragging its right edge (or the arrow keys on it, Home for
 * the usual width; a double-click resets it), and whether it's hidden, both kept on this device. On a phone the
 * files open over the note as before, and neither applies.
 */
function sideLayout() {
  // Made here, not in index.html, so a page the service worker kept from an older version still works.
  const handle = h("div", { id: "side-resize", role: "separator", "aria-orientation": "vertical", "aria-label": "Width of the files",
    tabindex: "0", title: "Drag to change the width; double-click for the usual width" });
  $("#side").append(handle);
  const widest = () => Math.max(SIDE_WIDTH.min, Math.min(600, Math.round(innerWidth / 2)));
  let width = Number(store.get("sideWidth", SIDE_WIDTH.usual)) || SIDE_WIDTH.usual;
  const apply = (w, save = false) => {
    width = Math.round(Math.min(widest(), Math.max(SIDE_WIDTH.min, w)));
    document.documentElement.style.setProperty("--side-w", `${width}px`);
    handle.setAttribute("aria-valuemin", String(SIDE_WIDTH.min));
    handle.setAttribute("aria-valuemax", String(widest()));
    handle.setAttribute("aria-valuenow", String(width));
    if (save) {
      store.set("sideWidth", width);
      if (app.file?.kind === "md") fitWide(app.file);
    }
  };
  apply(width);
  if (store.get("sideClosed", false) && !isPhone()) document.body.classList.add("side-closed");
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const left = $("#side").getBoundingClientRect().left;
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("side-resizing");
    const move = (ev) => apply(ev.clientX - left);
    const end = (ev) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      document.body.classList.remove("side-resizing");
      apply(ev.type === "pointerup" ? ev.clientX - left : width, true);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  });
  handle.addEventListener("dblclick", () => apply(SIDE_WIDTH.usual, true));
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 48 : 16;
    const to = { ArrowLeft: width - step, ArrowRight: width + step, Home: SIDE_WIDTH.usual }[e.key];
    if (to == null) return;
    e.preventDefault();
    apply(to, true);
  });
  // A smaller window keeps the sidebar within half of it; the width asked for comes back when there's room.
  addEventListener("resize", debounce(() => apply(Number(store.get("sideWidth", SIDE_WIDTH.usual)) || SIDE_WIDTH.usual), 100));
}

function start() {
  applyFonts();
  applyNoteWidth();
  applyLineLength();
  applyCodeColours();
  fillIcons(document.body);
  renderWho();
  renderRepoPicker();
  sideLayout();
  titleMenuEvents();
  $("#menu-btn").addEventListener("click", () => {
    document.body.classList.toggle(isPhone() ? "side-open" : "side-closed");
    if (!isPhone()) store.set("sideClosed", document.body.classList.contains("side-closed"));
    else if (document.body.classList.contains("side-open")) $("#side-close").focus();
  });
  $("#scrim").addEventListener("click", closeSide);
  $("#side-close").addEventListener("click", closeSide);
  // A window made narrow hides the list, also when the focus is in it.
  matchMedia("(min-width: 861px)").addEventListener("change", () => { if (!document.body.classList.contains("side-open")) closeSideOnPhone(); });
  $("#skip-btn").addEventListener("click", () => {
    closeSideOnPhone();
    const main = $("#main"), f = app.file;
    if (f?.editor && f.dom?.view.classList.contains("editing")) return f.editor.focus();
    main.tabIndex = -1; // only for now: a press on the note mustn't move the focus to it
    main.onblur = () => { if (document.activeElement !== main) main.removeAttribute("tabindex"); }; // not when the whole window loses the focus
    main.focus();
  });
  $("#repo-select").addEventListener("change", (e) => {
    const repo = app.repos.find((r) => r.id === e.target.value);
    if (repo) location.hash = hrefFor(repo);
  });
  $("#back-btn").addEventListener("click", goBack);
  const goForward = () => { if (navDepth < navTop) history.forward(); };
  $("#forward-btn").addEventListener("click", goForward);
  $("#up-btn").addEventListener("click", () => {
    const up = parentPath(app.file);
    if (up) location.hash = hrefFor(app.file.repo, up);
  });
  $("#inbox-btn").addEventListener("click", () => { if (inboxOf(app.repo)) location.hash = hrefFor(app.repo, inboxOf(app.repo)); });
  $("#mode").addEventListener("click", (e) => {
    const i = [...$("#mode").children].indexOf(e.target.closest("button"));
    if (i >= 0) setMode(i ? "edit" : "read");
  });
  $("#save-btn").addEventListener("click", save);
  setupFormattingTools();
  $("#insert-btn").addEventListener("click", () => { if (app.file) openInsertMenu(app.file); });
  const imageInput = $("#image-input");
  imageInput.accept = `${IMAGE_ACCEPT},${MEDIA_ACCEPT},${PDF_ACCEPT}`;
  $("#image-btn").addEventListener("click", () => imageInput.click());
  imageInput.addEventListener("change", () => {
    const file = imageInput.files[0];
    imageInput.value = "";
    if (file && app.file) addImage(app.file, file);
  });
  const more = $("#more");
  /** The focus goes back to More when it was in the menu: a dialog opened from there returns it to More too. */
  const closeMenu = () => {
    if (more.open && more.contains(document.activeElement)) more.querySelector("summary").focus();
    more.removeAttribute("open");
  };
  document.addEventListener("click", (e) => { if (!more.contains(e.target)) closeMenu(); });
  $("#new-btn").addEventListener("click", () => { closeMenu(); newNote(); });
  const versionTag = $("#version-tag");
  versionTag.textContent = DOWNLOAD ? "download" : DEV_BUILD ? "dev" : "main";
  versionTag.classList.toggle("dev", DEV_BUILD);
  versionTag.title = DEV_BUILD ? "The version in development" : "The released version";
  const versionBtn = $("#version-btn");
  fill(versionBtn, icon(DEV_BUILD ? "back" : "code"), DEV_BUILD ? "Use the released version" : "Try the dev version");
  versionBtn.title = DEV_BUILD ? "The released version: reviewed and steady" : "The newest work, before it's released: things may break";
  versionBtn.addEventListener("click", () => { closeMenu(); switchVersion(!DEV_BUILD); });
  versionBtn.hidden = DOWNLOAD;
  $("#export-note-btn").addEventListener("click", () => { closeMenu(); exportNote(); });
  $("#banner-btn").addEventListener("click", () => { closeMenu(); if (app.file) banners.choose(app.file); });
  $("#move-note-btn").addEventListener("click", () => { closeMenu(); if (app.file) moveNote(app.file.repo, app.file.path); });
  dragNotes();
  followFocus();
  addEventListener("beforeprint", () => {
    const f = app.file;
    if (document.getElementById("print-note") || f?.kind !== "md" || !f.dom?.preview) return;
    createPrintView(f.dom.preview, shownName(f.path));
    // A print shows the note as it is, not slid or padded to follow the editor.
    const copy = document.getElementById("print-note");
    clearPads(copy);
    delete copy.dataset.slide;
    copy.style.removeProperty("--slide");
  });
  addEventListener("afterprint", clearPrintView);
  $("#side-new").addEventListener("click", () => { closeSideOnPhone(); newNote(); });
  $("#side-new-folder").addEventListener("click", () => { closeSideOnPhone(); newFolder(); });
  $("#side-find").addEventListener("click", () => { closeSideOnPhone(); location.hash = findHref(app.repo?.id); });
  $("#side-backlog").addEventListener("click", () => { closeSideOnPhone(); location.hash = backlogHref(app.repo?.id); });
  $("#reload-btn").addEventListener("click", reloadFromGitHub);
  $("#nudge-reload").addEventListener("click", reloadFromGitHub);
  $("#settings-btn").addEventListener("click", () => { closeMenu(); location.hash = "#/settings"; });
  $("#help-btn").addEventListener("click", () => { location.hash = helpHref(); });
  // On a phone these three are in the More menu, not in the bar (phone.css).
  $("#more-forward").addEventListener("click", () => { closeMenu(); goForward(); });
  $("#more-reload").addEventListener("click", () => { closeMenu(); reloadFromGitHub(); });
  $("#more-help").addEventListener("click", () => { closeMenu(); location.hash = helpHref(); });
  $("#side-settings").addEventListener("click", () => { location.hash = "#/settings"; });
  $("#filter").addEventListener("input", debounce(renderTree, 120));
  // Wide tables are fitted again when the window changes size (a ResizeObserver on the page does it too, where it runs).
  window.addEventListener("resize", debounce(() => { if (app.file?.kind === "md") fitWide(app.file); }, 100));
  $("#side").addEventListener("click", (e) => { if (e.target.closest("a.file, #who")) closeSideOnPhone(); });
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
    else if (mod && e.key.toLowerCase() === "e" && (app.file?.kind === "html" || ((app.file?.kind === "md" || app.file?.kind === "csv") && canEdit(app.file)))) {
      e.preventDefault();
      setMode(inEdit(app.file) ? "read" : "edit");
    } else if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (isPhone()) document.body.classList.add("side-open");
      document.body.classList.remove("side-closed");
      if (!isPhone()) store.set("sideClosed", false);
      $("#filter").focus();
      $("#filter").select();
    } else if (e.key === "Escape" && more.open) {
      // Not when this Escape was for something else: the editor, an input method, a dialog.
      if (!e.defaultPrevented && !e.isComposing && !$("dialog[open]")) closeMenu();
    } else if (e.key === "Escape" && document.body.classList.contains("side-open") && !$("dialog[open]")) {
      closeSide();
    }
  });
  addEventListener("hashchange", route);
  // A release outside the page isn't told: leaving the window ends a press too.
  for (const [type, on] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false], ["dragend", false], ["blur", false]]) {
    addEventListener(type, (e) => { if (type !== "blur" || e.target === window) pressing = on; }, true);
  }
  // Back online: the saves that waited in the copies go to GitHub.
  addEventListener("online", () => { readFailedSetups(); uploadWaiting(); });
  addEventListener("pagehide", flushDraft);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flushDraft(); else { checkForNewer(); uploadWaiting(); } });
  setInterval(drawSigns, 60000);
  setInterval(() => { checkForNewer(); if (!document.hidden) readFailedSetups(); uploadWaiting(); }, CHECK_EVERY);
  addEventListener("beforeunload", (e) => { if (app.file?.dirty || taskTurns.size || app.file?.imageUpload || hasBoxText(app.file)) e.preventDefault(); });
  // Drawn at once, a button of the task's form would be gone between the press and its click.
  matchMedia("(min-width: 1180px)").addEventListener("change", () => applyMode(false, redrawNote));
  // Diagrams are drawn in the scheme's colours, so a scheme change redraws them.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redrawDiagrams);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* the app works without it */ });
  }
  if (app.token && !DOWNLOAD) {
    refreshUser();
    lookForVaults();
  }
  if (DOWNLOAD) document.body.classList.add("download");
  if (DOWNLOAD && !app.repos.some(isLocal)) addPackedExample().finally(route);
  else route();
}

/** The download's first start: the packed example notes become a vault in this browser. */
async function addPackedExample() {
  try {
    const starter = await fetchExample(EXAMPLE_VAULTS[0]);
    const r = {
      id: "local-example-notes", local: "browser", owner: "", repo: "", branch: "", folder: "",
      home: "Home.md", inbox: "", inboxes: "", notes: "", template: "", vault: false, ...starter.settings, label: "Example notes",
    };
    await local.create(r, { handle: null, seed: starter.files });
    keepRepos([...app.repos, r]);
    renderRepoPicker();
  } catch (e) {
    toast(`The example notes couldn't be opened here: ${e.message}`, "error");
  }
}

blockStylesLoaded.then(start);
