import { test } from "node:test";
import assert from "node:assert/strict";
import { blobSha, encodeBase64, decodeBase64, ownerOfPath, newTokenUrl, GitHub } from "../src/github.js";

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
