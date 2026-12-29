// The GitHub REST API (and a little GraphQL), straight from the browser (api.github.com allows it through CORS).

import { leadsOut } from "./vault.js";

const API = "https://api.github.com";
/** How long GitHub may take to answer, and to send each next piece of an answer, before it counts as out of reach. */
const ANSWER_WAIT = 20000;
/**
 * The slowest upload that isn't given up, in bytes a millisecond: the browser doesn't say how far a body has got. An
 * attachment gets more time, since it has no offline queue to go to.
 */
const SLOWEST_UPLOAD = 20, SLOWEST_ATTACHMENT = 5;

export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
  /** GitHub refuses a save whose `sha` is no longer the file's current one. */
  get isConflict() {
    return this.status === 409 || (this.status === 422 && /sha/i.test(this.message));
  }
}

/** A path as a request's address has it. One with `..` in it would lead to another repo, so it's refused. */
const encodePath = (path) => inVault(path).split("/").map(encodeURIComponent).join("/");
/** The path itself; throws when it has a part that could lead out of the vault. */
export function inVault(path) {
  if (leadsOut(path)) throw new GitHubError(400, `${path} can lead out of the vault, so the app doesn't use it. Look for a folder with .. in it in Settings and Task fields.`);
  return path;
}

export function encodeBase64(text) {
  return encodeBytes(new TextEncoder().encode(text));
}

