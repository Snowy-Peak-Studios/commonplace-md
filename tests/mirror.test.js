import { test } from "node:test";
import assert from "node:assert/strict";
import { blobSha, isGarbled, GitHubError } from "../src/github.js";
import { FolderFiles } from "../src/local.js";
import { plan, keptAtOnce, unreachable, mergeWaiting, Mirror, UnsentError, eachAtMost, keptShas, changedList, HASH_AT_ONCE } from "../src/mirror.js";

const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);

test("plan: what to download, keep, remove and adopt", () => {
  const remote = new Map([
    ["Wiki/Same.md", { sha: "a1" }], // the copy has GitHub's version
    ["Wiki/Clone.md", { sha: "c1" }], // a clone's file, the same as GitHub's, no base yet
    ["Wiki/Stale.md", { sha: "s2" }], // GitHub moved on, unchanged here
    ["Wiki/Edited.md", { sha: "e1" }], // changed here since its base
    ["Wiki/Both.md", { sha: "b2" }], // changed here and on GitHub
    ["Wiki/Unknown.md", { sha: "u1" }], // a clone's file that differs, no base: can't tell, so it's kept
    ["Wiki/New on GitHub.md", { sha: "n1", size: 10 }],
    ["Wiki/pic.png", { sha: "p1", size: 10 }], // images wait until they're opened
  ]);
  const local = new Map([
    ["Wiki/Same.md", "a1"], ["Wiki/Clone.md", "c1"], ["Wiki/Stale.md", "s1"], ["Wiki/Edited.md", "e2"],
    ["Wiki/Both.md", "b3"], ["Wiki/Unknown.md", "u0"],
    ["Wiki/Gone.md", "g1"], // removed from GitHub, unchanged here
    ["Wiki/Gone but edited.md", "h2"], // removed from GitHub, changed here
    ["Wiki/New here.md", "x1"], // made here
  ]);
  const bases = new Map([
    ["Wiki/Same.md", "a1"], ["Wiki/Stale.md", "s1"], ["Wiki/Edited.md", "e1"], ["Wiki/Both.md", "b1"],
    ["Wiki/Gone.md", "g1"], ["Wiki/Gone but edited.md", "h1"],
  ]);
  const p = plan(remote, local, bases);
  assert.deepEqual(p.download.sort(), ["Wiki/New on GitHub.md", "Wiki/Stale.md"]);
  assert.deepEqual(p.remove, ["Wiki/Gone.md"]);
  assert.deepEqual([...p.adopt], [["Wiki/Clone.md", "c1"]]);
  assert.deepEqual([...p.changed].sort(), ["Wiki/Both.md", "Wiki/Edited.md", "Wiki/Gone but edited.md", "Wiki/New here.md", "Wiki/Unknown.md"]);
  // The app sees the copy's sha for what changed here, GitHub's for the rest.
  assert.equal(p.shas.get("Wiki/Edited.md"), "e2");
  assert.equal(p.shas.get("Wiki/Stale.md"), "s2");
  assert.equal(p.shas.get("Wiki/pic.png"), "p1");
  assert.equal(p.shas.has("Wiki/Gone.md"), false);
});

test("text files are kept at once, images and big files once opened; no connection is told apart", () => {
  assert.equal(keptAtOnce({ path: "a.md", size: 10 }), true);
  assert.equal(keptAtOnce({ path: "a.csv" }), true);
  assert.equal(keptAtOnce({ path: "a.png", size: 10 }), false);
  assert.equal(keptAtOnce({ path: "a.pdf", size: 10 }), false);
  assert.equal(keptAtOnce({ path: "big.md", size: 5_000_000 }), false);
  assert.equal(unreachable(new GitHubError(0, "offline")), true);
  assert.equal(unreachable(new GitHubError(503, "down")), true);
  assert.equal(unreachable(new GitHubError(404, "nope")), false);
});

// ---- the copy, with a fake GitHub and files in memory ----

function memoryFiles(start = {}) {
  const files = new Map(Object.entries(start).map(([p, t]) => [p, { bytes: enc(t), mtime: 1 }]));
  let clock = 1;
  return {
    files,
    async list(withDots, under = "") {
      return [...files].filter(([p]) => p.startsWith(under))
        .map(([path, f]) => ({ path, size: f.bytes.length, mtime: f.mtime, bytes: async () => f.bytes }));
    },
    async read(path) {
      if (!files.has(path)) throw new GitHubError(404, "missing");
      return files.get(path).bytes;
    },
    async write(path, bytes) { files.set(path, { bytes, mtime: ++clock }); },
    async remove(path) { files.delete(path); },
    edit(path, text) { files.set(path, { bytes: enc(text), mtime: ++clock }); },
  };
}

async function fakeGitHub(start) {
  const gh = {
    online: true,
    files: new Map(),
    calls: [],
    async set(path, text) { this.files.set(path, { text, sha: await blobSha(text) }); },
    check() { if (!this.online) throw new GitHubError(0, "Can't reach GitHub."); },
    async tree() {
      this.check();
      return { tree: [...this.files].map(([path, f]) => ({ path, type: "blob", sha: f.sha, size: f.text.length })), truncated: false };
    },
    async readText(r, path) {
      this.check();
      this.calls.push(`readText ${path}`);
      const f = this.files.get(path);
      if (!f) throw new GitHubError(404, "Not Found");
      return { text: f.text, sha: f.sha };
    },
    async readBlob(r, sha) {
      this.check();
      const f = [...this.files.values()].find((x) => x.sha === sha);
      return new Blob([f.text]);
    },
    async graphql(query) {
      this.check();
      const repository = {};
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "(\w+)"\)/g)) {
        const f = [...this.files.values()].find((x) => x.sha === oid);
        repository[name] = { text: f.text, isBinary: false };
      }
      return { repository };
    },
    async writeText(r, path, text, sha) {
      this.check();
      const f = this.files.get(path);
      if (f && f.sha !== sha) throw new GitHubError(409, "conflict");
      await this.set(path, text);
      return { sha: this.files.get(path).sha, commit: "c", parent: "p" };
    },
  };
  for (const [p, t] of Object.entries(start)) await gh.set(p, t);
  return gh;
}

function mirrorWith(mem) {
  const m = new Mirror();
  m.files = async (r) => { m.state(r).files = mem; return mem; };
  m.saveBases = async () => {};
  m.state({ id: "notes" }).bases = new Map();
  return m;
}

const repo = { id: "notes", owner: "o", repo: "notes", branch: "main", folder: "Wiki" };

test("the copy follows GitHub, and opens with no connection", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/A.md": "a\n", "README.md": "outside the folder" });
  const mem = memoryFiles();
  const m = mirrorWith(mem);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.deepEqual([...mem.files.keys()].sort(), ["Wiki/A.md", "Wiki/Home.md"]);
  // GitHub moves on: the next open downloads only that file, and drops the one removed there.
  await gh.set("Wiki/A.md", "a, changed\n");
  gh.files.delete("Wiki/Home.md");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "a, changed\n");
  assert.equal(mem.files.has("Wiki/Home.md"), false);
  // No connection: the copy's own tree, and its text.
  gh.online = false;
  const t = await m.tree(gh, repo, "main");
  assert.equal(t.offline, true);
  assert.deepEqual(t.tree.map((e) => e.path), ["Wiki/A.md"]);
  assert.equal((await m.readText(gh, repo, "Wiki/A.md")).text, "a, changed\n");
});

test("a file changed on the disk is shown as it is and never overwritten", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n" });
  const mem = memoryFiles();
  const m = mirrorWith(mem);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  const base = gh.files.get("Wiki/Home.md").sha;
  mem.edit("Wiki/Home.md", "home, edited by an agent\n");
  await gh.set("Wiki/Home.md", "home, changed on GitHub\n");
  const t = await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.ok(t.changed.has("Wiki/Home.md"));
  assert.equal(dec(mem.files.get("Wiki/Home.md").bytes), "home, edited by an agent\n");
  // Disk revisions identify the bytes read; remote upload bases are tracked separately.
  assert.deepEqual(await m.readText(gh, repo, "Wiki/Home.md"), { text: "home, edited by an agent\n", sha: await blobSha("home, edited by an agent\n") });
  // The merge view asks GitHub itself.
  assert.equal((await m.readText(gh, repo, "Wiki/Home.md", { fresh: true })).text, "home, changed on GitHub\n");
});

test("a save goes to GitHub, then into the copy", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n" });
  const mem = memoryFiles();
  const m = mirrorWith(mem);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  const { text, sha } = await m.readText(gh, repo, "Wiki/Home.md");
  assert.equal(gh.calls.length, 0, "a file the copy has as GitHub does is read from the copy");
  const res = await m.writeText(gh, repo, "Wiki/Home.md", `${text}more\n`, sha, "Edit");
  assert.equal(dec(mem.files.get("Wiki/Home.md").bytes), "home\nmore\n");
  assert.equal(m.state(repo).bases.get("Wiki/Home.md"), res.sha);
  // A file outside the vault's folder can't wait in the copy: offline, its save fails as before.
  gh.online = false;
  await assert.rejects(m.writeText(gh, repo, "README.md", "x", null, "Edit"), (e) => unreachable(e));
});

test("an image upload keeps exact bytes in the mirror and reports an offline error without queuing a file", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  const bytes = new Uint8Array([0, 100, 128, 255]);
  const path = "Wiki/Attachments/test.png";
  gh.writeBytes = async (r, receivedPath, received, message) => {
    gh.check();
    assert.equal(receivedPath, path);
    assert.equal(message, "Add image");
    assert.deepEqual(received, bytes);
    return { sha: await blobSha(bytes), commit: "image-commit" };
  };
  const saved = await m.writeBytes(gh, repo, path, bytes, "Add image");
  assert.equal(saved.commit, "image-commit");
  assert.deepEqual(mem.files.get(path).bytes, bytes);
  gh.online = false;
  assert.deepEqual(new Uint8Array(await (await m.readBlob(gh, repo, saved.sha)).arrayBuffer()), bytes);
  await assert.rejects(m.writeBytes(gh, repo, "Wiki/failed.png", bytes, "Add image"), (e) => unreachable(e));
  assert.equal(m.state(repo).pending.size, 0);
  assert.equal(mem.files.has("Wiki/failed.png"), false);
});

async function synced(start, local = {}) {
  const gh = await fakeGitHub(start);
  const mem = memoryFiles(local);
  const m = mirrorWith(mem);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  return { gh, mem, m };
}

test("offline, a save waits in the copy and is uploaded when GitHub is back, the oldest first", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n", "Wiki/A.md": "a\n" });
  const commits = [];
  const write = gh.writeText.bind(gh);
  gh.writeText = async (...args) => { const res = await write(...args); commits.push(`${args[1]}: ${args[4]}`); return res; };
  gh.online = false;
  const home = await m.readText(gh, repo, "Wiki/Home.md");
  const res = await m.writeText(gh, repo, "Wiki/Home.md", "home, offline\n", home.sha, "Edit Home");
  assert.equal(res.waiting, true);
  assert.equal(dec(mem.files.get("Wiki/Home.md").bytes), "home, offline\n");
  // Saved twice offline: still one waiting save, based on GitHub's version it started from.
  const again = await m.readText(gh, repo, "Wiki/Home.md");
  assert.equal(again.text, "home, offline\n");
  await m.writeText(gh, repo, "Wiki/Home.md", "home, offline twice\n", again.sha, "Edit Home again");
  await m.writeText(gh, repo, "Wiki/Notes/New.md", "made offline\n", null, "Add New");
  assert.equal(m.status(repo, "Wiki/Home.md"), "waiting");
  assert.deepEqual((await m.waitingList(repo)).map((w) => w.path), ["Wiki/Home.md", "Wiki/Notes/New.md"]);
  // Still offline: nothing goes, nothing is lost.
  assert.deepEqual(await m.flush(repo), { uploaded: 0, waiting: 2 });
  gh.online = true;
  assert.deepEqual(await m.flush(repo), { uploaded: 2, waiting: 0 });
  assert.deepEqual(commits, ["Wiki/Home.md: Edit Home; Edit Home again", "Wiki/Notes/New.md: Add New"]);
  assert.equal(gh.files.get("Wiki/Home.md").text, "home, offline twice\n");
  assert.equal(gh.files.get("Wiki/Notes/New.md").text, "made offline\n");
  assert.equal(m.status(repo, "Wiki/Home.md"), "");
});

test("a waiting save whose note changed on GitHub keeps waiting, and the person picks", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  gh.online = false;
  const home = await m.readText(gh, repo, "Wiki/Home.md");
  const waits = await m.writeText(gh, repo, "Wiki/Home.md", "mine\n", home.sha, "Edit");
  gh.online = true;
  await gh.set("Wiki/Home.md", "theirs\n");
  // The next open: the copy keeps the waiting save, and GitHub refuses the upload.
  const t = await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.ok(t.changed.has("Wiki/Home.md"));
  assert.equal(m.status(repo, "Wiki/Home.md"), "conflict");
  assert.equal(dec(mem.files.get("Wiki/Home.md").bytes), "mine\n");
  assert.equal(gh.files.get("Wiki/Home.md").text, "theirs\n");
  // The merge view: GitHub's own version, then the person saves over it (the app saves with GitHub's sha, and says which version was open).
  const latest = await m.readText(gh, repo, "Wiki/Home.md", { fresh: true });
  await m.writeText(gh, repo, "Wiki/Home.md", "mine and theirs\n", latest.sha, "Edit", waits.sha);
  assert.equal(m.status(repo, "Wiki/Home.md"), "");
  assert.equal(dec(mem.files.get("Wiki/Home.md").bytes), "mine and theirs\n");
});

test("taking GitHub's version settles a waiting save", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/Home.md", "mine\n", gh.files.get("Wiki/Home.md").sha, "Edit");
  gh.online = true;
  await gh.set("Wiki/Home.md", "theirs\n");
  await m.flush(repo);
  assert.equal(m.status(repo, "Wiki/Home.md"), "conflict");
  const latest = await m.readText(gh, repo, "Wiki/Home.md", { fresh: true });
  await m.settle(repo, "Wiki/Home.md", latest.text, latest.sha);
  assert.equal(m.status(repo, "Wiki/Home.md"), "");
  assert.equal(dec(mem.files.get("Wiki/Home.md").bytes), "theirs\n");
});

