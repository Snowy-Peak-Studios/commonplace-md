import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { blobSha } from "../src/github.js";
import { LocalSource, withLocal, isLocal, zipFiles, crc32, EXAMPLE_VAULTS, fetchExample, emptyVault, folderPermission, WORK_LOOP_FILES, hasWorkLoop, withoutWorkLoop, withStarterSprints } from "../src/local.js";
import { topTasksOptions } from "../src/markdown.js";
import { sprints } from "../src/vault.js";

const enc = (s) => new TextEncoder().encode(s);

/** A vault's files in memory, with the calls LocalSource makes on a folder or the browser's storage. */
function memoryFiles(start = {}) {
  const files = new Map(Object.entries(start).map(([p, t]) => [p, { bytes: enc(t), mtime: 1 }]));
  let clock = 1;
  return {
    files,
    async list() {
      return [...files].map(([path, f]) => ({ path, size: f.bytes.length, mtime: f.mtime, bytes: async () => f.bytes }));
    },
    async read(path) {
      if (!files.has(path)) throw Object.assign(new Error(`${path} isn't in this vault.`), { status: 404 });
      return files.get(path).bytes;
    },
    async write(path, bytes) {
      files.set(path, { bytes, mtime: ++clock });
    },
    async remove(path) {
      files.delete(path);
    },
  };
}

function source(start) {
  const mem = memoryFiles(start);
  const src = new LocalSource();
  src.files = async () => mem;
  return { src, mem };
}

const vault = { id: "local-notes", local: "browser", label: "Notes", owner: "", repo: "" };

test("a local vault is told apart from a GitHub repo", () => {
  assert.equal(isLocal(vault), true);
  assert.equal(isLocal({ ...vault, local: "folder" }), true);
  assert.equal(isLocal({ owner: "me", repo: "notes" }), false);
  assert.equal(isLocal(null), false);
});

test("the tree lists every file without reading any, and its shas read the files back", async () => {
  const { src, mem } = source({ "Home.md": "hello\n", "Notes/A.md": "a", "Assets/clip.mp4": "big video" });
  const listed = mem.list;
  let read = 0;
  mem.list = async (...args) => (await listed(...args)).map((f) => ({ ...f, bytes: async () => { read++; return f.bytes(); } }));
  const { tree, truncated } = await src.tree(vault);
  assert.equal(truncated, false);
  assert.equal(read, 0, "listing reads no file");
  const home = tree.find((e) => e.path === "Home.md");
  assert.equal(home.type, "blob");
  assert.match(home.sha, /^[0-9a-f]{40}$/);
  assert.equal(new Set(tree.map((e) => e.sha)).size, 3);
  assert.equal(await src.readBlobText(vault, home.sha), "hello\n");
  assert.equal(await (await src.readBlob(vault, home.sha)).text(), "hello\n");
  // The same file keeps its sha; a changed file gets a new one. Reading a note gives git's sha, as on GitHub.
  assert.equal((await src.tree(vault)).tree.find((e) => e.path === "Home.md").sha, home.sha);
  await mem.write("Home.md", enc("hello again\n"));
  assert.notEqual((await src.tree(vault)).tree.find((e) => e.path === "Home.md").sha, home.sha);
  assert.equal((await src.readText(vault, "Home.md")).sha, await blobSha("hello again\n"));
  assert.deepEqual(await src.headSha(vault), { sha: null, etag: null });
  assert.equal((await src.repo(vault)).permissions.push, true);
});

test("a file's version in the tree can be asked for again, and changes when the file does", async () => {
  const { src, mem } = source({ "Tasks/A.md": "status: Testing\n", "Home.md": "hello\n" });
  const listed = (await src.tree(vault)).tree.find((e) => e.path === "Tasks/A.md").sha;
  assert.equal(await src.listedSha(vault, "Tasks/A.md"), listed);
  assert.notEqual((await src.readText(vault, "Tasks/A.md")).sha, listed, "the text's own sha is another one");
  await mem.write("Tasks/A.md", enc("status: Blocked\n")); // the same length, a later time
  assert.notEqual(await src.listedSha(vault, "Tasks/A.md"), listed);
  assert.equal(await src.listedSha(vault, "Tasks/Gone.md"), null);
});

