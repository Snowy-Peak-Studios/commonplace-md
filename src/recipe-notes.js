// What the blocks about recipes (src/blocks/meal-plan.js, src/blocks/recipe-suggestions.js) share on the page: a block's
// own lines in the note and changing only those, the recipe notes it reads, once for each version, and links to them.
import { editPlan, readRecipe } from "./recipes.js";
import { isSetupTask } from "./vault.js";

// ---- the block's own lines ----

/** The placeholder of a block with its lines in the note (`data-start`, `data-close`: the fences), known only for one directly in the note. */
export const placeholderFor = (className) => (token, { esc, env }) => {
  const at = token.level === 0 && token.map && !env.inNoteSection ? (env.lineOffset ?? 0) + token.map[0] : -1;
  return `<div class="${className}" data-start="${at}" data-close="${at < 0 ? -1 : at + token.map[1] - token.map[0] - 1}"><pre><code>${esc(token.content)}</code></pre></div>\n`;
};

/**
 * What a block may change: { f, ctx, fence, what, start, close, source, write, blocked }. `what` is what the person calls
 * it ("the plan"); `blocked` says why it can't be changed here, when that's in the person's hands.
 */
export function ownBlock(el, f, ctx, fence, what) {
  const start = Number(el.dataset.start), close = Number(el.dataset.close), own = start >= 0 && close > start;
  const source = own ? f.text.split("\n").slice(start + 1, close).map((l) => l.replace(/\r$/, "")).join("\n") : el.querySelector("code")?.textContent ?? "";
  const closed = own && editPlan(f.text, start, close, source, (lines) => lines, fence) !== null, may = ctx.canWrite(f.repo) && !f.locked;
  return { f, ctx, fence, what, start, close, source, write: closed && may,
    blocked: closed || !may ? "" : own ? `To change ${what} here, first close its block in Edit with a line of three backticks.`
      : `To change ${what} here, put its block directly in the note, not inside a list, a quote or another block.` };
}

/** The note with `edit(lines)` made to the block's own lines: { was, now, next }; null, and why on the page, when it can't be now. */
export function changeLines({ f, ctx, fence, what, start, close, source, write }, edit) {
  if (ctx.app.file !== f || !write) return null;
  if (ctx.app.saving) { ctx.toast("Wait for the note to finish saving.", "info"); return null; }
  let was = [], now = [];
  const next = editPlan(f.text, start, close, source, (lines) => { was = lines; now = edit(lines); return now; }, fence);
  if (next === null) ctx.toast(`${what[0].toUpperCase()}${what.slice(1)} changed meanwhile. Look at it again, then make your change.`, "error");
  return next === null ? null : { was, now, next };
}

/** The forms still open keep their `line` when lines above it come or go. */
export function follow(forms, was, now) {
  let same = 0;
  while (same < was.length && same < now.length && was[same] === now[same]) same++;
  for (const form of forms) if (form.line >= same) form.line += now.length - was.length;
}

// ---- the recipes, read once for each version of a note ----

const RETRY = 30000; // a recipe that couldn't be read is asked for again after this long, or by its button
const MANY = 2000; // with more than this many kept, those that are out of date go
const recipes = new Map(); // repo, path and version -> { repo, path, text, parts: heading -> recipe or null } or { failed: when }
const latest = new Map(); // repo and path -> the version read last, to show while a newer one is read
const reading = new Set();
const keyOf = (repo, tree, path) => `${repo.id}\n${path}\n${tree.files.get(path)}`;

function part(note, heading) {
  if (!note.parts.has(heading)) note.parts.set(heading, readRecipe(note.text, heading));
  return note.parts.get(heading);
}

/**
 * The recipe in a note, or in its part under a heading: { recipe } (null: no such heading), { failed } or { waits, last }.
 * `later`: one whose text wasn't taken apart yet comes as { parse }, to be called when there is time.
 */