test("a waiting save whose note was deleted on GitHub can be saved as a new note", async () => {
  const { gh, m } = await synced({ "Wiki/Home.md": "home\n", "Wiki/Old.md": "old\n" });
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/Old.md", "old, edited\n", gh.files.get("Wiki/Old.md").sha, "Edit");
  gh.online = true;
  gh.files.delete("Wiki/Old.md");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(m.status(repo, "Wiki/Old.md"), "gone");
  assert.equal(gh.files.has("Wiki/Old.md"), false);
  await m.recreate(repo, "Wiki/Old.md");
  assert.equal(gh.files.get("Wiki/Old.md").text, "old, edited\n");
  assert.equal(m.status(repo, "Wiki/Old.md"), "");
});

test("a file changed by another tool is uploaded only when asked", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  mem.edit("Wiki/Home.md", "home, by an agent\n");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(m.status(repo, "Wiki/Home.md"), "changed");
  assert.equal(gh.files.get("Wiki/Home.md").text, "home\n", "never uploaded by itself");
  await m.upload(repo, "Wiki/Home.md", "Upload Home");
  assert.equal(gh.files.get("Wiki/Home.md").text, "home, by an agent\n");
  assert.equal(m.status(repo, "Wiki/Home.md"), "");
});

test("a clone's files are used as they are: nothing downloaded that's the same", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/B.md": "b\n" });
  const mem = memoryFiles({ "Wiki/Home.md": "home\n", "Wiki/B.md": "b, not pulled yet\n" });
  const m = mirrorWith(mem);
  const t = await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.deepEqual([...t.changed], ["Wiki/B.md"]);
  assert.equal(dec(mem.files.get("Wiki/B.md").bytes), "b, not pulled yet\n");
  assert.equal(m.state(repo).bases.get("Wiki/Home.md"), gh.files.get("Wiki/Home.md").sha);
  // Search inside notes looks in the copy once it's up to date.
  assert.deepEqual((await m.searchCode(gh, repo, "PULLED")).items, [{ path: "Wiki/B.md" }]);
});

test("read-only overview reads never sync, remove, keep or flush a source copy", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n", "Wiki/Old.md": "old\n" });
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/Home.md", "waiting edit\n", gh.files.get("Wiki/Home.md").sha, "Edit");
  gh.online = true;
  gh.files.delete("Wiki/Old.md");
  await gh.set("Wiki/New.md", "new\n");
  m.sync = () => { throw Error("overview started sync"); };
  m.flush = () => { throw Error("overview started an upload"); };
  m.keep = () => { throw Error("overview wrote a copy"); };
  const t = await m.tree(gh, repo, "main", { readOnly: true });
  assert(t.tree.some(e => e.path === "Wiki/New.md"));
  assert.equal((await m.readText(gh, repo, "Wiki/Home.md", { readOnly: true })).text, "waiting edit\n");
  assert.equal((await m.readText(gh, repo, "Wiki/New.md", { readOnly: true })).text, "new\n");
  assert(mem.files.has("Wiki/Old.md"), "read-only scan never removes source files");
  assert(!mem.files.has("Wiki/New.md"), "read-only scan never downloads into the source");
  assert.equal(gh.files.get("Wiki/Home.md").text, "home\n", "pending source edit is not uploaded");
});

test("the copy's shas are kept between sessions: a later open hashes only what changed", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" });
  const mem = memoryFiles();
  const kept = new Map(); // what the device keeps between sessions
  const session = () => {
    const m = mirrorWith(mem);
    m.readShas = async (r) => kept.get(r.id) ?? null;
    m.saveShas = async (r, shas) => { kept.set(r.id, shas); };
    return m;
  };
  const first = session();
  await first.tree(gh, repo, "main");
  await first.state(repo).syncing;
  // The download filled the copy; this session's next open reads them once and keeps their shas.
  await first.tree(gh, repo, "main");
  assert.equal(first.state(repo).lastLoad.hashed, 3);
  // A new session (a new Mirror): nothing is read again.
  const second = session();
  await second.tree(gh, repo, "main");
  assert.deepEqual(second.state(repo).lastLoad, { files: 3, hashed: 0 });
  assert.deepEqual([...second.state(repo).local.keys()].sort(), ["Wiki/A.md", "Wiki/B.md", "Wiki/Home.md"]);
  // A file changed on the disk is read again, alone; a removed one leaves the kept list.
  mem.edit("Wiki/A.md", "a, edited here\n");
  mem.files.delete("Wiki/B.md");
  const third = session();
  const t = await third.tree(gh, repo, "main");
  assert.deepEqual(third.state(repo).lastLoad, { files: 2, hashed: 1 });
  assert.equal(Object.keys(kept.get(repo.id)).length, 2);
  assert.deepEqual([...t.changed], ["Wiki/A.md"], "the edit still shows as a change here");
});

test("eachAtMost runs every item, never more than n at once; keptShas drops what's gone", async () => {
  let running = 0, most = 0;
  const seen = [];
  await eachAtMost([...Array(20).keys()], 3, async (i) => {
    running++; most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 1));
    seen.push(i); running--;
  });
  assert.equal(seen.length, 20);
  assert.equal(most, 3);
  await eachAtMost([], 3, async () => { throw new Error("never"); });
  assert.ok(HASH_AT_ONCE > 1 && HASH_AT_ONCE <= 16);
  assert.deepEqual([...keptShas(new Map([["a|1|2", "x"], ["b|1|2", "y"]]), new Set(["b|1|2"]))], [["b|1|2", "y"]]);
});


test("offline save refuses external edits, deletion and new-file collisions without queue changes", async () => {
  for (const action of ["edit", "delete", "create"]) {
    const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
    gh.online = false;
    const path = action === "create" ? "Wiki/New.md" : "Wiki/Home.md";
    const opened = action === "create" ? { sha: null } : await m.readText(gh, repo, path);
    if (action === "delete") await mem.remove(path); else mem.edit(path, "external\n");
    const before = mem.files.get(path)?.bytes;
    const bases = [...m.state(repo).bases], pending = [...m.state(repo).pending];
    await assert.rejects(m.writeText(gh, repo, path, "mine\n", opened.sha, "Edit"), e => e.isConflict);
    assert.deepEqual(mem.files.get(path)?.bytes, before);
    assert.deepEqual([...m.state(repo).bases], bases);
    assert.deepEqual([...m.state(repo).pending], pending);
  }
});

test("offline save supports an agent-edited copy opened before editing and repeated saves", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  mem.edit("Wiki/Home.md", "agent\n");
  gh.online = false;
  await m.tree(gh, repo, "main");
  const opened = await m.readText(gh, repo, "Wiki/Home.md");
  assert.equal(opened.text, "agent\n");
  await m.writeText(gh, repo, "Wiki/Home.md", "mine\n", opened.sha, "Edit");
  const again = await m.readText(gh, repo, "Wiki/Home.md");
  await m.writeText(gh, repo, "Wiki/Home.md", "mine twice\n", again.sha, "Edit again");
  assert.equal(dec(await mem.read("Wiki/Home.md")), "mine twice\n");
});

test("offline batch checks every local file before writing any", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  gh.online = false;
  gh.commitFiles = async () => { throw new GitHubError(0, "offline"); };
  mem.edit("Wiki/Collision.md", "external\n");
  await assert.rejects(m.commitFiles(gh, repo, [
    { path: "Wiki/New.md", text: "new\n" }, { path: "Wiki/Collision.md", text: "mine\n" },
  ], "Add"), e => e.isConflict);
  assert.equal(mem.files.has("Wiki/New.md"), false);
  assert.equal(dec(await mem.read("Wiki/Collision.md")), "external\n");
  assert.equal(m.state(repo).pending.size, 0);
});


test("background readOnly reads cannot authorize an older offline editor revision", async () => {
  const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
  gh.online = false;
  const a = await m.readText(gh, repo, "Wiki/Home.md");
  mem.edit("Wiki/Home.md", "agent\n");
  const b = await m.readText(gh, repo, "Wiki/Home.md", { readOnly: true });
  assert.notEqual(a.sha, b.sha);
  await assert.rejects(m.writeText(gh, repo, "Wiki/Home.md", "stale draft\n", a.sha, "Edit"), e => e.isConflict);
  assert.equal(dec(await mem.read("Wiki/Home.md")), "agent\n");
  assert.equal(m.state(repo).pending.size, 0);
});

test("local revision tokens translate to remote bases for online saves and queued uploads", async () => {
  for (const offline of [false, true]) {
    const { gh, mem, m } = await synced({ "Wiki/Home.md": "home\n" });
    const base = gh.files.get("Wiki/Home.md").sha;
    mem.edit("Wiki/Home.md", "agent\n");
    await m.tree(gh, repo, "main"); await m.state(repo).syncing;
    const opened = await m.readText(gh, repo, "Wiki/Home.md", { readOnly: true });
    assert.equal(opened.sha, await blobSha("agent\n"));
    gh.online = !offline;
    await m.writeText(gh, repo, "Wiki/Home.md", "edited agent version\n", opened.sha, "Edit");
    if (offline) {
      assert.equal(m.state(repo).pending.get("Wiki/Home.md").base, base);
      gh.online = true; await m.flush(repo);
    }
    assert.equal(gh.files.get("Wiki/Home.md").text, "edited agent version\n");
  }
});

test("online saves still work when local storage is unavailable", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n" });
  const m = new Mirror(gh);
  m.files = async () => null;
  const opened = await m.readText(gh, repo, "Wiki/Home.md");
  assert.equal(m.state(repo).bases, null);
  await m.writeText(gh, repo, "Wiki/Home.md", "saved\n", opened.sha, "Edit");
  assert.equal(gh.files.get("Wiki/Home.md").text, "saved\n");
});

// ---- the app closes while the copy is being downloaded ----

/** Sessions over the same files and the same kept record, as on a real device. */
function device(mem) {
  let record = null, arriving = null;
  return {
    get arriving() { return arriving; },
    session() {
      const m = new Mirror();
      m.files = async (r) => { m.state(r).files = mem; return mem; };
      m.readRecord = async () => structuredClone(record);
      m.changeRecord = async (r, change) => { record = structuredClone(change(structuredClone(record))); };
      m.readArriving = async () => structuredClone(arriving);
      m.changeArriving = async (r, change) => { arriving = structuredClone(changedList(arriving, change)); };
      return m;
    },
    /** A session that closes for good after `writes` files: later writes and records never happen. */
    async closedAfter(gh, writes) {
      const m = this.session(), write = mem.write;
      let left = writes, closed;
      const gone = new Promise((resolve) => { closed = resolve; });
      mem.write = async (path, bytes) => {
        if (left-- > 0) return write(path, bytes);
        closed();
        return new Promise(() => {});
      };
      await m.tree(gh, repo, "main");
      await gone;
      mem.write = write;
    },
  };
}

test("closing during a first download leaves no note marked as changed, offline or after GitHub moves on", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/B.md": "b1\n", "Wiki/C.md": "c1\n" });
  const mem = memoryFiles(), dev = device(mem);
  await dev.closedAfter(gh, 2);
  assert.equal(mem.files.size, 2, "the app closed part of the way");
  gh.online = false;
  const offline = await dev.session().tree(gh, repo, "main");
  assert.deepEqual([...offline.changed], [], "opened offline, the notes that arrived are GitHub's");
  gh.online = true;
  for (const n of ["A", "B", "C"]) await gh.set(`Wiki/${n}.md`, `${n} 2\n`);
  const m = dev.session(), t = await m.tree(gh, repo, "main");
  assert.deepEqual([...t.changed], []);
  await m.state(repo).syncing;
  assert.deepEqual([...mem.files].map(([p, f]) => [p, dec(f.bytes)]).sort(), [["Wiki/A.md", "A 2\n"], ["Wiki/B.md", "B 2\n"], ["Wiki/C.md", "C 2\n"]]);
  assert.deepEqual(dev.arriving, {}, "nothing is left to arrive after a full download");
});

test("closing during an update, twice, keeps every note's GitHub version known", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/B.md": "b1\n", "Wiki/C.md": "c1\n" });
  const mem = memoryFiles(), dev = device(mem), first = dev.session();
  await first.tree(gh, repo, "main");
  await first.state(repo).syncing;
  for (const n of ["A", "B", "C"]) await gh.set(`Wiki/${n}.md`, `${n} 2\n`);
  await dev.closedAfter(gh, 1);
  for (const n of ["A", "B", "C"]) await gh.set(`Wiki/${n}.md`, `${n} 3\n`);
  await dev.closedAfter(gh, 1);
  for (const n of ["A", "B", "C"]) await gh.set(`Wiki/${n}.md`, `${n} 4\n`);
  const m = dev.session(), t = await m.tree(gh, repo, "main");
  assert.deepEqual([...t.changed], []);
  await m.state(repo).syncing;
  assert.deepEqual([...mem.files.values()].map((f) => dec(f.bytes)).sort(), ["A 4\n", "B 4\n", "C 4\n"]);
});

test("a note edited here after an unfinished download is still shown as changed and never overwritten", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/B.md": "b1\n" });
  const mem = memoryFiles(), dev = device(mem);
  await dev.closedAfter(gh, 1);
  const [arrived] = [...mem.files.keys()];
  mem.edit(arrived, "edited by an agent\n");
  mem.edit("Wiki/New.md", "made here\n");
  for (const n of ["A", "B"]) await gh.set(`Wiki/${n}.md`, `${n} 2\n`);
  const m = dev.session(), t = await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.deepEqual([...t.changed].sort(), [arrived, "Wiki/New.md"].sort());
  assert.equal(dec(mem.files.get(arrived).bytes), "edited by an agent\n");
  assert.equal(dec(mem.files.get("Wiki/New.md").bytes), "made here\n");
});

test("a note or image kept when it's opened is known as GitHub's in the next session", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/pic.png": "png1" });
  const mem = memoryFiles(), dev = device(mem), m = dev.session();
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await m.readBlobText(gh, repo, gh.files.get("Wiki/pic.png").sha);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(mem.files.has("Wiki/pic.png"));
  await gh.set("Wiki/pic.png", "png2");
  const t = await dev.session().tree(gh, repo, "main");
  assert.deepEqual([...t.changed], []);
});

