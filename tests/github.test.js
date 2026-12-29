import { test } from "node:test";
import assert from "node:assert/strict";
import { blobSha, encodeBase64, decodeBase64, decodeFile, isGarbled, withMark, withSafeText, ownerOfPath, newTokenUrl, GitHub } from "../src/github.js";

test("a file's blob sha is the one git gives it", async () => {
  // `printf 'hello\n' | git hash-object --stdin`, and the same for the text with Polish letters
  assert.equal(await blobSha("hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
  assert.equal(await blobSha("zażółć\n"), "00580af6dbb5b45b5df5728c5395f3d0c6b1b977");
  assert.equal(await blobSha(""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
});

test("base64 keeps UTF-8 text as it is", () => {
  for (const s of ["", "plain", "zażółć gęślą jaźń", "emoji 🌲\n"]) assert.equal(decodeBase64(encodeBase64(s)), s);
});

test("a binary upload sends exact bytes in a create-only contents request", async () => {
  const gh = new GitHub("test");
  const bytes = new Uint8Array([0, 1, 127, 128, 254, 255]);
  gh.request = async (method, path, { body }) => {
    assert.equal(method, "PUT");
    assert.equal(path, "/repos/owner/repo/contents/Notes/My%20image.png");
    assert.deepEqual(body, { message: "Add image", branch: "dev", content: "AAF/gP7/" });
    return { content: { sha: "blob" }, commit: { sha: "commit", parents: [{ sha: "parent" }] } };
  };
  assert.deepEqual(await gh.writeBytes({ owner: "owner", repo: "repo", branch: "dev" }, "Notes/My image.png", bytes, "Add image"),
    { sha: "blob", commit: "commit", parent: "parent" });
});

/** A GitHub that notes each address asked for, as the browser would send it, and answers that all is well. */
async function asked(work) {
  const urls = [], real = globalThis.fetch;
  globalThis.fetch = async (url) => { urls.push(new URL(url).pathname); return new Response(JSON.stringify({ content: { sha: "s" }, commit: { sha: "c" }, object: { sha: "h" }, tree: { sha: "t" }, sha: "x" })); };
  try { return { urls, error: await work(new GitHub("test")).then(() => null, (e) => e) }; } finally { globalThis.fetch = real; }
}

test("a path never leads out of its repo", async () => {
  const r = { owner: "ann", repo: "shared", branch: "main" };
  for (const path of ["../../other/contents/Tasks/My task.md", "Tasks/../a.md", "./a.md", "a/..", "Notes/./a.md", "..\\a.md"]) {
    for (const work of [
      (gh) => gh.readText(r, path),
      (gh) => gh.writeText(r, path, "text", null, "Add"),
      (gh) => gh.writeBytes(r, path, new Uint8Array(1), "Add"),
      (gh) => gh.commitFiles(r, [{ path: "a.md", text: "a" }, { path, text: "b" }], "Add"),
      (gh) => gh.moveFile(r, { from: "a.md", to: path, sha: "s" }, "Move"),
    ]) {
      const { urls, error } = await asked(work);
      assert.deepEqual(urls, [], `${path}: nothing is sent`);
      assert.equal(error?.status, 400);
      assert.match(error.message, /can lead out of the vault/);
    }
  }
  for (const other of [{ ...r, repo: ".." }, { ...r, owner: "ann/.." }, { ...r, owner: "%2e%2E" }, { ...r, repo: ".\t." }, { ...r, repo: "other/contents/a.md#" }, { ...r, repo: "x\\..\\.." }, { ...r, repo: "other/contents/a.md?" }, { ...r, repo: "" }]) {
    for (const work of [(gh) => gh.readText(other, "a.md"), (gh) => gh.repo(other), (gh) => gh.headSha(other)]) {
      const { urls, error } = await asked(work);
      assert.deepEqual([urls, error?.status], [[], 400], JSON.stringify(other));
    }
  }
  assert.deepEqual((await asked((gh) => gh.headSha({ ...r, branch: ".." }))).urls, []);
  const names = ["v1..2.md", "Notes/..draft.md", "a.../b.md", ".commonplace.json", "Tasks/What now...md"];
  for (const path of names) {
    const { urls, error } = await asked((gh) => gh.writeText(r, path, "text", null, "Add"));
    assert.deepEqual([urls, error], [[`/repos/ann/shared/contents/${path.split("/").map(encodeURIComponent).join("/")}`], null]);
  }
});

test("each request about a repo goes with its owner's token, else the main one", () => {
  assert.equal(ownerOfPath("/repos/Ann-Example/notes/contents/a.md"), "ann-example");
  assert.equal(ownerOfPath("/repos/ann/notes"), "ann");
  assert.equal(ownerOfPath("/user/repos?per_page=100"), "");
  assert.equal(ownerOfPath("/graphql"), "");
  const gh = new GitHub("main", { "our-studio": "studio" });
  assert.equal(gh.tokenFor("Our-Studio"), "studio");
  assert.equal(gh.tokenFor("ann"), "main");
  assert.equal(gh.tokenFor(""), "main");
  assert.equal(new GitHub("main").tokenFor("our-studio"), "main", "a device with one token uses it for everything");
});

test("the new-token link fills in GitHub's form for one owner", () => {
  const url = new URL(newTokenUrl({ owner: "ann-example", name: "Commonplace.md - ann-example" }));
  assert.equal(url.origin + url.pathname, "https://github.com/settings/personal-access-tokens/new");
  const p = url.searchParams;
  assert.equal(p.get("target_name"), "ann-example");
  assert.equal(p.get("contents"), "write");
  assert.equal(p.get("expires_in"), "366");
  assert.equal(p.get("name"), "Commonplace.md - ann-example");
  assert.match(p.get("description"), /reads and saves/);
  const ro = new URL(newTokenUrl({ write: false, name: "x".repeat(60) })).searchParams;
  assert.equal(ro.get("contents"), "read");
  assert.equal(ro.has("target_name"), false, "no owner: GitHub picks the person's own account");
  assert.equal(ro.get("name").length, 40, "GitHub takes at most 40 characters");
});


test("repository collaborators are fetched in pages from the repository owner", async () => {
  const gh = new GitHub("test");
  const paths = [];
  gh.request = async (method, path) => {
    assert.equal(method, "GET");
    paths.push(path);
    return paths.length === 1 ? Array.from({ length: 100 }, (_, i) => ({ login: "person-" + i })) : [{ login: "last" }];
  };
  const collaborators = await gh.collaborators({ owner: "owner", repo: "repo" });
  assert.equal(collaborators.length, 101);
  assert.equal(collaborators.at(-1).login, "last");
  assert.deepEqual(paths, [1, 2].map((page) => "/repos/owner/repo/collaborators?affiliation=all&per_page=100&page=" + page));
});

/** A GitHub whose branch is at commit "head" with these files (path -> sha), noting every write. */
function batchGitHub(files) {
  const gh = new GitHub("test"), writes = [], asked = [];
  gh.request = async (method, path, { body } = {}) => {
    if (path === "/graphql") {
      const repository = {};
      for (const [, name, expression] of body.query.matchAll(/(f\d+): object\(expression: ("(?:[^"\\]|\\.)*")\)/g)) {
        const [commit, ...rest] = JSON.parse(expression).split(":");
        asked.push(commit);
        const sha = files[rest.join(":")];
        repository[name] = sha ? { oid: sha } : null;
      }
      return { data: { repository } };
    }
    if (method === "GET") return path.includes("/ref/") ? { object: { sha: "head" } } : { tree: { sha: "headtree" } };
    writes.push(`${method} ${path.split("/git/")[1]}`);
    return { sha: "made" };
  };
  return { gh, writes, asked };
}
const batchRepo = { owner: "owner", repo: "repo", branch: "main" };

test("a commit of several files is refused whole when one of them changed on GitHub, or a new one is there", async () => {
  const { gh, writes, asked } = batchGitHub({ "Tasks/A.md": "a2", 'Tasks/A "quoted": note.md': "b1", "Sprints/Sprint 3.md": "s1" });
  const ok = { path: 'Tasks/A "quoted": note.md', text: "b", sha: "b1" };
  await assert.rejects(gh.commitFiles(batchRepo, [ok, { path: "Tasks/A.md", text: "a", sha: "a1" }], "Start"),
    (e) => e.isConflict && e.paths.join() === "Tasks/A.md");
  await assert.rejects(gh.commitFiles(batchRepo, [ok, { path: "Sprints/Sprint 3.md", text: "s", sha: null }], "Start"),
    (e) => e.isConflict && e.paths.join() === "Sprints/Sprint 3.md");
  await assert.rejects(gh.commitFiles(batchRepo, [{ path: "Tasks/Gone.md", text: "g", sha: "g1" }], "Start"), (e) => e.paths.join() === "Tasks/Gone.md");
  assert.deepEqual(writes, [], "nothing is written");
  assert.ok(asked.length && asked.every((commit) => commit === "head"), "checked in the commit the new one goes on");
});

test("a commit of several files goes through when they are the versions that were read", async () => {
  const many = Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`Tasks/${i}.md`, `sha${i}`]));
  const { gh, writes } = batchGitHub(many);
  const files = Object.entries(many).map(([path, sha]) => ({ path, sha, text: "x" }));
  const res = await gh.commitFiles(batchRepo, [{ path: "Sprints/Sprint 3.md", text: "s", sha: null }, ...files], "Start");
  assert.equal(res.commit, "made");
  assert.deepEqual(writes, ["POST trees", "POST commits", "PATCH refs/heads/main"]);
});

test("a commit of several files saves nothing when GitHub doesn't tell their versions", async () => {
  const answers = [{ data: { repository: null } }, { data: { repository: {} } },
    { data: { repository: { f0: null } }, errors: [{ message: "Something went wrong" }] }];
  for (const answer of answers) {
    const { gh, writes } = batchGitHub({}), { request } = gh;
    gh.request = async (method, path, options) => (path === "/graphql" ? answer : request(method, path, options));
    await assert.rejects(gh.commitFiles(batchRepo, [{ path: "A.md", text: "a", sha: null }], "Start"), (e) => e.status === 424);
    assert.deepEqual(writes, []);
  }
});

/** Runs `use` with fetch answered by `answer(url, options)`; an aborted request fails as in a browser. */
async function withFetch(answer, use) {
  const original = globalThis.fetch;
  globalThis.fetch = (url, options) => Promise.race([answer(url, options),
    new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)))]);
  try { return await use(); } finally { globalThis.fetch = original; }
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("a request GitHub never answers, or stops answering, ends as out of reach", async () => {
  const gh = new GitHub("test");
  gh.answerWait = 40;
  const late = (e) => e.status === 0 && /in time/.test(e.message);
  await withFetch(() => new Promise(() => {}), async () => {
    await assert.rejects(gh.user(), late);
    await assert.rejects(gh.headSha(batchRepo), late);
  });
  await withFetch((url, { signal }) => new Response(new ReadableStream({ start(c) {
    c.enqueue(new TextEncoder().encode('{"login":'));
    signal.addEventListener("abort", () => c.error(signal.reason));
  } })), () => assert.rejects(gh.user(), late));
  await withFetch(() => Promise.reject(new TypeError("Failed to fetch")),
    () => assert.rejects(gh.user(), (e) => e.status === 0 && /Can't reach GitHub/.test(e.message)));
});

test("a long answer that keeps coming, and a big upload, get the time they need", async () => {
  const gh = new GitHub("test");
  gh.answerWait = 60;
  const parts = ['{"login"', ':"exa', "mple", '-user"', "}"];
  await withFetch(() => new Response(new ReadableStream({ async pull(c) {
    if (!parts.length) return c.close();
    await pause(30);
    c.enqueue(new TextEncoder().encode(parts.shift()));
  } })), async () => assert.deepEqual(await gh.user(), { login: "example-user" }));
  await withFetch(async () => { await pause(150); return Response.json({ content: { sha: "blob" }, commit: { sha: "commit" } }); },
    async () => assert.equal((await gh.writeText(batchRepo, "a.md", "x".repeat(6000), null, "Add")).sha, "blob"));
});

test("answers with an error, with nothing and with a file are read as before", async () => {
  const gh = new GitHub("test");
  await withFetch(() => Response.json({ message: "Nope" }, { status: 409 }), () => assert.rejects(gh.user(), (e) => e.isConflict && e.message === "Nope"));
  await withFetch(() => new Response("<html>", { status: 502, statusText: "Bad Gateway" }), () => assert.rejects(gh.user(), (e) => e.status === 502 && e.message === "Bad Gateway"));
  await withFetch(() => new Response(null, { status: 204 }), async () => assert.equal(await gh.user(), null));
  await withFetch(() => new Response(null, { status: 304 }), async () => assert.deepEqual(await gh.headSha(batchRepo, "tag"), { sha: null, etag: "tag" }));
  await withFetch(() => new Response(new Uint8Array([0, 255, 1]), { headers: { "Content-Type": "image/png" } }), async () => {
    const blob = await gh.readBlob(batchRepo, "sha");
    assert.equal(blob.type, "image/png");
    assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [0, 255, 1]);
  });
});

/** A client over one map of files, as GitHub's: path -> bytes. */
function clientOver(files) {
  const bytesOf = (text) => new TextEncoder().encode(text);
  return {
    async readText(r, path) {
      const sha = await blobSha(files[path]);
      return { text: decodeFile(files[path], sha), sha };
    },
    async writeText(r, path, text) { files[path] = bytesOf(text); return { sha: await blobSha(files[path]) }; },
    async commitFiles(r, list) {
      const shas = {};
      for (const f of list) { files[f.path] = bytesOf(f.text); shas[f.path] = await blobSha(files[f.path]); }
      return { shas };
    },
    other() { return "as it was"; },
  };
}
const LATIN = Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x0a]); // "café" in Latin-1