test("a vault with a folder lists only the files under it", async () => {
  const { src, mem } = source({ "Wiki/Home.md": "hello\n", "Game/level.pck": "big" });
  const listed = mem.list;
  mem.list = async (withDots, under = "") => (await listed()).filter((f) => f.path.startsWith(under));
  const { tree } = await src.tree({ ...vault, folder: "Wiki" });
  assert.deepEqual(tree.map((e) => e.path), ["Wiki/Home.md"]);
});

test("saving checks the file didn't change since it was read, like GitHub", async () => {
  const { src, mem } = source({ "Home.md": "one\n" });
  const { text, sha } = await src.readText(vault, "Home.md");
  assert.equal(text, "one\n");
  const saved = await src.writeText(vault, "Home.md", "two\n", sha, "Edit");
  assert.equal(saved.sha, await blobSha("two\n"));
  assert.equal(new TextDecoder().decode(mem.files.get("Home.md").bytes), "two\n");
  // An agent changed it on the disk meanwhile: the old sha is refused as a conflict, and nothing is written.
  await assert.rejects(src.writeText(vault, "Home.md", "three\n", sha, "Edit"), (e) => e.isConflict);
  // A new file needs no sha; one that's there already refuses a save without one.
  await src.writeText(vault, "Notes/New.md", "new\n", null, "Add");
  await assert.rejects(src.writeText(vault, "Notes/New.md", "again\n", null, "Add"), (e) => e.isConflict);
  await assert.rejects(src.readText(vault, "Nope.md"), (e) => e.status === 404);
});

test("several files at once, and searching inside the notes", async () => {
  const { src } = source({ "Home.md": "The Garden plan", "Data/list.csv": "garden,tools", "pic.png": "garden" });
  const res = await src.commitFiles(vault, [{ path: "A.md", text: "garden plan b" }, { path: "B.md", text: "b" }], "Two");
  assert.equal(res.shas["A.md"], await blobSha("garden plan b"));
  // One that changed since it was read, or a new one that's there already, stops them all.
  for (const bad of [{ path: "A.md", text: "old", sha: await blobSha("before") }, { path: "A.md", text: "new", sha: null }]) {
    await assert.rejects(src.commitFiles(vault, [{ path: "B.md", text: "b2", sha: res.shas["B.md"] }, bad], "Two"), (e) => e.isConflict && e.paths.join() === "A.md");
  }
  assert.equal((await src.readText(vault, "B.md")).text, "b");
  const found = (await src.searchCode(vault, "garden PLAN")).items.map((i) => i.path).sort();
  assert.deepEqual(found, ["A.md", "Home.md"]);
});

test("the GitHub client sends a local vault's calls to the local source, and the rest to GitHub", async () => {
  const calls = [];
  const github = { token: "t", tree: async (r) => calls.push(["github", r.repo]), user: async () => "me" };
  const local = { tree: async (r) => calls.push(["local", r.id]) };
  const gh = withLocal(github, local);
  await gh.tree({ owner: "o", repo: "notes" });
  await gh.tree(vault);
  assert.deepEqual(calls, [["github", "notes"], ["local", "local-notes"]]);
  assert.equal(await gh.user(), "me");
  assert.equal(gh.token, "t");
});

test("a zip any unzip tool reads: names, sizes and CRC-32 of each file", () => {
  assert.equal(crc32(enc("123456789")), 0xcbf43926);
  const files = [{ path: "Home.md", bytes: enc("hello\n"), mtime: Date.UTC(2026, 10, 15) }, { path: "Notes/zażółć.md", bytes: enc("ą") }];
  const zip = zipFiles(files);
  const view = new DataView(zip.buffer);
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
  // Walk the local headers: each holds its name and its bytes as they are (stored).
  let at = 0;
  for (const f of files) {
    assert.equal(view.getUint32(at, true), 0x04034b50);
    const size = view.getUint32(at + 18, true);
    const nameLen = view.getUint16(at + 26, true);
    assert.equal(new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLen)), f.path);
    assert.deepEqual(zip.subarray(at + 30 + nameLen, at + 30 + nameLen + size), f.bytes);
    assert.equal(view.getUint32(at + 14, true), crc32(f.bytes));
    at += 30 + nameLen + size;
  }
  assert.equal(view.getUint32(end + 16, true), at); // the central directory starts right after the files
});