test("a save made while an opened note is being kept is never overwritten by GitHub's older text", async () => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (const kind of ["waiting", "saved"]) for (const after of [0, 2, 5, 9, 14, 25]) {
    const mem = memoryFiles({ "Wiki/A.md": "v1" }), write = mem.write, m = device(mem).session();
    mem.write = async (path, bytes) => { await pause(12); return write(path, bytes); };
    m.changeArriving = m.changeRecord = () => pause(8);
    const [v1, v2, mine] = await Promise.all(["v1", "v2", "mine"].map(blobSha)), st = m.state(repo);
    Object.assign(st, { files: mem, bases: new Map([["Wiki/A.md", v1]]), local: new Map([["Wiki/A.md", v1]]) });
    const keeping = m.keep(repo, mem, "Wiki/A.md", v2, enc("v2"));
    await pause(after);
    const save = await (kind === "waiting" ? m.wait(repo, mem, "Wiki/A.md", "mine", v1, "Edit", v1) : m.written(repo, "Wiki/A.md", "mine", mine)).then(() => "ok", (e) => e.status);
    await keeping;
    if (save === "ok" && st.local.get("Wiki/A.md") === mine) assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "mine", `${kind}, ${after} ms after`);
    if (st.pending.has("Wiki/A.md")) assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "mine", `what waits to upload is the person's text (${after} ms after)`);
  }
});

test("a second tab that only opens a picture doesn't undo what another tab noted", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/pic.png": "png1" });
  const mem = memoryFiles(), dev = device(mem), idle = dev.session();
  await idle.tree(gh, repo, "main");
  await idle.state(repo).syncing;
  await gh.set("Wiki/A.md", "a2\n");
  const busy = dev.session();
  await busy.tree(gh, repo, "main");
  await busy.state(repo).syncing;
  await idle.readBlobText(gh, repo, gh.files.get("Wiki/pic.png").sha);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await gh.set("Wiki/A.md", "a3\n");
  const t = await dev.session().tree(gh, repo, "main");
  assert.deepEqual([...t.changed], []);
});

test("an older GitHub version put back on the disk by another tool counts as a change, also after a save", async () => {
  for (const between of [false, true]) {
    const gh = await fakeGitHub({ "Wiki/A.md": "v1\n" });
    const mem = memoryFiles(), dev = device(mem), m = dev.session();
    await m.tree(gh, repo, "main");
    await m.state(repo).syncing;
    await gh.set("Wiki/A.md", "v2\n");
    const { sha } = await m.readText(gh, repo, "Wiki/A.md", { fresh: true });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await m.writeText(gh, repo, "Wiki/A.md", "v3\n", sha, "Edit");
    if (between) { const next = dev.session(); await next.tree(gh, repo, "main"); await next.state(repo).syncing; }
    mem.edit("Wiki/A.md", "v2\n");
    const last = dev.session(), t = await last.tree(gh, repo, "main");
    await last.state(repo).syncing;
    assert.deepEqual([...t.changed], ["Wiki/A.md"]);
    assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "v2\n");
  }
});

test("after an unfinished download, reads that overlap at the start or fail once still know GitHub's notes", async () => {
  for (const kind of ["overlap", "failed"]) {
    const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/B.md": "b1\n" });
    const mem = memoryFiles(), dev = device(mem), list = mem.list;
    await dev.closedAfter(gh, 1);
    for (const n of ["A", "B"]) await gh.set(`Wiki/${n}.md`, `${n} 2\n`);
    const m = dev.session();
    let first = null, calls = 0;
    mem.list = async (...args) => {
      if (calls++ === 0) {
        if (kind === "failed") throw Error("the folder didn't answer");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return list(...args);
    };
    if (kind === "overlap") first = m.tree(gh, repo, "main", { readOnly: true });
    else await m.load(repo, mem).catch(() => {});
    const t = await m.tree(gh, repo, "main");
    assert.deepEqual([...t.changed], [], kind);
    if (first) assert.deepEqual([...(await first).changed], []);
  }
});

test("a file another tool changes while a download runs is never overwritten or removed", async () => {
  // `at`: the step of the download during which the other tool saves; with `reload`, the vault is read again then too.
  for (const reload of [false, true]) for (const at of ["removing", "asking", "last file"]) {
    const said = `${at}, ${reload ? "with" : "without"} a reload`;
    const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/Gone.md": "g1\n", "Wiki/Z.md": "z1\n" });
    const mem = memoryFiles(), m = mirrorWith(mem), { read } = mem, { readBlob } = gh;
    await m.tree(gh, repo, "main");
    await m.state(repo).syncing;
    await gh.set("Wiki/A.md", "a2\n");
    await gh.set("Wiki/Z.md", "z2\n");
    gh.files.delete("Wiki/Gone.md");
    const edited = at === "removing" ? "Wiki/Gone.md" : "Wiki/Z.md";
    let again = null, done = false;
    const edit = async () => {
      if (done) return;
      done = true;
      mem.edit(edited, "edited elsewhere\n");
      if (reload) again = m.tree(gh, repo, "main");
      await new Promise((resolve) => setTimeout(resolve, 5));
    };
    mem.read = async (path) => { if (at === "removing" && path === edited) await edit(); return read(path); };
    gh.graphql = async () => { if (at === "asking") await edit(); throw new GitHubError(500, "no"); }; // so: one by one
    gh.readBlob = async (r, sha) => { if (at === "last file" && sha === gh.files.get("Wiki/Z.md").sha) await edit(); return readBlob.call(gh, r, sha); };
    await m.tree(gh, repo, "main");
    await m.state(repo).syncing;
    await again;
    await m.state(repo).syncing;
    assert.equal(done, true);
    assert.equal(dec(mem.files.get(edited)?.bytes ?? enc("removed")), "edited elsewhere\n", said);
    assert.equal(m.status(repo, edited), "changed", `it's marked: ${said}`);
    assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "a2\n", `the rest still arrives: ${said}`);
    assert.deepEqual([...(await m.tree(gh, repo, "main")).changed], [edited], said);
  }
});

test("a reload while notes arrive doesn't take them for changes made here", async () => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/B.md": "b1\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), list = mem.list;
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await gh.set("Wiki/A.md", "a2\n");
  await gh.set("Wiki/B.md", "b2\n");
  await m.tree(gh, repo, "main");
  const syncing = m.state(repo).syncing;
  mem.list = async (...args) => { const out = await list(...args); await pause(25); return out; }; // listed before they arrive
  const t = await m.tree(gh, repo, "main");
  assert.deepEqual([...t.changed], []);
  await syncing;
  await m.state(repo).syncing;
  assert.equal(dec(mem.files.get("Wiki/B.md").bytes), "b2\n");
});

test("a download that began before a save doesn't bring the older text back", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), { graphql } = gh;
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await gh.set("Wiki/A.md", "a2\n");
  gh.graphql = async (...args) => {
    const answer = await graphql.apply(gh, args);
    const { sha } = gh.files.get("Wiki/A.md");
    await m.writeText(gh, repo, "Wiki/A.md", "a3, saved here\n", sha, "Edit");
    return answer;
  };
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "a3, saved here\n");
  assert.equal(m.status(repo, "Wiki/A.md"), "");
});

test("a save of a note opened earlier doesn't replace another tool's edit that a download came across", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/B.md": "b1\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), { graphql } = gh;
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await gh.set("Wiki/A.md", "a2\n");
  gh.graphql = (...args) => { mem.edit("Wiki/A.md", "edited elsewhere\n"); return graphql.apply(gh, args); };
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(m.status(repo, "Wiki/A.md"), "changed");
  await m.written(repo, "Wiki/A.md", "a3, saved here\n", await blobSha("a3, saved here\n"));
  assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "edited elsewhere\n");
});

test("a download into the old place says nothing about the folder picked meanwhile", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a2\n", "Wiki/B.md": "b2\n" });
  const browser = memoryFiles(), clone = memoryFiles({ "Wiki/A.md": "a1, an older clone\n" });
  const m = mirrorWith(browser), saved = [], { graphql } = gh;
  const place = (mem) => { m.files = async (r) => { m.state(r).files = mem; return mem; }; };
  const move = () => { m.reset(repo); m.state(repo).bases = new Map(); place(clone); };
  m.saveBases = async (r) => { saved.push([...m.state(r).bases.keys()]); };
  let moved = false;
  gh.graphql = async (...args) => { const answer = await graphql.apply(gh, args); if (!moved) { moved = true; move(); } return answer; };
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(m.state(repo).bases.get("Wiki/A.md"), undefined);
  assert.deepEqual(saved.filter((paths) => paths.length), []);
  assert.deepEqual([...(await m.tree(gh, repo, "main")).changed], ["Wiki/A.md"], "a file of unknown age counts as changed here");
  await m.state(repo).syncing;
  assert.equal(dec(clone.files.get("Wiki/A.md").bytes), "a1, an older clone\n");
  // Moved while GitHub's list was on its way: the new place is read, not the old one.
  const again = mirrorWith(memoryFiles()), { tree } = gh;
  const folder = memoryFiles({ "Wiki/A.md": "a1, an older clone\n" });
  gh.tree = async (...args) => {
    const data = await tree.apply(gh, args);
    gh.tree = tree;
    again.reset(repo);
    again.state(repo).bases = new Map();
    again.files = async (r) => { again.state(r).files = folder; return folder; };
    return data;
  };
  assert.deepEqual([...(await again.tree(gh, repo, "main")).changed], ["Wiki/A.md"]);
});

test("notes saved while the vault is read again stay in the copy and in the list", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n" });
  for (const at of ["asking GitHub", "reading the copy"]) {
    await gh.set("Wiki/A.md", "a1\n");
    gh.files.delete("Wiki/New.md");
    const mem = memoryFiles(), m = mirrorWith(mem), { list } = mem, { tree } = gh;
    await m.tree(gh, repo, "main");
    await m.state(repo).syncing;
    const save = async () => {
      await m.writeText(gh, repo, "Wiki/A.md", "a2, saved here\n", gh.files.get("Wiki/A.md").sha, "Edit");
      await m.writeText(gh, repo, "Wiki/New.md", "new\n", null, "New note");
    };
    if (at === "asking GitHub") gh.tree = async (...args) => { const data = await tree.apply(gh, args); gh.tree = tree; await save(); return data; };
    else mem.list = async (...args) => { const out = await list(...args); mem.list = list; await save(); return out; };
    const t = await m.tree(gh, repo, "main");
    await m.state(repo).syncing;
    assert.deepEqual([...t.changed], [], at);
    assert.deepEqual(Object.fromEntries(t.tree.map((e) => [e.path, e.sha])), { "Wiki/A.md": gh.files.get("Wiki/A.md").sha, "Wiki/New.md": gh.files.get("Wiki/New.md").sha }, at);
    assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "a2, saved here\n", at);
    assert.equal(dec(mem.files.get("Wiki/New.md")?.bytes ?? enc("gone")), "new\n", at);
  }
});

test("a note saved again is not removed, and a slow read doesn't bring its older text back", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n", "Wiki/Gone.md": "g1\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), { readText } = gh;
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  // Deleted on GitHub; before the copy drops it, it's saved here as a new note.
  gh.files.delete("Wiki/Gone.md");
  gh.files.delete("Wiki/A.md");
  const { remove } = mem;
  mem.remove = async (path) => { await remove(path); if (path === "Wiki/A.md") await m.writeText(gh, repo, "Wiki/Gone.md", "g2\n", null, "New note"); };
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(dec(mem.files.get("Wiki/Gone.md")?.bytes ?? enc("gone")), "g2\n");
  // GitHub answers a read slowly, and the note is saved before the answer.
  gh.readText = async (...args) => { const old = await readText.apply(gh, args); gh.readText = readText; await m.writeText(gh, repo, "Wiki/Gone.md", "g3\n", old.sha, "Edit"); return old; };
  await m.readText(gh, repo, "Wiki/Gone.md", { fresh: true });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(dec(mem.files.get("Wiki/Gone.md").bytes), "g3\n");
});

test("a save leaves the copy's file alone when it can't be read", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a1\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), { read } = mem;
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  mem.edit("Wiki/A.md", "edited elsewhere\n");
  mem.read = async () => { throw new Error("the file is locked"); };
  await m.writeText(gh, repo, "Wiki/A.md", "a2\n", gh.files.get("Wiki/A.md").sha, "Edit");
  mem.read = read;
  assert.equal(dec(mem.files.get("Wiki/A.md").bytes), "edited elsewhere\n");
});

// ---- a save never replaces what another tool wrote ----

const HOME = "Wiki/Home.md";
const textOf = (mem, path = HOME) => dec(mem.files.get(path).bytes);
const reload = async (gh, m) => { await m.tree(gh, repo, "main"); await m.state(repo).syncing; };

test("a save after a reload keeps another tool's edit in the folder, online and offline", async () => {
  for (const online of [true, false]) {
    const { gh, mem, m } = await synced({ [HOME]: "home\n" });
    const opened = await m.readText(gh, repo, HOME);
    mem.edit(HOME, "edited elsewhere\n");
    await reload(gh, m);
    gh.online = online;
    const saving = m.writeText(gh, repo, HOME, "home, saved here\n", opened.sha, "Edit");
    if (online) await saving;
    else await assert.rejects(saving, (e) => e.status === 409);
    assert.equal(textOf(mem), "edited elsewhere\n");
    assert.equal(m.status(repo, HOME), "changed");
    assert.equal(gh.files.get(HOME).text, online ? "home, saved here\n" : "home\n");
    // Uploading what stayed is checked against the version it came from, so it can't undo the save.
    if (!online) continue;
    await m.upload(repo, HOME, "Upload");
    assert.equal(m.status(repo, HOME), "conflict");
    assert.equal(gh.files.get(HOME).text, "home, saved here\n");
  }
});

test("a new note doesn't replace a file another tool made at the same place", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  mem.edit("Wiki/New.md", "made elsewhere\n");
  await m.writeText(gh, repo, "Wiki/New.md", "made here\n", null, "Add");
  assert.equal(textOf(mem, "Wiki/New.md"), "made elsewhere\n");
  assert.equal(m.status(repo, "Wiki/New.md"), "changed");
});

test("a note combined after an outside edit reaches the file, online and offline", async () => {
  for (const online of [true, false]) {
    const { gh, mem, m } = await synced({ [HOME]: "home\n" });
    mem.edit(HOME, "edited elsewhere\n");
    await gh.set(HOME, "theirs\n");
    await reload(gh, m);
    const opened = await m.readText(gh, repo, HOME); // the other tool's text, as the person sees it
    assert.equal(opened.text, "edited elsewhere\n");
    await assert.rejects(m.writeText(gh, repo, HOME, "mine\n", opened.sha, "Edit"), (e) => e.status === 409);
    const latest = await m.readText(gh, repo, HOME, { fresh: true });
    gh.online = online;
    await m.writeText(gh, repo, HOME, "both\n", latest.sha, "Edit", opened.sha);
    assert.equal(textOf(mem), "both\n");
    if (!online) {
      assert.equal(m.status(repo, HOME), "waiting");
      gh.online = true;
      await m.flush(repo);
    }
    assert.equal(m.status(repo, HOME), "");
    assert.equal(gh.files.get(HOME).text, "both\n", "it's based on the GitHub version it was combined with");
  }
});

