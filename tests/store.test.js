import { test } from "node:test";
import assert from "node:assert/strict";
import { migratePrefix, upgradeRepo, withOwnFolder, moveIntoFolder, sameRepo, joinRepos, artKey, readArt, artFor, keepArt, readDrafts, packDrafts, keptTaskFields, keepTaskFields, pruneTaskFields } from "../src/store.js";

/** A Storage-like object over a Map, as localStorage behaves. */
function fakeStorage(entries = {}) {
  const m = new Map(Object.entries(entries));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

test("old storage keys move to the new prefix once, and the new ones win", () => {
  const s = fakeStorage({
    "notes-app:token": '"github_pat_x"',
    "notes-app:repos": "[]",
    "notes-app:draft:notes:Home.md": '{"text":"draft"}',
    "notes-app:mode": '"edit"',
    "commonplace:mode": '"read"',
    "other-app:thing": "1",
  });
  assert.equal(migratePrefix(s, "notes-app:", "commonplace:"), 3);
  assert.deepEqual(s.dump(), {
    "commonplace:token": '"github_pat_x"',
    "commonplace:repos": "[]",
    "commonplace:draft:notes:Home.md": '{"text":"draft"}',
    "commonplace:mode": '"read"',
    "other-app:thing": "1",
  });
  assert.equal(migratePrefix(s, "notes-app:", "commonplace:"), 0, "a second run does nothing");
});

test("storage that throws doesn't stop the app", () => {
  const broken = { get length() { throw new Error("blocked"); } };
  assert.equal(migratePrefix(broken, "notes-app:", "commonplace:"), 0);
  const full = fakeStorage({ "notes-app:a": "1", "notes-app:b": "2" });
  const setItem = full.setItem;
  full.setItem = (k, v) => { if (k.endsWith(":a")) throw new Error("full"); setItem(k, v); };
  assert.equal(migratePrefix(full, "notes-app:", "commonplace:"), 1, "one key failing doesn't stop the rest");
  assert.equal(full.getItem("commonplace:b"), "2");
});

test("older vault settings get the New notes folder and template they used to imply", () => {
  const old = { id: "v", owner: "ann-example", repo: "notes", vault: true };
  assert.deepEqual(upgradeRepo(old), { ...old, notes: "Notes", template: "Templates/Note.md" });
  const plain = { id: "p", owner: "ann-example", repo: "notes", vault: false };
  assert.equal(upgradeRepo(plain), plain, "not a vault: unchanged");
  const chosen = { id: "c", vault: true, notes: "", template: "" };
  assert.equal(upgradeRepo(chosen), chosen, "already set (even empty): unchanged");
});

/** A store over a Map, with the same get and set as `store`. */
function fakeStore() {
  const m = new Map();
  return { get: (k, fallback = null) => (m.has(k) ? JSON.parse(m.get(k)) : fallback), set: (k, v) => (m.set(k, JSON.stringify(v)), true), keys: () => [...m.keys()] };
}

test("art is kept per GitHub login, and on the device with no login", () => {
  assert.equal(artKey("ann-example"), "art:ann-example");
  assert.equal(artKey("Ann-Example"), "art:ann-example", "a login doesn't care about case");
  assert.equal(artKey(""), "art");
  assert.equal(artKey(null), "art");
  assert.equal(artKey(undefined), "art");
  assert.equal(artKey("  "), "art");
});

test("two people on one browser each get their own art", () => {
  const s = fakeStore();
  assert.ok(keepArt("ann-example", { strip: "hide", loading: "plain", scenes: "show" }, s));
  assert.deepEqual(artFor("ann-example", s), { strip: "hide", loading: "plain", scenes: "show" });
  assert.deepEqual(artFor("ANN-EXAMPLE", s), { strip: "hide", loading: "plain", scenes: "show" });
  assert.deepEqual(artFor("bob-example", s), { strip: "show", loading: "cabin", scenes: "show" }, "another person keeps the defaults");
  assert.deepEqual(artFor("", s), { strip: "show", loading: "cabin", scenes: "show" }, "and so does the device with no login");
  keepArt("", { strip: "hide" }, s);
  assert.deepEqual(artFor(null, s), { strip: "hide", loading: "cabin", scenes: "show" });
  assert.deepEqual(artFor("bob-example", s), { strip: "show", loading: "cabin", scenes: "show" }, "the device's choice isn't a person's");
  assert.deepEqual(s.keys().sort(), ["art", "art:ann-example"]);
  keepArt("ann-example", { strip: "own", loading: "own", scenes: "own" }, s);
  assert.deepEqual(artFor("ann-example", s), { strip: "own", loading: "own", scenes: "show" }, "their own strip and loading picture; the scenes have none");
});

test("unknown or broken saved art reads as the defaults", () => {
  const defaults = { strip: "show", loading: "cabin", scenes: "show" };
  for (const bad of [null, undefined, "hide", 3, [], ["hide"], {}, { strip: "maybe", loading: 1 }]) assert.deepEqual(readArt(bad), defaults, JSON.stringify(bad));
  assert.deepEqual(readArt({ strip: "hide", loading: "smoke", scenes: "gone", extra: true }), { strip: "hide", loading: "cabin", scenes: "show" }, "one known choice stays, the rest are defaults");
  const s = fakeStore();
  assert.deepEqual(artFor("ann-example", s), defaults, "nothing saved");
  keepArt("ann-example", { strip: "gone", other: "x" }, s);
  assert.deepEqual(s.get("art:ann-example"), defaults, "only known choices are kept");
});

test("a note's drafts are stored newest first, and one stored before is still read", () => {
  const one = { id: "a", text: "new", sha: "2", at: 2 }, two = { id: "b", text: "old", sha: "1", at: 1, opened: "0" };
  assert.equal(packDrafts([]), null);
  assert.deepEqual(packDrafts([one]), one, "a single draft looks as it always did");
  assert.deepEqual(readDrafts(packDrafts([one, two])), [one, two]);
  assert.equal(packDrafts([one, two]).text, "new", "an older app version reads the newest");
  assert.deepEqual(readDrafts({ text: "old", sha: "1", at: 1 }), [{ id: "at-1", text: "old", sha: "1", at: 1 }], "one stored before drafts had an id");
  for (const bad of [null, undefined, "x", 3, {}, { text: 5 }]) assert.deepEqual(readDrafts(bad), []);
  assert.deepEqual(readDrafts({ ...one, older: "x" }), [one]);
  assert.deepEqual(readDrafts({ ...one, older: [null, two] }), [one, two]);
});

test("two tabs' lists of vaults join: what either added or changed stays, what either removed goes", () => {
  const notes = { id: "notes", owner: "o", repo: "notes", branch: "main", folder: "", label: "Notes" };
  const work = { id: "work", owner: "o", repo: "work", branch: "main", folder: "", label: "Work" };
  const diary = { id: "local-diary", local: "browser", owner: "", repo: "", label: "Diary" };
  const recipes = { id: "local-recipes", local: "browser", owner: "", repo: "", label: "Recipes" };
  const base = [notes, work], ids = (list) => list.map((r) => r.id);
  assert.deepEqual(joinRepos(base, base, base), base);
  assert.deepEqual(ids(joinRepos(base, [...base, diary], [...base, recipes])), ["notes", "work", "local-recipes", "local-diary"]);
  assert.deepEqual(ids(joinRepos(base, [work], [...base, recipes])), ["work", "local-recipes"]);
  assert.deepEqual(ids(joinRepos(base, [...base, diary], [notes])), ["notes", "local-diary"], "removed in the other tab: it doesn't come back");
  assert.deepEqual(joinRepos([], [diary], []), [diary]);
  // Changed in one tab, or in both: this tab's own change is the newer.
  const renamed = { ...notes, label: "My notes" }, moved = { ...notes, folder: "Wiki" };
  assert.equal(joinRepos(base, base, [renamed, work])[0].label, "My notes");
  assert.equal(joinRepos(base, [moved, work], base)[0].folder, "Wiki");
  assert.deepEqual(joinRepos(base, [moved, work], [renamed, work])[0], { ...notes, label: "My notes", folder: "Wiki" }, "different fields: both");
  assert.equal(joinRepos(base, [{ ...notes, label: "Mine" }, work], [renamed, work])[0].label, "Mine");
  // Where a vault is goes as one: never the owner from one tab with the repo from the other.
  const other = joinRepos(base, [{ ...notes, repo: "mine" }, work], [{ ...notes, owner: "org", branch: "dev", label: "L" }, work])[0];
  assert.deepEqual(other, { ...notes, repo: "mine", label: "L" });
  // An older entry without a branch, tidied by the form, hasn't moved.
  const { branch, ...old } = { ...notes, folder: "Wiki/" };
  assert.equal(joinRepos([old], [{ ...notes, folder: "Wiki", label: "L" }], [{ ...old, repo: "elsewhere" }])[0].repo, "elsewhere");
  assert.deepEqual(joinRepos(base, base, [null, "x", {}, notes, work]), base, "what isn't a vault is left out");
  assert.equal(joinRepos(base, base, structuredClone(base))[0], notes, "an unchanged vault stays the same object");
  // Added in both tabs: the same repo once, another one with the same id under an id of its own.
  const mine = { ...diary, id: "x", local: undefined, owner: "O", repo: "X", branch: "main", label: "Mine" };
  assert.deepEqual(joinRepos([], [mine], [{ ...mine, id: "x-2", owner: "o", repo: "x", label: "Theirs" }]).map((r) => [r.id, r.label]), [["x-2", "Mine"]]);
  assert.deepEqual(joinRepos([], [mine], [{ ...mine, owner: "someone" }]).map((r) => [r.id, r.owner]), [["x", "someone"], ["x-2", "O"]]);
});

test("a vault's entry is the same with its fields in another order, or an empty one missing", () => {
  assert(sameRepo({ id: "a", inbox: "", vault: false }, { vault: false, id: "a" }));
  assert(!sameRepo({ id: "a", vault: true }, { id: "a" }));
});

test("a repo's task fields are kept on the device by owner and repo, until its vault is removed", () => {
  const m = new Map(), s = { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, structuredClone(v)) };
  const notes = { id: "a", owner: "Org", repo: "Notes" }, work = { id: "b", owner: "org", repo: "work" }, fields = { folder: "Jobs" };
  assert.equal(keptTaskFields(notes, s), undefined, "never read");
  keepTaskFields(notes, fields, s);
  keepTaskFields(work, null, s);
  assert.deepEqual(keptTaskFields({ ...notes, id: "other", owner: "org" }, s), fields);
  assert.equal(keptTaskFields(work, s), null, "read, and it has none of its own");
  assert.equal(keptTaskFields({ ...notes, repo: "moved" }, s), undefined, "another repo under the same id");
  pruneTaskFields([work, { id: "c", local: "browser" }], s);
  assert.deepEqual(m.get("taskFields"), { "org/work": null });
  for (const bad of ["x", 3, [1]]) { m.set("taskFields", bad); assert.equal(keptTaskFields(notes, s), undefined); }
});