test("an empty vault starts with one note saying it's only on this device", () => {
  const [home] = emptyVault("My notes", "browser");
  assert.equal(home.path, "Home.md");
  const text = new TextDecoder().decode(home.bytes);
  assert.match(text, /^# My notes\n/);
  assert.match(text, /only on this device/);
  assert.match(text, /lost if the browser's data is cleared/);
});

test("each example vault lists all of its files", () => {
  for (const example of EXAMPLE_VAULTS) {
    const root = fileURLToPath(new URL(`../${example.directory}/`, import.meta.url));
    const walk = (dir) => readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : [relative(root, p).split("\\").join("/")];
    });
    assert.deepEqual([...example.files].sort(), walk(root).sort(), example.directory);
  }
});

test("the example Inbox explains Tasks for today with whole sentences and balanced fences", () => {
  const text = readFileSync(new URL("../example-vault/Notes/Inbox.md", import.meta.url), "utf8");
  assert.match(text, /It's the ` ```top-tasks ` block, and its lines say what it shows \(the \[\[Home\]\] page says what each means\)/);
  assert.match(text, /Free tasks are shared until someone claims them\. Claim assigns this inbox owner/);
  const fences = text.split("\n").filter((line) => line.startsWith("```"));
  assert.deepEqual(fences, ["```sprint", "```", "```top-tasks", "```", "```needs-attention", "```", "```new-tasks", "```"]);
  const body = /^```top-tasks\n([\s\S]*?)\n```$/m.exec(text)[1];
  const options = topTasksOptions(body);
  assert.equal(options.order, "rice");
  assert.equal(options.sprint, "current-then-next");
});

test("a new Feature guide vault starts Sprint 1 today and Sprint 2 after it, whatever the file dates", async (t) => {
  const example = EXAMPLE_VAULTS[0];
  const files = example.files.map((path) => ({ path, bytes: readFileSync(new URL(`../${example.directory}/${path}`, import.meta.url)) }));
  const text = (list, path) => new TextDecoder().decode(list.find((f) => f.path === path).bytes);
  const dated = withStarterSprints(example, files, "2027-03-10");
  const changed = dated.filter((f, i) => f !== files[i]).map((f) => f.path);
  assert.deepEqual(changed, ["Sprints/Sprint 1.md", "Sprints/Sprint 2.md"]);
  assert.match(text(dated, "Sprints/Sprint 1.md"), /^start: 2027-03-10\nend: 2027-03-23\ngoal: The notes on every device$/m);
  assert.match(text(dated, "Sprints/Sprint 2.md"), /^start: 2027-03-24\nend: 2027-04-06\ngoal: Share the notes with a friend$/m);
  const list = sprints(["Sprints/Sprint 1.md", "Sprints/Sprint 2.md"].map((path) => ({
    path,
    props: { start: /^start: (.*)$/m.exec(text(dated, path))[1], end: /^end: (.*)$/m.exec(text(dated, path))[1] },
  })), "2027-03-10");
  assert.deepEqual(list.map((s) => `${s.name}: ${s.when}`), ["Sprint 2: next", "Sprint 1: now"]);
  const smallTeam = EXAMPLE_VAULTS.find((item) => item.key === "small-team");
  assert.equal(withStarterSprints(smallTeam, files, "2027-03-10"), files, "other starters keep their own dates");
  assert.equal(withStarterSprints(example, files, "not-a-date"), files, "an invalid day leaves the files alone");

  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    const path = decodeURIComponent(new URL(url).pathname.replace(/^\/example-vault\//, ""));
    return new Response(readFileSync(new URL(`../example-vault/${path}`, import.meta.url)));
  });
  const seeded = await fetchExample(example, new URL("https://example.test/example-vault/"));
  assert.equal(fetch.mock.callCount(), example.files.length);
  for (const path of ["Sprints/Sprint 1.md", "Sprints/Sprint 2.md"]) {
    const start = /^start: (.*)$/m.exec(text(seeded.files, path))[1];
    const end = /^end: (.*)$/m.exec(text(seeded.files, path))[1];
    assert.equal(end >= start && start <= new Date().toISOString().slice(0, 10) && end >= new Date().toISOString().slice(0, 10), path === "Sprints/Sprint 1.md");
  }
});

test("a new vault can leave out the work loop: its files go, and nothing left names them", () => {
  const example = EXAMPLE_VAULTS[0];
  assert.ok(hasWorkLoop(example), "the feature guide comes with the work loop");
  assert.ok(WORK_LOOP_FILES.every((path) => example.files.includes(path)), "every work loop file is in the starter");
  const files = example.files.map((path) => ({ path, bytes: readFileSync(new URL(`../${example.directory}/${path}`, import.meta.url)) }));
  const kept = withoutWorkLoop(files);
  assert.deepEqual(kept.map((f) => f.path), example.files.filter((path) => !WORK_LOOP_FILES.includes(path)));
  const text = (f) => new TextDecoder().decode(f.bytes);
  for (const f of kept.filter((f) => f.path.endsWith(".md"))) {
    assert.doesNotMatch(text(f), /work-loop|work loop|Run%20a%20work%20loop/i, `${f.path} still names the work loop`);
  }
  const agents = (list) => text(list.find((f) => f.path === "AGENTS.md"));
  assert.equal(agents(kept), agents(files).replace(/^## The work loop\n[\s\S]*?(?=^## )/m, "").split("\n").filter((l) => !l.includes("`work-loop`")).join("\n"));
  assert.match(agents(kept), /\n- Each agent still takes one task at a time\.\n\n## Questions\n/, "the parts around it join up");
  const original = (f) => files.find((g) => g.path === f.path);
  const changed = kept.filter((f) => f !== original(f));
  assert.deepEqual(changed.map((f) => f.path).sort(), ["AGENTS.md", "How To/Add a vault.md", "How To/How To.md"], "only the files that name it change");
  for (const f of changed.filter((f) => f.path !== "AGENTS.md")) {
    const lines = (g) => text(g).split("\n");
    assert.equal(lines(original(f)).length - lines(f).length, 1, `${f.path} loses only its one line about the loop`);
  }
  assert.ok(!hasWorkLoop(EXAMPLE_VAULTS.find((item) => item.key === "small-team")), "a starter without it offers no choice");
});

test("a starter fetch uses its marker and fails before returning an incomplete vault", async (t) => {
  const example = EXAMPLE_VAULTS.find((item) => item.key === "small-team");
  const base = new URL("https://example.test/examples/small-team/");
  const marker = JSON.stringify({ home: "Home.md", inbox: "Notes/Team Inbox.md", template: "Templates/Note.md", vault: true });
  const fetch = t.mock.method(globalThis, "fetch", (url) => new Response(url.pathname.endsWith(".commonplace.json") ? marker : "# A note"));
  const seeded = await fetchExample(example, base);
  assert.equal(seeded.files.length, example.files.length);
  assert.equal(seeded.settings.inbox, "Notes/Team Inbox.md");
  assert.ok(fetch.mock.calls.every(({ arguments: [url] }) => url.href.startsWith(base.href)));
  fetch.mock.mockImplementation((url) => url.pathname.endsWith("Home.md") ? new Response("# Home") : new Response("", { status: 404 }));
  await assert.rejects(fetchExample(example, base), /example notes didn't come/);
});

test("a kept folder the browser never answers about counts as stuck, not as waiting forever", async () => {
  const never = { queryPermission: () => new Promise(() => {}) };
  const started = Date.now();
  assert.equal(await folderPermission(never, 30), "stuck");
  assert.ok(Date.now() - started < 1000);
  assert.equal(await folderPermission({ queryPermission: async () => "granted" }, 30), "granted");
  assert.equal(await folderPermission({ queryPermission: async () => "prompt" }, 30), "prompt");
  assert.equal(await folderPermission({ queryPermission: async () => { throw new Error("gone"); } }, 30), "prompt");
  assert.equal(await folderPermission({}, 30), "granted", "a browser without permissions to ask");
});


test("deleted local notes are not silently recreated", async () => {
  const { src, mem } = source({ "Home.md": "one\n", "Collision.md": "external\n" });
  const opened = await src.readText(vault, "Home.md");
  mem.files.delete("Home.md");
  await assert.rejects(src.writeText(vault, "Home.md", "mine\n", opened.sha), e => e.isConflict);
  assert.equal(mem.files.has("Home.md"), false);
});

test("moving a note on the device: its bytes stay, the links' notes change, and nothing is written when one changed", async () => {
  const { src, mem } = source({ "A/N.md": "note\r\n", "Home.md": "[[A/N]]", "B/There.md": "t" });
  const sha = await blobSha("note\r\n"), home = await blobSha("[[A/N]]");
  const move = { from: "A/N.md", to: "B/N.md", sha, files: [{ path: "Home.md", sha: home, text: "[[B/N]]" }] };
  const state = () => Object.fromEntries([...mem.files].map(([p, f]) => [p, new TextDecoder().decode(f.bytes)]));
  const before = state();
  for (const [change, path] of [[{ sha: home }, "A/N.md"], [{ to: "B/There.md" }, "B/There.md"], [{ files: [{ path: "Home.md", sha, text: "x" }] }, "Home.md"]])
    await assert.rejects(src.moveFile(vault, { ...move, ...change }), (e) => e.isConflict && e.onDevice && e.paths.join() === path);
  assert.deepEqual(state(), before);
  const res = await src.moveFile(vault, move);
  assert.deepEqual(state(), { "B/N.md": "note\r\n", "Home.md": "[[B/N]]", "B/There.md": "t" });
  assert.equal(res.shas["B/N.md"], sha);
  assert.equal(await src.readBlobText(vault, sha), "note\r\n");
});

test("a move on the device that fails part way puts everything back, and never leaves the note nowhere", async () => {
  const start = { "A/N.md": "note", "Home.md": "[[A/N]]" };
  for (const fails of ["B/N.md", "Home.md", "remove", "check"]) {
    const { src, mem } = source(start);
    const { write, remove, read } = mem;
    let once = true, removed = false;
    mem.write = async (path, bytes) => { if (path === fails && once) { once = false; throw new Error("The disk is full."); } return write.call(mem, path, bytes); };
    mem.remove = async (path) => { if (path === "A/N.md") { removed = true; if (fails === "remove") return; } return remove.call(mem, path); };
    mem.read = async (path) => { if (fails === "check" && removed && once && path === "A/N.md") { once = false; throw new Error("No answer."); } return read.call(mem, path); };
    await assert.rejects(src.moveFile(vault, { from: "A/N.md", to: "B/N.md", sha: await blobSha("note"), files: [{ path: "Home.md", sha: await blobSha("[[A/N]]"), text: "[[B/N]]" }] }), Error, fails);
    assert.deepEqual(Object.fromEntries([...mem.files].map(([p, f]) => [p, new TextDecoder().decode(f.bytes)])), start, fails);
  }
});

test("a move on the device never loses what another program writes meanwhile", async () => {
  const start = { "A/N.md": "note", "Home.md": "[[A/N]]", "Other.md": "[[A/N]]" };
  const link = await blobSha("[[A/N]]"), text = (mem) => Object.fromEntries([...mem.files].map(([p, f]) => [p, new TextDecoder().decode(f.bytes)]));
  // After the first link's note is written, a program saves: the note itself, a note still to come, or the one just written.
  for (const [path, later] of [["A/N.md", "Home.md"], ["Other.md", "Home.md"], ["Home.md", "Other.md"]]) {
    const { src, mem } = source(start), { write } = mem;
    let fail = path === "Home.md";
    mem.write = async (p, bytes) => {
      await write.call(mem, p, bytes);
      if (p !== later) return;
      mem.write = write;
      await write.call(mem, path, new TextEncoder().encode("theirs"));
      if (fail) throw new Error("The disk is full.");
    };
    await assert.rejects(src.moveFile(vault, { from: "A/N.md", to: "B/N.md", sha: await blobSha("note"), files: ["Home.md", "Other.md"].map((p) => ({ path: p, sha: link, text: "[[B/N]]" })) }),
      (e) => (fail ? e.left?.join() === "Home.md" : e.onDevice && e.paths.join() === path));
    assert.deepEqual(text(mem), { ...start, [path]: "theirs" }, path);
  }
});

test("a failed move leaves a note alone that can't be read just then: another program may be writing it", async () => {
  const { src, mem } = source({ "A/N.md": "note" }), { read, remove } = mem;
  let locked = false;
  mem.remove = async (path) => { if (path !== "A/N.md") return remove.call(mem, path); locked = true; mem.files.get(path).bytes = new TextEncoder().encode("theirs"); throw new Error("In use."); };
  mem.read = async (path) => { if (locked && path === "A/N.md") throw new Error("In use."); return read.call(mem, path); };
  await assert.rejects(src.moveFile(vault, { from: "A/N.md", to: "B/N.md", sha: await blobSha("note") }), /The note is in B\/N\.md now, and maybe in A\/N\.md too/);
  assert.equal(new TextDecoder().decode(mem.files.get("A/N.md").bytes), "theirs");
  assert.ok(mem.files.has("B/N.md"));
});

test("a vault on this device keeps every save inside it too", async () => {
  const { src, mem } = source({ "Home.md": "hello\n" });
  const sha = await blobSha("hello\n"), before = (await mem.list()).length;
  for (const save of [
    () => src.writeText(vault, "../Out.md", "x", null),
    () => src.writeBytes(vault, "Notes/../../Out.png", new Uint8Array(1)),
    () => src.commitFiles(vault, [{ path: "Ok.md", text: "x", sha: null }, { path: "../Out.md", text: "x", sha: null }]),
    () => src.moveFile(vault, { from: "Home.md", to: "../Home.md", sha }),
    () => src.moveFile(vault, { from: "Home.md", to: "New.md", sha, files: [{ path: "../Out.md", text: "x", sha: null }] }),
  ]) await assert.rejects(save, (e) => e.status === 400 && /can lead out of the vault/.test(e.message));
  assert.equal((await mem.list()).length, before, "nothing is written");
  await src.writeText(vault, "Notes/v1..2.md", "x", null);
  assert.equal((await mem.list()).length, before + 1);
});

test("an opened folder's own settings come from its marker, unless they lead nowhere", async () => {
  const marker = JSON.stringify({ label: "Team", branch: "main", folder: "/Wiki/", inbox: "Notes/Inbox.md", vault: true });
  const settings = (files) => {
    const { src, mem } = source(files), all = mem.list;
    mem.list = async (dots, under = "") => (await all()).filter((f) => f.path.startsWith(under));
    return src.ownSettings({ ...vault, folder: "" });
  };
  const own = await settings({ ".commonplace.json": marker, "Wiki/Home.md": "hi" });
  assert.deepEqual([own.folder, own.home, own.inbox, own.vault], ["Wiki", "README.md", "Notes/Inbox.md", true]);
  for (const k of ["label", "owner", "repo", "branch"]) assert(!(k in own), `${k} stays the vault's own`);
  assert.equal(await settings({ "Wiki/Home.md": "hi" }), null, "no marker");
  assert.equal(await settings({ ".commonplace.json": "{ not json", "Home.md": "hi" }), null);
  assert.equal(await settings({ ".commonplace.json": marker, "Home.md": "hi" }), null, "its folder isn't there");
  for (const folder of [".git", "Wiki/.git/hooks"]) assert.equal(await settings({ ".commonplace.json": JSON.stringify({ folder }), [`${folder}/a.md`]: "x" }), null, `${folder} is hidden`);
  assert.equal((await settings({ ".commonplace.json": '{"home":"Start.md"}', "Start.md": "hi" })).home, "Start.md", "a marker with no folder");
});