test("a combined note doesn't replace an edit the person didn't see", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const opened = await m.readText(gh, repo, HOME);
  mem.edit(HOME, "edited elsewhere\n");
  await gh.set(HOME, "theirs\n");
  await reload(gh, m);
  const latest = await m.readText(gh, repo, HOME, { fresh: true });
  await m.writeText(gh, repo, HOME, "both\n", latest.sha, "Edit", opened.sha);
  assert.equal(textOf(mem), "edited elsewhere\n");
  assert.equal(m.status(repo, HOME), "changed");
});

test("a combined save made offline also fits a file that got GitHub's version meanwhile", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const opened = await m.readText(gh, repo, HOME);
  await gh.set(HOME, "theirs\n");
  await reload(gh, m);
  assert.equal(textOf(mem), "theirs\n");
  gh.online = false;
  await m.writeText(gh, repo, HOME, "both\n", gh.files.get(HOME).sha, "Edit", opened.sha);
  assert.equal(textOf(mem), "both\n");
});

test("taking GitHub's version doesn't replace an edit made after the choice was shown, and says so", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const opened = await m.readText(gh, repo, HOME);
  await gh.set(HOME, "theirs\n");
  const latest = await m.readText(gh, repo, HOME, { fresh: true });
  for (let turn = 0; textOf(mem) !== "theirs\n" && turn < 500; turn++) await new Promise((done) => setTimeout(done, 10)); // that read is kept in the copy
  await m.saveBases(repo);
  mem.edit(HOME, "edited elsewhere\n");
  assert.equal(await m.settle(repo, HOME, latest.text, latest.sha, opened.sha), false);
  assert.equal(textOf(mem), "edited elsewhere\n");
  assert.equal(m.status(repo, HOME), "changed");
  mem.edit(HOME, "home\n"); // the version that was open: replaced as chosen
  assert.equal(await m.settle(repo, HOME, latest.text, latest.sha, opened.sha), true);
  assert.equal(textOf(mem), "theirs\n");
  assert.equal(m.status(repo, HOME), "");
});

test("a waiting save stays when its file can't be read once, and goes with the next upload", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME), { read } = mem;
  gh.online = false;
  await m.writeText(gh, repo, HOME, "mine\n", sha, "Edit");
  gh.online = true;
  mem.read = async () => { throw new Error("the file is locked"); };
  assert.deepEqual(await m.flush(repo), { uploaded: 0, waiting: 1 });
  assert.match((await m.waitingList(repo))[0].error, /can't be read/);
  mem.read = read;
  assert.deepEqual(await m.flush(repo), { uploaded: 1, waiting: 0 });
  assert.equal(gh.files.get(HOME).text, "mine\n");
});

test("a save made while the one before uploads is kept and uploaded after it", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME), { writeText } = gh;
  gh.online = false;
  const first = await m.writeText(gh, repo, HOME, "one\n", sha, "First");
  gh.online = true;
  const sent = [];
  gh.writeText = async function (r, path, text, base, message) {
    const res = await writeText.call(this, r, path, text, base, message);
    sent.push(text);
    if (sent.length === 1) { // on GitHub already, its answer still on the way
      gh.writeText = async () => { throw new GitHubError(0, "offline"); };
      await m.writeText(gh, repo, HOME, "two\n", first.sha, "Second");
      gh.writeText = send;
    }
    return res;
  };
  const send = gh.writeText;
  assert.deepEqual(await m.flush(repo), { uploaded: 2, waiting: 0 });
  assert.deepEqual(sent, ["one\n", "two\n"]);
  const two = await blobSha("two\n");
  assert.equal(m.baseOf(repo, HOME, two), two, "uploaded: a GitHub version of its own");
  assert.equal(textOf(mem), "two\n");
  assert.equal(m.status(repo, HOME), "");
});

test("a file another tool changes during its upload is marked", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME), { writeText } = gh;
  gh.online = false;
  await m.writeText(gh, repo, HOME, "mine\n", sha, "Edit");
  gh.online = true;
  gh.writeText = async (...args) => { mem.edit(HOME, "edited elsewhere\n"); return writeText.apply(gh, args); };
  await m.flush(repo);
  assert.equal(gh.files.get(HOME).text, "mine\n");
  assert.equal(textOf(mem), "edited elsewhere\n");
  assert.equal(m.status(repo, HOME), "changed");
});

test("one file that can't be read leaves the rest of the copy working", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n", "Wiki/A.md": "a\n", "Wiki/Gone.md": "gone\n" });
  const { list, read } = mem, locked = async () => { throw new Error("the file is locked"); };
  for (const p of [HOME, "Wiki/Gone.md"]) mem.edit(p, "edited elsewhere\n");
  mem.list = async (...args) => (await list.apply(mem, args)).map((f) => (f.path === "Wiki/A.md" ? f : { ...f, bytes: locked }));
  mem.read = async (path) => (path === "Wiki/A.md" ? read(path) : locked());
  gh.files.delete("Wiki/Gone.md");
  await gh.set("Wiki/A.md", "a2\n");
  await reload(gh, m);
  assert.equal(m.info(repo).where !== undefined && m.state(repo).files, mem, "the copy is still used");
  assert.equal(textOf(mem, "Wiki/A.md"), "a2\n");
  assert.equal(textOf(mem, "Wiki/Gone.md"), "edited elsewhere\n", "never removed unseen");
  gh.online = false;
  const t = await m.tree(gh, repo, "main");
  assert.ok(t.offline && t.tree.some((e) => e.path === HOME), "still in the list with no connection");
  Object.assign(mem, { list, read });
  gh.online = true;
  await reload(gh, m);
  assert.equal(m.status(repo, HOME), "changed");
  assert.equal(textOf(mem), "edited elsewhere\n");
});

test("a disk that doesn't answer doesn't hold up a save GitHub has", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME), { read } = mem;
  let answer;
  const waits = new Promise((resolve) => { answer = resolve; });
  mem.read = async (path) => { await waits; return read(path); };
  m.diskWait = 20;
  const saved = m.writeText(gh, repo, HOME, "mine\n", sha, "Edit");
  assert.ok(await Promise.race([saved, new Promise((done) => setTimeout(done, 1000, null))]), "the save ends");
  assert.equal(gh.files.get(HOME).text, "mine\n");
  assert.equal((await m.readText(gh, repo, HOME)).text, "mine\n", "read from GitHub, not from the older file");
  answer();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(textOf(mem), "mine\n", "the file follows once the disk answers");
});

test("a note opened while a reload brings a newer version never replaces that version", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { read } = mem;
  let go;
  const slow = new Promise((resolve) => { go = resolve; });
  mem.read = async (path) => { const bytes = await read(path); mem.read = read; await slow; return bytes; };
  const opening = m.readText(gh, repo, HOME);
  await gh.set(HOME, "home, theirs\n");
  await reload(gh, m);
  go();
  const opened = await opening;
  assert.equal(opened.text, "home, theirs\n", "read again: the file moved on meanwhile");
  assert.equal(m.baseOf(repo, HOME, opened.sha), gh.files.get(HOME).sha);
  assert.equal(m.baseOf(repo, HOME, await blobSha("home\n")), await blobSha("home\n"), "the older text isn't based on the newer one");
});

test("a note stays savable when another tool sends the text that is open to GitHub", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  mem.edit(HOME, "agent\n");
  await reload(gh, m);
  const opened = await m.readText(gh, repo, HOME);
  await gh.set(HOME, "agent\n");
  mem.edit(HOME, "agent, again\n");
  await assert.rejects(m.writeText(gh, repo, HOME, "mine\n", opened.sha, "Edit"), (e) => e.status === 409);
  const latest = await m.readText(gh, repo, HOME, { fresh: true });
  await m.writeText(gh, repo, HOME, "mine\n", latest.sha, "Edit", opened.sha);
  assert.equal(gh.files.get(HOME).text, "mine\n");
  assert.equal(textOf(mem), "agent, again\n");
});

test("a text saved again after another one is still a version of its own", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME);
  gh.online = false;
  let last = await m.writeText(gh, repo, HOME, "one\n", sha, "Edit");
  mem.edit(HOME, "edited elsewhere\n");
  gh.online = true;
  for (const text of ["two\n", "one\n", "three\n"]) last = await m.writeText(gh, repo, HOME, text, last.sha, "Edit");
  assert.equal(gh.files.get(HOME).text, "three\n");
  assert.equal(textOf(mem), "edited elsewhere\n");
  assert.equal(m.status(repo, HOME), "changed");
});

test("another tool's text over a waiting save goes to GitHub only when the person uploads it", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME);
  gh.online = false;
  await m.writeText(gh, repo, HOME, "mine\n", sha, "Edit");
  mem.edit(HOME, "written by another tool\n");
  gh.online = true;
  await reload(gh, m);
  assert.equal(gh.files.get(HOME).text, "home\n");
  assert.equal(m.status(repo, HOME), "waiting");
  assert.match((await m.waitingList(repo))[0].error, /Another tool changed this file/);
  await m.upload(repo, HOME, "Upload");
  assert.equal(gh.files.get(HOME).text, "written by another tool\n");
  assert.equal(m.status(repo, HOME), "");
});

test("one file that never answers doesn't hold up the other uploads, nor an offline save", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n", "Wiki/A.md": "a\n" });
  const { read } = mem, a = await m.readText(gh, repo, "Wiki/A.md"), home = await m.readText(gh, repo, HOME);
  gh.online = false;
  const first = await m.writeText(gh, repo, HOME, "mine\n", home.sha, "Edit");
  await m.writeText(gh, repo, "Wiki/A.md", "a, mine\n", a.sha, "Edit");
  let answer;
  const waits = new Promise((resolve) => { answer = resolve; });
  mem.read = async (path) => { if (path === HOME) await waits; return read(path); };
  m.diskWait = 20;
  await assert.rejects(m.writeText(gh, repo, HOME, "mine, more\n", first.sha, "Edit"), (e) => e.status === 423);
  gh.online = true;
  assert.deepEqual(await m.flush(repo), { uploaded: 1, waiting: 1 });
  assert.equal(gh.files.get("Wiki/A.md").text, "a, mine\n");
  answer();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(textOf(mem), "mine\n", "a save the person was told failed isn't written later");
  assert.deepEqual(await m.flush(repo), { uploaded: 1, waiting: 0 });
});

test("a choice or an offline save on a slow disk never lands in a place the copy has left", async () => {
  for (const act of ["settle", "wait"]) {
    const { gh, mem, m } = await synced({ [HOME]: "home\n" });
    const { sha } = await m.readText(gh, repo, HOME), { read } = mem;
    let answer;
    const waits = new Promise((resolve) => { answer = resolve; });
    mem.read = async (path) => { await waits; return read(path); };
    gh.online = false;
    const step = act === "settle" ? m.settle(repo, HOME, "theirs\n", await blobSha("theirs\n"), sha)
      : m.writeText(gh, repo, HOME, "mine\n", sha, "Edit");
    const ended = step.then((x) => x, (e) => e.status);
    await new Promise((done) => setTimeout(done, 5));
    m.reset(repo);
    answer();
    assert.equal(await ended, act === "settle" ? false : 423);
    assert.equal(textOf(mem), "home\n");
  }
});

test("GitHub's version isn't written later when the person was told the file stayed", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME), { read } = mem;
  let answer;
  const waits = new Promise((resolve) => { answer = resolve; });
  mem.read = async (path) => { await waits; return read(path); };
  m.diskWait = 20;
  assert.equal(await m.settle(repo, HOME, "theirs\n", await blobSha("theirs\n"), sha), false);
  assert.equal(m.status(repo, HOME), "changed");
  answer();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(textOf(mem), "home\n");
});

test("a waiting save ends when another tool brings the file to GitHub's text", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME);
  gh.online = false;
  await m.writeText(gh, repo, HOME, "one\n", sha, "Edit");
  gh.online = true;
  await gh.set(HOME, "one and more\n");
  mem.edit(HOME, "one and more\n");
  await reload(gh, m);
  assert.equal(m.status(repo, HOME), "");
  assert.deepEqual(await m.waitingList(repo), []);
});

test("an offline save whose write ends too late waits all the same, and saving again works", async () => {
  for (const online of [false, true]) {
    const { gh, mem, m } = await synced({ [HOME]: "home\n" });
    const { sha } = await m.readText(gh, repo, HOME), { write } = mem;
    let answer, began, kept = 0;
    const waits = new Promise((resolve) => { answer = resolve; }), writing = new Promise((resolve) => { began = resolve; });
    mem.write = async (...args) => { began(); await waits; return write.apply(mem, args); };
    m.saveBases = async () => { kept++; };
    m.inTime = (step, late) => Promise.race([step, writing.then(() => late)]); // the time is up once the write has begun
    gh.online = false;
    await assert.rejects(m.writeText(gh, repo, HOME, "one\n", sha, "Edit"), (e) => e.status === 423);
    delete m.inTime;
    answer();
    await new Promise((done) => setTimeout(done, 20));
    assert.equal(m.status(repo, HOME), "waiting");
    assert.equal(kept, 1, "kept on the device");
    gh.online = online;
    await m.writeText(gh, repo, HOME, "one, two\n", sha, "Edit");
    assert.equal(textOf(mem), "one, two\n");
    gh.online = true;
    await m.flush(repo);
    assert.equal(gh.files.get(HOME).text, "one, two\n");
    assert.equal(m.status(repo, HOME), "");
  }
});

test("a file uploaded by choice while offline is sent as it was then", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  mem.edit(HOME, "by a tool\n");
  await reload(gh, m);
  gh.online = false;
  await m.upload(repo, HOME, "Upload");
  mem.edit(HOME, "by a tool, half done\n");
  gh.online = true;
  await m.flush(repo);
  assert.equal(gh.files.get(HOME).text, "home\n");
});

test("a sprint started offline doesn't hang on a disk that never answers", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  const { sha } = await m.readText(gh, repo, HOME);
  gh.commitFiles = async () => { throw new GitHubError(0, "offline"); };
  mem.read = () => new Promise(() => {});
  m.diskWait = 20;
  await assert.rejects(m.commitFiles(gh, repo, [{ path: HOME, text: "x\n", sha }], "Start"), (e) => e.status === 423);
});