test("a clone opened without its marker's folder gets it, and what the person set stays", () => {
  const old = { id: "a", local: "folder", label: "Mine", folder: "", home: "", inbox: "Wiki/Notes/Me.md", notes: "Wiki", template: "", vault: false };
  const own = { folder: "Wiki", home: "Home.md", inbox: "Notes/Inbox.md", notes: "Notes", template: "Templates/Note.md", vault: true };
  const files = ["README.md", "Wiki/Home.md", "Wiki/Notes/Me.md", "Pictures/a.png"];
  assert.deepEqual(withOwnFolder(old, own, { files }), { outside: [],
    repo: { ...old, folder: "Wiki", home: "Home.md", inbox: "Notes/Me.md", notes: "", template: "Templates/Note.md", vault: true } });
  // Pages or drafts outside the folder would be out of reach: the vault stays as it is, and they're named.
  assert.deepEqual(withOwnFolder({ ...old, attachments: "Pictures" }, own, { files, keys: ["draft:a:README.md", "draft:a:Wiki/Home.md", "draft:ab:README.md", "folds:a:README.md"] }),
    { repo: null, outside: ["Pictures", "README.md"] });
  assert.equal(withOwnFolder({ ...old, home: "Gone.md" }, own, { files }).repo.home, "Gone.md", "a page that isn't there keeps nobody waiting");
  // Nothing to correct: it has a folder, or the marker names none.
  for (const [r, o] of [[{ ...old, folder: "Wiki" }, own], [old, { ...own, folder: "" }], [old, null]]) assert.deepEqual(withOwnFolder(r, o), { repo: null, outside: [] });
});