function encodeBytes(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The sha git gives a file (its text, or its bytes): SHA-1 of "blob <bytes>\0" and the bytes, as the tree lists it. */
export async function blobSha(text) {
  const body = typeof text === "string" ? new TextEncoder().encode(text) : new Uint8Array(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", all));
  return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function decodeBase64(b64, sha) {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return decodeFile(bytes, sha);
}

/** The versions read so far (by sha) that aren't UTF-8, and those that start with a byte order mark. */
const garbled = new Set(), marked = new Set();
const MARK = "\uFEFF";

/**
 * A file's bytes as text. In a file that isn't UTF-8 some letters become "\uFFFD", so its text can't give its bytes
 * back. A byte order mark isn't part of the text. Both are remembered for its sha, for when it's saved.
 */
export function decodeFile(bytes, sha) {
  if (sha && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) marked.add(sha);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    if (sha) garbled.add(sha);
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** Whether this version of a file, read before, isn't UTF-8: a text saved over it would damage its letters. */
export const isGarbled = (sha) => garbled.has(sha);

/** The text to save over the version `sha`: with its byte order mark, when it has one. */
export const withMark = (text, sha) => (marked.has(sha) && !text.startsWith(MARK) ? MARK + text : text);

/** Refuses a text made from, or going over, a version that isn't UTF-8. */
function refuseGarbled(path, ...shas) {
  if (shas.some(isGarbled)) throw new GitHubError(415, `${path.split("/").at(-1)} isn't saved as UTF-8, so saving it here would damage some of its letters. Save it as UTF-8 in another program first.`);
}

/**
 * A client whose saves of texts can't damage a file: every save the app makes goes through it. `writeText`, `commitFiles`
 * and `moveFile` refuse a file that isn't UTF-8, and keep a file's byte order mark.
 */
export function withSafeText(client) {
  const safe = {
    async writeText(r, path, text, sha, message, opened) {
      refuseGarbled(path, sha, opened);
      const whole = withMark(text, sha);
      const res = await client.writeText(r, path, whole, sha, message, opened);
      if (whole.startsWith(MARK)) marked.add(res.sha);
      return res;
    },
    async commitFiles(r, files, message) {
      for (const f of files) refuseGarbled(f.path, f.sha);
      const whole = files.map((f) => ({ ...f, text: withMark(f.text, f.sha) }));
      const res = await client.commitFiles(r, whole, message);
      for (const f of whole) if (f.text.startsWith(MARK)) marked.add(res.shas[f.path]);
      return res;
    },
    async moveFile(r, move, message) {
      const files = move.files ?? [];
      if (move.text != null) refuseGarbled(move.from, move.sha); // moved as it is, its letters stay
      for (const f of files) refuseGarbled(f.path, f.sha);
      const whole = files.map((f) => ({ ...f, text: withMark(f.text, f.sha) }));
      const text = move.text == null ? null : withMark(move.text, move.sha);
      const res = await client.moveFile(r, { ...move, text, files: whole }, message);
      for (const f of [...whole, { path: move.to, text }]) if (f.text?.startsWith(MARK)) marked.add(res.shas[f.path]);
      return res;
    },
  };
  return new Proxy(client, { get: (target, prop) => safe[prop] ?? target[prop] });
}

/** The owner a REST path is about, in lower case: `/repos/<owner>/...` -> owner; "" for any other path. */
export function ownerOfPath(path) {
  const m = /^\/repos\/([^/?#]+)\//.exec(String(path ?? ""));
  if (!m) return "";
  try { return decodeURIComponent(m[1]).toLowerCase(); } catch { return m[1].toLowerCase(); }
}

/**
 * GitHub's page for a new fine-grained token, filled in for one owner: a name, a description, the resource
 * owner (`target_name`), Contents read and write (or read only) and how many days it lasts. The person still
 * picks the repos and presses Generate token: GitHub has no way to pick repos from a link.
 */
export function newTokenUrl({ owner = "", name = "Commonplace.md", write = true, days = 366 } = {}) {
  const p = new URLSearchParams({ name: String(name).slice(0, 40),
    description: `For Commonplace.md on one device: it reads${write ? " and saves" : ""} the notes in the repos picked below.` });
  if (owner) p.set("target_name", owner);
  p.set("expires_in", String(days));
  p.set("contents", write ? "write" : "read");
  return `https://github.com/settings/personal-access-tokens/new?${p}`;
}

/** Where a repo's addresses start. Any other character in its owner or name would make it another address. */
function at(r) {
  if (![r.owner, r.repo].every((name) => /^[\w.-]+$/.test(name))) throw new GitHubError(400, "The vault's owner or repo in Settings isn't a name GitHub can have.");
  return `/repos/${r.owner}/${r.repo}`;
}

export class GitHub {
  /**
   * `token` is the device's main token; `tokens` ({ owner in lower case: token }) are its tokens for other
   * owners. A fine-grained token opens one owner's repos, so each request about a repo goes with its owner's.
   */
  constructor(token, tokens = {}) {
    this.token = token;
    this.tokens = tokens;
    this.answerWait = ANSWER_WAIT;
  }

  /**
   * fetch with a time limit, so a connection that is there but carries nothing counts as none (status 0) and a save
   * goes to the offline queue. A long answer that keeps coming is never cut off. Resolves to the answer, read whole:
   * { ok, status, statusText, headers, blob }.
   */
  async fetch(url, options, slowest = SLOWEST_UPLOAD) {
    // The browser would work dots out, drop tabs and cut at a #, and so ask for another address than the one meant here.
    const address = url.slice(API.length).split("?")[0];
    if (leadsOut(address.replace(/%2e/gi, ".")) || /[\s\\#]/.test(address)) throw new GitHubError(400, "The vault's owner, repo or branch in Settings isn't a name GitHub can have.");
    const stop = new AbortController();
    let timer;
    const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), ms); };
    wait(this.answerWait + (options.body?.length ?? 0) / slowest);
    try {
      const res = await fetch(url, { ...options, signal: stop.signal });
      const parts = [], reader = res.body?.getReader();
      for (;;) {
        wait(this.answerWait);
        const { done, value } = reader ? await reader.read() : { done: true };
        if (done) break;
        parts.push(value);
      }
      const { ok, status, statusText, headers } = res;
      return { ok, status, statusText, headers, blob: new Blob(parts, { type: headers.get("Content-Type") ?? "" }) };
    } catch {
      const error = new GitHubError(0, stop.signal.aborted ? "GitHub didn't answer in time. Check the connection." : "Can't reach GitHub. Check the connection.");
      throw Object.assign(error, { offline: true }); // a vault on this device has errors with status 0 too
    } finally {
      clearTimeout(timer);
    }
  }

  /** The token for an owner's repos: this device's own token for that owner, else the main one. */
  tokenFor(owner = "") {
    return (owner && this.tokens[String(owner).toLowerCase()]) || this.token;
  }

  async request(method, path, { body, accept, as = "json", owner, slowest } = {}) {
    const res = await this.fetch(API + path, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${this.tokenFor(owner ?? ownerOfPath(path))}`,
        Accept: accept || "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }, slowest);
    if (!res.ok) {
      let message = res.statusText;
      try { message = JSON.parse(await res.blob.text()).message || message; } catch { /* not JSON */ }
      if (res.status === 401) message = "GitHub didn't accept the token. Paste a new one in Settings.";
      throw new GitHubError(res.status, message);
    }
    if (as === "blob") return res.blob;
    return res.status === 204 ? null : JSON.parse(await res.blob.text());
  }

  /** Only reads issue metadata; the owning account selects the token through request(). */
  issue({ owner, repo, number }) {
    return this.request("GET", `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}`);
  }

  user() {
    return this.request("GET", "/user");
  }

  /** The repos this token can see, the most recently pushed first: up to `pages` requests of 100. */
  async listRepos(pages = 3) {
    const all = [];
    for (let page = 1; page <= pages; page++) {
      const batch = await this.request("GET", `/user/repos?per_page=100&sort=pushed&page=${page}`);
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  }

  /** Repository collaborators visible to this owner's token, one page at a time. */
  async collaborators(r) {
    const all = [];
    for (let page = 1; ; page++) {
      const batch = await this.request("GET", at(r)
        + "/collaborators?affiliation=all&per_page=100&page=" + page);
      all.push(...batch);
      if (batch.length < 100) return all;
    }
  }

  async repo(r) {
    return this.request("GET", at(r));
  }

  async branch(r) {
    return this.request("GET", `${at(r)}/branches/${encodeURIComponent(r.branch)}`);
  }

  /** Every file of the branch (or of one commit, by its sha) in one request. */
  async tree(r, ref = r.branch) {
    return this.request("GET", `${at(r)}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  }

  /**
   * The branch's latest commit sha, asked cheaply: just the sha, and with the last answer's ETag an
   * unchanged branch answers 304 Not Modified, which GitHub doesn't count against the rate limit.
   * Resolves to { sha, etag }, with `sha` null when nothing changed since that ETag.
   */
  async headSha(r, etag = null) {
    const res = await this.fetch(`${API}${at(r)}/commits/${encodeURIComponent(r.branch)}`, {
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${this.tokenFor(r.owner)}`,
        Accept: "application/vnd.github.sha",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(etag ? { "If-None-Match": etag } : {}),
      },
    });
    if (res.status === 304) return { sha: null, etag };
    if (!res.ok) throw new GitHubError(res.status, res.statusText);
    return { sha: (await res.blob.text()).trim(), etag: res.headers.get("ETag") };
  }

  async readText(r, path) {
    const data = await this.request("GET", `${at(r)}/contents/${encodePath(path)}?ref=${encodeURIComponent(r.branch)}`);
    if (Array.isArray(data)) throw new GitHubError(400, `${path} is a folder.`);
    // Files over 1 MB come without their content; the blob API serves them.
    const b64 = data.content || (data.size ? (await this.request("GET", `${at(r)}/git/blobs/${data.sha}`)).content : "");
    return { text: decodeBase64(b64, data.sha), sha: data.sha };
  }

  /** Commits touching this exact path, newest first, pinned to a branch or commit. */
  async fileCommits(r, path, { ref = r.branch, page = 1, perPage = 10 } = {}) {
    const query = new URLSearchParams({ sha: ref, path, per_page: String(perPage), page: String(page) });
    return this.request("GET", `${at(r)}/commits?${query}`);
  }

  /** Latest reachable commit before a UTC boundary, pinned to the loaded branch revision. */
  async commitBefore(r, until, ref = r.branch) {
    const query = new URLSearchParams({ sha: ref, until, per_page: "1" });
    const commits = await this.request("GET", at(r) + "/commits?" + query);
    return commits[0]?.sha ?? null;
  }

  /** Historical chart blobs bypass the mirror and use the JSON text decoder. */
  blobTextAt(r, sha) { return this.readBlobText(r, sha); }

  /** Bounded immutable historical reads, without touching the editable mirror. */
  async blobTextsAt(r, shas) {
    if (!shas.length) return [];
    if (shas.length > 50 || shas.some(sha => !/^[a-f0-9]{40}$/.test(sha))) throw Error("Invalid historical blob batch.");
    const fields = shas.map((sha, i) => `b${i}: object(oid: "${sha}") { __typename ... on Blob { oid text isBinary isTruncated } }`).join("\n");
    const response = await this.request("POST", "/graphql", { owner: r.owner, body: {
      query: `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`,
      variables: { owner: r.owner, name: r.repo },
    } });
    if (response?.errors?.length || !response?.data) throw Error(response?.errors?.[0]?.message || "GitHub returned no historical tasks.");
    const data = response.data;
    return shas.map((sha, i) => {
      const blob = data.repository?.[`b${i}`];
      if (blob?.__typename !== "Blob" || blob.oid !== sha || blob.isBinary !== false || blob.isTruncated !== false || typeof blob.text !== "string") {
        throw Error("GitHub returned an incomplete historical task. No partial chart is shown.");
      }
      return blob.text;
    });
  }

  /** Historical trees bypass the editable mirror, like historical text reads. */
  treeAt(r, ref) { return this.tree(r, ref); }

  /** Historical reads bypass the device mirror: they must never replace today's editable note. */
  readTextAt(r, path, ref) {
    return this.readText({ ...r, branch: ref }, path);
  }

  /** A file's bytes by its blob sha (images in a private repo need the token, so no raw URL). */
  async readBlob(r, sha) {
    return this.request("GET", `${at(r)}/git/blobs/${sha}`, { accept: "application/vnd.github.raw+json", as: "blob" });
  }

  /** A text file by its blob sha. */
  async readBlobText(r, sha) {
    const data = await this.request("GET", `${at(r)}/git/blobs/${sha}`);
    return decodeBase64(data.content || "", sha);
  }

  /**
   * GitHub's GraphQL API: many files or histories in one request. Partial answers come back as they are.
   * It goes with the token for `owner` (by default the `owner` variable), else the main one.
   */
  async graphql(query, variables = {}, owner = variables.owner) {
    const res = await this.request("POST", "/graphql", { body: { query, variables }, owner: owner ?? "" });
    if (!res?.data) throw new GitHubError(200, res?.errors?.[0]?.message || "GitHub's GraphQL API sent nothing back.");
    return res.data;
  }

  /** One commit per save, of a text or of the bytes of a file that isn't text. Without a `sha` it creates the file; with a stale one GitHub refuses. */
  writeText(r, path, text, sha, message) {
    return this.writeContents(r, path, typeof text === "string" ? encodeBase64(text) : encodeBytes(text), message, sha);
  }

  /** An attachment adds a new file, with no overwrite SHA and no offline queue. */
  writeBytes(r, path, bytes, message) {
    return this.writeContents(r, path, encodeBytes(bytes), message, undefined, SLOWEST_ATTACHMENT);
  }

  async writeContents(r, path, content, message, sha, slowest) {
    const body = { message, content, branch: r.branch };
    if (sha) body.sha = sha;
    const data = await this.request("PUT", `${at(r)}/contents/${encodePath(path)}`, { body, slowest });
    return { sha: data.content.sha, commit: data.commit.sha, parent: data.commit.parents?.[0]?.sha ?? null };
  }

  /**
   * Several text files in one commit, through the Git data API: a tree on top of the branch's latest commit,
   * a commit, and the branch moved to it. If someone pushed in the meantime, GitHub refuses to move the
   * branch (it isn't a fast-forward), so nothing is overwritten. A file with a `sha` must still be that version
   * in the commit this one goes on (null: not there yet), else nothing is saved: a 409 with the files' `paths`.
   * Resolves to { commit, parent, shas } with each file's new blob sha.
   */
  async commitFiles(r, files, message) {
    const { commit, parent } = await this.commitTree(r, files, files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.text })), message);
    const shas = {};
    for (const f of files) shas[f.path] = await blobSha(f.text);
    return { commit, parent, shas };
  }

  /**
   * Moves a file in one commit, with the notes whose links change with it (`files`, as for `commitFiles`), so there is
   * never none of it, nor two. `sha` is the version that is moved, byte for byte unless `text` is given. All is as
   * `commitFiles` says: a file that changed since, or one that is at `to` by now, is a 409 with its `paths`. With `head`,
   * the commit whose notes were looked through for links, any newer commit is a 409 too: it can have another link.
   */
  async moveFile(r, { from, to, sha, text = null, files = [], head = null }, message) {
    const blob = { mode: "100644", type: "blob" };
    const { commit, parent } = await this.commitTree(r, [{ path: from, sha }, { path: to, sha: null }, ...files], [
      { path: to, ...blob, ...(text === null ? { sha } : { content: text }) }, { path: from, ...blob, sha: null },
      ...files.map((f) => ({ path: f.path, ...blob, content: f.text })),
    ], message, head);
    const shas = { [to]: text === null ? sha : await blobSha(text) };
    for (const f of files) shas[f.path] = await blobSha(f.text);
    return { commit, parent, shas };
  }

  /** One commit of these tree `entries`, on the branch's latest one, if every file of `known` is still its version there. */
  async commitTree(r, known, entries, message, seenHead = null) {
    for (const { path } of [...known, ...entries]) inVault(path);
    const base = `${at(r)}/git`;
    const ref = await this.request("GET", `${base}/ref/heads/${encodePath(r.branch)}`);
    const parent = ref.object.sha;
    if (seenHead && parent !== seenHead) throw new GitHubError(409, "GitHub has a newer commit.");
    known = known.filter((f) => f.sha !== undefined);
    const now = known.length ? await this.shasAt(r, parent, known.map((f) => f.path)) : null;
    const stale = known.filter((f) => now.get(f.path) !== f.sha).map((f) => f.path);
    if (stale.length) throw Object.assign(new GitHubError(409, `Changed on GitHub since it was read: ${stale.join(", ")}`), { paths: stale });
    const head = await this.request("GET", `${base}/commits/${parent}`);
    const tree = await this.request("POST", `${base}/trees`, {
      body: { base_tree: head.tree.sha, tree: entries },
    });
    const made = await this.request("POST", `${base}/commits`, { body: { message, tree: tree.sha, parents: [parent] } });
    await this.request("PATCH", `${base}/refs/heads/${encodePath(r.branch)}`, { body: { sha: made.sha } });
    return { commit: made.sha, parent };
  }

  /** Each file's blob sha in one commit (null: it isn't there), 100 files a request. */
  async shasAt(r, commit, paths) {
    const out = new Map();
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100);
      const fields = batch.map((p, n) => `f${n}: object(expression: ${JSON.stringify(`${commit}:${p}`)}) { oid }`).join("\n");
      const res = await this.request("POST", "/graphql", { owner: r.owner, body: {
        query: `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {\n${fields}\n} }`,
        variables: { owner: r.owner, name: r.repo },
      } });
      // A file that isn't there is null with no error. With an error, null can also mean GitHub couldn't tell.
      const found = res?.errors?.length ? null : res?.data?.repository;
      if (!found || batch.some((p, n) => found[`f${n}`] === undefined)) {
        throw new GitHubError(424, "GitHub couldn't say which versions it has, so nothing was saved. Try again.");
      }
      batch.forEach((p, n) => out.set(p, found[`f${n}`]?.oid ?? null));
    }
    return out;
  }

  /** GitHub's code search; it only covers the repo's default branch and lags a little behind. */
  searchCode(r, query) {
    const q = `${query} repo:${r.owner}/${r.repo}` + (r.folder ? ` path:${r.folder}` : "");
    return this.request("GET", `/search/code?per_page=50&q=${encodeURIComponent(q)}`);
  }
}