test("a text is never saved over a file that isn't UTF-8", async () => {
  const files = { "a.csv": LATIN, "b.md": new TextEncoder().encode("żółw \uFFFD\n") };
  const gh = withSafeText(clientOver(files));
  assert.equal(gh.other(), "as it was");
  const { text, sha } = await gh.readText({}, "a.csv");
  assert.equal(text, "caf\uFFFD\n");
  assert.equal(isGarbled(sha), true);
  await assert.rejects(gh.writeText({}, "a.csv", text + "x", sha, "m"), /UTF-8/);
  await assert.rejects(gh.writeText({}, "a.csv", text + "x", "other", "m", sha), /UTF-8/); // combined with another version
  const b = await gh.readText({}, "b.md");
  await assert.rejects(gh.commitFiles({}, [{ path: "b.md", text: "x", sha: b.sha }, { path: "a.csv", text, sha }], "m"), /a\.csv isn't saved as UTF-8/);
  assert.deepEqual(files["a.csv"], LATIN);
  // A real "\uFFFD" in a UTF-8 file is a letter like any other, and a new file has no version yet.
  assert.equal(isGarbled(b.sha), false);
  await gh.writeText({}, "b.md", b.text + "x", b.sha, "m");
  await gh.writeText({}, "new.md", "new", null, "m");
  await gh.writeText({}, "new2.md", "new", undefined, "m");
  assert.equal(new TextDecoder().decode(files["b.md"]), "żółw \uFFFD\nx");
});

test("a byte order mark isn't shown and stays in the file", async () => {
  const MARKED = Uint8Array.from([0xef, 0xbb, 0xbf, 0x61]);
  const files = { "a.md": MARKED, "b.md": MARKED };
  const gh = withSafeText(clientOver(files));
  const { text, sha } = await gh.readText({}, "a.md");
  assert.equal(text, "a");
  assert.equal(await blobSha(withMark(text, sha)), sha);
  const first = await gh.writeText({}, "a.md", "ab", sha, "m");
  await gh.writeText({}, "a.md", "abc", first.sha, "m"); // saved again without reading it
  assert.deepEqual([...files["a.md"]], [0xef, 0xbb, 0xbf, 0x61, 0x62, 0x63]);
  const { shas } = await gh.commitFiles({}, [{ path: "b.md", text: "b", sha }], "m");
  assert.equal(shas["b.md"], await blobSha(files["b.md"]));
  assert.deepEqual([...files["b.md"]], [0xef, 0xbb, 0xbf, 0x62]);
});

test("a file read by its blob is guarded too, as the shared settings are", async (t) => {
  const sha = await blobSha(LATIN), real = globalThis.fetch, sent = [];
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (url, init) => {
    sent.push(init.method);
    return new Response(JSON.stringify({ content: Buffer.from(LATIN).toString("base64") }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const gh = withSafeText(new GitHub("made-up")), repo = { owner: "example", repo: "notes", branch: "main" };
  assert.equal(await gh.blobTextAt(repo, sha), "caf\uFFFD\n");
  await assert.rejects(gh.writeText(repo, ".commonplace.json", "{}", sha, "m"), /UTF-8/);
  assert.deepEqual(sent, ["GET"]);
});

test("a move is one commit: the same bytes at the new path, the old path gone, the other notes changed", async () => {
  const { gh, writes } = batchGitHub({ "A/N.md": "n1", "Home.md": "h1", "B/There.md": "t1" });
  const { request } = gh, trees = [];
  gh.request = async (method, path, options) => { if (path.endsWith("/git/trees")) trees.push(options.body); return request(method, path, options); };
  const move = { from: "A/N.md", to: "B/N.md", sha: "n1", files: [{ path: "Home.md", sha: "h1", text: "home" }] };
  const res = await gh.moveFile(batchRepo, move, "Move");
  assert.deepEqual(trees, [{ base_tree: "headtree", tree: [
    { path: "B/N.md", mode: "100644", type: "blob", sha: "n1" }, { path: "A/N.md", mode: "100644", type: "blob", sha: null },
    { path: "Home.md", mode: "100644", type: "blob", content: "home" }] }]);
  assert.deepEqual(res, { commit: "made", parent: "head", shas: { "B/N.md": "n1", "Home.md": await blobSha("home") } });
  await gh.moveFile(batchRepo, { ...move, text: "new" }, "Move");
  assert.deepEqual(trees[1].tree[0], { path: "B/N.md", mode: "100644", type: "blob", content: "new" });
  writes.length = 0;
  await assert.rejects(gh.moveFile(batchRepo, { ...move, head: "older" }, "Move"), (e) => e.isConflict, "a newer commit can have another link");
  for (const [change, path] of [[{ sha: "n0" }, "A/N.md"], [{ to: "B/There.md" }, "B/There.md"], [{ files: [{ path: "Home.md", sha: "h0", text: "x" }] }, "Home.md"]])
    await assert.rejects(gh.moveFile(batchRepo, { ...move, ...change }, "Move"), (e) => e.isConflict && e.paths.join() === path);
  assert.deepEqual(writes, [], "nothing is written when one of them changed");
});

test("a note that isn't UTF-8 can move as it is, but not with other text; a byte order mark stays", async () => {
  const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]), bad = await blobSha(bytes);
  decodeFile(bytes, bad);
  const marked = new Uint8Array([0xef, 0xbb, 0xbf, 0x61]), sha = await blobSha(marked);
  decodeFile(marked, sha);
  const sent = [];
  const gh = withSafeText({ async moveFile(r, move) { sent.push(move); return { shas: {} }; } });
  await gh.moveFile({}, { from: "a.md", to: "B/a.md", sha: bad }, "m");
  assert.equal(sent[0].text, null);
  await assert.rejects(gh.moveFile({}, { from: "a.md", to: "B/a.md", sha: bad, text: "x" }, "m"), /isn't saved as UTF-8/);
  await assert.rejects(gh.moveFile({}, { from: "b.md", to: "B/b.md", sha, files: [{ path: "a.md", sha: bad, text: "x" }] }, "m"), /isn't saved as UTF-8/);
  await gh.moveFile({}, { from: "b.md", to: "B/b.md", sha, text: "b" }, "m").catch(() => {});
  assert.equal(sent.at(-1).text, "\ufeffb");
});