test("what is kept by a note's path follows it into the vault's folder, and no draft is lost", () => {
  const draft = (id, at) => ({ id, text: id, sha: "s", at });
  const kept = () => new Map(Object.entries({
    "draft:a:Wiki/T.md": draft("old", 1), "draft:a:T.md": draft("new", 2), "draft:a:Wiki/U.md": draft("u", 1), "draft:ab:Wiki/T.md": draft("other", 1),
    "folds:a:Wiki/T.md": ["Top"], "baseTab:a:Wiki/T.md#base1": 2, recent: [{ repo: "a", path: "Wiki/T.md" }, { repo: "b", path: "Wiki/T.md" }, null],
  }));
  const over = (m, set = (k, v) => (m.set(k, structuredClone(v)), true)) => ({ get: (k) => m.get(k) ?? null, set, remove: (k) => void m.delete(k) });
  const m = kept();
  moveIntoFolder("a", "Wiki", { s: over(m), keys: [...m.keys()] });
  assert.deepEqual(readDrafts(m.get("draft:a:T.md")).map((d) => d.id), ["new", "old"], "both drafts stay, the newest first");
  assert.deepEqual([...m.keys()].sort(), ["baseTab:a:T.md#base1", "draft:a:T.md", "draft:a:U.md", "draft:ab:Wiki/T.md", "folds:a:T.md", "recent"]);
  assert.deepEqual(m.get("recent"), [{ repo: "a", path: "T.md" }, { repo: "b", path: "Wiki/T.md" }, null]);
  const some = kept();
  moveIntoFolder("a", "Wiki", { s: over(some), keys: [...some.keys()], moves: (p) => p === "Wiki/U.md" });
  assert(some.has("draft:a:U.md") && some.has("draft:a:Wiki/T.md"), "only the paths asked for move");
  const full = kept();
  moveIntoFolder("a", "Wiki", { s: over(full, () => false), keys: [...full.keys()] });
  assert.deepEqual(full, kept(), "with no room, everything stays where it was");
});
