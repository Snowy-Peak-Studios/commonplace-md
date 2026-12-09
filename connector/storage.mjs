// Where a vault's files live: a folder on this computer, or a GitHub repo. Both give the same few calls,
// so the tools don't care which one it is. Paths are the repo's own, with `/`, never outside it.

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { GitHub } from "../src/github.js";

/** A repo path made safe: `/` only, no leading `/`, and no `.`, `..` or `.git` part. Throws on anything else. */
export function cleanPath(path) {
  const parts = String(path ?? "").replace(/\\/g, "/").split("/").filter((p) => p !== "");
  if (!parts.length || parts.some((p) => p === "." || p === ".." || p.toLowerCase() === ".git" || /[\0:]/.test(p)))
    throw Error(`Not a path in the vault: ${path}`);
  return parts.join("/");
}

/** The sha git gives a file's text, as GitHub's tree lists it, so both stores compare saves the same way. */
export const gitSha = (text) => {
  const body = Buffer.from(text, "utf8");
  return createHash("sha1").update(`blob ${body.length}\0`).update(body).digest("hex");
};

/** Folders a vault never shows: hidden ones (git's own, editors' settings) and installed packages. */
const skipped = (name) => name.startsWith(".") || name === "node_modules";

/**
 * A vault in a folder on this computer. A save writes the file at once (a temporary file renamed over it) and
 * is refused when the file changed since it was read; committing is left to the person or their git tools.
 */
export function folderStorage(root) {
  const base = resolve(root);
  const full = (path) => {
    const at = resolve(base, cleanPath(path));
    if (at !== base && !at.startsWith(base + sep)) throw Error(`Not a path in the vault: ${path}`);
    return at;
  };
  const cache = new Map(); // path -> { mtime, size, text }

  async function walk(dir, prefix, out) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.isDirectory() && skipped(e.name)) continue;
      const path = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(join(dir, e.name), path, out);
      else if (e.isFile()) out.push(path);
    }
    return out;
  }

  async function readCached(path) {
    const at = full(path);
    const s = await stat(at);
    const hit = cache.get(path);
    if (hit && hit.mtime === s.mtimeMs && hit.size === s.size) return hit.text;
    const text = await readFile(at, "utf8");
    cache.set(path, { mtime: s.mtimeMs, size: s.size, text });
    return text;
  }

  return {
    kind: "folder",
    where: base,
    async list() {
      return (await walk(base, "", [])).map((path) => ({ path }));
    },
    async read(path) {
      try {
        const text = await readCached(path);
        return { text, sha: gitSha(text) };
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
    },
    async readMany(paths) {
      const out = new Map();
      for (const path of paths) {
        try { out.set(path, await readCached(path)); } catch (e) { if (e.code !== "ENOENT") throw e; }
      }
      return out;
    },
    /** Saves `text`; `sha` is the one read (null for a new file). Refused when the file changed since. */
    async write(path, text, sha) {
      const at = full(path);
      const now = await this.read(path);
      if ((now?.sha ?? null) !== (sha ?? null)) throw Error(`${path} changed since it was read. Read it again and retry.`);
      await mkdir(dirname(at), { recursive: true });
      const temp = `${at}.${process.pid}.tmp`;
      await writeFile(temp, text, "utf8");
      await rename(temp, at);
      cache.delete(path);
      return { sha: gitSha(text) };
    },
    async login() {
      return "";
    },
  };
}

/**
 * A vault in a GitHub repo, through the app's own GitHub client. Every save is one commit on `branch`, refused
 * by GitHub when someone else saved the file first. Texts are read many at a time through GraphQL and kept by
 * their sha, so a second look at an unchanged vault costs one cheap request.
 */
export function githubStorage({ owner, repo, branch = "main", token }) {
  if (!token) throw Error("A GitHub vault needs a token: set COMMONPLACE_TOKEN (or GITHUB_TOKEN).");
  const gh = new GitHub(token);
  const r = { owner, repo, branch };
  const texts = new Map(); // blob sha -> text
  let tree = null, etag = null, head = null, me = null;

  async function files() {
    const now = await gh.headSha(r, etag);
    if (now.sha === null && tree) return tree;
    etag = now.etag;
    if (now.sha === head && tree) return tree;
    head = now.sha;
    const data = await gh.tree(r, head);
    tree = new Map(data.tree.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));
    return tree;
  }

  return {
    kind: "github",
    where: `${owner}/${repo}@${branch}`,
    async list() {
      return [...(await files())].map(([path, sha]) => ({ path, sha }));
    },
    async read(path) {
      try {
        const { text, sha } = await gh.readText(r, cleanPath(path));
        texts.set(sha, text);
        return { text, sha };
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
    },
    async readMany(paths) {
      const known = await files();
      const out = new Map(), todo = [];
      for (const path of paths) {
        const sha = known.get(path);
        if (!sha) continue;
        if (texts.has(sha)) out.set(path, texts.get(sha));
        else todo.push([path, sha]);
      }
      for (let i = 0; i < todo.length; i += 50) {
        const part = todo.slice(i, i + 50);
        const vars = { o: owner, n: repo };
        const fields = part.map(([, sha], j) => {
          vars[`s${j}`] = sha;
          return `f${j}: object(oid: $s${j}) { ... on Blob { text } }`;
        });
        const args = part.map((_, j) => `$s${j}: GitObjectID!`).join(", ");
        const data = await gh.graphql(`query($o: String!, $n: String!, ${args}) { repository(owner: $o, name: $n) {\n${fields.join("\n")}\n} }`, vars, owner);
        part.forEach(([path, sha], j) => {
          const text = data.repository?.[`f${j}`]?.text;
          if (typeof text === "string") { texts.set(sha, text); out.set(path, text); }
        });
      }
      return out;
    },
    async write(path, text, sha, message) {
      const res = await gh.writeText(r, cleanPath(path), text, sha || undefined, message);
      texts.set(res.sha, text);
      if (tree) tree.set(cleanPath(path), res.sha);
      return { sha: res.sha, commit: res.commit };
    },
    async login() {
      if (me === null) me = await gh.user().then((u) => u.login || "").catch(() => "");
      return me;
    },
  };
}