test("a batch from the copy is checked by the GitHub versions its texts are based on", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n", "Wiki/A.md": "a\n" });
  const base = gh.files.get(HOME).sha;
  mem.edit(HOME, "edited elsewhere\n");
  await reload(gh, m);
  const home = await m.readText(gh, repo, HOME), a = await m.readText(gh, repo, "Wiki/A.md");
  let asked = null;
  gh.commitFiles = async (r, list) => {
    asked = list.map((f) => f.sha);
    const shas = {};
    for (const f of list) { await gh.set(f.path, f.text); shas[f.path] = gh.files.get(f.path).sha; }
    return { commit: "c", parent: "p", shas };
  };
  await m.commitFiles(gh, repo, [{ path: "Wiki/New.md", text: "new\n", sha: null },
    { path: HOME, text: "edited elsewhere, in the sprint\n", sha: home.sha }, { path: "Wiki/A.md", text: "a, in the sprint\n", sha: a.sha }], "Start");
  assert.deepEqual(asked, [null, base, a.sha]);
  assert.equal(textOf(mem), "edited elsewhere, in the sprint\n");
  assert.equal(m.status(repo, HOME), "");
});

test("a new file in an offline batch doesn't replace one that's there", async () => {
  const { gh, mem, m } = await synced({ [HOME]: "home\n" });
  gh.commitFiles = async () => { throw new GitHubError(0, "offline"); };
  await assert.rejects(m.commitFiles(gh, repo, [{ path: HOME, text: "new\n", sha: null }], "Start"), (e) => e.status === 409 && e.onDevice && e.paths.join() === HOME);
  assert.equal(textOf(mem), "home\n");
});

/** Two sessions (tabs) of one browser copy share its files and its kept record. */
function sharedCopy(mem, store = {}) {
  const m = new Mirror();
  m.diskWait = 50;
  m.files = async (r) => { m.state(r).files = mem; return mem; };
  m.browserFiles = () => mem;
  m.readRecord = async () => (store.record ? structuredClone(store.record) : undefined);
  m.changeRecord = async (r, change) => { store.record = structuredClone(change(structuredClone(store.record))); };
  m.readArriving = m.readShas = async () => null;
  m.changeArriving = m.saveShas = async () => {};
  return m;
}
const openCopy = async (m, gh) => { await m.tree(gh, repo, "main"); await m.state(repo).syncing; };
const saveCopy = async (m, gh, path, text) => m.writeText(gh, repo, path, text, (await m.readText(gh, repo, path)).sha, "Edit");
const unsentPaths = async (m) => (await m.unsent(repo)).saves.map((s) => s.path);

test("a copy with saves that wait isn't dropped or moved until the person agrees to lose exactly those", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles(), store = {};
  const m = sharedCopy(mem, store), other = sharedCopy(mem, store);
  await openCopy(m, gh);
  await openCopy(other, gh);
  await m.mayLeave(repo, []); // nothing waits: nothing to ask
  gh.online = false;
  // Each tab has saves of its own; both are asked about.
  await saveCopy(other, gh, "Wiki/B.md", "b, offline\n");
  await saveCopy(m, gh, "Wiki/A.md", "a, offline\n");
  let agreed;
  const refused = (e) => { assert(e instanceof UnsentError); agreed = e.saves; assert.deepEqual(agreed.map((s) => s.path), ["Wiki/A.md", "Wiki/B.md"]); return true; };
  await assert.rejects(m.useBrowser(repo), refused);
  await assert.rejects(m.useFolder(repo, { name: "clone" }), refused);
  await assert.rejects(m.drop(repo), refused);
  assert.equal(m.state(repo).pending.size, 2, "a refusal changes nothing");
  await saveCopy(m, gh, "Wiki/A.md", "a, saved again after the question\n");
  await assert.rejects(m.drop(repo, agreed), refused, "a newer save is asked about again");
  await m.drop(repo, agreed);
  assert.equal(m.state(repo).pending.size, 0);
});

test("the question before dropping a copy names only what GitHub doesn't have, also when the vault wasn't opened", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles(), store = {};
  const m = sharedCopy(mem, store), other = sharedCopy(mem, store);
  await openCopy(m, gh);
  mem.edit("Wiki/A.md", "written, but the app closed before it was noted\n");
  assert.deepEqual(await unsentPaths(sharedCopy(mem, store)), ["Wiki/A.md"]);
  mem.edit("Wiki/A.md", "a\n");
  assert.deepEqual(await unsentPaths(sharedCopy(mem, store)), []);
  // Another tab uploads what this one still lists; while an upload runs, what has gone isn't named.
  gh.online = false;
  await saveCopy(m, gh, "Wiki/A.md", "a, offline\n");
  await saveCopy(m, gh, "Wiki/B.md", "b, offline\n");
  await other.waitingList(repo);
  gh.online = true;
  const { writeText } = gh;
  let during;
  gh.writeText = async (r, path, ...rest) => { if (path === "Wiki/B.md") during = await unsentPaths(m); return writeText.call(gh, r, path, ...rest); };
  assert.deepEqual(await m.flush(repo), { uploaded: 2, waiting: 0 });
  assert.deepEqual(during, ["Wiki/B.md"]);
  assert.deepEqual(await unsentPaths(other), []);
  // A save whose write the disk hasn't answered yet counts too.
  gh.online = false;
  const { sha } = await m.readText(gh, repo, "Wiki/A.md"), { write } = mem;
  let done;
  mem.write = async (...args) => { await new Promise((resolve) => { done = resolve; }); return write(...args); };
  const saving = m.writeText(gh, repo, "Wiki/A.md", "slow\n", sha, "Edit").catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(await unsentPaths(m), ["Wiki/A.md"]);
  done();
  await saving;
  // Written after all, uploaded, and then another tab saves the note offline: its text counts, not the late one.
  mem.write = write;
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(await unsentPaths(m), ["Wiki/A.md"]);
  gh.online = true;
  await m.flush(repo);
  assert.deepEqual(await unsentPaths(m), []);
  mem.edit("Wiki/A.md", "from another tab\n");
  assert.deepEqual(await unsentPaths(m), ["Wiki/A.md"]);
  // A list that can't be read is no reason to go on.
  const fresh = sharedCopy(memoryFiles());
  fresh.readRecord = async () => { throw new GitHubError(0, "storage refused"); };
  await assert.rejects(fresh.drop(repo), GitHubError);
});

test("a save made while the copy is looked through before dropping it is asked about", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles();
  const m = sharedCopy(mem);
  await openCopy(m, gh);
  gh.online = false;
  const { list } = mem;
  let saved = false;
  m.browserFiles = () => ({ list: async (...args) => {
    const files = await list(...args), now = await Promise.all(files.map(async (f) => ({ ...f, bytes: ((b) => async () => b)(await f.bytes()) })));
    if (!saved) { saved = true; await saveCopy(m, gh, "Wiki/A.md", "saved during the look\n"); }
    return now;
  } });
  await assert.rejects(m.drop(repo), (e) => e instanceof UnsentError && e.saves.length === 1 && e.saves[0].path === "Wiki/A.md");
  assert.equal(dec(await mem.read("Wiki/A.md")), "saved during the look\n");
});

test("before dropping a copy, a vault in a dot folder is checked, and one set to another folder isn't blamed for the old files", async () => {
  const dotted = { ...repo, folder: ".notes" }, gh = await fakeGitHub({ ".notes/A.md": "a\n" }), mem = memoryFiles();
  const m = sharedCopy(mem);
  await m.tree(gh, dotted, "main");
  await m.state(dotted).syncing;
  assert.deepEqual((await m.unsent(dotted)).saves, []);
  gh.online = false;
  await m.writeText(gh, dotted, ".notes/A.md", "offline\n", (await m.readText(gh, dotted, ".notes/A.md")).sha, "Edit");
  assert.deepEqual((await m.unsent(dotted)).saves.map((s) => s.path), [".notes/A.md"]);
  const moved = { ...repo, folder: "New" };
  assert.deepEqual((await m.unsent(moved)).saves.map((s) => s.path), [".notes/A.md"], "a save that waits counts wherever it is");
  m.state(moved).pending.clear();
  m.readRecord = async () => ({ bases: {}, pending: {} });
  assert.deepEqual((await m.unsent(moved)).saves, []);
});