export function recipeAt(repo, tree, path, heading = "", later = false) {
  const note = recipes.get(keyOf(repo, tree, path));
  if (note === undefined || (note.failed && Date.now() - note.failed > RETRY)) {
    const before = latest.get(`${repo.id}\n${path}`);
    return { waits: true, last: before && (!later || before.parts.has(heading)) ? part(before, heading) : null };
  }
  if (note.failed) return { failed: true };
  return later && !note.parts.has(heading) ? { parse: () => part(note, heading) } : { recipe: part(note, heading) };
}

/** A link's recipe: { path, recipe }, or why there's none: { missing }, { failed }, { waits }. */
export function recipeOf(f, tree, { target, heading }) {
  const path = tree.index.resolve(target, f.path);
  if (!path) return { missing: `No note is called “${target}”. It may be renamed or removed.` };
  if (!/\.md$/i.test(path)) return { missing: `“${target}” isn't a note.` };
  const got = recipeAt(f.repo, tree, path, heading);
  return got.recipe === null ? { path, missing: `This note has no heading “${heading}”.` } : { path, ...got };
}

export const forgetRecipe = (repo, tree, path) => recipes.delete(keyOf(repo, tree, path));

/** Reads the recipes not read yet, then draws the note again. */
export async function readRecipes({ readNotes, redrawNote }, repo, tree, paths) {
  const wanted = [...new Set(paths)].filter((p) => !reading.has(keyOf(repo, tree, p))), keys = new Map(wanted.map((p) => [p, keyOf(repo, tree, p)]));
  if (!wanted.length) return;
  for (const key of keys.values()) reading.add(key);
  let texts = new Map();
  try { texts = await readNotes(repo, tree, wanted); } catch { /* each of them says it couldn't be read */ }
  if (recipes.size + keys.size > MANY) for (const [key, note] of recipes) if (note.repo !== repo.id || key !== keyOf(repo, tree, note.path)) recipes.delete(key);
  if (latest.size > MANY) latest.clear();
  for (const [path, key] of keys) {
    reading.delete(key);
    const note = { repo: repo.id, path, ...(texts.has(path) ? { text: texts.get(path), parts: new Map() } : { failed: Date.now() }) };
    recipes.set(key, note);
    if (!note.failed) latest.set(`${repo.id}\n${path}`, note);
  }
  redrawNote();
}

const SLICE = 25; // ms of work at a time, so that the page goes on answering
/** Does `work` for each item, the first slice at once and the others with time for the page between them, then `done()`. Stops when `wanted()` says so. True: all of it was done at once. */
export function inSlices(items, work, done, wanted = () => true) {
  let at = 0;
  const slice = () => { const end = performance.now() + SLICE; do work(items[at++]); while (at < items.length && performance.now() < end); return at >= items.length; };
  if (!items.length || slice()) { done(true); return true; }
  const next = () => { if (!wanted()) return; let over = true; try { over = slice(); } catch { /* the drawing meets it again, and says so */ } if (over) done(false); else setTimeout(next); };
  setTimeout(next);
  return false;
}

// ---- links to them ----

/** For a form that takes a recipe's name: the notes to offer, `find` one by a name, and `nameOf` and `linkTo` one by its path. */
export function recipeLinks(f, tree, { shownName, taskSetupOf }) {
  const find = (name) => { const path = name.trim() && tree?.index.resolve(name, f.path); return path && /\.md$/i.test(path) ? path : ""; };
  const setup = taskSetupOf(f.repo);
  const notes = [...(tree?.files.keys() ?? [])].filter((p) => /\.md$/i.test(p) && p !== f.path && !(setup && isSetupTask(setup, p)))
    .sort((a, b) => /recipe/i.test(b) - /recipe/i.test(a) || a.localeCompare(b));
  /** A link's name for a note: the short one when it leads there, else its path. */
  const nameOf = (path) => { const short = shownName(path); return find(short) === path ? short : path.replace(/\.md$/i, ""); };
  const linkTo = (path) => { const name = nameOf(path); return /[[\]|#]/.test(name) ? `[${shownName(path).replace(/[[\]]/g, "")}](<${encodeURI(path).replace(/#/g, "%23")}>)` : `[[${name}]]`; };
  return { find, notes, nameOf, linkTo };
}