test("a download that runs while a copy is looked through is no reason to ask or to refuse", async () => {
  const start = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Wiki/${i}.md`, `note ${i}\n`]));
  const gh = await fakeGitHub(start), mem = memoryFiles(), m = sharedCopy(mem), { write } = mem;
  mem.write = async (...args) => { await new Promise((resolve) => setTimeout(resolve, 2)); return write(...args); };
  const { list } = mem;
  m.browserFiles = () => ({ list: async (...args) => { const files = await list(...args); await new Promise((resolve) => setTimeout(resolve, 20)); return files; } });
  await m.tree(gh, repo, "main");
  const before = m.state(repo).steps, waiting = m.unsent(repo);
  assert.deepEqual((await waiting).saves, []);
  assert(m.state(repo).steps > before, "files arrived meanwhile");
  await m.state(repo).syncing;
});

test("a save GitHub got without its answer arriving is no conflict later", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n", "Wiki/C.md": "c\n" }), mem = memoryFiles(), m = sharedCopy(mem);
  await openCopy(m, gh);
  const { writeText } = gh;
  let silent = true;
  gh.writeText = async (...args) => {
    const res = await writeText.apply(gh, args);
    if (silent) throw new GitHubError(0, "GitHub didn't answer in time.");
    return res;
  };
  const texts = () => Object.fromEntries([...gh.files].map(([p, f]) => [p, f.text]));
  // The upload finds its own text there: done, with no second commit.
  assert((await saveCopy(m, gh, "Wiki/A.md", "a, saved\n")).waiting);
  // Saved twice: the second text goes on the first, which GitHub has.
  await saveCopy(m, gh, "Wiki/B.md", "b, first\n");
  await saveCopy(m, gh, "Wiki/B.md", "b, second\n");
  silent = false;
  assert.equal((await m.flush(repo)).waiting, 0);
  assert.equal(m.changedPaths(repo).size, 0);
  assert.deepEqual(texts(), { "Wiki/A.md": "a, saved\n", "Wiki/B.md": "b, second\n", "Wiki/C.md": "c\n" });
  // Saved again online before the first one went up.
  silent = true;
  await saveCopy(m, gh, "Wiki/C.md", "c, first\n");
  silent = false;
  assert.equal((await saveCopy(m, gh, "Wiki/C.md", "c, second\n")).waiting, undefined);
  assert.equal(texts()["Wiki/C.md"], "c, second\n");
  // Someone else's text is still a conflict, and theirs stays.
  silent = true;
  await saveCopy(m, gh, "Wiki/A.md", "a, mine\n");
  await gh.set("Wiki/A.md", "a, theirs\n");
  silent = false;
  assert.equal((await m.flush(repo)).waiting, 1);
  assert.equal(m.status(repo, "Wiki/A.md"), "conflict");
  assert.equal(texts()["Wiki/A.md"], "a, theirs\n");
});

/** An open copy whose GitHub gets every save, but answers none while `gh.silent`. */
async function silentGitHub(start) {
  const gh = await fakeGitHub(start), mem = memoryFiles(), m = sharedCopy(mem), { writeText } = gh;
  await openCopy(m, gh);
  gh.writeText = async (...args) => {
    const res = await writeText.apply(gh, args);
    if (gh.silent) throw new GitHubError(0, "GitHub didn't answer in time.");
    return res;
  };
  gh.silent = true;
  return { gh, mem, m, text: (path) => gh.files.get(path)?.text };
}

test("a text made before a save without an answer is still a conflict with it", async () => {
  const { gh, m, text } = await silentGitHub({ "Wiki/A.md": "a\n" });
  const { sha } = await m.readText(gh, repo, "Wiki/A.md");
  const first = await m.writeText(gh, repo, "Wiki/A.md", "a, first\n", sha, "Edit");
  gh.silent = false;
  await assert.rejects(m.writeText(gh, repo, "Wiki/A.md", "an older draft\n", sha, "Edit"), (e) => e.isConflict);
  await assert.rejects(m.writeText(gh, repo, "Wiki/A.md", "a new file\n", null, "Add"), (e) => e.isConflict);
  assert.equal(text("Wiki/A.md"), "a, first\n");
  await m.writeText(gh, repo, "Wiki/A.md", "a, second\n", first.sha, "Edit");
  assert.equal(text("Wiki/A.md"), "a, second\n");
});

test("undoing a save that got no answer reaches GitHub, by an upload or after a reload", async () => {
  for (const reload of [false, true]) {
    const { gh, mem, m, text } = await silentGitHub({ "Wiki/A.md": "- [ ] a\n" });
    await saveCopy(m, gh, "Wiki/A.md", "- [x] a\n");
    gh.online = false;
    await saveCopy(m, gh, "Wiki/A.md", "- [ ] a\n");
    gh.online = true;
    assert.equal(text("Wiki/A.md"), "- [x] a\n");
    gh.silent = false;
    if (reload) { await openCopy(m, gh); await m.flush(repo); } else await m.flush(repo);
    assert.equal(text("Wiki/A.md"), "- [ ] a\n", `reload: ${reload}`);
    assert.equal(dec(await mem.read("Wiki/A.md")), "- [ ] a\n");
    assert.equal(m.changedPaths(repo).size, 0);
  }
});

test("a batch after a save without an answer goes on it, and not over someone else's text", async () => {
  const { gh, m, text } = await silentGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" });
  // Refuses the whole batch when a file isn't the version it says, as GitHub's client does.
  gh.commitFiles = async (r, list) => {
    const paths = list.filter((f) => f.sha !== undefined && gh.files.get(f.path)?.sha !== f.sha).map((f) => f.path);
    if (paths.length) throw Object.assign(new GitHubError(409, "changed"), { paths });
    const shas = {};
    for (const f of list) { await gh.set(f.path, f.text); shas[f.path] = gh.files.get(f.path).sha; }
    return { commit: "c", parent: "p", shas };
  };
  const opened = await m.readText(gh, repo, "Wiki/A.md"), saved = await saveCopy(m, gh, "Wiki/A.md", "a, saved\n");
  gh.silent = false;
  const batch = (a, b, sha) => [{ path: "Wiki/A.md", text: a, sha }, { path: "Wiki/B.md", text: b }];
  await assert.rejects(m.commitFiles(gh, repo, batch("old\n", "old\n", opened.sha), "Batch"), (e) => e.isConflict);
  await m.commitFiles(gh, repo, batch("a, batch\n", "b, batch\n", saved.sha), "Batch");
  assert.deepEqual([text("Wiki/A.md"), text("Wiki/B.md")], ["a, batch\n", "b, batch\n"]);
  assert.equal(m.changedPaths(repo).size, 0);
});

test("the undo of a save without an answer is asked about before the copy is dropped", async () => {
  const { gh, m } = await silentGitHub({ "Wiki/A.md": "- [ ] a\n" });
  await saveCopy(m, gh, "Wiki/A.md", "- [x] a\n");
  gh.online = false;
  await saveCopy(m, gh, "Wiki/A.md", "- [ ] a\n");
  assert.deepEqual(await unsentPaths(m), ["Wiki/A.md"]);
  gh.online = true; gh.silent = false;
  await m.flush(repo);
  assert.deepEqual(await unsentPaths(m), []);
});

test("a note saved again while its older text uploads keeps the newer text", async () => {
  const { gh, m, text } = await silentGitHub({ "Wiki/A.md": "- [ ] a\n" });
  await saveCopy(m, gh, "Wiki/A.md", "- [x] a\n");
  gh.online = false;
  const undo = await saveCopy(m, gh, "Wiki/A.md", "- [ ] a\n");
  gh.online = true; gh.silent = false;
  const { writeText } = gh;
  let again = null;
  gh.writeText = async (...args) => {
    try { return await writeText.apply(gh, args); } catch (e) {
      if (!again) { again = m.writeText(gh, repo, "Wiki/A.md", "- [x] a\n", undo.sha, "Edit"); await again; } // before the second try
      throw e;
    }
  };
  await m.flush(repo);
  assert(again);
  assert.equal(text("Wiki/A.md"), "- [x] a\n");
  assert.equal(m.changedPaths(repo).size, 0);
});

test("a file chosen for upload while GitHub is out of reach goes as it was then", async () => {
  const { gh, mem, m, text } = await silentGitHub({ "Wiki/A.md": "a\n" });
  await saveCopy(m, gh, "Wiki/A.md", "a, sent\n");
  gh.online = false;
  await saveCopy(m, gh, "Wiki/A.md", "a\n");
  await m.upload(repo, "Wiki/A.md", "Edit");
  mem.edit("Wiki/A.md", "another tool's text\n");
  gh.online = true; gh.silent = false;
  await m.flush(repo);
  assert.equal(text("Wiki/A.md"), "a, sent\n");
  assert.equal(dec(await mem.read("Wiki/A.md")), "another tool's text\n");
  assert.equal(m.changedPaths(repo).size, 1);
});

/** What a copy keeps on the device, for a later session to open. */
const recordOf = (m) => ({ bases: Object.fromEntries(m.state(repo).bases), pending: Object.fromEntries(m.state(repo).pending) });

test("a save that waits never goes to another repo than the one it was made for, unless the person uploads it there", async () => {
  const { gh, mem, m } = await silentGitHub({ "Wiki/A.md": "a\n" });
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/New.md", "private\n", null, "Add");
  gh.online = true; gh.silent = false;
  const sentTo = [], { writeText } = gh;
  gh.writeText = async (r, ...rest) => { sentTo.push(`${r.owner}/${r.repo}:${r.branch}`); return writeText.call(gh, r, ...rest); };
  // The same id, but the vault's settings name another repo or branch now; also after a reload.
  const org = { ...repo, owner: "org" };
  await m.flush(org);
  await m.flush({ ...repo, branch: "public" });
  const later = sharedCopy(mem, { record: recordOf(m) });
  await later.tree(gh, org, "main");
  await later.state(org).syncing;
  assert.equal(later.status(org, "Wiki/New.md"), "waiting");
  await later.flush(org);
  assert.deepEqual(sentTo, []);
  const [held] = await m.waitingList(org);
  assert.equal(held.path, "Wiki/New.md");
  assert.match(held.error, /saved for o\/notes \(main\)/);
  // An edit from a list doesn't take the text along either, online or not, nor a save an older version kept.
  for (const online of [true, false]) {
    gh.online = online;
    await assert.rejects(m.writeText(gh, org, "Wiki/New.md", "private, status set\n", held.sha, "Status"), /saved for o\/notes/);
    await assert.rejects(m.commitFiles(gh, org, [{ path: "Wiki/New.md", text: "private, sprint set\n" }], "Sprint"), /saved for o\/notes/);
  }
  gh.online = true;
  assert.equal(m.heldFor(org, "Wiki/New.md"), "o/notes (main)");
  assert.equal(m.heldFor({ ...repo, owner: "O" }, "Wiki/New.md"), "", "upper case is the same owner");
  assert.deepEqual(sentTo, []);
  await m.upload(org, "Wiki/New.md", "Add");
  assert.deepEqual(sentTo, ["org/notes:main"]);
});

test("a waiting save kept by an older version belongs to the repo the vault was opened with", async () => {
  const { gh, mem, m } = await silentGitHub({ "Wiki/A.md": "a\n" });
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/New.md", "private\n", null, "Add");
  delete m.state(repo).pending.get("Wiki/New.md").to;
  const later = sharedCopy(mem, { record: recordOf(m) });
  await openCopy(later, gh).catch(() => {}); // no connection yet
  assert.equal(later.heldFor({ ...repo, owner: "org" }, "Wiki/New.md"), "o/notes (main)");
});

// ---- two tabs on one vault ----

test("two tabs that save with no connection keep each other's saves, and one upload clears both lists", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n", "Wiki/C.md": "c\n" }), mem = memoryFiles(), store = {};
  const one = sharedCopy(mem, store), two = sharedCopy(mem, store);
  await openCopy(one, gh);
  await openCopy(two, gh);
  gh.online = false;
  await saveCopy(one, gh, "Wiki/A.md", "a, one\n");
  await saveCopy(two, gh, "Wiki/B.md", "b, two\n");
  await saveCopy(one, gh, "Wiki/C.md", "c, one\n");
  const all = ["Wiki/A.md", "Wiki/B.md", "Wiki/C.md"];
  assert.deepEqual(Object.keys(store.record.pending).sort(), all);
  // The app opened again has them all, and so has the tab that didn't make them.
  const later = sharedCopy(mem, store);
  await openCopy(later, gh);
  assert.deepEqual(all.map((p) => later.status(repo, p)), ["waiting", "waiting", "waiting"]);
  gh.online = true;
  assert.deepEqual(await two.flush(repo), { uploaded: 3, waiting: 0 });
  assert.deepEqual(all.map((p) => gh.files.get(p).text), ["a, one\n", "b, two\n", "c, one\n"]);
  assert.deepEqual(await one.flush(repo), { uploaded: 0, waiting: 0 });
  assert.equal(one.changedPaths(repo).size, 0);
  assert.deepEqual(store.record.pending, {});
  // A tab that saves something else later doesn't bring them back.
  await saveCopy(one, gh, "Wiki/A.md", "a, again\n");
  assert.deepEqual(store.record.pending, {});
});

test("a note saved in both tabs keeps the newest text, and saving again there while it uploads here loses nothing", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n" }), mem = memoryFiles(), store = {};
  const one = sharedCopy(mem, store), two = sharedCopy(mem, store);
  await openCopy(one, gh);
  await openCopy(two, gh);
  gh.online = false;
  await saveCopy(one, gh, "Wiki/A.md", "first\n");
  await saveCopy(two, gh, "Wiki/A.md", "second\n");
  await one.saveBases(repo); // the older tab writes its list last
  assert.equal(store.record.pending["Wiki/A.md"].sha, await blobSha("second\n"));
  gh.online = true;
  // While tab one uploads, tab two saves again (its own connection is still away).
  const { writeText } = gh;
  gh.writeText = async (...args) => {
    gh.writeText = async () => { throw new GitHubError(0, "away"); };
    await saveCopy(two, gh, "Wiki/A.md", "third\n");
    gh.writeText = writeText;
    return writeText.apply(gh, args);
  };
  await one.flush(repo);
  await two.flush(repo);
  assert.equal(gh.files.get("Wiki/A.md").text, "third\n");
  assert.equal(textOf(mem, "Wiki/A.md"), "third\n");
  assert.deepEqual(store.record.pending, {});
});

test("both tabs uploading at the same moment is no conflict", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles(), store = {};
  const one = sharedCopy(mem, store), two = sharedCopy(mem, store);
  await openCopy(one, gh);
  await openCopy(two, gh);
  gh.online = false;
  await saveCopy(one, gh, "Wiki/A.md", "a, one\n");
  await saveCopy(two, gh, "Wiki/B.md", "b, two\n");
  gh.online = true;
  await Promise.all([one.flush(repo), two.flush(repo)]);
  assert.deepEqual(store.record.pending, {});
  assert.deepEqual([one, two].map((m) => m.changedPaths(repo).size), [0, 0]);
  assert.deepEqual([...gh.files.values()].map((f) => f.text), ["a, one\n", "b, two\n"]);
});

test("what one tab knows of GitHub's versions isn't undone by the other", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles(), store = {};
  const one = sharedCopy(mem, store), two = sharedCopy(mem, store);
  await openCopy(one, gh);
  await openCopy(two, gh);
  await saveCopy(one, gh, "Wiki/A.md", "a, saved\n");
  await saveCopy(two, gh, "Wiki/B.md", "b, saved\n");
  await gh.set("Wiki/A.md", "a, from elsewhere\n");
  const later = sharedCopy(mem, store);
  await openCopy(later, gh);
  assert.equal(later.changedPaths(repo).size, 0);
  assert.equal(textOf(mem, "Wiki/A.md"), "a, from elsewhere\n");
});

// ---- no conflict when both have the same text ----

test("a save whose text GitHub already has is no conflict, also when it was refused before", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles(), m = sharedCopy(mem);
  await openCopy(m, gh);
  // Uploaded by choice; GitHub got the same text since it was last asked.
  mem.edit("Wiki/A.md", "a, same\n");
  m.state(repo).changed.add("Wiki/A.md");
  await gh.set("Wiki/A.md", "a, same\n");
  assert.equal((await m.upload(repo, "Wiki/A.md", "Edit")).waiting, 0);
  assert.equal(m.status(repo, "Wiki/A.md"), "");
  // Saved online from an older version: GitHub has this text already.
  const old = (await m.readText(gh, repo, "Wiki/B.md")).sha;
  await gh.set("Wiki/B.md", "b, same\n");
  assert.equal((await m.writeText(gh, repo, "Wiki/B.md", "b, same\n", old, "Edit")).sha, await blobSha("b, same\n"));
  // A real conflict stays one, until GitHub gets this text (from another device).
  gh.online = false;
  await saveCopy(m, gh, "Wiki/A.md", "a, mine\n");
  gh.online = true;
  await gh.set("Wiki/A.md", "a, theirs\n");
  await openCopy(m, gh);
  assert.equal(m.status(repo, "Wiki/A.md"), "conflict");
  await openCopy(m, gh);
  assert.equal(m.status(repo, "Wiki/A.md"), "conflict");
  await gh.set("Wiki/A.md", "a, mine\n");
  await openCopy(m, gh);
  assert.equal(m.status(repo, "Wiki/A.md"), "");
  assert.equal(m.changedPaths(repo).size, 0);
});

test("a save refused only because another commit came at the same moment goes with the next try", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n" }), mem = memoryFiles(), m = sharedCopy(mem);
  await openCopy(m, gh);
  gh.online = false;
  await saveCopy(m, gh, "Wiki/A.md", "a, mine\n");
  gh.online = true;
  const { writeText } = gh;
  gh.writeText = async () => { gh.writeText = writeText; throw new GitHubError(409, "is at 1 but expected 2"); };
  assert.deepEqual(await m.flush(repo), { uploaded: 1, waiting: 0 });
  assert.equal(gh.files.get("Wiki/A.md").text, "a, mine\n");
});

// ---- the copy's folder is away ----

test("saves stay in the queue while the copy's folder is away, and go once it's back", async () => {
  const gh = await fakeGitHub({ "Wiki/A.md": "a\n", "Wiki/B.md": "b\n" }), mem = memoryFiles(), store = {}, m = sharedCopy(mem, store);
  await openCopy(m, gh);
  gh.online = false;
  await saveCopy(m, gh, "Wiki/A.md", "a, mine\n");
  await saveCopy(m, gh, "Wiki/B.md", "b, mine\n");
  gh.online = true;
  const files = new Map(mem.files), missing = Object.assign(new Error("gone"), { name: "NotFoundError" });
  // A drive that is unplugged: the folder is still allowed, and nothing in it can be found.
  const away = new FolderFiles({
    async *keys() { throw missing; }, async getDirectoryHandle() { throw missing; }, async getFileHandle() { throw missing; },
  });
  m.files = async (r) => { m.state(r).files = away; return away; };
  assert.deepEqual(await m.flush(repo), { uploaded: 0, waiting: 2 });
  assert.equal(Object.keys(store.record.pending).length, 2);
  m.files = async (r) => { m.state(r).files = mem; return mem; };
  mem.files.clear(); // the browser's copy with nothing in it: the same
  assert.equal((await m.flush(repo)).waiting, 2);
  for (const [path, f] of files) mem.files.set(path, f);
  // One note really removed from the copy doesn't wait any more.
  mem.files.delete("Wiki/B.md");
  assert.deepEqual(await m.flush(repo), { uploaded: 1, waiting: 0 });
  assert.equal(gh.files.get("Wiki/A.md").text, "a, mine\n");
});

// ---- two tabs, in awkward orders ----

const A = "Wiki/A.md";
async function twoTabs(start = { [A]: "v1\n", "Wiki/B.md": "b\n" }) {
  const gh = await fakeGitHub(start), mem = memoryFiles(), store = {}, one = sharedCopy(mem, store), two = sharedCopy(mem, store);
  await openCopy(one, gh);
  await openCopy(two, gh);
  return { gh, mem, store, one, two, offline: async (step) => { gh.online = false; try { return await step(); } finally { gh.online = true; } } };
}

// The computer's clock can give two saves the same time, or go back between them.
for (const [clock, tick] of [["runs", null], ["stands still", 0], ["goes back", -1000]])
test(`a text saved again as it was before isn't taken for one GitHub has, whichever tab uploads (the clock ${clock})`, async (t) => {
  let time = 1e12;
  if (tick !== null) t.mock.method(Date, "now", () => (time += tick));
  const { gh, mem, one, two, offline } = await twoTabs();
  await saveCopy(one, gh, A, "v2\n");
  await offline(() => saveCopy(one, gh, A, "v1\n")); // the other tab still thinks GitHub has v1
  await two.flush(repo);
  await one.flush(repo);
  await openCopy(one, gh);
  assert.deepEqual([gh.files.get(A).text, textOf(mem, A)], ["v1\n", "v1\n"]);
  // Uploaded here, and saved again there with the same text, while this tab still uploads another note.
  await offline(async () => { await saveCopy(one, gh, A, "m1\n"); await saveCopy(one, gh, "Wiki/B.md", "b1\n"); });
  const { writeText } = gh;
  gh.writeText = async (r, path, ...rest) => {
    if (path === "Wiki/B.md") {
      gh.writeText = writeText;
      await openCopy(two, gh);
      await saveCopy(two, gh, A, "m2\n");
      await offline(() => saveCopy(two, gh, A, "m1\n"));
    }
    return writeText.call(gh, r, path, ...rest);
  };
  await one.flush(repo);
  await two.flush(repo);
  await openCopy(two, gh);
  assert.deepEqual([gh.files.get(A).text, textOf(mem, A)], ["m1\n", "m1\n"]);
});

test("a save that began before another tab's saves is still the newest when the clock goes back meanwhile", async (t) => {
  let time = 1e12;
  t.mock.method(Date, "now", () => time++);
  const { gh, mem, one, two, offline } = await twoTabs();
  await offline(() => saveCopy(one, gh, A, "v2\n"));
  await openCopy(two, gh);
  const { writeText } = gh;
  gh.writeText = async (...args) => { // this tab waits for GitHub's answer; the other one saves, and the clock is set back
    gh.writeText = writeText;
    await saveCopy(two, gh, A, "v3\n");
    await saveCopy(two, gh, A, "v2\n");
    time -= 5000;
    return writeText.apply(gh, args);
  };
  await offline(() => saveCopy(one, gh, A, "v4\n"));
  await one.flush(repo);
  await two.flush(repo);
  assert.deepEqual([gh.files.get(A).text, textOf(mem, A), one.status(repo, A), two.status(repo, A)], ["v4\n", "v4\n", "", ""]);
});

test("a note another tab made is not called gone, and a reload that began earlier doesn't undo that tab's saves", async () => {
  const { gh, mem, one, two, offline } = await twoTabs(), N = "Wiki/N.md";
  await one.writeText(gh, repo, N, "n1\n", null, "New");
  await offline(() => saveCopy(one, gh, N, "n2\n"));
  await two.flush(repo);
  await one.flush(repo);
  assert.deepEqual([one.status(repo, N), two.status(repo, N), gh.files.get(N).text], ["", "", "n2\n"]);
  const { tree } = gh, M = "Wiki/M.md";
  gh.tree = async () => {
    const asked = await tree.call(gh);
    gh.tree = tree;
    await saveCopy(two, gh, A, "v2\n");
    await two.writeText(gh, repo, M, "m\n", null, "New");
    return asked;
  };
  await openCopy(one, gh);
  assert.deepEqual([textOf(mem, A), textOf(mem, M)], ["v2\n", "m\n"]);
});

test("a save missing from the device's list waits on until GitHub has it", async () => {
  // A tab with an older version of the app writes its own list over this one; or the disk lost the change.
  const { gh, store, one, offline } = await twoTabs(), before = structuredClone(store.record);
  await offline(() => saveCopy(one, gh, A, "mine\n"));
  store.record = before;
  assert.deepEqual(await one.flush(repo), { uploaded: 1, waiting: 0 });
  assert.equal(gh.files.get(A).text, "mine\n");
  // The disk refuses the list: the save waits in this tab, and goes.
  const { changeRecord } = one;
  one.changeRecord = async (r, change) => { change(structuredClone(store.record)); throw new GitHubError(0, "full"); };
  assert((await offline(() => saveCopy(one, gh, A, "mine 2\n"))).waiting);
  one.changeRecord = changeRecord;
  await one.flush(repo);
  assert.equal(gh.files.get(A).text, "mine 2\n");
});

test("a note removed from the copy and saved again while the copy is looked at still waits", async () => {
  const { gh, mem, one, offline } = await twoTabs(), N = "Wiki/N.md", { list } = mem;
  await offline(async () => {
    await one.writeText(gh, repo, N, "n1\n", null, "New");
    mem.files.delete(N);
    mem.list = async (...args) => {
      const found = await list.apply(mem, args);
      mem.list = list;
      await one.writeText(gh, repo, N, "n2\n", null, "New");
      return found;
    };
    await one.flush(repo);
  });
  await one.flush(repo);
  assert.equal(gh.files.get(N)?.text, "n2\n");
});

test("a note opened in one tab and uploaded by the other can be edited on with no conflict", async () => {
  const { gh, one, two, offline } = await twoTabs();
  await offline(() => saveCopy(one, gh, A, "m1\n"));
  two.state(repo).offline = true;
  const opened = await two.readText(gh, repo, A);
  await one.flush(repo);
  await two.writeText(gh, repo, A, "m1 more\n", opened.sha, "Edit");
  assert.equal(gh.files.get(A).text, "m1 more\n");
});

test("a real conflict is asked about once, not sent again at every try", async () => {
  const { gh, one, offline } = await twoTabs();
  await offline(() => saveCopy(one, gh, A, "mine\n"));
  await gh.set(A, "theirs\n");
  const { writeText } = gh;
  let tries = 0;
  gh.writeText = (...args) => { tries++; return writeText.apply(gh, args); };
  for (let i = 0; i < 3; i++) await one.flush(repo);
  assert.equal(tries, 1);
  assert.equal(one.status(repo, A), "conflict");
  assert.equal(gh.files.get(A).text, "theirs\n");
});

test("a save made for one repo in one tab never goes to another through a second tab", async () => {
  const moved = { ...repo, owner: "org" };
  for (const online of [true, false]) for (const says of [true, false]) {
    const { gh, store, one, two, offline } = await twoTabs();
    const sentTo = [], { writeText } = gh;
    gh.writeText = (r, ...rest) => { sentTo.push(r.owner); return writeText.call(gh, r, ...rest); };
    await offline(() => saveCopy(one, gh, A, "private\n"));
    sentTo.length = 0;
    if (!says) delete store.record.pending[A].to; // kept by a tab with an older version, which didn't say
    const opened = await blobSha("private\n"), edit = () => two.writeText(gh, moved, A, "private, more\n", opened, "Edit");
    await assert.rejects(online ? edit() : offline(edit), (e) => e.status === 423);
    await assert.rejects(two.commitFiles(gh, moved, [{ path: A, text: "private, more\n", sha: opened }], "Edit"), (e) => e.status === 423);
    await two.flush(moved);
    assert.deepEqual(sentTo, []);
    assert(two.heldFor(moved, A));
    // The person uploads it there after all.
    await two.upload(moved, A, "Edit");
    assert.deepEqual(sentTo, ["org"]);
  }
  // Saved in both tabs at once: it stays held.
  const held = mergeWaiting({ sha: "b", saved: 2, at: 2, to: "org/notes (main)" }, { sha: "a", saved: 1, at: 1, to: "o/notes (main)" });
  assert.deepEqual([held.sha, held.to], ["b", "a repo that isn't known"]);
});

test("Upload here lets only the text go that the person was asked about", async () => {
  const moved = { ...repo, owner: "org" };
  for (const seen of [true, false]) { // whether tab two knows of the newer text when the person answers
    const { gh, one, two, offline } = await twoTabs(), sentTo = [], { writeText } = gh;
    await offline(() => saveCopy(one, gh, A, "first\n"));
    const opened = (await two.readText(gh, moved, A)).sha;
    await two.catchUp(moved);
    assert(two.heldFor(moved, A));
    await offline(() => saveCopy(one, gh, A, "second, private\n"));
    if (seen) await two.catchUp(moved);
    gh.writeText = (r, path, text, ...rest) => { if (r.owner === "org") sentTo.push(text); return writeText.call(gh, r, path, text, ...rest); };
    await two.release(moved, A, opened);
    await two.writeText(gh, moved, A, "first\n", opened, "Edit").catch(() => {});
    await two.flush(moved);
    assert(!sentTo.includes("second, private\n"));
    assert(two.heldFor(moved, A));
  }
  // With nothing saved since, it goes.
  const { gh, mem, one, two, offline } = await twoTabs();
  await offline(() => saveCopy(one, gh, A, "first\n"));
  const opened = (await two.readText(gh, moved, A)).sha;
  await two.catchUp(moved);
  await two.release(moved, A, opened);
  await two.writeText(gh, moved, A, "first, more\n", opened, "Edit");
  assert.equal(gh.files.get(A).text, "first, more\n");
  // Another tool changed the file after the save: the person opened that text, and it goes too.
  await offline(() => saveCopy(one, gh, A, "third\n"));
  mem.edit(A, "third, by a tool\n");
  two.state(moved).changed.add(A);
  const tools = (await two.readText(gh, moved, A)).sha;
  await two.catchUp(moved);
  assert(two.heldFor(moved, A));
  await two.release(moved, A, tools);
  await two.writeText(gh, moved, A, "third, by a tool, and me\n", tools, "Edit");
  assert.equal(gh.files.get(A).text, "third, by a tool, and me\n");
});

test("saves an older version kept go up after an update, with nothing to answer", async () => {
  const { gh, mem, store, one, offline } = await twoTabs();
  await offline(() => saveCopy(one, gh, A, "mine\n"));
  for (const key of ["to", "saved"]) delete store.record.pending[A][key];
  const later = sharedCopy(mem, store);
  await openCopy(later, gh);
  assert.equal(gh.files.get(A).text, "mine\n");
  assert.deepEqual(store.record.pending, {});
  // A tab that still has the older version writes its older entry back: the newer text stays the one that waits.
  const older = { sha: "old", at: 1, to: "o/notes (main)", sent: ["old"], error: "e" }, mine = { sha: "new", saved: 5, at: 1, to: "o/notes (main)", sent: ["old", "new"] };
  assert.equal(mergeWaiting(mine, older, structuredClone(mine)).sha, "new");
});

test("a conflict settled in one tab is settled in the other, and after the app is opened again", async () => {
  for (const how of ["theirs", "combined"]) {
    const { gh, mem, store, one, two, offline } = await twoTabs();
    await offline(() => saveCopy(one, gh, A, "mine\n"));
    await gh.set(A, "theirs\n");
    await openCopy(one, gh);
    await openCopy(two, gh);
    assert.deepEqual([one.status(repo, A), two.status(repo, A)], ["conflict", "conflict"]);
    const opened = await two.readText(gh, repo, A), latest = await two.readText(gh, repo, A, { fresh: true });
    if (how === "theirs") await two.settle(repo, A, latest.text, latest.sha);
    else await two.writeText(gh, repo, A, "mine and theirs\n", latest.sha, "Edit", opened.sha);
    for (const m of [one, two, one, two]) await openCopy(m, gh);
    const later = sharedCopy(mem, store);
    await openCopy(later, gh);
    assert.deepEqual([one, two, later].map((m) => m.status(repo, A)), ["", "", ""], how);
    assert.equal(textOf(mem, A), gh.files.get(A).text);
    assert.deepEqual(store.record.pending, {});
  }
});

test("a vault folder that is moved away inside its clone keeps the queue", async () => {
  const { gh, one, offline } = await twoTabs(), missing = Object.assign(new Error("gone"), { name: "NotFoundError" });
  await offline(() => saveCopy(one, gh, A, "mine\n"));
  one.files = async () => new FolderFiles({
    async *keys() { yield "README.md"; }, async getDirectoryHandle() { throw missing; }, async getFileHandle() { throw missing; },
  });
  assert.equal((await one.flush(repo)).waiting, 1);
});

test("two tabs that save, upload, reload and lose their connection in any order end with the last text everywhere", async () => {
  for (let seed = 1; seed <= 400; seed++) {
    let x = seed * 7919;
    const pick = (n) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return (x >> 8) % n; };
    const paths = [A, "Wiki/B.md"], last = new Map(paths.map((p) => [p, "0\n"])), steps = [];
    const { gh, mem, one, two } = await twoTabs(Object.fromEntries(last));
    for (let i = 0; i < 9; i++) {
      const tab = pick(2), m = [one, two][tab], path = paths[pick(2)], step = pick(6);
      if (step === 0) { gh.online = !gh.online; steps.push(gh.online ? "online" : "offline"); }
      else if (step === 1) { steps.push(`${tab} uploads`); await m.flush(repo); }
      else if (step === 2) { steps.push(`${tab} reloads`); await openCopy(m, gh).catch(() => {}); }
      else {
        const text = pick(3) ? `${seed}.${i}\n` : `${pick(2)}\n`; // now and then a text it had before
        steps.push(`${tab} saves ${path}: ${text.trim()}`);
        // A refused save is fine: the person keeps the draft.
        await saveCopy(m, gh, path, text).then(() => last.set(path, text), () => steps.push("refused"));
      }
    }
    gh.online = true;
    for (const m of [one, two, one, two]) await openCopy(m, gh);
    for (const path of paths) {
      assert.deepEqual([gh.files.get(path).text, textOf(mem, path), one.status(repo, path), two.status(repo, path)],
        [last.get(path), last.get(path), "", ""], `run ${seed}, ${path}: ${steps.join("; ")}`);
    }
  }
});

// ---- a vault so large that GitHub sends only part of its file list ----

/** The same GitHub, whose list leaves these paths out. */
function sendsPart(gh, left) {
  const whole = gh.tree;
  gh.tree = async function () {
    const data = await whole.call(this);
    return left.length ? { tree: data.tree.filter((e) => !left.includes(e.path)), truncated: true } : data;
  };
}

test("a partial file list removes nothing from the copy", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/Far.md": "far\n", "Wiki/Edited.md": "one\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), left = [];
  sendsPart(gh, left);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  left.push("Wiki/Far.md", "Wiki/Edited.md");
  mem.edit("Wiki/Edited.md", "changed here\n");
  m.state(repo).local.clear(); // read again, as when the vault is opened
  const t = await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.equal(t.truncated, true);
  assert.deepEqual([...mem.files.keys()].sort(), ["Wiki/Edited.md", "Wiki/Far.md", "Wiki/Home.md"]);
  assert.equal(dec(mem.files.get("Wiki/Edited.md").bytes), "changed here\n");
  // The app still lists them, and knows which one was changed here.
  assert.deepEqual(t.tree.map((e) => e.path).sort(), ["Wiki/Edited.md", "Wiki/Far.md", "Wiki/Home.md"]);
  assert.deepEqual([...t.changed], ["Wiki/Edited.md"]);
  // GitHub's own version is what opens, also when it moved on unseen, and it's kept.
  await gh.set("Wiki/Far.md", "far, newer\n");
  assert.equal((await m.readText(gh, repo, "Wiki/Far.md")).text, "far, newer\n");
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(dec(mem.files.get("Wiki/Far.md").bytes), "far, newer\n");
  // With the whole list again, what was deleted on GitHub goes, as before.
  left.length = 0;
  gh.files.delete("Wiki/Far.md");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  assert.deepEqual([...mem.files.keys()].sort(), ["Wiki/Edited.md", "Wiki/Home.md"]);
});

test("a save that waits is uploaded though the partial list hasn't its note, and is gone only when GitHub says so", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/Far.md": "far\n", "Wiki/Deleted.md": "old\n" });
  const mem = memoryFiles(), m = mirrorWith(mem), left = [];
  sendsPart(gh, left);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  const opened = await Promise.all(["Wiki/Far.md", "Wiki/Deleted.md"].map((path) => m.readText(gh, repo, path)));
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/Far.md", "far, from the train\n", opened[0].sha, "Update");
  await m.writeText(gh, repo, "Wiki/Deleted.md", "mine\n", opened[1].sha, "Update");
  gh.online = true;
  gh.files.delete("Wiki/Deleted.md");
  left.push("Wiki/Far.md", "Wiki/Deleted.md");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await m.flush(repo);
  assert.equal(gh.files.get("Wiki/Far.md").text, "far, from the train\n");
  assert.equal(m.state(repo).pending.has("Wiki/Far.md"), false);
  assert.equal(m.status(repo, "Wiki/Deleted.md"), "gone");
  assert.equal(gh.files.has("Wiki/Deleted.md"), false);
  assert.equal(dec(mem.files.get("Wiki/Deleted.md").bytes), "mine\n");
});

test("a save called gone by an older version is asked about again, and goes when its note is there", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/Far.md": "far\n" });
  const m = mirrorWith(memoryFiles()), left = [];
  sendsPart(gh, left);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  const { sha } = await m.readText(gh, repo, "Wiki/Far.md");
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/Far.md", "mine\n", sha, "Update");
  m.state(repo).pending.get("Wiki/Far.md").state = "gone";
  gh.online = true;
  left.push("Wiki/Far.md");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await m.flush(repo);
  assert.equal(gh.files.get("Wiki/Far.md").text, "mine\n");
});

test("a note deleted on GitHub isn't made again when the file list can't be had", async () => {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n", "Wiki/Far.md": "far\n" });
  const m = mirrorWith(memoryFiles()), left = [];
  sendsPart(gh, left);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  const { sha } = await m.readText(gh, repo, "Wiki/Far.md");
  left.push("Wiki/Far.md");
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  gh.online = false;
  await m.writeText(gh, repo, "Wiki/Far.md", "mine\n", sha, "Update");
  gh.online = true;
  gh.files.delete("Wiki/Far.md");
  m.state(repo).remoteKnown = false; // another tab changed the queue
  gh.tree = async () => { throw new GitHubError(403, "rate limit"); };
  await m.flush(repo);
  assert.equal(gh.files.has("Wiki/Far.md"), false);
  assert.equal(m.status(repo, "Wiki/Far.md"), "gone");
});

/** The same GitHub with one file of these bytes, too big to be kept at once, read as GitHub's client reads it. */
async function withBytes(path, bytes) {
  const gh = await fakeGitHub({ "Wiki/Home.md": "home\n" });
  const put = async (data) => { gh.files.set(path, { text: dec(data), sha: await blobSha(data) }); gh.bytes = data; };
  await put(bytes);
  gh.tree = async () => ({ tree: [{ path, type: "blob", sha: gh.files.get(path).sha, size: 2_000_000 }], truncated: false });
  gh.readBlob = async () => new Blob([gh.bytes]);
  const write = gh.writeText;
  gh.writeText = async function (r, at, data, sha, message) {
    if (at !== path) return write.call(this, r, at, data, sha, message);
    if (this.files.get(path).sha !== sha) throw new GitHubError(409, "conflict");
    await put(typeof data === "string" ? enc(data) : data);
    return { sha: this.files.get(path).sha, commit: "c", parent: "p" };
  };
  return gh;
}
const ODD = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xd8, 0x80]);
const settled = () => new Promise((done) => setTimeout(done, 10));

test("a file that isn't text, or starts with a byte order mark, is kept with every byte as on GitHub", async () => {
  for (const [path, bytes] of [["Wiki/data.xyz", ODD], ["Wiki/Marked.md", Uint8Array.from([0xef, 0xbb, 0xbf, ...enc("# Marked\n")])]]) {
    const gh = await withBytes(path, bytes), mem = memoryFiles(), m = mirrorWith(mem);
    await m.tree(gh, repo, "main");
    await m.state(repo).syncing;
    assert.equal(mem.files.has(path), false);
    await m.readText(gh, repo, path);
    await settled();
    assert.deepEqual(new Uint8Array(mem.files.get(path).bytes), bytes, path);
    // Opened again though GitHub's list leaves it out: it isn't downloaded a second time.
    const whole = gh.readBlob;
    gh.readBlob = async () => assert.fail("downloaded again");
    m.state(repo).remote.delete(path);
    await m.readText(gh, repo, path);
    await settled();
    assert.deepEqual(new Uint8Array(mem.files.get(path).bytes), bytes, path);
    gh.readBlob = whole;
    // Read only: nothing is written.
    mem.files.delete(path);
    m.state(repo).local.delete(path);
    await m.readText(gh, repo, path, { readOnly: true });
    await settled();
    assert.equal(mem.files.has(path), false);
  }
});

test("a changed file that isn't text is uploaded, and GitHub's version is taken, byte for byte", async () => {
  const path = "Wiki/data.xyz", mine = Uint8Array.from([...ODD, 0xfe, 0]);
  const gh = await withBytes(path, ODD), mem = memoryFiles(), m = mirrorWith(mem);
  const again = async () => { m.state(repo).local.clear(); await m.tree(gh, repo, "main"); await m.state(repo).syncing; };
  await again();
  const { text, sha } = await m.readText(gh, repo, path);
  await settled();
  // Another tool changed it, and the person takes GitHub's version.
  await mem.write(path, mine);
  await again();
  assert.equal(m.status(repo, path), "changed");
  assert.equal(await m.settle(repo, path, text, sha, await blobSha(mine)), true);
  assert.deepEqual(new Uint8Array(mem.files.get(path).bytes), ODD);
  // Changed again, and the person uploads it.
  await mem.write(path, mine);
  await again();
  await m.upload(repo, path);
  assert.deepEqual(new Uint8Array(gh.bytes), mine);
  assert.deepEqual(new Uint8Array(mem.files.get(path).bytes), mine);
});

test("a second file chosen while the first uploads goes too", async () => {
  const gh = await withBytes("Wiki/data.xyz", ODD), mem = memoryFiles(), m = mirrorWith(mem);
  await m.tree(gh, repo, "main"); await m.state(repo).syncing;
  await mem.write("Wiki/a.pdf", Uint8Array.from([...ODD, 1])); await mem.write("Wiki/b.pdf", Uint8Array.from([...ODD, 2]));
  m.state(repo).local.clear(); await m.tree(gh, repo, "main"); await m.state(repo).syncing;
  let release; const sent = [], hold = new Promise((r) => { release = r; });
  gh.writeText = async (r, path, bytes) => { sent.push([path, bytes.at(-1)]); if (path.endsWith("a.pdf")) await hold; return { sha: await blobSha(bytes), commit: "c", parent: null }; };
  const first = m.upload(repo, "Wiki/a.pdf");
  while (!sent.length) await new Promise((r) => setTimeout(r, 1));
  const second = m.upload(repo, "Wiki/b.pdf");
  release();
  await Promise.all([first, second]);
  assert.deepEqual(sent, [["Wiki/a.pdf", 1], ["Wiki/b.pdf", 2]]);
  assert.deepEqual([m.status(repo, "Wiki/a.pdf"), m.status(repo, "Wiki/b.pdf")], ["", ""]);
});

test("a file changed by another tool while it's open can be had byte for byte", async () => {
  const path = "Wiki/data.xyz", mine = Uint8Array.from([...ODD, 0xfe]);
  const gh = await withBytes(path, ODD), mem = memoryFiles(), m = mirrorWith(mem);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  await m.readText(gh, repo, path);
  await settled();
  await mem.write(path, mine);
  const { sha } = await m.readText(gh, repo, path); // the copy hasn't been read again since
  assert.equal(sha, await blobSha(mine));
  gh.readBlob = async () => assert.fail("GitHub doesn't have it");
  assert.deepEqual(new Uint8Array(await (await m.readBlob(gh, repo, sha)).arrayBuffer()), mine);
});

test("a note changed by another tool doesn't mark the version it had as not UTF-8", async () => {
  const path = "Wiki/Home.md", gh = await fakeGitHub({ [path]: "home\n" });
  const mem = memoryFiles(), m = mirrorWith(mem);
  await m.tree(gh, repo, "main");
  await m.state(repo).syncing;
  const { sha } = await m.readText(gh, repo, path), latin = Uint8Array.from([0x68, 0xe9, 0x0a]);
  await mem.write(path, latin);
  await m.readBlobText(gh, repo, sha);
  assert.equal(isGarbled(sha), false);
  assert.equal(isGarbled(await blobSha(latin)), true);
});

test("a vault whose notes were deleted keeps nothing until it's opened again", async () => {
  const m = new Mirror(), r = { id: "notes", owner: "o", repo: "notes", branch: "main", folder: "" }, copy = memoryFiles();
  const ready = () => { m.state(r).files = copy; };
  ready();
  assert.equal(await m.files(r), copy);
  m.stop(r.id);
  assert.equal(await m.files(r), null, "also for a load that is still running");
  m.wanted(r.id); ready();
  assert.equal(await m.files(r), copy);
  m.stop(r.id, true); // another tab deleted it: opening it here isn't enough
  m.wanted(r.id);
  assert.equal(await m.files(r), null);
  m.wanted(r.id, true); ready();
  assert.equal(await m.files(r), copy);
});

/** GitHub's side of a move, and a copy that has these files. */
async function movable(start) {
  const gh = await fakeGitHub(start), mem = memoryFiles(), m = mirrorWith(mem);
  gh.moves = 0;
  gh.moveFile = async (r, { from, to, text = null, files = [] }) => {
    gh.check();
    gh.moves++;
    const was = gh.files.get(from).text;
    gh.files.delete(from);
    await gh.set(to, text ?? was);
    for (const f of files) await gh.set(f.path, f.text);
    return { commit: "c", parent: "p", shas: Object.fromEntries([to, ...files.map((f) => f.path)].map((p) => [p, gh.files.get(p).sha])) };
  };
  await reload(gh, m);
  const sha = (path) => gh.files.get(path).sha;
  const move = { from: "Wiki/A/N.md", to: "Wiki/B/N.md", sha: sha("Wiki/A/N.md"), files: [{ path: HOME, sha: sha(HOME), text: "[[B/N]]" }] };
  return { gh, mem, m, move, texts: () => Object.fromEntries([...mem.files].map(([p, f]) => [p, dec(f.bytes)]).sort()) };
}
const MOVE = { [HOME]: "[[A/N]]", "Wiki/A/N.md": "note" }, MOVED = { "Wiki/B/N.md": "note", [HOME]: "[[B/N]]" };

test("a move goes to GitHub, then the copy has it too, with nothing left to upload", async () => {
  const { gh, m, move, texts } = await movable(MOVE);
  await m.moveFile(gh, repo, move, "Move");
  assert.deepEqual(texts(), MOVED);
  assert.equal(m.changedPaths(repo).size, 0);
  await reload(gh, m);
  assert.deepEqual(texts(), MOVED);
  gh.online = false;
  assert.deepEqual((await m.tree(gh, repo, "main")).tree.map((e) => e.path).sort(), Object.keys(MOVED).sort());
});

test("a list asked for before a move, and answered after it, doesn't bring the old note back", async () => {
  const { gh, m, move, texts } = await movable(MOVE);
  const { tree } = gh;
  let answer;
  gh.tree = async () => { const old = await tree.call(gh); await new Promise((r) => { answer = r; }); return old; };
  const asked = m.tree(gh, repo, "main");
  while (!answer) await new Promise((r) => setTimeout(r, 1));
  await m.moveFile(gh, repo, move, "Move");
  answer();
  assert.deepEqual((await asked).tree.map((e) => e.path).sort(), Object.keys(MOVED).sort());
  await m.state(repo).syncing;
  assert.deepEqual(texts(), MOVED);
});

test("a move is refused, with nothing moved, offline or when a file has changes GitHub doesn't", async () => {
  for (const path of ["Wiki/A/N.md", HOME, "Wiki/B/N.md"]) {
    const { gh, mem, m, move, texts } = await movable(MOVE);
    mem.edit(path, "another tool's");
    const before = texts();
    await assert.rejects(m.moveFile(gh, repo, move, "Move"), (e) => e.isConflict && e.onDevice, path);
    await reload(gh, m);
    await assert.rejects(m.moveFile(gh, repo, move, "Move"), (e) => e.status === 423 && /Upload them first/.test(e.message), path);
    assert.deepEqual([texts(), gh.moves], [before, 0]);
  }
  const { gh, m, move, texts } = await movable(MOVE);
  gh.online = false;
  await assert.rejects(m.moveFile(gh, repo, move, "Move"), (e) => unreachable(e));
  assert.deepEqual([texts(), m.changedPaths(repo).size], [MOVE, 0]);
});

test("a move works while the copy still has GitHub's older versions, and brings none of them back", async () => {
  const { gh, m, move, texts } = await movable(MOVE);
  await gh.set("Wiki/A/N.md", "newer");
  await gh.set(HOME, "newer [[A/N]]");
  const sha = (path) => gh.files.get(path).sha;
  await m.moveFile(gh, repo, { ...move, sha: sha("Wiki/A/N.md"), files: [{ path: HOME, sha: sha(HOME), text: "newer [[B/N]]" }] }, "Move");
  assert.equal(texts()["Wiki/A/N.md"], undefined);
  assert.notEqual(texts()["Wiki/B/N.md"], "note");
  await reload(gh, m);
  assert.deepEqual(texts(), { "Wiki/B/N.md": "newer", [HOME]: "newer [[B/N]]" });
  assert.equal(m.changedPaths(repo).size, 0);
});
